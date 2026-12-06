# Pages — dependency trees

## Cockpit / Overview dashboard (default after login)
Entry: `smart-erp/public/index.html` lines 124-191 (`#main-window` shell, `#dashboard-cockpit` with `#dash-toolbar-container` + `#dash-dynamic-content`)
Dependencies:
- `smart-erp/public/dashboard.js` — all cockpit markup
  - `renderControlToolbar` 156-274 (toolbar)
  - `buildPlantManagerCockpitHtml` 587-709 (default for admin user)
  - `buildOwnerCockpitHtml` 275-420 + `renderOwnerCharts` 421-586 (Chart.js)
  - other roles: Accounts 710, Store 824, Production 938, QA 1044, HR 1148
  - `buildMetalRatesTickerHtml` 1221, `buildQuickLaunchpadHtml` 1243, `renderMetalRates` 1267
- `smart-erp/public/vendor/chart.umd.js` (Chart.js)
- `smart-erp/public/nav-shell.js` — sidebar accordion, tab strip, command palette
- `smart-erp/public/modern-theme.css` — tokens 1-340; cockpit 963-1358; badges 1511; metal rates 1810-2124
- `smart-erp/public/workspace-layout.css` — shell layout
- `smart-erp/public/styles.css` — legacy base styles

## Login (`/`)
Entry: `smart-erp/public/index.html` lines 1-122
- `smart-erp/public/premium-login.css`
- `smart-erp/public/app.js` (login logic)
