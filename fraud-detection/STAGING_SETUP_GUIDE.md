# Isolated staging setup

Host inspection found macOS Darwin 25.2.0 arm64, Python 3.9.6, Node 26.13.1, npm and pip3. Docker, Docker Compose, PostgreSQL client and server executables were not found in PATH. A PostgreSQL listener exists on local port 5432, but its ownership and contents are not established and it was not contacted. Ports may change after inspection.

Install Docker Desktop for Apple silicon from the official Docker website using its installer and complete the platform's first-run steps. Confirm `docker version` and `docker compose version`. Installation is a user-managed system change. From fraud-detection/ use `docker compose -f staging/compose.yaml up --build`. The host service port binds to loopback. The image and volume permissions have not been tested on this host. To test a separate disposable PostgreSQL container, create a private synthetic password file outside the repository, export ZESK_POSTGRES_PASSWORD_FILE to its path and add `-f staging/compose.postgres.yaml`. PostgreSQL has no published host port. Compose creates a private named volume. The dashboard still uses SQLite and cannot use this database. Do not mount a real database or enable live integrations. To test secure-local Compose mode, supply a private synthetic credential file via ZESK_CREDENTIAL_FILE_PATH and add `-f staging/compose.secure-local.yaml`. Docker secret ownership and non-root access need actual verification before this mode can be considered functional.

A full PostgreSQL-backed staging environment remains unfinished. Database initialization, application-to-database connection, migration execution, database credentials and driver installation have not been integrated or runtime tested. Do not deploy publicly.

## Verified local test update

Docker Desktop client 29.10.1, Compose 5.8.1 and engine were found under /Applications/Docker.app/Contents/Resources/bin. The separate `zesk5a5synthetic` database and `zesk5a5secure` dashboard projects were started with dedicated named volumes. The SQLite dashboard built, `/ready` returned 200 and secure-local API accepted a valid synthetic token and rejected an invalid one. The application did not use PostgreSQL. Database migration, three live database tests, database restart and synthetic backup/restore were executed. All three test containers were stopped after verification. Volumes were preserved.

For the dedicated synthetic PostgreSQL database, set ZESK_POSTGRES_PASSWORD_FILE to an existing private temporary password file and run:

```sh
export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
docker compose -p zesk5a5synthetic -f staging/compose.postgres.yaml -f staging/compose.postgres-loopback.yaml up -d database
```

For the separate SQLite dashboard, `ZESK_HOST_PORT=4418 docker compose -p zesk5a5synthetic -f staging/compose.yaml up -d --build synthetic`. Stop only these services with `docker stop zesk5a5synthetic-synthetic-1 zesk5a5synthetic-database-1`. The commands preserve volumes. Run the database tests only against the dedicated 5433 container with `ZESK_TEST_PG=1 ZESK_PG_PASSWORD_FILE=/private/path/to/password /path/to/venv/bin/python -m unittest discover -s postgres -p 'test_live.py' -v`. These commands do not create a PostgreSQL-backed application. A separate Compose project, container name or port requires corresponding test configuration changes.

## PostgreSQL-backed staging update

The following commands target the dedicated synthetic Compose project, never the unidentified 5432 listener. Use existing private owner, runtime and secure-local credential files, each 0600 and outside the repository. Docker Desktop must be running. Provision an isolated synthetic database before starting the app. Existing databases and volumes must be preserved.

```sh
export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"
export ZESK_POSTGRES_PASSWORD_FILE=/private/path/owner-password
export ZESK_PG_RUNTIME_PASSWORD_FILE=/private/path/runtime-password
export ZESK_CREDENTIAL_FILE_PATH=/private/path/credentials.json
export ZESK_PG_DATABASE=zesk_synthetic_newtest
export ZESK_HOST_PORT=4420

docker compose -p zesk5a5synthetic -f staging/compose.yaml -f staging/compose.postgres.yaml -f staging/compose.postgres-loopback.yaml -f staging/compose.postgres-app.yaml up -d database
docker exec zesk5a5synthetic-database-1 createdb -U zesk_test "$ZESK_PG_DATABASE"
/path/to/postgres-venv/bin/python postgres/manage.py --password-file "$ZESK_POSTGRES_PASSWORD_FILE" --database "$ZESK_PG_DATABASE" migrate
/path/to/postgres-venv/bin/python postgres/provision_runtime.py --owner-password-file "$ZESK_POSTGRES_PASSWORD_FILE" --runtime-password-file "$ZESK_PG_RUNTIME_PASSWORD_FILE" --database "$ZESK_PG_DATABASE"
docker compose -p zesk5a5synthetic -f staging/compose.yaml -f staging/compose.postgres.yaml -f staging/compose.postgres-loopback.yaml -f staging/compose.postgres-app.yaml up -d --build
```

