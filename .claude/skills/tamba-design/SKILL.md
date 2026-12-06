---
name: tamba-design
description: >
  Tamba ERP "Foundry Control Room" design system (dark graphite, copper actions, multi-colour data
  series). Use when designing, redesigning, restyling or reviewing any Tamba ERP (smart-erp) screen:
  dashboards and cockpits, analytics or report views, business windows (DC, Invoice, GRN, PO ...),
  forms, line-item grids, list tables, modals, pills, toasts, empty states, or when adding a new
  analytics endpoint with KPI cards, charts, lists or heatmaps.
---

# Tamba design system: Foundry Control Room

The reference implementation is the Owner / Plant Manager analytics cockpit:
`smart-erp/public/dashboard.js` (`buildAnalyticsCockpitHtml`, `renderAnalyticsCharts`),
`smart-erp/public/cockpit-foundry.css` (`.dash-analytics` block) and
`handleDashboardAnalytics` in `smart-erp/server.js`. When in doubt, match what those do.

Human-readable overview and restyle roadmap: `smart-erp/DESIGN_SYSTEM.md`.
Exact specs live in this skill's references (single source of truth):

- [references/tokens.md](references/tokens.md): every colour, type, spacing, radius and z-index value, dark and light, plus the mapping onto the existing `modern-theme.css` tokens.
- [references/components.md](references/components.md): app-wide components mapped to the real classes (window shell, forms, grids, buttons, modals, status) and the analytics components.
- [references/analytics-pattern.md](references/analytics-pattern.md): how to build the data side of a new analytics view (endpoint, SQL, KPI maths, helpers, tests).
- `scripts/contrast-check.cjs`: WCAG AA check for the token pairs. Run it after changing any colour.

## Principles

1. **Dark-first control room.** Graphite surfaces, hairline borders, no drop shadows on cards, no glass, no decorative gradients. The only gradients allowed are data fills (chart areas, sparklines) that fade to transparent. A light theme exists with the same hues darkened for contrast.
2. **Copper means "act".** Copper (`#c8843a` dark / `#9a5518` light) is reserved for primary buttons, the active tab, focus outlines and links to actions such as Bill Now and Export. Never use copper as a data series colour.
3. **Colour means "data" or "status", never decoration.** Business lines have fixed series colours: Mfg violet, Labour green, Purchases/GRN orange, extras pink and cyan. Status uses green, amber, red and blue-grey. A colour carries one meaning across the whole app.
4. **Numbers are the content.** Amounts, codes, dates and counts use DM Mono with tabular figures and right alignment. Labels and prose use DM Sans. Currency is `Rs. 84,14,765` (en-IN grouping): 2 decimals in documents and lists, whole rupees in KPI cards.
5. **Calm density.** 12-13px body text, 10px uppercase micro-labels with 0.08em tracking, 12px card radius for cockpit cards, and 4-8px radius inside business windows. Spacing steps are 4/8/12/16/24/32.
6. **Every figure gets context.** A KPI shows its period and, when a previous period exists, "↑ x% vs previous N days". It shows no delta for snapshots (stock) or when the previous value is 0; say "New" or "No activity" instead.
7. **No emoji anywhere** in `public/` (enforced by `tests/de-emoji.test.cjs`). Use inline SVG icons (`.icon-svg`, `svg.empty-state-svg`) or plain text arrows such as `&uarr;`.

## Decision rules

| Question | Answer |
|---|---|
| Which colour for a chart series? | The business-line series token (`--series-mfg/lab/pur`, extras pink/cyan). Keep the same line on the same colour in every chart. |
| Which colour for a state (overdue, saved, error)? | A status token: success/warning/danger/info. Age pills go green (≤1 day), amber (≤5), red (>5). |
| Is this text muted or faint? | Muted (`#8e9b96`) for secondary text. Faint (`#84918c`) only for micro-labels, axis ticks and captions. Both pass AA; never go dimmer. |
| Show a percentage delta? | Only when `prev` exists and is > 0, using `pctChange` from `analytics-helpers.js`. When lower is better (purchases, rejects), set `goodDown`. |
| Card or table? | Lists of documents use the share-bar list (`.dash-an-row`) in cockpits, and `table` or `.erp-data-table` inside business windows. Never put cards inside tables. |
| Where does a new style go? | See the workflow below. Never in `styles.css`. |

## Workflow for any UI change

