# Zesk design system

The source of truth for how Zesk looks, moves and reads. Values live in
`apps/web/src/app/styles/tokens.css`; this file explains them and records the decisions behind
them. When a skill, a library default or a reference site disagrees with this file, this file wins.

Recorded from the shipped build on 2 Dec 2026 (Zesk 2.0).

## 1. Identity

Zesk is a creator campaign marketplace that should feel like a native desktop application:
compact, calm, quick, and exact about money. Three ideas carry the identity.

- **Covers supply the colour.** Campaign artwork is the only saturated thing on a product
  screen. Chrome is neutral so campaigns can be compared at a glance.
- **Red means action or "live".** Zesk red (`#E50920`) is the one brand colour. It marks the
  primary action, the current selection's icon, and attention dots. It is never wallpaper on a
  product surface.
- **Show, then tell.** A screen is understood from its shapes: rings, bars, ranks, covers. Words
  are titles; explanations sit one hover away.

Two visual systems, each with one boundary:

| | Product | Landing |
|---|---|---|
| Scope | `:root` | `.zesk-landing` wrapper |
| Routes | `(product)/*`, auth, `/invite` | `/`, `/creators`, `/agencies`, `/pricing`, `/book` |
| Styles | `app.css`, `os.css`, `browse.css`, `campaign.css`, `work.css` | `landing.css`, `landing-v2.css` |
| Modes | light and dark | light only |
| Palette | neutrals + red accent | red, cream, ivory, ink |
| Scale | 15px rem (compact) | 16px rem |

## 2. Size and space

The product runs on a **15px rem** (`html { font-size: 93.75% }`), so every rem value is one
notch more compact while still following the reader's own font setting.

| Thing | Value | Rendered |
|---|---|---|
| Body | 0.875–0.9375rem | 13–14px |
| Secondary, captions | 0.75–0.8125rem | 11–12px |
| Section title | 1.0625rem / 680 | 16px |
| Page title | clamp(1.5rem … 1.875rem) / 680 | 22–28px |
| Icons | 13–17px, stroke 1.75 | |
| Control height | `--control-h` 2.375rem, `-sm` 2.0625rem, `-xs` 1.75rem | 36 / 31 / 26px |
| Button | `md` h-9, `sm` h-8, `xs` h-7 | 34 / 30 / 26px |
| Card padding | 0.75–1rem | 11–15px |
| Sidebar | 14rem, 4rem collapsed | 210 / 60px |
| Top bar | 3.25rem | 49px |
| Radii | 8px controls, 14px cards, 16px media, pill for buttons | |

Rules:

- Nothing under 11px. Money and counts always use tabular numerals.
- On coarse pointers (`@media (pointer: coarse)`) controls, menu rows and nav rows grow back to
  44px targets. The compact scale is for mouse and trackpad.
- One card level. A panel may contain rows and a list, never another bordered card.
- Content width: 80rem for work pages, 88rem for Discover, 68rem for a campaign.

## 3. Surfaces and materials

- Page ground `--bg`, raised `--surface`, wells `--surface-2`, pressed `--surface-3`.
- Hairlines are translucent (`--hairline`, `--hairline-strong`) so they sit correctly on any
  surface in both themes.
- **Translucency is reserved for floating layers**: the top bar, the Discover toolbar, menus,
  popovers and tooltips (`--material-bar`, `--material-pop`, `--material-tip` with
  `--material-blur`). Panels, cards and the sidebar are opaque.
- Elevation: a 1px ring plus one soft shadow in light; a ring and brightness in dark.
- The sidebar sits on a slightly sunken tint; the selected item is a neutral fill with a red icon.

## 4. Icons

- One family: Lucide at stroke 1.75, 13–17px in product chrome.
- Platform marks are our own simplified single-stroke glyphs (`components/os/platform-icon.tsx`),
  drawn at the same weight. They take colour only where a platform is the subject
  (`tone`), using `--plat-*`.
- No emoji, no mixed icon sets, no decorative icons beside headings.

## 5. Components

Shared primitives live in `components/os/` and `components/primitives.tsx`. Every portal uses the
same ones; a dropdown in campaign creation and a filter in the console are the same object.

