# Isolated integration test plan

Use a new explicitly provisioned local staging stack in separate containers and dedicated synthetic PostgreSQL databases/volumes, bound to loopback. Confirm names, port ownership, connection identities and environment guards before startup. Never point at unknown existing services or production endpoints. Inject fixture-only provider adapters with network denied and test-only service identities. Seed synthetic tenants, campaigns, creators, submissions and grants through controlled setup.

Test submission and draft flows, one delivery per event, exact retry, conflicting IDs, stale/out-of-order corrections, access revocation, cross-tenant/campaign denial, admin investigator scope, reviewer attribution, missing/partial evidence and downstream outage. Verify the service cannot invoke financial endpoints or write main ledger tables. Capture pre/post synthetic wallet and payout state and verify ordinary workflows remain available when the fraud service is disabled or down. Exercise independent retries, dead letters, readiness degradation, rollback and restore on disposable data.

Run on SQLite and tenant-bound PostgreSQL service backends where supported. Capture explicit pass/fail/skip, logs without secrets, replay hashes and audit evidence. This plan does not create staging or connect providers in Phase 6A.
