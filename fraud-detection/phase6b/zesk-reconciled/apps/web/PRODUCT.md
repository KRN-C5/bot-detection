# Zesk: product context

Written from the owner's redesign brief (1 Dec 2026) and `AGENT.md`, not from an interview.
Correct anything here that is wrong; it is the product truth later design work reads first.

## What it is

Zesk is a creator rewards marketplace for the Indian market. Brands fund short-form video
campaigns. Creators and clippers join a campaign, publish on their own channel, submit the post
link, and are paid a set rate per thousand verified views. Brand line: "Anyone can create. Anyone
can earn."

The codebase still carries the earlier working name CLIPX in package names, cookies and seed data.

## Who uses it

- Visitors deciding whether to trust it (landing page).
- Creators and clippers: find a campaign, understand the payout, submit, track status and money.
- Brands and campaign owners: create and fund campaigns, review submissions, watch spend.
- Platform and finance admins: approve campaigns, record verification, settle and release payouts.

## Current state (must stay honest in the UI)

- Sandbox pilot. No real money moves. Demo data is labelled "Demo".
- Views are verified manually by a reviewer who records evidence. Platform APIs are not connected.
- Rules are frozen per campaign version when a creator joins.
- 5% creator service fee at settlement, 10% brand platform fee. Amounts are integer paise, in INR.
- Payout release needs a second operator (maker-checker).

## Never claim

Guaranteed views or earnings, instant payouts, automated bot or audience scoring, testimonials,
customer logos or statistics that the system does not produce.

## Surfaces and modes

| Surface | Routes | Mode | Visual system |
|---|---|---|---|
| Landing | `/` | Persuade | Zesk brand: red, cream, ivory, ink. Light only |
| Auth | `/login`, `/register` | Operate | Neutral product theme with one red brand panel |
| Marketplace | `/discover`, `/campaigns/[slug]` | Operate | Neutral light / dark |
| Workspaces | `/app/*`, `/brand/*`, `/admin` | Operate | Neutral light / dark |

The red brand palette does not enter product surfaces. Only the wordmark keeps its red there.
