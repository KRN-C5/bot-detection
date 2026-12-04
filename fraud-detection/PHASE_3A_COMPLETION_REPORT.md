# Phase 3A completion report

Created an isolated, versioned research rule engine and structured evidence format in phase3a/. It covers reconciliation differences, caller-reported duplicates, incompatible definitions and periods, missing evidence, reporting delay, decreasing counters, velocity, cumulative engagement ratios and rate regularity. Behavioral matches are inconclusive and identify benign alternatives. The engine does not authenticate its supplied tenant scope or independently verify source provenance. It is not integrated with Node, CLIPX or payouts.

Phase 2B's forest precision 0.626 and recall 0.130 and its related-session leakage limitations were reviewed. Phase 2C's viral false alert and missing ratio and regularity detection were reviewed. No new test-set tuning was performed.

On separate synthetic evaluation examples, new behavioral rules marked 4/4 injected patterns and 4/8 benign cases inconclusive. The original MAD baseline marked 2/4 injected patterns and 2/8 benign cases alert. Benign findings included organic viral growth, promotion, audience change and low-volume rounding. These examples are not real-world accuracy estimates. At thresholds 2, 3 and 5 the number of behavioral findings was 8, 8 and 7. The full scenario outcomes and graph example are in phase3a/evaluation_results.json.

The lightweight synthetic graph summary grouped two claims from two creators on one content ID and excluded another tenant. Shared relationships and timing are not evidence of common ownership or fraud. Production graph detection is deferred until authorized relationships, resource limits and reviewed outcomes exist.

Tests: five new rule/graph tests, five Phase 2C anomaly tests, two Phase 2B research tests and ten existing Node tests passed. Initial evaluation failed due to a circular module import; the import was corrected and the evaluation rerun. A single synthetic evaluation took 0.03387 seconds and 15,220,736 bytes process-wide peak RSS. It is not a benchmark.

Created phase3a/config.json, engine.py, graph.py, scenarios.py, evaluate.py, test_engine.py, evaluation_results.json, evaluation.log, RULES.md, EVIDENCE_SCHEMA.md, GRAPH_FEASIBILITY.md, README.md and EVALUATION.md; this report and Phase 3A checkpoints. Updated PROGRESS.md, HANDOFF.md, DECISIONS.md, ROADMAP.md and CHANGELOG.md. Prior phase files were checked against the verified backup.

Backup ../backups/fraud-detection-20261201-150435-phase3a.zip contains 64 pre-change files, verified by SHA-256 and ZIP integrity; datasets and dependencies were excluded. No live analytics, real creator data or new dataset was accessed.

Limitations: The scope and duplicate flag are caller assertions, not authenticated or independently verified. Peer comparisons only report a supplied matching-context median. Corrected positive revisions and durable lineage are absent. Same-timestamp corrections remain incomparable. Ratio metrics have source-definition and rounding limitations. Regularity is aggregate sampling behavior, not individual automation. There is no real-world accuracy evidence or production operating threshold.

Before Phase 3B, approve scope and establish tenant authentication, authorized evidence, revision lineage, cohort semantics, reviewer outcomes and retention. Evaluate on representative actor/time-independent data before operational use. Do not infer fraud or alter payouts from these findings.
