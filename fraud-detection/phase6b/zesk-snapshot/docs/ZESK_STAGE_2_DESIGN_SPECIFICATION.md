# Zesk Stage 2: design specification

Status: specification for Phase 2. Written 1 Dec 2026 against the repository as it stands after the
first redesign pass (`docs/redesign/04-zesk-redesign.md`). Token values live in
`apps/web/src/app/styles/tokens.css`; this document is the rulebook for using them.

Companion documents: `ZESK_STAGE_2_BRAND_ANALYTICS_SPECIFICATION.md`,
`ZESK_STAGE_2_MOTION_SPECIFICATION.md`, `ZESK_STAGE_2_DECISIONS.md`.

## 1. Principles

| Principle | Landing and public pages | Signed-in product |
|---|---|---|
| Hierarchy | One idea per screen. The largest thing on screen is the thing being said | One priority per page: balance on Earnings, review queue on Brand overview, the chart on Analytics |
| Density | Low. 60 to 90 words per screen outside product panels | Medium to high. Tables and lists over cards. No card inside a card |
| Whitespace | Sections are 1 or 2 screens tall with equal left and right edges | 24px between groups, 12px inside a group, more space above a heading than below it |
| Type | Brand face for headings, large and tight | System or Inter for everything, 15 to 16px body, tabular numerals for money and counts |
| Colour | Red owns whole regions: hero, rewards, close | Red marks the primary action and the current selection, nothing else. Surfaces are neutral |
| Consistency | One button pair, one link style, one radius scale | One component per job (see section 5). No page-local variants |
| Feedback | Buttons press, links underline, covers zoom | Every action answers within 100ms: press state, then loading, then toast or inline result |
| Motion | Three authored scroll moments, no per-section fade-ins | Under 250ms, transform and opacity only, nothing on keyboard-triggered actions |
| Accessibility | WCAG 2.2 AA; all content readable with script and motion off | WCAG 2.2 AA; status is colour plus icon plus word; 44px targets |
| Responsive | Phones get flow layout, never the pinned desktop scenes | Tables become labelled lists under 768px; sidebar becomes a drawer under 1024px |
| Data transparency | No invented numbers, logos or quotes. Examples are labelled "Example" | Every metric names its source and freshness. Unavailable is shown as unavailable, never as zero |

## 2. Reference-derived decisions

From the three dashboard screenshots in `referr/` (payout review, submission review, creators):

| Seen in the reference | Decision for Zesk |
|---|---|
| Sidebar grouped under small plain labels (Overview, Manage, Brand) | Sidebar groups: Marketplace, Your work or Campaigns, Account |
| Workspace switcher pill at the top of the sidebar | Agency client switcher in the same position (section 6.4) |
| Pill tab group with a count beside each label (All 18, Pending 4) | `Tabs` with optional count; counts come from the same query as the list |
| Search field on its own row above the tabs, filter icon button at the far right | Search inline on list pages; all other filters in the side panel |
| Submission card: media left, stats and checks right, one decisive action at the bottom | Review card layout for the brand and admin queues (section 6.3) |
| Four small metric chips (views, likes, comments, shares) with icon and number | Metric chips only for values the API returns. Today that is views only |
| "Content check, 5 of 5 passed" with expandable groups | Rules Checker result list: one row per rule, pass, fail or manual, with reason |
| "Live bot detection: in the normal range" | Traffic check line, shown only once a traffic verdict exists for the submission |
| Creator rows as two-column cards with three figures each | Creator roster as a table on desktop, cards under 768px |
| Sticky footer bar with the campaign name and primary action | Sticky action bar on campaign review pages |

Not carried over: the source product's name, orange accent, gradient avatars, and any metric Zesk
does not collect (likes, comments, shares, audience country, engagement rate).

From the "Introducing Zesk" poster and the billboard photograph: red field with cream wordmark, the
tagline, heavy grotesque wordmark. Mobbin screens were not readable (see the redesign record); the
patterns taken from the companies' own sites are listed there.

## 3. Two visual systems

### 3.1 Landing and public marketing pages

Routes: `/`, `/creators`, `/agencies`, `/pricing`, `/book`. Wrapper class `.zesk-landing`. Light only.

| Token | Value | Use |
|---|---|---|
| `--z-red` | `#E50920` | hero field, feature sections, primary button, wordmark |
| `--z-crimson` | `#C90019` | hover, rate figures on light grounds |
| `--z-scarlet` | `#FF263D` | small signal dot only |
| `--z-cream` | `#F3F0E5` | page ground, wordmark on red |
| `--z-ivory` | `#FFFDF7` | raised surfaces, text on red |
| `--z-ink` | `#171717` | text, footer ground |
| `--z-sand` | `#E5E0D4` | hairlines |

