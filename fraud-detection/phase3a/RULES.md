# Rule catalogue

Rules use config.json version synthetic_rules_v1. Behavioral matches return inconclusive, never fraud. Missing provider, incompatibility and correction suppress comparable claims; a potential correction also prevents ratio comparisons. Thresholds are experimental, not calibrated. Five snapshots are needed for velocity and ratio MAD. Regularity needs the configured three valid intervals. Peer context requires five caller-supplied matching-context values, reports their median and does not affect detection. Current historical velocity and ratio windows are fixed to at most five prior intervals. The configuration's minimum_prior_intervals controls regularity only.

| Rule / category | Required evidence and assumption | Limitations and benign alternatives |
|---|---|---|
| claim_discrepancy / reconciliation | Both counts, same content, metric, definition and period, with valid UTC interval | Provider value is caller supplied; delay and restatement can explain a difference. |
| duplicate_claim / reconciliation | Trusted caller-supplied boolean | No store or duplicate detection implemented. A retry may be legitimate. |
| metric_definition_mismatch / data quality | Claim and provider definitions | Versions can change legitimately. Comparisons are not made across mismatches. |
| period_mismatch / data quality | Claim and provider start and end | Different reporting windows may be intentional. |
| missing_provider / data quality | Missing provider object | Failure, access revocation or delay may explain absence. |
| delayed_reporting / data quality | Snapshot observed and retrieved timestamps | Retrieval latency is not necessarily provider publication delay. Batch processing may be normal. |
| provider_correction / data quality | Decreasing cumulative snapshots | Reset and correction are indistinguishable. Positive corrections and same-timestamp revisions need explicit revision lineage. |
| velocity_mad / behavioral | Four valid intervals, three prior, same source/content/definition. Median and scaled MAD over at most five prior rates | Zero MAD abstains. Viral growth, external promotion and audience changes can resemble an anomaly. |
| likes_ratio_mad, comments_ratio_mad / behavioral | At least four prior complete same-content cumulative ratios and current ratio, nonzero views, stable definitions | Cumulative ratio semantics and rounding matter. Audience change, content genre or missing counters can explain a shift. Zero MAD abstains. |
| rate_regularity / behavioral | Configured number of recent valid aggregate rates and positive mean | Low coefficient of variation may reflect sampling, scheduled posting, batching or stable interest. Aggregate rates reveal no individual behavior. |
| peer_context / data quality | Explicit caller context and at least five matching, finite nonnegative peer values | Context and authorization are unverified. Median is informational; no peer anomaly rule. |

All observed thresholds, expected ranges, provenance and uncertainty appear in structured evidence. A client or fixture cannot establish an independently authorized provider source. Rules are not connected to the Phase 2A API.
