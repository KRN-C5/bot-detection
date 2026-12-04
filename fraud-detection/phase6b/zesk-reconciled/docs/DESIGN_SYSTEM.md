---
status: active
verified_against: apps/web/src/app/globals.css, apps/web/src/components/ui.tsx, apps/web/src/components/tokens.stories.tsx
owner: design
---

# Design System

Brand: CLIPX. Direction: black and glossy gold. Light theme: white and gold. Every color, radius, and space value is a token. Components never use raw hex.

## 1. Color

### 1.1 Brand

| Token | Light | Dark | Use |
|---|---|---|---|
| `--brand` | `#D4A843` | `#E8C25A` | Primary fill, focus ring, active state |
| `--brand-hover` | `#B8912F` | `#F0D07A` | Hover on brand fill |
| `--brand-ink` | `#0B0B0B` | `#0B0B0B` | Text and icons on brand fill |
| `--brand-text` | `#8A6A1F` | `#E8C25A` | Brand-colored text on page |
| `--brand-soft` | `#FBF3DC` | `#2A2314` | Tinted background |
| `--brand-border` | `#E8D8A8` | `#4A3D1C` | Tinted border |

Contrast, measured:

| Pair | Ratio | Verdict |
|---|---|---|
| `#D4A843` fill with `#0B0B0B` ink | 9.5:1 | AA and AAA |
| `#8A6A1F` text on `#FFFFFF` | 5.0:1 | AA |
| `#D4A843` text on `#FFFFFF` | 2.2:1 | **Forbidden for text** |
| `#E8C25A` text on `#0B0B0B` | 8.9:1 | AAA |

Gold is a fill. Never set body copy in `--brand` on light surfaces.

### 1.2 Surfaces

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#FFFFFF` | `#0B0B0B` |
| `--bg-sunken` | `#FAF9F6` | `#050505` |
| `--surface` | `#FFFFFF` | `#141414` |
| `--surface-2` | `#F5F4F1` | `#1C1C1C` |
| `--border` | `#E7E5E1` | `#262626` |
| `--border-strong` | `#D6D3CC` | `#3A3A3A` |
| `--text` | `#121212` | `#F5F4F2` |
| `--text-secondary` | `#3D3D3D` | `#C9C7C2` |
| `--text-muted` | `#5C5C5C` | `#9A9A9A` |

### 1.3 Status

| Token | Light | Dark | Meaning |
|---|---|---|---|
| `--success` | `#15803D` | `#4ADE80` | Approved, paid |
| `--warning` | `#B45309` | `#FBBF24` | Pending, attention |
| `--danger` | `#B91C1C` | `#F87171` | Rejected, failed |
| `--info` | `#1D4ED8` | `#60A5FA` | Neutral information |

Status always pairs color with an icon or label. Color alone never carries meaning.

### 1.4 Payout models

| Model | Token | Light | Dark |
|---|---|---|---|
| CPM | `--model-cpm` | `#2F5BEA` | `#6B8CFF` |
| Retainer | `--model-retainer` | `#B8912F` | `#E8C25A` |
| Per post | `--model-post` | `#15803D` | `#4ADE80` |
| Pool | `--model-pool` | `#7C3AED` | `#A78BFA` |

Retainer uses a darker gold than `--brand` so it reads as a category, not an action.

### 1.5 CSS

```css
:root {
  --brand: #D4A843;
  --brand-hover: #B8912F;
  --brand-ink: #0B0B0B;
  --brand-text: #8A6A1F;
  --brand-soft: #FBF3DC;
  --brand-border: #E8D8A8;

  --bg: #FFFFFF;
  --bg-sunken: #FAF9F6;
  --surface: #FFFFFF;
  --surface-2: #F5F4F1;
  --border: #E7E5E1;
  --border-strong: #D6D3CC;

  --text: #121212;
  --text-secondary: #3D3D3D;
  --text-muted: #5C5C5C;

  --success: #15803D;
  --warning: #B45309;
  --danger: #B91C1C;
  --info: #1D4ED8;

  --model-cpm: #2F5BEA;
  --model-retainer: #B8912F;
  --model-post: #15803D;
  --model-pool: #7C3AED;

  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 24px;
  --radius-pill: 999px;

  --shadow-sm: 0 1px 2px rgb(0 0 0 / 0.05);
  --shadow-md: 0 4px 16px rgb(0 0 0 / 0.08);
  --shadow-lg: 0 12px 32px rgb(0 0 0 / 0.12);
}

[data-theme="dark"] {
  --brand: #E8C25A;
  --brand-hover: #F0D07A;
  --brand-text: #E8C25A;
  --brand-soft: #2A2314;
  --brand-border: #4A3D1C;

  --bg: #0B0B0B;
  --bg-sunken: #050505;
  --surface: #141414;
  --surface-2: #1C1C1C;
  --border: #262626;
  --border-strong: #3A3A3A;

  --text: #F5F4F2;
  --text-secondary: #C9C7C2;
  --text-muted: #9A9A9A;

  --success: #4ADE80;
  --warning: #FBBF24;
  --danger: #F87171;
  --info: #60A5FA;

  --model-cpm: #6B8CFF;
  --model-retainer: #E8C25A;
  --model-post: #4ADE80;
  --model-pool: #A78BFA;

  --shadow-sm: none;
  --shadow-md: 0 4px 16px rgb(0 0 0 / 0.5);
  --shadow-lg: 0 12px 32px rgb(0 0 0 / 0.6);
}
```

