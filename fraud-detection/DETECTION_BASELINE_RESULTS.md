# Synthetic baseline results

The frozen existing referral policy was evaluated on 200 held-out synthetic submissions. Of these, 64 are constructed suspicious, 80 legitimate and 56 ambiguous. The confusion matrix excludes ambiguous cases.

| | Referred | Not referred |
|---|---:|---:|
| Constructed suspicious | 16 | 48 |
| Legitimate | 5 | 75 |

Precision was 76.2%, recall 25.0%, F1 37.6%, false-positive rate 6.25% and false-negative rate 75.0%. Across all 200, referral rate was 10.5%, behavioral finding rate 41.5% and insufficient-evidence outcome rate 24%. Five legitimate referrals were linked to constructed claim discrepancies. All eight viral fixtures had behavioral findings and zero referrals. Among 24 sparse records, all had insufficient-evidence outcomes and none were referred.

The per-rule matrices and per-scenario results are in phase5c/results.json. For example, velocity MAD activated on 19 constructed and 19 legitimate records. Its flags are inconclusive behavioral observations and do not independently generate a referral. Duplicate deliveries were collapsed before scoring. These labels describe generator design, and the reported rates do not establish real-world performance.

The one-hour rolling-median experiment had mean absolute error 197.63 views on 144 eligible held-out observations. Last-value persistence had error 535.58 views. The empirical interquartile band contained 29.9% of those observations. The sample is synthetic and the interval is not calibrated. Development and validation results and individual scenario rates are in the machine-readable results.
