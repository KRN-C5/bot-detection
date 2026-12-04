import { Router, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Env } from "@clipx/config";
import {
  GoogleTokenError,
  createSession,
  hashChallengeSecret,
  hashPassword,
  newChallengeSecret,
  sameHash,
  verifyGoogleIdToken,
  verifyPassword,
  type GoogleIdentity,
} from "@clipx/auth";
import { prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { asyncRoute, requireAuth } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { setSessionCookies } from "../http/cookies.js";
import { createAccount } from "../account.js";

/**
 * Sign in with Google, account linking and sign-in method management.
 *
 * Separate from the YouTube channel connection: this asks Google only who the person is
 * (openid, email, profile), keeps no Google token, and never touches social accounts.
 * A session issued here is the same ZESK session a password sign-in issues.
 */

const PROVIDER = "GOOGLE";
const CHALLENGE_TTL_MS = 10 * 60_000;
const BINDING_COOKIE = "clipx_gb";
const BINDING_PATH = "/api/v1/auth";

const DEMO_ACCOUNTS = [
  { role: "Creator", email: "creator1@clipx.test" },
  { role: "Brand", email: "brand@clipx.test" },
  { role: "Admin", email: "admin@clipx.test" },
];
const DEMO_PASSWORD = "Demo#12345";

type Purpose = "SIGN_IN" | "SIGN_UP" | "LINK" | "REAUTH";


const passwordRule = z
  .string()
  .min(10)
  .max(128)
  .regex(/[a-z]/)
  .regex(/[A-Z]/)
  .regex(/\d/);

const challengeSchema = z.object({ purpose: z.enum(["SIGN_IN", "SIGN_UP", "LINK", "REAUTH"]) });

const signInSchema = z.object({
  credential: z.string().min(100).max(8192),
  intent: z.enum(["SIGN_IN", "SIGN_UP"]),
  // Only these two. A platform role cannot be requested here, whatever the client sends.
  role: z.enum(["CREATOR", "BRAND"]).optional(),
  organizationName: z.string().trim().min(2).max(80).optional(),
  acceptTerms: z.boolean().optional(),
});

const linkSchema = z.object({ credential: z.string().min(100).max(8192), password: z.string().min(1).max(128) });
const unlinkSchema = z.object({ password: z.string().min(1).max(128) });
const passwordSchema = z.object({
  newPassword: passwordRule,
  currentPassword: z.string().min(1).max(128).optional(),
  credential: z.string().min(100).max(8192).optional(),
});

function fail(req: Request, res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ success: false, error: { code, message, requestId: req.requestId } });
}

function tokenFailure(req: Request, res: Response, error: unknown): boolean {
  if (!(error instanceof GoogleTokenError)) return false;
  if (error.reason === "UNVERIFIED_EMAIL") {
    fail(req, res, 403, "GOOGLE_EMAIL_UNVERIFIED", "Verify your email address with Google, then try again.");
  } else if (error.reason === "EXPIRED") {
    fail(req, res, 401, "GOOGLE_TOKEN_INVALID", "That Google sign-in has expired. Try again.");
  } else {
    fail(req, res, 401, "GOOGLE_TOKEN_INVALID", "Google sign-in could not be verified. Try again.");
  }
  return true;
}

