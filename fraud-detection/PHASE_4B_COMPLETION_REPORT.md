# Phase 4B completion

Zesk Fraud Intelligence now uses the locked palette, original archived Zesk wordmark and licensed local Inter. The existing dashboard supports synthetic review at desktop and mobile sizes. The independent shadow adapter projects archive-shaped outbox and manual metric records into the existing detection and investigation system. It includes a versioned OpenAPI contract, loopback probes, atomic tenant-scoped receipts, replay client, correction history and synthetic reviewer workflow.

## Actual verification

45 distinct automated tests passed: dashboard 6, shadow integration 8, Phase 3C 5, Phase 3B 4, Phase 3A 5, anomaly 5, historical research 2 and Node 10. The eight integration tests cover fixture contract, malformed/unauthorized and cross-tenant requests, review visibility, replays and conflicts, rollback, missing evidence, corrections, simulated timeout and restart across Python processes. Financial isolation checks inspect the standalone schema and package boundary. The main application's payout system was never invoked. Loopback tests required sandbox permission. An intermittent reset reading a denial response led to an explicit JSON Content-Length; the final integration suite passed twice.

The live synthetic replay returned three HTTP 200 receipts. The first claim (150 vs 100) and unusual velocity generated a referral. The second clip lacked provider evidence and generated no case. The corrected provider measurement of 150 removed the discrepancy and left an inconclusive behavioral finding. Browser review recorded an inconclusive mock decision. History and evidence persisted in dashboard/data/shadow-v1.sqlite. An earlier verification replay also added the same synthetic demonstration case to dashboard/data/synthetic.sqlite before the final build adopted a dedicated database. Existing cases were retained.

Chromium loaded Inter and Zesk Archivo, exercised queue search and the case analytics, evidence, review and history tabs, and saved dashboard/screenshots/overview-desktop.png (1440×960), overview-mobile.png and case-mobile.png (390×844). Measured document width equaled 390 CSS pixels for both mobile views. Browser reported no page errors. Other browsers, production load, upstream checkout and live-provider behavior remain unverified.

## Launch

From fraud-detection/, run `ZESK_SHADOW_ENABLED=1 DASHBOARD_PORT=4415 python3 integration/shadow.py`. In another terminal run `ZESK_SHADOW_ENABLED=1 DASHBOARD_PORT=4415 python3 integration/replay.py`. Open http://127.0.0.1:4415/#queue. The standalone entry point remains `python3 dashboard/app.py`. Disable the shadow feature by omitting the flag or setting it to zero.

## Files and preservation

Implementation lives in integration/{shadow.py,replay.py,fixtures.json,openapi.json,test_shadow.py,requirements.txt,.env.example}, dashboard/app.py and dashboard/static/ with licensed fonts. Screenshots are in dashboard/screenshots/. The ten companion Phase 4B documents cover brand, main project architecture, integration points, field mapping, service architecture, API, admin workspace, installation and readiness. Updated the seven requested memory files and saved start, adapter and completion checkpoints.

Verified backup: ../backups/fraud-detection-20261201-160509-phase4b.zip, 120 files, SHA-256 9dc10d1e5ae7f87ef15947326b8e71762e56621100b0dd0b7d74ffd74f083233. ZIP CRC and pre-change byte comparison passed. Backup omits runtime databases, private data, datasets and dependencies. Previous phase reports and backed-up files outside the dashboard and requested memory edits verified against archive. Git remains on unborn main. Work saved locally.

## Approval gates

The inspected application is the supplied ZIP, including working-tree files beyond Git HEAD 6d6cd848c5f14fc7c3ee83d04f2828cbefe43c6f. Manual snapshots lack creator claim semantics and an authorized comparable provider reporting period. Mock identities, fixture-only input, single-thread HTTP and local SQLite limit this build to isolated demonstrations. Review the target deployment revision, scoped service identity, provider rights, retention, reviewer ownership, monitoring, evaluation and rollback before considering a staging integration. See PRODUCTION_READINESS_CHECKLIST.md. Phase 5 awaits approval.
