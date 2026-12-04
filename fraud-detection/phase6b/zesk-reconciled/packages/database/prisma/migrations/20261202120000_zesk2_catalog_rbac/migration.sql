-- AlterTable
ALTER TABLE "campaign_assets" ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "membersOnly" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "category" TEXT,
ADD COLUMN     "coverImageUrl" TEXT,
ADD COLUMN     "featuredAt" TIMESTAMPTZ(6),
ADD COLUMN     "featuredRank" INTEGER;

-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "isPlatform" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isSystem" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "isPlatformOwner" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "campaign_trending_snapshots" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "signals" JSONB NOT NULL,
    "windowStart" TIMESTAMPTZ(6) NOT NULL,
    "computedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_trending_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_invitations" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(6),
    "acceptedUserId" TEXT,
    "revokedAt" TIMESTAMPTZ(6),
    "sendCount" INTEGER NOT NULL DEFAULT 1,
    "lastSentAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "campaign_trending_snapshots_computedAt_idx" ON "campaign_trending_snapshots"("computedAt");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_trending_snapshots_batchId_rank_key" ON "campaign_trending_snapshots"("batchId", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "team_invitations_tokenHash_key" ON "team_invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "team_invitations_email_status_idx" ON "team_invitations"("email", "status");

-- CreateIndex
CREATE INDEX "campaign_assets_campaignId_sortOrder_idx" ON "campaign_assets"("campaignId", "sortOrder");

-- CreateIndex
CREATE INDEX "campaigns_category_idx" ON "campaigns"("category");

-- CreateIndex
CREATE INDEX "campaigns_featuredAt_idx" ON "campaigns"("featuredAt");

-- AddForeignKey
ALTER TABLE "campaign_trending_snapshots" ADD CONSTRAINT "campaign_trending_snapshots_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_invitations" ADD CONSTRAINT "team_invitations_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- CreateIndex
CREATE INDEX "submissions_campaignId_platform_idx" ON "submissions"("campaignId", "platform");

-- One open invitation per address. Concurrent invites for the same email fail instead of duplicating.
CREATE UNIQUE INDEX "team_invitations_one_pending_per_email" ON "team_invitations"(lower("email")) WHERE "status" = 'PENDING';

-- Existing platform roles keep console access.
UPDATE "roles" SET "isPlatform" = true WHERE "key" IN ('SUPPORT_AGENT', 'FINANCE_ADMIN', 'RISK_REVIEWER', 'PLATFORM_ADMIN', 'SUPER_ADMIN');
