import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getEnv } from "../../packages/config/src/env.js";
import { prisma } from "../../packages/database/src/index.js";
import { createApp } from "../../apps/api/src/app.js";

/**
 * Join, apply and draft review against a real database. The test builds its own
 * campaigns and removes them afterwards; it relies only on the seeded accounts.
 */
const app = createApp(getEnv());
const suffix = Date.now().toString(36);
const draftCampaign = `cmp_test_drafts_${suffix}`;
const applyCampaign = `cmp_test_apply_${suffix}`;
const campaigns = [draftCampaign, applyCampaign];

async function signIn(email: string) {
  const agent = request.agent(app);
  const login = await agent.post("/api/v1/auth/login").send({ email, password: "Demo#12345" });
  expect(login.status).toBe(200);
  const csrf = login.body.data.csrfToken as string;
  return {
    get: (path: string) => agent.get(`/api/v1${path}`),
    post: (path: string, body: object = {}) => agent.post(`/api/v1${path}`).set("x-csrf-token", csrf).send(body),
  };
}

async function cleanup() {
  const drafts = await prisma.contentDraft.findMany({ where: { campaignId: { in: campaigns } }, select: { id: true } });
  await prisma.notification.deleteMany({ where: { OR: drafts.map((draft) => ({ dedupeKey: { startsWith: `draft-review:${draft.id}:` } })) } });
  const submissions = await prisma.submission.findMany({ where: { campaignId: { in: campaigns } }, select: { id: true } });
  await prisma.outboxEvent.deleteMany({
    where: { OR: submissions.map((submission) => ({ payload: { path: ["submissionId"], equals: submission.id } })) },
  });
  await prisma.submission.deleteMany({ where: { campaignId: { in: campaigns } } });
  await prisma.auditLog.deleteMany({
    where: { targetId: { in: [...campaigns, ...drafts.map((draft) => draft.id), ...submissions.map((s) => s.id)] } },
  });
  await prisma.campaign.updateMany({ where: { id: { in: campaigns } }, data: { activeRuleVersionId: null } });
  await prisma.campaign.deleteMany({ where: { id: { in: campaigns } } });
}