Rules: on red, body text is ivory at full strength (4.7:1); tinted pinks are not used for text.
Red sections never sit next to each other; a cream or ivory section separates them. One red
section per two screens at most.

### 3.2 Signed-in product

Routes: everything under `apps/web/src/app/(product)`, plus `/login` and `/register`.

The owner chose Zesk red as the only accent in the product on 1 Dec 2026, replacing the indigo
proposed in the Stage 2 brief. Surfaces are pure neutrals so red reads as signal.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F7F7F7` | `#0A0A0B` | page |
| `--surface` | `#FFFFFF` | `#141415` | cards, sidebar, dialogs |
| `--surface-2` | `#F1F1F1` | `#1E1E20` | wells, hover, tab track |
| `--surface-3` | `#E7E7E7` | `#29292C` | pressed |
| `--text` | `#171717` | `#F5F5F5` | primary text |
| `--text-muted` | `#595959` | `#B4B4B4` | secondary text |
| `--text-subtle` | `#6B6B6B` | `#979797` | captions, placeholders |
| `--border` | `#E4E4E4` | `#2C2C2F` | hairlines |
| `--border-strong` | `#C6C6C6` | `#48484C` | inputs, outline buttons |
| `--accent` | `#E50920` | `#E50920` | primary button fill, progress fill, selected indicator |
| `--accent-hover` | `#C90019` | `#FF263D` | hover on accent fill |
| `--accent-text` | `#C90019` | `#FF6B78` | accent-coloured text and icons |
| `--accent-tint` | `#FDEAEC` | `#33141A` | active nav item, selected chip |
| `--on-accent` | `#FFFFFF` | `#FFFFFF` | text on accent fill (4.7:1) |
| `--focus-ring` | `#171717` | `#F5F5F5` | 2px focus outline, 2px offset |
| success | `#17663F` on `#E3F4EA` | `#8FE0B0` on `#15301F` | approved, available, paid |
| warning | `#7A4D0B` on `#FFF1D1` | `#FFD58A` on `#372B14` | pending, held |
| danger | `#8F1D14` on `#FBE6E2` | `#FFB4A8` on `#3D1D19` | rejected, failed |
| info | `#1F4F82` on `#E3EEFA` | `#A9D0FF` on `#172A40` | processing, verification |

Rules for red in the product:

1. Red fill: one primary button per view, the progress bar fill, the count bubble on a filter trigger.
2. Red text or tint: the active navigation item and the selected chip. Links are ink with an underline.
3. Red is never an error colour. Errors use the danger pair (a darker brick) with an icon and a message.
4. Focus rings are ink or white, not red, so focus is never mistaken for an error.
5. Charts use the neutral series first; red is the single highlighted series (section 5, Charts).
6. Destructive buttons are the danger fill with the verb spelled out ("Reject submission").

### 3.3 Theme switching

`html[data-theme]` from the `zesk-theme` cookie, set on the server so first paint is correct; the
device setting applies when no cookie exists. `ThemeSwitch` toggles in one click; no menu, no third
theme. Transitions are suspended for one frame during the switch.

## 4. Tokens

- Type families: UI `-apple-system, BlinkMacSystemFont, "Inter Variable", "Segoe UI", sans-serif`;
  brand `"Zesk Archivo"` (wordmark and public-page headings only).
- Product type scale: page title 26 to 34px/1.15/650; section title 18 to 22px/1.25/650; card title
  15 to 17px/1.3/600; body 15px/1.55/400; label 13px/1.4/600; caption 12px/1.4/500. Nothing under 12px.
- Public type scale: display `clamp(3rem, 1.4rem + 6.4vw, 6rem)`/0.94/780; section
  `clamp(2.1rem, 1.2rem + 2.6vw, 3.4rem)`/1.02/700; lead 17px/1.55; body 16px/1.55.
- Spacing: 4, 8, 12, 16, 24, 32, 48, 64, 96.
- Widths: product 76rem (88rem on Discover and Analytics); public 78rem; reading 42.5rem.
- Grid: product pages are a single column with a 12-column inner grid at 1024px and up; gutters 16px.
- Breakpoints: 480, 560, 768, 860, 900, 980, 1024, 1280.
- Radii: 6 (tags), 10 (inputs), 16 (cards), 20 (media), pill (buttons, chips, tabs).
- Borders: 1px `--border`; inputs and outline buttons `--border-strong`.
- Shadows: `--shadow-1` resting card (light only), `--shadow-2` hover, `--shadow-pop` overlays.
  Dark mode uses surface steps and hairlines instead of shadow.
