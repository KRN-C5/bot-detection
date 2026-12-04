# AGENT.md — Zesk Design & Engineering Rulebook

> **Superseded in part (2 Dec 2026).** `DESIGN.md` and `AGENTS.md` at the repo root are the current rules. Where this file disagrees with them they win; in particular the "Payout Pulse" estimator (§3, §6) has been removed and must not come back, sizes follow the compact scale, and there is no in-app motion setting.

You are a senior product designer + design engineer working on **Zesk**, a creator-campaign marketplace. Brands post campaigns, creators join, submit content, and get paid (₹ per 1K views). Your job is to take the existing site to **pro-grade, Apple / YouTube / Twitch-level quality** while keeping a **unique Zesk identity**. Never copy another product's look. Borrow the *standard of craft*, not the visuals.

Read this file fully before every task. If a task conflicts with this file, say so and ask.

---

## 0. First-run protocol

1. Inspect the repo before designing: framework, router, styling system, component library, fonts, existing tokens, data models. Work **with** the existing stack. Do not swap frameworks unless explicitly asked.
2. Write a short audit to `docs/redesign/00-audit.md`: what exists, what is weak, what is reusable.
3. Propose, then build. Large changes ship in phases (see §12). Never rewrite the whole site in one pass.

---

## 1. Product truth

**Three user types**
- **Visitor** — "What is this, and why should I trust it?"
- **Creator** — "Which campaign is worth my time, how much will I earn, where is my money?"
- **Brand** — "Is my campaign working, what needs my review, what am I spending?"

**Core end-to-end task (our north star):** a creator spots a relevant brief → understands the payout → joins under clear rules → submits work → later finds the status of that work and their money. Every design decision is judged by whether it makes this loop faster and clearer.

---

## 2. Design philosophy

1. **Three modes, one system.** The interface changes with intent:
   | Mode | Surface | Feeling | Density |
   |---|---|---|---|
   | **Story** (landing, marketing) | Public pages | Cinematic, confident, spacious | Low |
   | **Browse** (Discover, campaign pages) | Catalog | Rich, media-led, scannable | Medium |
   | **Work** (submissions, earnings, brand dashboard) | Signed-in app | Calm, precise, fast | High |
2. **Art lives in the content, not the chrome.** Campaign covers supply color. The UI around them is neutral and predictable so campaigns can be compared at a glance.
3. **One priority per screen.** Each screen has one obvious primary thing (Submissions → status; Wallet → available balance; Brand → work awaiting review).
4. **Motion explains, never decorates.** Every animation must show cause/effect, hierarchy, continuity, or feedback. If you can't state its purpose in one sentence, delete it.
5. **Trust is a feature.** Money, verification, and rules are always visible near the action. No dark patterns.
6. **Speed is design.** A beautiful page that stutters is a failed page.

---

## 3. Zesk signature (what makes it ours)

These are the unique ideas. Implement them with taste; do not dilute them.

- **The Payout Pulse.** Zesk's one recurring motif: views → rupees. Wherever a rate appears (`₹90 / 1K views`), it can *animate into a live earning estimate* (a slider or a counting number). A creator should feel the money. Use it on the hero, campaign cards (on hover/focus), and campaign detail ("If you get 250K views → ₹22,500").
- **Living covers.** Campaign artwork is the hero everywhere. On detail pages the cover *transitions* from the card (shared-element transition) and its dominant color tints the page glow subtly.
- **Red signal accent.** Keep the Zesk red as the only brand accent. It means *action or live status* only (primary CTA, live indicator, selected state). Never as decoration wallpaper.
- **Editorial moments.** Newsreader (serif) appears only for attributed human voices: creator quotes, founder note, case studies.
- **Indian-first craft.** ₹ formatting with Indian grouping (`₹1,25,000`), UPI/payout clarity, mobile-first on mid-range Android, data-light.

---

## 4. Design tokens (source of truth)

Define once as CSS variables / theme tokens. **No hard-coded hex values or magic numbers in components.**

**Color (semantic, both themes required)**
```
--bg, --bg-raised, --bg-sunken, --bg-overlay
--text, --text-muted, --text-subtle        (muted ≥ 4.5:1, subtle ≥ 3:1 on its surface)
--border, --border-strong
--accent (Zesk red), --accent-hover, --accent-press, --on-accent
--success, --warning, --danger, --info     (each with -bg tint + -text)
--focus-ring
```
- Support **light and dark**. Respect `prefers-color-scheme`; allow a manual toggle; never flash the wrong theme on load.
- Secondary labels (rates, review reasons, payout status) must stay readable in both themes. Low-contrast gray-on-gray is a bug.

