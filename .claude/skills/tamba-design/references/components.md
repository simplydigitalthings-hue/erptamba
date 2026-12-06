# Components

Every component is listed with its purpose, the real classes it uses today, the tokens it takes
(see `tokens.md`) and the rules. CSS locations: business windows go in `modern-theme.css` or
`workspace-layout.css`; the cockpit goes in `cockpit-foundry.css` (`@layer legacy`, `!important`).
Never edit `styles.css`.

## App chrome

- **Top bar**: brand, FY pill, Ctrl+K palette, theme toggle (`#btn-toggle-theme`), Live Dashboard toggle (`#btn-toggle-dashboard`), user pill. 44px tall, rail background, line bottom border.
- **Live-rates band** (`#metal-ticker`, `.metal-ticker*`): 30px marquee under the top bar. Visible only on the Live Dashboard or when idle (`syncMetalTicker`). Up moves are green, down moves are red, and the symbol uses muted mono.
- **Sidebar**: filter, Cockpit, Quick Pins, Domains accordion. The active item is a copper-tint background with copper text. Its markup is unchanged; it is styled by tokens.
- **Tab strip** (`renderTabStrip` in `nav-shell.js`): the active tab has a surface background, copper text, and no bottom border so it merges with the stage.

## Business window shell

Runtime hooks added by `workspace-layout.js` to every top-level `section[id]`:

| Part | Hook class | Module examples | Spec |
|---|---|---|---|
| Window | `.erp-workspace-window` | `section#dc.dc-window`, `section#grn.grn-window`, `section#invoice-mfg.invmfg-window` | surface background, 1px line border, no shadow |
| Card/frame | `.erp-form-frame` | `.dc-card`, `.invmfg-card` | fills the window, radius 8px |
| Title bar | none (module) | `.dc-titlebar`, `.grn-titlebar`, `.invmfg-titlebar` | rail background, 13px/600 title, mode/status pill and close button on the right |
| Body | `.erp-form-body` | `.dc-body`, `.grn-body`, `.invmfg-body` | 16px padding, scrolls, canvas-coloured gutters between panels |
| Action footer | `.erp-window-actions` | `.dc-footer`, `.grn-toolbar`, `.invmfg-footer` | sticky (`--z-sticky-footer`), rail background, top line; primary action on the right in copper |

Rules:
- One primary (copper) button per window: Save / Post. Everything else is secondary or ghost.
- The close button stays top-right (`.dc-close-btn` etc.): a ghost button with `×` text, with danger colour on hover only.
- Width classes on `<html>` (`erp-medium` <1100px, `erp-compact` <740px, `erp-narrow` <440px) collapse panel grids to one column. Never fix widths in px inside windows.

## Forms

| Part | Classes today | Spec |
|---|---|---|
| Fieldset group | `fieldset` + `legend` (`.dc-panel`, `.grn-fieldset`) | surface background, 1px line border, radius 8px, legend as a 10px uppercase faint micro-label |
| Field row | `.erp-field-row`, `.erp-panel-grid` (runtime) or `.dc-field-row`, `.invmfg-row` | label column 30-35%, 8px row gap |
| Label | `label.dc-label`, `.grn-lbl-blue` | 12px muted; required marker `.req-star` (danger) after the text |
| Input / select / textarea | element selectors in `modern-theme.css` and module classes `.dc-ctrl`, `.grn-ctrl`, `.invmfg-input` | inset background, `--control-border` 1px border, 6px radius, 28-30px tall, 12-13px text; focus uses the copper outline + halo |
| Amount / qty input | `.erp-num` (mono, tabular), `td[align=right]` | right aligned, DM Mono; use `.erp-num` for any new numeric field |
| Optional group | `details.erp-optional-group > summary + .erp-optional-body` | summary is a muted micro-label with a chevron |
| Error | `.input-error`, `.erp-field-error` | danger border plus 11px danger text below; never colour alone (add a message) |
| Lock / info banner | `.erp-lock-banner`, `.grn-open-banner` | status `-bg` tint, status text, 1px status `-bd` border, 6px radius |

Rules:
- Keep field order, `id`, `name` and `tabindex` exactly as they are. Restyle only.
- In DC and GRN the `* ` prefix means **optional** (`.dc-hint-opt`). Don't "fix" it into a required marker.
- Disabled controls use the disabled ink on an inset background; they are never hidden.

## Tables and line-item grids

| Kind | Classes | Spec |
|---|---|---|
| Document line grid | `.dc-grid`, `.grn-grid`, `.invmfg-grid`, `.quote-grid`, `.mfgpo-grid`, `.scn-grid`, `.invpurch-grid` + runtime `.erp-data-table` inside `.erp-table-scroll` | header: rail background, 10px uppercase faint labels, sticky `top:0`; rows: 32px, line-soft separators; numeric columns are mono and right aligned |
| List table | `table`, `.dash-table`, `.status-table`, `.cf-table` | same header; hover row = raised; zebra stripes off in dark (use separators) |
| Selected row | `--bg-selected` | copper-tint background plus a 2px copper left inset shadow; never just bold text |
| Add-line bar | `.erp-grid-add-bar`, `.erp-btn-add-line`, `.erp-grid-hint` | dashed line border, muted text, copper on hover |
| Pagination | `.modern-pagination-bar`, paging buttons `|<< << >> >>|` | ghost buttons, mono page numbers |

