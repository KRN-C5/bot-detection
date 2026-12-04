import "dotenv/config";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";
import { useAdapters, useSyncPolicy } from "../../apps/api/src/content-runtime.js";
import type { PlatformAdapter, SupportedPlatform } from "../../packages/integrations/src/index.js";

const WEBHOOK_SECRET = "test_webhook_secret_for_vitest_only_0001";
const app = createApp({ ...getEnv(), RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET });
const stamp = Date.now().toString(36);
const ids = { submission: `sub_test_ws_${stamp}`, second: `sub_test_ws2_${stamp}`, member: `cmm_test_ws_${stamp}`, quote: `quo_test_ws_${stamp}`, order: `pay_test_ws_${stamp}` };
const externalId = `zt${stamp}aaaaaaaa`.slice(0, 11);
const externalId2 = `zu${stamp}bbbbbbbb`.slice(0, 11);

interface Session {
  agent: ReturnType<typeof request.agent>;
  csrf: string;
  user: { id: string; isAdmin: boolean; permissions: string[]; activeWorkspace: { id: string } | null };
}
const sessions = new Map<string, Session>();
async function signIn(email: string): Promise<Session> {
  const cached = sessions.get(email);
  if (cached) return cached;
  const agent = request.agent(app);
  const login = await agent.post("/api/v1/auth/login").send({ email, password: "Demo#12345" });
  expect(login.status, `login ${email}`).toBe(200);
  const session = { agent, csrf: login.body.data.csrfToken as string, user: login.body.data.user };
  sessions.set(email, session);
  return session;
}
const post = async (email: string, path: string, body: object) => {
  const { agent, csrf } = await signIn(email);
  return agent.post(`/api/v1${path}`).set("x-csrf-token", csrf).send(body);
};
const get = async (email: string, path: string) => (await signIn(email)).agent.get(`/api/v1${path}`);
const version = async (id = ids.submission) => (await prisma.submission.findUniqueOrThrow({ where: { id } })).version;

let campaignId = "";
let foreignSubmissionId = "";
let createdMember = false;
let calls = { metadata: 0, stats: 0 };
const FIXTURE_CHANNEL = `UCfixture${stamp}`.padEnd(24, "x").slice(0, 24);

/** Fixture platform: answers like YouTube would, without any network. Clearly not live data. */
function fixtureAdapters(stats: boolean): Record<SupportedPlatform, PlatformAdapter> {
  const youtube: PlatformAdapter = {
    platform: "YOUTUBE",
    fetchMetadata: async () => (calls.metadata++, { availability: "AVAILABLE", embeddable: true, title: "Fixture clip #zesk", authorName: "fixture", authorUrl: "https://www.youtube.com/@fixture", thumbnailUrl: "https://i.ytimg.com/vi/fixture/hqdefault.jpg", width: 113, height: 200, source: "fixture" }),
    ...(stats ? { fetchStats: async () => (calls.stats++, { views: 42_000n, likes: 2_100n, comments: null, durationSeconds: 31, publishedAt: new Date("2026-11-20T10:00:00Z"), embeddable: true, channelId: FIXTURE_CHANNEL, source: "fixture_api" }) } : {}),
  };
  return { YOUTUBE: youtube, TIKTOK: { platform: "TIKTOK" }, INSTAGRAM: { platform: "INSTAGRAM" }, FACEBOOK: { platform: "FACEBOOK" }, X: { platform: "X" } };
}

