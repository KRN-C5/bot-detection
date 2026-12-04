import "dotenv/config";
import { createSign, generateKeyPairSync, randomUUID, type KeyObject } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv, parseEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { setGoogleKeySourceForTests } from "../../packages/auth/src/google.js";
import { createApp } from "../../apps/api/src/app.js";

/**
 * These tests sign their own ID tokens with a local key, so they prove ZESK's handling of a
 * Google identity (verification rules, challenge, linking, roles), not Google's side of the flow.
 * A real Google sign-in needs a configured client and a test account and is checked by hand.
 */

const CLIENT_ID = "test-client-0001.apps.googleusercontent.com";
const env = { ...getEnv(), GOOGLE_AUTH_CLIENT_ID: CLIENT_ID, ENABLE_DEMO_LOGINS: true };
const run = randomUUID().slice(0, 8);
const created: string[] = [];

let signingKey: KeyObject;
let strangerKey: KeyObject;

type Agent = ReturnType<typeof request.agent>;

/** A fresh app has a fresh rate limiter. */
function newAgent(): Agent {
  return request.agent(createApp(env));
}

function person(label: string) {
  return { sub: `sub-${run}-${label}`, email: `gtest-${run}-${label}@example.test`, name: `Test ${label}` };
}

interface TokenOptions {
  sub: string;
  email: string;
  name?: string;
  nonce?: string | undefined;
  audience?: string;
  issuer?: string;
  emailVerified?: boolean;
  /** Absolute expiry, seconds since the epoch. Defaults to five minutes from now. */
  expiresAt?: number;
  key?: KeyObject;
}

async function token(options: TokenOptions): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims: Record<string, unknown> = {
    iss: options.issuer ?? "https://accounts.google.com",
    aud: options.audience ?? CLIENT_ID,
    sub: options.sub,
    email: options.email,
    email_verified: options.emailVerified ?? true,
    name: options.name ?? "Test Person",
    picture: "https://lh3.googleusercontent.com/a/test-picture",
    iat: now,
    exp: options.expiresAt ?? now + 300,
  };
  if (options.nonce !== undefined) claims["nonce"] = options.nonce;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const signingInput = `${encode({ alg: "RS256", typ: "JWT", kid: "test-key" })}.${encode(claims)}`;
  const signature = createSign("RSA-SHA256").update(signingInput).sign(options.key ?? signingKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

async function challenge(agent: Agent, purpose: string, csrf?: string): Promise<string> {
  const call = agent.post("/api/v1/auth/google/challenge");
  if (csrf) call.set("x-csrf-token", csrf);
  const response = await call.send({ purpose });
  expect(response.status).toBe(200);
  return response.body.data.nonce as string;
}

async function signUp(agent: Agent, who: ReturnType<typeof person>, role: "CREATOR" | "BRAND", extra: Record<string, unknown> = {}) {
  const nonce = await challenge(agent, "SIGN_UP");
  const credential = await token({ ...who, nonce });
  const response = await agent
    .post("/api/v1/auth/google")
    .send({ credential, intent: "SIGN_UP", role, acceptTerms: true, ...extra });
  if (response.status === 201) created.push(response.body.data.user.id as string);
  return response;
}

async function passwordLogin(agent: Agent, email: string, password = "Demo#12345"): Promise<string> {
  const response = await agent.post("/api/v1/auth/login").send({ email, password });
  expect(response.status).toBe(200);
  return response.body.data.csrfToken as string;
}

beforeAll(async () => {
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
  signingKey = pair.privateKey;
  strangerKey = other.privateKey;
  setGoogleKeySourceForTests(pair.publicKey);
});

afterAll(async () => {
  setGoogleKeySourceForTests(null);
  await prisma.authIdentity.deleteMany({ where: { subject: { startsWith: `sub-${run}-` } } });
  // Leave no test accounts behind. Each step is best effort: a failure here must not fail the suite.
  for (const userId of created) {
    try {
      const memberships = await prisma.organizationMember.findMany({ where: { userId }, select: { organizationId: true } });
      await prisma.auditLog.deleteMany({ where: { actorId: userId } });
      await prisma.userRole.deleteMany({ where: { userId } });
      await prisma.organizationMember.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } });
      for (const { organizationId } of memberships) {
        await prisma.organizationBrand.deleteMany({ where: { organizationId } });
        await prisma.organization.delete({ where: { id: organizationId } });
      }
    } catch {
      // Not worth failing for.
    }
  }
  await prisma.$disconnect();
});

