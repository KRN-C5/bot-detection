# Phase 3C synthetic investigations

SQLite is suitable for a local single-host prototype, uses Python's standard library and supports transactions and foreign keys. PostgreSQL offers a better fit for a future shared service with managed roles, concurrent workers, backups and existing CLIPX operational knowledge. No migration or production database is modified by this prototype.

From fraud-detection/ run:

```sh
ml-research/.venv/bin/python -m unittest discover -s phase3c -p 'test_*.py' -v
ml-research/.venv/bin/python phase3c/calibration.py
ml-research/.venv/bin/python phase3c/measure.py
```

The scripts use only the standard library. Tests and measure.py use temporary SQLite files. fixtures.json is synthetic; calibration_results.json and measurement.json are reproducible outputs whose timings vary. CONTRACT.md explains callable semantics. Never use real creator data.