beforeAll(async () => {
  useAdapters(fixtureAdapters(false));
  const brand = await signIn("brand@clipx.test");
  const creator = await signIn("creator1@clipx.test");
  const campaign = await prisma.campaign.findFirstOrThrow({
    where: { organizationId: brand.user.activeWorkspace!.id, status: "ACTIVE", activeRuleVersion: { platforms: { has: "YOUTUBE" } } },
    include: { activeRuleVersion: true },
  });
  campaignId = campaign.id;
  const member = await prisma.campaignMember.findUnique({ where: { campaignId_creatorId: { campaignId, creatorId: creator.user.id } } });
  if (!member) {
    await prisma.campaignMember.create({ data: { id: ids.member, campaignId, creatorId: creator.user.id, ruleVersionId: campaign.activeRuleVersionId! } });
    createdMember = true;
  }
  const base = { campaignId, campaignRuleVersionId: campaign.activeRuleVersionId!, creatorId: creator.user.id, platform: "YOUTUBE" as const, verificationSource: "MANUAL" as const };
  await prisma.submission.create({ data: { ...base, id: ids.submission, canonicalUrl: `https://www.youtube.com/watch?v=${externalId}`, externalContentId: externalId, reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED", publishedAt: new Date(Date.now() - 6 * 86_400_000) } });
  await prisma.submission.create({ data: { ...base, id: ids.second, canonicalUrl: `https://www.youtube.com/watch?v=${externalId2}`, externalContentId: externalId2, reviewStatus: "VERIFICATION_REQUIRED", verificationStatus: "PENDING" } });
  const day = 86_400_000;
  await prisma.submissionMetricSnapshot.createMany({
    data: [5, 4, 2, 1].map((daysAgo, index) => ({ id: `snp_test_ws_${stamp}_${index}`, submissionId: ids.submission, metricName: "views", metricValue: BigInt(3_000 + index * 2_500), metricDefinitionVersion: "views-v1", observedAt: new Date(Date.now() - daysAgo * day), providerSource: "manual", retrievalStatus: "OK", verificationSource: "MANUAL" as const, rawEvidenceRef: "https://evidence.example/test" })),
  });
  const foreign = await prisma.submission.findFirstOrThrow({ where: { campaign: { organizationId: { not: brand.user.activeWorkspace!.id } }, creatorId: { not: creator.user.id } }, select: { id: true } });
  foreignSubmissionId = foreign.id;
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { targetId: { in: [ids.submission, ids.second, ids.order] } } });
  await prisma.notification.deleteMany({ where: { href: { in: [`/app/submissions/${ids.submission}`, `/app/submissions/${ids.second}`] } } });
  await prisma.submission.deleteMany({ where: { id: { in: [ids.submission, ids.second] } } });
  await prisma.socialAccount.deleteMany({ where: { id: `soc_test_ws_${stamp}` } });
  if (createdMember) await prisma.campaignMember.deleteMany({ where: { id: ids.member } });
  await prisma.paymentOrder.deleteMany({ where: { id: ids.order } });
  await prisma.paymentQuote.deleteMany({ where: { id: ids.quote } });
  await prisma.webhookEvent.deleteMany({ where: { providerEventId: { startsWith: `evt_test_${stamp}` } } });
  await prisma.$disconnect();
});

describe("who sees what", () => {
  it("requires sign-in", async () => {
    expect((await request(app).get(`/api/v1/submissions/${ids.submission}/workspace`)).status).toBe(401);
  });

  it("gives the creator their post without any verification or risk data", async () => {
    const response = await get("creator1@clipx.test", `/submissions/${ids.submission}/workspace`);
    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.viewer.role).toBe("creator");
    expect(data.submission.status).toBe("VERIFIED");
    expect(data.metrics.views).toMatchObject({ state: "MEASURED", value: "10500" });
    // Unmeasured is unavailable, never zero.
    expect(data.metrics.likes).toEqual({ state: "UNAVAILABLE", value: null, observedAt: null });
    expect(data.engagement.ratePercent).toBeNull();
    expect(data).not.toHaveProperty("verification");
    expect(data).not.toHaveProperty("investigation");
    const raw = JSON.stringify(data);
    for (const leaked of ["classification", "riskBand", "holdReason", "signals", "ruleVersion", "escalatedAt", "checks"]) expect(raw, leaked).not.toContain(`"${leaked}"`);
  });

  it("gives the campaign's brand the checks and a risk summary, but no investigation", async () => {
    const response = await get("brand@clipx.test", `/submissions/${ids.submission}/workspace`);
    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.viewer.role).toBe("brand");
    expect(data.verification.checks).toHaveLength(16);
    expect(data.verification.risk.classification).toMatch(/LOW|MODERATE|HIGH|INSUFFICIENT_DATA|MANUAL_REVIEW/);
    expect(data.verification.risk).not.toHaveProperty("probability");
    expect(data.verification.checks.find((check: { key: string }) => check.key === "engagement").state).toBe("UNAVAILABLE");
    expect(data).not.toHaveProperty("investigation");
  });

  it("gives an admin with verification:manage the investigation as well", async () => {
    const response = await get("admin@clipx.test", `/submissions/${ids.submission}/workspace`);
    expect(response.status).toBe(200);
    expect(response.body.data.viewer.role).toBe("admin");
    expect(response.body.data.investigation.assessments.length).toBeGreaterThan(0);
    expect(Array.isArray(response.body.data.investigation.audit)).toBe(true);
  });

  it("hides other people's posts completely: 404 for another creator's and another brand's", async () => {
    for (const email of ["creator1@clipx.test", "brand@clipx.test"]) {
      for (const path of ["workspace", "analytics"]) {
        const response = await get(email, `/submissions/${foreignSubmissionId}/${path}`);
        expect(response.status, `${email} ${path}`).toBe(404);
        expect(response.body.error.code).toBe("NOT_FOUND");
      }
    }
    const blocked = await post("brand@clipx.test", `/submissions/${foreignSubmissionId}/hold`, { expectedVersion: 0, reason: "not mine to hold" });
    expect(blocked.status).toBe(404);
  });

  it("a finance operator without submissions:view cannot open the workspace", async () => {
    const finance = await signIn("finance@clipx.test");
    expect(finance.user.permissions).not.toContain("submissions:view");
    expect((await get("finance@clipx.test", `/submissions/${ids.submission}/workspace`)).status).toBe(404);
  });
});

