# Data and provenance mapping

Archive model names are from packages/database/prisma/schema.prisma. The packaged fixture simulates the submission, membership and campaign joins and maps manual snapshot rows. Period claims and provider revisions are independent synthetic inputs.

| Main field | Standalone field or direction | Conditions |
|---|---|---|
| Campaign.organizationId | tenant / tenant_scope | Resolve through Submission.campaignId on trusted server and intersect with actor grants. No tenant in event body. |
| Submission.creatorId → User.id | claim.creator_id | Scope through campaign membership. No email or handle required. |
| Campaign.brandId → OrganizationBrand.id | claim.brand_id | Verify brand belongs to organization. Do not substitute it for tenant. |
| Submission.campaignId and campaignRuleVersionId | claim.campaign_id and input rule-version check | App campaign terms differ from fraud rules/policy versions. |
| Submission.id | claim.submission_id, event.payload.submissionId | Scope case and receipt by tenant. Case and event IDs have separate lifecycles. |
| Submission.platform, externalContentId | claim.platform, content_id | Fixture supports YOUTUBE. Include platform in future external identity keys. |
| SubmissionMetricSnapshot.metricName, metricValue | observations[].views | Decimal-string BigInt transport. Parse as integer, reject unsupported ranges before JS presentation in production. |
| Snapshot.observedAt, metricDefinitionVersion | observed_at, definition | Point-in-time views-v1 never becomes a period claim. Preserve providerSource, verificationSource, retrievalStatus and rawEvidenceRef in source_snapshots. |
| Likes and comments | observations[].likes, comments | Manual endpoint emits views only. Missing fields stay null. No ratios can be inferred. |
| RewardCalculation.eligibleViews, grossMinor/netMinor | No direct claim mapping | Derived financial amounts and eligible views are separate from creator-reported period engagement. Fixture claimedPeriodViews supplies a synthetic claim. |
| Provider measurement | provider[].value, metric, definition, period_start/end, as_of, revision | Independent controlled aggregate. Source archive lacks a comparable authorized feed and complete period/revision metadata. Missing stays unavailable. |
| rawEvidenceRef / derived evidence | evidence_id, observation_id, assessment dependencies | Preserve lineage and allowed opaque references. Never forward credentials, arbitrary evidence URLs or viewer identities. |
| FraudCase.id, Submission.riskAssessmentId | Future scoped external case reference | No linked ID populated today. Case history and reviewer decisions remain in standalone store. riskScore/riskBand have no calibrated equivalent. |
