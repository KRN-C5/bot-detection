import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { loginSchema, registerSchema } from "@clipx/contracts";
import type { Env } from "@clipx/config";
import { hashPassword, verifyPassword, burnPasswordCheck } from "@clipx/auth";
import { createSession, revokeSession, rotateRefreshToken, switchWorkspace } from "@clipx/auth";
import { prisma } from "@clipx/database";
import { newId, slugify } from "@clipx/utilities";
import { asyncRoute, requireAuth } from "../http/context.js";
import { sendData } from "../http/errors.js";
import { clearSessionCookies, setSessionCookies } from "../http/cookies.js";

const authLimiter = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: "RATE_LIMITED", message: "Too many attempts. Wait a minute and try again." },
  },
});

function usernameSeed(displayName: string): string {
  const base = displayName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 18) || "creator";
  return `${base}${Math.floor(Math.random() * 900 + 100)}`;
}

export function authRouter(env: Env): Router {
  const router = Router();

  router.post(
    "/register",
    authLimiter,
    asyncRoute(async (req, res) => {
      const input = registerSchema.parse(req.body);

      const existing = await prisma.user.findUnique({ where: { email: input.email } });
      if (existing) {
        res.status(409).json({
          success: false,
          error: {
            code: "VALIDATION_FAILED",
            message: "Could not create an account with those details.",
            requestId: req.requestId,
          },
        });
        return;
      }

      const passwordHash = await hashPassword(input.password);
      const userId = newId("user");
      const emailVerifiedAt = env.APP_ENV === "development" || env.APP_ENV === "test" ? new Date() : null;

      await prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: { id: userId, email: input.email, passwordHash, emailVerifiedAt },
        });
        await tx.userProfile.create({
          data: { userId, displayName: input.displayName, countryCode: "IN" },
        });

        if (input.role === "CREATOR") {
          await tx.creatorProfile.create({
            data: { userId, username: usernameSeed(input.displayName), niche: [], languages: ["English"] },
          });
          await tx.userRole.create({
            data: { id: newId("user"), userId, roleId: "rol_creator" },
          });
        } else {
          const orgId = newId("organization");
          const orgName = input.organizationName ?? `${input.displayName}'s workspace`;
          await tx.organization.create({
            data: {
              id: orgId,
              type: "BRAND",
              name: orgName,
              slug: `${slugify(orgName)}-${Math.floor(Math.random() * 9000 + 1000)}`,
            },
          });
          await tx.organizationBrand.create({
            data: { id: newId("brand"), organizationId: orgId, name: orgName, slug: `${slugify(orgName)}-brand` },
          });
          await tx.organizationMember.create({
            data: {
              id: newId("member"),
              organizationId: orgId,
              userId,
              roleKey: "BRAND_OWNER",
            },
          });
          await tx.userRole.create({
            data: { id: newId("user"), userId, roleId: "rol_brand_owner", organizationId: orgId },
          });
          await tx.user.update({ where: { id: userId }, data: { defaultWorkspaceId: orgId } });
        }
      });

      const tokens = await createSession(env, userId, {
        userAgent: req.header("user-agent") ?? null,
      });
      setSessionCookies(env, res, tokens);
      sendData(req, res, { user: tokens.user, csrfToken: tokens.csrfToken }, 201);
    }),
  );

  router.post(
    "/login",
    authLimiter,
    asyncRoute(async (req, res) => {
      const input = loginSchema.parse(req.body);
      const user = await prisma.user.findUnique({ where: { email: input.email } });

      if (!user || !user.passwordHash) {
        await burnPasswordCheck(input.password);
        res.status(401).json({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Email or password is incorrect.",
            requestId: req.requestId,
          },
        });
        return;
      }

      const valid = await verifyPassword(user.passwordHash, input.password);
      if (!valid) {
        res.status(401).json({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Email or password is incorrect.",
            requestId: req.requestId,
          },
        });
        return;
      }

      if (user.status !== "ACTIVE") {
        res.status(403).json({
          success: false,
          error: {
            code: "ACCOUNT_SUSPENDED",
            message: "This account is suspended. Contact support.",
            requestId: req.requestId,
          },
        });
        return;
      }

      const tokens = await createSession(env, user.id, {
        userAgent: req.header("user-agent") ?? null,
      });
      setSessionCookies(env, res, tokens);
      sendData(req, res, { user: tokens.user, csrfToken: tokens.csrfToken });
    }),
  );

  router.post(
    "/refresh",
    asyncRoute(async (req, res) => {
      const raw = typeof req.cookies?.["clipx_rt"] === "string" ? req.cookies["clipx_rt"] : null;
      if (!raw) {
        res.status(401).json({
          success: false,
          error: { code: "AUTH_REQUIRED", message: "Session expired. Sign in again.", requestId: req.requestId },
        });
        return;
      }

      const tokens = await rotateRefreshToken(env, raw);
      if (!tokens) {
        clearSessionCookies(res);
        res.status(401).json({
          success: false,
          error: { code: "AUTH_REQUIRED", message: "Session expired. Sign in again.", requestId: req.requestId },
        });
        return;
      }

      setSessionCookies(env, res, tokens);
      sendData(req, res, { user: tokens.user, csrfToken: tokens.csrfToken });
    }),
  );

  router.post(
    "/logout",
    requireAuth,
    asyncRoute(async (req, res) => {
      await revokeSession(req.auth!.sessionId);
      clearSessionCookies(res);
      sendData(req, res, { signedOut: true });
    }),
  );

  router.get(
    "/me",
    requireAuth,
    asyncRoute(async (req, res) => {
      sendData(req, res, { user: req.auth!.user });
    }),
  );

  router.get(
    "/sessions",
    requireAuth,
    asyncRoute(async (req, res) => {
      const sessions = await prisma.authSession.findMany({
        where: { userId: req.auth!.userId, revokedAt: null },
        orderBy: { lastUsedAt: "desc" },
        select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true },
      });
      sendData(req, res, { sessions });
    }),
  );

  router.post(
    "/workspaces/switch",
    requireAuth,
    asyncRoute(async (req, res) => {
      const organizationId = typeof req.body?.organizationId === "string" ? req.body.organizationId : "";
      const user = await switchWorkspace(req.auth!.userId, organizationId);
      if (!user) {
        res.status(403).json({
          success: false,
          error: {
            code: "ORGANIZATION_ACCESS_DENIED",
            message: "You do not have access to that workspace.",
            requestId: req.requestId,
          },
        });
        return;
      }
      const tokens = await createSession(env, req.auth!.userId, { userAgent: req.header("user-agent") ?? null });
      setSessionCookies(env, res, tokens);
      sendData(req, res, { user });
    }),
  );

  return router;
}
