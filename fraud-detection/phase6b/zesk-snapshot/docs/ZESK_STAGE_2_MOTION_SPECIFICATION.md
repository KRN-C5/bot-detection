# Zesk Stage 2: motion specification

Written 1 Dec 2026. Tokens are in `apps/web/src/app/styles/tokens.css`. The scroll primitive is
`apps/web/src/components/landing/scroll-scene.tsx`.

## 1. Principles

1. Motion has a named job: feedback, spatial continuity, state change, or explanation. Explanation
   is allowed on public pages only.
2. Public pages get a small number of authored scroll moments. There is no fade-in applied to every
   section, card or list row.
3. The product is fast first. Nothing in it lasts longer than 420ms, and nothing animates in
   response to a keyboard shortcut.
4. Transform and opacity only. `clip-path` is allowed in the landing hero. No animated width,
   height, margin, top or left, except the sidebar width (section 5).
5. Entrances ease out; on-screen movement eases in-out; exits are shorter than entrances and leave
   the way they came.
6. Scrolling is native. No wheel or touch interception, no smooth-scroll library.
7. Everything is readable with script off and with motion off.

## 2. Tokens

| Token | Value | Use |
|---|---|---|
| `--dur-instant` | 90ms | press |
| `--dur-fast` | 160ms | hover, tabs, overlays, tooltips |
| `--dur-base` | 240ms | cards, route content, sidebar, toasts |
| `--dur-slow` | 420ms | drawers, sheets, story panels |
| `--dur-hero` | 900ms | wordmark entrance, once per load |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | entrances, press release |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | movement on screen |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | drawers and sheets |

Stagger: 70ms between wordmark letters, nothing else is staggered. Press scale 0.97. Card lift 2px.
Cover zoom 1.03. Parallax limit 40px.

## 3. Landing page

### 3.1 Hero entrance (on load, once)

| Element | Role | Starts | Duration | Motion |
|---|---|---|---|---|
| Wordmark letters Z, e, s, k | Lead | 120, 190, 260, 330ms | 900ms | rise from 104% inside a clipping mask |
| Navigation bar | Support | 150ms | 600ms | fade, 12px drop |
| Headline, supporting line, actions | Support | 520ms | 700ms | fade, 14px rise, as one block |
| Photograph, field | Static | | | none |

The headline block moves as one unit; its children are not staggered. Total time to a usable hero is
under 1.3s and the actions are clickable from first paint.

### 3.2 Scroll scenes

All scenes use `ScrollScene`, which writes scroll progress `--p` (0 to 1) and, where stepped,
`data-step` on the section. A scene is live only when script has run, motion is allowed and its
media query matches; `data-scene="live"` is the CSS hook.

| | Hero: field to billboard | Statement fill | Campaign journey |
|---|---|---|---|
| Purpose | Establish the brand in the physical world | Pace the one-sentence definition | Explain discover, create, submit, earn |
| Trigger | Section top reaches viewport top | Section enters the lower 10% of the viewport | Section top reaches viewport top |
| Range | 1.3 viewport heights of pinned scroll | Until the section's end passes 35% from the top | 2.8 viewport heights of pinned scroll, four equal steps |
| Animated | Field `clip-path: inset()` from 0 to the billboard rectangle over `p` 0.06 to 0.76; field opacity 1 to 0 over the last 0.16; copy opacity 1 to 0 over the first 0.09 | Per-word opacity 0.16 to 1, a four-word soft edge moving with `p` | Per step: panel opacity and 28px vertical offset, 420ms; step badge and heading colour, 240ms |
| Mapping | Linear with scroll position | Linear with scroll position | Thresholds at 25, 50, 75%; transitions are time based |
| Reverse | Same mapping backwards | Same mapping backwards | Passed panels return from above, later ones leave downward |
| Live when | Width 900px and up, landscape | Always, unless motion is reduced | Width 900px and up, height 700px and up |
| Otherwise | One-screen hero, photograph below in flow | Sentence fully visible | Four steps stacked, each followed by its panel |
| Reduced motion | Not live | Not live | Not live |
| Cleanup | Remove listeners, observer and frame; remove `--p`, `data-step`, `data-scene` | Same | Same |
| Cost | One clip-path and two opacity changes per frame on one element | About 25 opacity changes per frame | No per-frame work beyond one attribute when the step changes |

Shared rules: one passive scroll listener per scene, one write per animation frame, and no work
while the section is more than 25% of a viewport away. Pinning is CSS `position: sticky` inside a
taller section, so entering and leaving never jumps. No scene changes the document height after
hydration in the first viewport.

### 3.3 Pay-per-view explainer (new in Phase 2)

Purpose: show the sequence brand publishes a brief, creator posts, Zesk checks rules and view
quality, eligible views accrue, payout is recorded.

