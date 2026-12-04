-- AlterTable
ALTER TABLE "submissions" ADD COLUMN     "escalatedAt" TIMESTAMPTZ(6),
ADD COLUMN     "heldBy" TEXT,
ADD COLUMN     "holdAt" TIMESTAMPTZ(6),
ADD COLUMN     "holdReason" TEXT,
ADD COLUMN     "lastSyncedAt" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "external_videos" (
    "submissionId" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT,
    "authorName" TEXT,
    "authorUrl" TEXT,
    "thumbnailUrl" TEXT,
    "durationSeconds" INTEGER,
    "publishedAt" TIMESTAMPTZ(6),
    "availability" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "embeddable" BOOLEAN,
    "metadataSource" TEXT,
    "lastCheckedAt" TIMESTAMPTZ(6),
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "external_videos_pkey" PRIMARY KEY ("submissionId")
);

-- CreateTable
CREATE TABLE "risk_assessments" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "signals" JSONB NOT NULL DEFAULT '[]',
    "checks" JSONB NOT NULL DEFAULT '[]',
    "missing" JSONB NOT NULL DEFAULT '[]',
    "recommendation" TEXT NOT NULL,
    "passedCount" INTEGER NOT NULL DEFAULT 0,
    "attentionCount" INTEGER NOT NULL DEFAULT 0,
    "ruleVersion" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_notes" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metric_sync_jobs" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ(6),
    "finishedAt" TIMESTAMPTZ(6),
    "result" JSONB,
    "error" TEXT,
    "requestedBy" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metric_sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_health" (
    "key" TEXT NOT NULL,
    "lastSuccessAt" TIMESTAMPTZ(6),
    "lastFailureAt" TIMESTAMPTZ(6),
    "lastError" TEXT,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "integration_health_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "risk_assessments_submissionId_createdAt_idx" ON "risk_assessments"("submissionId", "createdAt");

-- CreateIndex
CREATE INDEX "submission_notes_submissionId_createdAt_idx" ON "submission_notes"("submissionId", "createdAt");

-- CreateIndex
CREATE INDEX "metric_sync_jobs_status_runAfter_idx" ON "metric_sync_jobs"("status", "runAfter");

-- CreateIndex
CREATE INDEX "metric_sync_jobs_submissionId_createdAt_idx" ON "metric_sync_jobs"("submissionId", "createdAt");

-- CreateIndex
CREATE INDEX "submissions_escalatedAt_idx" ON "submissions"("escalatedAt");

-- AddForeignKey
ALTER TABLE "external_videos" ADD CONSTRAINT "external_videos_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_notes" ADD CONSTRAINT "submission_notes_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_sync_jobs" ADD CONSTRAINT "metric_sync_jobs_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Invariants the application also enforces, held at the database level.
ALTER TABLE "external_videos" ADD CONSTRAINT "external_videos_availability_check" CHECK ("availability" IN ('AVAILABLE', 'UNAVAILABLE', 'UNKNOWN'));
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_classification_check" CHECK ("classification" IN ('LOW', 'MODERATE', 'HIGH', 'INSUFFICIENT_DATA', 'MANUAL_REVIEW'));
ALTER TABLE "submission_notes" ADD CONSTRAINT "submission_notes_audience_check" CHECK ("audience" IN ('BRAND', 'ADMIN', 'CREATOR'));
ALTER TABLE "submission_notes" ADD CONSTRAINT "submission_notes_kind_check" CHECK ("kind" IN ('NOTE', 'CLARIFICATION_REQUEST', 'CLARIFICATION_REPLY', 'ESCALATION', 'HOLD', 'RELEASE', 'OVERRIDE'));
ALTER TABLE "metric_sync_jobs" ADD CONSTRAINT "metric_sync_jobs_status_check" CHECK ("status" IN ('QUEUED', 'RUNNING', 'DONE', 'FAILED', 'SKIPPED'));
ALTER TABLE "metric_sync_jobs" ADD CONSTRAINT "metric_sync_jobs_trigger_check" CHECK ("trigger" IN ('SCHEDULED', 'MANUAL'));
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_hold_complete_check" CHECK (("holdAt" IS NULL) = ("heldBy" IS NULL));

-- Duplicate-job prevention: one open sync per submission, however many workers or clicks.
CREATE UNIQUE INDEX "metric_sync_jobs_one_open_per_submission" ON "metric_sync_jobs"("submissionId") WHERE "status" IN ('QUEUED', 'RUNNING');
