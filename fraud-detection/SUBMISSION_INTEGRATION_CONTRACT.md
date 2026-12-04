# Submission integration contract — Phase 6C

**Scope:** isolated source snapshot at `phase6b/zesk-snapshot`, commit `bd4b2f71af85790f95a2f1dc226d70288392466a`; synthetic-only, default off.

## Event source and boundary

The direct-submission route and approved-draft route both call `writeSubmission()` in `apps/api/src/routes/submissions.ts`. Inside that caller's PostgreSQL transaction, `writeSubmission()` keeps its current `submission.verification_required` event and may add `fraud.submission_requested`. The latter is gated by `ZESK_MODE=synthetic-integration`, `ZESK_FRAUD_INTEGRATION_ENABLED=1`, and absence of `ZESK_FRAUD_EMERGENCY_DISABLED=1`. The helper reloads platform, campaign demo flag, and external content ID from the transaction; request bodies cannot select tenant or fixture.

Only demo YouTube content IDs `synthetic_shadow_a` and `synthetic_shadow_b` map to fixed fixture IDs. Real content, non-demo campaigns, and other platforms create no fraud event. A views update through the existing admin metrics route writes its snapshot, audit event, and correction outbox event in one transaction. Missing metrics are not converted to zero. Claims and creator, campaign, submission, and tenant IDs are never forwarded in the v2 envelope.

## Event envelope

```json
{
  "schema_version": 2,
  "event_id": "synthetic_<stable hash of outbox ID>",
  "event_type": "submission.verification_required",
  "fixture_id": "clip_a_review",
  "occurred_at": "<UTC timestamp saved in the outbox payload>",
  "correlation_id": "synthetic_<stable hash of submission ID>"
}
```

Evidence correction uses `provider.observation_corrected` and `clip_a_correction`. The timestamp is captured in the original transaction and reused on retries. Event IDs are stable for idempotent replay. The service identity's tenant is bound to its local credential; tenant identity is omitted from the request.

## Advisory projection and read authorization

An accepted service receipt is appended to `fraud_advisory_projections`, keyed uniquely by event ID. Corrections append a new projection; history is retained. The existing submission, verification, review, reward, and payout state is untouched.

`GET /submissions/:id/fraud-advisory` returns only `{ submissionId, advisoryStatus }` to authorized brand/campaign users and investigators. Creators and non-investigator admin roles receive the same not-found response used for inaccessible submissions. No case IDs, evidence, reviewer history, or bot-activity assertion are included.

## Required environment

- `ZESK_MODE=synthetic-integration`
- `ZESK_FRAUD_INTEGRATION_ENABLED=1`
- `ZESK_FRAUD_SERVICE_URL=http://fraud-service:4400/integration/v2`
- `ZESK_FRAUD_SERVICE_TOKEN_FILE` points to an owner-only integration credential.
- `ZESK_FRAUD_EMERGENCY_DISABLED=1` disables delivery immediately.

The client permits the exact `fraud-service:4400` internal alias or loopback for local unit tests. Compose publishes no service port and uses an internal Docker network.

## Limitations

The source schema has no creator-claimed view-period field. Phase 6C therefore maps allowlisted demo content to fixed synthetic claim/provider fixtures in the fraud service; it does not forward a Zesk metric snapshot as a claim or provider observation. Provider periods, definitions, provenance, revisions, and the `150 vs 100` correction are exercised by the service's existing provider adapter fixture. This is not an authorized provider integration and says nothing about real-view accuracy.
