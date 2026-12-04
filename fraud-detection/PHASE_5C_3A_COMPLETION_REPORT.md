# Phase 5C.3A accuracy research

The standalone challenge and prior examined synthetic sets provide negative or uncertain evidence for promotion. See DETECTION_SIGNAL_LIMITATIONS.md, MODEL_PERFORMANCE_COMPARISON.md, ENSEMBLE_MODEL_EVALUATION.md and MODEL_CALIBRATION_REPORT.md. The earlier Histogram Gradient Boosting PR-AUC 0.793 was computed on 24 accepted labeled cases across five connected groups. It is not classification accuracy and does not establish operational performance.

The independent challenge is separately designed and includes overlapping observable distributions. Model performance remained poor and changed across data regimes. XGBoost, LightGBM and CatBoost are not installed or evaluated in this environment. Their addition is not justified by these synthetic results alone. Comparative architectures, data rights and future validation gates are documented. Existing sealed Phase 5C.4 inputs were not evaluated.

No model, threshold, forecast or ensemble is approved for operational decisions. Real provider and production use remain blocked. Phase 5C.4 requires explicit approval.

The standalone challenge uses 300 creator groups and 600 trajectories, with class overlap and shared shocks. Earlier cloned trajectories and the separate prior Phase 5C.4 sealed set were not inputs. The design was recorded before running it. The challenge remains synthetic, has constructed intent labels and cannot establish real-world limits. A prior reviewed-overlap experiment found zero of 13 suspicious referrals at its validation-selected 10% FPR threshold. XGBoost, LightGBM and CatBoost remain unevaluated, and no additional packages were installed. See MODEL_PERFORMANCE_COMPARISON.md for actual method results.

Validation learning curves use 30, 60, 120 and 180 creator groups and give PR-AUC 0.582, 0.557, 0.593 and 0.614 on the same 60-group validation set. Synthetic overlap means these figures do not establish real-world separability. Existing correlation, perturbation and feature-ablation research is preserved. The available data does not justify a deep learning or graph model. A challenge calibration study and reliable 1–2% FPR estimation require more independent legitimate groups. The standalone challenge is an additional research evaluation and was not kept sealed for Phase 5C.4.

Final verified source archive in the sibling backups directory: fraud-detection-20261203-160127-5c3a-verified.zip.
