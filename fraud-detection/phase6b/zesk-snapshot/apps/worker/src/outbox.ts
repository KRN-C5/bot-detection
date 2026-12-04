import type { Prisma } from "@clipx/database";
import { prisma } from "@clipx/database";
import { newId } from "@clipx/utilities";
import { HANDLERS, type JobRecord } from "./handlers.js";

interface RawJob {
  id: string;
  topic: string;
  payload: Prisma.JsonValue;
  attempts: number;
}

export interface DispatchResult {
  claimed: number;
  processed: number;
  failed: number;
}

export async function dispatchOutbox(batchSize = 10): Promise<DispatchResult> {
  const jobs = await prisma.$queryRaw<RawJob[]>`
    WITH candidate AS (
      SELECT o.id FROM outbox_events o
      WHERE o."dispatchedAt" IS NULL AND o.attempts < 6
        AND (o.topic <> 'fraud.submission_requested' OR
          ((o."nextAttemptAt" IS NULL OR o."nextAttemptAt" <= NOW())
           AND NOT EXISTS (
             SELECT 1 FROM outbox_events prior
             WHERE prior.topic = o.topic AND prior."dispatchedAt" IS NULL
               AND prior.payload->>'submissionId' = o.payload->>'submissionId'
               AND (prior."createdAt", prior.id) < (o."createdAt", o.id)
           )))
      ORDER BY o."createdAt" ASC, o.id ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    ), claimed AS (
      UPDATE outbox_events o SET attempts = o.attempts + 1
      FROM candidate c WHERE o.id = c.id
      RETURNING o.id, o.topic, o.payload, o.attempts, o."createdAt"
    )
    SELECT id, topic, payload, attempts FROM claimed ORDER BY "createdAt" ASC, id ASC
  `;

  let processed = 0;
  let failed = 0;

  for (const job of jobs) {
    const handler = HANDLERS[job.topic];
    if (!handler) {
      await prisma.outboxEvent.update({
        where: { id: job.id },
        data: { dispatchedAt: new Date(), nextAttemptAt: null },
      });
      continue;
    }

    const record: JobRecord = {
      id: job.id,
      topic: job.topic,
      payload:
        job.payload && typeof job.payload === "object" && !Array.isArray(job.payload)
          ? (job.payload as Record<string, unknown>)
          : {},
      attempts: job.attempts,
    };

    try {
      await handler(record);
      await prisma.outboxEvent.update({
        where: { id: job.id },
        data: { dispatchedAt: new Date(), nextAttemptAt: null },
      });
      processed += 1;
    } catch (error) {
      failed += 1;
      console.error(`[worker] job ${job.id} (${job.topic}) attempt ${job.attempts} failed`, error);
      if (job.attempts >= 6) {
        await prisma.outboxEvent.update({
          where: { id: job.id },
          data: { dispatchedAt: new Date(), nextAttemptAt: null },
        });
        await prisma.auditLog.create({
          data: {
            id: newId("auditLog"),
            actorType: "SYSTEM",
            actorId: "worker",
            action: "OUTBOX_JOB_DEAD_LETTERED",
            targetType: "OUTBOX_EVENT",
            targetId: job.id,
            after: { topic: job.topic, attempts: job.attempts },
          },
        });
      }
      else if (job.topic === "fraud.submission_requested") {
        const delayMs = Math.min(32_000, 1_000 * 2 ** (job.attempts - 1));
        await prisma.outboxEvent.update({
          where: { id: job.id },
          data: { nextAttemptAt: new Date(Date.now() + delayMs) },
        });
      }
    }
  }

  return { claimed: jobs.length, processed, failed };
}

/**
 * Enqueues settlement for campaigns whose end date has passed. Runs at most
 * once per campaign because the outbox row is checked first.
 */
export async function scheduleEndedCampaigns(): Promise<number> {
  const ended = await prisma.campaign.findMany({
    where: { status: "ACTIVE", endsAt: { lte: new Date() } },
    select: { id: true },
    take: 25,
  });

  let created = 0;
  for (const campaign of ended) {
    const pending = await prisma.outboxEvent.findFirst({
      where: {
        topic: "campaign.ended",
        dispatchedAt: null,
        payload: { path: ["campaignId"], equals: campaign.id },
      },
    });
    const round = await prisma.payoutRound.findFirst({ where: { campaignId: campaign.id } });
    if (pending || round) continue;

    await prisma.outboxEvent.create({
      data: {
        id: newId("outboxEvent"),
        topic: "campaign.ended",
        payload: { campaignId: campaign.id },
      },
    });
    created += 1;
  }
  return created;
}
