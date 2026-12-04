export interface FraudReceipt {
  schema_version: 2;
  event_id: string;
  receipt_id: string;
  correlation_id: string;
  status: "accepted" | "duplicate";
  advisory_status: "Potential bot risk" | "No unusual activity detected" | "Insufficient data" | "Review required";
  synthetic: true;
}
export function deliverSyntheticEvent(event: {
  schema_version: 2;
  event_id: string;
  event_type: "submission.verification_required" | "provider.observation_corrected";
  fixture_id: "clip_a_review" | "clip_b_missing" | "clip_a_correction";
  occurred_at: string;
  correlation_id: string;
}): Promise<FraudReceipt>;