1. **Find the hook, not the module class.** At runtime `workspace-layout.js` adds shared classes to every business window: `.erp-workspace-window`, `.erp-form-frame`, `.erp-form-body`, `.erp-field-row`, `.erp-panel-grid`, `.erp-data-table`, `.erp-table-scroll` and `.erp-window-actions`. Style those so one rule covers DC, GRN, Invoice and the rest. Fall back to module prefixes (`dc-`, `grn-`, `invmfg-` ...) only for one-off fixes.
2. **Put CSS in the right file and layer.**
   - App-wide theme: change the palette tokens in `public/modern-theme.css` (`@layer tokens`, both `:root` and `[data-theme="dark"]` blocks). The aliases (`--bg-*`, `--text-*`, `--primary`, ...) follow automatically.
   - Cockpit and dashboard: `public/cockpit-foundry.css`, which is wrapped in `@layer legacy { }` with `!important` on every declaration.
   - Window geometry: `public/workspace-layout.css` (`@layer layout`).
   - **Never edit `public/styles.css`.** It is the hash-locked legacy form geometry.
3. **Keep structure.** Never reorder sections, form controls or table columns, and never rename ids or `name`s. Behaviour hangs off them, and `tests/check_ui_structure.py` exists to protect them (its baseline is currently stale on beta, but the rule stands). Restyling is CSS-first; markup changes are additive only.
4. **Reuse helpers.** Use `window.erpTrapFocus(dialog, trigger)` for modals, `window.showToast(msg, type)` for toasts, and `escapeHtml` and `fmtRs` inside `dashboard.js`, plus `public/analytics-helpers.js` for streaks, heat levels, deltas and weekdays.
5. **Bump cache keys** (`?v=YYYYMMDD_xx`) in `public/index.html` for every CSS or JS file you change.
6. **Verify** (checklist below) before saying it's done.

## Gotchas learned building the cockpit

- **Cascade layers:** a layered `!important` beats an unlayered `!important`, and `@layer legacy` is the strongest layer. Rules that must beat `modern-theme.css` go inside `@layer legacy { }` with `!important`; unlayered rules lose silently.
- **Global button styles leak** into every `<button>` (border, height, shadow). Pills, tabs and chips must reset them: `border:0; box-shadow:none; height:auto; background:transparent`.
- **Absolutely positioned tooltips shrink-wrap** near the right edge and wrap every row. Give them `width:max-content` / `white-space:nowrap`, and open them to the left of the marker on the right half.
- **Master tables are per financial year** (`customer`, `supplier`, `item`, `machine`, `staff` have one row per `year_label`). A plain `JOIN customer ON cust_id` duplicates documents. Use `LEFT JOIN LATERAL (SELECT * FROM customer c WHERE ... ORDER BY (c.year_label = d.year_label) DESC LIMIT 1) c ON TRUE`.
- **Zero-fill time series** with `generate_series`, otherwise charts skip quiet days and sparklines lie.
- **Charts are dark-styled explicitly** (tick `#84918c`, grid `rgba(255,255,255,.05)`, tooltip `rgba(16,19,18,.95)`). Chart.js does not read CSS variables.
- **`file://` previews have no network**: Tailwind and font CDNs won't load there. Preview mocks via Superdesign or the local server instead.
- **Superdesign import contract** (free, no credits): one full HTML document per screen, Tailwind classes, `<iconify-icon>` with its script in `<head>`, `<body>` without a class and one root `<div>`, unique ids on every `<a>`, and only `https://` or `#` links. Generate mocks from a script so the numbers and paths stay consistent.
- **Live-rates band:** it shows only on the Live Dashboard or when no screen is open (`syncMetalTicker` in `dashboard.js`, triggered from `window-manager.js` `sync()`). Don't put it on business screens.

## Verification checklist

1. `node .claude/skills/tamba-design/scripts/contrast-check.cjs` passes, after you add any new colour pair to it.
2. `node --test smart-erp/tests/de-emoji.test.cjs smart-erp/tests/dashboard-analytics.test.cjs` is green.
3. `node --check` on every changed JS file.
4. Browser pane against the local server (`smart-erp-sandbox` in `.claude/launch.json`, port 5000):
   - the changed screen at 1440px and 1024px
   - no horizontal overflow (`document.documentElement.scrollWidth > innerWidth` is false)
   - no console errors
   - keyboard focus visible
   - both `data-theme` values
5. For data views: compare at least one figure with an independent query or with `/api/dashboard/summary`.