describe("sign-in page configuration", () => {
  it("publishes the client ID and nothing secret", async () => {
    const response = await newAgent().get("/api/v1/auth/config");
    expect(response.status).toBe(200);
    expect(response.body.data.google).toEqual({ enabled: true, clientId: CLIENT_ID, explainWhenDisabled: true });
    expect(JSON.stringify(response.body)).not.toMatch(/secret/i);
  });

  it("offers demo sign-in only where it is switched on", async () => {
    const on = await newAgent().get("/api/v1/auth/config");
    expect(on.body.data.demo.accounts).toHaveLength(3);

    const off = await request(createApp({ ...env, ENABLE_DEMO_LOGINS: false })).get("/api/v1/auth/config");
    expect(off.body.data.demo).toBeNull();

    // Even if a production process were handed the flag, the route still refuses.
    const production = await request(createApp({ ...env, APP_ENV: "production" })).get("/api/v1/auth/config");
    expect(production.body.data.demo).toBeNull();
    expect(production.body.data.google.explainWhenDisabled).toBe(false);
  });

  it("refuses to boot in production with demo sign-in on", () => {
    const base = { ...process.env, APP_ENV: "production", COOKIE_SECURE: "1", RAZORPAY_KEY_ID: "k", RAZORPAY_KEY_SECRET: "s" };
    expect(() => parseEnv({ ...base, ENABLE_DEMO_LOGINS: "1" })).toThrow(/ENABLE_DEMO_LOGINS/);
    expect(() => parseEnv({ ...base, ENABLE_DEMO_LOGINS: "0" })).not.toThrow();
  });

  it("refuses to share the YouTube client with sign-in", () => {
    expect(() => parseEnv({ ...process.env, GOOGLE_AUTH_CLIENT_ID: "same-client", YOUTUBE_CLIENT_ID: "same-client" })).toThrow(
      /own OAuth client/,
    );
  });

  it("is unavailable, not broken, when no client is configured", async () => {
    const agent = request.agent(createApp({ ...env, GOOGLE_AUTH_CLIENT_ID: "" }));
    const response = await agent.post("/api/v1/auth/google/challenge").send({ purpose: "SIGN_IN" });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("GOOGLE_AUTH_UNAVAILABLE");
  });
});

