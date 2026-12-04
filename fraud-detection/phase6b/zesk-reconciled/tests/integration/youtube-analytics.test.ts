import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import {
  ANALYTICS_MAX_ATTEMPTS,
  claimAnalyticsJobs,
  enqueueAnalyticsSync,
  prisma,
  processAnalyticsQueue,
  runAnalyticsJob,
  scheduleAnalyticsSync,
  sealedCredential,
  youtubeRuntimeFromEnv,
} from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";
import { useOAuthFetch } from "../../apps/api/src/content-runtime.js";
import { YOUTUBE_ANALYTICS_SCOPE, type OAuthFetch } from "../../packages/integrations/src/index.js";
import { PAYABLE_VIEWS_WHERE, payableSubmissionWhere } from "../../packages/reward-engine/src/index.js";

/**
 * Authorized YouTube Analytics with Google replaced by a local stand-in: the separate permission,
 * what the worker's sync stores, how it retries and recovers, and that none of it can reach
 * verification or money. Real Google responses are checked by hand, not here.
 */

const run = randomUUID().slice(0, 8);
const CALLBACK = "http://localhost:4000/api/v1/social-accounts/youtube/callback";
const READONLY = "https://www.googleapis.com/auth/youtube.readonly";
const env = {
  ...getEnv(),
  FEATURE_YOUTUBE_CONNECT: true,
  FEATURE_YOUTUBE_ANALYTICS_API: true,
  YOUTUBE_CLIENT_ID: "yt-test-client.apps.googleusercontent.com",
  YOUTUBE_CLIENT_SECRET: "test-client-secret",
  YOUTUBE_REDIRECT_URI: CALLBACK,
};
const CHANNEL = `UC${`${run}an`.padEnd(22, "0").slice(0, 22)}`;
const OTHER_CHANNEL = `UC${`${run}zz`.padEnd(22, "0").slice(0, 22)}`;

interface Google {
  channels: string[];
  scope: string;
  tokenStatus: number;
  refreshes: number;
  revoked: number;
  analyticsStatus: number;
  analyticsError: unknown;
  rejectEngagedViews: boolean;
  analyticsCalls: URL[];
}
let google: Google;
const resetGoogle = (): void => {
  google = { channels: [CHANNEL], scope: `${READONLY} ${YOUTUBE_ANALYTICS_SCOPE}`, tokenStatus: 200, refreshes: 0, revoked: 0, analyticsStatus: 200, analyticsError: {}, rejectEngagedViews: false, analyticsCalls: [] };
};
const reply = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body });

const VALUES: Record<string, number> = { views: 1500, engagedViews: 900, estimatedMinutesWatched: 2400, averageViewDuration: 96, likes: 120, comments: 14, shares: 9 };

const fakeGoogle: OAuthFetch = async (input, init) => {
  const url = new URL(input);
  if (url.href.startsWith("https://oauth2.googleapis.com/token")) {
    const form = new URLSearchParams(init?.body ?? "");
    if (form.get("grant_type") === "refresh_token") google.refreshes += 1;
    if (google.tokenStatus !== 200) return reply(google.tokenStatus, { error: "invalid_grant" });
    return reply(200, { access_token: `access-${run}`, expires_in: 3600, scope: google.scope, ...(form.get("grant_type") === "authorization_code" ? { refresh_token: `refresh-${run}` } : {}) });
  }
  if (url.href.startsWith("https://oauth2.googleapis.com/revoke")) {
    google.revoked += 1;
    return reply(200, {});
  }
  if (url.pathname === "/youtube/v3/channels") {
    return reply(200, {
      items: google.channels.map((id) => ({ id, snippet: { title: "Analytics Channel", customUrl: "@analytics" }, statistics: { subscriberCount: "10", videoCount: "1" }, contentDetails: { relatedPlaylists: { uploads: `UU${id.slice(2)}` } } })),
    });
  }
  if (url.host === "youtubeanalytics.googleapis.com" && url.pathname === "/v2/reports") {
    google.analyticsCalls.push(url);
    if (google.analyticsStatus !== 200) return reply(google.analyticsStatus, { error: google.analyticsError });
    const metrics = (url.searchParams.get("metrics") ?? "").split(",");
    if (google.rejectEngagedViews && metrics.includes("engagedViews")) return reply(400, { error: { errors: [{ reason: "badRequest" }] } });
    const daily = url.searchParams.get("dimensions") === "day";
    const headers = [...(daily ? [{ name: "day", columnType: "DIMENSION" }] : []), ...metrics.map((name) => ({ name, columnType: "METRIC" }))];
    const row = metrics.map((name) => VALUES[name]);
    return reply(200, { kind: "youtubeAnalytics#resultTable", columnHeaders: headers, rows: daily ? [["2026-11-28", ...row], ["2026-11-29", ...row]] : [row] });
  }
  return reply(404, {});
};

