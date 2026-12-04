# Mock reconciliation API

This development-only entry point uses fabricated YouTube-like aggregate fixtures. It does not call YouTube or authenticate a real CLIPX principal. Run from the service directory with a locally generated 32-character-or-longer synthetic secret in FRAUD_MOCK_TOKEN, then run `node phase2a/server.mjs`. It binds 127.0.0.1:4300 by default. FRAUD_PORT overrides the port. Never use actual creator data or production credentials.

POST /api/v1/mock/claims requires `Authorization: Bearer <FRAUD_MOCK_TOKEN>` and JSON. The configured credential maps to synthetic_tenant_a on the server. No tenant field is accepted from the client. Integrators must replace this development boundary with authenticated service identity, authorized tenant and resource ownership checks before any real data use. No default token is supplied.

Example synthetic request:

```json
{"claimId":"claim1","contentId":"synthetic_video","metric":"views","definition":"synthetic_views_v1","periodStart":"2026-01-01T00:00:00Z","periodEnd":"2026-01-02T00:00:00Z","views":100}
```

Example response:

```json
{"claimId":"claim1","provenance":"client_claim","provider":"synthetic_mock","persisted":false,"outcome":"match","evidence":{"source":"mock_youtube","contentId":"synthetic_video","metric":"views","definition":"synthetic_views_v1","periodStart":"2026-01-01T00:00:00Z","periodEnd":"2026-01-02T00:00:00Z","asOf":"2026-01-03T00:00:00Z","complete":true,"views":100,"revision":"rev1"}}
```

Claims require exactly the listed fields, safe nonnegative integer views, valid UTC whole-second timestamps and an increasing period. Responses are match, review, incomparable or unavailable. Exact counts match. A mismatch requires review, not a fraud finding. Different content, metric, definition or period is incomparable. Incomplete reporting, missing evidence, invalid evidence and provider failures are unavailable. No tolerance or delay window is inferred.

Within one process, tenant and claimId identify an immutable request. Identical concurrent or later retries replay its receipt. Changed content under the same key returns 409. Records disappear on restart and duplicate protection is not distributed or durable. To inspect a corrected mock provider revision, submit a new claimId. The prior receipt retains its original evidence. A future durable design must explicitly link correction histories and enforce atomic deduplication across instances. The mock fixture only recognizes synthetic_tenant_a and synthetic_video.

Other responses include 400 malformed JSON, 401 unauthorized, 413 oversized body, 415 unsupported media and 422 invalid claim. Responses are not payment decisions. Production integration requires approved provider access, tenant and content authorization, retention policy, durable transactional idempotency, operational limits and review ownership.
