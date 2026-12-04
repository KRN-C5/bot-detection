import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv, parseEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";
import { useOAuthFetch } from "../../apps/api/src/content-runtime.js";
import { resolveOwningAccount } from "../../apps/api/src/youtube-accounts.js";
import type { OAuthFetch } from "../../packages/integrations/src/index.js";

/**
 * Google is replaced by a local stand-in, so these prove ZESK's side of connecting a channel:
 * the state and browser binding, what is stored and how, who may touch an account, and that a
 * public link never establishes ownership. Google's own consent screen is checked by hand.
 */

const run = randomUUID().slice(0, 8);
const CALLBACK = "http://localhost:4000/api/v1/social-accounts/youtube/callback";
const env = {
  ...getEnv(),
  FEATURE_YOUTUBE_CONNECT: true,
  FEATURE_YOUTUBE_ANALYTICS: true,
  YOUTUBE_CLIENT_ID: "yt-test-client.apps.googleusercontent.com",
  YOUTUBE_CLIENT_SECRET: "test-client-secret",
  YOUTUBE_REDIRECT_URI: CALLBACK,
};
const channelId = (label: string) => `UC${`${run}${label}`.padEnd(22, "0").slice(0, 22)}`;
const CHANNEL = channelId("own");
const ACCESS = `access-${run}`;
const REFRESH = `refresh-${run}`;
const OWN_VIDEO = `own${run}`.slice(0, 11);
const OTHER_VIDEO = `oth${run}`.slice(0, 11);

type Agent = ReturnType<typeof request.agent>;
interface Google {
  channels: Array<{ id: string; title: string; customUrl?: string }>;
  scope: string;
  tokenStatus: number;
  tokenError: string;
  refreshes: number;
  revoked: string[];
  seen: Array<{ url: string; body: string; authorization: string }>;
}
let google: Google;

function resetGoogle(): void {
  google = {
    channels: [{ id: CHANNEL, title: "Run Channel", customUrl: "@runchannel" }],
    scope: "https://www.googleapis.com/auth/youtube.readonly",
    tokenStatus: 200,
    tokenError: "invalid_grant",
    refreshes: 0,
    revoked: [],
    seen: [],
  };
}

const reply = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body });
const video = (id: string, channel: string) => ({
  id,
  snippet: { channelId: channel, title: `Video ${id}`, publishedAt: "2026-11-20T10:00:00Z", thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } } },
  statistics: { viewCount: "1200", likeCount: "34" },
  contentDetails: { duration: "PT45S" },
  status: { privacyStatus: "public", embeddable: true },
});

const fakeGoogle: OAuthFetch = async (input, init) => {
  const url = new URL(input);
  const body = init?.body ?? "";
  google.seen.push({ url: input, body, authorization: init?.headers?.["authorization"] ?? "" });
  if (url.href.startsWith("https://oauth2.googleapis.com/token")) {
    const form = new URLSearchParams(body);
    if (form.get("grant_type") === "refresh_token") google.refreshes += 1;
    if (google.tokenStatus !== 200) return reply(google.tokenStatus, { error: google.tokenError });
    return reply(200, { access_token: ACCESS, expires_in: 3600, scope: google.scope, token_type: "Bearer", ...(form.get("grant_type") === "authorization_code" ? { refresh_token: REFRESH } : {}) });
  }
  if (url.href.startsWith("https://oauth2.googleapis.com/revoke")) {
    google.revoked.push(new URLSearchParams(body).get("token") ?? "");
    return reply(200, {});
  }
  if (url.pathname === "/youtube/v3/channels") {
    return reply(200, {
      items: google.channels.map((channel) => ({
        id: channel.id,
        snippet: { title: channel.title, customUrl: channel.customUrl, thumbnails: { default: { url: "https://yt3.ggpht.com/test-picture" } } },
        statistics: { subscriberCount: "5300", videoCount: "2", hiddenSubscriberCount: false },
        contentDetails: { relatedPlaylists: { uploads: `UU${channel.id.slice(2)}` } },
      })),
    });
  }
  if (url.pathname === "/youtube/v3/playlistItems") return reply(200, { items: [{ contentDetails: { videoId: OWN_VIDEO } }] });
  if (url.pathname === "/youtube/v3/videos") {
    const known: Record<string, unknown> = { [OWN_VIDEO]: video(OWN_VIDEO, CHANNEL), [OTHER_VIDEO]: video(OTHER_VIDEO, channelId("stranger")) };
    return reply(200, { items: (url.searchParams.get("id") ?? "").split(",").map((id) => known[id]).filter(Boolean) });
  }
  return reply(404, {});
};

