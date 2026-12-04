import "dotenv/config";
import { hashPassword } from "@clipx/auth";
import { prisma } from "@clipx/database";
import { postFunding } from "@clipx/financial-engine";
import { encryptSecret } from "@clipx/integrations";
import { releasePayoutRound, settleCampaign } from "@clipx/reward-engine";
import { newId } from "@clipx/utilities";
import { ROLE_PERMISSIONS, SYSTEM_ROLE_LABELS, PLATFORM_ROLES } from "@clipx/auth";
import { seedCatalog } from "./seed-catalog";

const DEMO_PASSWORD = "Demo#12345";

async function clearAll(): Promise<void> {
  await prisma.campaign.updateMany({ data: { activeRuleVersionId: null } });
  const deletions = [
    prisma.reconciliationItem,
    prisma.integrationHealth,
    prisma.platformSetting,
    prisma.featureFlag,
    prisma.idempotencyRecord,
    prisma.outboxEvent,
    prisma.auditLog,
    prisma.notification,
    prisma.fraudCase,
    prisma.payoutHold,
    prisma.withdrawal,
    prisma.payoutAccount,
    prisma.webhookEvent,
    prisma.paymentOrder,
    prisma.paymentQuote,
    prisma.earning,
    prisma.rewardAllocation,
    prisma.rewardCalculation,
    prisma.payoutRound,
    prisma.submissionMetricSnapshot,
    prisma.submissionReview,
    prisma.submission,
    prisma.contentDraftReview,
    prisma.contentDraftRevision,
    prisma.contentDraft,
    prisma.campaignApplication,
    prisma.campaignMember,
    prisma.campaignBudgetEvent,
    prisma.campaignAsset,
    prisma.bookmark,
    prisma.campaignRuleVersion,
    prisma.campaign,
    prisma.ledgerEntry,
    prisma.ledgerTransaction,
    prisma.balanceProjection,
    prisma.ledgerAccount,
    prisma.organizationBrand,
    prisma.agencyClient,
    prisma.organizationMember,
    prisma.teamInvitation,
    prisma.campaignTrendingSnapshot,
    prisma.userRole,
    prisma.rolePermission,
    prisma.permission,
    prisma.role,
    prisma.socialCredential,
    prisma.socialAccount,
    prisma.oAuthState,
    prisma.refreshToken,
    prisma.authSession,
    prisma.creatorProfile,
    prisma.userProfile,
    prisma.user,
    prisma.organization,
  ];

  for (const deletion of deletions) {
    await deletion.deleteMany();
  }
}

const PERMISSIONS = [
  "profile:read:self",
  "profile:write:self",
  "creator:self",
  "campaign:create",
  "campaign:read",
  "campaign:update",
  "campaign:delete",
  "campaign:approve",
  "campaign:join",
  "application:decide",
  "submission:create",
  "submission:read",
  "submission:review",
  "submission:override",
  "analytics:read",
  "export:create",
  "finance:read",
  "finance:write",
  "refund:approve",
  "wallet:self",
  "withdrawal:approve",
  "payout:release",
  "ledger:read",
  "ledger:adjust",
  "fraud:read",
  "fraud:decide",
  "kyc:read",
  "kyc:decide",
  "team:invite",
  "team:remove",
  "user:suspend",
  "settings:write",
  "flag:write",
  "audit:read",
  "job:retry",
];

const ROLES = [
  "CREATOR",
  "BRAND_OWNER",
  "BRAND_ADMIN",
  "BRAND_MODERATOR",
  "BRAND_ANALYST",
  "BRAND_MEMBER",
  "AGENCY_OWNER",
  "AGENCY_MANAGER",
  "SUPPORT_AGENT",
  "CAMPAIGN_MANAGER",
  "CONTENT_REVIEWER",
  "ANALYTICS_VIEWER",
  "FINANCE_ADMIN",
  "RISK_REVIEWER",
  "PLATFORM_ADMIN",
  "SUPER_ADMIN",
];

async function seedAccessControl(): Promise<void> {
  await prisma.role.createMany({
    data: ROLES.map((key) => ({
      id: `rol_${key.toLowerCase()}`,
      key,
      name: SYSTEM_ROLE_LABELS[key]?.name ?? key.replaceAll("_", " "),
      description: SYSTEM_ROLE_LABELS[key]?.description ?? null,
      isSystem: true,
      isPlatform: PLATFORM_ROLES.has(key),
    })),
  });
  // Every permission any built-in role names, so custom roles can link to the same rows.
  const keys = new Set<string>(PERMISSIONS);
  for (const list of Object.values(ROLE_PERMISSIONS)) for (const key of list) if (key !== "*") keys.add(key);
  await prisma.permission.createMany({
    data: [...keys].map((key) => ({ id: `per_${key.replaceAll(":", "_")}`, key })),
  });
}

const CATEGORY_OF: Record<string, string> = {
  Beauty: "Consumer products",
  "Food & drink": "Food",
  Gaming: "Gaming",
  Fashion: "Fashion",
  Fitness: "Fitness",
  Finance: "Finance",
  Entertainment: "Entertainment",
  Lifestyle: "Lifestyle",
};

interface CampaignSeed {
  id: string;
  slug: string;
  title: string;
  description: string;
  brandId: string;
  budgetMinor: bigint;
  rateMinor: bigint;
  capMinor: bigint;
  platforms: Array<"YOUTUBE" | "INSTAGRAM" | "TIKTOK" | "X">;
  contentType: "CLIPPING" | "UGC" | "SPONSORED_ORIGINAL";
  accent: string;
  specialties: string[];
  contentRequirements?: string[];
  requiresDraftReview?: boolean;
  visibility?: "PUBLIC" | "APPLICATION";
  minimumViews?: number;
  endsInDays?: number;
  publishedDaysAgo?: number;
}

