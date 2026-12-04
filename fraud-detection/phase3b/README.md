# Phase 3B synthetic investigations

From fraud-detection/ run:

```sh
ml-research/.venv/bin/python phase3b/evaluate.py
ml-research/.venv/bin/python -m unittest discover -s phase3b -p 'test_*.py' -v
```

The local Python callable reuses Phase 3A rules and Phase 2C reconciliation logic through those rules. It uses only the standard library. It has no HTTP endpoint and no Node process integration. CONTRACT.md describes trust boundaries, evidence IDs and failure behavior. Re-executing evaluate.py replaces evaluation_results.json, including timing.