const runtime = youtubeRuntimeFromEnv(env, fakeGoogle);

/**
 * The dev worker may be running against this same database. Jobs here are queued two days ahead
 * and processed on that same clock, for this run's channels only, so the live worker never sees
 * them as due and nothing here can touch a real channel.
 */
const PREFIX = `soc_test_${run}`;
const BASE = Date.now() + 2 * 86_400_000;
const at = (offsetMs = 0): Date => new Date(BASE + offsetMs);
const enqueue = (id: string, trigger: "SCHEDULED" | "MANUAL" | "AUTHORIZED") => enqueueAnalyticsSync(id, trigger, at());
const work = (now: Date = at()) => processAnalyticsQueue(runtime, 50, now, PREFIX);
type Agent = ReturnType<typeof request.agent>;
const sessions = new Map<string, { cookies: string[]; csrf: string; userId: string }>();
async function signedIn(email: string): Promise<{ agent: Agent; csrf: string; userId: string }> {
  let session = sessions.get(email);
  if (!session) {
    const response = await request(createApp(env)).post("/api/v1/auth/login").send({ email, password: "Demo#12345" });
    expect(response.status, `login ${email}`).toBe(200);
    session = { cookies: response.headers["set-cookie"] as unknown as string[], csrf: response.body.data.csrfToken as string, userId: response.body.data.user.id as string };
    sessions.set(email, session);
  }
  const agent = request.agent(createApp(env));
  (agent as unknown as { jar: { setCookies(cookies: string[], domain: string, path: string): void } }).jar.setCookies(session.cookies, "127.0.0.1", "/api/v1/auth/login");
  return { agent, csrf: session.csrf, userId: session.userId };
}

/** A channel connected with youtube.readonly only, or with analytics already granted. */
async function connectedAccount(userId: string, options: { analytics?: boolean; expired?: boolean; channel?: string } = {}): Promise<string> {
  const id = `soc_test_${run}_${randomUUID().slice(0, 6)}`;
  await prisma.socialAccount.create({
    data: { id, userId, platform: "YOUTUBE", externalAccountId: options.channel ?? CHANNEL, handle: "@analytics", displayName: "Analytics Channel", status: "CONNECTED", ownershipVerifiedAt: new Date() },
  });
  const tokens = {
    accessToken: `stored-${run}`,
    refreshToken: `refresh-${run}`,
    expiresAt: new Date(Date.now() + (options.expired ? -60_000 : 3_600_000)),
    scopes: options.analytics ? [READONLY, YOUTUBE_ANALYTICS_SCOPE] : [READONLY],
  };
  await prisma.socialCredential.create({ data: { socialAccountId: id, ...sealedCredential(env.ENCRYPTION_KEY_BASE64, tokens) } });
  return id;
}

async function authorize(agent: Agent, csrf: string, accountId: string) {
  const response = await agent.post(`/api/v1/social-accounts/${accountId}/analytics/authorize`).set("x-csrf-token", csrf).send({});
  return { status: response.status, url: response.status === 200 ? new URL(response.body.data.authorizationUrl as string) : null };
}
const finish = async (agent: Agent, url: URL): Promise<string> => {
  const response = await agent.get("/api/v1/social-accounts/youtube/callback").query({ state: url.searchParams.get("state"), code: "code" });
  expect(response.status).toBe(303);
  return new URL(response.headers["location"]!).searchParams.get("youtube") ?? "";
};
const job = (id: string) => prisma.analyticsSyncJob.findUniqueOrThrow({ where: { id } });
const account = (id: string) => prisma.socialAccount.findUniqueOrThrow({ where: { id }, include: { credentials: true, analyticsReports: true } });
const sealed = (value: Uint8Array): string => Buffer.from(value).toString("utf8");