/**
 * Sandbox fixtures for the creator workspace: recent joins (Trending), shareable
 * sample clips (Top clips), review history (Fast review), applications and drafts
 * in every state. Every record belongs to an isDemo campaign.
 */
async function seedCreatorWorkspace(input: {
  now: Date;
  day: number;
  creatorIds: string[];
  brandModId: string;
  ruleVersions: Map<string, string>;
}): Promise<void> {
  const { now, day, creatorIds, brandModId, ruleVersions } = input;
  const ago = (days: number) => new Date(now.getTime() - days * day);
  const [priya, aarav, meera, kabir, riya, rohan] = creatorIds as [string, string, string, string, string, string];

  // Joins in the last 7 days. Trending ranks by these plus verified submissions.
  const joins: Array<[string, string, number]> = [
    ["cmp_speedrun_0001", rohan, 2],
    ["cmp_speedrun_0001", kabir, 2],
    ["cmp_speedrun_0001", aarav, 1],
    ["cmp_glowroutine_0001", priya, 1],
    ["cmp_glowroutine_0001", meera, 1],
    ["cmp_glowroutine_0001", riya, 0],
    ["cmp_streetwear_0001", riya, 3],
    ["cmp_streetwear_0001", rohan, 2],
    ["cmp_coldbrew_0001", kabir, 9],
    ["cmp_salary_0001", priya, 3],
    ["cmp_5am_0001", priya, 6],
    ["cmp_ledgerly_0001", meera, 4],
    ["cmp_ledgerly_0001", kabir, 3],
  ];
  await prisma.campaignMember.createMany({
    data: joins.map(([campaignId, creatorId, daysAgo], index) => ({
      id: `cmm_sandbox_${String(index + 1).padStart(4, "0")}`,
      campaignId,
      creatorId,
      ruleVersionId: ruleVersions.get(campaignId)!,
      joinedAt: ago(daysAgo),
    })),
  });

  // Applications: Priya is pending on one campaign; Rohan was accepted and joined the other.
  await prisma.campaignApplication.createMany({
    data: [
      { id: "app_sandbox_0001", campaignId: "cmp_esports_0001", creatorId: priya, message: "Two clutch edits linked in my portfolio.", status: "PENDING" },
      { id: "app_sandbox_0002", campaignId: "cmp_esports_0001", creatorId: rohan, status: "ACCEPTED", decidedBy: brandModId, decidedAt: ago(1) },
      { id: "app_sandbox_0003", campaignId: "cmp_streetfood_0001", creatorId: meera, status: "DECLINED", decidedBy: brandModId, decidedAt: ago(5) },
    ],
  });
  await prisma.campaignMember.create({
    data: {
      id: "cmm_sandbox_esports_rohan",
      campaignId: "cmp_esports_0001",
      creatorId: rohan,
      ruleVersionId: ruleVersions.get("cmp_esports_0001")!,
      joinedAt: ago(1),
    },
  });

  // Approved, verified clips on Speedrun with reviews a few hours after submission.
  const speedrun: Array<{ id: string; creatorId: string; social: string | null; platform: "YOUTUBE" | "TIKTOK"; external: string; views: bigint; poster: string; sample: boolean; hours: number }> = [
    { id: "sub_sandbox_speed_0001", creatorId: rohan, social: "soc_rohan_yt_0001", platform: "YOUTUBE", external: "zeskSandboxSpeed01", views: 41_300n, poster: "/art/briefs/game.webp", sample: true, hours: 6 },
    { id: "sub_sandbox_speed_0002", creatorId: kabir, social: "soc_kabir_yt_0001", platform: "YOUTUBE", external: "zeskSandboxSpeed02", views: 18_900n, poster: "/art/skate-session.jpg", sample: true, hours: 20 },
    { id: "sub_sandbox_speed_0003", creatorId: aarav, social: "soc_aarav_yt_0001", platform: "YOUTUBE", external: "zeskSandboxSpeed03", views: 7_250n, poster: "/art/creator-camera.jpg", sample: false, hours: 30 },
  ];
  for (const [index, clip] of speedrun.entries()) {
    const submittedAt = ago(5 - index);
    await prisma.submission.create({
      data: {
        id: clip.id,
        campaignId: "cmp_speedrun_0001",
        campaignRuleVersionId: ruleVersions.get("cmp_speedrun_0001")!,
        creatorId: clip.creatorId,
        socialAccountId: clip.social,
        platform: clip.platform,
        canonicalUrl: `https://www.youtube.com/watch?v=${clip.external}`,
        externalContentId: clip.external,
        caption: "Neon Drift run. #CLIPXPartner @clipx",
        publishedAt: submittedAt,
        submittedAt,
        reviewStatus: "APPROVED",
        verificationStatus: "VERIFIED",
        verificationSource: "MANUAL",
        trackingStartsAt: submittedAt,
        trackingEndsAt: new Date(submittedAt.getTime() + 30 * day),
        isSample: clip.sample,
        posterUrl: clip.poster,
        version: 1,
      },
    });
    await prisma.submissionReview.create({
      data: {
        id: `rev_sandbox_speed_000${index + 1}`,
        submissionId: clip.id,
        reviewerId: brandModId,
        decision: "APPROVE",
        expectedVersion: 0,
        createdAt: new Date(submittedAt.getTime() + clip.hours * 3_600_000),
      },
    });
    await prisma.submissionMetricSnapshot.create({
      data: {
        id: newId("snapshot"),
        submissionId: clip.id,
        metricName: "views",
        metricValue: clip.views,
        metricDefinitionVersion: "views-v1",
        observedAt: ago(0.5),
        providerSource: "manual",
        retrievalStatus: "OK",
        verificationSource: "MANUAL",
      },
    });
  }

  // The settled clips double as shareable examples for their campaigns.
  await prisma.submission.update({ where: { id: "sub_priya_monsoon_0001" }, data: { isSample: true, posterUrl: "/art/briefs/skincare.webp" } });
  await prisma.submission.update({ where: { id: "sub_aarav_5am_0001" }, data: { isSample: true, posterUrl: "/art/briefs/track.webp" } });

  // Priya's other submission states: one rejected with feedback, one waiting for verification.
  await prisma.submission.create({
    data: {
      id: "sub_sandbox_priya_5am_0001",
      campaignId: "cmp_5am_0001",
      campaignRuleVersionId: ruleVersions.get("cmp_5am_0001")!,
      creatorId: priya,
      socialAccountId: "soc_priya_yt_0001",
      platform: "YOUTUBE",
      canonicalUrl: "https://www.youtube.com/watch?v=zeskSandboxPriya5am",
      externalContentId: "zeskSandboxPriya5am",
      publishedAt: ago(4),
      submittedAt: ago(4),
      reviewStatus: "REJECTED",
      verificationStatus: "VERIFIED",
      verificationSource: "MANUAL",
      version: 1,
    },
  });
  await prisma.submissionReview.create({
    data: {
      id: "rev_sandbox_priya_5am_0001",
      submissionId: "sub_sandbox_priya_5am_0001",
      reviewerId: brandModId,
      decision: "REJECT",
      reasonCode: "MISSING_REQUIREMENT",
      note: "The #CLIPXPartner hashtag is missing from the caption. Add it and submit a new post.",
      expectedVersion: 0,
      createdAt: ago(3),
    },
  });

  // Drafts on the review-first campaigns, one in each state, with full history.
  type DraftSeed = {
    id: string;
    campaignId: string;
    title: string;
    status: "PENDING" | "NEEDS_CHANGES" | "APPROVED" | "POSTED" | "REJECTED";
    revisions: Array<{ daysAgo: number; notes?: string }>;
    reviews: Array<{ revision: number; decision: "APPROVE" | "REQUEST_CHANGES" | "REJECT"; note?: string; daysAgo: number }>;
  };
  const drafts: DraftSeed[] = [
    {
      id: "drf_sandbox_0001",
      campaignId: "cmp_glowroutine_0001",
      title: "Morning routine, take one",
      status: "NEEDS_CHANGES",
      revisions: [{ daysAgo: 1, notes: "First cut, 58 seconds." }],
      reviews: [{ revision: 1, decision: "REQUEST_CHANGES", note: "Lovely light. Please remove the line about clearing acne; we cannot make that claim.", daysAgo: 0.5 }],
    },
    {
      id: "drf_sandbox_0002",
      campaignId: "cmp_glowroutine_0001",
      title: "Two-product glow, short version",
      status: "APPROVED",
      revisions: [
        { daysAgo: 1, notes: "Short version." },
        { daysAgo: 0.6, notes: "Swapped the music for the campaign sound." },
      ],
      reviews: [
        { revision: 1, decision: "REQUEST_CHANGES", note: "Use the campaign sound, please.", daysAgo: 0.8 },
        { revision: 2, decision: "APPROVE", note: "Approved. Post it whenever you are ready.", daysAgo: 0.3 },
      ],
    },
    {
      id: "drf_sandbox_0003",
      campaignId: "cmp_salary_0001",
      title: "Splitting ₹28,000 the boring way",
      status: "PENDING",
      revisions: [{ daysAgo: 0.2 }],
      reviews: [],
    },
    {
      id: "drf_sandbox_0004",
      campaignId: "cmp_salary_0001",
      title: "Crypto with my first salary",
      status: "REJECTED",
      revisions: [{ daysAgo: 3 }],
      reviews: [{ revision: 1, decision: "REJECT", note: "We cannot run content about crypto returns on this campaign.", daysAgo: 2.5 }],
    },
    {
      id: "drf_sandbox_0005",
      campaignId: "cmp_salary_0001",
      title: "50-30-20 in real life",
      status: "POSTED",
      revisions: [{ daysAgo: 3 }],
      reviews: [{ revision: 1, decision: "APPROVE", daysAgo: 2.8 }],
    },
  ];
  for (const draft of drafts) {
    await prisma.contentDraft.create({
      data: {
        id: draft.id,
        campaignId: draft.campaignId,
        creatorId: priya,
        title: draft.title,
        status: draft.status,
        currentRevision: draft.revisions.length,
        version: draft.revisions.length + draft.reviews.length,
        createdAt: ago(draft.revisions[0]!.daysAgo),
      },
    });
    await prisma.contentDraftRevision.createMany({
      data: draft.revisions.map((revision, index) => ({
        id: `${draft.id.replace("drf_", "drv_")}_${index + 1}`,
        draftId: draft.id,
        revisionNumber: index + 1,
        mediaUrl: `https://drive.example.com/sandbox/${draft.id}/v${index + 1}.mp4`,
        notes: revision.notes ?? null,
        createdAt: ago(revision.daysAgo),
      })),
    });
    if (draft.reviews.length) {
      await prisma.contentDraftReview.createMany({
        data: draft.reviews.map((review, index) => ({
          id: `${draft.id.replace("drf_", "drw_")}_${index + 1}`,
          draftId: draft.id,
          revisionNumber: review.revision,
          reviewerId: brandModId,
          decision: review.decision,
          note: review.note ?? null,
          createdAt: ago(review.daysAgo),
        })),
      });
    }
  }
  await prisma.submission.create({
    data: {
      id: "sub_sandbox_priya_salary_0001",
      campaignId: "cmp_salary_0001",
      campaignRuleVersionId: ruleVersions.get("cmp_salary_0001")!,
      creatorId: priya,
      socialAccountId: "soc_priya_yt_0001",
      platform: "YOUTUBE",
      canonicalUrl: "https://www.youtube.com/watch?v=zeskSandboxSalary01",
      externalContentId: "zeskSandboxSalary01",
      publishedAt: ago(2.5),
      submittedAt: ago(2.5),
      reviewStatus: "VERIFICATION_REQUIRED",
      verificationStatus: "PENDING",
      verificationSource: "MANUAL",
      draftId: "drf_sandbox_0005",
    },
  });
}

