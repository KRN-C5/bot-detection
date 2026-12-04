# Phase 2B completion report

Completed an isolated Python experiment using Lagopoulos and Tsoumakas' CC BY 4.0 university-library web-session dataset. The target is the dataset's heuristic ROBOT label. This experiment does not establish fake-video-view detection performance and has no production integration. Dataset sources, license terms, access, privacy, known limits and candidate datasets are in ml-research/DATASET_REGISTRY.md.

The 4.3 MB semantic CSV was acquired from Zenodo and its publisher MD5 and local SHA-256 verified. The repository page reports 3.2 GB for raw JSON, which was not downloaded. Host resources observed were 8 GB RAM, 8 logical CPUs and 54 GiB available disk. A local Python 3.9 virtual environment uses pinned NumPy 1.26.4, SciPy 1.13.1, scikit-learn 1.5.2, joblib 1.4.2 and threadpoolctl 3.5.0. No additional model packages were justified.

The CSV contains 67,352 sessions, 13,494 robot labels, 53,858 non-robot labels, zero duplicate IDs and 33,429 repeated feature rows beyond the first occurrence. Three of five feature columns have 8,776 non-finite values each. The initial experiment and one initial unit test failed because the loader rejected these values. The loader was corrected to count missing values and impute from training data only. The final run succeeded.

Train, validation and test contain 34,453, 8,599 and 24,300 rows. Identical feature vectors were kept together, so row proportions and class rates are uneven. Actor and time are unavailable, so actor overlap and temporal leakage remain possible. Five features summarize a completed session. The label creation used user-agent and other heuristics. The results measure agreement with that dataset's labels and are exploratory.

| Model | Test precision | Recall | F1 | PR-AUC | ROC-AUC | FPR | Confusion matrix TN, FP / FN, TP | Training seconds |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| Dummy | 0 | 0 | 0 | 0.302 | 0.500 | 0 | 16972, 0 / 7328, 0 | 0.001 |
| Logistic regression | 1.000 | 0.00014 | 0.00027 | 0.396 | 0.679 | 0 | 16972, 0 / 7327, 1 | 0.028 |
| Random forest | 0.626 | 0.130 | 0.216 | 0.496 | 0.760 | 0.0336 | 16401, 571 / 6373, 955 | 1.992 |

The high logistic precision comes from one positive test prediction. Test inference for predict and predict_proba together took 0.00021, 0.00316 and 0.16325 seconds respectively for 24,300 rows on a warm single-thread process. Overall peak process RSS was 139,952,128 bytes. Timings are a single run, not a benchmark. Full validation and test metrics and configuration are in ml-research/reports/results.json. No model artifact is saved.

Verification: Python unittest ran 2 tests, both passed. Node Phase 1 and 2A regression suite ran 10 tests, all passed with permitted loopback access. The earlier failed experiment and test are recorded in ml-research/reports/EXPERIMENT_NOTES.md. Previous phase deliverables were compared with the verified pre-change backup.

Created ml-research/README.md, DATASET_REGISTRY.md, requirements.txt, .gitignore, experiment.json, acquire.py, dataset.py, experiment.py, test_experiment.py, data/raw/semantic_features.csv, reports/results.json, reports/run.log and reports/EXPERIMENT_NOTES.md. The local .venv contains installed dependencies and is excluded from Git. Updated PROGRESS.md, HANDOFF.md, DECISIONS.md, ROADMAP.md and CHANGELOG.md and created Phase 2B checkpoints and this report.

Backup ../backups/fraud-detection-20261201-145017-phase2b.zip was verified against all 34 included pre-change files. It excludes dependencies and datasets. No CLIPX creator data or live analytics were accessed.

Outstanding: TalkingData competition terms and Cresci commercial rights are unresolved. The ITI dataset is noncommercial. Provider rights, retention and review ownership remain unresolved. Before Phase 2C, obtain approval, identify authorized actor/time-grouped data and independently adjudicated labels, and agree evaluation criteria. Do not use these experimental results for reward decisions.
