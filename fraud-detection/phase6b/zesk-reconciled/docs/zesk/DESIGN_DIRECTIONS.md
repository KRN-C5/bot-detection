---
status: proposed
verified_against: docs/zesk/concepts/direction-a-ledger.png, docs/zesk/concepts/direction-b-cut.png, docs/zesk/concepts/direction-c-commons.png
owner: design
---

# Zesk — Three Creative Directions

Three original directions, each built from the same brief but with a different relationship between **culture**, **money**, and **proof**. Every image is a 1440 × 900 desktop hero rendered at 2× from real HTML and CSS, not an AI-generated mockup. That keeps the typography, spacing, and numbers exact.

The type-only `ZESK` wordmark with the red dot is a placeholder. The supplied logo was not available. Do not ship the placeholder as the final mark.

---

## Direction A — The Ledger

**One line:** A fair price for attention.

**Design philosophy.** Zesk is the rare creator platform that behaves like a serious financial product without losing its cultural edge. The page reads like a well-set editorial page and a campaign statement at the same time. Warm paper reduces the coldness of fintech. Carbon gives the numbers authority. Red marks the moment where attention becomes money.

![The Ledger hero](./concepts/direction-a-ledger.png)

### Palette

| Token | Hex | Use |
|---|---|---|
| Paper | `#F4EFE6` | Primary canvas |
| Paper raised | `#FBF8F1` | Statements, product surfaces |
| Carbon | `#12110F` | Primary text, rules, dark actions |
| Red | `#C22E21` | Primary accent, key figures, active actions |
| Red deep | `#9E2419` | Small accent text, hover |
| Stone | `#D9D0C1` | Dividers, muted surfaces |
| Muted | `#6F685D` | Secondary copy |

**Contrast:** carbon on paper `16.48:1`; red on paper `4.95:1`; paper on red `5.42:1`; muted on paper `4.81:1`. Body copy passes AA; red is safe for normal-size text, not only large display.

### Typography

| Role | Face | Size / line height | Weight |
|---|---|---|---|
| Hero display | Newsreader | 91 / 0.90, -4.5% tracking | 300 |
| Section display | Newsreader | 56 / 0.96 | 300 |
| UI / body | Manrope | 14 / 1.7 | 400 |
| Navigation | Manrope | 12 / 1.0 | 600 |
| Data / labels | IBM Plex Mono | 8–10 / 1.4 | 400–500 |
| Financial figure | IBM Plex Mono | 18 / 1.0, tabular | 500 |

The italic Newsreader is reserved for one emphasised phrase. It is not used for every heading.

### Layout and components

- 12-column grid, 48px outer margins, 24px gutters, 8px spacing base.
- The hero is a 54/46 split: argument on the left, evidence on the right.
- The campaign statement is the signature component: square corners, 1px carbon border, offset paper shadow, dotted ledger rows, a rotated verification stamp, and a mono footer.
- Buttons are 44–48px high with 0–2px radius. Pills are limited to status dots.
- Campaign discovery uses a horizontal editorial strip with hairline dividers, not a card grid.
- No gradients, glows, or glass. Depth comes from one offset shadow and rules.

### Motion

- Page entrance: headline lines reveal through 100% clipping masks, 620ms, `cubic-bezier(0.16, 1, 0.3, 1)`, 70ms stagger.
- Statement panel: 14px rise and opacity, 520ms, 180ms delay.
- Ledger rows: 40ms stagger on first view; no count-up on static marketing numbers.
- Hover: buttons shift background in 160ms; campaign rows draw a 1px underline from left to right in 240ms.
- Scroll: 2–3% parallax on the statement only. No pinned hero.
- Reduced motion: masks become opacity-only; all transforms removed.

### Why it works

It is the only direction where "verified views" and "every paisa accounted for" feel native to the visual language. It also extends naturally into dashboards, statements, payout receipts, and admin tables without a second design system.

**Risk:** it can drift toward a financial newspaper. The campaign strip and red accents must carry enough creative energy. Creator stories need photography or campaign artwork later.

---

## Direction B — The Cut

**One line:** Post. Prove. Paid.

