# Preliminary synthetic ensemble comparison

phase5c3a/independent.py generates overlapping aggregate trajectories without label-specific rate differences. The base record contexts still come from the prior generator, so the design is not fully independent. Creator groups are separated, with 15 train, five validation and five evaluation groups. Validation selects thresholds at fixed empirical FPR budgets. There are only 13 accepted legitimate evaluation cases. A single false positive represents 7.7%, so 1% or 2% population-FPR claims are unsupported.

At the validation-selected 10% budget, evaluation recall/FPR were 15.4%/7.7% for logistic regression, 7.7%/7.7% for random forest, 0%/0% for histogram boosting, 7.7%/7.7% for equal soft voting, and 15.4%/15.4% for stacking. Stacking uses three-fold creator-grouped out-of-fold training predictions. These are synthetic scores and the held-out research set has been examined. No ensemble demonstrated reliable improvement.