const newAgent = (): Agent => request.agent(createApp(env));

/**
 * Sign-in is rate limited across the whole process, so each person signs in once and every
 * later "browser" is handed that session's cookies. A browser gets its own jar either way,
 * which is what the binding checks below depend on.
 */
const sessions = new Map<string, { cookies: string[]; csrf: string; userId: string }>();
async function login(agent: Agent, email: string): Promise<{ csrf: string; userId: string }> {
  let session = sessions.get(email);
  if (!session) {
    const response = await request(createApp(env)).post("/api/v1/auth/login").send({ email, password: "Demo#12345" });
    expect(response.status, `login ${email}`).toBe(200);
    session = { cookies: response.headers["set-cookie"] as unknown as string[], csrf: response.body.data.csrfToken as string, userId: response.body.data.user.id as string };
    sessions.set(email, session);
  }
  (agent as unknown as { jar: { setCookies(cookies: string[], domain: string, path: string): void } }).jar.setCookies(session.cookies, "127.0.0.1", "/api/v1/auth/login");
  return { csrf: session.csrf, userId: session.userId };
}

async function start(agent: Agent, csrf: string): Promise<{ state: string; url: URL }> {
  const response = await agent.post("/api/v1/social-accounts/youtube/connect").set("x-csrf-token", csrf).send({});
  expect(response.status).toBe(200);
  const url = new URL(response.body.data.authorizationUrl as string);
  return { state: url.searchParams.get("state")!, url };
}

const outcome = (response: { status: number; headers: Record<string, string> }): string => {
  expect(response.status).toBe(303);
  const target = new URL(response.headers["location"]!);
  expect(`${target.origin}${target.pathname}${target.hash}`).toBe(`${env.APP_URL}/app/profile#profile-accounts`);
  return target.searchParams.get("youtube") ?? "";
};

async function connect(agent: Agent, csrf: string): Promise<string> {
  const { state } = await start(agent, csrf);
  return outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ state, code: "auth-code" }));
}

const myAccount = (userId: string) => prisma.socialAccount.findFirst({ where: { userId, platform: "YOUTUBE", externalAccountId: { startsWith: `UC${run}` } }, include: { credentials: true } });

let creatorA = "";
let creatorB = "";

beforeAll(async () => {
  useOAuthFetch(fakeGoogle);
  const creators = await prisma.user.findMany({ where: { email: { in: ["creator1@clipx.test", "creator2@clipx.test"] } }, select: { email: true } });
  expect(creators.length, "two seeded creators").toBe(2);
  creatorA = "creator1@clipx.test";
  creatorB = "creator2@clipx.test";
});

