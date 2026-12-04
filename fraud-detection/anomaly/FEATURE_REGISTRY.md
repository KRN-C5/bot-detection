# Feature registry

All observations are synthetic cumulative snapshots for one content ID, source and metric-definition version. Input requires source, content ID, definition and UTC observed_at. Counts are nonnegative integers or absent. Values are derived from the supplied source, not independently verified. Mixed identities or duplicate timestamps are incomparable. Sorted snapshots can be irregularly spaced; rates are normalized by elapsed hours. Counts that decrease indicate a possible correction or reset, not necessarily its cause. A positive correction cannot be identified without explicit revision metadata.

| Feature | Source, definition and minimum history | Frequency and availability |
|---|---|---|
| views growth rate / velocity | Two non-missing cumulative-view snapshots, same identity and definition, distinct times; difference / elapsed hours | One value per adjacent pair; null across gaps or decreases. Platform view definition and measurement cadence must be documented. |
| rolling mean and median | Current valid interval plus at least 3 contiguous prior valid intervals, up to last 5 | Irregular periods are weighted equally, not by duration. Baseline may span different hours across observations. |
| sudden change | Current views/hour minus prior median, same baseline rules | Available when baseline exists; magnitude is not a fraud probability. |
| activity regularity | Population standard deviation of prior views/hour, same minimum as baseline | Describes aggregate interval rates only; cannot identify individual viewer regularity. |
| likes/views and comments/views | One same-time, same-source cumulative snapshot with nonzero views and corresponding cumulative count | Null for zero/missing views or missing numerator. Metric definitions may differ in coverage. No ratio anomaly threshold is implemented. |
| claim-to-provider discrepancy | Two provided values with identical content, metric, definition and period | One comparable pair. Caller-supplied provenance does not establish provider authenticity. |
| reporting delay | observed_at and retrieved_at, UTC | Hours between supplied timestamps; not proof of actual provider publishing lag. Negative delays rejected. |
| provider correction | A decrease between adjacent view snapshots | Detects decreases only, flags potential reset/correction without identifying cause. Same-timestamp revisions are incomparable. Explicit provider revision history is not implemented. |
| missing data | Missing latest counts and null interval rates | Incomplete baseline abstains. Zero is distinct from missing. |

MAD detector needs three contiguous previous intervals plus current interval, meaning at least five snapshots. It uses median absolute deviation scaled by 1.4826 and an upper-only threshold. Zero MAD abstains. Percentile and z-score approaches, Isolation Forest, ratio-based alerts and regularity alerts were considered but are not implemented or evaluated as detectors. Samples are too small to justify distributional assumptions or a learned detector. The engine returns no calibrated probabilities.
