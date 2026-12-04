# Phase 6B service failure handling

| Condition | Observed behavior | Ordinary Zesk impact |
| --- | --- | --- |
| Integration disabled or emergency off | Node adapter refuses delivery; v2 endpoint returns 404 when disabled | None; no route is wired into normal submissions |
| Invalid, expired, revoked, or wrong-tenant identity | Generic 403 | No assessment or case write |
| Malformed schema / header mismatch | Generic 400 | No accepted event |
| Duplicate event | Original minimal receipt with `duplicate` | No repeated assessment write |
| Same ID, changed payload | Generic 409 | Existing receipt remains authoritative |
| Rate limit | 429; client retry is bounded | No synchronous workflow dependency |
| Database unavailable | Readiness and ingestion return 503 | No normal Zesk workflow dependency |
| Timeout or 5xx | Node client retries at most three times and returns sanitized failure | Outbox remains independent; no payout/reward effect |
| Process restart / lost acknowledgment | Durable outbox can resend; service returns duplicate receipt | Exactly-once transport is not claimed; processing is idempotent |

Verification: PostgreSQL was stopped and authenticated readiness returned 503; PostgreSQL restart restored readiness to 200. The service was restarted and the persisted synthetic event remained readable/idempotent. The Node mock suite exercised disabled, retryable failures, timeout exhaustion and authorization rejection. The fixture outbox test simulated acknowledgment loss, then stored the duplicate receipt on retry.

There is no automatic retry worker in the main Zesk application during Phase 6B. The fixture runner is a test harness. No fraud result can affect creator status, rewards, wallet, ledger or payout.