**Design philosophy.** Zesk is a cutting room for the creator economy. The page has the rhythm of an edit: hard cuts, a moving timeline, typographic frames, and a red splice that separates the claim from the proof. It is the most explicitly creator-native direction and the most likely to stop a scroll.

![The Cut hero](./concepts/direction-b-cut.png)

### Palette

| Token | Hex | Use |
|---|---|---|
| Carbon | `#0D0D0C` | Primary canvas |
| Cream | `#F4EFE5` | Primary text, light campaign frame |
| Signal red | `#EF3E2E` | Splice, active campaign, primary accent |
| Red dark | `#B52318` | Hover, depth |
| Fog | `#A39D90` | Secondary copy, metadata |

**Contrast:** cream on carbon `16.97:1`; signal red on carbon `5.00:1`; carbon on signal red `4.92:1`. Red buttons use carbon labels, not white, to preserve AA at 12px. Red is not used for small body copy on carbon.

### Typography

| Role | Face | Size / line height | Weight |
|---|---|---|---|
| Hero display | Archivo, 112% width | 126 / 0.82, -5.5% tracking | 750 |
| Campaign title | Archivo | 31 / 0.92 | 700 |
| Body | Manrope | 13 / 1.65 | 400 |
| Metadata | IBM Plex Mono | 8 / 1.6 | 400 |
| Rate | Archivo | 23 / 1.0 | 700 |

### Layout and components

- Full-bleed carbon hero with a broken editorial grid.
- The headline is set as three stacked frames. A red splice cuts across the composition at a −1.1° angle.
- Campaign cards behave like film frames: fixed 16:9-ish proportions, index numerals, mono metadata, a single circular arrow.
- One light card interrupts the dark rail to create rhythm and reading contrast.
- No rounded cards; the only circle is the directional action.

### Motion

- Hero type enters by clip-path wipe, 600ms per line, 60ms stagger.
- Red splice travels 40px horizontally on first load, then settles, 700ms.
- Campaign rail enters from 24px right with 50ms stagger.
- Hover: frame lifts 4px, image crop scales 1.03, arrow rotates 45°.
- Scroll: headline lines move at different rates (0.96 / 1.0 / 1.04); the campaign rail can move horizontally while the section is pinned on desktop.
- Mobile: no pinning, no horizontal trap; cards become a vertical stack with the same type hierarchy.
- Reduced motion: rail appears in place, splice does not travel, no parallax.

### Why it works

It gives Zesk a loud, ownable launch voice and makes campaign discovery feel like content rather than a database. It is the strongest direction for social, launch films, and creator acquisition.

**Risk:** the darkness and scale can overpower the product. It is less naturally suited to long dashboard sessions, and a red-heavy system makes error states harder to separate from brand emphasis.

---

## Direction C — The Commons

**One line:** You make the culture. Keep the value.

**Design philosophy.** Zesk is a public market for attention, not a private exchange. The visual language borrows from printed campaign posters, Indian street typography, ticket stubs, and paste-up bills. The tone is warm, human, and a little defiant. Money is shown as a released payout, not a dashboard abstraction.

![The Commons hero](./concepts/direction-c-commons.png)

### Palette

| Token | Hex | Use |
|---|---|---|
| Cream | `#EFE8DC` | Primary canvas |
| Paper | `#F9F4E9` | Posters, raised surfaces |
| Carbon | `#171512` | Primary text, dark payout panel |
| Red | `#CF3022` | Culture field, poster emphasis |
| Red deep | `#A82318` | Small accent text, links |
| Sand | `#DBD1C1` | Rules, tape, secondary surfaces |
| Muted | `#6D6458` | Body copy |

**Contrast:** red on cream is `4.21:1`, so it is only used for large display or paired with red deep for small text. Red deep on cream is `5.91:1`. Paper on red is `4.90:1`. Muted on cream is `4.77:1`.

### Typography

