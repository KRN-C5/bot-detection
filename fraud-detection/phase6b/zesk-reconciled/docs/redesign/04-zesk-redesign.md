# Zesk redesign record (1 Dec 2026)

Tokens and component rules: `apps/web/DESIGN.md`. Product context: `apps/web/PRODUCT.md`.
This file covers the audit, references, motion strategy, decisions, verification and what is left.

This pass supersedes two points in `AGENT.md`: the product accent is now indigo rather than Zesk
red, and red belongs to the landing page. `docs/redesign/00` to `03` describe the earlier pass.

## 1. Repository audit

- pnpm monorepo. `apps/web` Next.js 16.4 (App Router, Turbopack), React 19, Tailwind 4, Radix
  dialog/tabs/label/slot, TanStack Query, React Hook Form, Zod, Recharts, lucide.
  `apps/api` Express at `/api/v1`, `apps/worker`, shared `packages/*`. Prisma on PostgreSQL.
- No animation library is installed and none was added. Motion is CSS plus one 120-line scroll
  primitive.
- Not a git repository. A backup of `apps/web/src`, `apps/web/public`, `tests`, `docs/redesign` and
  `AGENT.md` was taken first: `..\zesk-backup-before-redesign-2026-12-01.zip` (one level above the
  project folder).
- Tests: Vitest unit, financial, integration; Playwright e2e; Storybook stories.
- Backend, API contracts, auth, money logic and the database schema were not changed.

### Setup problems found and fixed

| Problem | Fix |
|---|---|
| Root `package.json` began with a UTF-8 BOM, so `tsx` could not parse it and `pnpm db:seed` failed | BOM removed, content unchanged |
| No `.env` | Copied from `.env.example` (development values only, git-ignored) |
| Embedded Postgres created the `clipx` database as WIN1252 on Windows; the seed's rupee sign could not be stored | Database recreated as UTF8 (it was empty and new). `packages/database/src/local-db.ts` still creates it with the OS default; see section 7 |
| Prisma CLI does not read the root `.env` | `DATABASE_URL` passed in the shell for migrate |

## 2. Skills

Discovered in the project (`.claude/skills`, `.agents/skills`) and in `C:\Users\SEC\Desktop\Claude\.claude\skills`.

| Skill | Read | What it changed |
|---|---|---|
| frontend-design | yes | One bold element (the billboard hero), no eyebrow labels, no all-caps labels, plain copy, button text without arrows |
| ui-ux-pro-max | SKILL.md only | Priority order: contrast, 44px targets, focus, reduced motion. Its search scripts were not run |
| impeccable | SKILL.md, craft-floor, start of new-work | Mode per surface (Persuade vs Operate), PRODUCT.md and DESIGN.md, themed selection, caret, scrollbars and focus rings, no side-stripe active states. Its interview, concept round and reviewer agents were not run; the brief pinned the direction |
| design-taste-frontend | SKILL.md | No captions under visuals, no fade-in on every section, real product UI and real data in the story panels, no invented numbers. Its kit, palette dealing and gate scripts were not used: the brief fixes palette and stack, and the skill forbids violet while the brief asks for an indigo product accent |
| animate | yes | Transform and opacity only, no `scale(0)`, exits shorter than entrances, hover gating, reduced motion shipped with each animation, no animation on keyboard-triggered actions |
| choreograph | yes | One entrance per container, no staggered lists in the product, hero cast as lead (wordmark), support (headline, actions), static (everything else) |
| caveman | yes | Chat replies only |

Installed but not used, and why: `emil-design-eng`, `apple-design`, `animation-performance`,
`review-animations`, `improve-animations`, `web-design-guidelines`, `mobile-native`, `break-ui`,
`vercel-react-best-practices`, `vercel-react-view-transitions` (review and audit passes that were
not run in this session); `write-swift`, `animate-expo`, `vercel-react-native-skills`, `ask-sonner`,
`gestures`, `deploy-to-vercel`, `vercel-cli-with-tokens`, `vercel-optimize` (not applicable: no
native app, no Sonner, no deploy requested). The project's 40-odd topic skills under
`.claude/skills` (app-shell, color-mode-and-theme, and so on) are directories without a loaded
`SKILL.md` in this session and were not read.

## 3. Reference analysis

### Local images (`referr/`, plus the image in the project root)

| Image | Used for |
|---|---|
| "Introducing Zesk" poster, red on cream | Palette, wordmark weight, the tagline, the closing section (the poster, inverted) |
| Zesk billboard on a Mumbai street (two crops) | The hero's scroll scene |
| Three dashboard screenshots (payout review, submission review, creators) | Product shell: grouped sidebar with captions, pill tabs with counts, rounded neutral surfaces, compact stat groups. Their brand colours were not copied |