Rules:
- Column headers (`<th>` text and colspan) never change. Restyle only.
- Totals rows: line-strong top border, 600 weight, mono.
- Empty table: one full-width row in muted text plus `svg.empty-state-svg`. Never leave a blank grid.

## Buttons

| Variant | Classes today | Spec |
|---|---|---|
| Primary | `.btn-primary`, `.erp-btn-primary`, `button[id$="-save"]`, `button[id$="-add"]` | copper background, on-copper label, 600 weight, radius 6px, height 28-32px |
| Secondary | `.btn-secondary`, `button` / `.btn` base | surface background, line border, text colour; hover = raised |
| Ghost / close | `.btn-close`, `button[id$="-close"]` | transparent; muted text; hover raised |
| Danger | `.erp-btn-danger` | danger-fill outline style; solid only inside a confirm dialog |
| Row action | `.dash-btn-bill` | small copper button (26px); one per row max |
| More menu | `.erp-more-actions-wrap`, `.erp-more-actions-menu`, `.erp-more-menu-item` | raised popover, line border, `--shadow-overlay` |

Rules: no pill-shaped operational buttons (pills are for filters and status). Icons are inline
`.icon-svg`, 14px, `currentColor`. Never use inline `style="background:..."` colours on buttons
(the PDF / WhatsApp / E-Way buttons in the DC footer are legacy debt to clean up).

## Modals and dialogs

- Workspace modal: `.erp-workspace-modal[role=dialog][aria-modal=true]` (for example `#metal-rate-modal`, `#export-center-modal`). Overlay backdrop, surface panel, 12px radius, `--shadow-overlay`, `--z-workspace-modal`.
- Confirm/info: `.ask > .ask-box > .ask-title, .ask-text, .ask-actions` (`#ask`, `#info`). Destructive confirm = solid danger button on the right, Cancel as secondary.
- Always open with `const release = window.erpTrapFocus(dialog, triggerButton)` and call `release()` on close. It traps Tab, closes on Escape and restores focus. Mark the first field `data-autofocus`.

## Status, feedback, empty states

- **Pills**: `.order-status-pill.status-open|partial|closed`, `.form-mode-pill.mode-view|new|edit`, `.erp-doc-status-pill.tone-saved|edit|locked`, analytics `.dash-an-pill` (`--c` custom property). Shape: 9999px radius, 10px/600 text, status `-bg` tint, a 6px leading dot.
- **Toasts**: `window.showToast(message, "success"|"error"|"info"|"warning", ms)` creates `#smart-toast-container > .smart-toast` (max 3). Don't write local toast helpers (`salary.js`, `staff-loan.js` and `onboarding.js` have legacy ones).
- **Empty states**: `svg.empty-state-svg` (line-art, `currentColor`, muted) plus one sentence saying what to do next. Required by the de-emoji test; never use emoji.

## Analytics components (cockpit reference: `.dash-analytics` in `cockpit-foundry.css`)

| Component | Markup / classes | Behaviour |
|---|---|---|
| Page header | `.dash-an-header h2 + p` | Title plus "sub · period · 07 Sept – 05 Dec" |
| Range pills | `.dash-date-pill[data-range]` inside `.dash-range-pills` (toolbar) | 7D / 30D / 90D / FY with `aria-pressed`; the click sets `activeRange` and reloads |
| KPI card | `.dash-an-card.dash-an-kpi` with `--c`, `.dash-an-kpi-label > .dash-an-dot`, `.dash-an-kpi-value`, `.dash-an-kpi-delta.is-up|is-down|is-flat`, `svg.dash-an-spark` | 4 per row (2 below 1100px); the sparkline bleeds to the card edges; the delta follows the decision rules |
| Stacked area chart | `.dash-an-chart`: `.dash-an-head`, `.dash-an-tabs button[data-metric]`, `.dash-an-totals`, `.dash-an-canvas > canvas`, `.dash-an-events`, `.dash-an-chips > .dash-an-chip[data-series]` | Chart.js `line`, `stacked: true`, `fill: i ? "-1" : "origin"`, `interaction: index`; tabs swap value/count data and totals; chips call `setDatasetVisibility` and toggle `aria-pressed` |
| Event-dot row | `#dash-an-events > span` positioned with `chart.scales.x.getPixelForValue(i)` | One row per series, a dot on days with documents; redrawn on `onResize` and chip toggles |
| Share-bar list | `.dash-an-list`, `.dash-an-search input`, `.dash-an-rows > .dash-an-row[data-search]` (`.dash-an-doc`, `.dash-an-no`, `.dash-an-party`, `.dash-an-share > span`, `.dash-an-amt`, `.dash-an-pill`, `.dash-an-act`), `.dash-an-foot` | 4-column grid; the share bar is the amount ÷ the max in the list, in series colour; the search filters on doc no + party and updates the footer count |
| Hex heatmap | `svg.dash-an-heat` (pointy-top hexes, Monday = row 0, odd rows offset half a cell), `.dash-an-legend`, `.dash-an-stats` | 84 days; each cell has a `<title>` with date and value; stats: active days, current/longest streak, busiest weekday, largest doc, average per doc, average per active day |
| Empty / error | `.dash-an-empty` | "No documents in this range." or "Analytics could not be loaded. Use the refresh button to try again." |

Layout: header → 4 KPI cards → full-width chart → list (2fr) + activity (1fr) → quick launchpad.
Below 1100px: 2 KPI columns, and the list and activity panels stack.
