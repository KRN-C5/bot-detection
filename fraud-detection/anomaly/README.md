# Synthetic engagement research

From fraud-detection/ run:

```sh
ml-research/.venv/bin/python anomaly/evaluate.py
ml-research/.venv/bin/python anomaly/validation_review.py
ml-research/.venv/bin/python -m unittest discover -s anomaly -p 'test_*.py' -v
```

The first uses only synthetic fixtures and standard library; the second reuses Phase 2B dependencies and source data, retrains its fixed forest and evaluates six fixed thresholds on validation only. Outputs are synthetic_results.json and validation_thresholds.json. No test-set threshold selection or new held-out evaluation occurs. Re-execution replaces those generated results, including measured timings. See FEATURE_REGISTRY.md and INTEGRATION_CONTRACT.md.
