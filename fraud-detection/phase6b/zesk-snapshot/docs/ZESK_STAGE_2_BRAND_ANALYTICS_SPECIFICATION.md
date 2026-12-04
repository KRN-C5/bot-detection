# Zesk Stage 2: brand analytics specification

Written 1 Dec 2026 against the schema in `packages/database/prisma/schema.prisma` and the routes in
`apps/api/src/routes`. Route: `/brand/analytics` (new). Visual rules: the design specification.

## 1. What the data can support today

| Need | Source today | Status |
|---|---|---|
| Campaign budget, allocated, reserved | `Campaign.rewardBudgetMinor`, `allocatedMinor`, `reservedMinor` | available |
| Platform fee paid | `PaymentQuote` and the funding journal (account 3000) | available |
| Submissions and review outcome | `Submission.reviewStatus`, `SubmissionReview` (decision, reason, reviewer, time) | available |
| Views per submission | `SubmissionMetricSnapshot` (`metricName = "views"`), written only by admin manual verification, one snapshot per submission | available as a single point, not a series |
| Eligible views, gross, fee, net per submission | `RewardCalculation` (written at settlement) | available after settlement |
| Reward state | `Earning.status`, `PayoutRound.status` | available |
| Creators per campaign | `CampaignMember` | available |
| Platform of each post | `Submission.platform` | available |
| Reported views distinct from eligible views | none | needs a second metric or field |
| Likes, comments, shares | none | needs a provider integration |
| Traffic verdict per submission | `FraudCase` exists but nothing writes it | needs the traffic check service |
| Time series of views | none (one manual snapshot) | needs scheduled snapshots |
| Analytics API | `/brand/dashboard` returns totals only | needs `/brand/analytics` |

Consequence: the first release reports totals and per-campaign, per-creator and per-platform
breakdowns exactly. Trends over time are drawn from event dates that exist (submission date, review
date, settlement date) and the views trend is offered only once more than one snapshot per
submission exists.

## 2. Information architecture

```
Analytics
  Header            title, reporting period, campaign filter, platform filter, export
  Freshness line    "Views last verified 1 Dec 2026, 14:20. Verified manually."
  Overview          5 figures with period comparison
  Trend             one chart, metric switch
  Campaigns         table, sortable, row opens the campaign
  Compare           up to 3 campaigns side by side
  Creators          table
  Platforms         bar breakdown
  Budget            utilisation and reward obligations
  Review            queue age and outcomes
  Insights          up to 3 rule-based notes
```

Order follows the questions a brand asks: is it working, which campaign, who, where, what am I
committed to pay, what is waiting on me.

## 3. Areas

Each area: purpose, question, layout, data, interactions, states, drill-down, themes, small screens.
Themes follow the token table; only exceptions are noted. Every area has the four states from the
design specification (loading skeleton, empty for the period, unavailable with reason, error with Retry).

### 3.1 Header and reporting period
- Question: what am I looking at?
- Layout: page title left; segmented period control (7 days, 30 days, 90 days, All time) and the
  Filters button right. Under 768px the period control scrolls horizontally and Filters is an icon button.
- Period is in the workspace's time zone; a period is `[start 00:00, end 23:59:59]` inclusive. Default 30 days.
- State lives in the URL (`?period=30d&campaign=...&platform=...`).

