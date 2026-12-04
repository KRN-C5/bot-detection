# Normalized provider evidence v1

| Fields | Semantics |
|---|---|
| version, synthetic, tenant_id | Integer 1, boolean true, tenant from verified context and server-owned fixture grant. |
| provider, content_id, source | Catalog provider, synthetic resource identifier, fixture provenance reference. |
| metric, definition, period_kind | Metric requested, provider-specific definition and Pacific day, lifetime or snapshot scope. Unsupported definitions are null. |
| value, status | Nonnegative signed-64-bit integer or null. Zero is a successful measurement. Status is available, missing, unsupported, delayed, unauthorized, rate_limit, outage or invalid_response. |
| period_start, period_end | UTC half-open interval for a returned Analytics day. Lifetime and snapshot values have no precise reporting interval. Missing rows have null boundaries. |
| measured_at, retrieved_at | Synthetic effective time and retrieval attempt time. Daily values use their exclusive day end. Snapshot/lifetime fixtures use local sampling time. |
| authorization, freshness | Scope-checked simulated grant status. Freshness is fixture_current, provisional or unknown. |
| revision, limitations, retry_after_seconds | Fixture sequence r1/r2, aggregate-only/fixture-only limits and optional simulated delay. |

Claim comparison requires matching resource, metric, definition and both period boundaries plus an available measurement. The comparison is match, review, incomparable or the evidence status. Provisional evidence can retain a value but cannot produce a discrepancy. Out-of-order corrections are rejected pending the original. Duplicate receipts preserve the original result. Structured findings and any reviewer disposition remain distinct records.
