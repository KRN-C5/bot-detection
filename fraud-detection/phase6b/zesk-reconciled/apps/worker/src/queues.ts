/**
 * Queue registry.
 *
 * The production topology is BullMQ on Redis (see docs/ARCHITECTURE.md). The
 * pilot runs the same job handlers from the transactional outbox so the
 * financial path never depends on Redis availability. Every handler is
 * idempotent and safe to replay.
 */
export const QUEUE_NAMES = [
  "outbox.dispatch",
  "submission.verification",
  "submission.metric-sync",
  "submission.review-reminder",
  "campaign.settlement",
  "payout.round-release",
  "payout.transfer",
  "payout.reconciliation",
  "withdrawal.review",
  "withdrawal.payout",
  "wallet.hold-release",
  "fraud.scan",
  "fraud.case-escalation",
  "notification.email",
  "notification.in-app",
  "analytics.rollup",
  "search.index",
  "media.scan",
  "webhook.razorpay",
  "webhook.route",
  "webhook.razorpayx",
  "maintenance.cleanup",
  "maintenance.reconcile-ledger",
] as const;

export type QueueName = (typeof QUEUE_NAMES)[number];

export const OUTBOX_TOPIC_QUEUE: Record<string, QueueName> = {
  "submission.verification_required": "submission.verification",
  "submission.metric_sync": "submission.metric-sync",
  "campaign.ended": "campaign.settlement",
  "payout.round.release": "payout.round-release",
  "notification.send": "notification.in-app",
  "webhook.received": "webhook.razorpay",
};
