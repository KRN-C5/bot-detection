# Live Node integration verification — Phase 6C

**Date:** 2026-12-03. **Environment:** Node `22-bookworm-slim`, Linux ARM64 image digest `sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb`; Docker network `zesk-phase6b-private` (`internal: true`); service `fraud-service:4400`; no published ports.

The actual `fraud-service-client.mjs` was loaded by Node inside the private network and used owner-only synthetic service tokens mounted read-only. No proprietary source or credentials were uploaded. The expected receipt contained only event ID, correlation ID, synthetic receipt ID, advisory status, accepted/duplicate state, and `synthetic: true`.

| Scenario | Result |
|---|---|
| Authenticated initial `clip_a_review` | Accepted; advisory `Review required` |
| Replay same event ID and body | Duplicate receipt; `Review required` |
| Authenticated `clip_a_correction` | Accepted; advisory `Potential bot risk` |
| Persisted claim comparison | Initial `review`; corrected `match` |
| Wrong-tenant service identity | HTTP 403; adapter reports rejected |
| Expired credential | HTTP 403; adapter reports rejected |
| Fraud service stopped | 3 bounded attempts; sanitized `DELIVERY_UNAVAILABLE` |
| Service restarted | Health returned; tests and live requests succeeded |
| Wrong internal hostname | Rejected by URL allowlist |
| Disabled/emergency-off and timeout | Covered by Node unit tests; no delivery occurs when disabled |

The corrected advisory still reported potential behavioral risk while claim integrity changed to `match`. This is expected separation of evidence paths and is not a finding of fraud. No automatic action was taken.

**Boundary:** this proves direct Node-to-service HTTP. It does not prove a live Zesk API + worker + Prisma/PostgreSQL transaction round-trip. That workflow is covered by source-level transaction tests and a mocked worker test; a full Zesk database deployment and authenticated route run remains open.
