# Analytics pattern (data side)

How to add a new analytics view (for example Stores, QA or Sales by customer) the way the
Owner / Plant cockpit does it. Reference: `handleDashboardAnalytics` in `smart-erp/server.js`
(route `GET /api/dashboard/analytics?role=OWNER|PLANT_MANAGER&range=7|30|90|fy`).

## 1. Endpoint contract

```json
{
  "ok": true, "role": "OWNER", "range": "30",
  "from": "2026-11-06", "to": "2026-12-05", "prevFrom": "2026-10-07", "prevTo": "2026-11-05",
  "days": ["2026-11-06", "..."],
  "series": [{ "key": "mfg", "name": "Mfg sales", "value": [0, 1200.5], "count": [0, 1] }],
  "kpis": [{ "key": "sales", "label": "Net Sales", "fmt": "rs|count", "goodDown": false,
             "value": 8414765.42, "prev": 0, "spark": [0, 0] }],
  "heat": [{ "day": "2026-09-13", "v": 0 }],
  "largest": { "no": "7048", "amount": 5152404.94 },
  "list": [{ "type": "mfg", "no": "...", "day": "...", "party": "...", "amount": 0, "qty": 0 }],
  "listTotal": 50
}
```

Rules:
- Authenticate with `openSession(req)` and reply with `sendJson`. Whitelist `role` and `range` (never interpolate request values into SQL); unknown values get a 400 or the default.
- Scope every query by `factory_id` and `year_label` from the session.
- Return plain numbers and `YYYY-MM-DD` strings (`to_char(...)`), never JS `Date`, which avoids timezone shifts.

## 2. Windows

- `to` = today, clamped to the FY end. FY start = `${parseInt(year_label)}-04-01`.
- `range N`: `from = to - (N-1)`, previous window = the N days before `from`.
- `fy`: `from` = FY start, no previous window (`prev: null`, so no delta is shown).
- Heatmap: always the last 84 days ending `to`.
- One daily query covers `min(from, prevFrom, heatFrom) .. to`; split it in JS.
- Shortcut (documented in code): data is scoped to the logged-in `year_label`, so a previous window before FY start compares against partial data.

## 3. Daily series SQL (zero-filled)

Define sources as constants (table, date expression, valid-document filter, document number):

```js
{ key: "mfg", name: "Mfg sales", table: "dcinv", day: "d.invdate::date", no: "d.invno",
  where: "d.invno IS NOT NULL AND TRIM(d.invno) <> '' AND LOWER(TRIM(d.invno)) <> 'nil' AND COALESCE(d.totval,0) > 0" }
```

```sql
SELECT to_char(g.day, 'YYYY-MM-DD') AS day,
       COALESCE(s0.v, 0)::float8 AS v0, COALESCE(s0.c, 0)::int AS c0 /* , ... per source */
FROM (SELECT generate_series($3::date, $4::date, interval '1 day')::date AS day) g
LEFT JOIN (SELECT <day> AS day, SUM(COALESCE(d.totval,0)) AS v, COUNT(*) AS c
           FROM <table> d
           WHERE d.factory_id = $1 AND d.year_label = $2 AND <where> AND <day> BETWEEN $3::date AND $4::date
           GROUP BY 1) s0 ON s0.day = g.day
ORDER BY g.day
```

Valid-document filters match the existing summary endpoint: invoices need a real `invno`
(not blank or `nil`) and `totval > 0`; purchases need an `invno`; GRNs need a `grndate`; DCs take every row.

## 4. KPIs as per-day functions

```js
{ key: "margin", label: "Gross Margin", fmt: "rs", fn: r => r.v0 + r.v1 - r.v2 }
```
`value` is the sum of `fn` over the window, `prev` the sum over the previous window, and `spark` is `fn` mapped over the window.
Snapshot KPIs (critical stock, pending DCs) come from the summary endpoint with `note` and no spark.

## 5. Lists

- `SELECT x.*, COUNT(*) OVER() AS total FROM (... UNION ALL ...) x ORDER BY x.day DESC, x.no DESC LIMIT 50`. The window count gives the real total before `LIMIT`.
- Party names: per-year master tables need a LATERAL join (one row, document year first):
  `LEFT JOIN LATERAL (SELECT cust_name FROM customer c WHERE c.factory_id = d.factory_id AND c.cust_id = d.custid ORDER BY (c.year_label = d.year_label) DESC LIMIT 1) c ON TRUE`
- Backlogs (un-invoiced DCs) are not limited to the window; add `age = (to::date - dcdate)`.

## 6. Client

- Fetch after the summary in `loadDashboard`, so `data.analytics` is set and `renderDashboard` builds the HTML and then `renderAnalyticsCharts`. Charts are pushed to `chartInstances` so `destroyCharts()` cleans them up on the next render or the 60s refresh.
- Pure maths lives in `public/analytics-helpers.js` (browser global `window.ErpAnalytics`, `require()`-able in Node): `computeStreaks(values)` (the current streak may end yesterday), `heatLevel(v, max)` (0..5), `pctChange(value, prev)` (null without prev > 0), `busiestWeekday(days)`.
- Load order in `index.html`: `chart.umd.js` → `analytics-helpers.js` → `dashboard.js`, with `?v=` keys bumped.

## 7. Tests and checks

- Unit tests for the helpers: `smart-erp/tests/dashboard-analytics.test.cjs` (`node:test`). Add cases when you add a helper.
- Endpoint smoke from the logged-in browser pane: `fetch('/api/dashboard/analytics?role=OWNER&range=90')`. Check that `days.length === 90`, that `heat.length === 84`, and that the KPI totals equal `/api/dashboard/summary` (`kpis.totalSales`, `kpis.totalPurchases`, `kpis.pendingDcCount === listTotal` for Plant).
- Sandbox data is sparse (activity around 5 Nov 2026), so 30D may be empty. Use 90D or FY to see shapes.
