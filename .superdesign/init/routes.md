# Routes — Tamba ERP

Single-page app served by `smart-erp/server.js`; everything renders from `smart-erp/public/index.html`.
- `/` → login (`.premium-login-shell`); after sign-in `#main-window` is shown.
- No URL router. Screens ("forms") open as tabs in `#erp-tab-strip` and windows in `.stage`, launched from the sidebar accordion, Quick Pins, or the Ctrl+K palette (`nav-shell.js`, `FORM_TO_PANEL` map form ids → panel ids).
- Default landing screen: **Cockpit / Overview** dashboard (`#dashboard-cockpit`, rendered by `dashboard.js`).
- Sidebar domains: Sales & Dispatch, Purchasing & Subcontract, Production & Planning, Inventory & Stores, Quality & Maintenance, Finance & People, Masters & Utilities.

## Dashboard summary
Role-tailored cockpit. Toolbar: role badge ("Plant Manager Cockpit"), "Viewing View" role switcher (Owner, Plant Manager, Accounts & Billing, Store & Warehouse, Production Shop-Floor, Quality Assurance, HR & Payroll), company/FY line, date presets (Current FY, Today, This Month, This Quarter, Custom) + refresh. Body (Plant Manager): 4 KPI cards (Total Sales FY, Purchases, Un-invoiced Outward DCs, Critical Stock Watch), Live Metal Rates & Mandi Benchmark ticker (Cu, CuZn, Scrap, Zn, Al, Pb, USD/INR cards, Set Mandi Rates, Refresh), Quick Launchpad buttons, operational tables. Owner view adds Chart.js charts (revenue vs purchases trend, top 5 customers, bank liquidity). Auto-refresh 60s.
