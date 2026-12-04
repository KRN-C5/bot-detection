ALTER TABLE "outbox_events" ADD COLUMN "nextAttemptAt" TIMESTAMPTZ(6);

CREATE TABLE "fraud_advisory_projections" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "correlationId" TEXT NOT NULL,
  "receiptId" TEXT NOT NULL,
  "advisoryStatus" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fraud_advisory_projections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fraud_advisory_projections_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "fraud_advisory_projections_eventId_key" ON "fraud_advisory_projections"("eventId");
CREATE INDEX "fraud_advisory_projections_submissionId_createdAt_idx" ON "fraud_advisory_projections"("submissionId", "createdAt");