beforeAll(() => {
  resetGoogle();
  useOAuthFetch(fakeGoogle);
});
afterEach(async () => {
  resetGoogle();
  const mine = await prisma.socialAccount.findMany({ where: { id: { startsWith: `soc_test_${run}` } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { targetId: { in: mine.map((row) => row.id) } } });
  await prisma.socialAccount.deleteMany({ where: { id: { in: mine.map((row) => row.id) } } });
});
afterAll(async () => {
  useOAuthFetch(null);
  await prisma.$disconnect();
});

describe("authorizing YouTube Analytics", () => {
  it("asks Google for read-only analytics on top of the existing permission, and never for revenue", async () => {
    const { agent, csrf, userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId);
    const { status, url } = await authorize(agent, csrf, id);
    expect(status).toBe(200);
    expect(url!.origin).toBe("https://accounts.google.com");
    expect(url!.searchParams.get("scope")!.split(" ").sort()).toEqual([YOUTUBE_ANALYTICS_SCOPE, READONLY].sort());
    expect(url!.searchParams.get("include_granted_scopes")).toBe("true");
    expect(url!.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url!.href).not.toMatch(/monetary|adsense|youtubepartner|client_secret/);
  });

  it("is refused for someone else's channel, without a session, and without the CSRF token", async () => {
    const owner = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(owner.userId);
    const other = await signedIn("creator2@clipx.test");
    expect((await authorize(other.agent, other.csrf, id)).status).toBe(404);
    expect((await other.agent.get(`/api/v1/social-accounts/${id}/analytics`)).status).toBe(404);
    expect((await other.agent.post(`/api/v1/social-accounts/${id}/analytics/sync`).set("x-csrf-token", other.csrf).send({})).status).toBe(404);
    expect((await request(createApp(env)).get(`/api/v1/social-accounts/${id}/analytics`)).status).toBe(401);
    expect((await owner.agent.post(`/api/v1/social-accounts/${id}/analytics/authorize`).send({})).status).toBe(403);
  });

  it("stores the wider grant encrypted, queues the first sync, and revokes nothing", async () => {
    const { agent, csrf, userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId);
    const { url } = await authorize(agent, csrf, id);
    expect(await finish(agent, url!)).toBe("analytics_connected");
    const stored = await account(id);
    expect(stored.credentials!.scopes).toContain(YOUTUBE_ANALYTICS_SCOPE);
    expect(sealed(stored.credentials!.accessTokenEnc)).toMatch(/^v1\./);
    expect(sealed(stored.credentials!.accessTokenEnc)).not.toContain(`access-${run}`);
    expect(await prisma.analyticsSyncJob.count({ where: { socialAccountId: id, trigger: "AUTHORIZED" } })).toBe(1);
    expect(google.revoked).toBe(0);
    const list = await agent.get("/api/v1/me/social-accounts");
    expect(list.body.data.analytics).toBe(true);
    const view = (list.body.data.items as Array<{ id: string; analyticsAuthorized: boolean }>).find((item) => item.id === id)!;
    expect(view.analyticsAuthorized).toBe(true);
    expect(JSON.stringify(list.body)).not.toMatch(new RegExp(`access-${run}|refresh-${run}|accessTokenEnc|scopes`));
  });

  it("leaves the connection untouched when the box is unticked or another channel is chosen", async () => {
    const { agent, csrf, userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId);
    const before = sealed((await account(id)).credentials!.accessTokenEnc);

    google.scope = READONLY;
    let attempt = await authorize(agent, csrf, id);
    expect(await finish(agent, attempt.url!)).toBe("analytics_declined");

    resetGoogle();
    google.channels = [OTHER_CHANNEL];
    attempt = await authorize(agent, csrf, id);
    expect(await finish(agent, attempt.url!)).toBe("analytics_wrong_channel");

    const after = await account(id);
    expect(sealed(after.credentials!.accessTokenEnc)).toBe(before);
    expect(after.credentials!.scopes).toEqual([READONLY]);
    expect(after.status).toBe("CONNECTED");
    expect(google.revoked).toBe(0);
    expect(await prisma.analyticsSyncJob.count({ where: { socialAccountId: id } })).toBe(0);

    const read = await agent.get(`/api/v1/social-accounts/${id}/analytics`);
    expect(read.body.data).toMatchObject({ source: "YOUTUBE_ANALYTICS_API", authorized: false, channel: null, videos: [] });
    expect((await agent.post(`/api/v1/social-accounts/${id}/analytics/sync`).set("x-csrf-token", csrf).send({})).status).toBe(422);
  });
});

describe("the analytics sync the worker runs", () => {
  it("stores YouTube's totals and daily rows, stamps the sync time, and serves them back unchanged", async () => {
    const { agent, userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    const queued = await enqueue(id, "MANUAL");
    const result = await work();
    expect(result.done).toBeGreaterThanOrEqual(1);
    expect((await job(queued.jobId)).status).toBe("DONE");

    const stored = await account(id);
    expect(stored.analyticsStatus).toBe("OK");
    expect(stored.analyticsSyncedAt!.getTime()).toBe(BASE);
    expect(stored.analyticsReports).toHaveLength(1);

    const call = google.analyticsCalls[0]!;
    expect(call.searchParams.get("ids")).toBe("channel==MINE");
    expect(call.searchParams.get("metrics")).not.toMatch(/revenue|earnings|cpm|adImpressions/i);

    const read = await agent.get(`/api/v1/social-accounts/${id}/analytics`);
    expect(read.status).toBe(200);
    const body = read.body.data;
    expect(body).toMatchObject({ source: "YOUTUBE_ANALYTICS_API", authorized: true, status: "OK", syncing: false });
    expect(new Date(body.lastSyncedAt as string).getTime()).toBe(stored.analyticsSyncedAt!.getTime());
    expect(body.channel.totals).toEqual({ views: "1500", engagedViews: "900", estimatedMinutesWatched: "2400", averageViewDuration: "96", likes: "120", comments: "14", shares: "9" });
    expect(body.channel.daily.map((row: { day: string }) => row.day)).toEqual(["2026-11-28", "2026-11-29"]);
    expect(body.channel.dataThrough).toBe("2026-11-29");
  });

  it("keeps a metric YouTube will not return as missing, never as zero", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    google.rejectEngagedViews = true;
    await enqueue(id, "MANUAL");
    await work();
    const [report] = (await account(id)).analyticsReports;
    const totals = report!.totals as Record<string, string | null>;
    expect(totals["engagedViews"]).toBeNull();
    expect(totals["views"]).toBe("1500");
    expect(report!.metrics).not.toContain("engagedViews");
  });

  it("queues one job however many times it is asked, and hands it to one worker", async () => {
    const { agent, csrf, userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    const results = await Promise.all(Array.from({ length: 6 }, () => enqueue(id, "MANUAL")));
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(results.map((result) => result.jobId)).size).toBe(1);
    const again = await agent.post(`/api/v1/social-accounts/${id}/analytics/sync`).set("x-csrf-token", csrf).send({});
    expect(again.body.data).toEqual({ queued: true, alreadyQueued: true });
    expect(await prisma.analyticsSyncJob.count({ where: { socialAccountId: id } })).toBe(1);
    const [first, second] = await Promise.all([claimAnalyticsJobs(50, at(), PREFIX), claimAnalyticsJobs(50, at(), PREFIX)]);
    expect([...first, ...second].filter((claimed) => claimed.socialAccountId === id)).toHaveLength(1);
  });

  it("renews an expired token before asking, and keeps the grant's scopes", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true, expired: true });
    await enqueue(id, "SCHEDULED");
    await work();
    expect(google.refreshes).toBe(1);
    const stored = await account(id);
    expect(stored.credentials!.expiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(stored.credentials!.scopes).toContain(YOUTUBE_ANALYTICS_SCOPE);
    expect(sealed(stored.credentials!.accessTokenEnc)).toMatch(/^v1\./);
    expect(stored.analyticsReports).toHaveLength(1);
  });

  it("retries a failed call with a growing wait, then gives up, then recovers", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    const { jobId } = await enqueue(id, "MANUAL");
    google.analyticsStatus = 503;

    await work();
    let current = await job(jobId);
    expect(current).toMatchObject({ status: "QUEUED", attempts: 1, error: "UNAVAILABLE" });
    expect(current.runAfter.getTime() - BASE).toBe(60_000);
    expect((await account(id)).analyticsStatus).toBe("UNAVAILABLE");

    // Not due yet: a tick now leaves it alone.
    await work();
    expect((await job(jobId)).attempts).toBe(1);

    await work(new Date(current.runAfter.getTime() + 1000));
    current = await job(jobId);
    expect(current.attempts).toBe(2);
    expect(current.runAfter.getTime() - (BASE + 61_000)).toBe(120_000);

    await prisma.analyticsSyncJob.update({ where: { id: jobId }, data: { attempts: ANALYTICS_MAX_ATTEMPTS - 1, runAfter: at() } });
    await work();
    current = await job(jobId);
    expect(current).toMatchObject({ status: "FAILED", attempts: ANALYTICS_MAX_ATTEMPTS, error: "UNAVAILABLE" });
    expect(current.finishedAt).not.toBeNull();

    google.analyticsStatus = 200;
    await enqueue(id, "MANUAL");
    await work();
    expect((await account(id)).analyticsStatus).toBe("OK");
  });

  it("waits hours when the quota is spent, without asking again", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    const { jobId } = await enqueue(id, "MANUAL");
    google.analyticsStatus = 403;
    google.analyticsError = { errors: [{ reason: "quotaExceeded" }] };
    await work();
    const current = await job(jobId);
    expect(current).toMatchObject({ status: "QUEUED", error: "QUOTA" });
    expect(current.runAfter.getTime() - BASE).toBe(6 * 3_600_000);
    expect((await account(id)).analyticsStatus).toBe("QUOTA");
    expect(google.analyticsCalls).toHaveLength(1);
  });

  it("stops and asks for reconnection when Google has withdrawn the grant, and deletes what was read under it", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    await enqueue(id, "MANUAL");
    await work();
    expect((await account(id)).analyticsReports).toHaveLength(1);

    await prisma.socialCredential.update({ where: { socialAccountId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    google.tokenStatus = 400;
    const { jobId } = await enqueue(id, "MANUAL");
    await work();
    expect(await job(jobId)).toMatchObject({ status: "FAILED", error: "INVALID_GRANT" });
    const stored = await account(id);
    expect(stored.status).toBe("NEEDS_RECONNECT");
    expect(stored.credentials).toBeNull();
    expect(stored.analyticsReports).toHaveLength(0);
  });

  it("a refused report fails once and is not retried", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    const { jobId } = await enqueue(id, "MANUAL");
    google.analyticsStatus = 403;
    google.analyticsError = { errors: [{ reason: "forbidden" }] };
    await work();
    expect(await job(jobId)).toMatchObject({ status: "FAILED", error: "FORBIDDEN", attempts: 1 });
    expect((await account(id)).status).toBe("CONNECTED");
  });

  it("picks up a job a dead worker left running", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    const { jobId } = await enqueue(id, "SCHEDULED");
    await prisma.analyticsSyncJob.update({ where: { id: jobId }, data: { status: "RUNNING", startedAt: at(-11 * 60_000), attempts: 1 } });
    expect((await enqueue(id, "MANUAL")).created).toBe(false);
    const result = await work();
    expect(result.recovered).toBeGreaterThanOrEqual(1);
    expect(await job(jobId)).toMatchObject({ status: "DONE", attempts: 2 });
    expect((await account(id)).analyticsReports).toHaveLength(1);
  });

  it("schedules stale channels once, and skips fresh and unauthorized ones", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const stale = await connectedAccount(userId, { analytics: true });
    const other = await signedIn("creator2@clipx.test");
    const plain = await connectedAccount(other.userId, { channel: OTHER_CHANNEL });
    await scheduleAnalyticsSync(at(), PREFIX);
    await scheduleAnalyticsSync(at(), PREFIX);
    expect(await prisma.analyticsSyncJob.count({ where: { socialAccountId: stale } })).toBe(1);
    expect(await prisma.analyticsSyncJob.count({ where: { socialAccountId: plain } })).toBe(0);

    await work();
    // Fresh now: nothing is queued even once the "recently tried" hour has passed.
    await prisma.analyticsSyncJob.updateMany({ where: { socialAccountId: stale }, data: { createdAt: at(-2 * 3_600_000) } });
    await scheduleAnalyticsSync(at(), PREFIX);
    expect(await prisma.analyticsSyncJob.count({ where: { socialAccountId: stale } })).toBe(1);
    // Seven hours later it is stale again.
    await scheduleAnalyticsSync(at(7 * 3_600_000), PREFIX);
    expect(await prisma.analyticsSyncJob.count({ where: { socialAccountId: stale, status: "QUEUED" } })).toBe(1);

    // A job for a channel that lost the permission is skipped without a call to YouTube.
    await prisma.socialCredential.update({ where: { socialAccountId: stale }, data: { scopes: [READONLY] } });
    const [claimed] = (await claimAnalyticsJobs(50, at(8 * 3_600_000), PREFIX)).filter((row) => row.socialAccountId === stale);
    const calls = google.analyticsCalls.length;
    expect(await runAnalyticsJob(claimed!, runtime)).toBe("SKIPPED");
    expect(google.analyticsCalls).toHaveLength(calls);
  });

  it("disconnecting deletes the stored analytics with the tokens and tells Google", async () => {
    const { agent, csrf, userId } = await signedIn("creator1@clipx.test");
    const id = await connectedAccount(userId, { analytics: true });
    await enqueue(id, "MANUAL");
    await work();
    expect(await prisma.youTubeAnalyticsReport.count({ where: { socialAccountId: id } })).toBe(1);
    const response = await agent.delete(`/api/v1/social-accounts/${id}`).set("x-csrf-token", csrf);
    expect(response.status).toBe(200);
    expect(response.body.data.revokedAtProvider).toBe(true);
    expect(google.revoked).toBe(1);
    expect(await prisma.youTubeAnalyticsReport.count({ where: { socialAccountId: id } })).toBe(0);
    expect(await prisma.socialCredential.count({ where: { socialAccountId: id } })).toBe(0);
  });
});

