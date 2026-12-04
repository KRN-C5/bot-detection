# Zesk implementation roadmap

One plan for both briefs: the product specification (Prompt 1) and the content intelligence
phase (Prompt 2). Status of Prompt 1 by section is in `FEATURE_AUDIT.md`. Updated 2 Dec 2026.

## Done in this pass (verified)

| Area | What | Evidence |
|---|---|---|
| Player | `UniversalPlayer`: YouTube, TikTok, Instagram, Facebook official embeds; lazy mount; one at a time; pause off screen; fallback states | Real YouTube playback in browser; `tests/unit/video-platform.test.ts` |
| Links | Share-link expansion over an allow-list; SSRF tests | unit |
| Workspace | `/app/submissions/[id]`, `/brand/review/[id]`, `/admin/submissions/[id]`; Overview default; analytics, engagement, history, verification | `tests/e2e/review-workspace.spec.ts`, `workspace.mobile.spec.ts` |
| Role shaping | Server-built documents per viewer; 404 for unrelated | `tests/integration/content-workspace.test.ts` |
| Integrity | 16 checks, 6 states, signals, classification, append-only history | `tests/unit/content-integrity.test.ts` |
| Review | Hold, release, ask creator, reply, escalate, close, notes, record metrics, override | integration + e2e |
| Sync | `MetricSyncJob`, worker loop, retry and rate-limit backoff, one open job per post, health | integration (fixture adapter) |
| Money | Webhook checks amount and currency, one transaction, real dedupe; approval race is a 409; DB check constraints on budgets and amounts | integration |
| Web security | CSP `frame-src` allow-list, frame-ancestors, nosniff, referrer, permissions policy | browser |
| Creator list | Submissions filters on shared `Segmented` and `Listbox`; mobile overflow fixed | screenshot sweep |

## Landing page (2 Dec 2026)

Rebuilt as a scroll-told product story; see `DESIGN.md` "The home page". Evidence in
`deliverables/landing-2026-12-02/` (before/after at seven widths, scroll frames, Lighthouse JSON).

| Check | Result |
|---|---|
| Lighthouse desktop (production build) | Performance 100, Accessibility 97*, Best practices 96, SEO 100; LCP 0.8s, CLS 0, TBT 0ms |
| Lighthouse mobile (simulated slow 4G, 4x CPU) | Performance 84, SEO 100; LCP 4.3s simulated (0.28s observed), CLS 0, TBT 60ms |
| axe, WCAG 2.2 AA + best practice | 0 violations at 1440 and 390, motion on and off |
| Playwright `landing.spec.ts` | 9 of 9 |

\* measured before the ecosystem contrast fix; axe is clean after it. Not re-measured.

Open: mobile performance is under the 95 target (JavaScript and two web fonts on a slow link);
best practices loses points to the 401 that `/auth/me` returns for signed-out visitors; the clips
are stills, not video; no privacy or terms pages exist, so the footer does not link to any.

## Built but not verified against the real service

- YouTube Data API statistics adapter (needs `YOUTUBE_API_KEY`, `FEATURE_YOUTUBE=1`). Tested with fixtures only.
- TikTok oEmbed and player, Instagram and Facebook embeds: URLs built and unit tested; not played in a browser here (TikTok was unreachable from this network).

## Next, in order

1. Email verification and password reset (audit S1). Needs an email sender.
2. Example clips and reference videos on the campaign page and Discover open in `UniversalPlayer` (server must send embed config with each clip).
3. Creator account connection (YouTube OAuth with PKCE; `OAuthState` and `SocialCredential` exist), then ownership check from the channel id.
4. Notifications in the shell; command palette with a permission-scoped search route.
5. Unbounded queries listed in the audit; server-side filter and paging for `/brand/submissions`.
6. Creator Wallet, Overview, My campaigns and Brand dashboard on the shared kit with error states.
7. Audit-log and ledger immutability triggers (needs a seed path that does not delete those rows).
8. Exports (payouts, ledger, audit); failed jobs in the console with retry; integration health screen over `GET /admin/integrations`.
9. Full creator and brand journeys in Playwright; 768 and 1024 in the responsive spec.
10. Refunds, adjustments, reconciliation surfaces.

## Credentials needed

| For | Variables |
|---|---|
| YouTube view, like, comment counts | `YOUTUBE_API_KEY`, `FEATURE_YOUTUBE=1` |
| YouTube channel ownership, analytics | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI` |
| Instagram and Facebook metadata, insights | A Meta app with Instagram Graph API access |
| TikTok statistics | A TikTok developer app approved for the Display API |
