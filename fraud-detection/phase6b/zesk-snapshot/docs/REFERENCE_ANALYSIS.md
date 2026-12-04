---
status: draft
verified_against: none
owner: design
---

# Reference Analysis

Reference platform: contentrewards.com. Analysis date: 2026-11-27.

## 1. Evidence classes

| Class | Meaning |
|---|---|
| `observed` | Fetched from the live public site during this analysis |
| `documented` | Stated in the supplied design specification |
| `inferred` | Deduced from public structure, not seen |
| `enhancement` | CLIPX decision with no reference equivalent |
| `unverified` | Claimed but not checkable here |

## 2. Limitations, stated plainly

1. **No screen recording was supplied.** The brief asks for frame-level analysis. That cannot be done. No timestamped inventory is possible.
2. **No pixel measurements.** Header height, sidebar width, card dimensions, radii, and shadow values in the supplied spec are the spec author's estimates. I did not measure them from video frames.
3. **Authenticated screens were not inspected.** `/c/discover`, creator dashboard, brand app, and admin are behind auth. Their descriptions come from the supplied spec, marked `documented`.
4. **Brand assets are not reusable.** Logos, photography, copy, and the brand kit belong to Content Rewards Inc.
5. **Public pages were fetched as markdown.** Layout, motion, and responsive behavior were not observed.

## 3. Observed public pages

| ID | Page | Element | Observation | Class |
|---|---|---|---|---|
| R-001 | `/` | Announcement bar | "Are you a creator? Click Here to Start Earning", links to `/c/get-started/enter` | observed |
| R-002 | `/` | Hero headline | "The Marketplace for Virality" | observed |
| R-003 | `/` | Hero subhead | "Businesses launch campaigns. Creators post. Payouts happen automatically." | observed |
| R-004 | `/` | Hero CTA | "Get started for free" | observed |
| R-005 | `/` | Brand wall | CapCut, Netflix, Coinbase, DoorDash, eBay, Gymshark | observed |
| R-006 | `/` | Bento, Review | "Leave timestamped feedback and approve work in seconds", comment at 00:21 | observed |
| R-007 | `/` | Bento, Flexible | CPM, retainer, per-post, pool; public, application-only, private | observed |
| R-008 | `/` | Bento, Bot detection | Fraud score, verified views, demographics, creator trust | observed |
| R-009 | `/` | Bento, Teams | Member, Admin, Moderator roles | observed |
| R-010 | `/` | Section | "Run Clipping and UGC campaigns for your brand" | observed |
| R-011 | `/creators` | Hero | "Get paid to clip videos and create content" | observed |
| R-012 | `/creators` | Tabs | Discover, Post, Earn | observed |
| R-013 | `/creators` | Campaign cards | Brand, age, title, `$55/$1.7K` budget, creator count, `$1/1K` rate | observed |
| R-014 | `/creators` | Card fields | 16:9 thumbnail, rate pill, platform icons, progress bar | documented |
| R-015 | `/creators` | Brand wall | CapCut, Netflix, Higgsfield, Coinbase, M&M's, DoorDash, F1, eBay | observed |
| R-016 | `/pricing` | Fee | 10% platform fee on approved work | observed |
| R-017 | `/pricing` | Verified tier | 8% fee, $1,000 minimum, no subscription | observed |
| R-018 | `/pricing` | Processor fees | Charged at checkout, method dependent | observed |
| R-019 | `/pricing` | Creator fee | No creator fee on per-post and retainer campaigns at $5,000+ | observed |
| R-020 | `/pricing` | CTA facts | 200 agencies, 3M+ creators, 24/7 support, real-time analytics | observed |
| R-021 | footer | Operator | Content Rewards Inc., independent of Whop | observed |
| R-022 | footer | Payouts | Whop processes payouts | observed |
| R-023 | footer | Links | Creators, Agencies, Brand Kit, Pricing, About, Guides, Privacy, Terms, Copyright | observed |
| R-024 | `/c/discover` | Marketplace | Requires auth; not inspected | unverified |

## 4. Documented but not observed

From the supplied design specification. Treat as design intent, not evidence.

| ID | Area | Claim | Class |
|---|---|---|---|
| D-001 | Creator app | Dark shell, sidebar groups Discover, My work, Account | documented |
| D-002 | Creator app | Home shows lifetime earned, four stat tiles, active campaigns | documented |
| D-003 | Creator app | Discover has featured carousel, themed rails, all-campaigns grid, AI search bar | documented |
| D-004 | Creator app | Submissions tabs: Clips, Retainer; Approved, Pending, Rejected, Deleted | documented |
| D-005 | Creator app | Earnings timeline: Queued, Arriving, Received | documented |
| D-006 | Creator app | Analytics filters by platform, range, metric, cumulative or daily | documented |
| D-007 | Brand app | Campaign tabs: Details, Submissions, Analytics, Finance, Creators | documented |
| D-008 | Brand app | Review card: video, stats, content check, approve or reject | documented |
| D-009 | Brand app | Creators grid with paid views, spend, approvals | documented |
| D-010 | Marketing | Bento, three-step, verification layers, orbit visual, testimonial | documented |
| D-011 | Marketing | Agencies page with verification checklist and analytics preview | documented |
| D-012 | Marketing | Brand kit page with logo, color, gradient, do and don't | documented |

## 5. Reference behaviors worth matching

These are structural patterns, not assets. CLIPX adopts the pattern and writes its own copy.

1. One accent color for action, status colors reserved for meaning.
2. Dense campaign cards with budget progress and rate pill.
3. Four payout models visible as a first-class choice.
4. Review screen built around evidence, not a bare list.
5. Fee clarity at pricing, with a verified tier discount.
6. Creator app as a workspace, not a marketing page.

## 6. Deliberate departures

| Area | Reference | CLIPX | Reason |
|---|---|---|---|
| Palette | Orange on white | Black and gold, white and gold light | Client direction, avoids copying |
| Market | USD, global | INR, India | Brief |
| Payouts | Whop | Razorpay Route and RazorpayX | India fit, provider control |
| Verification | Platform data plus bot checks | Adapter interface plus manual path | No credentials yet |
| Fees | 10% brand, 0% creator above threshold | 10% brand, 5% creator, both configurable | Brief defaults, needs approval |

## 7. Legal position

CLIPX does not copy the reference's code, copy, imagery, or brand marks. Structural similarity in marketplace patterns is expected in the category. The name, logo, illustrations, and copy are original. Fonts are licensed through Google Fonts.

## 8. Open verification work

1. Obtain the screen recording, then build the timestamped inventory the brief requests.
2. Capture the authenticated creator and brand apps if access is granted.
3. Measure header, sidebar, card, and type sizes from real screenshots.
4. Run a responsive capture pass at 320, 375, 390, 768, 1024, 1440.
5. Confirm which reference metrics are publicly documented and which are marketing claims.
