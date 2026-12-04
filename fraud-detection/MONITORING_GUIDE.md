# Monitoring

The existing fixture health and ready routes check process and SQLite access when shadow mode is enabled. Existing service responses sanitize errors. Structured authentication and processing logs, latency metrics, failure counts, audit access logging and alerting remain unimplemented. Staging must instrument these before use beyond synthetic demonstrations. No latency or production availability measurements were performed.

## Phase 5A.4

Local tenant administrators can view measured process counters in System health. Structured JSON request logs contain server timestamp, status, duration, category and request ID using a fixed field allowlist; headers, request bodies, paths and bearer credentials are omitted. Logs go to stdout and need external retention controls. `/live` returns process liveness and `/ready` performs a read-only database schema query. They do not validate production provider access or production configuration. See OPERATIONAL_METRICS_REGISTRY.md for metrics that remain unavailable. Failed requests that occur before identity verification cannot be assigned to a tenant.

Phase 5A.4 finalization displays measured assessment, deferred, duplicate, provider-availability and processing-duration counters in System health. The reported processing duration includes reconciliation and persistence. Detailed counters remain administrator-only and tenant scoped. See OPERATIONAL_METRICS_REGISTRY.md for unmeasured categories and external dependencies.

## 2 December 2026 — final security closure

All configured tenants now contribute to readiness. The 98 regression tests and three focused tests passed. Local container scanning awaits scanner installation and public database approval. Synthetic Phase 5B requires explicit approval. Real sandbox and production remain NO-GO. See [final closure status](FINAL_CLOSURE_STATUS.md).
