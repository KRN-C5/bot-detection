# Isolated web-session research

This experiment predicts the original ROBOT session label in the Zenodo dataset cited in DATASET_REGISTRY.md. It does not assess fake video views or provide a production model. The Node service does not import this directory.

Use Python 3.9 and from this directory run:

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python acquire.py
.venv/bin/python -m unittest discover -p 'test_*.py' -v
.venv/bin/python experiment.py
```

The acquisition script will refuse to overwrite an existing file and checks its SHA-256. Original file is data/raw/semantic_features.csv. Reports are written to reports/results.json. data and .venv are ignored by this directory's Git rules. No model artifact is saved; train again for research. Never load untrusted serialized models.

The fixed configuration uses scikit-learn and NumPy, avoiding additional data libraries for this small CSV. Schema, label, checksum, duplicate IDs, missing values and repeated feature vectors are inspected. Identical feature vectors stay in one split. Median imputation and scaling fit training data only. The split is grouped by feature vector, not by actual user, IP, session actor or time. Those fields are absent. Class prevalence can differ considerably across splits. Results are exploratory and subject to actor overlap, labeling heuristics, temporal and site bias. A session's aggregate content features are only available after the session ends. No online decision claim is supported.

The script saves validation and held-out test metrics for dummy, logistic regression and random forest. No tuning or selection based on test was performed. Inference time includes predict and predict_proba together, warm process, one thread. Peak RSS is process-wide macOS peak, not per model. Runtime and memory vary. LightGBM and XGBoost were not warranted for this small first experiment.