Not used, as instructed: skateboard photograph (`public/art/skate-session.jpg` is still on disk but
no longer referenced), record artwork, sample payout calculator, campaign brief board, LIMAT branding.
The interactive payout estimator remains on the campaign page, where it uses that campaign's real rate.

### Mobbin

All nine Mobbin URLs return a JavaScript shell with only the page title. No screens, screenshots or
flows could be read, and no login was attempted. Nothing below comes from Mobbin.

What was read instead is the public HTML of each company's own site (no scripts executed, so colour,
type and real animation behaviour are unverified). Four of the nine site matches are confident
(Duna, General Intelligence Company, Legora, Polar); Daylight, Fruitful, ISO Meet and Agentcard are
probable; Cloudstudio could not be identified.

| Pattern seen in markup | Where | Adaptation |
|---|---|---|
| Floating pill nav, 3 to 4 centred links, one action | GIC, Daylight, Agentcard | Landing nav bar |
| Short headline, then a longer statement as the second beat | GIC, Daylight, Duna | Hero, then the "What Zesk is" sentence |
| Pinning with plain `position: sticky` in a tall wrapper | Daylight, GIC, Fruitful, Legora | Hero and story scenes |
| Pinned scenes gated behind a motion-safe check | Daylight | Scenes only run with motion allowed and on suitable viewports |
| Numbered step sequence as the narrative spine | Polar, Fruitful | Four-step story |
| Statement plus one action directly above the footer | GIC | Closing section |
| Toggleable sidebar next to a sticky top bar | Polar | Product shell |

Smooth-scroll libraries (Lenis, seen on three sites) were deliberately not adopted: native scrolling is kept.

## 4. Landing page

Direction: the billboard. One red field, one cream wordmark, and a single scene in which that field
turns out to be a hoarding on a Mumbai street. Everything else on the page is quiet.

| # | Section | Ground | Motion |
|---|---|---|---|
| 1 | Hero | red, then the photograph | Load: wordmark letters rise in a mask (70ms stagger), headline and actions follow. Scroll: pinned for about 1.3 screens; the red field's edges pull in to the billboard's exact position, then it dissolves into the painted one |
| 2 | What Zesk is | cream | The sentence fills in word by word with scroll position |
| 3 | Four steps | ivory | Pinned; copy on the left, one red frame on the right whose panel changes per step; passed panels leave upward, coming ones wait below |
| 4 | Creators and brands | cream | None |
| 5 | Rewards | red | Heading stays in place while the four facts scroll (CSS sticky) |
| 6 | Open campaigns | ivory | Cover zoom on hover |
| 7 | Close | cream | Red wordmark rises once when it enters |
| 8 | Footer | ink | None |

Story panels show the first open campaign from the API (title, brand, rate, budget, required tags,
platforms) and an example settlement computed by the same `allocateCpm` and fee code the product uses.
With no campaigns they show structure without numbers, and section 6 is omitted.

### How scroll motion works

- `components/landing/scroll-scene.tsx` writes real scroll progress to `--p` on the section and the
  current step to `data-step`. CSS maps those to clip-path, opacity and transform. There is no
  timeline, so scrolling back plays the scene in reverse by construction.
- One passive scroll listener per scene, one write per animation frame, and only while the section is
  within 25% of the viewport (IntersectionObserver). Listeners, observers and the frame are released
  on unmount and when the scene switches off.
- Scrolling is native. Nothing intercepts the wheel or touch.
- A scene is "live" only when script has run, motion is allowed, and its media query matches:
  hero `(min-width: 900px) and (min-aspect-ratio: 1/1)`, story `(min-width: 900px) and (min-height: 700px)`.
  Otherwise the section is ordinary flow: the hero is one screen with the photograph below it, and
  the four steps stack with their panels inline. Phones never get the desktop choreography.
- Hero geometry is measured, not eyeballed: the billboard and wordmark bounds were read from the
  photograph's pixels and the brand face's metrics from the browser, then written as container-relative
  CSS so the type lands on the paint at any landscape size.

## 5. Product

- `(product)` route group with one shell (`components/shell.tsx`) for Discover, campaign pages and
  the creator, brand and admin workspaces. The sidebar no longer remounts between pages.
- Sidebar: grouped items with visible captions; a dedicated collapse button (`aria-expanded`, never a
  link); collapsed state shows a caption beside the icon on hover or keyboard focus; state persists.
  Navigation follows the signed-in role. Below 1024px it becomes a drawer with focus trap and Escape.
