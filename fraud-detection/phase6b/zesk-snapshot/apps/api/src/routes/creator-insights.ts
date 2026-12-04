import { Router } from "express";
import { DomainError, profileEditSchema, type CreatorProfileView, type SocialAccountView } from "@clipx/contracts";
import { prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { asyncRoute, requireAuth, requirePermission } from "../http/context.js";
import { sendData } from "../http/errors.js";
import {
  MAX_RANGE_DAYS,
  buildCreatorAnalytics,
  dayKey,
  endOfDay,
  isDayKey,
  startOfDay,
} from "../analytics.js";

const PLATFORMS = ["YOUTUBE", "INSTAGRAM", "TIKTOK", "X", "FACEBOOK"] as const;
type Platform = (typeof PLATFORMS)[number];

function queryString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function metadataSubmissionId(metadata: unknown): string | null {
  if (metadata && typeof metadata === "object" && "submissionId" in metadata) {
    const value = (metadata as { submissionId?: unknown }).submissionId;
    return typeof value === "string" ? value : null;
  }
  return null;
}

async function readProfile(userId: string): Promise<CreatorProfileView> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { profile: true, creatorProfile: true },
  });
  return {
    email: user.email,
    displayName: user.profile?.displayName ?? user.email,
    avatarUrl: user.profile?.avatarUrl ?? null,
    username: user.creatorProfile?.username ?? null,
    bio: user.creatorProfile?.bio ?? null,
    languages: user.creatorProfile?.languages ?? [],
    isCreator: user.creatorProfile !== null,
  };
}

/**
 * Creator analytics plus the signed-in person's own profile and linked accounts.
 * Profile endpoints work for every signed-in user; creator-only fields are ignored
 * for accounts without a creator profile.
 */
export function creatorInsightsRouter(): Router {
  const router = Router();

  router.get(
    "/creator/analytics",
    requireAuth,
    requirePermission("creator:self"),
    asyncRoute(async (req, res) => {
      const userId = req.auth!.userId;
      const today = dayKey(new Date());
      const to = queryString(req.query.to) ?? today;
      const from =
        queryString(req.query.from) ?? dayKey(new Date(startOfDay(to).getTime() - 29 * 86_400_000));
      if (!isDayKey(from) || !isDayKey(to) || from > to) {
        throw new DomainError("VALIDATION_FAILED", "Choose a start date on or before the end date.");
      }
      const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
      if (span > MAX_RANGE_DAYS) {
        throw new DomainError("VALIDATION_FAILED", "Choose a range of one year or less.");
      }
      const rawPlatform = queryString(req.query.platform);
      const platform = rawPlatform && rawPlatform !== "ALL" ? (rawPlatform as Platform) : null;
      if (platform && !PLATFORMS.includes(platform)) {
        throw new DomainError("VALIDATION_FAILED", "That platform is not supported.");
      }

      const rangeStart = startOfDay(from);
      const rangeEnd = endOfDay(to);

      const [submissions, snapshots, entries] = await Promise.all([
        prisma.submission.findMany({
          where: { creatorId: userId },
          select: { id: true, platform: true, submittedAt: true, reviewStatus: true, verificationStatus: true },
        }),
        // Every earlier reading is needed to turn cumulative readings into daily growth.
        prisma.submissionMetricSnapshot.findMany({
          where: {
            submission: { creatorId: userId },
            retrievalStatus: "OK",
            observedAt: { lte: rangeEnd },
          },
          select: { submissionId: true, metricName: true, metricValue: true, observedAt: true },
        }),
        prisma.ledgerEntry.findMany({
          where: {
            direction: "CREDIT",
            account: { code: "2100", subledgerKey: userId },
            transaction: { kind: "ALLOCATION", effectiveAt: { gte: rangeStart, lte: rangeEnd } },
          },
          select: { amountMinor: true, transaction: { select: { effectiveAt: true, metadata: true } } },
        }),
      ]);

      const analytics = buildCreatorAnalytics({
        submissions,
        snapshots,
        earnings: entries.map((entry) => ({
          amountMinor: entry.amountMinor,
          effectiveAt: entry.transaction.effectiveAt,
          submissionId: metadataSubmissionId(entry.transaction.metadata),
        })),
        from,
        to,
        platform,
      });

      sendData(req, res, analytics);
    }),
  );

  router.get(
    "/me/profile",
    requireAuth,
    asyncRoute(async (req, res) => {
      sendData(req, res, { profile: await readProfile(req.auth!.userId) });
    }),
  );

  router.patch(
    "/me/profile",
    requireAuth,
    asyncRoute(async (req, res) => {
      const input = profileEditSchema.parse(req.body);
      const userId = req.auth!.userId;

      await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          include: { profile: true, creatorProfile: true },
        });

        if (input.displayName !== undefined || input.avatarUrl !== undefined) {
          await tx.userProfile.upsert({
            where: { userId },
            create: {
              userId,
              displayName: input.displayName ?? user.email.split("@")[0] ?? "Member",
              avatarUrl: input.avatarUrl ?? null,
            },
            update: {
              ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
              ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
            },
          });
        }

        if (user.creatorProfile && (input.bio !== undefined || input.languages !== undefined)) {
          await tx.creatorProfile.update({
            where: { userId },
            data: {
              ...(input.bio !== undefined ? { bio: input.bio && input.bio.length > 0 ? input.bio : null } : {}),
              ...(input.languages !== undefined ? { languages: input.languages } : {}),
            },
          });
        }

        await tx.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "USER",
            actorId: userId,
            action: "PROFILE_UPDATED",
            targetType: "USER",
            targetId: userId,
            after: { fields: Object.keys(input) },
            requestId: req.requestId,
          },
        });
      });

      sendData(req, res, { profile: await readProfile(userId) });
    }),
  );

  router.get(
    "/me/social-accounts",
    requireAuth,
    asyncRoute(async (req, res) => {
      const accounts = await prisma.socialAccount.findMany({
        where: { userId: req.auth!.userId },
        orderBy: { createdAt: "asc" },
      });
      const items: SocialAccountView[] = accounts.map((account) => {
        const status = account.status.toUpperCase();
        const state: SocialAccountView["state"] =
          status === "CONNECTED" ? "connected" : status === "DISCONNECTED" || status === "REVOKED" ? "disconnected" : "error";
        return {
          id: account.id,
          platform: account.platform,
          handle: account.handle,
          avatarUrl: account.avatarUrl,
          state,
          ownershipVerifiedAt: account.ownershipVerifiedAt?.toISOString() ?? null,
          lastSyncedAt: account.lastSyncedAt?.toISOString() ?? null,
        };
      });
      // No OAuth integration exists in packages/integrations yet, so connecting is not offered.
      sendData(req, res, { items, connect: { available: false, platforms: PLATFORMS } });
    }),
  );

  return router;
}
