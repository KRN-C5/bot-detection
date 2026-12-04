# Synthetic integration API v1

integration/openapi.json describes the three endpoints. Run integration/shadow.py. With ZESK_SHADOW_ENABLED unset or zero, integration routes return 404 DISABLED. On loopback only, the public fixture bearer synthetic-fixture-worker selects the synthetic tenant. Dashboard mock roles cannot ingest. Browser Origin headers are rejected for ingestion. The existing dashboard endpoints and mock reviewer roles are described in dashboard/README.md.

POST /integration/v1/events accepts application/json up to 2048 bytes. The server allowlists complete fixture envelopes. The first event mirrors the archive outbox topic and payload. Correction uses a fixture-only topic. Request example:

```json
{"id":"synthetic_event_a","topic":"submission.verification_required","payload":{"submissionId":"synthetic_clip_a","platform":"YOUTUBE"}}
```

Successful response:

```json
{"eventId":"synthetic_event_a","caseId":"synthetic_case_synthetic_clip_a","outcome":"multiple_distinct_findings_requiring_investigation","synthetic":true}
```

Missing evidence returns an insufficient_evidence outcome and null caseId. Replaying an identical event returns the original receipt even after a newer revision exists. Reusing an ID with changed fields or sending a correction before its original returns 409 CONFLICT. Unknown envelopes or invalid content return 400 INVALID_REQUEST. Invalid worker credentials return 403 FORBIDDEN. Storage or component outage returns 503 UNAVAILABLE. Errors have a single error string. Replaying a blocked correction requires explicit delivery after the original.

GET /integration/v1/health checks enabled process availability. GET /integration/v1/ready opens the store, checks the base schema and prepares/checks the receipt table. Both require the worker token and return {"ok":true} on success. Only the local dashboard mock assigned reviewer can enter review outcomes after transition to under_review. Correlated findings and human decisions remain advisory.