afterEach(async () => {
  resetGoogle();
  const mine = await prisma.socialAccount.findMany({ where: { externalAccountId: { startsWith: `UC${run}` } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { targetId: { in: mine.map((row) => row.id) } } });
  await prisma.socialAccount.deleteMany({ where: { id: { in: mine.map((row) => row.id) } } });
});

afterAll(async () => {
  useOAuthFetch(null);
  await prisma.oAuthState.deleteMany({ where: { redirectUri: CALLBACK, createdAt: { gt: new Date(Date.now() - 600_000) } } });
  await prisma.$disconnect();
});

resetGoogle();

describe("configuration", () => {
  it("refuses to start with connection switched on but no client, or a callback that is not the API's own", () => {
    const base = { ...process.env, FEATURE_YOUTUBE_CONNECT: "1", FEATURE_YOUTUBE_ANALYTICS: "0", YOUTUBE_CLIENT_ID: "a", YOUTUBE_CLIENT_SECRET: "b", YOUTUBE_REDIRECT_URI: CALLBACK, API_URL: "http://localhost:4000" };
    expect(() => parseEnv(base)).not.toThrow();
    expect(() => parseEnv({ ...base, YOUTUBE_CLIENT_SECRET: "" })).toThrow(/FEATURE_YOUTUBE_CONNECT/);
    expect(() => parseEnv({ ...base, YOUTUBE_REDIRECT_URI: "http://localhost:3000/callback" })).toThrow(/YOUTUBE_REDIRECT_URI/);
    expect(() => parseEnv({ ...base, FEATURE_YOUTUBE_CONNECT: "0", FEATURE_YOUTUBE_ANALYTICS: "1" })).toThrow(/FEATURE_YOUTUBE_ANALYTICS/);
  });

  it("with the flag off, YouTube is listed as unavailable and connecting is refused", async () => {
    const agent = request.agent(createApp({ ...env, FEATURE_YOUTUBE_CONNECT: false, FEATURE_YOUTUBE_ANALYTICS: false }));
    const { csrf } = await login(agent, creatorA);
    const list = await agent.get("/api/v1/me/social-accounts");
    expect(list.body.data.connect.platforms.find((row: { platform: string }) => row.platform === "YOUTUBE").status).toBe("NOT_CONFIGURED");
    const response = await agent.post("/api/v1/social-accounts/youtube/connect").set("x-csrf-token", csrf).send({});
    expect(response.status).toBe(503);
  });
});

describe("starting an authorization", () => {
  it("needs a signed-in creator and a CSRF token", async () => {
    expect((await newAgent().post("/api/v1/social-accounts/youtube/connect").send({})).status).toBe(401);
    const agent = newAgent();
    await login(agent, creatorA);
    expect((await agent.post("/api/v1/social-accounts/youtube/connect").send({})).status).toBe(403);
    const brand = newAgent();
    const { csrf } = await login(brand, "brand@clipx.test");
    expect((await brand.post("/api/v1/social-accounts/youtube/connect").set("x-csrf-token", csrf).send({})).status).toBe(403);
  });

  it("sends the browser to Google with one read-only scope, PKCE, and a state that is stored only as a hash", async () => {
    const agent = newAgent();
    const { csrf } = await login(agent, creatorA);
    const { url, state } = await start(agent, csrf);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: env.YOUTUBE_CLIENT_ID,
      redirect_uri: CALLBACK,
      response_type: "code",
      scope: "https://www.googleapis.com/auth/youtube.readonly",
      code_challenge_method: "S256",
      access_type: "offline",
    });
    expect(url.href).not.toContain(env.YOUTUBE_CLIENT_SECRET);
    expect(await prisma.oAuthState.findUnique({ where: { id: state } })).toBeNull();
    const stored = await prisma.oAuthState.findFirstOrThrow({ where: { redirectUri: CALLBACK }, orderBy: { createdAt: "desc" } });
    expect(stored.codeVerifier).toMatch(/^v1\./);
    expect(stored.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(10 * 60_000);
  });
});