export function googleAuthRouter(env: Env): Router {
  const router = Router();
  // Per app instance, so each API process (and each test app) counts its own attempts.
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: "RATE_LIMITED", message: "Too many attempts. Wait a minute and try again." },
    },
  });
  const enabled = env.GOOGLE_AUTH_CLIENT_ID !== "";
  const demoLogins = env.ENABLE_DEMO_LOGINS && env.APP_ENV !== "production";

  function requireEnabled(req: Request, res: Response): boolean {
    if (enabled) return true;
    fail(req, res, 503, "GOOGLE_AUTH_UNAVAILABLE", "Google sign-in is not available right now.");
    return false;
  }

  /**
   * Looks the challenge up by the nonce inside the verified token and checks that it is the
   * right kind, unexpired, unused, and was issued to this browser. Does not consume it.
   */
  async function findChallenge(req: Request, identity: GoogleIdentity, purposes: Purpose[], userId: string | null) {
    if (!identity.nonce) return null;
    const challenge = await prisma.authChallenge.findUnique({ where: { nonceHash: hashChallengeSecret(identity.nonce) } });
    if (!challenge || challenge.consumedAt || challenge.expiresAt.getTime() <= Date.now()) return null;
    if (!purposes.includes(challenge.purpose as Purpose)) return null;
    if ((challenge.userId ?? null) !== userId) return null;
    const binding = typeof req.cookies?.[BINDING_COOKIE] === "string" ? (req.cookies[BINDING_COOKIE] as string) : "";
    if (!binding || !sameHash(hashChallengeSecret(binding), challenge.bindingHash)) return null;
    return challenge;
  }

  /** Single use. False when another request already used it. */
  async function consume(tx: { authChallenge: typeof prisma.authChallenge }, id: string): Promise<boolean> {
    const result = await tx.authChallenge.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: new Date() } });
    return result.count === 1;
  }

  function challengeFailure(req: Request, res: Response): void {
    fail(req, res, 401, "GOOGLE_CHALLENGE_INVALID", "That sign-in attempt has expired. Try again.");
  }

  /** What the sign-in pages may show. Never includes a secret; demo shortcuts only where explicitly enabled. */
  router.get("/config", (req, res) => {
    sendData(req, res, {
      google: {
        enabled,
        clientId: enabled ? env.GOOGLE_AUTH_CLIENT_ID : null,
        // Outside production the pages say plainly that the button is not configured, instead of hiding it.
        explainWhenDisabled: env.APP_ENV !== "production",
      },
      demo: demoLogins ? { password: DEMO_PASSWORD, accounts: DEMO_ACCOUNTS } : null,
    });
  });

  router.post(
    "/google/challenge",
    limiter,
    asyncRoute(async (req, res) => {
      if (!requireEnabled(req, res)) return;
      const { purpose } = challengeSchema.parse(req.body);
      const needsSession = purpose === "LINK" || purpose === "REAUTH";
      if (needsSession && !req.auth) {
        fail(req, res, 401, "AUTH_REQUIRED", "Sign in to continue.");
        return;
      }

      const nonce = newChallengeSecret();
      const binding = newChallengeSecret();
      const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
      await prisma.$transaction([
        // Housekeeping: spent and expired challenges have no further use.
        prisma.authChallenge.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 3_600_000) } } }),
        prisma.authChallenge.create({
          data: {
            id: newId("authChallenge"),
            nonceHash: nonce.hash,
            bindingHash: binding.hash,
            purpose,
            userId: needsSession ? req.auth!.userId : null,
            expiresAt,
          },
        }),
      ]);

      res.cookie(BINDING_COOKIE, binding.raw, {
        httpOnly: true,
        secure: env.COOKIE_SECURE,
        sameSite: "lax",
        path: BINDING_PATH,
        maxAge: CHALLENGE_TTL_MS,
      });
      sendData(req, res, { nonce: nonce.raw, expiresAt: expiresAt.toISOString() });
    }),
  );

  router.post(
    "/google",
    limiter,
    asyncRoute(async (req, res) => {
      if (!requireEnabled(req, res)) return;
      const input = signInSchema.parse(req.body);

      let identity: GoogleIdentity;
      try {
        identity = await verifyGoogleIdToken(input.credential, env.GOOGLE_AUTH_CLIENT_ID);
      } catch (error) {
        if (tokenFailure(req, res, error)) return;
        throw error;
      }

      const challenge = await findChallenge(req, identity, ["SIGN_IN", "SIGN_UP"], null);
      if (!challenge) return challengeFailure(req, res);

      const finish = async (userId: string, status: number): Promise<void> => {
        const tokens = await createSession(env, userId, { userAgent: req.header("user-agent") ?? null });
        res.clearCookie(BINDING_COOKIE, { path: BINDING_PATH });
        setSessionCookies(env, res, tokens);
        sendData(req, res, { status: "SIGNED_IN", user: tokens.user, csrfToken: tokens.csrfToken }, status);
      };

      // 1. A known Google identity signs in as the account it is linked to. The role comes from the database.
      const linked = await prisma.authIdentity.findUnique({
        where: { provider_subject: { provider: PROVIDER, subject: identity.subject } },
        include: { user: { select: { id: true, status: true } } },
      });
      if (linked) {
        if (!(await consume(prisma, challenge.id))) return challengeFailure(req, res);
        if (linked.user.status !== "ACTIVE") {
          fail(req, res, 403, "ACCOUNT_SUSPENDED", "This account is suspended. Contact support.");
          return;
        }
        await prisma.authIdentity.update({
          where: { id: linked.id },
          data: { lastLoginAt: new Date(), email: identity.email, displayName: identity.displayName, avatarUrl: identity.avatarUrl },
        });
        await finish(linked.userId, 200);
        return;
      }

      // 2. Same email on an existing account is not proof of ownership of that account. Never merge on email.
      const sameEmail = await prisma.user.findUnique({ where: { email: identity.email }, select: { id: true } });
      if (sameEmail) {
        await consume(prisma, challenge.id);
        fail(
          req,
          res,
          409,
          "ACCOUNT_LINK_REQUIRED",
          "An account with this email already exists. Sign in with your password, then link Google from your profile.",
        );
        return;
      }

      // 3. No account. Signing in does not create one.
      if (input.intent === "SIGN_IN") {
        await consume(prisma, challenge.id);
        fail(req, res, 404, "GOOGLE_ACCOUNT_NOT_FOUND", "No Zesk account uses this Google account yet. Create an account first.");
        return;
      }

      // 4. Sign-up. The challenge stays open until the person has accepted the terms and finished the form.
      const needsOrganization = input.role === "BRAND" && !input.organizationName;
      if (!input.role || !input.acceptTerms || needsOrganization) {
        sendData(req, res, {
          status: "ONBOARDING_REQUIRED",
          profile: { email: identity.email, displayName: identity.displayName, avatarUrl: identity.avatarUrl },
        });
        return;
      }

      const userId = newId("user");
      const role = input.role;
      const now = new Date();
      const created = await prisma.$transaction(async (tx) => {
        if (!(await consume(tx, challenge.id))) return false;
        await createAccount(tx, {
          userId,
          email: identity.email,
          passwordHash: null,
          emailVerifiedAt: now,
          termsAcceptedAt: now,
          displayName: identity.displayName ?? identity.email.split("@")[0] ?? "Member",
          avatarUrl: identity.avatarUrl,
          role,
          organizationName: role === "BRAND" ? input.organizationName : undefined,
        });
        await tx.authIdentity.create({
          data: {
            id: newId("authIdentity"),
            userId,
            provider: PROVIDER,
            subject: identity.subject,
            email: identity.email,
            emailVerified: true,
            displayName: identity.displayName,
            avatarUrl: identity.avatarUrl,
            lastLoginAt: now,
          },
        });
        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: userId,
            action: "ACCOUNT_CREATED_WITH_GOOGLE",
            targetType: "USER",
            targetId: userId,
            after: { role },
            requestId: req.requestId,
          },
        });
        return true;
      });
      if (!created) return challengeFailure(req, res);
      await finish(userId, 201);
    }),
  );

  router.get(
    "/methods",
    requireAuth,
    asyncRoute(async (req, res) => {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: req.auth!.userId },
        select: { passwordHash: true, identities: { where: { provider: PROVIDER } } },
      });
      const google = user.identities[0] ?? null;
      sendData(req, res, {
        password: { set: Boolean(user.passwordHash) },
        google: google
          ? { email: google.email, displayName: google.displayName, avatarUrl: google.avatarUrl, linkedAt: google.createdAt, lastLoginAt: google.lastLoginAt }
          : null,
        googleAvailable: enabled,
      });
    }),
  );

  router.post(
    "/google/link",
    requireAuth,
    limiter,
    asyncRoute(async (req, res) => {
      if (!requireEnabled(req, res)) return;
      const input = linkSchema.parse(req.body);
      const userId = req.auth!.userId;

      // Reauthentication: the session alone is not enough to attach a new way in.
      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
      if (!user.passwordHash || !(await verifyPassword(user.passwordHash, input.password))) {
        fail(req, res, 401, "REAUTH_FAILED", "That password is incorrect.");
        return;
      }

      let identity: GoogleIdentity;
      try {
        identity = await verifyGoogleIdToken(input.credential, env.GOOGLE_AUTH_CLIENT_ID);
      } catch (error) {
        if (tokenFailure(req, res, error)) return;
        throw error;
      }
      const challenge = await findChallenge(req, identity, ["LINK"], userId);
      if (!challenge || !(await consume(prisma, challenge.id))) return challengeFailure(req, res);
      res.clearCookie(BINDING_COOKIE, { path: BINDING_PATH });

      const [taken, mine] = await Promise.all([
        prisma.authIdentity.findUnique({ where: { provider_subject: { provider: PROVIDER, subject: identity.subject } } }),
        prisma.authIdentity.findUnique({ where: { userId_provider: { userId, provider: PROVIDER } } }),
      ]);
      if (mine) {
        fail(req, res, 409, "GOOGLE_ALREADY_LINKED", "A Google account is already linked. Disconnect it first.");
        return;
      }
      if (taken) {
        // Says nothing about who holds it.
        fail(req, res, 409, "GOOGLE_IDENTITY_IN_USE", "That Google account cannot be linked. Choose another.");
        return;
      }

      await prisma.$transaction([
        prisma.authIdentity.create({
          data: {
            id: newId("authIdentity"),
            userId,
            provider: PROVIDER,
            subject: identity.subject,
            email: identity.email,
            emailVerified: true,
            displayName: identity.displayName,
            avatarUrl: identity.avatarUrl,
          },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: userId,
            action: "AUTH_GOOGLE_LINKED",
            targetType: "USER",
            targetId: userId,
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { linked: true, email: identity.email }, 201);
    }),
  );

  router.delete(
    "/google/link",
    requireAuth,
    limiter,
    asyncRoute(async (req, res) => {
      const input = unlinkSchema.parse(req.body);
      const userId = req.auth!.userId;
      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });

      // Google is the only way in until a password exists. Removing it would lock the account.
      if (!user.passwordHash) {
        fail(req, res, 409, "LAST_SIGN_IN_METHOD", "Set a password before disconnecting Google. It is your only way to sign in.");
        return;
      }
      if (!(await verifyPassword(user.passwordHash, input.password))) {
        fail(req, res, 401, "REAUTH_FAILED", "That password is incorrect.");
        return;
      }

      const removed = await prisma.authIdentity.deleteMany({ where: { userId, provider: PROVIDER } });
      if (removed.count > 0) {
        await prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: userId,
            action: "AUTH_GOOGLE_UNLINKED",
            targetType: "USER",
            targetId: userId,
            requestId: req.requestId,
          },
        });
      }
      sendData(req, res, { linked: false });
    }),
  );

  /** Set a first password (reauthenticate with Google) or change one (reauthenticate with the current password). */
  router.post(
    "/password",
    requireAuth,
    limiter,
    asyncRoute(async (req, res) => {
      const input = passwordSchema.parse(req.body);
      const userId = req.auth!.userId;
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { passwordHash: true, identities: { where: { provider: PROVIDER } } },
      });

      if (user.passwordHash) {
        if (!input.currentPassword || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
          fail(req, res, 401, "REAUTH_FAILED", "Your current password is incorrect.");
          return;
        }
      } else {
        if (!requireEnabled(req, res)) return;
        const linked = user.identities[0];
        if (!input.credential || !linked) {
          fail(req, res, 401, "REAUTH_FAILED", "Confirm with Google to set a password.");
          return;
        }
        let identity: GoogleIdentity;
        try {
          identity = await verifyGoogleIdToken(input.credential, env.GOOGLE_AUTH_CLIENT_ID);
        } catch (error) {
          if (tokenFailure(req, res, error)) return;
          throw error;
        }
        const challenge = await findChallenge(req, identity, ["REAUTH"], userId);
        if (!challenge || !(await consume(prisma, challenge.id))) return challengeFailure(req, res);
        res.clearCookie(BINDING_COOKIE, { path: BINDING_PATH });
        if (identity.subject !== linked.subject) {
          fail(req, res, 401, "REAUTH_FAILED", "Confirm with the Google account linked to this profile.");
          return;
        }
      }

      const passwordHash = await hashPassword(input.newPassword);
      await prisma.$transaction([
        prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
        // Every other device signs in again with the new password.
        prisma.authSession.updateMany({
          where: { userId, revokedAt: null, id: { not: req.auth!.sessionId } },
          data: { revokedAt: new Date(), revokedReason: "PASSWORD_CHANGED" },
        }),
        prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: userId,
            action: user.passwordHash ? "AUTH_PASSWORD_CHANGED" : "AUTH_PASSWORD_SET",
            targetType: "USER",
            targetId: userId,
            requestId: req.requestId,
          },
        }),
      ]);
      sendData(req, res, { password: { set: true } });
    }),
  );

  return router;
}
