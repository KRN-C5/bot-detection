# Architecture

## Running foundation

An untrusted local caller sends an aggregate claim to src/api.mjs. The HTTP layer bounds the body and parses JSON. The service layer in src/observation.mjs checks the contract. The data boundary in src/data.mjs projects a receipt from the identifier alone. No repository connection exists. The health route reports process liveness only. Node's standard library matches the inspected backend runtime and keeps the prototype dependency-free.

## Proposed flow after approval

1. An authenticated CLIPX backend adapter sends authorized campaign-scoped snapshots to intake. Derive tenant, source identity, receipt time and verification evidence on the server. Keep a submitted claim alongside any independent verification.
2. A dedicated PostgreSQL repository atomically enforces uniqueness on source identity and idempotency key. Replay the original receipt for an identical normalized payload. Reject conflicting reuse. Preserve snapshot provenance and correction history.
3. Feature extraction compares compatible snapshots over explicit windows. Versioned deterministic rules emit evidence references. An optional inference interface accepts a versioned feature vector and returns model version, target and output. Missing prerequisites yield an unavailable result.
4. A versioned decision policy combines available signals into an advisory review priority. Store assessments and append-only reviewer outcomes separately. A permission-checked backend supplies scoped cases to a future React admin view. CLIPX keeps sole authority over settlement.
5. Offline experiments use separate source manifests, labels and splits. Promote a model only after evaluation against its intended target. Monitor rejected inputs, duplicates, missing coverage and review outcomes without logging raw payloads.

## Trust and open decisions

The local validator assumes no identity and has no network client, financial adapter or database handle. IDs establish no ownership. Before shared deployment, approve service authentication, tenant mapping, evidence retention, reviewer permissions and ownership of the existing FraudCase mapping. Sparse snapshots, resets in reported totals and selection bias can distort risk rankings.