describe("the callback", () => {
  it("connects the channel Google reports, stores only encrypted tokens, and shows it to its owner", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    const usersBefore = await prisma.user.count();
    expect(await connect(agent, csrf)).toBe("connected");
    expect(await prisma.user.count()).toBe(usersBefore);

    const exchange = google.seen.find((call) => call.url.startsWith("https://oauth2.googleapis.com/token"))!;
    const form = new URLSearchParams(exchange.body);
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("redirect_uri")).toBe(CALLBACK);
    expect(form.get("code_verifier")!.length).toBeGreaterThan(40);

    const account = (await myAccount(userId))!;
    expect(account).toMatchObject({ externalAccountId: CHANNEL, handle: "@runchannel", displayName: "Run Channel", status: "CONNECTED", videoCount: 2 });
    expect(account.subscriberCount).toBe(5300n);
    expect(account.ownershipVerifiedAt).not.toBeNull();
    const access = Buffer.from(account.credentials!.accessTokenEnc).toString("utf8");
    const refresh = Buffer.from(account.credentials!.refreshTokenEnc!).toString("utf8");
    expect(access).toMatch(/^v1\./);
    expect(access).not.toContain(ACCESS);
    expect(refresh).not.toContain(REFRESH);
    expect(account.credentials!.scopes).toEqual(["https://www.googleapis.com/auth/youtube.readonly"]);

    const list = await agent.get("/api/v1/me/social-accounts");
    const text = JSON.stringify(list.body);
    expect(text).not.toContain(ACCESS);
    expect(text).not.toContain(REFRESH);
    const view = list.body.data.items.find((item: { id: string }) => item.id === account.id);
    expect(view).toMatchObject({ platform: "YOUTUBE", displayName: "Run Channel", handle: "@runchannel", state: "connected", managed: true, subscriberCount: "5300", videoCount: 2, channelUrl: `https://www.youtube.com/channel/${CHANNEL}` });
    expect(await prisma.auditLog.count({ where: { action: "SOCIAL_ACCOUNT_CONNECTED", targetId: account.id } })).toBe(1);
  });

  it("a state works once, and only in the browser that started it", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    const first = await start(agent, csrf);
    // Another browser, even one signed in as the same person, does not hold the binding cookie.
    const elsewhere = newAgent();
    await login(elsewhere, creatorA);
    expect(outcome(await elsewhere.get("/api/v1/social-accounts/youtube/callback").query({ state: first.state, code: "auth-code" }))).toBe("expired");
    expect(outcome(await newAgent().get("/api/v1/social-accounts/youtube/callback").query({ state: first.state, code: "auth-code" }))).toBe("expired");
    expect(await myAccount(userId)).toBeNull();

    const second = await start(agent, csrf);
    expect(outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ state: second.state, code: "auth-code" }))).toBe("connected");
    expect(outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ state: second.state, code: "auth-code" }))).toBe("expired");
    expect(outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ state: "made-up", code: "auth-code" }))).toBe("expired");
    expect(outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ code: "auth-code" }))).toBe("expired");
  });

  it("an attempt started by one person cannot be finished into another person's session", async () => {
    const attacker = newAgent();
    const a = await login(attacker, creatorA);
    const { state } = await start(attacker, a.csrf);
    const victim = newAgent();
    const b = await login(victim, creatorB);
    expect(outcome(await victim.get("/api/v1/social-accounts/youtube/callback").query({ state, code: "auth-code" }))).toBe("expired");
    expect(await myAccount(a.userId)).toBeNull();
    expect(await myAccount(b.userId)).toBeNull();
  });

  it("an expired state is refused", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    const { state } = await start(agent, csrf);
    await prisma.oAuthState.updateMany({ where: { userId, consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ state, code: "auth-code" }))).toBe("expired");
  });

  it("cancelling, withholding the permission, having no channel and a provider failure each end cleanly with nothing stored", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);

    let attempt = await start(agent, csrf);
    expect(outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ state: attempt.state, error: "access_denied" }))).toBe("cancelled");

    google.scope = "openid";
    expect(await connect(agent, csrf)).toBe("permission_denied");
    expect(google.revoked).toContain(REFRESH);

    resetGoogle();
    google.channels = [];
    expect(await connect(agent, csrf)).toBe("no_channel");
    expect(google.revoked).toContain(REFRESH);

    resetGoogle();
    google.tokenStatus = 500;
    expect(await connect(agent, csrf)).toBe("provider_error");

    resetGoogle();
    google.tokenStatus = 400;
    attempt = await start(agent, csrf);
    expect(outcome(await agent.get("/api/v1/social-accounts/youtube/callback").query({ state: attempt.state, code: "used-code" }))).toBe("expired");

    expect(await myAccount(userId)).toBeNull();
  });

  it("a channel already connected to one account cannot be connected to another", async () => {
    const first = newAgent();
    const a = await login(first, creatorA);
    expect(await connect(first, a.csrf)).toBe("connected");
    const second = newAgent();
    const b = await login(second, creatorB);
    expect(await connect(second, b.csrf)).toBe("channel_in_use");
    expect(await myAccount(b.userId)).toBeNull();
    expect((await myAccount(a.userId))!.status).toBe("CONNECTED");
    // Google keeps one grant per person and app. Revoking the refused attempt would cut the first account's connection.
    expect(google.revoked).toEqual([]);
  });
});