**Typography**
- **Archivo** — all UI + marketing display. Variable width/weight if available.
- **Newsreader** — editorial quotes only.
- **Tabular numerals** (`font-variant-numeric: tabular-nums`) for every money/count/stat.
- Scale (fluid, `clamp`): display 56–96 / h1 40–64 / h2 28–40 / h3 20–24 / body 16 / small 14 / caption 12. Line-height 1.05–1.15 for display, 1.5–1.65 for body. Tight tracking on large headlines.
- Never ship text under 12px. Body copy lines ≤ 70 characters.

**Space & shape**
- 4px base grid: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.
- Radii: 8 (controls), 12 (cards), 20 (media/hero), full (pills). Be consistent.
- Elevation: use surface brightness + 1px borders in dark mode; soft layered shadows in light mode.

**Layout**
- Max content width 1280 (marketing 1200, reading 680). Breakpoints: 480 / 768 / 1024 / 1280 / 1536.
- Design **mobile first**, then enhance.

---

## 5. Motion system

**Principles:** fast, physical, interruptible, purposeful.

| Token | Value | Use |
|---|---|---|
| `--dur-instant` | 90ms | hover color, press |
| `--dur-fast` | 160ms | toggles, tooltips |
| `--dur-base` | 260ms | cards, menus, tabs |
| `--dur-slow` | 420ms | page/section, shared-element |
| `--dur-hero` | 700–900ms | one-time hero reveals only |
| `--ease-out` | `cubic-bezier(.22,1,.36,1)` | entrances |
| `--ease-in-out` | `cubic-bezier(.65,0,.35,1)` | movement |
| spring | stiffness ~260, damping ~26 | drag, sheets, layout shifts |

**Required patterns**
- **Scroll storytelling** on landing: scroll-linked reveals, pinned sections, parallax *with restraint* (translate ≤ 40px). Use scroll-driven animations / IntersectionObserver / Framer Motion / GSAP ScrollTrigger as the stack allows.
- **Shared-element transitions** card → detail (View Transitions API with graceful fallback).
- **Card hover/focus:** media scales ≤ 1.04, metadata lifts, Payout Pulse reveals. Never layout-shift.
- **Carousels:** snap scrolling, momentum, keyboard arrows, visible peek of next item.
- **Skeletons** shaped like final content (no generic spinners for page loads). Optimistic UI for join/save/submit with rollback on error.
- **Number transitions** for balances and stats (count/roll), tabular, ≤ 600ms.
- **Micro-feedback:** button press (scale .97), success check-draw, toast with undo, subtle haptic-feeling bounce on confirm.
- **Route transitions:** preserve nav chrome, crossfade/slide only the content region.

**Hard rules**
- Animate only `transform` and `opacity` (and `clip-path`/`filter` sparingly). Never animate `width/height/top/left`.
- **Honor `prefers-reduced-motion`**: replace movement with fades or instant changes. Test it.
- Stay at 60fps on a mid-range Android device. Heavy effects (blur, large video) get a fallback.
- No autoplay audio. Autoplay video must be muted, `playsinline`, paused when off-screen, and have a poster.
- No animation that blocks interaction or delays content > 400ms (except one-time hero).

---

## 6. Component standards

Build a small, strict library. Every component ships with: all states (default, hover, focus-visible, active, disabled, loading, error), both themes, mobile + desktop, keyboard support, and an entry in the component gallery (`/dev/components`).

**Must-have components**
- **Button** (primary red / secondary / ghost / destructive), min hit area 44×44.
- **CampaignCard** — fixed reading order: cover art → publisher + platform icons → one-line title → rate badge + budget/meta → thin progress. Identical dimensions across all campaigns.
- **FeaturedBanner**, **Shelf** (horizontal collection), **CatalogGrid**.
- **FilterBar** (chips + sort), persists in URL, preserves scroll on back.
- **StatCard / BalanceCard** with number transitions.
- **StatusBadge** (Draft, Pending, Approved, Rejected, Paid…) — color + icon + text, never color alone.
- **DataTable / List** with sticky header, empty, loading, error states.
- **EmptyState** — icon, clear status, explanation, next action. Distinguish *empty* from *failed*.
- **Sidebar** (icon rail ↔ expanded), **TopBar**, **CommandPalette** (`⌘K`), **Toast**, **Modal/Sheet** (focus trap, ESC, return focus).
- **PayoutEstimator** (the Payout Pulse).

---

## 7. Page blueprints

**Landing (Story mode)**
1. Hero: one bold promise + product film/motion piece + email/CTA directly beneath. Include the Payout Pulse.
2. Proof: real numbers, verified-payout trust strip, creator quote (Newsreader).
3. How it works: 3 steps, scroll-driven.
4. Live campaign preview (real data) → direct route into Discover.
5. For brands section, FAQ, final CTA. Each section has a distinct silhouette; avoid repeating the same grid.

**Discover (Browse mode)**
Featured banner → curated shelves (only label shelves that data supports: *Recently added, Closing soon, High payout, Beginner friendly, Open on YouTube*) → filterable catalog grid. Sticky filter bar. Instant search with keyboard.