describe("registration with Google", () => {
  const creator = person("creator");
  const brand = person("brand");

  it("asks for onboarding before creating anything", async () => {
    const agent = newAgent();
    const nonce = await challenge(agent, "SIGN_UP");
    const credential = await token({ ...creator, nonce });
    const first = await agent.post("/api/v1/auth/google").send({ credential, intent: "SIGN_UP" });

    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe("ONBOARDING_REQUIRED");
    expect(first.body.data.profile.email).toBe(creator.email);
    expect(first.headers["set-cookie"]?.join(";") ?? "").not.toContain("clipx_at=");
    expect(await prisma.user.findUnique({ where: { email: creator.email } })).toBeNull();

    // The same token completes the sign-up once the terms are accepted.
    const second = await agent.post("/api/v1/auth/google").send({ credential, intent: "SIGN_UP", role: "CREATOR", acceptTerms: true });
    expect(second.status).toBe(201);
    created.push(second.body.data.user.id);
    expect(second.body.data.user.roles).toEqual(["CREATOR"]);
    expect(second.body.data.user.isAdmin).toBe(false);
  });

  it("creates a creator with no password, a verified email and recorded terms", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: creator.email }, include: { identities: true, socialAccounts: true } });
    expect(user.passwordHash).toBeNull();
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(user.termsAcceptedAt).not.toBeNull();
    expect(user.identities).toHaveLength(1);
    expect(user.identities[0]!.subject).toBe(creator.sub);
    // Signing in with Google connects no YouTube channel and stores no Google token.
    expect(user.socialAccounts).toHaveLength(0);
    expect(await prisma.socialCredential.count({ where: { socialAccount: { userId: user.id } } })).toBe(0);
    expect(Object.keys(user.identities[0]!).some((key) => /token/i.test(key))).toBe(false);
  });

  it("creates a brand owner with a workspace", async () => {
    const response = await signUp(newAgent(), brand, "BRAND", { organizationName: `Gtest ${run}` });
    expect(response.status).toBe(201);
    expect(response.body.data.user.roles).toContain("BRAND_OWNER");
    expect(response.body.data.user.activeWorkspace.type).toBe("BRAND");
    expect(response.body.data.user.isAdmin).toBe(false);
  });

  it("holds a brand at onboarding until it has a company name", async () => {
    const agent = newAgent();
    const who = person("brand-noname");
    const nonce = await challenge(agent, "SIGN_UP");
    const credential = await token({ ...who, nonce });
    const response = await agent.post("/api/v1/auth/google").send({ credential, intent: "SIGN_UP", role: "BRAND", acceptTerms: true });
    expect(response.body.data.status).toBe("ONBOARDING_REQUIRED");
    expect(await prisma.user.findUnique({ where: { email: who.email } })).toBeNull();
  });

  it.each(["PLATFORM_ADMIN", "SUPER_ADMIN", "ADMIN", "FINANCE_ADMIN", "SUPPORT_AGENT"])("cannot register as %s", async (role) => {
    const agent = newAgent();
    const who = person(`escalate-${role.toLowerCase()}`);
    const nonce = await challenge(agent, "SIGN_UP");
    const credential = await token({ ...who, nonce });
    const response = await agent.post("/api/v1/auth/google").send({ credential, intent: "SIGN_UP", role, acceptTerms: true });
    expect(response.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email: who.email } })).toBeNull();
  });

  it("ignores privilege fields a client adds", async () => {
    const who = person("extra-fields");
    const response = await signUp(newAgent(), who, "CREATOR", { isAdmin: true, roles: ["SUPER_ADMIN"], isPlatformOwner: true });
    expect(response.status).toBe(201);
    expect(response.body.data.user.roles).toEqual(["CREATOR"]);
    expect(response.body.data.user.isAdmin).toBe(false);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: who.email } });
    expect(user.isPlatformOwner).toBe(false);
  });

  it("does not create a second account for the same Google identity", async () => {
    const before = await prisma.user.count();
    // Same Google subject, and Google now reports a different email for it.
    const response = await signUp(newAgent(), { ...creator, email: `gtest-${run}-renamed@example.test` }, "BRAND", { organizationName: "Should not exist" });
    expect(response.status).toBe(200);
    expect(response.body.data.user.roles).toEqual(["CREATOR"]);
    expect(await prisma.user.count()).toBe(before);
  });
});