beforeAll(async () => {
  await cleanup();
  for (const [id, visibility, requiresDraftReview] of [
    [draftCampaign, "PUBLIC", true],
    [applyCampaign, "APPLICATION", false],
  ] as const) {
    await prisma.campaign.create({
      data: {
        id,
        organizationId: "org_limat_studio_0001",
        brandId: "brd_glow_0001",
        title: `Integration ${id}`,
        slug: `integration-${id.replaceAll("_", "-")}`,
        description: "Integration fixture. Removed after the test run.",
        contentType: "UGC",
        rewardModel: "CPM",
        visibility,
        status: "ACTIVE",
        rewardBudgetMinor: 1_000_000n,
        startsAt: new Date(Date.now() - 86_400_000),
        endsAt: new Date(Date.now() + 10 * 86_400_000),
        isDemo: true,
        requiresDraftReview,
        specialties: ["Testing"],
      },
    });
    await prisma.campaignRuleVersion.create({
      data: {
        id: `${id}_rv`,
        campaignId: id,
        versionNumber: 1,
        createdBy: "usr_brand_demo_0001",
        platforms: ["YOUTUBE"],
        rules: { type: "CPM", ratePerThousandMinor: "9000", minimumEligibleViews: 100 },
      },
    });
    await prisma.campaign.update({ where: { id }, data: { activeRuleVersionId: `${id}_rv` } });
  }
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("join and apply", () => {
  it("join is idempotent", async () => {
    const creator = await signIn("creator5@clipx.test");
    const first = await creator.post(`/campaigns/${draftCampaign}/join`, { acceptedRuleVersionId: `${draftCampaign}_rv` });
    expect(first.status).toBe(201);
    expect(first.body.data.alreadyJoined).toBe(false);
    const again = await creator.post(`/campaigns/${draftCampaign}/join`, { acceptedRuleVersionId: `${draftCampaign}_rv` });
    expect(again.status).toBe(200);
    expect(again.body.data.alreadyJoined).toBe(true);
    expect(await prisma.campaignMember.count({ where: { campaignId: draftCampaign } })).toBe(1);

    const detail = await creator.get(`/campaigns/${draftCampaign}`);
    expect(detail.body.data.participation.cta.label).toBe("Submit draft");
  });

  it("refuses brand accounts", async () => {
    const brand = await signIn("brand@clipx.test");
    const response = await brand.post(`/campaigns/${draftCampaign}/join`, { acceptedRuleVersionId: `${draftCampaign}_rv` });
    expect(response.status).toBe(403);
  });

  it("apply is idempotent and join waits for acceptance", async () => {
    const creator = await signIn("creator6@clipx.test");
    const blocked = await creator.post(`/campaigns/${applyCampaign}/join`, { acceptedRuleVersionId: `${applyCampaign}_rv` });
    expect(blocked.body.error.code).toBe("APPLICATION_REQUIRED");

    const first = await creator.post(`/campaigns/${applyCampaign}/apply`, { message: "Portfolio attached" });
    expect(first.status).toBe(201);
    const again = await creator.post(`/campaigns/${applyCampaign}/apply`, {});
    expect(again.status).toBe(200);
    expect(again.body.data.alreadyApplied).toBe(true);
    expect(await prisma.campaignApplication.count({ where: { campaignId: applyCampaign } })).toBe(1);

    const detail = await creator.get(`/campaigns/${applyCampaign}`);
    expect(detail.body.data.participation.cta.label).toBe("Application pending");
  });
});

describe("draft review", () => {
  it("enforces ownership, transitions and keeps history", async () => {
    const creator = await signIn("creator5@clipx.test");
    const stranger = await signIn("creator6@clipx.test");
    const brand = await signIn("brand@clipx.test");

    const direct = await creator.post(`/campaigns/${draftCampaign}/submissions`, {
      url: `https://www.youtube.com/watch?v=direct${suffix}`,
      acceptedRuleVersionId: `${draftCampaign}_rv`,
    });
    expect(direct.body.error.code).toBe("DRAFT_REVIEW_REQUIRED");

    const notMember = await stranger.post(`/campaigns/${draftCampaign}/drafts`, {
      title: "Not mine",
      mediaUrl: "https://drive.example.com/x.mp4",
    });
    expect(notMember.body.error.code).toBe("CREATOR_NOT_ELIGIBLE");

    const created = await creator.post(`/campaigns/${draftCampaign}/drafts`, {
      title: "First cut",
      mediaUrl: "https://drive.example.com/v1.mp4",
    });
    expect(created.status).toBe(201);
    const draft = created.body.data.draft as { id: string; version: number; status: string };
    expect(draft.status).toBe("PENDING");

    const early = await creator.post(`/drafts/${draft.id}/post`, {
      url: `https://www.youtube.com/watch?v=early${suffix}`,
      expectedVersion: draft.version,
    });
    expect(early.body.error.code).toBe("INVALID_DRAFT_TRANSITION");

    const noNote = await brand.post(`/drafts/${draft.id}/review`, { decision: "REQUEST_CHANGES", expectedVersion: draft.version });
    expect(noNote.status).toBe(400);

    const changes = await brand.post(`/drafts/${draft.id}/review`, {
      decision: "REQUEST_CHANGES",
      note: "Use the campaign sound.",
      expectedVersion: draft.version,
    });
    expect(changes.body.data.draft.status).toBe("NEEDS_CHANGES");
    const afterChanges = changes.body.data.draft.version as number;

    const hijack = await stranger.post(`/drafts/${draft.id}/revisions`, {
      mediaUrl: "https://drive.example.com/evil.mp4",
      expectedVersion: afterChanges,
    });
    expect(hijack.status).toBe(403);

    const stale = await creator.post(`/drafts/${draft.id}/revisions`, {
      mediaUrl: "https://drive.example.com/v2.mp4",
      expectedVersion: draft.version,
    });
    expect(stale.body.error.code).toBe("INVALID_DRAFT_TRANSITION");

    const revised = await creator.post(`/drafts/${draft.id}/revisions`, {
      mediaUrl: "https://drive.example.com/v2.mp4",
      notes: "Swapped the sound.",
      expectedVersion: afterChanges,
    });
    expect(revised.body.data.draft).toMatchObject({ status: "PENDING", currentRevision: 2 });

    const creatorReview = await creator.post(`/drafts/${draft.id}/review`, {
      decision: "APPROVE",
      expectedVersion: revised.body.data.draft.version,
    });
    expect(creatorReview.status).toBe(403);

    const approved = await brand.post(`/drafts/${draft.id}/review`, {
      decision: "APPROVE",
      expectedVersion: revised.body.data.draft.version,
    });
    expect(approved.body.data.draft.status).toBe("APPROVED");

    const wrongPlatform = await creator.post(`/drafts/${draft.id}/post`, {
      url: "https://www.instagram.com/reel/abc123/",
      expectedVersion: approved.body.data.draft.version,
    });
    expect(wrongPlatform.body.error.code).toBe("UNSUPPORTED_PLATFORM");

    const posted = await creator.post(`/drafts/${draft.id}/post`, {
      url: `https://youtu.be/live${suffix}`,
      expectedVersion: approved.body.data.draft.version,
    });
    expect(posted.status).toBe(201);
    expect(posted.body.data.draft.status).toBe("POSTED");
    expect(posted.body.data.draft.revisions).toHaveLength(2);
    expect(posted.body.data.draft.reviews).toHaveLength(2);
    const submission = await prisma.submission.findUnique({ where: { draftId: draft.id } });
    expect(submission?.reviewStatus).toBe("VERIFICATION_REQUIRED");

    const mine = await creator.get("/submissions/me");
    const row = (mine.body.data.items as Array<{ id: string; fromDraft: boolean }>).find((item) => item.id === submission?.id);
    expect(row?.fromDraft).toBe(true);
  });
});
