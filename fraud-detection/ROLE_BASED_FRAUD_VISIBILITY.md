# Role-based fraud visibility

Backend authorization and separate response contracts must enforce visibility. Campaigners receive only the approved advisory labels and no confidential evidence, thresholds, internal calculations or investigation controls. Authorized administrators receive supported investigation and audit details according to their permissions; standalone operators receive only their assigned security, retention, research and monitoring capabilities. Frontend hiding alone is insufficient. All outcomes remain advisory, with no automatic payout action. Implement and independently verify these contracts in a future approved phase.

## Fixture-only campaigner route

GET /api/advisories/{submission} requires a secure-local campaigner identity and a private server-owned ZESK_FIXTURE_GRANTS file mapping tenant, authenticated subject, submission and campaign. The stored claim must match both granted identifiers. Responses contain only submission_id and advisory_status. Administrators can read detailed case projections and creator summaries. The mapping is a local synthetic trust boundary, pending real identity and campaign-membership integration.

## Phase 5D dashboard

The overview and case detail consume authenticated case APIs. The separate campaigner endpoint continues to return only an authorized submission identifier and advisory status. Reviewer and administrator operations remain enforced by the existing server permissions.
