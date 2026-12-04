/**
 * Fictional engagement readings for demo posts, derived from each post's demo view readings.
 *
 * Deterministic from the submission id, so a fresh seed and the additive backfill produce
 * the same numbers. It deliberately leaves gaps the real product has to handle:
 *   about 1 post in 7 has no engagement readings at all,
 *   about 1 in 5 has no share counts (some platforms do not expose them),
 *   saves are never recorded.
 */
export type DemoMetric = "likes" | "comments" | "shares";

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}
const unit = (text: string) => hash(text) / 4294967296;

export function demoEngagement(submissionId: string, views: number): Partial<Record<DemoMetric, number>> | null {
  if (unit(`${submissionId}:has`) < 0.14) return null;
  const likeRate = 0.02 + unit(`${submissionId}:likes`) * 0.07;
  const commentRate = 0.001 + unit(`${submissionId}:comments`) * 0.005;
  const shareRate = 0.002 + unit(`${submissionId}:shares`) * 0.01;
  const result: Partial<Record<DemoMetric, number>> = { likes: Math.round(views * likeRate), comments: Math.round(views * commentRate) };
  if (unit(`${submissionId}:has-shares`) >= 0.2) result.shares = Math.round(views * shareRate);
  return result;
}

export interface DemoSnapshotRow {
  id: string;
  submissionId: string;
  metricName: string;
  metricValue: bigint;
  metricDefinitionVersion: string;
  observedAt: Date;
  providerSource: string;
  retrievalStatus: string;
  verificationSource: "MANUAL";
  rawEvidenceRef: string;
}

/** Engagement rows that sit beside one demo views reading (same moment, same evidence reference). */
export function demoEngagementRows(view: { id: string; submissionId: string; metricValue: bigint; observedAt: Date; rawEvidenceRef: string | null }): DemoSnapshotRow[] {
  const values = demoEngagement(view.submissionId, Number(view.metricValue));
  if (!values) return [];
  return (Object.entries(values) as Array<[DemoMetric, number]>).map(([metricName, value]) => ({
    id: `${view.id}_${metricName.slice(0, 2)}`,
    submissionId: view.submissionId,
    metricName,
    metricValue: BigInt(value),
    metricDefinitionVersion: `${metricName}-v1`,
    observedAt: view.observedAt,
    providerSource: "manual",
    retrievalStatus: "OK",
    verificationSource: "MANUAL" as const,
    rawEvidenceRef: view.rawEvidenceRef ?? `demo://evidence/${view.submissionId}`,
  }));
}