describe("sign-in with Google", () => {
  const who = person("returning");

  it("signs a linked identity in, keeps the session, and signs out", async () => {
    const first = await signUp(newAgent(), who, "CREATOR");
    expect(first.status).toBe(201);

    const agent = newAgent();
    const nonce = await challenge(agent, "SIGN_IN");
    const login = await agent.post("/api/v1/auth/google").send({ credential: await token({ ...who, nonce }), intent: "SIGN_IN" });
    expect(login.status).toBe(200);
    expect(login.body.data.status).toBe("SIGNED_IN");
    expect(login.body.data.user.id).toBe(first.body.data.user.id);
    const cookies = login.headers["set-cookie"]?.join(";") ?? "";
    expect(cookies).toContain("clipx_at=");
    expect(cookies).toContain("HttpOnly");

    const me = await agent.get("/api/v1/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe(who.email);

    const refreshed = await agent.post("/api/v1/auth/refresh").set("x-csrf-token", login.body.data.csrfToken);
    expect(refreshed.status).toBe(200);

    const out = await agent.post("/api/v1/auth/logout").set("x-csrf-token", refreshed.body.data.csrfToken);
    expect(out.status).toBe(200);
    expect((await agent.get("/api/v1/auth/me")).status).toBe(401);
  });

  it("does not create an account from the sign-in page", async () => {
    const agent = newAgent();
    const stranger = person("never-registered");
    const nonce = await challenge(agent, "SIGN_IN");
    const response = await agent.post("/api/v1/auth/google").send({ credential: await token({ ...stranger, nonce }), intent: "SIGN_IN" });
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("GOOGLE_ACCOUNT_NOT_FOUND");
    expect(await prisma.user.findUnique({ where: { email: stranger.email } })).toBeNull();
  });

  it("never merges into a password account that has the same email", async () => {
    const agent = newAgent();
    const nonce = await challenge(agent, "SIGN_UP");
    const credential = await token({ sub: `sub-${run}-takeover`, email: "admin@clipx.test", nonce });
    const response = await agent.post("/api/v1/auth/google").send({ credential, intent: "SIGN_UP", role: "CREATOR", acceptTerms: true });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("ACCOUNT_LINK_REQUIRED");
    expect(response.headers["set-cookie"]?.join(";") ?? "").not.toContain("clipx_at=");
    expect(await prisma.authIdentity.count({ where: { subject: `sub-${run}-takeover` } })).toBe(0);
  });

  it("refuses a suspended account", async () => {
    const suspended = person("suspended");
    const signup = await signUp(newAgent(), suspended, "CREATOR");
    await prisma.user.update({ where: { id: signup.body.data.user.id }, data: { status: "SUSPENDED" } });

    const agent = newAgent();
    const nonce = await challenge(agent, "SIGN_IN");
    const response = await agent.post("/api/v1/auth/google").send({ credential: await token({ ...suspended, nonce }), intent: "SIGN_IN" });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("ACCOUNT_SUSPENDED");
    expect(response.headers["set-cookie"]?.join(";") ?? "").not.toContain("clipx_at=");
  });

  it("leaves password sign-in working", async () => {
    const agent = newAgent();
    await passwordLogin(agent, "creator1@clipx.test");
    expect((await agent.get("/api/v1/auth/me")).status).toBe(200);
  });
});

describe("token verification", () => {
  const who = person("verify");

  async function attempt(build: (nonce: string) => Promise<string>) {
    const agent = newAgent();
    const nonce = await challenge(agent, "SIGN_IN");
    const response = await agent.post("/api/v1/auth/google").send({ credential: await build(nonce), intent: "SIGN_IN" });
    expect(response.headers["set-cookie"]?.join(";") ?? "").not.toContain("clipx_at=");
    return response;
  }

  it("rejects a token signed by someone else", async () => {
    const response = await attempt((nonce) => token({ ...who, nonce, key: strangerKey }));
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("GOOGLE_TOKEN_INVALID");
  });

  it("rejects a token issued for another application", async () => {
    const response = await attempt((nonce) => token({ ...who, nonce, audience: "other-app.apps.googleusercontent.com" }));
    expect(response.status).toBe(401);
  });

  it("rejects a token from another issuer", async () => {
    const response = await attempt((nonce) => token({ ...who, nonce, issuer: "https://accounts.example.com" }));
    expect(response.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const response = await attempt((nonce) => token({ ...who, nonce, expiresAt: Math.floor(Date.now() / 1000) - 600 }));
    expect(response.status).toBe(401);
    expect(response.body.error.message).toMatch(/expired/i);
  });

  it("rejects an unsigned token", async () => {
    const response = await attempt(async (nonce) => {
      const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const now = Math.floor(Date.now() / 1000);
      const body = { iss: "https://accounts.google.com", aud: CLIENT_ID, sub: who.sub, email: who.email, email_verified: true, nonce, iat: now, exp: now + 300 };
      return `${encode({ alg: "none", typ: "JWT" })}.${encode(body)}.`;
    });
    expect(response.status).toBe(401);
  });

  it("rejects an unverified email", async () => {
    const response = await attempt((nonce) => token({ ...who, nonce, emailVerified: false }));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("GOOGLE_EMAIL_UNVERIFIED");
  });

  it("rejects a token with no nonce, or one the server never issued", async () => {
    const missing = await attempt(() => token({ ...who }));
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe("GOOGLE_CHALLENGE_INVALID");

    const invented = await attempt(() => token({ ...who, nonce: "made-up-by-the-client" }));
    expect(invented.status).toBe(401);
  });

  it("rejects malformed input", async () => {
    const response = await newAgent().post("/api/v1/auth/google").send({ credential: "not-a-token", intent: "SIGN_IN" });
    expect(response.status).toBe(400);
  });
});

describe("replay and login CSRF", () => {
  const who = person("replay");

  it("accepts a token once", async () => {
    await signUp(newAgent(), who, "CREATOR");
    const agent = newAgent();
    const nonce = await challenge(agent, "SIGN_IN");
    const credential = await token({ ...who, nonce });

    const first = await agent.post("/api/v1/auth/google").send({ credential, intent: "SIGN_IN" });
    expect(first.status).toBe(200);

    // From the same, now signed-in browser, and from a browser with no session at all.
    const replay = await agent.post("/api/v1/auth/google").set("x-csrf-token", first.body.data.csrfToken).send({ credential, intent: "SIGN_IN" });
    expect(replay.status).toBe(401);
    const elsewhere = await newAgent().post("/api/v1/auth/google").send({ credential, intent: "SIGN_IN" });
    expect(elsewhere.status).toBe(401);
    expect(replay.body.error.code).toBe("GOOGLE_CHALLENGE_INVALID");
  });

  it("refuses a token in a browser that did not ask for the challenge", async () => {
    const victim = newAgent();
    const attackerNonce = await challenge(newAgent(), "SIGN_IN");
    const response = await victim.post("/api/v1/auth/google").send({ credential: await token({ ...who, nonce: attackerNonce }), intent: "SIGN_IN" });
    expect(response.status).toBe(401);
    expect(response.headers["set-cookie"]?.join(";") ?? "").not.toContain("clipx_at=");
  });

  it("refuses an expired challenge", async () => {
    const agent = newAgent();
    const nonce = await challenge(agent, "SIGN_IN");
    await prisma.authChallenge.updateMany({ where: { consumedAt: null, purpose: "SIGN_IN" }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const response = await agent.post("/api/v1/auth/google").send({ credential: await token({ ...who, nonce }), intent: "SIGN_IN" });
    expect(response.status).toBe(401);
  });

  it("stores only a hash of the nonce", async () => {
    const nonce = await challenge(newAgent(), "SIGN_IN");
    expect(await prisma.authChallenge.count({ where: { nonceHash: nonce } })).toBe(0);
  });
});

describe("account linking and sign-in methods", () => {
  const google = person("link");
  const email = "creator2@clipx.test";

  afterAll(async () => {
    await prisma.authIdentity.deleteMany({ where: { user: { email } } });
  });

  it("needs a session to start linking", async () => {
    const response = await newAgent().post("/api/v1/auth/google/challenge").send({ purpose: "LINK" });
    expect(response.status).toBe(401);
  });

  it("needs the CSRF header and the current password", async () => {
    const agent = newAgent();
    const csrf = await passwordLogin(agent, email);
    const nonce = await challenge(agent, "LINK", csrf);
    const credential = await token({ ...google, nonce });

    const noCsrf = await agent.post("/api/v1/auth/google/link").send({ credential, password: "Demo#12345" });
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe("CSRF_INVALID");

    const wrongPassword = await agent.post("/api/v1/auth/google/link").set("x-csrf-token", csrf).send({ credential, password: "wrong-password" });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe("REAUTH_FAILED");
    expect(await prisma.authIdentity.count({ where: { subject: google.sub } })).toBe(0);
  });

  it("will not link with a challenge meant for sign-in, or one issued to another account", async () => {
    const agent = newAgent();
    const csrf = await passwordLogin(agent, email);

    const signInNonce = await challenge(agent, "SIGN_IN", csrf);
    const wrongKind = await agent
      .post("/api/v1/auth/google/link")
      .set("x-csrf-token", csrf)
      .send({ credential: await token({ ...google, nonce: signInNonce }), password: "Demo#12345" });
    expect(wrongKind.status).toBe(401);

    const other = newAgent();
    const otherCsrf = await passwordLogin(other, "creator3@clipx.test");
    const otherNonce = await challenge(other, "LINK", otherCsrf);
    const crossAccount = await agent
      .post("/api/v1/auth/google/link")
      .set("x-csrf-token", csrf)
      .send({ credential: await token({ ...google, nonce: otherNonce }), password: "Demo#12345" });
    expect(crossAccount.status).toBe(401);
    expect(await prisma.authIdentity.count({ where: { subject: google.sub } })).toBe(0);
  });

  it("links after reauthentication, then signs in with Google as the same account", async () => {
    const agent = newAgent();
    const csrf = await passwordLogin(agent, email);
    const nonce = await challenge(agent, "LINK", csrf);
    const linked = await agent
      .post("/api/v1/auth/google/link")
      .set("x-csrf-token", csrf)
      .send({ credential: await token({ ...google, nonce }), password: "Demo#12345" });
    expect(linked.status).toBe(201);

    const methods = await agent.get("/api/v1/auth/methods");
    expect(methods.body.data.password.set).toBe(true);
    expect(methods.body.data.google.email).toBe(google.email);
    expect(JSON.stringify(methods.body)).not.toContain(google.sub);

    const fresh = newAgent();
    const signInNonce = await challenge(fresh, "SIGN_IN");
    const login = await fresh.post("/api/v1/auth/google").send({ credential: await token({ ...google, nonce: signInNonce }), intent: "SIGN_IN" });
    expect(login.status).toBe(200);
    expect(login.body.data.user.email).toBe(email);
    expect(login.body.data.user.roles).toContain("CREATOR");
  });

  it("will not link a Google identity that belongs to another account", async () => {
    const agent = newAgent();
    const csrf = await passwordLogin(agent, "creator3@clipx.test");
    const nonce = await challenge(agent, "LINK", csrf);
    const response = await agent
      .post("/api/v1/auth/google/link")
      .set("x-csrf-token", csrf)
      .send({ credential: await token({ ...google, nonce }), password: "Demo#12345" });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("GOOGLE_IDENTITY_IN_USE");
    expect(response.body.error.message).not.toContain(email);
  });

  it("disconnects Google only with the password", async () => {
    const agent = newAgent();
    const csrf = await passwordLogin(agent, email);
    const wrong = await agent.delete("/api/v1/auth/google/link").set("x-csrf-token", csrf).send({ password: "wrong-password" });
    expect(wrong.status).toBe(401);

    const done = await agent.delete("/api/v1/auth/google/link").set("x-csrf-token", csrf).send({ password: "Demo#12345" });
    expect(done.status).toBe(200);
    expect((await agent.get("/api/v1/auth/methods")).body.data.google).toBeNull();
  });

  it("will not remove the only way to sign in, until a password is set with Google reauthentication", async () => {
    const only = person("google-only");
    const agent = newAgent();
    const signup = await signUp(agent, only, "CREATOR");
    const csrf = signup.body.data.csrfToken as string;

    const blocked = await agent.delete("/api/v1/auth/google/link").set("x-csrf-token", csrf).send({ password: "anything" });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("LAST_SIGN_IN_METHOD");

    const newPassword = "Fresh#Password12";
    const noProof = await agent.post("/api/v1/auth/password").set("x-csrf-token", csrf).send({ newPassword });
    expect(noProof.status).toBe(401);

    // Another Google account cannot stand in for the linked one.
    const otherNonce = await challenge(agent, "REAUTH", csrf);
    const impostor = await agent
      .post("/api/v1/auth/password")
      .set("x-csrf-token", csrf)
      .send({ newPassword, credential: await token({ ...person("impostor"), nonce: otherNonce }) });
    expect(impostor.status).toBe(401);

    const nonce = await challenge(agent, "REAUTH", csrf);
    const set = await agent
      .post("/api/v1/auth/password")
      .set("x-csrf-token", csrf)
      .send({ newPassword, credential: await token({ ...only, nonce }) });
    expect(set.status).toBe(200);

    const byPassword = newAgent();
    await passwordLogin(byPassword, only.email, newPassword);

    const unlink = await agent.delete("/api/v1/auth/google/link").set("x-csrf-token", csrf).send({ password: newPassword });
    expect(unlink.status).toBe(200);
  });

  it("changes a password only with the current one", async () => {
    const who = person("change-password");
    const agent = newAgent();
    const signup = await signUp(agent, who, "CREATOR");
    const csrf = signup.body.data.csrfToken as string;
    const nonce = await challenge(agent, "REAUTH", csrf);
    await agent.post("/api/v1/auth/password").set("x-csrf-token", csrf).send({ newPassword: "First#Password12", credential: await token({ ...who, nonce }) });

    const wrong = await agent.post("/api/v1/auth/password").set("x-csrf-token", csrf).send({ newPassword: "Second#Password12", currentPassword: "nope" });
    expect(wrong.status).toBe(401);
    const weak = await agent.post("/api/v1/auth/password").set("x-csrf-token", csrf).send({ newPassword: "short", currentPassword: "First#Password12" });
    expect(weak.status).toBe(400);
    const ok = await agent.post("/api/v1/auth/password").set("x-csrf-token", csrf).send({ newPassword: "Second#Password12", currentPassword: "First#Password12" });
    expect(ok.status).toBe(200);
  });
});
