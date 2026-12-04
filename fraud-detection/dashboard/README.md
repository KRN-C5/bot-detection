# Synthetic investigation dashboard

From the fraud-detection directory, start the local dashboard:

```sh
python3 dashboard/app.py
```

Open http://127.0.0.1:4400/ . Python 3.9 or newer is sufficient; no installation is needed for the dashboard. Set DASHBOARD_PORT to choose another loopback port. The first startup creates dashboard/data/synthetic.sqlite and seeds five synthetic cases. Data and reviewer actions persist across restarts. The data directory is ignored by Git. The demo intentionally does not offer a reset action.

The role selector switches between mock reviewer, mock admin and a second synthetic tenant. An assigned reviewer can change valid case states, record outcomes and feedback, and generate a predefined synthetic provider correction. The admin can assign the provided reviewer. An invalid transition or unassigned reviewer produces an error. A correction invokes the existing Phase 3B synthetic orchestrator on server-owned fixture data, then writes a new observation and assessment through Phase 3C Store. The endpoint accepts only a case ID, never a caller-supplied assessment or measurement.

Tests from the repository root:

```sh
python3 -m unittest discover -s fraud-detection/dashboard -p 'test_*.py' -v
node --test fraud-detection/test/api.test.mjs fraud-detection/phase2a/reconciliation.test.mjs
```

HTTP tests need loopback permission. Tests use temporary databases. See ARCHITECTURE.md and PHASE_4A_COMPLETION_REPORT.md for limitations and verification.