## 2. Typography

| Role | Font | Size | Weight | Tracking | Line height |
|---|---|---|---|---|---|
| Marketing hero | Geist | 56 to 72 px | 700 | -0.03em | 1.05 |
| Page title | Geist | 28 to 36 px | 700 | -0.02em | 1.15 |
| Section heading | Geist | 22 to 28 px | 600 | -0.01em | 1.25 |
| Card heading | Geist | 16 to 18 px | 600 | 0 | 1.35 |
| Body | Geist | 14 to 16 px | 400 | 0 | 1.5 |
| UI label | Geist | 13 to 14 px | 500 | 0 | 1.4 |
| Metadata | Geist | 12 to 13 px | 500 | 0 | 1.4 |
| Financial figure | Geist Mono | 16 to 40 px | 600 | -0.01em | 1.1 |
| Quote | Newsreader | 28 to 44 px | 400 | -0.01em | 1.25 |

Rules:

1. Body text stays at or above 14 px. 12 px is metadata only.
2. Financial figures use tabular numerals: `font-variant-numeric: tabular-nums`.
3. Line length stays under 80 characters. Serif body gets 0.05 more line height.
4. No all-caps labels. No single-word color accent inside a headline.
5. One type family for UI plus one serif for quotes plus one mono for figures.

Fonts load through `next/font` from Google Fonts. Geist, Newsreader, Geist Mono.

## 3. Spacing

Base unit 4 px. Scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 120.

| Context | Value |
|---|---|
| Marketing container | 1280 px |
| App content max | 1440 px |
| Sidebar expanded | 248 px |
| Sidebar collapsed | 72 px |
| Header | 64 px |
| Card padding | 20 to 24 px |
| Section gap, marketing | 80 to 120 px |
| Form field gap | 16 px |

## 4. Radius and elevation

| Element | Radius |
|---|---|
| Input, small chip | 8 px |
| Card | 12 to 16 px |
| Panel, modal | 16 to 24 px |
| Button | 10 px, or pill for marketing |
| Avatar | pill |

Borders carry structure. Shadows appear only on floating layers: dropdowns, modals, popovers, and the sticky campaign summary.

## 5. Components

Required components, each with default, hover, focus, active, disabled, loading, error, and empty states where applicable.

**Inputs**: text, number, currency, search, select, multi-select, date, platform picker, file upload, drop zone.

**Actions**: button, icon button, split button, link, permission-aware action menu.

**Containers**: card, panel, slide-over, modal, confirmation dialog, popover, tooltip, accordion, tabs, breadcrumbs, pagination.

**Data**: table, sortable column, stat tile, progress bar, badge, timeline, chart, skeleton, empty state, error state, toast.

**Domain**: campaign card, brand card, creator card, video preview card, budget bar, earnings card, wallet card, transaction receipt, fraud evidence panel.

Every interactive element has a 44 by 44 px minimum touch target. Focus ring: 2 px `--brand` with 2 px offset, visible on both themes.

## 6. Motion

| Purpose | Duration | Easing |
|---|---|---|
| Micro feedback | 120 ms | ease-out |
| Menu, tooltip | 160 ms | cubic-bezier(0.2, 0, 0, 1) |
| Panel, modal | 220 ms | cubic-bezier(0.2, 0, 0, 1) |
| Page transition | 240 ms | cubic-bezier(0.2, 0, 0, 1) |

Rules:

1. Motion answers an action or reveals state change. No decorative entrance on every section.
2. One orchestrated moment per page at most.
3. Animate transform and opacity. Never animate width, height, or top.
4. `prefers-reduced-motion: reduce` removes non-essential motion and keeps opacity changes.

## 7. Layout

Breakpoints: 320, 375, 390, 480, 768, 1024, 1280, 1440, 1920.

| Viewport | Shell |
|---|---|
| below 768 | Bottom tab bar, 5 items, drawer for the rest |
| 768 to 1023 | Collapsed sidebar, 72 px |
| 1024 and above | Expanded sidebar, 248 px |

No horizontal overflow at any width. Tables become cards below 768.

## 8. Accessibility contract

1. WCAG 2.2 AA for text, controls, and focus.
2. Keyboard path for every action, including menus, tabs, dialogs, and the filter drawer.
3. Dialogs trap focus, close on Escape, and return focus to the opener.
4. Errors appear next to the field and in a summary at the top of long forms.
5. Status uses icon plus text plus color.
6. `aria-live` for async results, toasts, and balance changes.
7. Charts have a table alternative and a text summary.
8. Reduced motion respected. No autoplay video with sound.

## 9. Copy rules

1. Name things by what the user controls. "Notifications", not "webhook config".
2. A button says what happens. "Publish campaign", not "Submit".
3. The same action keeps the same word through the flow.
4. Errors state what failed and how to fix it. No apologies, no vagueness.
5. Empty states invite the next action.
6. Demo data is labelled "Demo" wherever a number could be mistaken for a real platform statistic.
7. Currency shows as `₹12,500` with Indian digit grouping.
