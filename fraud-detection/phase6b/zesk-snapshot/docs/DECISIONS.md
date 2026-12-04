# Decisions

Architecture and product decisions for CLIPX. Every entry records what was decided, why, and what it costs. Superseded entries keep their history.

Status values: `accepted`, `superseded`, `proposed`, `blocked`.

---

## ADR-001: Modular monolith over microservices

**Status:** accepted
**Date:** 2026-11-27

**Context.** Three founders, one pilot market, no traffic data. Microservices add deployment, tracing, and consistency costs before there is a reason to pay them.

**Decision.** One deployable API (`apps/api`), one worker (`apps/worker`), one web app (`apps/web`). Shared logic lives in `packages/*`. Module boundaries inside the API are enforced by directory structure and import rules, not by network calls.

**Consequence.** A module can be extracted later behind an interface. Financial correctness depends on one database and one transaction boundary, which is an advantage at this stage.

---

## ADR-002: PostgreSQL is the only source of financial truth

**Status:** accepted

**Context.** Wallet balances computed from mutable columns drift under retries and concurrent writes.

**Decision.** All money movement posts to an immutable double-entry ledger (`ledger_transactions`, `ledger_entries`). Wallet balances are projections rebuilt from ledger entries. Redis never holds authoritative balances.

**Consequence.** Every money path needs a balanced journal. Read paths that need speed use materialized projections that can be rebuilt and audited.

---

## ADR-003: Integer paise for all money

**Status:** accepted

**Decision.** Store amounts as `BIGINT` minor units (paise). Never use `float`, `double`, or JavaScript `number` arithmetic for money. API transports amounts as strings to avoid precision loss above 2^53.

**Consequence.** Zod schemas coerce string amounts to `bigint`. Contracts expose `amountMinor: string`.

---

## ADR-004: Razorpay for funding, Route for settlement, RazorpayX for payouts

**Status:** accepted, live activation blocked

**Context.** The reference platform routes payouts through Whop and does not custody creator funds. CLIPX needs the same posture.

**Decision.** Build against Razorpay Orders and Checkout for brand funding, Razorpay Route for marketplace settlement, and RazorpayX for creator payouts. Ship a deterministic sandbox adapter that runs without network access. Live keys are refused unless `ALLOW_LIVE_PAYMENTS=1` and a preflight passes.

**Consequence.** Live money is blocked until the entity, KYC, marketplace approval, and RazorpayX activation exist. The software must show that refusal, not fake success.

---

## ADR-005: Black and gold brand, white and gold light theme

**Status:** accepted, supersedes the emerald palette in the original brief (§7)

**Context.** The client supplied a black and glossy gold image as the brand direction and asked for a white and gold light variant.

**Decision.** Light theme: white page, gold accent, near-black text. Dark theme: near-black page, gold accent. Gold is a fill and border color. Gold text on white uses `#8A6A1F` to pass WCAG AA.

**Consequence.** The emerald token set in the brief is retired. All four payout-model colors stay distinct from gold: CPM blue, retainer gold, per-post green, pool purple.

---

## ADR-006: Manual verification path ships before social credentials

**Status:** accepted

**Context.** YouTube and Meta credentials are not available. Waiting blocks the core loop.

**Decision.** Implement the `SocialPlatformAdapter` interface, a `YouTubeAdapter` written against the official API contract but disabled, and a `MANUAL_VERIFICATION` path with admin evidence review. Manual metrics carry `verification_source = MANUAL` and never mix with API snapshots in analytics.

**Consequence.** The pilot can close the loop. Automated verification turns on with a flag once credentials exist.

---

## ADR-007: Rule versioning is immutable

**Status:** accepted

**Decision.** Publishing a campaign freezes a `campaign_rule_versions` row. Submissions reference the rule version they accepted. Fee changes and reward-rate changes create new versions and apply prospectively.

**Consequence.** Every reward calculation records `rule_version_id` and `calculation_version`. Historical payouts remain explainable.

---

## ADR-008: No Docker on the development machine

**Status:** accepted, environment constraint

**Context.** Docker and Homebrew are absent, and `sudo` requires a password this session does not have.

**Decision.** Local development uses `embedded-postgres` (real PostgreSQL binaries, no root). Redis is not available in this environment, so the pilot worker consumes the PostgreSQL transactional outbox. `docker-compose.yml` stays in the repo as the documented path for machines with Docker and Redis.

**Consequence.** Testcontainers and BullMQ cannot run here. The test plan documents the substitution. CI uses service containers, and the production topology keeps BullMQ on Redis behind the same job contracts.

---

## ADR-009: Docs carry verification metadata

**Status:** accepted

**Decision.** Every doc has front matter with `status` and `verified_against` (a commit SHA or the source paths it was checked against). A doc that describes unbuilt behavior says so.

**Consequence.** Drift is visible instead of silent.

---

## ADR-010: Phase gates require working vertical slices

**Status:** accepted

**Decision.** A feature counts as complete only when UI, API, persistence, authorization, validation, error handling, and tests exist. `DEVELOPMENT_PROGRESS.md` tracks this per feature ID.

**Consequence.** The feature matrix, not the route list, drives completion claims.

---

## ADR-011: Payout release is a separate maker-checker action

**Status:** accepted

**Context.** Settlement and release were previously one operator action. Moving pending earnings to available is a financial state change and an insider-risk point.

**Decision.** Settlement posts an `ALLOCATION` journal into creator pending earnings (account `2100`) and sets the round `POSTED`. Release requires the `payout:release` permission and an actor different from the one recorded in the `PAYOUT_ROUND_POSTED` audit event. Finance and platform admins hold `payout:release`; the poster cannot release their own round. The API returns `MAKER_CHECKER_REQUIRED`.

**Consequence.** The seed leaves one round `POSTED` so the two-operator path is demonstrable. The admin console shows “Awaiting second operator” to the poster and a release action to a different qualified operator.
