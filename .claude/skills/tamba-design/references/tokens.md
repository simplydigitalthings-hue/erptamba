# Tokens: Foundry Control Room

Dark is canonical: it is what ships in the cockpit today. Light uses the same hues, darkened until
every text and control pair passes WCAG AA. All values are verified by
`scripts/contrast-check.cjs`; if you change a value here, change it there too and re-run it.

## Surfaces and lines

| Role | Dark | Light | Use |
|---|---|---|---|
| canvas | `#121614` | `#eef1ee` | App and cockpit background behind cards |
| canvas-deep | `#0b0d0c` | `#e6eae7` | Optional outer chrome (mock stage, login backdrop) |
| rail | `#101312` | `#e6eae7` | Top bar, sidebar, tab strip |
| surface | `#161b19` | `#ffffff` | Cards, windows, panels |
| raised | `#1b221f` | `#f7f9f7` | Hover rows, active tab, popovers |
| inset | `#0f1312` | `#f3f5f3` | Inputs, segmented controls, chip backgrounds |
| line-soft | `#1f2523` | `#ebefec` | Row separators inside lists |
| line | `#29302d` | `#dfe4e0` | Card borders, dividers (decorative, exempt from 3:1) |
| line-strong | `#3d4945` | `#c5cdc8` | Section dividers, table header underline |
| control-border | `#6a7772` | `#7b8681` | Borders of inputs, selects, checkboxes (must be ≥3:1) |
| overlay | `rgba(0,0,0,.6)` | `rgba(24,32,29,.35)` | Modal backdrop |

## Ink

| Role | Dark | Light | Use |
|---|---|---|---|
| text | `#e4e8e6` | `#18201d` | Primary text, figures |
| secondary | `#b8c2be` | `#3e4a45` | Table body text, tooltip labels |
| muted | `#8e9b96` | `#56625d` | Secondary text, sub-lines, "party · date" |
| faint | `#84918c` | `#606b66` | Micro-labels, axis ticks, captions. The dimmest allowed text. |
| disabled | `#5c6763` | `#9aa49f` | Disabled controls only (exempt from contrast) |

The shipped cockpit used faint `#5f6b66` (3.1:1 on a card, which fails AA). It was raised to
`#84918c` in `cockpit-foundry.css` and the Chart.js tick colours in `dashboard.js`.

## Action (copper)

| Role | Dark | Light | Use |
|---|---|---|---|
| copper | `#c8843a` | `#9a5518` | Primary buttons, active tab text, links to actions |
| copper-hover | `#b07130` | `#82460f` | Hover/pressed primary |
| copper-tint | `rgba(200,132,58,.15)` | `rgba(154,85,24,.10)` | Active nav item, selected pill background |
| on-copper | `#121614` | `#ffffff` | Label on a copper button |
| focus | `2px solid copper` + `0 0 0 3px copper-tint` | same | `:focus-visible` on every control |

## Status

| Role | Dark (text/mark) | Light (text/mark) | Background | Border |
|---|---|---|---|---|
| success | `#34d399` | `#0f7a55` | `color-mix(in srgb, <c> 14%, transparent)` | `color-mix(<c> 35%)` |
| warning | `#f59e42` | `#9a5306` | same formula | same |
| danger | `#e07a77` (fill `#b94a48`) | `#b3352f` | same formula | same |
| info | `#6f9aa8` | `#2f6b7a` | same formula | same |

Age and urgency scale (pills, due dates): ≤1 day success, ≤5 days warning, >5 days danger.

## Data series (charts, KPI dots, share bars)

| Series | Dark | Light | Meaning |
|---|---|---|---|
| `--series-mfg` | `#7c6cf0` violet | `#5b4bd6` | Manufacturing (dcinv) |
| `--series-lab` | `#34d399` green | `#0b8a60` | Labour / job work (dcoutgoinginv) |
| `--series-pur` | `#f59e42` orange | `#c2620a` | Purchases / inward GRN |
| `--series-4` | `#ec4899` pink | `#d63384` | Extra KPI (invoices, critical stock) |
| `--series-5` | `#22d3ee` cyan | `#0e8aa8` | Extra KPI (dispatch value) |

Series colours overlap status green/orange on purpose (labour = green). Never put a status pill
next to a series mark of the same colour with a different meaning; use the type label instead.

