# Dataset policy

| Partition | Permitted research target |
|---|---|
| TalkingData | Original click-to-download attribution outcome. Attribution experiments can study event timing. Non-attribution is not proof of fraud. |
| Cresci-2017 | Account-level bot research using the release's original account categories. |
| Web-bot dataset, selection pending | Session automation according to the selected publisher's labeling procedure. |
| Synthetic fixtures | Expected contract or rule behavior specified by the fixture author. |
| CLIPX reviews | Authorized, scoped reviewer outcomes with reason, evidence and review date. Retain inconclusive cases separately. |

Before acquisition, record publisher, canonical source, release date/version, retrieval date, checksum, schema, population, unit of analysis, original label definition, exclusions and collection method. Record exact license version, attribution text, commercial-use rights, redistribution terms and reviewer approval. Unclear rights block use. Keep restricted data outside Git and distribution packages. Retain a transformation and split manifest for each experiment.

Evaluate and report each target independently. Record temporal or entity overlap across splits, coverage and limitations. A click, account or session benchmark cannot establish fake-video-view accuracy. Aggregate snapshots must never be expanded into invented individual views. Production claims require representative independently reviewed CLIPX examples, leakage checks and target-specific evaluation. Probability claims also require calibration evaluation. No dataset has been cleared or acquired in Phase 1.
