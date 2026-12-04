-- Authorized YouTube Analytics: a second, separate permission on a connected channel.
ALTER TABLE "social_accounts" ADD COLUMN "analyticsSyncedAt" TIMESTAMPTZ(6);
ALTER TABLE "social_accounts" ADD COLUMN "analyticsStatus" TEXT;

ALTER TABLE "oauth_states" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'CONNECT';
ALTER TABLE "oauth_states" ADD COLUMN "socialAccountId" TEXT;

-- What the YouTube Analytics API returned. Kept apart from submission_metric_snapshots on purpose:
-- nothing that verifies a post or moves money reads this table.
CREATE TABLE "youtube_analytics_reports" (
    "id" TEXT NOT NULL,
    "socialAccountId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL DEFAULT '',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "metrics" TEXT[],
    "totals" JSONB,
    "daily" JSONB NOT NULL,
    "fetchedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "youtube_analytics_reports_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "youtube_analytics_reports_socialAccountId_videoId_key" ON "youtube_analytics_reports"("socialAccountId", "videoId");
CREATE INDEX "youtube_analytics_reports_fetchedAt_idx" ON "youtube_analytics_reports"("fetchedAt");
ALTER TABLE "youtube_analytics_reports" ADD CONSTRAINT "youtube_analytics_reports_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "social_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "analytics_sync_jobs" (
    "id" TEXT NOT NULL,
    "socialAccountId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ(6),
    "finishedAt" TIMESTAMPTZ(6),
    "result" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_sync_jobs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "analytics_sync_jobs_status_runAfter_idx" ON "analytics_sync_jobs"("status", "runAfter");
CREATE INDEX "analytics_sync_jobs_socialAccountId_createdAt_idx" ON "analytics_sync_jobs"("socialAccountId", "createdAt");
ALTER TABLE "analytics_sync_jobs" ADD CONSTRAINT "analytics_sync_jobs_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "social_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Two requests at once cannot queue the same channel twice.
CREATE UNIQUE INDEX "analytics_sync_jobs_one_open_per_account" ON "analytics_sync_jobs"("socialAccountId") WHERE "status" IN ('QUEUED', 'RUNNING');
