# Controlled improvement process

1. Collect dated reviewer outcomes and preserve evidence links, disagreements, corrections and appeals. Do not treat unresolved cases as negative labels.
2. Independently assess evidence and label quality; define whether each outcome can support the target. Double-review disagreements and record provenance and maturity.
3. Freeze a versioned evaluation dataset with source, timestamps, feature and rule versions, sampling probabilities and actor/time-separated splits. Include randomly sampled non-referred cases.
4. Evaluate candidate rules or models offline against the existing version at a comparable review capacity. Report uncertainty, missingness, policy effects and segment limitations.
5. Document benefits, regressions and adverse impacts; have review owners approve a candidate before any activation. Archive artifacts and decision records.
6. Deploy only under separate authorization, monitor drift and outcomes, and maintain a tested rollback to the prior version. No automatic retraining or self-modifying rules are implemented.

The synthetic calibration script compares two fixed policies and explicitly counts sampled non-referred cases and unresolved outcomes. It does not infer population metrics from a selectively reviewed sample. A real evaluation requires a probability sampling design and appropriate weighting or other defensible bias correction.
