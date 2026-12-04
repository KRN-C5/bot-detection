# Zesk Stage 2: decisions, dependencies and open questions

Written 1 Dec 2026. Two briefs arrived together (a Phase 2 implementation brief and a Stage 2
specification brief). The owner's instruction was to do both; where they disagree, the choices below apply.

## 1. Decisions

| # | Decision | Alternatives | Why |
|---|---|---|---|
| 1 | Zesk red is the only accent in the signed-in product, on neutral white or black surfaces | Indigo and periwinkle (the Stage 2 brief, and the first pass) | Owner's choice on 1 Dec 2026. Red is restricted to the primary action and the current selection so it stays a signal |
| 2 | Errors use a separate brick-red danger pair with an icon and text; focus rings are ink or white | Reuse brand red for errors | With a red brand, red errors and red focus would be indistinguishable from actions |
| 3 | Public pages stay light only, in red, cream and ivory | Dark variant of the landing page | Both briefs keep the cream identity; a dark landing page would need new photography treatment |
| 4 | Public site is brand-first: `/` speaks to brands, creators and agencies get `/creators` and `/agencies` | One page with three audiences | The Phase 2 brief asks for separate entry points; the current page mixes them |
| 5 | No motion library; scroll scenes stay on the existing `ScrollScene` primitive | GSAP ScrollTrigger, Motion | Three scenes do not justify the weight, and the CSS-variable approach reverses for free |
| 6 | The pay-per-view explainer uses Three.js, loaded on demand, with a static SVG fallback | SVG or canvas 2D only | The brief asks for Three.js. Loading it only near the section keeps it out of first load |
| 7 | Analytics is deterministic: totals, breakdowns and rule-based insights | Predictive scoring | The data is one manual view count per submission. Anything cleverer would be invented |
| 8 | Metrics with no source render "Not available" with the reason | Show 0, or hide the metric | A zero would be a false statement; hiding it removes the cue that an integration is missing |
| 9 | Demo and call requests are stored in a new `Inquiry` table through a public, rate-limited, idempotent endpoint | Email only, or a third-party form | The brief requires server validation, duplicate protection and a saved confirmation |
| 10 | A meeting is never shown as booked; the form confirms that the request was saved | Show a calendar | No scheduling integration exists in the repository |
| 11 | Workspace pages keep their logic and API calls; Phase 2 adds pages and endpoints rather than rewriting existing ones | Rewrite the workspaces | Existing flows pass their tests; additive change limits regression risk |
| 12 | Product navigation follows the signed-in role | Navigation per page | Already built in the first pass; avoids the sidebar changing under the user |

## 2. Conflicts between the brief and the code that need the owner

| Topic | The brief says | The code does | Handling until decided |
|---|---|---|---|
| Creator fee | Creators receive 100% of the approved reward | `CREATOR_SERVICE_FEE_BPS = 500` in `packages/reward-engine/src/cpm.ts`: 5% is deducted at settlement, and financial tests assert it | Not changed. Public pricing copy states the rule the code applies. Changing it alters ledger postings and settled history rules, so it needs an explicit go-ahead |
| Platform fee base | 10% platform fee | 10% of the reward budget, added on top at funding (`routes/campaigns.ts`) | Matches the brief's proposed base. Kept |
| Fee constants | n/a | `FEES` in `packages/config` and the seeded `platform_settings` rows are never read; live values are hard-coded in two places | Flagged. Should be one source before any fee change |
| Larger-campaign pricing | "Verify against existing terms" | No threshold or tier exists anywhere | Not introduced |
| Reward models | Per-view, fixed, volume, retainer | Only CPM is accepted by the create schema and implemented in settlement | Public copy describes pay per 1,000 verified views only |
| Campaign types | Clipping and organic UGC behave differently | `contentType` is stored and filterable but has no effect on rules or review | Explained on public pages as two kinds of brief. Type-specific rules are future work |
| Live Bot Detection | A working system | `FraudCase` and hold journals exist; nothing creates cases or holds. Verification is a reviewer recording a view count with evidence | Public copy describes what exists: manual verification with evidence and a hold path. It does not claim automated detection |
| Rules Checker | Automated per-rule results | URL, platform and duplicate checks only. Required hashtags and mentions are stored but not checked. No table for results | To build (section 3). Until then public copy says which checks are automatic and which are reviewed by a person |
| Agencies | Client switcher with scoped access | `AGENCY` org type, `AgencyClient` and agency roles exist; no route uses them and the flag is off | To build. The agency page explains the model and takes demo requests |
| Team roles | Shown to brands | Role keys and permissions exist; no invite or member routes | Described as roles that exist; inviting is future work |

## 3. Backend work Phase 2 needs, in dependency order

| # | Work | Touches |
|---|---|---|
| 1 | `Inquiry` model, `POST /inquiries` (public, validated, idempotent), admin list | schema, contracts, api, test |
| 2 | Rules Checker: `SubmissionRuleResult` rows per rule and rule version (URL, platform, duplicate, campaign window, hashtags and mentions against the submitted caption, else manual) and a read endpoint | schema, api, integrations, test |
| 3 | Campaign lifecycle routes: update draft, pause, resume, end, archive, with an explicit transition table and audit rows | api, contracts, test |
| 4 | Submission drafts and resubmission (new version linked to the rejected one; the unique post constraint must allow it) | schema, api |
| 5 | Reported versus eligible views: a second snapshot metric and a traffic check that can open a `FraudCase` and post a hold | schema, api, worker |
| 6 | `GET /brand/analytics` and `GET /creator/analytics` | api, contracts |
| 7 | Agency scoping: allow `AGENCY` workspaces on campaign and brand routes through `AgencyClient`, with an active client in the session | auth, api, test |
| 8 | Profile, team and settings routes; support threads | schema, api |
| 9 | Fix `handlePayoutRelease` in the worker (it only acts on CLOSED rounds, so it never acts) | worker |
| 10 | Permissions are the union of roles across all of a user's workspaces (`packages/auth/src/session.ts`); scope them to the active workspace before agencies ship | auth |

## 4. Provider dependencies

- View counts: no platform API is connected. Automated ingestion needs YouTube, Instagram and TikTok
  credentials and review of each platform's terms. Until then views are entered by a reviewer.
- Payments and payouts: Razorpay sandbox adapter only. Live money stays off behind `ALLOW_LIVE_PAYMENTS`.
- Scheduling: none. Booking confirmation needs a provider (Cal.com, Calendly or Google Calendar).
- Email: SES is configured in `.env.example` but unused in the paths inspected.

## 5. Constraints

- Not a git repository; changes are tracked only by the backup taken before the first pass.
- The development machine ran out of memory once with Postgres, the API and the web server running.
- Local Postgres on Windows defaults to WIN1252; the database must be created as UTF8.
- Next.js 16 with Turbopack: importing a stylesheet with `layer()` failed to resolve; layers are
  declared inside the file instead.
- Mobbin references could not be read without an account.