| Component | File | Notes |
|---|---|---|
| `Tip`, `InfoTip`, `TooltipProvider` | `os/tooltip.tsx` | Hover and focus; `InfoTip` also toggles on tap |
| `Listbox`, `MultiSelect`, `NativeSelect` | `os/select.tsx` | Radix Select; lists over 9 items become a searchable combobox. `NativeSelect` is a drop-in for `<select>` |
| `ActionMenu` | `os/menu.tsx` | Row and overflow menus |
| `Segmented` | `os/segmented.tsx` | Sliding thumb, arrow keys, optional counts |
| `PlatformIcon`, `PlatformRow` | `os/platform-icon.tsx` | |
| `Button`, `Badge`, `StatusBadge`, `Input`, `Textarea`, `Label`, `Select` | `primitives.tsx` | `Select` is `NativeSelect` |
| `Dialog`, `Tabs` | `dialog.tsx`, `tabs.tsx` | |
| `DataTable`, `Toolbar`, `StatusFilter`, `Pager`, `Drawer`, `ConfirmDialog`, `Facts` | `admin/kit.tsx` | Used by the console **and** by brand Reviews and Payouts |
| `UniversalPlayer` | `video/universal-player.tsx` | Still first; the platform's own player mounts on play. One plays at a time; pauses off screen. Fallback panel with "View original", never an empty frame |
| `SubmissionWorkspace`, `TrendChart` | `video/workspace.tsx`, `video/trend-chart.tsx` | Player, content, and (reviewers only) the verification panel on the right. Opens on Overview. Stacks below 760px with a sticky action bar |
| `CampaignCard`, `LivingCover`, `Shelf`, `CatalogGrid` | `campaign-card.tsx`, `discover/*` | |
| `CampaignInsights`, `CampaignResources` | `campaign/*` | Budget ring, platform bars, podium, chart |

Rules:

- **No native `<select>`** in product UI. Use `Listbox` or `Select`.
- **A title carries its caption beside it, not inside it.** Use
  `<div class="os-headrow"><h2>Title</h2><InfoTip …/></div>` so the heading's accessible name
  stays clean.
- **Lists of records are a `DataTable` with a `Drawer`** for detail: master on the left, detail
  sliding over from the right. Reviews, payouts, campaigns, people all work this way.
- **Consequential actions confirm in a `ConfirmDialog`**, and state exactly what will happen.
  Success is announced only after the server confirms.
- Status is always colour + icon + word (`StatusBadge`).
- Every data view has loading (skeleton shaped like the result), empty, and error-with-retry.

### The submission workspace

Three regions on desktop: player (about a quarter), content (tabs: Overview, Analytics, Engagement,
History, and Verification for reviewers), and the review panel (20.5rem) for brands and admins.
Creators get two regions that share the width. Check states are icon + word + colour; warnings are
amber rows, not red boxes. A measured zero is "0"; an unmeasured number is "—" with "Not available".
Review actions: Approve and Reject are buttons; hold, ask, escalate, record and override live in
one overflow menu, and each consequential one confirms with a recorded reason.

### The campaign card

Cover, brand, platform marks, one-line title, rate, availability, budget-left bar. Nothing else.
Descriptions, requirements, statistics and tags belong on the campaign page.

### The campaign page

Identity and the join action first; then the terms as a strip of facts (rate, min payout, max
payout, budget, closes, creators); then budget ring and earnings by platform; requirements;
reference materials; leaderboard with medals; analytics.

## 6. Content

- Titles are two or three words. Explanations go in an `InfoTip`.
- **Never hover-only:** payment terms, eligibility, requirements, warnings, the demo/sandbox
  boundary. These are always on the page.
- Say what is true of the pilot: views are verified by a reviewer with evidence, platform APIs
  are not connected, money is sandbox, demo campaigns are marked "Demo".
- **No projected earnings anywhere.** Zesk shows a campaign's terms and what has actually been
  earned. There is no estimator, slider or "you could earn" figure.
- Indian formatting: `₹1,25,000`, compact as `₹1.5L`, `₹2.4Cr`.

## 7. Motion

Motion is part of the product's feel, and it is never configurable: there is no in-app motion
switch and no pause button. The operating system's reduced-motion setting is honoured
everywhere.

| Token | Value | Use |
|---|---|---|
| `--dur-instant` | 90ms | press, hover colour |
| `--dur-micro` | 140ms | tooltips |
| `--dur-fast` | 180ms | menus, popovers, filters |
| `--dur-base` | 240ms | cards, panels |
| `--dur-slow` | 380ms | step changes, shared-element, drawers |
| `--dur-spring` + `--ease-spring` | 480ms, 3% overshoot | segmented thumb, sidebar, drawer, switches, stepper |
| `--ease-out` | `cubic-bezier(.22,1,.36,1)` | entrances |

