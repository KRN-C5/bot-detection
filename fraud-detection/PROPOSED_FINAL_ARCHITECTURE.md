# Proposed architecture for approval

The first useful output is an investigator's evidence packet for a discrepancy between two comparable measurements. Start with one platform, one metric definition and one approved source. A review priority can follow when CLIPX can evaluate the queue against independently adjudicated outcomes.

| Boundary | Proposed responsibility and failure behavior |
|---|---|
| CLIPX backend and outbox | Authenticate the caller, verify tenant ownership and accepted campaign rules. Deliver a minimal scoped event asynchronously after commit. Retry transport failures without changing settlement behavior. |
| Isolated Node intake | Authenticate the service principal and authorize its tenant and source. Generate receipt time and source identity server-side. Enforce schema, size, deadlines and per-source quotas. Keep client claims in their own provenance class. |
| Provider adapter | Fetch supported aggregates only under approved creator grants. Bind provider subject, content ID, metric version, window and retrieval status to the observation. On quota, revocation or unsupported metric, record coverage loss and defer. |
| Dedicated Postgres repository | Persist receipt and normalized observation in one transaction. Unique key on tenant, authenticated source and idempotency key. Same payload returns the original receipt; conflicting reuse returns conflict. Record immutable correction links. Limit evidence access and define expiry separately from audit retention. |
| Async feature and rules worker | Deduplicate work by observation and rules version. Compute features as of decision time using comparable periods. Suppress deltas across resets or definition changes. Emit evidence references and abstentions. Isolate failures for retry and alert on aged backlog. |
| Assessment and human investigation | Separate signal severity, evidence quality and queue position. Keep unknown risk distinct from low risk. A scoped CLIPX admin view shows the timeline, contradictions and reason for referral. Append decisions, disagreement and appeal outcomes with actor and time. Agree which system owns the case before projecting anything into FraudCase. |
| Offline research | Use approved, minimized point-in-time extracts. Store dataset target, feature and rule versions, split manifest and artifact digest. Introduce Python here first. A later model can produce a shadow ranking alongside the baseline after promotion approval. |
| Finance boundary | The existing CLIPX application owns payout authorization and ledger writes. Intelligence has no financial credentials or payout action. Service outage leaves existing manual procedures available. |

## Review and operating criteria

- **Provenance gate.** Product and platform owners approve the metric, period, account binding and collection purpose. Privacy owner sets deletion, revocation and evidence-access rules. Demonstrate absence of cross-tenant reads and correct replay/conflict behavior before shared intake.
- **Rules gate.** Run in shadow on comparable periods. Log aggregate coverage, retrieval failures, lag, duplicate conflicts, abstentions, rule version and review age. Investigate sudden changes by source and campaign. Suppress output for a broken source and preserve prior assessment history.
- **Label gate.** Trust reviewers define allegation-specific confirmed, cleared and inconclusive outcomes. Calibrate reviewers using double review. Sample unflagged claims and record sampling probabilities. Keep model inputs frozen at assessment time and wait for appeals or other delayed evidence.
- **Model gate.** Compare candidate and rules at identical review capacity, with campaign-disjoint future-period evaluation. Inspect false referrals, uncertainty, missing-data coverage and benefit over baseline. Decide acceptable limits with operations before evaluation. Probability claims require separate calibration evidence.
- **Release gate.** Name owners for capacity, retention, paging and rollback. Require signed artifacts, reproducible feature definitions and a tested switch back to rules or manual review. Approve deployment and service credentials separately.

Open decisions include review throughput, data residency, consent duration, integration ownership, the meaning of an independently verified outcome and source-specific metric equivalence. None requires a production change to complete this research.
