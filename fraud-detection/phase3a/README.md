# Phase 3A research prototype

From fraud-detection/ run:

```sh
ml-research/.venv/bin/python phase3a/evaluate.py
ml-research/.venv/bin/python -m unittest discover -s phase3a -p 'test_*.py' -v
```

The module uses only Python's standard library and the unchanged Phase 2C feature implementation. It is not called by the Node API. config.json controls thresholds and versions. Evaluation rewrites evaluation_results.json and evaluation.log with single-run timings and randomly generated evidence IDs. Development and evaluation fixtures are separate named synthetic examples, not independent samples from a real population. Read RULES.md, EVIDENCE_SCHEMA.md, GRAPH_FEASIBILITY.md and EVALUATION.md before interpreting results.
