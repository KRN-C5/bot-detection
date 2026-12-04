/**
 * Adds fictional likes / comments / shares readings to demo posts that only have view
 * readings. Additive and idempotent: it touches demo campaigns only, inserts with
 * skipDuplicates, and never edits or deletes a row. Safe to run more than once.
 *
 *   npx tsx scripts/backfill-demo-engagement.ts
 */
import "dotenv/config";
import { prisma } from "@clipx/database";
import { demoEngagementRows } from "./demo-engagement";

async function main() {
  if (process.env.SEED_DEMO_DATA === "0") throw new Error("SEED_DEMO_DATA=0: demo data is disabled for this database.");
  let cursor: string | undefined;
  let inserted = 0;
  for (;;) {
    const views = await prisma.submissionMetricSnapshot.findMany({
      where: { metricName: "views", rawEvidenceRef: { startsWith: "demo://" }, submission: { campaign: { isDemo: true } } },
      orderBy: { id: "asc" },
      take: 2000,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, submissionId: true, metricValue: true, observedAt: true, rawEvidenceRef: true },
    });
    if (views.length === 0) break;
    cursor = views.at(-1)!.id;
    const rows = views.flatMap(demoEngagementRows);
    if (rows.length > 0) inserted += (await prisma.submissionMetricSnapshot.createMany({ data: rows, skipDuplicates: true })).count;
  }
  console.log(`Demo engagement readings added: ${inserted}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