describe("analytics and channel ownership cannot reach money", () => {
  const money = async (userId: string) =>
    Promise.all([
      prisma.submissionMetricSnapshot.count(),
      prisma.ledgerTransaction.count(),
      prisma.rewardAllocation.count(),
      prisma.earning.count(),
      prisma.submission.groupBy({ by: ["reviewStatus", "verificationStatus"], where: { creatorId: userId }, _count: true, orderBy: [{ reviewStatus: "asc" }, { verificationStatus: "asc" }] }),
    ]);

  it("a sync writes no verified reading, changes no post and posts nothing to the ledger", async () => {
    const { userId } = await signedIn("creator1@clipx.test");
    const before = await money(userId);
    const id = await connectedAccount(userId, { analytics: true });
    await enqueue(id, "MANUAL");
    await work();
    expect((await account(id)).analyticsReports).toHaveLength(1);
    expect(await money(userId)).toEqual(before);
  });

  it("the code that pays reads neither the analytics table nor channel ownership", () => {
    for (const file of ["packages/reward-engine/src/settlement.ts", "packages/reward-engine/src/eligibility.ts", "packages/reward-engine/src/cpm.ts", "apps/api/src/campaign-insights.ts", "packages/financial-engine/src/journals.ts"]) {
      const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(source, file).not.toMatch(/youTubeAnalyticsReport|analyticsSyncJob|socialAccount|ownershipVerifiedAt|socialCredential/);
    }
    const settlement = readFileSync("packages/reward-engine/src/settlement.ts", "utf8");
    expect(settlement).toContain("where: payableSubmissionWhere(campaignId)");
    expect(settlement).toContain("...PAYABLE_VIEWS_WHERE");
    expect(readFileSync("apps/worker/src/index.ts", "utf8")).not.toMatch(/submissionMetricSnapshot|settleCampaign|postJournal/);
    expect(readFileSync("packages/database/src/youtube-analytics-sync.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")).not.toMatch(/submissionMetricSnapshot|reviewStatus|verificationStatus|ledger|earning/i);
  });

  it("only an approved, verified, unheld post with no open or upheld fraud case is payable, whatever channel it is on", async () => {
    const post = await prisma.submission.findFirst({
      where: { reviewStatus: "APPROVED", verificationStatus: "VERIFIED", holdAt: null, creator: { status: "ACTIVE" }, fraudCases: { none: {} } },
      select: { id: true, campaignId: true, creatorId: true, socialAccountId: true },
    });
    expect(post, "a seeded approved, verified post").not.toBeNull();
    const payable = async (): Promise<boolean> => (await prisma.submission.count({ where: { ...payableSubmissionWhere(post!.campaignId), id: post!.id } })) === 1;
    const restore = { reviewStatus: "APPROVED", verificationStatus: "VERIFIED", holdAt: null, heldBy: null, holdReason: null } as const;
    expect(await payable()).toBe(true);

    try {
      await prisma.submission.update({ where: { id: post!.id }, data: { holdAt: new Date(), heldBy: post!.creatorId, holdReason: "test hold" } });
      expect(await payable(), "held").toBe(false);
      await prisma.submission.update({ where: { id: post!.id }, data: restore });

      for (const verificationStatus of ["PENDING", "FAILED", "UNAVAILABLE"] as const) {
        await prisma.submission.update({ where: { id: post!.id }, data: { verificationStatus } });
        expect(await payable(), `verification ${verificationStatus}`).toBe(false);
      }
      await prisma.submission.update({ where: { id: post!.id }, data: restore });

      for (const reviewStatus of ["PENDING_REVIEW", "VERIFICATION_REQUIRED", "REJECTED", "INVALIDATED"] as const) {
        await prisma.submission.update({ where: { id: post!.id }, data: { reviewStatus } });
        expect(await payable(), `review ${reviewStatus}`).toBe(false);
      }
      await prisma.submission.update({ where: { id: post!.id }, data: restore });

      for (const status of ["OPEN", "INVESTIGATING", "HOLD_PLACED", "RESOLVED_CONFIRMED"] as const) {
        const fraud = await prisma.fraudCase.create({ data: { id: `frd_test_${run}_${status}`, submissionId: post!.id, campaignId: post!.campaignId, creatorId: post!.creatorId, status } });
        expect(await payable(), `fraud case ${status}`).toBe(false);
        await prisma.fraudCase.delete({ where: { id: fraud.id } });
      }
      expect(await payable()).toBe(true);

      // An owner-verified channel with synced analytics adds nothing: an unapproved post on it stays unpayable.
      const channel = await connectedAccount(post!.creatorId, { analytics: true, channel: OTHER_CHANNEL });
      await prisma.submission.update({ where: { id: post!.id }, data: { reviewStatus: "PENDING_REVIEW", socialAccountId: channel } });
      await enqueue(channel, "MANUAL");
      await work();
      expect(await prisma.youTubeAnalyticsReport.count({ where: { socialAccountId: channel } })).toBeGreaterThanOrEqual(1);
      expect(await payable(), "owned channel with analytics, not approved").toBe(false);
      expect((await prisma.submission.findUniqueOrThrow({ where: { id: post!.id } })).reviewStatus).toBe("PENDING_REVIEW");
    } finally {
      await prisma.fraudCase.deleteMany({ where: { id: { startsWith: `frd_test_${run}` } } });
      await prisma.submission.update({ where: { id: post!.id }, data: { ...restore, socialAccountId: post!.socialAccountId } });
    }
    expect(await payable()).toBe(true);
  });

  it("only a retrieved reading from a reviewer or a platform API is paid on", async () => {
    expect(PAYABLE_VIEWS_WHERE).toEqual({ metricName: "views", retrievalStatus: "OK", verificationSource: { in: ["API", "MANUAL"] } });
    const post = await prisma.submission.findFirstOrThrow({ where: { reviewStatus: "APPROVED", verificationStatus: "VERIFIED" }, select: { id: true } });
    const reading = (source: "SYSTEM" | "API", retrievalStatus: string, at: number) =>
      prisma.submissionMetricSnapshot.create({
        data: {
          id: `snp_test_${run}_${at}`,
          submissionId: post.id,
          metricName: "views",
          metricValue: 999_999_999n,
          metricDefinitionVersion: "test",
          observedAt: new Date(Date.now() + at),
          providerSource: `test-${run}`,
          retrievalStatus,
          verificationSource: source,
        },
      });
    try {
      const system = await reading("SYSTEM", "OK", 60_000);
      const failed = await reading("API", "FAILED", 120_000);
      const latest = await prisma.submissionMetricSnapshot.findFirst({ where: { submissionId: post.id, ...PAYABLE_VIEWS_WHERE }, orderBy: { observedAt: "desc" } });
      expect([system.id, failed.id]).not.toContain(latest?.id);
    } finally {
      await prisma.submissionMetricSnapshot.deleteMany({ where: { id: { startsWith: `snp_test_${run}` } } });
    }
  });
});
