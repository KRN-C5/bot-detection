# Phase 1 · The campaign brief

**Design decision for approval.** Make the campaign brief the thread connecting discovery, creation and payment. A creator who opens a skate campaign should recognize its cover on the detail page, then find its title, agreed rate and review status in their workspace. A brand reviewer should see the same terms beside the submitted post.


## Three surfaces

| Mode | Composition | Primary action |
|---|---|---|
| Story | One creator at work, one promise, one interactive payout example. The brand perspective swaps the image, brief and destination. | Find a campaign |
| Browse | Wide featured cover, shelves supported by real data, then a regular grid. Keep rates on the same baseline across cards. | Open a brief |
| Work | Compact navigation, a clear queue or balance, then a dated activity list. Reserve imagery for identifying a campaign or reviewing a post. | Submit work, act on review, or inspect payout status according to the screen |

Avoid neon dashboard chrome, decorative red washes, anonymous testimonials, fake live counters, and hover-only financial terms. Show proof only when permission and verifiable records exist. Keep pilot disclosures beside reward and withdrawal actions.

## Proposed token contract

| Role | Light / dark starting values or rule |
|---|---|
| Canvas, raised, sunken | #F7F6F3 / #151618, #FFFFFF / #202124, #EEEDE9 / #101113 |
| Primary, muted, subtle text | #18191B / #F5F4F0, #505258 / #C2C3C7, #62656B / #ABAEB5. Use body-text contrast for captions containing rules or money. |
| Border, strong border | #D6D6D3 / #393B40, #76797E / #85888F. Use strong borders on controls requiring a visible outline. |
| Primary action | #B32620 with white text in light mode. #FF8C82 with #201010 text in dark mode. Derive hover and pressed tokens per theme and verify all states. |
| Focus, status | A two-layer focus ring survives photos and solid surfaces. Give success, warning, danger and info distinct text, background and icon tokens. Label each state in words. |
| Typography | Self-host Archivo for UI and headlines. Reserve italic Newsreader for a named speaker. Use tabular numbers for rates, dates and balances. Sizes in px: display 56–96, h1 40–64, h2 28–40, h3 20–24, body 16, small 14, caption 12. |
| Space and shape | 4px grid. Controls 8px radius, cards 12px, covers 20px. Reading width 680px, marketing 1200px, app 1280px. Allow content to reflow at 480, 768, 1024, 1280 and 1536px. |

Map existing paper, ink and gold utilities to semantic tokens during migration. Derive component tokens such as button fill and selected-tab text from semantic roles. Exercise every pair in the gallery before adopting it across routes. Keep the cookie-backed first paint and add a System preference alongside Light and Dark.

## Proposed information architecture

Existing public, creator, brand and admin routes anchor the map. Grouped destinations include planned screens. Confirm data availability before exposing a link.

```mermaid
flowchart TD
    Landing[Public home] --> Discover
    Landing --> Info[Creators, brands, fees, trust, help and legal]
    Discover --> Brief[Campaign detail]
    Brief --> Join[Accept versioned terms]
    Join --> Submit[Submit a post]
    Submit --> Submissions[Creator submissions and review history]
    Creator[Creator home] --> Submissions
    Creator --> Wallet[Earnings, wallet and payout history]
    Creator --> Profile[Profile, verification and notifications]
    Brand[Brand home] --> Builder[Create campaign]
    Brand --> Queue[Review queue and evidence]
    Brand --> Report[Spend, roster, reports and billing]
    Queue --> Submissions
    Admin[Internal admin] --> Ops[Moderation, campaign approval, payout ops and audit log]
```

## Wireframes

