# Phase 3 · Browse

Discover and campaign detail now share self-hosted Inter Variable. The homepage and shared application typography also use Inter. The Zesk wordmark retains Archivo.

Discover includes keyboard search (Command/Ctrl K), URL-backed filters, device-local saved searches, recently viewed briefs and saved campaigns. The catalog distinguishes an unavailable API from a successful empty result. Campaigns share cover artwork between the catalog and detail view. Each CPM estimate uses the public per-post cap, minimum view count, available campaign budget and 5% fee. The public API omits individual creator allowance, so estimates are labelled as first-post projections.

## Verification

Production build, web lint, 37 unit tests and five foundation browser checks passed. The Browse journey ran in Chromium at 360px and 1440px in both themes. Inter loaded in all four configurations. Search, save, back navigation and estimator interaction passed. Axe found zero violations on the initial Discover and detail screens. Physical-device rendering and field INP remain unmeasured.

| Metric | Result | Target |
|---|---:|---:|
| Discover initial JS, gzip | 169,102 bytes | 170,000 bytes |
| Campaign detail initial JS, gzip | 170,484 bytes | 170,000 bytes |
| Discover mobile Lighthouse performance | 88/100 | |
| Discover mobile Lighthouse accessibility | 100/100 | |
| Discover simulated mobile LCP | 3.87 s | 2.0 s |
| Discover simulated mobile CLS | 0.0004 | 0.05 |

The campaign detail bundle exceeds the budget by 484 bytes. Use the measurements above when reviewing the performance gate.

[Before](browse/discover-before.png) · [Discover desktop](browse/discover-1440-light.png) · [Discover mobile](browse/discover-360-dark.png) · [Campaign detail](browse/brief-360-light.png)