- Profile opens `/app/profile` (account details, theme, motion setting).
- Discover: featured campaign, campaigns grouped by specialty with chip filters, search, filters and
  sorting in a side panel that is closed by default, active filters shown as removable chips.
- Campaign page: same content and join logic, restyled; sticky join panel; mobile action bar.
- Auth: one red brand panel carries the identity across; the form is neutral. Successful sign-in and
  sign-up still go to Discover.
- Workspaces (creator overview, submissions, wallet, brand overview, new campaign, review queue,
  admin console): re-themed through tokens and shared primitives, with fixes for contrast, 12px
  minimum text, all-caps labels and hard-coded chart colours. Their layouts and logic are unchanged.

## 6. Verification (run on 1 Dec 2026, Windows 11, Chromium)

| Check | Result |
|---|---|
| `pnpm --filter @clipx/web typecheck` | pass |
| `pnpm --filter @clipx/web lint` | pass |
| `pnpm --filter @clipx/web build` | pass, 15 routes |
| `pnpm test:unit` | 37 of 37 pass |
| Playwright `chromium` project | 14 pass, 1 fail (see below) |
| Playwright `mobile` project | not run: WebKit is not installed on this machine |
| `test:financial`, `test:integration` | not run: they write to the database the app was using, and no backend code changed |

The failing e2e test (`wallet.spec.ts`, first test) looks for the text "Available to withdraw"; the
wallet page says "Available balance". That wording was not touched in this pass.

Three e2e expectations were updated: the home heading and action text (new copy), the sandbox line
(now "Sandbox pilot. No real money moves."), and the campaign slug and rate in the detail test, which
pointed at a slug the seed does not create (`the-monsoon-reset`, now `monsoon-reset-glow-theory`).

Scripted browser checks, all passing:

- Sidebar toggle changes state, keeps the URL, sets `aria-expanded`, survives reload.
- Theme switches in one click with no menu or dialog, and holds on the next route.
- Profile link reaches `/app/profile` and shows the account email.
- Filter panel: absent until opened, focus moves inside, Escape closes, focus returns to the trigger;
  platform plus sort produce `?platform=TIKTOK&sort=rate`, two results, removable chips, and "Clear all" restores six.
- Specialty chip narrows to that specialty.
- Form sign-in lands on `/discover`; a signed-out visit to `/app/wallet` redirects to `/login?next=...`.
- Landing: hero progress runs 0 to 1 and back to 0, story steps go 0,1,2,3 and back, no horizontal
  overflow at 1440 or 390, scenes are off at 390px and under reduced motion, where all text is fully visible.
- Mobile landing menu and product drawer open and close with Escape.
- No horizontal overflow on any captured route. No page errors.

Looked at by eye in screenshots (`docs/redesign/shots/`): landing at 1440 (hero start, middle, end,
statement, story steps, full page with motion off) and at 390; Discover light and dark; creator
overview; wallet dark; brand overview with the sidebar collapsed; campaign page; login. Captured
but not reviewed by eye: review queue, wallet at 390.

## 7. Known limitations

- During the last sixth of the hero scene the live wordmark and the painted one overlap with a few
  pixels of ghosting, because the two letterforms are not identical. It reads as a dissolve.
- Not tested: Safari and Firefox, real phones, screen readers, 200% zoom, Lighthouse, frame rate
  under load. Keyboard was checked for the filter panel and menus only. Contrast was calculated for
  the token pairs, not audited page by page.
- The collapsed-sidebar caption was confirmed on hover styling; on programmatic focus it did not
  show, which is expected for `:focus-visible`, but keyboard Tab was not separately confirmed.
- Workspace pages were re-themed, not redesigned. Admin, new campaign and submissions were not
  reviewed by eye in this pass.
- Campaign creation, submission, review decisions and withdrawals were not exercised end to end.
  Their code paths are unchanged.
- `local-db.ts` will create a WIN1252 database again on a fresh Windows machine. It should create
  the database as UTF8.
- Specialty labels on Discover come from a slug map for the six demo campaigns, with content type
  as the fallback. The API has no specialty field.
- `@fontsource-variable/arimo` is no longer imported and can be removed. The repository holds no
  licence file for the bundled Archivo and Newsreader fonts (both are OFL upstream).
- Storybook was not rebuilt.
- Old files from the previous pass were deleted (they are in the backup): `site-header`,
  `site-footer`, `discover-rail`, `creator-journey`, `marketplace-cover`, `campaign-index`,
  `brief-search`, `homepage.css`, `product-theme.css`, `foundation.css`.