| Screen | 360px reading order | 1440px layout |
|---|---|---|
| Home | Audience switch, headline, Find a campaign, cover, estimator, open briefs, process, proof and FAQ | Headline beside cover. Place estimator beneath the promise. A horizontal brief shelf leads into Discover. |
| Discover | Search, active filters, featured brief, shelf, results. Show applied chips above results after filtering. | Navigation rail, search and sort, featured cover, shelves and aligned grid. Retain filter URL and scroll on return. |
| Brief | Cover, publisher, rate, eligibility, deadline, estimator, versioned rules and submission requirements. Sticky action opens terms. | Cover and examples on left. Sticky right panel groups terms, estimate and Join. Focus returns to Join when terms close. |
| Submissions and wallet | Latest status and reason first. Place next action directly below. Show available balance before pending and held amounts. | Filterable submissions list with detail panel. Wallet separates balance, withdrawal history and payout account. |
| Brand review | Post preview, accepted rules, evidence, approve or request changes with reason | Queue on left, evidence and rules side by side. Keyboard actions operate only when the review panel has focus. |

## Motion storyboard

1. **Understand the rate.** A labelled range input changes verified views and a tabular rupee estimate together. At ₹90 per 1,000 views, 2,50,000 eligible views give ₹22,500 before caps. Show the tracking period, minimum and applicable caps. Use the existing CPM rounding semantics. Keep the number visible to touch and keyboard users.
2. **Recognize the brief.** Carry the selected cover into its detail slot over 260–420ms. Clamp any sampled tint to a decorative layer behind the artwork. Show text on a solid surface. Unsupported browsers navigate immediately.
3. **Understand the process.** On desktop, three scroll positions reveal the accepted terms, submitted post and review outcome. On a phone or with reduced motion, present three ordinary sections in reading order.
4. **Know the action succeeded.** Preserve input until the server confirms the mutation. Announce the resulting status once. Use a 160ms icon change. Withdrawal amounts and approvals always follow server state.

Use 90ms press, 160ms feedback, 260ms panel and 420ms continuity tokens. Reserve 700ms for the optional hero entrance. Keep controls usable from first paint.

## Measurement and risks

| Question | Measure | Baseline and decision rule |
|---|---|---|
| Can creators choose and finish a brief? | Per campaign, count distinct eligible creators who view, join and submit. Separately measure time from first brief view to successful submission. | Baseline unavailable. Establish a pilot cohort before rollout. Investigate drop-off alongside rule comprehension. |
| Can creators find their money? | In a task study, ask creators to identify available funds and explain one pending payout. Record correct answers and time. | Unmeasured. Any confusion between estimated and available money blocks wallet sign-off. |
| Can brands review confidently? | Measure submission-to-decision time and rejection reasons visible to creators. Monitor reversed decisions alongside speed. | Unmeasured. Compare like campaign types and review volumes. |
| Does visual polish slow discovery? | Compare cold route traces and field vitals by route, viewport and network class. | Apply budgets in the audit. Remove costly effects before relaxing a budget. |

Exclude internal and demo traffic from production conversion metrics. Keep account identifiers, submitted URLs and payout details out of analytics payloads. A sandbox balance must never support a paid-out marketing claim.

## Scope and sequence

Foundation comes first. Validate shared tokens, theme selection, readable status, buttons, form errors, focus and loading states in the existing Storybook and planned component gallery. Start browser coverage with one card, one rules dialog and one failed balance fetch. Then apply the system to Browse, Work and Story in that order. Preserve auth, payments, schema and external API contracts. UPI, verified-payout claims and realtime money events require confirmed backend support before they appear in product copy.

| Tier 2 option | Benefit | Cost and recommendation |
|---|---|---|
| Explainable platform recommendations | Shorter path to an eligible brief | Medium. Revisit after measuring ordinary platform filters and catalog depth. |
| Brief preflight | Could reduce avoidable rejections | Medium to high. First test a deterministic checklist using existing rule fields. Consider AI only if residual errors justify it. |
| 3D hero, audio and haptics | More expressive feedback | GPU, payload, accessibility and QA cost. Defer pending a measurable improvement over photography and inline confirmation. |
| Reputation badges or streaks | Could aid roster selection | High fairness and moderation cost. Defer until criteria, appeals and creator benefit are defined. |

**Gate decision:** Approve the campaign brief as the design direction and authorize Phase 2 foundation work. Tier 2 features remain proposals for their own gate.
