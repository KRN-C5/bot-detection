-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('PENDING', 'NEEDS_CHANGES', 'APPROVED', 'POSTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DraftReviewDecision" AS ENUM ('APPROVE', 'REQUEST_CHANGES', 'REJECT');

-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "contentRequirements" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "requiresDraftReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "specialties" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "draftId" TEXT,
ADD COLUMN     "isSample" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "posterUrl" TEXT;

-- CreateTable
CREATE TABLE "content_drafts" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "DraftStatus" NOT NULL DEFAULT 'PENDING',
    "currentRevision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "content_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_draft_revisions" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "mediaUrl" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_draft_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_draft_reviews" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "decision" "DraftReviewDecision" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_draft_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "content_drafts_creatorId_status_idx" ON "content_drafts"("creatorId", "status");

-- CreateIndex
CREATE INDEX "content_drafts_campaignId_status_idx" ON "content_drafts"("campaignId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "content_draft_revisions_draftId_revisionNumber_key" ON "content_draft_revisions"("draftId", "revisionNumber");

-- CreateIndex
CREATE INDEX "content_draft_reviews_draftId_createdAt_idx" ON "content_draft_reviews"("draftId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_draftId_key" ON "submissions"("draftId");

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "content_drafts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_drafts" ADD CONSTRAINT "content_drafts_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_drafts" ADD CONSTRAINT "content_drafts_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_draft_revisions" ADD CONSTRAINT "content_draft_revisions_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "content_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_draft_reviews" ADD CONSTRAINT "content_draft_reviews_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "content_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

