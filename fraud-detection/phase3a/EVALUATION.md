# Synthetic evaluation

Phase 2B held-out forest at threshold 0.5 had precision 0.626 and recall 0.130. Phase 2C's MAD baseline flagged 1/3 labeled anomalies and 1/8 benign scenarios. A viral spike was indistinguishable from suspicious growth. No new Phase 2B test-set tuning occurred.

The new synthetic development set has 3 hand-labeled injected behaviors and 1 benign example. At configured thresholds the new rules mark 3/3 and 0/1 respectively. The separate evaluation set has 4 injected behaviors and 8 benign cases. New behavioral rules mark 4/4 and 4/8 benign cases inconclusive. On those same evaluation cases, the Phase 2C velocity MAD baseline marks 2/4 and 2/8 benign cases alert. The new method increases coverage of constructed ratio and regularity cases while raising benign findings. This is a comparison of hand-designed examples, not estimates of fraud accuracy.

Benign cases marked inconclusive are organic viral growth, external promotion, audience change and low volume. A new creator has insufficient history. Provider correction yields a data-quality finding and suppresses ratio assessment. Delayed reporting yields a data-quality finding. An anomalous signal is not automatically dismissed as legitimate or classified fraudulent. Inspect evaluation_results.json for each case and insufficiency counts.

With velocity and ratio multipliers 2, 3 and 5, the synthetic set had 8, 8 and 7 behavioral findings respectively. Regularity threshold stayed fixed. These are sensitivity examples, not threshold selection. Developer-authored fixtures were chosen to exercise implementation paths; no independent real-world ground truth exists.

One full run including both fixture splits, three sensitivity passes and a small graph summary took 0.03387 seconds with process-wide peak RSS 15,220,736 bytes on macOS. This is one local measurement, not a benchmark. Five new tests cover rule outputs, claim metadata, missing inputs, corrections, ratios, regularity, tenant scope and graph grouping. See results JSON for actual counts and evidence IDs.
