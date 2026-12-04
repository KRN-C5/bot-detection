# Phase 2C completion report

Created an isolated aggregate feature and MAD anomaly prototype in anomaly/. It does not call the Node service, produce a fraud classification or affect payouts. The feature registry documents sources, minimum history, available fields, corrections and gaps. The future integration contract keeps reconciliation, model predictions and anomaly signals separate.

Phase 2B validation-only threshold review and synthetic evaluation are recorded in anomaly/EVALUATION.md and JSON results. At a MAD threshold of 3, one of three hand-labeled synthetic anomalies and one of eight benign cases were flagged. The benign alert was genuine viral growth. This result demonstrates prototype behavior, not real-world fraud accuracy. Zero MAD, missing history and resets abstain. Ratio and regularity features are computed, but no ratio or regularity anomaly rule is implemented. Isolation Forest, percentile and z-score detectors were not evaluated because the prototype uses small synthetic histories and no real-world ground truth.

The Phase 2B forest validation precision/recall trade-off ranged from 0.320/0.838 at threshold 0.1 to 0.889/0.078 at 0.9. No operating threshold was selected and the existing held-out test was not retuned or reevaluated. Non-finite values were imputed using training data only. Missing actor and time fields prevent a strong independence claim. The original held-out confusion matrix and class imbalance are documented in the evaluation.

Tests: anomaly Python suite 5 passed, Phase 2B Python suite 2 passed, Node suite 10 passed with permitted loopback access. No failed Phase 2C experiment occurred. The synthetic evaluation processed 33 scenario-threshold pairs in 0.00154 seconds with process-wide peak RSS 13,860,864 bytes; these are single-run measurements.

Created anomaly/engine.py, scenarios.py, config.json, evaluate.py, validation_review.py, test_engine.py, FEATURE_REGISTRY.md, INTEGRATION_CONTRACT.md, README.md, EVALUATION.md, synthetic_results.json and validation_thresholds.json; this report and Phase 2C checkpoints. Updated PROGRESS.md, HANDOFF.md, DECISIONS.md, ROADMAP.md and CHANGELOG.md. Existing phase deliverables remain unchanged, verified against backup.

Backup: ../backups/fraud-detection-20261201-145958-phase2c.zip, 49 pre-change files verified by SHA-256 and ZIP integrity. It excludes datasets and dependencies. No live analytics or CLIPX creator data were accessed.

Before Phase 3, approve scope and establish provider authorization, source-specific metric equivalence, actor/time-independent evaluation, reviewer outcomes, ownership and retention. The existing mock API lacks historical evidence, revision lineage and durable tenant-scoped intake. Do not infer fraud or deploy from synthetic results.
