# Environment configuration

| Setting | Current effect |
|---|---|
| ZESK_MODE | Required. synthetic-development uses public demo identities; secure-local requires a private credential file. |
| ZESK_CREDENTIAL_FILE | Private secure-local synthetic credential digest file. |
| DASHBOARD_PORT, ZESK_BIND_ADDRESS | Validated port and bind address. Default loopback; container profile listens inside its network. |
| ZESK_SHADOW_ENABLED | Enables only fixed synthetic event routes when 1. |
| ZESK_RATE_PER_WINDOW, ZESK_RATE_BURST, ZESK_RATE_WINDOW_SECONDS, ZESK_RATE_MAX_KEYS, ZESK_RATE_SERVICE_MULTIPLIER | Positive integer process-local limits. |
| Request limits | Existing code bounds body sizes and selected input fields. They are not environment-configurable. |
| Monitoring | Local counters and stdout structured logs. External collection is not configured. |
| Retention | No automatic deletion or default retention period. Dry-run days are passed explicitly to the CLI. |
| Backup | SQLite backup utility requires explicit input and new output paths. No automatic retention. |
| PostgreSQL | Compose override accepts ZESK_POSTGRES_PASSWORD_FILE. The application has no PostgreSQL connection setting or production service identity configuration. |

staging/.env.example documents local parameters and placeholders only. Keep all credentials outside source and backups. Startup rejects missing mode and missing secure-local credential configuration. A full deployment configuration validator remains unfinished.

Phase 5A.5 finalization adds `ZESK_DB_BACKEND`, which defaults to sqlite. Any other value fails startup explicitly because the experimental PostgreSQL methods do not implement the full application contract. `ZESK_HOST_PORT` sets the loopback host port of the staging dashboard Compose service. `ZESK_TEST_PG=1` and ZESK_PG_PASSWORD_FILE are used only by the isolated live test, fixed to loopback port 5433. No PostgreSQL application connection setting is active.

## PostgreSQL integration update

`ZESK_DB_BACKEND=postgres` now selects PostgreSQL rather than refusing startup. Required runtime settings are `ZESK_PG_USER` and a private `ZESK_PG_PASSWORD_FILE`; the database name must match `zesk_synthetic` or `zesk_synthetic_<alphanumeric>`. Addresses are restricted to 127.0.0.1:5433 or the isolated Compose `database:5432`. `ZESK_PG_DATABASE` selects the synthetic database. The adapter rejects superuser, role-creation, database-creation, RLS-bypass and schema-owner runtime identities. Missing dependencies, credentials, schema or database stop startup. `ZESK_PUBLIC_ORIGIN` may specify a validated HTTP 127.0.0.1 origin for a mapped local host port. In secure-local replay, `ZESK_SERVICE_TOKEN_FILE` points to a private file containing the synthetic service token. The application never falls back to SQLite when PostgreSQL is selected.