- Layers: top bar 20, sidebar 30, overlays 50, toasts 100.
- Motion: see the motion specification.
- States, every interactive component: default, hover (pointer devices only), focus-visible (2px
  ring), active (scale 0.97 or `--surface-3`), selected, disabled (50% opacity, no pointer events),
  loading (spinner replaces the leading icon, label stays, width does not change), error.

## 5. Components

| Component | Specification |
|---|---|
| Button | Pill. Sizes 36, 44, 48px. Variants: primary (red fill), neutral (ink fill), outline, ghost, danger. Loading keeps the label. One primary per view |
| Input, select, textarea | 44px, 10px radius, visible label above, helper below, error below with `role="alert"` and `aria-invalid`. Focus: ink border plus ring. Never placeholder-only |
| Form | Grouped under plain headings. Inline validation on blur, full validation on submit, values kept on failure, first invalid field focused |
| Sidebar | 248px, 72px collapsed. Dedicated collapse button with `aria-expanded`. Collapsed items show a caption on hover and keyboard focus. Drawer under 1024px |
| Top bar | 60px, sticky. Pilot notice left; theme button and account right. Menu button under 1024px |
| Campaign card | Cover 16:10, then brand and platforms, title (2 lines max), type tag, offer, budget and deadline, availability. Whole card is one link. Lifts 2px on hover |
| Status badge | Tint plus text colour plus icon plus word. Mapped from server status, never free text |
| Table | Header row sticky under the top bar, 48px rows, numerals right-aligned and tabular, sortable headers are buttons with `aria-sort`, row action at the far right. Under 768px each row becomes a labelled list item |
| Search | Inline field with a leading icon and a clear button; debounced 200ms; submits to the URL |
| Filter panel | Right side panel, closed by default, focus trapped, Escape closes, focus returns to the trigger. Apply writes to the URL. Active filters appear as removable chips on the page |
| Date range | Preset segmented control (7 days, 30 days, 90 days, All time). Custom range is a later addition and needs two native date inputs, not a custom calendar |
| Tabs | Pill track; optional count; arrow keys move, Home and End jump; overflow scrolls horizontally with the active tab kept in view |
| Dropdown menu | Opens from its trigger corner, 160ms, Escape closes, arrow keys move. No animation when opened by keyboard |
| Tooltip | Text only, 500ms delay on hover, immediate on focus, never the only place information lives |
| Dialog | Centred, max 32rem, scale from 0.97. Used only when a decision must interrupt: approve, reject, withdraw, discard |
| Toast | Bottom right (bottom centre under 560px), 5s, `role="status"` or `alert`, dismiss button, at most 4 stacked |
| Chart | Section 5.1 |
| Skeleton | Shaped like the content it replaces; pulses opacity only |
| Empty state | Plain heading saying what is empty, one sentence on why, one action. Distinct from an error |
| Error state | What failed, whether data is safe, a Retry button. Inline for a panel, full page only when the route cannot render |
| Pagination | Cursor based: "Load more" on lists, previous and next with a range label on tables |
| Theme switch | One icon button, sun or moon, one click |

### 5.1 Charts

Library: Recharts (already installed). One chart frame component provides title, unit, optional
range label, legend, an accessible summary sentence, and a "View as table" toggle that renders the
same series as a data table.

- Series colours: first series `--text` at 70%, second `--text-subtle`, highlighted series
  `--accent`. Never more than three series on one chart. Status colours are not used as series colours.
- Axes: 12px `--text-muted`, horizontal gridlines only in `--border`, y axis starts at zero for bars.
- Tooltip: `--surface`, `--border`, `--shadow-pop`; shows the exact value with its unit and the date.
- Entry: bars grow from the baseline and lines draw once, 400ms, when first in view. Data updates
  crossfade in 160ms; they do not replay the entry.
- States: skeleton of the plot area while loading; "No data in this period" with the period named;
  "Unavailable" with the reason when the source is missing; error with Retry.

## 6. Page layouts

### 6.1 Public

