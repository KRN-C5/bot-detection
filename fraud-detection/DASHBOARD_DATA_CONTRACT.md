# Fixture dashboard data contract

The existing administrator case endpoint adds an advisory object projected from the latest assessment and its referenced observation. It contains evidence IDs, reasons, policy version, relevant reviewer outcome and quality limitations. An administrator-only creator summary aggregates only the current tenant's synthetic claims for the requested creator. The campaigner endpoint GET /api/advisories/{submission} returns only submission_id and advisory_status after the authenticated campaigner and private tenant/subject/submission/campaign grant are verified against the stored claim.

Existing case detail retains observations, assessments, decisions and audit history. No UI redesign, additional audience metric, forecast, score or unsupported demographic field is introduced. Future overview, chart, queue and creator investigation layouts must use role-scoped supported fields. The local grant file is a synthetic authorization boundary requiring replacement with approved production identity and membership.

## Phase 5D preparation

The administrator overview can use tenant-authorized counts from stored assessments, a trend from timestamped compatible snapshots, status counts, a review queue and a selected creator preview. Only submitted cases or retained fixture receipts can be represented. Creator details may expose Overview, Analysis and History views backed by current authorized claims, evidence, assessments, corrections, decisions and audit entries. Missing measurements must remain visibly unavailable. The existing fixture API does not yet provide every aggregate endpoint needed for these visualizations; they remain Phase 5D implementation work.

Campaigners receive the authorized submission ID and advisory status only. No numerical bot probability, fabricated quality score or unsupported audience demographic is available.

## Phase 5D fixture implementation

The authenticated /api/cases response includes a case-projected advisory and the most recent observation's synthetic snapshots. Overview cards count all stored cases in the tenant, open cases, Review required cases and Insufficient data cases. Advisory-specific denominators exclude cases whose advisory cannot be computed. All counts cover all stored time. The selected trend depicts one case, not an aggregate across creators. Claim comparison requires matching content, metric, definition and period, and excludes stale, conflicting, delayed or incomplete provider measurements. Missing values display unavailable and break chart lines.
