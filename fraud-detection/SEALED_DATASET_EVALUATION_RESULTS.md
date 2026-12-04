# Sealed synthetic dataset evaluation

The policy and method selection were recorded before scoring in phase5c4/EVALUATION_FREEZE.md. The saved fixture hash is 7abbab3458baa30e640675647b614835fdd9a222a3ef68a94fe63888e4907e7f. The first scoring pass was rerun before inspecting output after correcting an evaluator gate to match the recorded freeze. No thresholds were changed.

The set contains 248 records, 73 synthetic creator identifiers and 25 connected creator/trajectory groups. There are 72 constructed suspicious, 120 legitimate and 56 ambiguous examples. Cloned trajectories and shared generator families limit independence. Binary confusion matrices exclude ambiguous records. Coverage below is the fraction of labeled records not abstained. Overall recall includes abstained suspicious cases in its denominator.

| Method | TP / FP / FN / TN | Labeled abstentions | Coverage | Conditional accuracy | Balanced accuracy | Precision | Conditional recall | Overall recall | Conditional FPR | F1 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| referral | 18 / 9 / 53 / 76 | 36 | 81.2% | 60.3% | 57.4% | 66.7% | 25.4% | 25.0% | 10.6% | 36.7% |
| behavior | 45 / 59 / 27 / 37 | 24 | 87.5% | 48.8% | 50.5% | 43.3% | 62.5% | 62.5% | 61.5% | 51.1% |
| mad | 19 / 50 / 45 / 44 | 34 | 82.3% | 39.9% | 38.2% | 27.5% | 29.7% | 26.4% | 53.2% | 28.6% |
| iqr | 20 / 49 / 44 / 47 | 32 | 83.3% | 41.9% | 40.1% | 29.0% | 31.2% | 27.8% | 51.0% | 30.1% |

Conditional false-negative rates are one minus conditional recall. PR-AUC and ROC-AUC are not applicable to the frozen binary rule outputs. The exact confusion matrices, scenario counts, overall FPR, and 500-replicate connected-group bootstrap recall intervals are in phase5c4/results.json. These intervals quantify sampling variation in the synthetic groups only.

Advisory statuses across all 248 were 41 No unusual activity detected, 84 Potential bot risk, 27 Review required and 96 Insufficient data. All eight missing-evidence fixtures received Insufficient data. All eight genuine viral fixtures received Potential bot risk, although none was referred. Three of eight promotion and three of eight collaboration fixtures were referred. Eight inflated-claim fixtures were referred. The behavior method produced findings on all eight uniform-growth fixtures, which were not referred. Similar-pattern, duplicate, incompatible, correction, delay and all other category counts are in the JSON artifact. Individual behavior flags may coexist with an Insufficient data status; they are not independent proof.

Influencer-collaboration and promotion fixtures include cloned trajectories. Coordination is not directly observed or established. Matching aggregate counts and absence of findings do not prove genuine engagement. A claim discrepancy is an advisory integrity concern and not proof of bot activity. There is no frozen independently trained model or ensemble artifact eligible for this evaluation. XGBoost, LightGBM and CatBoost remain unevaluated.