Area fill: a vertical gradient from the series colour at `8c` alpha (top) to `1f` (bottom), line width
1.8, tension 0.4. Sparklines use a `73` alpha fade to transparent, a 1.6px line and a 3px blurred glow copy at 35% opacity.

## Heatmap scale (hex activity)

`#1f2523` (none), `#3b2f86`, `#7c6cf0`, `#ec4899`, `#f59e42`, `#facc15` (peak, with a 4px yellow
drop-shadow glow). Map values with `heatLevel(v, max)` from `public/analytics-helpers.js`.

## Typography

| Token | Value | Use |
|---|---|---|
| `--font-sans` | DM Sans 400-700 | All UI text |
| `--font-mono` | DM Mono 400-500, `font-variant-numeric: tabular-nums` | Amounts, codes, dates, counts, KPI values |
| `--font-serif` | Newsreader | Rare editorial accents (login, marketing), never in work screens |
| Page title | 22px / 600 / -0.01em | `.dash-an-header h2`, window titles |
| KPI value | 24px mono / 500 / -0.02em | Hero figures |
| Card title | 13px / 600 | Panel headings |
| Body | 12-13px | Tables, forms (`--text-sm` .8125rem, `--text-base` .875rem) |
| Micro-label | 10px / uppercase / 0.08em | Totals labels, stat labels, column headers |

Currency format: `Rs. ` + `toLocaleString("en-IN")`. Lists and documents use 2 decimals; KPIs use none.
Dates: `05 Dec` in compact UI and `05/11/2026` in documents (as the app already does).

## Spacing, radius, elevation

- Spacing: `--space-1|2|3|4|6|8` = 4 / 8 / 12 / 16 / 24 / 32px. Cockpit grid gap 14px, card padding 16x18px.
- Radius: cockpit cards 12px, segmented controls 8px (inner buttons 6px), pills `9999px`. Business windows and inputs keep `--radius-sm` 6px and `--radius-md` 8px.
- Elevation: none on cards (hairline borders instead). Only overlays use `--shadow-overlay`.

## z-index ladder (existing, keep)

`--z-window-base` 100, `--z-sticky-footer` 220, `--z-topbar` 400, `--z-popup` 2000,
`--z-workspace-modal` 5000, `--z-drawer` 11000, `--z-palette` 12000, `--z-post-save` 12500,
`--z-dialog-confirm` 13000, `--z-print-studio` 20000, `--z-toast` 30000.

## Mapping onto modern-theme.css (the app-wide restyle is a palette swap)

`public/modern-theme.css` (`@layer tokens`) defines palette tokens, and every semantic alias points
at them (for example `--bg-app: var(--steel-canvas)`, `--primary: var(--foundry-teal)`). Re-point the
palette in **both** blocks (`:root, [data-theme="light"]` and `[data-theme="dark"]`):

| modern-theme token | Foundry Control Room role |
|---|---|
| `--steel-canvas` | canvas |
| `--steel-rail` | rail |
| `--ledger-paper`, `--ledger-card` | surface |
| `--ledger-strip` | rail |
| `--ledger-inset` | inset |
| `--ledger-muted` | raised |
| `--ledger-overlay` | overlay |
| `--ink-primary` / `--ink-secondary` / `--ink-tertiary` / `--ink-muted` / `--ink-disabled` | text / secondary / muted / faint / disabled |
| `--hairline-subtle` / `--hairline-default` / `--hairline-strong` | line-soft / line / line-strong |
| `--hairline-focus` | copper |
| `--foundry-teal` / `-hover` / `-tint` / `-ink` | copper / copper-hover / copper-tint / on-copper |
| `--oxide-green`, `--brass-accent`, `--oxide-crimson`, `--cool-cobalt` (+ `-bg`, `-bd`) | success, warning, danger, info (+ 14% / 35% mixes) |
| `--focus-halo` | `0 0 0 3px` copper-tint |
| `--bg-selected` (hard-coded `#314b41` in dark) | `rgba(200,132,58,.18)` dark / `rgba(154,85,24,.12)` light |
| *(new)* `--control-border` | control-border; add `input, select, textarea { border-color: var(--control-border) }` |
| *(new)* `--series-mfg`, `--series-lab`, `--series-pur`, `--series-4`, `--series-5` | data series |

The `-oklch` twins of each palette token must be updated together or deleted. Leaving the old teal
oklch values in place will reintroduce teal wherever they are used.