| Role | Face | Size / line height | Weight |
|---|---|---|---|
| Hero display | Bricolage Grotesque | 86 / 0.88, -6% tracking | 650 |
| Poster display | Bricolage Grotesque | 47 / 0.85 | 650 |
| Body | DM Sans | 14 / 1.65 | 400 |
| Metadata | IBM Plex Mono | 7.5–9 / 1.4 | 400 |
| Payout figure | Bricolage Grotesque | 41 / 0.9 | 600 |

### Layout and components

- 12-column grid with a 52/48 split, but the right side is a composition rather than a panel.
- A large red field acts as the cultural backdrop. A tilted campaign poster and a dark payout receipt overlap it.
- The poster is built from typography, not a stock image. Campaign artwork can replace the type block later without changing the frame.
- Paper tape, registration marks, and slight rotations are used once or twice, never as a repeating motif.
- The bottom marquee is a campaign ticker, not decoration; it lists real open campaigns and rates.

### Motion

- Poster enters at −4° and settles to −2.3° over 700ms; payout receipt enters from 10px below, 80ms later.
- Red field scales from 0.96 to 1 on first view, 900ms, with no bounce.
- Headline lines reveal through vertical masks, 70ms stagger.
- Marquee moves at 28s per loop and pauses on hover/focus.
- Scroll: poster and payout move at 0.98 / 1.04 for a shallow depth effect. No pinning.
- Reduced motion: static composition; marquee becomes a scrollable list; rotations removed.

### Why it works

It is the most human and the most Indian of the three. It gives creators a sense of ownership and makes the payout feel tangible. It is also the most distinctive as a brand.

**Risk:** print collage is harder to systemise across 180+ routes. Multiple rotations and tapes become noise in dense dashboards. It is better as a marketing layer than as the core product UI.

---

## Comparison

Scores are design judgements against the brief, not user research.

| Criterion | A — The Ledger | B — The Cut | C — The Commons |
|---|---|---|---|
| Trust with brands | 5 | 3 | 4 |
| Creator energy | 3.5 | 5 | 4.5 |
| Financial legibility | 5 | 3.5 | 4 |
| Distinctiveness | 4.5 | 4.5 | 5 |
| Scalability to dashboards | 5 | 3.5 | 3 |
| Accessibility headroom | 5 | 3.5 | 4 |
| Launch / social potential | 3.5 | 5 | 4.5 |
| Long-term brand durability | 5 | 4 | 4 |

## Recommendation

**Choose Direction A — The Ledger.**

It is the strongest fit for a marketplace where the core promise is not "go viral" but "get paid correctly". It carries the existing product's editorial confidence, replaces the gold luxury signal with a working red, and scales from a marketing homepage to a payout statement without changing its logic. It is also the direction least likely to look like a generic creator platform.

The final direction should borrow two things:

1. **The Cut's campaign rail.** Use the horizontal, typographic campaign strip on the homepage and discovery page. It gives The Ledger the creative energy it needs without turning the whole product dark.
2. **The Commons' human copy and poster energy.** Use it for creator stories, campaign artwork, and launch moments. Do not introduce tape or rotation into the dashboard.

The result would be **The Ledger, sharpened**: warm paper, carbon type, one red, editorial scale, and a campaign rail that moves like an edit.

## What must be resolved before build

- Replace the placeholder wordmark with the supplied Zesk logo.
- Approve one direction in writing.
- Supply or commission campaign artwork and creator photography. The concepts intentionally use typography and UI, not stock imagery.
- Confirm the final red against the logo and any existing brand assets.
- Run a contrast and colour-blindness check on the chosen red in context.
- Decide whether the name is Zesk or Zesk × LIMAT; the current docs and product use LIMAT, but this brief uses Zesk only.

## Approval gate

No production page, component library, or dashboard is being rebuilt until a direction is approved. The next phase after approval is a full desktop homepage and a mobile composition in the selected direction, followed by the product UI set.

## Files

- `docs/zesk/concepts/direction-a-ledger.png`
- `docs/zesk/concepts/direction-b-cut.png`
- `docs/zesk/concepts/direction-c-commons.png`
- `docs/zesk/concepts/*.html` — exact source for each comp
- `docs/zesk/concepts/concept.css` — shared concept styles
- `scripts/capture-zesk-concepts.mjs` — reproducible 2× capture
