# Phase 1 · Zesk product audit

Reviewed 1 December 2026. The current working tree contains an in-progress redesign. Source findings below describe that tree. Browser measurements describe the saved production build. Its Discover heading reads “Find a brief worth your edit.” The current source renders “Discover.” Keep these baselines separate when evaluating a future release.

## What already works

| Surface | Evidence | Preserve |
|---|---|---|
| Story | The landing page switches between creator and brand perspectives. Platform links open filtered Discover results. Local photographs and Archivo/Newsreader files already ship with the app. | Each audience gets its own action. Keep the photography and direct links. |
| Browse | Discover accepts search, platform, reward model and sort in the URL. Campaign cards receive typed public campaign data. | Shareable filters, server rendering, publisher attribution, budget and deadline. |
| Campaign detail | Join and submission mutations send the accepted rule version. The form validates the post URL. | Consent to specific terms and server-confirmed membership. |
| Creator | Separate submissions and wallet routes. The wallet distinguishes available, pending, held and processing balances and identifies sandbox withdrawals. | The ledger vocabulary and masked payout accounts. |
| Brand and admin | Campaign creation, review and admin routes already exist. Review supports a creator-visible rejection reason. | Keep the review decision attached to its evidence and reason. |
| Foundation | Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Radix, React Query, Zod and React Hook Form. A separate API and worker share workspace contracts, reward and financial packages. | Extend the existing primitives, Storybook stories, theme cookie and money formatter. |

## Findings in priority order

1. **An outage can look like an empty marketplace.** In `apps/web/src/lib/server-api.ts`, a failed list fetch returns an empty array. A failed detail fetch returns null, just like a missing campaign. Give a confirmed empty search a clear-filters action, a failed fetch a retry action, and a confirmed missing brief its own 404.
2. **A missing balance can look like zero.** In `apps/web/src/app/app/wallet/page.tsx`, the available balance has a loading skeleton, then falls back to zero when data is absent. Pending and held figures also use zero fallbacks. Reserve ₹0 for a successful ledger response. Show the last confirmed balance with its timestamp when available, and disable withdrawal until its prerequisites are confirmed.
3. **Rates need context before joining.** The card shows a rate and budget. The CPM rules also carry a minimum eligible view count, tracking period and optional caps. Show these beside the estimator and Join control. Separate estimates, approved rewards, and available funds throughout the journey.
4. **The palette and type scale diverge across routes.** Product styles exclude the landing surface and alias success and warning to the same muted color. Card payout labels are 10px. The theme control has a 40px minimum height. Consolidate role-based tokens, retain explicit status text, use 12px minimum labels and test 44px hit areas.
5. **The current checks can miss regressions.** The web lint script echoes a message. The public browser test expects an older Discover heading. Retain checks for visible payout terms, keyboard access and filter restoration. Update editorial heading assertions only after the intended copy is approved.

## Browser baseline

Headless Chromium, saved local production build, reduced motion, 900px viewport height. Each row links to a first-viewport capture. Axe counts are affected elements per rule. JS is the gzip sum of loaded Next.js script resources after network idle, including any preload or prefetch. Use a clean production navigation trace to isolate initial JS for release gating.

| Route and viewport | HTTP | Contrast | Unnamed progress bars | Unnamed buttons | Loaded JS, gzip |
|---|---:|---:|---:|---:|---:|
| [Home · 360px light](baseline/home-360-light.png) | 200 | 24 | 4 | 0 | 179,169 B |
| [Home · 1440px dark](baseline/home-1440-dark.png) | 200 | 24 | 4 | 0 | 179,169 B |
| [Discover · 360px light](baseline/discover-360-light.png) | 200 | 19 | 6 | 1 | 180,790 B |
| [Discover · 1440px dark](baseline/discover-1440-dark.png) | 200 | 20 | 6 | 1 | 180,790 B |

## Quality and performance checks

| Check | Phase 1 result | Release gate |
|---|---|---|
| Web TypeScript | Passed on working source | Pass |
| Unit tests | 33 passed across money and CPM | Pass |
| Web lint | Script exits successfully but performs no lint analysis | Run actual lint rules |
| Accessibility | Axe findings above apply to the saved build | Verify each changed route in both themes with keyboard, zoom, reduced motion and screen reader checks |
| Initial JS / animation JS | Loaded JS proxy above. Animation bundle unmeasured | ≤170 KB gzip initial per route, ≤60 KB additional animation JS |
| LCP / INP / CLS / TTFB | Unmeasured. Lighthouse CLI unavailable. No field dataset supplied | ≤2.0 s / ≤200 ms / ≤0.05 / ≤600 ms |
| Device and end-to-end checks | Public routes smoke-tested on Chromium. Authenticated journeys, financial integration suite and physical Android unverified in this audit | Run against isolated pilot data before rollout |

Phase 1 adds audit material and screenshots only. The next comparison should use the same approved source revision, seeded briefs, viewport, theme, and network profile on both sides.