describe("a connected channel", () => {
  it("is invisible and untouchable to anyone but its owner", async () => {
    const owner = newAgent();
    const a = await login(owner, creatorA);
    await connect(owner, a.csrf);
    const account = (await myAccount(a.userId))!;

    const other = newAgent();
    const b = await login(other, creatorB);
    const list = await other.get("/api/v1/me/social-accounts");
    expect(list.body.data.items.some((item: { id: string }) => item.id === account.id)).toBe(false);
    expect((await other.get(`/api/v1/social-accounts/${account.id}/videos`)).status).toBe(404);
    expect((await other.post(`/api/v1/social-accounts/${account.id}/refresh`).set("x-csrf-token", b.csrf).send({})).status).toBe(404);
    expect((await other.delete(`/api/v1/social-accounts/${account.id}`).set("x-csrf-token", b.csrf)).status).toBe(404);
    expect((await newAgent().get(`/api/v1/social-accounts/${account.id}/videos`)).status).toBe(401);
    expect((await myAccount(a.userId))!.status).toBe("CONNECTED");
  });

  it("lists the owner's own videos with YouTube's counts, and refreshes the channel", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    await connect(agent, csrf);
    const account = (await myAccount(userId))!;

    const videos = await agent.get(`/api/v1/social-accounts/${account.id}/videos`);
    expect(videos.status).toBe(200);
    expect(videos.body.data.statistics).toBe(true);
    expect(videos.body.data.items).toHaveLength(1);
    expect(videos.body.data.items[0]).toMatchObject({ id: OWN_VIDEO, url: `https://www.youtube.com/watch?v=${OWN_VIDEO}`, views: "1200", likes: "34", comments: null, durationSeconds: 45, playable: true, submissionId: null });
    expect(videos.body.data.items[0].embed.src).toContain(`https://www.youtube-nocookie.com/embed/${OWN_VIDEO}`);
    expect(google.seen.filter((call) => call.url.includes("/youtube/v3/")).every((call) => call.authorization === `Bearer ${ACCESS}`)).toBe(true);

    google.channels = [{ id: CHANNEL, title: "Renamed Channel", customUrl: "@renamed" }];
    const refreshed = await agent.post(`/api/v1/social-accounts/${account.id}/refresh`).set("x-csrf-token", csrf).send({});
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.account).toMatchObject({ displayName: "Renamed Channel", handle: "@renamed" });
  });

  it("renews an expired access token with the refresh token, and asks for a reconnect when Google has withdrawn the grant", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    await connect(agent, csrf);
    const account = (await myAccount(userId))!;

    await prisma.socialCredential.update({ where: { socialAccountId: account.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await agent.get(`/api/v1/social-accounts/${account.id}/videos`)).status).toBe(200);
    expect(google.refreshes).toBe(1);
    const renewed = await prisma.socialCredential.findUniqueOrThrow({ where: { socialAccountId: account.id } });
    expect(renewed.expiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(renewed.refreshTokenEnc).not.toBeNull();

    await prisma.socialCredential.update({ where: { socialAccountId: account.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    google.tokenStatus = 400;
    const refused = await agent.get(`/api/v1/social-accounts/${account.id}/videos`);
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe("SOCIAL_ACCOUNT_NOT_CONNECTED");
    const after = (await myAccount(userId))!;
    expect(after).toMatchObject({ status: "NEEDS_RECONNECT", ownershipVerifiedAt: null, credentials: null });
    const list = await agent.get("/api/v1/me/social-accounts");
    expect(list.body.data.items.find((item: { id: string }) => item.id === account.id)).toMatchObject({ state: "error", managed: false });

    // Reconnecting restores the same account, not a second one.
    resetGoogle();
    expect(await connect(agent, csrf)).toBe("connected");
    const again = (await myAccount(userId))!;
    expect(again.id).toBe(account.id);
    expect(again.status).toBe("CONNECTED");
    expect(await prisma.auditLog.count({ where: { action: "SOCIAL_ACCOUNT_RECONNECTED", targetId: account.id } })).toBe(1);
  });

  it("disconnecting deletes the tokens, tells Google, and leaves no account behind", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    await connect(agent, csrf);
    const account = (await myAccount(userId))!;
    expect((await agent.delete(`/api/v1/social-accounts/${account.id}`)).status).toBe(403);
    const removed = await agent.delete(`/api/v1/social-accounts/${account.id}`).set("x-csrf-token", csrf);
    expect(removed.status).toBe(200);
    expect(removed.body.data).toEqual({ disconnected: true, revokedAtProvider: true });
    expect(google.revoked).toEqual([REFRESH]);
    expect(await prisma.socialCredential.count({ where: { socialAccountId: account.id } })).toBe(0);
    expect(await myAccount(userId)).toBeNull();
    await prisma.auditLog.deleteMany({ where: { targetId: account.id } });
  });

  it("an account recorded by the review team cannot be removed from here", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    const seeded = await prisma.socialAccount.findFirst({ where: { userId, credentials: null, status: "CONNECTED" } });
    if (!seeded) return;
    expect((await agent.delete(`/api/v1/social-accounts/${seeded.id}`).set("x-csrf-token", csrf)).status).toBe(422);
    expect(await prisma.socialAccount.count({ where: { id: seeded.id } })).toBe(1);
  });
});