async function main(): Promise<void> {
  if (process.env.SEED_DEMO_DATA === "0") {
    console.log("SEED_DEMO_DATA=0, refusing to seed demo data");
    return;
  }

  await clearAll();
  await seedAccessControl();

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const now = new Date();
  const day = 86_400_000;

  const brandOrgId = "org_limat_studio_0001";
  const platformOrgId = "org_clipx_platform_0001";

  await prisma.organization.createMany({
    data: [
      { id: brandOrgId, type: "BRAND", name: "LIMAT Studio", slug: "limat-studio" },
      { id: platformOrgId, type: "PLATFORM", name: "CLIPX", slug: "clipx-platform" },
    ],
  });

  const ownerId = "usr_owner_demo_0001";
  const adminId = "usr_admin_demo_0001";
  const financeId = "usr_finance_demo_0001";
  const brandOwnerId = "usr_brand_demo_0001";
  const brandModId = "usr_mod_demo_0001";
  const creatorIds = [
    "usr_creator_demo_0001",
    "usr_creator_demo_0002",
    "usr_creator_demo_0003",
    "usr_creator_demo_0004",
    "usr_creator_demo_0005",
    "usr_creator_demo_0006",
  ];

  await prisma.user.createMany({
    data: [
      {
        id: ownerId,
        email: "owner@clipx.test",
        passwordHash,
        emailVerifiedAt: now,
        defaultWorkspaceId: platformOrgId,
        isPlatformOwner: true,
      },
      {
        id: adminId,
        email: "admin@clipx.test",
        passwordHash,
        emailVerifiedAt: now,
        defaultWorkspaceId: platformOrgId,
      },
      {
        id: financeId,
        email: "finance@clipx.test",
        passwordHash,
        emailVerifiedAt: now,
        defaultWorkspaceId: platformOrgId,
      },
      {
        id: brandOwnerId,
        email: "brand@clipx.test",
        passwordHash,
        emailVerifiedAt: now,
        defaultWorkspaceId: brandOrgId,
      },
      {
        id: brandModId,
        email: "moderator@clipx.test",
        passwordHash,
        emailVerifiedAt: now,
        defaultWorkspaceId: brandOrgId,
      },
      ...creatorIds.map((id, index) => ({
        id,
        email: `creator${index + 1}@clipx.test`,
        passwordHash,
        emailVerifiedAt: now,
      })),
    ],
  });

  const names = [
    ["Priya Sharma", "priyacuts"],
    ["Aarav Mehta", "aaravedits"],
    ["Meera Nair", "meeramakes"],
    ["Kabir Shah", "kabirframes"],
    ["Riya Das", "riyareels"],
    ["Rohan Iyer", "rohanclips"],
  ] as const;

  await prisma.userProfile.createMany({
    data: [
      { userId: ownerId, displayName: "Zesk Owner", countryCode: "IN" },
      { userId: adminId, displayName: "Ananya Rao", countryCode: "IN" },
      { userId: financeId, displayName: "Farah Qureshi", countryCode: "IN" },
      { userId: brandOwnerId, displayName: "Vikram Sethi", countryCode: "IN" },
      { userId: brandModId, displayName: "Neha Kapoor", countryCode: "IN" },
      ...creatorIds.map((id, index) => ({
        userId: id,
        displayName: names[index]?.[0] ?? "Creator",
        countryCode: "IN",
        avatarUrl: null,
      })),
    ],
  });

  await prisma.creatorProfile.createMany({
    data: creatorIds.map((id, index) => ({
      userId: id,
      username: names[index]?.[1] ?? `creator${index}`,
      bio:
        index === 0
          ? "Short-form editor. Skincare, travel, and quiet mornings."
          : "Making clips people finish. Mumbai.",
      niche: index === 0 ? ["Beauty", "Lifestyle"] : ["Entertainment", "Culture"],
      languages: ["Hindi", "English"],
      experienceLevel: index < 2 ? "ESTABLISHED" : "RISING",
      leaderboardOptIn: true,
    })),
  });

  await prisma.organizationMember.createMany({
    data: [
      { id: "mem_brand_owner_0001", organizationId: brandOrgId, userId: brandOwnerId, roleKey: "BRAND_OWNER" },
      { id: "mem_brand_mod_0001", organizationId: brandOrgId, userId: brandModId, roleKey: "BRAND_MODERATOR" },
    ],
  });

  await prisma.userRole.createMany({
    data: [
      { id: "uro_owner_0001", userId: ownerId, roleId: "rol_super_admin", organizationId: platformOrgId },
      { id: "uro_admin_0001", userId: adminId, roleId: "rol_platform_admin", organizationId: platformOrgId },
      { id: "uro_finance_0001", userId: financeId, roleId: "rol_finance_admin", organizationId: platformOrgId },
      { id: "uro_brand_owner_0001", userId: brandOwnerId, roleId: "rol_brand_owner", organizationId: brandOrgId },
      { id: "uro_brand_mod_0001", userId: brandModId, roleId: "rol_brand_moderator", organizationId: brandOrgId },
      ...creatorIds.map((userId, index) => ({
        id: `uro_creator_000${index + 1}`,
        userId,
        roleId: "rol_creator",
      })),
    ],
  });

  const brands = [
    { id: "brd_glow_0001", name: "Glow Theory", slug: "glow-theory" },
    { id: "brd_nocturne_0001", name: "Nocturne", slug: "nocturne" },
    { id: "brd_pixel_0001", name: "Pixel Forge", slug: "pixel-forge" },
    { id: "brd_brew_0001", name: "Brew & Co.", slug: "brew-and-co" },
    { id: "brd_ledgerly_0001", name: "Ledgerly", slug: "ledgerly" },
    { id: "brd_northstar_0001", name: "Northstar Audio", slug: "northstar-audio" },
  ];

  await prisma.organizationBrand.createMany({
    data: brands.map((brand) => ({ ...brand, organizationId: brandOrgId, verifiedAt: now })),
  });

  const campaignSeeds: CampaignSeed[] = [
    {
      id: "cmp_monsoon_0001",
      slug: "monsoon-reset-glow-theory",
      title: "The Monsoon Reset",
      description:
        "Create a 30 to 60 second clip about resetting your skin routine for humid weather. Show the product in use, keep the tone calm, and use the campaign sound. We reward clean hooks and watch-through, not follower count.",
      brandId: "brd_glow_0001",
      budgetMinor: 20_000_000n,
      rateMinor: 12_000n,
      capMinor: 800_000n,
      platforms: ["YOUTUBE", "INSTAGRAM"],
      contentType: "CLIPPING",
      accent: "gold",
      specialties: ["Beauty", "Lifestyle"],
      contentRequirements: ["30 to 60 seconds, vertical 9:16", "Product visible in the first 3 seconds", "Use the campaign sound"],
      publishedDaysAgo: 8,
    },
    {
      id: "cmp_5am_0001",
      slug: "5am-club-fitness-app",
      title: "The 5AM Club",
      description:
        "Make a short clip that shows how you build a morning routine with the app. We want honest, lived-in footage. No before and after transformations, no medical claims, and no fake timers.",
      brandId: "brd_northstar_0001",
      budgetMinor: 15_000_000n,
      rateMinor: 9_000n,
      capMinor: 500_000n,
      platforms: ["YOUTUBE", "INSTAGRAM", "TIKTOK"],
      contentType: "UGC",
      accent: "blue",
      specialties: ["Fitness", "Lifestyle"],
      contentRequirements: ["Real footage of your own routine", "No medical or weight-loss claims"],
      publishedDaysAgo: 8,
    },
    {
      id: "cmp_streetwear_0001",
      slug: "streetwear-drop-004-nocturne",
      title: "Streetwear Drop 004",
      description:
        "Shoot a fit check around the Drop 004 jacket. Natural light, real streets, one clean silhouette shot. Show the garment tag and use the required hashtag. Keep captions in Hindi or English.",
      brandId: "brd_nocturne_0001",
      budgetMinor: 30_000_000n,
      rateMinor: 15_000n,
      capMinor: 1_200_000n,
      platforms: ["YOUTUBE", "INSTAGRAM"],
      contentType: "CLIPPING",
      accent: "purple",
      specialties: ["Fashion", "Lifestyle"],
      contentRequirements: ["Show the garment tag on camera", "Captions in Hindi or English"],
      minimumViews: 2_000,
      publishedDaysAgo: 6,
    },
    {
      id: "cmp_indie_0001",
      slug: "indie-game-launch-pixel-forge",
      title: "Indie Game Launch: Hollow Tide",
      description:
        "Play the first 20 minutes and cut your honest reaction. One spoiler-free hook, one gameplay beat, one verdict. We are looking for creators who can explain a game without shouting.",
      brandId: "brd_pixel_0001",
      budgetMinor: 10_000_000n,
      rateMinor: 7_500n,
      capMinor: 400_000n,
      platforms: ["YOUTUBE"],
      contentType: "UGC",
      accent: "green",
      specialties: ["Gaming"],
      contentRequirements: ["No story spoilers past the first chapter", "One gameplay beat and one verdict"],
      minimumViews: 500,
      publishedDaysAgo: 5,
    },
    {
      id: "cmp_coldbrew_0001",
      slug: "cold-brew-hot-takes-brew-co",
      title: "Cold Brew, Hot Takes",
      description:
        "Make a 20 second clip pairing a hot take with a cold brew. Keep it funny, keep it kind. Show the can, say the product name, and tag the brand. No alcohol references.",
      brandId: "brd_brew_0001",
      budgetMinor: 7_500_000n,
      rateMinor: 6_000n,
      capMinor: 300_000n,
      platforms: ["INSTAGRAM", "TIKTOK"],
      contentType: "UGC",
      accent: "amber",
      specialties: ["Food & drink", "Comedy"],
      contentRequirements: ["Show the can and say the product name", "No alcohol references"],
      endsInDays: 4,
      publishedDaysAgo: 12,
    },
    {
      id: "cmp_ledgerly_0001",
      slug: "fintech-for-freelancers-ledgerly",
      title: "Fintech for Freelancers",
      description:
        "Explain one money habit that changed how you freelance. Use the app screen once, no income claims, no investment advice. We want practical, specific stories from real work.",
      brandId: "brd_ledgerly_0001",
      budgetMinor: 12_500_000n,
      rateMinor: 11_000n,
      capMinor: 600_000n,
      platforms: ["YOUTUBE", "INSTAGRAM"],
      contentType: "CLIPPING",
      accent: "cyan",
      specialties: ["Finance", "Education"],
      contentRequirements: ["No income claims or investment advice", "Show the app screen once"],
      publishedDaysAgo: 10,
    },
    // Sandbox fixtures added for the Discover shelves, drafts and application states. Demo data only.
    {
      id: "cmp_speedrun_0001",
      slug: "speedrun-highlights-pixel-forge",
      title: "Speedrun Highlights: Neon Drift",
      description:
        "Cut your best 30 second run from Neon Drift. Show the timer, keep the commentary short, and end on the finish line. Beginners welcome: a clean run beats a fast one.",
      brandId: "brd_pixel_0001",
      budgetMinor: 6_000_000n,
      rateMinor: 8_000n,
      capMinor: 250_000n,
      platforms: ["YOUTUBE", "TIKTOK"],
      contentType: "CLIPPING",
      accent: "green",
      specialties: ["Gaming"],
      contentRequirements: ["Timer visible for the whole run", "Under 45 seconds"],
      minimumViews: 250,
      publishedDaysAgo: 3,
    },
    {
      id: "cmp_esports_0001",
      slug: "mobile-esports-clutch-moments",
      title: "Mobile Esports: Clutch Moments",
      description:
        "Apply with two of your best mobile esports clips. Approved creators cut tournament clutch moments from our VOD library and post them with the event hashtag.",
      brandId: "brd_pixel_0001",
      budgetMinor: 18_000_000n,
      rateMinor: 14_000n,
      capMinor: 900_000n,
      platforms: ["YOUTUBE", "INSTAGRAM"],
      contentType: "CLIPPING",
      accent: "green",
      specialties: ["Gaming", "Entertainment"],
      contentRequirements: ["Use only footage from the provided VOD library", "Event hashtag in the caption"],
      visibility: "APPLICATION",
      minimumViews: 5_000,
      publishedDaysAgo: 2,
    },
    {
      id: "cmp_glowroutine_0001",
      slug: "five-minute-glow-routine",
      title: "Five-Minute Glow Routine",
      description:
        "Film a five minute morning routine using two Glow Theory products. Drafts are reviewed before you post so the product claims stay accurate.",
      brandId: "brd_glow_0001",
      budgetMinor: 9_000_000n,
      rateMinor: 10_000n,
      capMinor: 400_000n,
      platforms: ["INSTAGRAM", "YOUTUBE"],
      contentType: "UGC",
      accent: "gold",
      specialties: ["Beauty", "Lifestyle"],
      contentRequirements: ["Upload a draft for brand review before posting", "No skin-condition or medical claims", "Natural light, no beauty filters"],
      requiresDraftReview: true,
      minimumViews: 1_500,
      publishedDaysAgo: 1,
    },
    {
      id: "cmp_salary_0001",
      slug: "first-salary-budget-ledgerly",
      title: "My First Salary Budget",
      description:
        "Walk through how you split your first salary. Drafts are reviewed for financial-claim compliance before you publish.",
      brandId: "brd_ledgerly_0001",
      budgetMinor: 8_000_000n,
      rateMinor: 9_500n,
      capMinor: 350_000n,
      platforms: ["YOUTUBE", "INSTAGRAM"],
      contentType: "UGC",
      accent: "cyan",
      specialties: ["Finance", "Lifestyle"],
      contentRequirements: ["Draft review required", "No investment advice or return promises"],
      requiresDraftReview: true,
      publishedDaysAgo: 4,
    },
    {
      id: "cmp_streetfood_0001",
      slug: "street-food-sound-bites",
      title: "Street Food Sound Bites",
      description:
        "Apply to cut 15 second sound-first clips at your favourite street food stall, paired with a cold brew. Approved creators get the campaign sound pack.",
      brandId: "brd_brew_0001",
      budgetMinor: 5_000_000n,
      rateMinor: 7_000n,
      capMinor: 200_000n,
      platforms: ["INSTAGRAM", "TIKTOK"],
      contentType: "UGC",
      accent: "amber",
      specialties: ["Food & drink"],
      visibility: "APPLICATION",
      minimumViews: 1_000,
      endsInDays: 2,
      publishedDaysAgo: 14,
    },
  ];

  const ruleVersions = new Map<string, string>();
  const campaignBrandIds = new Map<string, string>();

  for (const seed of campaignSeeds) {
    campaignBrandIds.set(seed.id, seed.brandId);
    const ruleVersionId = seed.id.replace("cmp_", "crv_");
    ruleVersions.set(seed.id, ruleVersionId);

    await prisma.campaign.create({
      data: {
        id: seed.id,
        organizationId: brandOrgId,
        brandId: seed.brandId,
        title: seed.title,
        slug: seed.slug,
        description: seed.description,
        contentType: seed.contentType,
        rewardModel: "CPM",
        visibility: seed.visibility ?? "PUBLIC",
        status: "APPROVED",
        rewardBudgetMinor: seed.budgetMinor,
        startsAt: new Date(now.getTime() - (seed.publishedDaysAgo ?? 8) * day),
        endsAt: new Date(now.getTime() + (seed.endsInDays ?? 22) * day),
        approvedAt: now,
        isDemo: true,
        category: CATEGORY_OF[seed.specialties[0] ?? ""] ?? "Lifestyle",
        specialties: seed.specialties,
        contentRequirements: seed.contentRequirements ?? [],
        requiresDraftReview: seed.requiresDraftReview ?? false,
      },
    });

    await prisma.campaignRuleVersion.create({
      data: {
        id: ruleVersionId,
        campaignId: seed.id,
        versionNumber: 1,
        createdBy: brandOwnerId,
        platforms: seed.platforms,
        rules: {
          type: "CPM",
          ratePerThousandMinor: seed.rateMinor.toString(),
          perSubmissionCapMinor: seed.capMinor.toString(),
          perCreatorCapMinor: null,
          minimumEligibleViews: seed.minimumViews ?? 1_000,
          trackingPeriodDays: 30,
          requiredHashtags: ["#CLIPXPartner"],
          requiredMentions: ["@clipx"],
        },
      },
    });

    await prisma.campaign.update({
      where: { id: seed.id },
      data: { activeRuleVersionId: ruleVersionId },
    });

    const brandFee = (seed.budgetMinor * 1_000n) / 10_000n;
    const quote = await prisma.paymentQuote.create({
      data: {
        id: seed.id.replace("cmp_", "quo_"),
        organizationId: brandOrgId,
        campaignId: seed.id,
        rewardBudgetMinor: seed.budgetMinor,
        brandFeeMinor: brandFee,
        totalMinor: seed.budgetMinor + brandFee,
        expiresAt: new Date(now.getTime() + 7 * day),
      },
    });

    const order = await prisma.paymentOrder.create({
      data: {
        id: seed.id.replace("cmp_", "pay_"),
        organizationId: brandOrgId,
        campaignId: seed.id,
        quoteId: quote.id,
        provider: "sandbox",
        providerOrderId: `sandbox_${seed.id}`,
        amountMinor: quote.totalMinor,
        currency: "INR",
        status: "CAPTURED",
        method: "SANDBOX",
        idempotencyKey: `seed-funding:${seed.id}`,
        paidAt: now,
      },
    });

    await prisma.$transaction(async (tx) => {
      await postFunding({
        tx,
        createdBy: adminId,
        organizationId: brandOrgId,
        campaignId: seed.id,
        paymentId: order.id,
        rewardBudgetMinor: seed.budgetMinor,
        brandFeeMinor: brandFee,
        totalMinor: quote.totalMinor,
      });
      await tx.campaign.update({
        where: { id: seed.id },
        data: {
          status: "ACTIVE",
          publishedAt: new Date(now.getTime() - (seed.publishedDaysAgo ?? 8) * day),
          version: { increment: 1 },
        },
      });
      await tx.campaignBudgetEvent.create({
        data: {
          id: newId("campaign"),
          campaignId: seed.id,
          kind: "FUNDING",
          amountMinor: seed.budgetMinor,
          referenceType: "PAYMENT_ORDER",
          referenceId: order.id,
        },
      });
    });
  }

  const socialAccounts = [
    { id: "soc_priya_yt_0001", userId: creatorIds[0]!, platform: "YOUTUBE" as const, handle: "@priyacuts", external: "yt_priya_0001" },
    { id: "soc_aarav_yt_0001", userId: creatorIds[1]!, platform: "YOUTUBE" as const, handle: "@aaravedits", external: "yt_aarav_0001" },
    { id: "soc_meera_ig_0001", userId: creatorIds[2]!, platform: "INSTAGRAM" as const, handle: "@meeramakes", external: "ig_meera_0001" },
    { id: "soc_kabir_yt_0001", userId: creatorIds[3]!, platform: "YOUTUBE" as const, handle: "@kabirframes", external: "yt_kabir_0001" },
    { id: "soc_riya_ig_0001", userId: creatorIds[4]!, platform: "INSTAGRAM" as const, handle: "@riyareels", external: "ig_riya_0001" },
    { id: "soc_rohan_yt_0001", userId: creatorIds[5]!, platform: "YOUTUBE" as const, handle: "@rohanclips", external: "yt_rohan_0001" },
  ];

  await prisma.socialAccount.createMany({
    data: socialAccounts.map((account) => ({
      id: account.id,
      userId: account.userId,
      platform: account.platform,
      externalAccountId: account.external,
      handle: account.handle,
      ownershipVerifiedAt: now,
    })),
  });

  // The first six campaigns keep one member each, joined when the campaign opened.
  await prisma.campaignMember.createMany({
    data: campaignSeeds.slice(0, 6).map((seed, index) => ({
      id: `cmm_demo_000${index + 1}`,
      campaignId: seed.id,
      creatorId: creatorIds[index]!,
      ruleVersionId: ruleVersions.get(seed.id)!,
      joinedAt: new Date(now.getTime() - 8 * day),
    })),
  });

  const approvedSeeds = [
    {
      id: "sub_priya_monsoon_0001",
      campaignId: "cmp_monsoon_0001",
      creatorId: creatorIds[0]!,
      socialAccountId: "soc_priya_yt_0001",
      external: "clipxDemoMonsoon01",
      views: 128_400n,
    },
    {
      id: "sub_aarav_5am_0001",
      campaignId: "cmp_5am_0001",
      creatorId: creatorIds[1]!,
      socialAccountId: "soc_aarav_yt_0001",
      external: "clipxDemo5am01",
      views: 96_000n,
    },
  ];

  for (const seed of approvedSeeds) {
    await prisma.submission.create({
      data: {
        id: seed.id,
        campaignId: seed.campaignId,
        campaignRuleVersionId: ruleVersions.get(seed.campaignId)!,
        creatorId: seed.creatorId,
        socialAccountId: seed.socialAccountId,
        platform: "YOUTUBE",
        canonicalUrl: `https://www.youtube.com/watch?v=${seed.external}`,
        externalContentId: seed.external,
        caption: "Monsoon reset. #CLIPXPartner @clipx",
        publishedAt: new Date(now.getTime() - 12 * day),
        reviewStatus: "APPROVED",
        verificationStatus: "VERIFIED",
        verificationSource: "MANUAL",
        trackingStartsAt: new Date(now.getTime() - 12 * day),
        trackingEndsAt: new Date(now.getTime() + 18 * day),
      },
    });

    await prisma.submissionMetricSnapshot.create({
      data: {
        id: newId("snapshot"),
        submissionId: seed.id,
        metricName: "views",
        metricValue: seed.views,
        metricDefinitionVersion: "views-v1",
        observedAt: new Date(now.getTime() - day),
        providerSource: "manual",
        retrievalStatus: "OK",
        verificationSource: "MANUAL",
      },
    });
  }

  const pendingId = "sub_meera_street_0001";
  await prisma.submission.create({
    data: {
      id: pendingId,
      campaignId: "cmp_streetwear_0001",
      campaignRuleVersionId: ruleVersions.get("cmp_streetwear_0001")!,
      creatorId: creatorIds[2]!,
      socialAccountId: "soc_meera_ig_0001",
      platform: "INSTAGRAM",
      canonicalUrl: "https://www.instagram.com/reel/clipxDemoStreet01/",
      externalContentId: "clipxDemoStreet01",
      caption: "Drop 004. #CLIPXPartner @clipx",
      publishedAt: new Date(now.getTime() - 2 * day),
      reviewStatus: "PENDING_REVIEW",
      verificationStatus: "VERIFIED",
      verificationSource: "MANUAL",
      trackingStartsAt: new Date(now.getTime() - 2 * day),
      trackingEndsAt: new Date(now.getTime() + 28 * day),
    },
  });

  await prisma.submissionMetricSnapshot.create({
    data: {
      id: newId("snapshot"),
      submissionId: pendingId,
      metricName: "views",
      metricValue: 54_200n,
      metricDefinitionVersion: "views-v1",
      observedAt: new Date(now.getTime() - day),
      providerSource: "manual",
      retrievalStatus: "OK",
      verificationSource: "MANUAL",
    },
  });

  const verifyId = "sub_kabir_indie_0001";
  await prisma.submission.create({
    data: {
      id: verifyId,
      campaignId: "cmp_indie_0001",
      campaignRuleVersionId: ruleVersions.get("cmp_indie_0001")!,
      creatorId: creatorIds[3]!,
      socialAccountId: "soc_kabir_yt_0001",
      platform: "YOUTUBE",
      canonicalUrl: "https://www.youtube.com/watch?v=clipxDemoIndie01",
      externalContentId: "clipxDemoIndie01",
      publishedAt: new Date(now.getTime() - day),
      reviewStatus: "VERIFICATION_REQUIRED",
      verificationStatus: "PENDING",
      verificationSource: "MANUAL",
    },
  });

  const round1 = await settleCampaign("cmp_monsoon_0001", adminId);
  await releasePayoutRound(round1.payoutRoundId, financeId);
  const round2 = await settleCampaign("cmp_5am_0001", adminId);
  // Round 2 stays POSTED: the admin posted it, so a finance operator must release it.
  // This makes the maker-checker path demonstrable with the seeded accounts.

  await prisma.campaign.updateMany({
    where: { id: { in: ["cmp_monsoon_0001", "cmp_5am_0001"] } },
    data: { status: "ACTIVE" },
  });

  await seedCreatorWorkspace({ now, day, creatorIds, brandModId, ruleVersions });

  await prisma.payoutAccount.create({
    data: {
      id: "pac_priya_0001",
      creatorId: creatorIds[0]!,
      accountHolderName: "Priya Sharma",
      accountNumberEnc: Buffer.from(encryptSecret("123456789012", process.env.ENCRYPTION_KEY_BASE64 ?? "")),
      accountNumberMask: "********9012",
      ifscEnc: Buffer.from(encryptSecret("HDFC0001234", process.env.ENCRYPTION_KEY_BASE64 ?? "")),
      ifscMask: "HDFC0001234",
      status: "VERIFIED",
      verifiedAt: now,
    },
  });

  await prisma.notification.createMany({
    data: [
      {
        id: "ntf_priya_earnings_0001",
        userId: creatorIds[0]!,
        type: "EARNINGS_AVAILABLE",
        title: "₹7,600 is available",
        body: "The Monsoon Reset settlement cleared. Your sandbox balance is ready.",
        href: "/app/wallet",
        dedupeKey: "seed:earnings:priya:monsoon",
      },
      {
        id: "ntf_brand_review_0001",
        userId: brandOwnerId,
        type: "SUBMISSION_RECEIVED",
        title: "1 submission needs review",
        body: "Meera Nair submitted a clip to Streetwear Drop 004.",
        href: "/brand/submissions",
        dedupeKey: "seed:submission:meera:street",
      },
    ],
  });

  await prisma.fraudCase.create({
    data: {
      id: "frd_demo_0001",
      submissionId: verifyId,
      campaignId: "cmp_indie_0001",
      creatorId: creatorIds[3]!,
      status: "OPEN",
      riskScore: 34,
      riskBand: "MEDIUM",
      signals: [
        { key: "new_account", weight: 12, note: "Account is 9 days old" },
        { key: "view_spike", weight: 22, note: "Views doubled inside 40 minutes" },
      ],
    },
  });

  await prisma.featureFlag.createMany({
    data: [
      { key: "YOUTUBE_AUTO_VERIFY", enabled: false, description: "Disabled until Google OAuth credentials exist" },
      { key: "INSTAGRAM_AUTO_VERIFY", enabled: false, description: "Disabled until Meta app review completes" },
      { key: "SANDBOX_WITHDRAWALS", enabled: true, description: "Sandbox payouts only, no live money" },
      { key: "AGENCIES", enabled: false, description: "Milestone C" },
      { key: "FRAUD_SCORING", enabled: true, description: "Advisory scoring, human decides" },
    ],
  });

  await prisma.platformSetting.createMany({
    data: [
      { key: "brand_platform_fee_bps", value: 1000 },
      { key: "creator_service_fee_bps", value: 500 },
      { key: "minimum_withdrawal_minor", value: "10000" },
      { key: "post_settlement_hold_days", value: 3 },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        id: "aud_seed_campaign_0001",
        actorType: "USER",
        actorId: adminId,
        action: "DEMO_DATA_SEEDED",
        targetType: "PLATFORM",
        targetId: platformOrgId,
        after: { campaigns: campaignSeeds.length, note: "All records are demo data" },
      },
    ],
  });

  const catalog = await seedCatalog({ adminId, passwordHash, now });
  console.log(`Demo catalog: ${catalog.campaigns} campaigns, ${catalog.creators} creators, ${catalog.submissions} submissions.`);

  console.log("Seed complete. Demo data only.");
  console.log("Owner:    owner@clipx.test / Demo#12345");
  console.log("Admin:    admin@clipx.test / Demo#12345");
  console.log("Finance:  finance@clipx.test / Demo#12345");
  console.log("Brand:    brand@clipx.test / Demo#12345");
  console.log("Creator:  creator1@clipx.test / Demo#12345");
  console.log(`Released round: ${round1.payoutRoundId}`);
  console.log(`Posted round awaiting finance: ${round2.payoutRoundId}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
