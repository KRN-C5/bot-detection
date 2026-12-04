# Integration failure and recovery — Phase 6C

- **Service down or timeout:** API submission and ordinary worker handling remain independent. Fraud outbox event retries at 1/2/4/8/16 seconds, at most six attempts. Last failure is dead-lettered with an audit record; do not mark the advisory as clear.
- **Invalid credential / wrong tenant:** service rejects with 403; event remains pending through bounded retries, then is visible as dead-lettered. Rotate the service credential; do not broaden tenant scopes.
- **Acknowledgment lost after service commit:** replay uses the same event ID and timestamp; service returns a duplicate receipt. Append-only projection uses a unique event ID.
- **Projection store failure after accepted receipt:** retry the same request; duplicate receipt is accepted and projection write is retried idempotently.
- **Correction ordering:** worker selects only the earliest undispatched event for a submission. A correction waits for its original event. If the original reaches dead letter, inspect audit and requeue through a reviewed operator action after correcting the cause; automatic requeue is not implemented.
- **Feature disabled:** no new event is created. A pending event fails visibly and follows bounded retries; emergency disable is `ZESK_FRAUD_EMERGENCY_DISABLED=1`.
- **Database migration rollback:** migration is additive (outbox timestamp plus projection table). Before any real deployment, use a verified database backup and tested restore. Do not delete projection history or downgrade the schema while the worker is running.

No automated reward, wallet, account, campaign, or payout action is coupled to an advisory.
