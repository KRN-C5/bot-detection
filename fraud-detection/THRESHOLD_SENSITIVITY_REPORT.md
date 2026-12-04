# Threshold sensitivity

Validation compares fixed supervised score thresholds 0.25, 0.5 and 0.75 and legitimate-development anomaly-score quantiles 0.90, 0.95 and 0.99. Full matrices, F1, false-negative rates, abstention and viral outcomes are in phase5c2/results.json. Thresholds were chosen before evaluation as illustrative grid points. They are not operational thresholds.

For logistic regression, validation precision/recall/FPR were 57.9%/96.9%/70.3% at 0.25 and 91.7%/34.4%/3.1% at 0.75. Confidence intervals and a full precision-recall curve were not calculated. Abstentions are excluded from confusion denominators and separately reported. Synthetic proportions and shared archetypes prevent deployment conclusions.

## Grouped validation curves and uncertainty

Full precision, recall and score-threshold arrays are saved under each model's validation PR field in phase5c2/targeted_results.json. Score thresholds are descriptive and not bot probabilities or operational policy. The grouped evaluation set has five connected creator/trajectory groups. A 500-replicate group bootstrap gives a family-policy conditional FPR 95% percentile interval of 0%–54.5%. Cluster bootstrap intervals are unstable with five groups and do not account for generator shift. Positive/negative cases and abstentions are explicitly counted in the same artifact.
