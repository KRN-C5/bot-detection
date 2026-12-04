# Synthetic accuracy work in progress

The initial additional grouped comparison reuses the examined Phase 5C.2 synthetic generator and its train, validation and evaluation group assignments. Histogram Gradient Boosting, Random Forest, Isolation Forest and One-Class SVM are evaluated offline using the installed scikit-learn environment. On 24 accepted labeled evaluation cases, Histogram Gradient Boosting had PR-AUC 0.793 and ROC-AUC 0.712. Random Forest had PR-AUC 0.765 and ROC-AUC 0.740. These are small, generator-dependent synthetic results and do not establish real-world accuracy.

Additional independent trajectories, systematic grouped optimization, ensemble testing, calibration and explicit fixed-FPR evaluation remain incomplete. XGBoost, LightGBM and CatBoost are absent from the research environment and have not been evaluated in this phase. The operational referral policy has not changed.

## Standalone challenge

The independent design in phase5c3a/CHALLENGE_DESIGN.md was written before execution. It uses 600 generated trajectories across 300 creator groups, independent of previous generator code, with intentionally overlapping class distributions. At thresholds selected on validation for a 10% empirical FPR, evaluation recall/FPR were 16.9%/8.2% for logistic regression, 23.7%/18.0% for Random Forest, 33.9%/31.1% for Histogram Gradient Boosting and 6.8%/4.9% for Isolation Forest. An empirical validation constraint did not guarantee the same FPR on evaluation. The class balance and synthetic labels are experimental. No reliable improvement for real creators was established.
