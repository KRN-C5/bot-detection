# Existing grouped synthetic model comparison

Source is phase5c2/targeted_results.json. The examined grouped evaluation has 47 records in five connected creator/trajectory groups. Among accepted labeled cases, there are 12 constructed suspicious and 12 legitimate records. Ten of 34 labeled records were excluded by the quality gate, yielding 70.6% coverage. Results are synthetic scenario classification, not calibrated bot probabilities.

| Model and illustrative threshold | Accuracy | Balanced accuracy | Precision | Recall | FPR |
|---|---:|---:|---:|---:|---:|
| Logistic, 0.5 | 58.3% | 58.3% | 57.1% | 66.7% | 50.0% |
| Random forest, 0.5 | 79.2% | 79.2% | 88.9% | 66.7% | 8.3% |
| Gradient boosting, 0.5 | 75.0% | 75.0% | 75.0% | 75.0% | 25.0% |
| Isolation Forest, development 95th percentile | 50.0% | 50.0% | 50.0% | 8.3% | 8.3% |
| LOF, development 95th percentile | 54.2% | 54.2% | 100% | 8.3% | 0% |
| MAD rule | 45.8% | 45.8% | 42.9% | 25.0% | 33.3% |
| IQR rule | 37.5% | 37.5% | 33.3% | 25.0% | 50.0% |
| Robust-deviation rule | 45.8% | 45.8% | 42.9% | 25.0% | 33.3% |

F1 and false-negative rates are derivable from the saved matrices. Validation precision-recall arrays are saved. PR-AUC, ROC-AUC, held-out score distributions, model-specific genuine viral referral counts and timing were not retained in that artifact and are not reconstructed from threshold summaries. The apparent forest advantage rests on only five groups and a single examined threshold. The evidence does not establish reliable improvement. Configurations and training methodology are documented in ADVANCED_ALGORITHM_COMPARISON.md.

## Independent standalone challenge

The independent challenge has 180 development, 60 validation and 60 evaluation creator groups, with 120 evaluation records. The validation-selected empirical 10% FPR threshold produced the following evaluation results.

| Method | TP / FP / FN / TN | Precision | Recall | FPR | PR-AUC | ROC-AUC |
|---|---|---:|---:|---:|---:|---:|
| Logistic | 10 / 5 / 49 / 56 | 66.7% | 16.9% | 8.2% | 0.609 | 0.612 |
| Random forest | 14 / 11 / 45 / 50 | 56.0% | 23.7% | 18.0% | 0.575 | 0.594 |
| Histogram gradient boosting | 20 / 19 / 39 / 42 | 51.3% | 33.9% | 31.1% | 0.564 | 0.567 |
| Isolation Forest | 4 / 3 / 55 / 58 | 57.1% | 6.8% | 4.9% | 0.532 | 0.517 |

These new distributions are intentionally overlapping. Results are not directly comparable to the earlier five-group assessment as a measured improvement. The scikit-learn methods are research-only. XGBoost, LightGBM and CatBoost were not installed or evaluated; the user-approved milestone prioritizes suitable comparisons, and adding dependencies on synthetic evidence alone was not justified.

### Standalone challenge derived metrics

| Model | Accuracy | Balanced accuracy | F1 | FNR | Coverage |
|---|---:|---:|---:|---:|---:|
| logistic | 55.0% | 54.4% | 27.0% | 83.1% | 100% |
| forest | 53.3% | 52.8% | 33.3% | 76.3% | 100% |
| histogram | 51.7% | 51.4% | 40.8% | 66.1% | 100% |
| isolation | 51.7% | 50.9% | 12.1% | 93.2% | 100% |

These labeled challenge records contain no abstention or genuine-viral subgroup labels. Rates use the artificial challenge distribution.
