# Engagement evidence mapping — Phase 6C

| Lifecycle item | Source in isolated Zesk snapshot | Service representation | Limit |
|---|---|---|---|
| Submission identity | Server-loaded `Submission.id` | Not sent in v2; a stable hash supplies correlation only | No real creator identifiers cross the boundary |
| Content identity | `platform` + `externalContentId` from DB | Exact synthetic allowlist binds `synthetic_shadow_a` to fixture A and `synthetic_shadow_b` to fixture B | Other IDs/platforms are ignored |
| Claimed views | No claimed-period field exists in current Zesk schema | Fixture adapter generates claim 150 for fixture A and 100 for B | Not a creator claim and not actual Zesk evidence |
| Provider-reported views | Existing Zesk metric snapshots are cumulative/manual point readings | Synthetic YouTube Analytics adapter fixture reports 100, then corrected 150 | No live provider access; service fixture is authoritative only for the test |
| Metric definition | No period claim contract in current Zesk snapshot | Adapter definition `youtube.analytics.views.day.v1` | A real contract needs provider-approved scopes and documented metric semantics |
| Reporting period | Source snapshots contain `observedAt`; no claim interval | Fixture supplies a matching Pacific-day UTC interval | Never infer compatibility from a cumulative snapshot |
| Provenance | Source snapshot has provider source, verification source, status, reference | Adapter records synthetic source, provider, retrieval timestamp and revision | No fabricated creator/provider event data |
| Freshness/completeness | Existing status and timestamps | Adapter reports available/missing/delayed plus retrieval time | Missing remains missing; never zero-filled |
| Correction | New view snapshot and audit event trigger correction outbox row in same transaction | `clip_a_correction`, provider revision `r2`, previous assessment retained | Synthetic correction only |
| Behavioral series | Not forwarded from app | Finite synthetic YouTube public-statistics fixture feeds the existing evaluator | Advisory can remain `Potential bot risk` after claim comparison matches; this is not proof |

Phase 6C adds no real provider client, OAuth grant, live analytics access, or production model. Claim-integrity comparison and behavioral assessment remain separate signals within the existing advisory contract.