describe("analytics", () => {
  it("returns stored readings, offers only ranges the data covers, and marks platform analytics unavailable", async () => {
    const response = await get("creator1@clipx.test", `/submissions/${ids.submission}/analytics?range=campaign`);
    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.metrics.views.points).toHaveLength(4);
    expect(data.metrics.views.growth).toMatchObject({ from: "3000", to: "10500", delta: "7500", percent: 250 });
    expect(data.metrics.likes).toMatchObject({ available: false, points: [], growth: null });
    const available = Object.fromEntries(data.ranges.map((range: { key: string; available: boolean }) => [range.key, range.available]));
    expect(available).toMatchObject({ "7d": true, "30d": false, campaign: true });
    expect(data.unavailable).toEqual(expect.arrayContaining(["watchTime", "demographics", "reach"]));
    expect(data.earnings).toEqual([]);
  });
});

describe("review actions", () => {
  it("a creator cannot hold, note, escalate or ask for clarification on their own post", async () => {
    const v = await version();
    for (const [path, body] of [["hold", { expectedVersion: v, reason: "trying" }], ["notes", { body: "hello" }], ["escalate", { expectedVersion: v, reason: "trying to escalate" }], ["clarify", { expectedVersion: v, reason: "trying to clarify" }]] as const) {
      const response = await post("creator1@clipx.test", `/submissions/${ids.submission}/${path}`, body);
      expect(response.status, path).toBe(403);
    }
  });

  it("hold needs a reason, blocks approval, and is audited", async () => {
    const v = await version();
    expect((await post("brand@clipx.test", `/submissions/${ids.submission}/hold`, { expectedVersion: v, reason: "no" })).status).toBe(400);
    const held = await post("brand@clipx.test", `/submissions/${ids.submission}/hold`, { expectedVersion: v, reason: "Waiting for the raw file" });
    expect(held.status).toBe(200);
    const approve = await post("brand@clipx.test", `/submissions/${ids.submission}/approve`, { expectedVersion: await version() });
    expect(approve.status).toBe(409);
    expect(approve.body.error.message).toMatch(/on hold/i);
    const workspace = (await get("brand@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(workspace.verification.hold).toMatchObject({ by: "BRAND", reason: "Waiting for the raw file", releasable: true });
    expect(workspace.verification.risk.classification).toBe("MANUAL_REVIEW");
    // The creator's view does not change because of an internal hold.
    const creator = (await get("creator1@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(creator.submission.status).toBe("VERIFIED");
    expect(JSON.stringify(creator)).not.toContain("Waiting for the raw file");
    expect(await prisma.auditLog.count({ where: { targetId: ids.submission, action: "SUBMISSION_HELD" } })).toBe(1);
  });

  it("a stale version is refused", async () => {
    const response = await post("brand@clipx.test", `/submissions/${ids.submission}/release`, { expectedVersion: 0 });
    expect(response.status).toBe(409);
  });

  it("release lifts the hold", async () => {
    const released = await post("brand@clipx.test", `/submissions/${ids.submission}/release`, { expectedVersion: await version() });
    expect(released.status).toBe(200);
    expect((await prisma.submission.findUniqueOrThrow({ where: { id: ids.submission } })).holdAt).toBeNull();
  });

  it("a hold placed by Zesk cannot be released by the brand, and its reason stays internal", async () => {
    expect((await post("admin@clipx.test", `/submissions/${ids.submission}/hold`, { expectedVersion: await version(), reason: "Internal: pattern under investigation" })).status).toBe(200);
    const brandView = (await get("brand@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(brandView.verification.hold).toMatchObject({ by: "ZESK", reason: null, releasable: false });
    expect(JSON.stringify(brandView)).not.toContain("pattern under investigation");
    expect((await post("brand@clipx.test", `/submissions/${ids.submission}/release`, { expectedVersion: await version() })).status).toBe(403);
    expect((await post("admin@clipx.test", `/submissions/${ids.submission}/release`, { expectedVersion: await version(), reason: "Cleared" })).status).toBe(200);
  });

  it("clarification reaches the creator, who can answer once asked", async () => {
    const early = await post("creator1@clipx.test", `/submissions/${ids.submission}/clarification-reply`, { body: "Unprompted" });
    expect(early.status).toBe(409);
    const asked = await post("brand@clipx.test", `/submissions/${ids.submission}/clarify`, { expectedVersion: await version(), reason: "Where was the product shown in the clip?" });
    expect(asked.status).toBe(200);
    const creator = (await get("creator1@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(creator.submission.status).toBe("NEEDS_ATTENTION");
    expect(creator.clarification).toMatchObject({ open: true });
    expect(creator.clarification.thread.at(-1).body).toContain("Where was the product");
    expect((await post("creator1@clipx.test", `/submissions/${ids.submission}/clarification-reply`, { body: "At 0:12, on the desk." })).status).toBe(200);
    const after = (await get("brand@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(after.clarification.open).toBe(false);
    expect(after.history.at(-1)).toMatchObject({ kind: "CLARIFICATION_REPLY", title: "Creator replied" });
  });

  it("internal notes are visible to the right side only", async () => {
    expect((await post("brand@clipx.test", `/submissions/${ids.submission}/notes`, { body: "Brand-side note" })).status).toBe(201);
    expect((await post("admin@clipx.test", `/submissions/${ids.submission}/notes`, { body: "Zesk-only note" })).status).toBe(201);
    const brand = JSON.stringify((await get("brand@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data);
    const admin = JSON.stringify((await get("admin@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data);
    const creator = JSON.stringify((await get("creator1@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data);
    expect(brand).toContain("Brand-side note");
    expect(brand).not.toContain("Zesk-only note");
    expect(admin).toContain("Brand-side note");
    expect(admin).toContain("Zesk-only note");
    expect(creator).not.toContain("Brand-side note");
    expect(creator).not.toContain("Zesk-only note");
  });

  it("escalation goes to Zesk once, and only Zesk closes it", async () => {
    expect((await post("brand@clipx.test", `/submissions/${ids.submission}/escalate`, { expectedVersion: await version(), reason: "Views look inconsistent with the account" })).status).toBe(200);
    expect((await post("brand@clipx.test", `/submissions/${ids.submission}/escalate`, { expectedVersion: await version(), reason: "Views look inconsistent with the account" })).status).toBe(409);
    const queue = await get("admin@clipx.test", "/admin/submissions?status=ESCALATED");
    expect(queue.body.data.items.map((item: { id: string }) => item.id)).toContain(ids.submission);
    expect((await post("brand@clipx.test", `/admin/submissions/${ids.submission}/escalation/close`, { expectedVersion: await version(), reason: "closing it myself" })).status).toBe(403);
    expect((await post("admin@clipx.test", `/admin/submissions/${ids.submission}/escalation/close`, { expectedVersion: await version(), reason: "Evidence checked, views are consistent." })).status).toBe(200);
  });
});

describe("recording metrics", () => {
  it("only the console may record, a field left out stays unavailable, and the rules re-run", async () => {
    const body = { evidenceUrl: "https://evidence.example/shot.png", views: 12_000, likes: 480, note: "Read from the post on review." };
    expect((await post("brand@clipx.test", `/admin/submissions/${ids.submission}/metrics`, body)).status).toBe(403);
    expect((await post("creator1@clipx.test", `/admin/submissions/${ids.submission}/metrics`, body)).status).toBe(403);
    expect((await post("admin@clipx.test", `/admin/submissions/${ids.submission}/metrics`, { evidenceUrl: body.evidenceUrl, note: body.note })).status).toBe(400);
    const recorded = await post("admin@clipx.test", `/admin/submissions/${ids.submission}/metrics`, body);
    expect(recorded.status).toBe(201);
    const data = (await get("creator1@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(data.metrics.views.value).toBe("12000");
    expect(data.metrics.likes).toMatchObject({ state: "MEASURED", value: "480" });
    expect(data.metrics.comments.state).toBe("UNAVAILABLE");
    expect(data.engagement).toMatchObject({ ratePercent: 4, basis: ["likes"] });
    // The submissions list still reports views, not the newest reading of any metric.
    const list = (await get("creator1@clipx.test", "/submissions/me")).body.data.items.find((item: { id: string }) => item.id === ids.submission);
    expect(list.latestViews).toBe("12000");
  });
});

describe("approval and money", () => {
  it("approving twice changes nothing the second time and posts no ledger entry", async () => {
    const ledgerBefore = await prisma.ledgerEntry.count();
    const allocated = (await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } })).allocatedMinor;
    const v = await version();
    const [first, second] = await Promise.all([
      post("brand@clipx.test", `/submissions/${ids.submission}/approve`, { expectedVersion: v }),
      post("brand@clipx.test", `/submissions/${ids.submission}/approve`, { expectedVersion: v }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(await prisma.submissionReview.count({ where: { submissionId: ids.submission, decision: "APPROVE" } })).toBe(1);
    // Approval is a content decision. Money moves only at settlement.
    expect(await prisma.ledgerEntry.count()).toBe(ledgerBefore);
    expect((await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } })).allocatedMinor).toBe(allocated);
    const data = (await get("creator1@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(data.submission.status).toBe("APPROVED");
    expect(data.earnings.settledMinor).toBe("0");
    expect(["ACCRUING", "TRACKING"]).toContain(data.earnings.payoutStatus);
    expect(BigInt(data.earnings.approvedMinor)).toBe(BigInt(data.earnings.accruedMinor));
  });
});

describe("override", () => {
  it("is refused without verification:approve, needs a reason, and is fully recorded", async () => {
    const body = { expectedVersion: await version(), action: "INVALIDATE", reason: "Footage belongs to another creator." };
    expect((await post("brand@clipx.test", `/admin/submissions/${ids.submission}/override`, body)).status).toBe(403);
    const reviewer = await signIn("finance@clipx.test");
    expect(reviewer.user.permissions).not.toContain("verification:approve");
    expect((await post("finance@clipx.test", `/admin/submissions/${ids.submission}/override`, body)).status).toBe(403);
    expect((await post("owner@clipx.test", `/admin/submissions/${ids.submission}/override`, { ...body, reason: "short" })).status).toBe(400);
    const done = await post("owner@clipx.test", `/admin/submissions/${ids.submission}/override`, body);
    expect(done.status).toBe(200);
    expect(done.body.data.reviewStatus).toBe("INVALIDATED");
    const log = await prisma.auditLog.findFirstOrThrow({ where: { targetId: ids.submission, action: "SUBMISSION_DECISION_OVERRIDDEN" } });
    expect(log).toMatchObject({ reason: body.reason, before: { reviewStatus: "APPROVED", verificationStatus: "VERIFIED" }, after: { reviewStatus: "INVALIDATED", action: "INVALIDATE" } });
    expect(log.actorId).toBe((await signIn("owner@clipx.test")).user.id);
    // The creator is told why.
    const creator = (await get("creator1@clipx.test", `/submissions/${ids.submission}/workspace`)).body.data;
    expect(creator.submission.status).toBe("REJECTED");
    expect(creator.history.at(-1)).toMatchObject({ kind: "OVERRIDE", detail: body.reason });
    expect(creator.earnings.payoutStatus).toBe("NOT_ELIGIBLE");
  });
});

describe("platform sync", () => {
  it("refreshes metadata, keeps one open job per post, and offers the player once the platform confirms the post", async () => {
    calls = { metadata: 0, stats: 0 };
    const before = (await get("creator1@clipx.test", `/submissions/${ids.second}/workspace`)).body.data;
    expect(before.video.embed).toBeNull();
    const synced = await post("creator1@clipx.test", `/submissions/${ids.second}/sync`, {});
    expect(synced.status).toBe(200);
    expect(synced.body.data).toMatchObject({ status: "DONE", metadata: "UPDATED", stats: "NOT_SUPPORTED" });
    const after = (await get("creator1@clipx.test", `/submissions/${ids.second}/workspace`)).body.data;
    expect(after.video).toMatchObject({ state: "PLAYABLE", title: "Fixture clip #zesk", orientation: "portrait" });
    expect(after.video.embed.src).toContain(`https://www.youtube-nocookie.com/embed/${externalId2}`);
    // Metadata alone verifies nothing.
    expect(after.submission.status).toBe("UNDER_REVIEW");
    expect(after.metrics.views.state).toBe("UNAVAILABLE");
    expect(await prisma.metricSyncJob.count({ where: { submissionId: ids.second, status: { in: ["QUEUED", "RUNNING"] } } })).toBe(0);
  });

  it("the database refuses a second open job for the same post", async () => {
    const job = { submissionId: ids.second, platform: "YOUTUBE" as const, trigger: "MANUAL" };
    await prisma.metricSyncJob.create({ data: { id: `syn_test_a_${stamp}`, ...job } });
    await expect(prisma.metricSyncJob.create({ data: { id: `syn_test_b_${stamp}`, ...job } })).rejects.toMatchObject({ code: "P2002" });
    await prisma.metricSyncJob.deleteMany({ where: { id: `syn_test_a_${stamp}` } });
  });

  it("a public platform reading never verifies a post by itself: not by default, and not for a channel nobody proved they own", async () => {
    useAdapters(fixtureAdapters(true));
    const waiting = { reviewStatus: "VERIFICATION_REQUIRED", verificationStatus: "PENDING", verificationSource: "MANUAL" };
    // Default policy: the reading is stored, the post still waits for a person.
    const first = await post("admin@clipx.test", `/submissions/${ids.second}/sync`, {});
    expect(first.body.data).toMatchObject({ status: "DONE", stats: "RECORDED" });
    expect(await prisma.submission.findUniqueOrThrow({ where: { id: ids.second } })).toMatchObject(waiting);
    // Switched on, but the video is on no channel this creator connected: still waits.
    useSyncPolicy({ autoVerify: true });
    await post("admin@clipx.test", `/submissions/${ids.second}/sync`, {});
    expect(await prisma.submission.findUniqueOrThrow({ where: { id: ids.second } })).toMatchObject(waiting);
    expect(await prisma.auditLog.count({ where: { action: "SUBMISSION_API_VERIFIED", targetId: ids.second } })).toBe(0);
    useSyncPolicy({ autoVerify: false });
    useAdapters(fixtureAdapters(false));
  });

  it("with automatic verification switched on, a reading for a video on the creator's own proven channel moves the post to review", async () => {
    useAdapters(fixtureAdapters(true));
    useSyncPolicy({ autoVerify: true });
    const creator = await signIn("creator1@clipx.test");
    const account = await prisma.socialAccount.create({
      data: { id: `soc_test_ws_${stamp}`, userId: creator.user.id, platform: "YOUTUBE", externalAccountId: FIXTURE_CHANNEL, handle: "@fixture", ownershipVerifiedAt: new Date() },
    });
    await prisma.submission.update({ where: { id: ids.second }, data: { socialAccountId: account.id } });
    const synced = await post("admin@clipx.test", `/submissions/${ids.second}/sync`, {});
    useSyncPolicy({ autoVerify: false });
    expect(synced.body.data).toMatchObject({ status: "DONE", stats: "RECORDED" });
    const row = await prisma.submission.findUniqueOrThrow({ where: { id: ids.second } });
    expect(row).toMatchObject({ reviewStatus: "PENDING_REVIEW", verificationStatus: "VERIFIED", verificationSource: "API" });
    const data = (await get("creator1@clipx.test", `/submissions/${ids.second}/workspace`)).body.data;
    expect(data.metrics.views.value).toBe("42000");
    expect(data.metrics.likes.value).toBe("2100");
    // The platform hid comments: unavailable, not zero.
    expect(data.metrics.comments.state).toBe("UNAVAILABLE");
    expect(data.engagement).toMatchObject({ ratePercent: 5, basis: ["likes"] });
    expect(data.freshness.state).toBe("LIVE");
    useAdapters(fixtureAdapters(false));
  });

  it("a platform with no connection says so instead of inventing data", async () => {
    const instagram = await prisma.submission.findFirst({ where: { platform: "INSTAGRAM", campaign: { organizationId: (await signIn("brand@clipx.test")).user.activeWorkspace!.id } }, select: { id: true } });
    if (!instagram) return;
    const response = await post("brand@clipx.test", `/submissions/${instagram.id}/sync`, {});
    expect(response.body.data.status).toBe("NOT_CONNECTED");
  });
});

describe("link preview", () => {
  it("resolves a link, reports duplicates, and refuses unsupported hosts", async () => {
    const ok = await post("creator1@clipx.test", "/content/resolve", { url: `https://youtu.be/${externalId2}` });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ platform: "YOUTUBE", externalContentId: externalId2, alreadySubmitted: true });
    expect((await post("creator1@clipx.test", "/content/resolve", { url: "https://example.com/video/1" })).status).toBe(422);
    expect((await post("creator1@clipx.test", "/content/resolve", { url: "http://169.254.169.254/latest" })).status).toBe(422);
    expect((await request(app).post("/api/v1/content/resolve").send({ url: "https://youtu.be/abcdefghijk" })).status).toBe(401);
  });
});

describe("payment webhook", () => {
  const sign = (body: string) => createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");
  const deliver = (payload: object, eventId?: string) => {
    const body = JSON.stringify(payload);
    const call = request(app).post("/api/v1/webhooks/razorpay/payments").set("content-type", "application/json").set("x-razorpay-signature", sign(body));
    return (eventId ? call.set("x-razorpay-event-id", eventId) : call).send(body);
  };
  const captured = (amount: number, currency = "INR") => ({ event: "payment.captured", payload: { payment: { entity: { order_id: `order_test_${stamp}`, amount, currency } } } });

  beforeAll(async () => {
    const campaign = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    await prisma.paymentQuote.create({ data: { id: ids.quote, organizationId: campaign.organizationId, campaignId, rewardBudgetMinor: 100_000n, brandFeeMinor: 10_000n, totalMinor: 110_000n, expiresAt: new Date(Date.now() + 3_600_000) } });
    await prisma.paymentOrder.create({ data: { id: ids.order, organizationId: campaign.organizationId, campaignId, quoteId: ids.quote, provider: "razorpay", providerOrderId: `order_test_${stamp}`, amountMinor: 110_000n, currency: "INR", idempotencyKey: `test-order-${stamp}` } });
  });

  it("rejects a bad signature and a delivery without an event id", async () => {
    const bad = await request(app).post("/api/v1/webhooks/razorpay/payments").set("x-razorpay-signature", "nope").send(captured(110_000));
    expect(bad.status).toBe(401);
    expect((await deliver(captured(110_000))).status).toBe(400);
  });

  it("does not fund a campaign when the captured amount or currency differs from the order", async () => {
    const campaignBefore = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    const ledgerBefore = await prisma.ledgerEntry.count();
    const low = await deliver(captured(100), `evt_test_${stamp}_low`);
    expect(low.body).toMatchObject({ received: true, outcome: "amount_mismatch" });
    const usd = await deliver(captured(110_000, "USD"), `evt_test_${stamp}_usd`);
    expect(usd.body.outcome).toBe("amount_mismatch");
    expect((await prisma.paymentOrder.findUniqueOrThrow({ where: { id: ids.order } })).status).toBe("CREATED");
    expect(await prisma.ledgerEntry.count()).toBe(ledgerBefore);
    const campaignAfter = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    expect(campaignAfter.version).toBe(campaignBefore.version);
    expect(campaignAfter.rewardBudgetMinor).toBe(campaignBefore.rewardBudgetMinor);
    expect(await prisma.auditLog.count({ where: { targetId: ids.order, action: "PAYMENT_AMOUNT_MISMATCH" } })).toBe(2);
  });

  it("treats a repeated delivery as a duplicate", async () => {
    const again = await deliver(captured(100), `evt_test_${stamp}_low`);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ received: true, duplicate: true });
    expect(await prisma.webhookEvent.count({ where: { providerEventId: `evt_test_${stamp}_low` } })).toBe(1);
  });
});
