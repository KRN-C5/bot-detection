# Synthetic deployment

From fraud-detection run `ZESK_MODE=synthetic-development python3 dashboard/app.py`. For fixture integration run `ZESK_MODE=synthetic-development ZESK_SHADOW_ENABLED=1 DASHBOARD_PORT=4415 python3 integration/shadow.py`, then `ZESK_SHADOW_ENABLED=1 DASHBOARD_PORT=4415 python3 integration/replay.py` in another terminal. Stop with Ctrl-C.

staging/compose.yaml provides an isolated synthetic container, local-only host port, persistent volume and process/memory/CPU limits. Use `docker compose -f staging/compose.yaml up --build` and `docker compose -f staging/compose.yaml down`. Docker was unavailable on the development host, so image construction and volume permissions were not verified. The container listens on all container interfaces and must not be attached to untrusted networks. Do not use real data. Health checks cover static HTTP availability only. Shutdown and restart behavior in Docker remain unverified.

## Phase 5A.5 preparation

staging/Dockerfile uses a fixed Python image tag and a non-root user. Compose binds the synthetic application port to loopback. Optional staging/compose.postgres.yaml defines an isolated, unpublished PostgreSQL container with a file-based synthetic password, and staging/compose.secure-local.yaml supplies a synthetic credential file. Docker was not available, so these definitions and secret file ownership have not been executed or validated. The application still uses SQLite. See STAGING_SETUP_GUIDE.md.

## Verified synthetic container update

The SQLite image built and ran under Docker Desktop on host loopback port 4418. A separate secure-local container accepted a synthetic test credential and rejected an invalid one. PostgreSQL 16.9 ran separately on loopback port 5433. The PostgreSQL-backed application is still unimplemented. See STAGING_SETUP_GUIDE.md for exact build, startup, stop and test commands.