### 3.2 Filters
- Campaign (multi-select, the workspace's campaigns), platform (the five `SocialPlatform` values).
- In the side panel; applied filters appear as removable chips under the header.
- A filter that would return nothing is still selectable; the page then shows the empty state.

### 3.3 Overview
- Question: is the programme working?
- Five figures in one row (wraps 2 by 3 under 768px), each with label, value, comparison to the
  previous period of equal length, and an info button giving the definition.

| Figure | Definition |
|---|---|
| Verified views | Sum of `eligibleViews` from `RewardCalculation` for submissions approved in the period; before settlement, the latest `views` snapshot of approved submissions, labelled "provisional" |
| Approved submissions | Count of submissions whose latest `SubmissionReview.decision` is APPROVE with `createdAt` in the period |
| Rewards allocated | Sum of `RewardCalculation.grossMinor` created in the period |
| Cost per 1,000 verified views | Section 4 |
| Budget used | Section 4 |

- Comparison shows the signed percentage with an arrow icon and the words "vs previous 30 days".
  With All time selected, no comparison is shown.
- Drill-down: each figure scrolls to the area that explains it.

### 3.4 Trend
- Question: how is it moving?
- One chart, full width, with a metric switch: Submissions (by `submittedAt`), Approvals (by review
  time), Rewards allocated (by calculation time). "Verified views" joins the switch when snapshot
  history exists; until then it is listed as unavailable with the reason.
- Bucket: day for 7 and 30 days, week for 90 days, month for All time. Empty buckets plot as zero
  for counts (a day with no submissions is a real zero).
- Bars for counts, one highlighted series in red when a single campaign is filtered.
- "View as table" toggle. Under 560px the chart keeps its height and shows every nth label.

### 3.5 Campaigns table
- Question: which campaign earns its budget?
- Columns: campaign, status, type, creators, submissions (approved / total), verified views, rewards
  allocated, cost per 1,000 verified views, budget used (bar plus percent), closes.
- Sortable on every numeric column; default sort rewards allocated, descending. Row opens the campaign.
- Under 768px: each campaign is a list item showing name, status, verified views, budget used, with
  the rest behind "More".

### 3.6 Compare
- Question: how do two or three campaigns differ?
- Select up to three rows in the table, then Compare. A panel shows the same metrics in columns with
  the best value in each row marked by a check icon and the word "Highest" or "Lowest cost".
- Rates and campaign length are shown so unlike campaigns are not misread.

### 3.7 Creators
- Question: who is delivering?
- Columns: creator, campaigns joined, submissions (approved / total), approval rate, verified views,
  rewards allocated. Default sort verified views. Approval rate is hidden for creators with fewer
  than 3 decided submissions and shows "Too few to rate".

### 3.8 Platforms
- Horizontal bars per platform: approved submissions and verified views. Platforms with no
  submissions are omitted, with a note of which platforms the filtered campaigns accept.

### 3.9 Budget and reward obligations
- Question: what have I committed, and what is left?
- A single stacked bar per campaign and for the total: Paid, Allocated and awaiting payout,
  Reserved, Remaining. Below it a four-line statement with amounts. Definitions in section 4.
- Platform fee is shown as its own line, never inside the reward figures.

### 3.10 Review performance
- Question: what is waiting on me, and how fast do I decide?
- Awaiting review now (count, oldest age), decided in the period (approved, rejected), median time
  to decision, top rejection reasons from `SubmissionReview.reasonCode`.
- Drill-down to the review queue filtered accordingly.

### 3.11 Insights
Section 5.

### 3.12 Freshness and quality
- One line under the header with the latest `observedAt` among the snapshots in scope and the
  verification source (manual or API). When any submission in scope has no successful snapshot, a
  second line states how many and links to them.
- Provisional values carry the word "provisional" next to the number.

### 3.13 Export and drill-down
- Export downloads the campaigns table and the creators table as CSV for the current period and
  filters. Amounts are exported in rupees with two decimals and in paise as integers.
- Every table row and every figure links to the screen that holds its detail.

### 3.14 Small screens
- Order is unchanged. Tables become lists. The compare panel becomes a swipeable set of cards, one
  campaign per card, with the metric names repeated on each.

## 4. Calculations

All money is integer paise. Ratios are computed in integers and rounded half up for display only.

| Metric | Formula | Window | Zero or missing |
|---|---|---|---|
| Approval rate | approved ÷ (approved + rejected), by latest decision | decisions made in the period | no decisions: "No decisions yet". Pending and withdrawn are excluded from the denominator |
| Budget used | (`allocatedMinor` + `reservedMinor`) ÷ `rewardBudgetMinor` | current state, not period-bound | budget 0: "No budget set" |
| Remaining budget | `rewardBudgetMinor` − `allocatedMinor` − `reservedMinor` | current | floor at 0 |
| Cost per 1,000 verified views | Σ gross reward ÷ Σ eligible views × 1,000, over settled submissions only | calculations created in the period | 0 views: "Not available yet". The platform fee is excluded and stated as excluded |
| Effective cost per 1,000 including fee | (Σ gross + platform fee attributable) ÷ Σ eligible views × 1,000, fee attributed pro rata to allocated share of budget | as above | shown only in the budget area, labelled |
| Period comparison | (current − previous) ÷ previous | previous period of equal length ending the day before the current one starts | previous = 0 and current > 0: "New this period"; both 0: no comparison shown |
| Rewards allocated | Σ `RewardCalculation.grossMinor` | by calculation time | none: ₹0.00 (a real zero) |
| Awaiting payout | Σ gross of calculations whose payout round is POSTED and not released | current | |
| Paid | Σ gross of calculations whose round is released | current | |
| Median time to decision | median of (first decision time − `submittedAt`) | decisions made in the period | fewer than 3 decisions: "Too few to measure" |
| Engagement rate | not computed | | "Not available: Zesk does not receive likes, comments or shares" |

Rules that prevent double counting:

- A submission's views are counted once, from `RewardCalculation.eligibleViews` when it exists, else
  from its latest successful snapshot. Never the sum of snapshots.
- Rewards are counted from `RewardCalculation`, never from both it and `Earning`.
- Brand spend is gross reward plus platform fee. The creator service fee is taken out of the gross
  reward on the creator's side and is not added to brand spend.
- Paid, awaiting payout, reserved and remaining are mutually exclusive and sum to the budget.

## 5. Insights

Deterministic rules, evaluated on the server with the same query results as the page. At most three
are shown, in the order below. Each renders: observation, evidence, rule, why it matters, action.

| Rule | Fires when | Action |
|---|---|---|
| Review backlog | Any submission has waited more than 48 hours (`REVIEW_DEADLINE_HOURS`) | Open the review queue |
| Budget nearly used | Budget used is 85% or more on an active campaign | Open the campaign's spend tab |
| No submissions | An active campaign is more than 7 days old with members but no submissions | Open the campaign brief |
| Low approval | Approval rate under 50% with at least 5 decisions on one campaign; evidence lists the top rejection reason | Open the campaign rules |
| Closing soon | A campaign closes within 3 days with remaining budget above 50% | Open the campaign |

No model or learned scoring is used. If no rule fires, the area says "Nothing needs attention" and
names the rules that were checked.

## 6. API

`GET /api/v1/brand/analytics?period=7d|30d|90d|all&campaignId=&platform=` (permission
`campaign:read`, active workspace must own every campaign in scope). Response: `period` (start, end,
previous start and end), `freshness`, `overview`, `trend` (per metric), `campaigns`, `creators`,
`platforms`, `budget`, `review`, `insights`, and `unavailable` (list of metric keys with reasons).
Amounts are strings of paise. A metric that cannot be computed is `null` with an entry in
`unavailable`; it is never 0.

## 7. Acceptance criteria

1. Every number on the page can be reproduced from the tables named in section 1 with the formula in section 4.
2. With the seed data, totals on Analytics equal the totals on the brand overview and the admin ledger for the same campaigns.
3. Paid + awaiting payout + reserved + remaining equals the reward budget for every campaign.
4. No metric renders as 0 when its source is missing; it renders its unavailable reason.
5. Changing period or filters updates the URL, and reloading restores the same view.
6. A brand member cannot read another workspace's analytics by passing its campaign id (403).
7. Each chart has a text summary and a table view. Status and comparisons are readable without colour.
8. The page is usable at 390px without horizontal scrolling.