Principles:

1. Animate `transform`, `opacity`, `clip-path` and SVG stroke only. Never layout properties
   (the sidebar width is the one exception, and it runs once per toggle).
2. Every animation has a job: where something came from, what changed, what is selected.
3. Nothing delays input. Entrances are under 400ms and never block a click.
4. Spring only on things that move between two resting places.

Patterns in the build:

- **Living covers** (`discover/living-cover.tsx`). Each cover has one of five styles (pan, push,
  drift, crossfade, reveal) picked from its slug. A single scheduler animates at most 4 covers
  at once (2 on low-core devices), only those at least 60% on screen, one cycle each, and loads
  alternate frames only when a cover is first chosen. It stops when the tab is hidden, under
  reduced motion, and on data-saver connections. Measured: 4 of 95 covers active, 59 fps while
  scrolling, zero frames over 34ms.
- **Shared element**: the cover travels from card to campaign page with cross-document view
  transitions (`view-transition-name` from `coverName(slug)`).
- **Numbers** count up once when they scroll into view; rings and bars draw in.
- **Wizard** steps slide in the direction of travel; the progress line springs.
- **Landing journey**: five stages, auto-advancing while on screen and untouched; hover, focus
  or choosing a stage holds it.

Automatically moving content that runs longer than five seconds (the landing marquee, the
journey) always stops on hover and keyboard focus, and is static under reduced motion.

### The home page (`components/landing/home/*`, `styles/landing-home.css`)

A product story told by scrolling, in the landing palette (red, ivory, cream, ink) and Zesk Archivo.

| Scene | Ground | What moves |
|---|---|---|
| Hero | red poster ending partway down the product | headline rises (wide screens only, it is the largest paint); the Discover window settles from a 9° tilt as you scroll |
| Creator story | ink, pinned for about three screens | four steps (Discover, Create, Track, Earn); one clip travels through all four by transform |
| Brands | ivory | the campaign form deals out creator clips once, on entry |
| Review | ink | the workspace rises; checks tick in |
| Showcase | cream | tabs with a sliding thumb; picking a campaign or a range updates the panel |
| Ecosystem | red | a line draws with scroll; a marker lands on each word. Words never dim: ivory is the only text colour that passes on red |
| Closing | ivory | the billboard photograph opens from an inset frame to full bleed |

Rules: scrolling is always native (`ScrollScene` only reads position). Pinning needs script, motion
allowed, and a 1000×640 viewport; otherwise every scene is ordinary stacked content, which is also
the mobile and no-JavaScript layout. Campaign names, rates and budgets are live; performance and
earnings are one worked example computed from a real campaign's rate and cap, and carry an
"Example" tag wherever they appear. No testimonials, partner logos or platform statistics.

## 8. Generated cover art

Campaigns without an uploaded cover get an original poster from `lib/cover-art.ts`, served by
`/cover/[slug]`: a flat two-colour ground, one accent, and a motif drawn for the category.
Deterministic from the slug. No filters or gradients (a turbulence grain was removed because
rasterising it cost seconds of main-thread time on a grid). Twelve curated palettes; none is a
purple or blue gradient.

## 9. Accessibility

- WCAG 2.2 AA contrast in both themes; visible `:focus-visible` ring; skip link.
- Radix primitives for select, menu, popover, tooltip, dialog: keyboard, typeahead, focus return.
- Charts carry an `aria-label` summary and a visually hidden data table.
- Leaderboard medals have text labels; rank is also a number.
- Lighthouse accessibility: 100 on landing, Discover, campaign, resources, login.

## 10. Prohibited

- Projected or estimated payouts; fabricated statistics, testimonials or "live" signals.
- Native `<select>`; one-off dropdowns; a second tooltip implementation.
- Cards inside cards; borders around every block; badges that restate the heading.
- Purple/blue gradients, glass on non-floating surfaces, glow, neon.
- Emoji as interface; decorative icons; eyebrow labels in tracked caps.
- Paragraphs under page titles; helper text that restates the label.
- Animation of layout properties; bounce on entrances; motion with no stated purpose;
  user-facing motion or pause settings.
- Hiding payment terms, requirements or the demo boundary behind hover.
- Text under 11px; colour as the only carrier of meaning.
