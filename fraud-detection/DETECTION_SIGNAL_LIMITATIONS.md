# Limits of available detection signals

The independently designed stochastic challenge contains 600 trajectories in 300 creator groups, including examples whose observable generation is identical across assigned intents. At a validation-selected 10% FPR threshold, evaluation recall/FPR were logistic 16.9%/8.2%, forest 23.7%/18.0%, histogram boosting 33.9%/31.1% and Isolation Forest 6.8%/4.9%. Evaluation contains 59 constructed and 61 legitimate cases across 60 groups. Results are synthetic and represent an intentionally overlapping data-generating mechanism, not a theoretical bound on real detection.

Prior grouped analysis found dependencies among view growth, velocity, acceleration and historical deviation. Ratios share their view denominator. Sparse snapshots, delay and corrections suppress comparability. True viewer identity, intent, IP, device, audience-level connections and independent manipulation labels are absent. Aggregate counts alone cannot differentiate identical counter sequences with different causes. The challenge generator's cases do not establish the frequency of this ambiguity in production.

Prior group-specific perturbation and ablation results are in FEATURE_SENSITIVITY_REPORT.md and phase5c2/targeted_results.json. Models trained on synthetic intent labels cannot infer causality. The independent challenge fixes class prevalence near one half; precision will change with prevalence.

## Grouped learning curve

Histogram boosting on the standalone challenge yielded validation PR-AUCs of 0.582, 0.557, 0.593 and 0.614 with 30, 60, 120 and 180 training groups, respectively, using the same 60-group validation set. The small fluctuations do not establish a stable learning curve or a real-world ceiling. See phase5c3a/learning_curve_results.json.