| Route | Purpose | Sections in order |
|---|---|---|
| `/` | Brands | Nav; hero (brand headline, Launch a campaign, Book a call); campaign types (Clipping, Organic UGC, with an example); pay-per-view explainer scene; verification, roles and security; run your campaign (brief, launch, review, analytics, spend); open campaigns; questions; close; footer |
| `/creators` | Creators and clippers | Hero (Create a creator account, Browse campaigns); Discover, Post, Earn; campaign kinds; earnings, wallet and timing; example result labelled as an example; questions; close |
| `/agencies` | Agencies | Hero (Book a demo); workflow; clients, roles and access; reporting and spend; questions; close |
| `/pricing` | Resources and pricing | The two figures (10% platform fee, 100% of the approved reward to the creator's wallet), a worked example, what the fee is charged on, payout timing, questions |
| `/book` | Qualification form | Three steps (contact, business, campaign) with `?for=brand` or `?for=agency` |

Navigation: Brands (primary, `/`), For Creators, For Agencies, Resources, Sign in, Launch a campaign.
Transparent over the hero, solid surface after it. Full-screen sheet on phones.

### 6.2 Creator

| Page | Route | Layout |
|---|---|---|
| Overview | `/app` | "Pick up where you left off" list (latest submission, draft or joined campaign); "Finish setting up" checklist when steps remain; five summary figures; active campaigns strip linking to its tab |
| Active campaigns | `/app/campaigns` | Table: campaign, deadline, your submissions, latest status, next action |
| Discover | `/discover` | Section 6.5 |
| Analytics | `/app/analytics` | Range and campaign filter; views and earnings trend; breakdown by campaign; freshness line; metric definitions |
| Submissions | `/app/submissions` | Tabs by status with counts; list with post link, campaign, date, review state, rule results, views, next action |
| Drafts | `/app/drafts` | List with resume, edit, discard |
| Earnings | `/app/wallet` | Available balance and withdraw; accrued, queued, processing, received; activity; withdrawals with failure recovery |
| Settings | `/app/settings` | Profile; account; social accounts; payout accounts; display |
| Support | `/app/support` | Thread list and conversation, two panes on desktop, one at a time on phones |

### 6.3 Brand

| Page | Route | Layout |
|---|---|---|
| Overview | `/brand` | Review queue first; live campaigns; reported and eligible views; budget and spend; recent changes |
| Campaigns | `/brand/campaigns` | Table with status, type, budget used, submissions, closes; row opens the campaign |
| Campaign | `/brand/campaigns/[id]` | Tabs: Details, Submissions, Analytics, Spend |
| New campaign | `/brand/new` | Stepped form with a saved draft; review step shows reward budget, platform fee and payable total |
| Review | `/brand/review` | Review cards per section 2; sticky action bar; reject requires a reason |
| Analytics | `/brand/analytics` | See the analytics specification |
| Team and settings | `/brand/settings` | Members and roles; workspace details |

### 6.4 Agency

A client switcher at the top of the sidebar shows the active client and lists the clients the member
may open. The active client is stored server-side per session and re-checked on every request; a
bookmarked URL for a client the member cannot access returns the permission state, not data.
Campaigns, review, analytics and spend are the brand pages scoped to the active client.

### 6.5 Discover and campaign page

Discover: one featured campaign at full width with its cover; a searchable catalog below, grouped by
specialty; filters for campaign type, platform, compensation model, deadline and eligibility, each
shown only when the data supports it; filter state in the URL so Back restores it.

Campaign page: gallery (cover plus any brief assets) with previous and next buttons, arrow keys,
swipe, and an "n of m" position; a neutral placeholder when media is missing. Then brief, source
assets, platforms, deliverables, rules, eligibility, dates, rate and model, limits and progress.
The action panel shows one action for the viewer's role and state: join, continue, submit, edit,
review or inspect, and says why when none is available (closed, paused, not eligible).

### 6.6 Admin

Overview with queues: campaigns to approve, submissions to verify, traffic flags, held or failed
payouts, support. Each queue row shows evidence, timestamps and the reason field. Decisions record
actor and time.

## 7. Responsive rules

| Width | Product | Public |
|---|---|---|
| Under 560 | One column; toasts bottom centre; buttons full width in forms; tables as lists | One column; full-width buttons; sheet menu |
| 560 to 767 | One column; two-up summary figures | Two-up where content is paired |
| 768 to 1023 | Tables as tables; sidebar still a drawer; charts full width | Two columns; pinned scenes off unless height allows |
| 1024 to 1279 | Sidebar visible; 12-column grid; side panel 26rem | Full choreography |
| 1280 and up | Content capped at its max width, centred | Content capped at 78rem |

## 8. Accessibility requirements

- Contrast 4.5:1 for text, 3:1 for large text and control boundaries, in both themes.
- Every control has a name; icon buttons have `aria-label`; decorative icons are `aria-hidden`.
- One `h1` per page; headings do not skip levels.
- Skip link first in the tab order on every page.
- Dialogs, drawers and sheets trap focus, close on Escape and return focus to their trigger.
- Loading regions set `aria-busy`; results and errors are announced through `role="status"` or `alert`.
- Targets 44px, or 24px with 8px clearance for dense table actions.
- Forms: labels, `autocomplete`, `inputmode`, error text tied by `aria-describedby`.
- Charts have a text summary and a table alternative.
- No information is carried by colour or motion alone.
- Pages work at 200% zoom and at 320px width without horizontal scrolling.