- Form: one canvas scene with five stations on a line. Small view tokens travel from the post
  station through two gates (Rules Checker, Live Bot Detection). Tokens that pass continue and fill
  a counter; tokens that fail drop out of the line and fade. At the last station the counter
  resolves into a recorded payout row.
- Labels: five short, stationary HTML labels positioned over the stations, plus an ordered list
  under the scene with the same five steps in text. The canvas is `aria-hidden`; the list is the
  accessible content.
- Trigger: the scene module is loaded when the section is within one viewport (IntersectionObserver)
  and the loop runs only while the section intersects. It pauses when the tab is hidden.
- Control: a pause and play button, because the loop runs longer than five seconds.
- Fallback: a static inline SVG diagram of the same five stations when motion is reduced, when WebGL
  is unavailable, when `navigator.connection.saveData` is set, or under 560px width.
- Budget: one WebGL context, under 200 instanced tokens, no post-processing, device pixel ratio
  capped at 2, renderer disposed on unmount.
- Dependency: `three`, loaded with a dynamic import so it is not in the page's first load.

### 3.4 Other landing motion

| Element | Motion |
|---|---|
| Rewards heading | CSS sticky while its four facts scroll. No script |
| Closing wordmark | Letters rise once when 15% of the section is visible; same curve and stagger as the hero |
| Buttons | Colour 160ms, press scale 0.97 in 90ms |
| Campaign covers | Zoom to 1.03 in 600ms on hover, pointer devices only |
| Navigation bar | Background and text colour 240ms when the hero leaves the viewport |
| Mobile sheet | Fade and 3% drop in 420ms, out in 240ms |
| Questions (disclosure) | Native `details`; chevron rotates 160ms; content is not height-animated |

## 4. Public creator and agency pages

Hero entrance as in 3.1 without the wordmark (headline block only). No pinned scenes. The Discover,
Post, Earn sequence reuses the journey panels in flow layout. The demo form has no decorative motion:
step changes crossfade in 160ms, and errors appear without animation.

## 5. Product

| Interaction | Specification |
|---|---|
| Route change | Content region fades and rises 6px in 240ms. Sidebar and top bar do not move |
| Card to campaign page | Cover is a shared element through cross-document View Transitions, 240ms, where the browser supports it |
| Sidebar collapse | Width and content offset change together in 240ms. This is the one layout animation in the product; it is user-triggered and infrequent. Labels fade in 160ms |
| Collapsed caption | Fade and 4px slide in 160ms on hover or keyboard focus |
| Filter panel, navigation drawer | Slide in from their edge in 420ms, out in 240ms. Overlay fades in 160ms |
| Dialog | Scale from 0.97 with fade in 240ms; out with fade only in 160ms |
| Dropdown | Scale from 0.97 at the trigger corner in 160ms; none when opened from the keyboard |
| Campaign card | Lift 2px, cover zoom 1.03, pointer devices only |
| Tabs | Panel fades in 160ms. The track does not slide |
| Chart entry | Bars grow from the baseline, lines draw, 400ms, once when first visible |
| Chart update | Crossfade 160ms on range or filter change |
| Loading | Skeleton opacity pulse, 1.4s, alternate |
| Status change | Badge crossfades to its new state in 160ms and a toast confirms. Optimistic updates roll back with an error toast |
| Theme switch | Colours change in one frame with transitions suspended; the icon rotates in over 240ms |
| Toast | Rises 12px with fade in 240ms; leaves with fade in 160ms |
| Numbers | Balances and totals do not count up. They change in place |

## 6. Reduced motion, accessibility and performance

- `prefers-reduced-motion: reduce` and the in-app "Always reduce motion" setting both set every
  animation and transition to effectively zero and remove delays. Scroll scenes do not start.
- Nothing depends on an animation finishing: content is in the DOM and visible by default, and
  hidden-until-revealed states are applied only after script has run.
- Focus is never moved by an animation. Overlays return focus to their trigger.
- Hover motion is inside `@media (hover: hover) and (pointer: fine)`.
- No continuous animation other than skeletons and the explainer loop, and the loop has a pause control.
- No animated blur. `backdrop-filter` is used on the top bar only and is static.
- No layout shift from motion: animated elements reserve their final box.
- Effects, observers, listeners, frames and WebGL resources are released on unmount and when a
  scene's media query stops matching.

## 7. Acceptance criteria

1. With motion reduced, every public and product page shows all content with no pinned sections and
   no element left at partial opacity.
2. Scrolling the landing page down and back up returns every scene to its starting state.
3. No horizontal scrollbar at 320, 390, 768, 1024, 1440 and 1920px.
4. The landing page is usable (actions clickable, headline readable) within 1.3s of first paint.
5. The explainer module is not in the landing page's initial script; it loads when its section nears.
6. Collapsing the sidebar does not navigate and completes within 240ms.
7. No animation in the product exceeds 420ms.
8. Opening a dialog, drawer or sheet by keyboard and closing it with Escape returns focus to the trigger.