The database name above is an example. Choose a fresh name matching `zesk_synthetic_<alphanumeric>`; createdb fails if it exists and does not overwrite it. Provisioning an existing runtime role validates the provided password without changing it. Create fresh random credentials by an approved secure local process; do not reuse public demo credentials. See AUTHENTICATED_BROWSER_VERIFICATION.md for the private secure-local identity file format. To replay the packaged fixtures against port 4420, put the synthetic service bearer in a separate 0600 file and run `ZESK_MODE=secure-local ZESK_SERVICE_TOKEN_FILE=/private/path/service-token ZESK_SHADOW_ENABLED=1 DASHBOARD_PORT=4420 python3 integration/replay.py`. To stop only these containers without deleting their volumes, run `docker stop zesk5a5synthetic-synthetic-1 zesk5a5synthetic-database-1`.

The PostgreSQL-backed container was built and run at 127.0.0.1:4420 with the restricted runtime role and secure-local identities. It had no SQLite volume or SQLite database file. The example commands assume an isolated venv installed with postgres/requirements.txt. Browser verification remains pending.


## 2026-12-01 Phase 5A.6 finalization update (supersedes earlier status)

The synthetic staging database was backed up, restored to a separate database, checked and upgraded from schema 2 to 4. The original staging database was then upgraded transactionally and the isolated application rebuilt; authenticated HTTP checks and synthetic replay passed after restart. No volume or unrelated database was touched. The owner-only tenant-to-login mapping and RLS now bind access to PostgreSQL session_user, not merely a caller-controlled setting. Restricted database logins for two tenants were directly tested, including SELECT/INSERT/UPDATE/DELETE, context changes, role escalation, and concurrent isolation.

The application currently runs with a single tenant-bound database identity. Other tenants fail closed: connection selection/provisioning for a multi-tenant process is not implemented. Database owner, superuser, compromised host, or an application holding multiple tenant credentials remain privileged; separate protection and production identity integration are required. The v3 legacy exception is restricted to the specifically named synthetic security-test database outside secure-local mode.

An operator-keyed HMAC checkpoint detects changes to a saved audit prefix; disposable restored SQLite copies were altered, deleted from, reordered and truncated and verification failed as expected. This does not prevent tampering or protect against a compromised operator key, checkpoint, or host; separately administered storage and keys remain required. The PostgreSQL staging dump was independently restored and compared.

Verification: 71 standalone tests passed (61 Python including the new audit tampering test, 10 Node); 13 legacy PostgreSQL contract tests, 3 v4 PostgreSQL live tests, 3 tenant identity tests, and 4 staging HTTP tests passed. These are distinct test invocations, with a shared contract test included in the 13. An initial invocation with the wrong Python environment and sandbox restrictions failed; reruns with the existing appropriate environments and loopback access passed. Authenticated desktop browser inspection showed the synthetic queue, case, evidence and reviewer controls; mobile and an actual review submission were not rechecked. No independent penetration test was performed.

Dependency audit of PostgreSQL and ML requirements found no known vulnerabilities. Docker Scout image CVE scan could not complete without Docker account sign-in; no OS/base-image scan result is claimed. Production identity-provider verification, provider authorization and consent, approved retention, independent security review, secure backup/key ownership, vulnerability scanning, monitoring and multi-tenant deployment design remain open.

Pre-change source backup: ../backups/fraud-detection-20261201-181035-5a6-finalization-before.zip (SHA-256 c8116415e288eabbc94a41843c366bceca6a115a0b18e8cbed954c8ecdd5b76e). Synthetic pre-promotion database dump: /private/tmp/zesk_5a6_pre_promotion.dump, mode 0600, SHA-256 67fefc5041ff7f57adba8165d60e98d4abb6eae3a6c21477d4afba7590bc316a; restore verified in zesk_synthetic_prepromote. Temporary files are not long-term protected backup storage.

## 2026-12-02 targeted closure update

Synthetic three-tenant routing and isolated staging are implemented and verified; see PHASE_5A_6_TARGETED_CLOSURE_REPORT.md and MULTI_TENANT_ROUTING.md for tests, backup, risk limits, scan blocker and readiness decisions. Original tenant history matched its restored pre-change backup. Synthetic provider development remains subject to explicit Phase 5B approval; real-provider sandbox and production are NO-GO. No production readiness or independent penetration test is claimed.

### Synthetic three-tenant staging

Use `staging/compose.postgres-tenants.yaml` after the existing base, PostgreSQL, loopback and PostgreSQL-app Compose files. Its five external file variables are `ZESK_CREDENTIAL_FILE_PATH`, `ZESK_PG_TENANT_MAP_FILE`, `ZESK_PG_RUNTIME_PASSWORD_FILE`, `ZESK_PG_B_PASSWORD_FILE`, and `ZESK_PG_C_PASSWORD_FILE`; also provide the existing owner password file and synthetic database name to the underlying Compose files. Map values must use the corresponding in-container secret paths documented in the overlay. Generate the files privately, do not commit them, and follow MULTI_TENANT_ROUTING.md for owner-only provisioning and rotation. This overlay is a fixed three-tenant test configuration and must not be treated as a production secret manager. The current `/ready` check verifies only one configured connection; explicitly check each tenant separately.
