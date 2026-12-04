# Phase 2 · Shared foundation

The gallery runs at `/dev/components`. Use Preview settings to change theme, preview a narrow column and reduce motion. Read rules opens a keyboard-accessible dialog. Check link validates a local example. The wallet preview distinguishes a confirmed amount, loading, empty history and failure. Its withdrawal button is disabled.

## What changed

| Area | Implementation |
|---|---|
| Appearance | The root layout reads theme and motion cookies before rendering. The shared Appearance dialog offers system, light and dark themes. Device-level reduced motion always takes precedence. |
| Tokens and controls | `apps/web/src/app/foundation.css` defines surfaces, text, status colors, typography, shape, focus and motion. Shared buttons, inputs, progress bars and status badges consume these roles. Existing component imports still work through `components/ui.tsx`. |
| Accessibility | Shared progress bars have names. Statuses include icons and text. Dialogs retain Radix focus management. A simulated settlement percentage was removed from the creator dashboard because no settlement progress metric backed it. |
| Bundle | The 404 page imports the wordmark directly. Its shared fallback previously pulled the interactive site header into the gallery bundle. The rules preview loads its dialog on demand. |
| Design and engineering tools | Storybook uses shared CSS, local assets and the appearance provider. Live token samples replace obsolete gold palette examples. The web lint command now runs ESLint against TypeScript source. |
| CI | The foundation workflow builds the web app, runs lint and unit checks, tests interactions and accessibility in Chromium, and enforces a 170,000-byte gallery JS budget. CI retains the gallery screenshots. The equivalent commands passed locally. |

## Verification

| Check | Result |
|---|---|
| Production Next.js build and TypeScript | Passed |
| Web lint / unit suite | Passed / 33 passed |
| Foundation Playwright suite | 5 passed. Tested responsive width, keyboard dialog focus and return, linked validation, failed balance preview, retry, theme and motion persistence. |
| Axe | Zero detected WCAG violations in the initial gallery at 360px and 1440px, light and dark |
| Public smoke checks | Home, Discover and Login returned 200. Unknown route returned branded 404. Discover's mobile Appearance control applied dark mode. |
| Storybook | Static preview built locally |
| Mobile Lighthouse 13.6, gallery | Performance 98, accessibility 100. One simulated mobile run against the production build on localhost. |

| Gallery budget | Measured | Target |
|---|---:|---:|
| Initial JS, gzip | 169,292 bytes | ≤170,000 bytes |
| LCP | 0.80 s | ≤2.0 s |
| CLS | 0.00032 | ≤0.05 |
| Initial server response, Lighthouse | 109 ms | ≤600 ms TTFB |
| INP | Field data unavailable. Lighthouse total blocking time was 176 ms. | ≤200 ms |

These measurements cover the gallery. Physical Android, assistive technology sessions, field INP and authenticated end-to-end flows still require verification. The gallery demonstrates the failed-balance treatment. Integrating it with real wallet queries belongs to the Work phase.

## Visual record

The gallery is new. The [Phase 1 audit](00-audit.md) records the previous shared control issues. Current gallery captures show the same fixtures at [360px light](foundation/gallery-360-light.png), [360px dark](foundation/gallery-360-dark.png), [1440px light](foundation/gallery-1440-light.png) and [1440px dark](foundation/gallery-1440-dark.png).

## Next approval

Phase 3 applies the foundation to Discover, campaign cards and campaign details. Priorities are distinct failed and empty states, visible payout rules, a cap-aware estimator and keyboard-accessible search.