describe("ownership of a submitted video", () => {
  it("comes from YouTube's answer for the connected channel, never from the link being public", async () => {
    const agent = newAgent();
    const { csrf, userId } = await login(agent, creatorA);
    await connect(agent, csrf);
    const account = (await myAccount(userId))!;
    const base = { creatorId: userId, platform: "YOUTUBE" };

    // On the creator's channel: attached, with or without naming the account.
    expect(await resolveOwningAccount({ ...base, externalContentId: OWN_VIDEO })).toBe(account.id);
    expect(await resolveOwningAccount({ ...base, externalContentId: OWN_VIDEO, socialAccountId: account.id })).toBe(account.id);
    // A real, public video on someone else's channel: no ownership, and an explicit claim is refused.
    expect(await resolveOwningAccount({ ...base, externalContentId: OTHER_VIDEO })).toBeNull();
    await expect(resolveOwningAccount({ ...base, externalContentId: OTHER_VIDEO, socialAccountId: account.id })).rejects.toMatchObject({ code: "SOCIAL_OWNERSHIP_MISMATCH" });
    // A video YouTube does not return at all.
    await expect(resolveOwningAccount({ ...base, externalContentId: "missing00000", socialAccountId: account.id })).rejects.toMatchObject({ code: "SOCIAL_OWNERSHIP_MISMATCH" });
    // Someone else cannot borrow the account.
    const other = await prisma.user.findUniqueOrThrow({ where: { email: creatorB }, select: { id: true } });
    await expect(resolveOwningAccount({ creatorId: other.id, platform: "YOUTUBE", externalContentId: OWN_VIDEO, socialAccountId: account.id })).rejects.toMatchObject({ code: "SOCIAL_OWNERSHIP_MISMATCH" });
    expect(await resolveOwningAccount({ creatorId: other.id, platform: "YOUTUBE", externalContentId: OWN_VIDEO })).toBeNull();
  });
});