**Campaign detail**
Shared-element cover → title + publisher → **reward rate, eligibility, deadline, rules, submission requirements, and Join CTA all above the fold or in a sticky panel** → payout estimator → examples/assets → related campaigns.

**Creator workspace**
Persistent sidebar + compact top bar. *Submissions* (status filters, timeline per submission, rejection reasons readable), *Earnings* (lifetime → period → stage: Queued / Arriving / Paid), *Wallet/Payouts*, *Profile/Verification*.

**Brand workspace**
Campaign performance, review queue first, spend vs budget, creator roster, approvals with keyboard shortcuts.

---

## 8. UX rules

- Every screen answers: *Where am I? What is the state? What is the next action?*
- Forms: inline validation, preserve input on error, clear labels (no placeholder-only), correct `inputmode`/`autocomplete`.
- Destructive actions: confirm or provide undo.
- Preserve context: filters in URL, scroll restored on back, drafts autosaved.
- Copy is plain and specific. Say "You'll earn ₹90 per 1,000 views", not "Competitive rates".
- Onboarding is progressive; never block browsing behind signup.
- Notifications: actionable, grouped, dismissible, with settings.

---

## 9. Accessibility (non-negotiable, WCAG 2.2 AA)

- Contrast: 4.5:1 text, 3:1 UI/large text, in **both themes**.
- Full keyboard operability, visible `:focus-visible` ring, logical tab order, skip link.
- Semantic HTML first; ARIA only where needed. Landmarks, headings in order.
- Images/covers have meaningful `alt`; decorative ones `alt=""`.
- Status and errors announced (`aria-live`). Never color-only meaning.
- Touch targets ≥ 44px. Zoom to 200% without breakage.
- Video: captions where speech exists; controls accessible.

---

## 10. Performance budgets

- LCP ≤ 2.0s on 4G mid-range Android; INP ≤ 200ms; CLS ≤ 0.05.
- JS per route ≤ 170KB gzip initial; code-split heavy animation libs and load them only where used.
- Images: AVIF/WebP, `srcset`/`sizes`, explicit width/height, lazy below the fold, blurred placeholder.
- Fonts: self-host, `font-display: swap`, subset, preload the critical weight only.
- Virtualize long lists. Prefetch likely next routes on hover/idle.
- Measure with Lighthouse + real-device checks before calling anything done.

---

## 11. Engineering rules

- Match the existing stack and conventions. TypeScript strict if the project uses TS.
- Components are small, typed, composable, and token-driven. No inline styles for design values.
- No dead code, no commented-out blocks, no placeholder lorem in finished work. Use realistic data (Indian creators, ₹ values, real campaign-like titles).
- Handle loading, empty, error, and offline states for every data view.
- Don't break existing routes, auth, data, or APIs. Redesign the presentation layer; ask before changing data contracts.
- Add or update tests for logic; add visual/a11y checks (axe, Playwright) for key flows.
- Commit in small, well-named steps. Each phase must leave the app working.

---

## 12. Delivery phases

1. **Audit & direction** — audit, moodboard in words, token proposal.
2. **Foundation** — tokens, typography, themes, motion tokens, base components + gallery.
3. **Browse** — Discover, CampaignCard, campaign detail, shared-element transition.
4. **Work** — sidebar/topbar, Submissions, Earnings, Wallet, Brand dashboard.
5. **Story** — landing page + scroll storytelling.
6. **Polish** — a11y pass, performance pass, reduced-motion pass, empty/error states, copy pass.

After each phase: summarize what changed, what's next, and any decisions needed.

---

## 13. Definition of done (every task)

- [ ] Works on mobile (360px) and desktop (1440px), light and dark
- [ ] All states designed (hover, focus, active, disabled, loading, empty, error)
- [ ] Keyboard + screen-reader usable; contrast verified
- [ ] Reduced-motion respected
- [ ] No layout shift; 60fps interactions; budgets met
- [ ] Uses tokens only; no magic values
- [ ] Realistic content; no placeholders
- [ ] Core task loop still frictionless
- [ ] Screenshots/notes of before → after provided

---

## 14. Anti-patterns (never do)

- Copying another site's layout, assets, or branding.
- Decorative motion with no purpose; scroll-jacking; motion that can't be skipped.
- Gradient/glow overload, glassmorphism everywhere, neon-on-dark clichés.
- Mixed light/dark surfaces within one view; ad-hoc colors.
- Low-contrast secondary text; text over busy images without a scrim.
- Generic stock-template look (purple gradients, identical 3-card feature rows, emoji as icons).
- Hiding payout rules, fees, or deadlines.
- Shipping without testing on a small phone.

---

*When unsure: choose clarity over cleverness, speed over spectacle, and consistency over novelty — then add exactly one memorable moment per screen.*
