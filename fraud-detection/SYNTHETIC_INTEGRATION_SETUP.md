# Phase 6B synthetic integration setup

## Preconditions

Use the isolated `fraud-detection/phase6b/zesk-snapshot` and the existing locally built images `zesk5a5synthetic-synthetic:closure` and `zesk-synthetic-postgres:16-patched`. Do not use the original main Zesk checkout. No image pulls, dependencies, real provider credentials or real data are required.

Create owner-only (`0700` directory, `0600` files) synthetic password, tenant-map and credential files under a private temporary directory. Never put values in shell history, source control, reports or backups. The Compose file requires paths through `ZESK_6B_PG_OWNER_PASSWORD_FILE`, `ZESK_6B_TENANT_MAP_FILE`, `ZESK_6B_CREDENTIALS_FILE`, `ZESK_6B_RUNTIME_A_PASSWORD_FILE`, and `ZESK_6B_RUNTIME_B_PASSWORD_FILE`.

## Provision and run

Compose project `zesk-phase6b` creates only `zesk_synthetic_phase6b`, `zesk_synthetic_main_phase6b`, tenant-bound runtime roles and a restricted outbox role. Network `zesk-phase6b-private` is Docker-internal; PostgreSQL has no host port. The application source is mounted read-only, containers are non-root/read-only with resource caps, and no public port is published.

Run `python3 phase6b/setup_databases.py` inside the private network with `ZESK_6B_DATABASE_HOST=postgres`, `ZESK_6B_DATABASE_PORT=5432` and private password-file paths. This provisions schema v4, tenant bindings and an immutable synthetic outbox. It refuses any database address except the isolated alias or the specifically approved loopback staging port.

The main-side fixture harness supports only allowlisted synthetic event fixtures. It enqueues, delivers and records a minimal receipt. No real submission event producer is connected. The current stack was verified; it is stopped after the test run. `docker compose down` without `-v` stops/removes the containers and internal network while preserving the synthetic database volume.

## Verification commands

- `PYTHONPATH=security python3 -m unittest phase6b.test_identity_rotation`
- `python3 -m unittest phase6b.test_shadow_v2`
- `node --test phase6b/zesk-snapshot/apps/worker/src/fraud-service-client.test.mjs`
- In the internal Docker network, run `python3 -m unittest phase6b.test_postgres_e2e -v` with `ZESK_PHASE6B_E2E=1` and the required private token-file mounts.
- Use `phase6b/fixture_outbox.py enqueue|deliver` with a fresh `synthetic_*` event ID to verify durable dispatch; use `--simulate-ack-loss` to verify duplicate-safe retry.

All fixture and database names identify this as synthetic. The provider responses and fixture metrics are invented test data and do not represent measurements by a social platform.
