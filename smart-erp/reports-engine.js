/**
 * Reports and "needs attention" rules (docs/ideas/reports-dashboard.md).
 * Interface: attention(pool, ctx), runReport(pool, ctx, key, params), reportSheet(result),
 * ruleSettings(pool, factoryId), saveRuleSettings(pool, factoryId, list), stockLevels, stockToOrder.
 * ctx = { factoryId, yearLabel, role, today: "YYYY-MM-DD" }.
 * A rule is its report run with a filter, so a rule's count always equals the rows its report shows.
 * Bills and open orders are read across all year_labels: last year's unpaid bill is still owed.
 */
const XLSX = require("xlsx");

const MONEY_ROLES = ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"];
const ALL_ROLES = ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING", "STORE_KEEPER", "PRODUCTION_SUPERVISOR", "QA_INSPECTOR", "HR_PAYROLL"];
const VALID_INV = "d.invno IS NOT NULL AND TRIM(d.invno) <> '' AND LOWER(TRIM(d.invno)) <> 'nil'";
const CUST = (alias) => `LEFT JOIN LATERAL (SELECT cust_name FROM customer c WHERE c.factory_id = ${alias}.factory_id AND c.cust_id = ${alias}.custid ORDER BY (c.year_label = ${alias}.year_label) DESC LIMIT 1) c ON TRUE`;
const ITEM = (alias, col) => `LEFT JOIN LATERAL (SELECT item_code, item_name FROM item i WHERE i.factory_id = ${alias}.factory_id AND i.item_id = ${alias}.${col} ORDER BY (i.year_label = ${alias}.year_label) DESC LIMIT 1) i ON TRUE`;

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const num = (v) => Number(v) || 0;
const round = (v, places) => Math.round(num(v) * 10 ** places) / 10 ** places;
const daysBefore = (iso, n) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

// Ageing buckets by days since the bill date
function ageBucket(days) {
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}
const BUCKETS = ["0-30", "31-60", "61-90", "90+"];

// Same rule the stock screen uses for "To Order": reorder level minus stock, when positive
function stockToOrder(rol, qty) {
  const level = Number(String(rol == null ? "" : rol).trim());
  if (!Number.isFinite(level) || level === 0) return "";
  const gap = round(level - qty, 3);
  return gap > 0 ? String(gap) : "";
}

// Stock per item for one year (stock is carried per year_label); shared with the stock screen
async function stockLevels(pool, { factoryId, yearLabel, storeId = null, catId = null, itemId = null }) {
  const q = await pool.query(
    `SELECT i.item_id, i.item_code, i.item_name, i.category_code, i.rol, i.measure_unit, i.rack_no,
            COALESCE(SUM(s.bal_qty) FILTER (WHERE s.bal_qty > 0), 0) AS qty,
            COALESCE(SUM(s.bal_qty * s.rate) FILTER (WHERE s.bal_qty > 0), 0) AS value
     FROM item i
     LEFT JOIN store_add_sub s ON s.factory_id = i.factory_id AND s.year_label = i.year_label AND s.item_id = i.item_id
       AND ($3::int IS NULL OR s.id IN (
         SELECT id FROM store_add WHERE factory_id = $1 AND year_label = $2 AND store_id = $3
       ))
     WHERE i.factory_id = $1 AND i.year_label = $2 AND (i.hide = false OR i.hide IS NULL)
       AND ($4::int IS NULL OR i.category_code = $4)
       AND ($5::int IS NULL OR i.item_id = $5)
     GROUP BY i.item_id, i.item_code, i.item_name, i.category_code, i.rol, i.measure_unit, i.rack_no
     ORDER BY i.item_code`,
    [factoryId, yearLabel, storeId, catId, itemId]
  );
  return q.rows;
}

function bucketChart(rows, valueKey, label) {
  const sums = Object.fromEntries(BUCKETS.map((b) => [b, 0]));
  for (const r of rows) sums[r.bucket] += num(r[valueKey]);
  return { type: "bar", label, labels: BUCKETS.map((b) => b + " days"), values: BUCKETS.map((b) => round(sums[b], 2)) };
}

function topChart(rows, labelKey, valueKey, label, n = 10) {
  const top = [...rows].sort((a, b) => num(b[valueKey]) - num(a[valueKey])).slice(0, n);
  return { type: "bar", label, labels: top.map((r) => String(r[labelKey] || "")), values: top.map((r) => round(r[valueKey], 2)) };
}

const REPORTS = {
  ageing: {
    title: (p) => (p.side === "payable" ? "Ageing: bills we owe" : "Ageing: money owed to us"),
    roles: ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"],
    sideRoles: { payable: ["OWNER", "ACCOUNTS_BILLING"] },
    params: (p) => ({ side: p.side === "payable" ? "payable" : "receivable", minDays: Math.max(0, Math.floor(num(p.minDays))) }),
    columns: [
      { key: "party", label: "Party", type: "text" },
      { key: "billNo", label: "Bill no.", type: "text" },
      { key: "billDate", label: "Bill date", type: "date" },
      { key: "days", label: "Days", type: "int" },
      { key: "bucket", label: "Age", type: "text" },
      { key: "amount", label: "Bill amount", type: "money" },
      { key: "balance", label: "Balance", type: "money" }
    ],
    async rows(pool, ctx, p) {
      const sql = p.side === "payable"
        ? `SELECT 'Purchase' AS kind, COALESCE(v.vendor_name, 'Vendor') AS party, d.invno AS bill_no, COALESCE(d.invdate, d.grndate) AS bill_date,
                  d.totval AS amount, d.balance
           FROM purchase d
           LEFT JOIN LATERAL (SELECT vendor_name FROM vendor v WHERE v.factory_id = d.factory_id AND v.vendor_code = d.vendorcode ORDER BY (v.year_label = d.year_label) DESC LIMIT 1) v ON TRUE
           WHERE d.factory_id = $1 AND d.balance > 0 AND ${VALID_INV}
           UNION ALL
           SELECT 'SubContract', COALESCE(s.supp_name, 'Supplier'), d.invno, COALESCE(d.invdate, d.dcdate), d.totval, d.balance
           FROM dcsubconincoming d
           LEFT JOIN LATERAL (SELECT supp_name FROM supplier s WHERE s.factory_id = d.factory_id AND s.supp_id = d.suppid ORDER BY (s.year_label = d.year_label) DESC LIMIT 1) s ON TRUE
           WHERE d.factory_id = $1 AND d.balance > 0 AND ${VALID_INV}`
        : `SELECT 'Sales' AS kind, COALESCE(c.cust_name, 'Customer') AS party, d.invno AS bill_no, COALESCE(d.invdate, d.dcdate) AS bill_date,
                  d.totval AS amount, d.balance
           FROM dcinv d ${CUST("d")}
           WHERE d.factory_id = $1 AND d.balance > 0 AND ${VALID_INV}
           UNION ALL
           SELECT 'Job work', COALESCE(c.cust_name, 'Customer'), d.invno, COALESCE(d.invdate, d.dcdate), d.totval, d.balance
           FROM dcoutgoinginv d ${CUST("d")}
           WHERE d.factory_id = $1 AND d.balance > 0 AND ${VALID_INV}`;
      const q = await pool.query(
        `SELECT x.*, ($2::date - x.bill_date::date) AS days FROM (${sql}) x
         WHERE ($2::date - x.bill_date::date) > $3 ORDER BY days DESC, party`,
        [ctx.factoryId, ctx.today, p.minDays]
      );
      return q.rows.map((r) => ({
        party: r.party, billNo: String(r.bill_no || "").trim(), billDate: String(r.bill_date || "").slice(0, 10),
        days: num(r.days), bucket: ageBucket(num(r.days)), amount: round(r.amount, 2), balance: round(r.balance, 2), kind: r.kind
      }));
    },
    chart: (rows) => bucketChart(rows, "balance", "Balance by age")
  },

  sales: {
    title: (p) => (p.by === "item" ? "Sales by item" : "Sales by customer"),
    roles: ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"],
    params: (p, ctx) => ({
      by: p.by === "item" ? "item" : "customer",
      to: isDate(p.to) ? p.to : ctx.today,
      from: isDate(p.from) ? p.from : daysBefore(isDate(p.to) ? p.to : ctx.today, 29)
    }),
    columns: (p) => (p.by === "item"
      ? [{ key: "code", label: "Item code", type: "text" }, { key: "name", label: "Item", type: "text" },
         { key: "qty", label: "Qty", type: "num" }, { key: "invoices", label: "Invoices", type: "int" }, { key: "value", label: "Value", type: "money" }]
      : [{ key: "party", label: "Customer", type: "text" }, { key: "invoices", label: "Invoices", type: "int" },
         { key: "qty", label: "Qty", type: "num" }, { key: "value", label: "Value", type: "money" }]),
    async rows(pool, ctx, p) {
      if (p.by === "item") {
        const q = await pool.query(
          `SELECT code, name, SUM(qty) AS qty, COUNT(DISTINCT inv) AS invoices, SUM(amount) AS value FROM (
             SELECT COALESCE(NULLIF(TRIM(s.code), ''), 'Item') AS code, COALESCE(s.name, '') AS name, s.qty, s.amount, 'm' || d.dcinvid AS inv
             FROM dcinv d JOIN dcinvsub s ON s.factory_id = d.factory_id AND s.year_label = d.year_label AND s.dcinvid = d.dcinvid
             WHERE d.factory_id = $1 AND ${VALID_INV} AND d.invdate::date BETWEEN $2::date AND $3::date
             UNION ALL
             SELECT COALESCE(NULLIF(TRIM(s.code), ''), 'Item'), COALESCE(s.name, ''), s.qty, s.amount, 'l' || d.id
             FROM dcoutgoinginv d JOIN dcoutgoingsubinv s ON s.factory_id = d.factory_id AND s.year_label = d.year_label AND s.dcid = d.id
             WHERE d.factory_id = $1 AND ${VALID_INV} AND d.invdate::date BETWEEN $2::date AND $3::date
           ) x GROUP BY code, name ORDER BY value DESC NULLS LAST`,
          [ctx.factoryId, p.from, p.to]
        );
        return q.rows.map((r) => ({ code: r.code, name: r.name, qty: round(r.qty, 3), invoices: num(r.invoices), value: round(r.value, 2) }));
      }
      const q = await pool.query(
        `SELECT party, COUNT(*) AS invoices, SUM(qty) AS qty, SUM(value) AS value FROM (
           SELECT COALESCE(c.cust_name, 'Customer') AS party, d.totqty AS qty, d.totval AS value FROM dcinv d ${CUST("d")}
           WHERE d.factory_id = $1 AND ${VALID_INV} AND d.invdate::date BETWEEN $2::date AND $3::date
           UNION ALL
           SELECT COALESCE(c.cust_name, 'Customer'), d.totqty, d.totval FROM dcoutgoinginv d ${CUST("d")}
           WHERE d.factory_id = $1 AND ${VALID_INV} AND d.invdate::date BETWEEN $2::date AND $3::date
         ) x GROUP BY party ORDER BY value DESC NULLS LAST`,
        [ctx.factoryId, p.from, p.to]
      );
      return q.rows.map((r) => ({ party: r.party, invoices: num(r.invoices), qty: round(r.qty, 3), value: round(r.value, 2) }));
    },
    chart: (rows, p) => topChart(rows, p.by === "item" ? "code" : "party", "value", "Top 10 by value")
  },

  dispatch: {
    title: (p) => (p.status === "pending" ? "Dispatched, not invoiced" : "Dispatch register"),
    roles: ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING", "STORE_KEEPER"],
    params: (p, ctx) => {
      const status = ["invoiced", "pending"].includes(p.status) ? p.status : "all";
      const to = isDate(p.to) ? p.to : ctx.today;
      // The "pending" filter is a backlog, so by default it is not limited to a date window
      const from = isDate(p.from) ? p.from : (status === "pending" ? "1900-01-01" : daysBefore(to, 29));
      return { status, from, to, minDays: Math.max(0, Math.floor(num(p.minDays))) };
    },
    columns: [
      { key: "kind", label: "Type", type: "text" },
      { key: "dcNo", label: "DC no.", type: "text" },
      { key: "dcDate", label: "DC date", type: "date" },
      { key: "party", label: "Customer", type: "text" },
      { key: "qty", label: "Qty", type: "num" },
      { key: "value", label: "Value", type: "money" },
      { key: "invNo", label: "Invoice no.", type: "text" },
      { key: "days", label: "Days since DC", type: "int" }
    ],
    async rows(pool, ctx, p) {
      const q = await pool.query(
        `SELECT x.*, ($4::date - x.dc_date::date) AS days FROM (
           SELECT 'Sales' AS kind, d.dcno AS dc_no, d.dcdate AS dc_date, COALESCE(c.cust_name, 'Customer') AS party, d.totqty AS qty, d.totval AS value,
                  CASE WHEN ${VALID_INV} THEN TRIM(d.invno) WHEN LOWER(TRIM(d.invno)) = 'nil' THEN 'Nil' ELSE '' END AS inv_no
           FROM dcinv d ${CUST("d")} WHERE d.factory_id = $1 AND d.dcdate BETWEEN $2::date AND $3::date
           UNION ALL
           SELECT 'Job work', d.dcno, d.dcdate, COALESCE(c.cust_name, 'Customer'), d.totqty, d.totval,
                  CASE WHEN ${VALID_INV} THEN TRIM(d.invno) WHEN LOWER(TRIM(d.invno)) = 'nil' THEN 'Nil' ELSE '' END
           FROM dcoutgoinginv d ${CUST("d")} WHERE d.factory_id = $1 AND d.dcdate BETWEEN $2::date AND $3::date
         ) x
         WHERE ($5 = 'all' OR ($5 = 'invoiced' AND x.inv_no <> '') OR ($5 = 'pending' AND x.inv_no = '' AND ($4::date - x.dc_date::date) > $6))
         ORDER BY x.dc_date DESC, x.dc_no DESC`,
        [ctx.factoryId, p.from, p.to, ctx.today, p.status, p.minDays]
      );
      return q.rows.map((r) => ({
        kind: r.kind, dcNo: String(r.dc_no || "").trim(), dcDate: String(r.dc_date || "").slice(0, 10), party: r.party,
        qty: round(r.qty, 3), value: round(r.value, 2), invNo: r.inv_no, days: num(r.days)
      }));
    },
    chart: (rows) => {
      const byDay = {};
      for (const r of rows) byDay[r.dcDate] = (byDay[r.dcDate] || 0) + 1;
      const labels = Object.keys(byDay).sort();
      return { type: "bar", label: "DCs per day", labels, values: labels.map((d) => byDay[d]) };
    }
  },

  pending: {
    title: (p) => (p.side === "supplier" ? "Pending supplier deliveries" : "Pending customer orders"),
    roles: ["OWNER", "PLANT_MANAGER", "PRODUCTION_SUPERVISOR", "STORE_KEEPER"],
    sideRoles: { supplier: ["OWNER", "PLANT_MANAGER", "STORE_KEEPER"] },
    // minLate: only lines this many days past due; -1 = every open line, due or not
    params: (p) => ({ side: p.side === "supplier" ? "supplier" : "customer", minLate: p.minLate == null || p.minLate === "" ? -1 : Math.floor(num(p.minLate)) }),
    columns: [
      { key: "kind", label: "Type", type: "text" },
      { key: "party", label: "Party", type: "text" },
      { key: "poNo", label: "PO no.", type: "text" },
      { key: "poDate", label: "PO date", type: "date" },
      { key: "item", label: "Item", type: "text" },
      { key: "qtyPending", label: "Qty pending", type: "num" },
      { key: "dueDate", label: "Due date", type: "date" },
      { key: "daysLate", label: "Days late", type: "int" }
    ],
    async rows(pool, ctx, p) {
      const sql = p.side === "supplier"
        ? `SELECT 'Purchase' AS kind, COALESCE(v.vendor_name, 'Vendor') AS party, h.pono AS po_no, h.podate AS po_date,
                  COALESCE(i.item_code, '') AS item_code, COALESCE(i.item_name, '') AS item_name, s.qty_to_reci AS qty_pending, s.duedate
           FROM purch_po_sub s
           JOIN purch_po h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.poid = s.poid
           LEFT JOIN LATERAL (SELECT vendor_name FROM vendor v WHERE v.factory_id = h.factory_id AND v.vendor_code = h.vendor_code ORDER BY (v.year_label = h.year_label) DESC LIMIT 1) v ON TRUE
           ${ITEM("s", "item_id")}
           WHERE s.factory_id = $1 AND s.qty_to_reci > 0 AND COALESCE(h.cancl, false) = false AND COALESCE(h.is_open_po, false) = false`
        : `SELECT 'Customer PO' AS kind, COALESCE(c.cust_name, 'Customer') AS party, h.pono AS po_no, h.podate AS po_date,
                  COALESCE(i.item_code, '') AS item_code, COALESCE(i.item_name, '') AS item_name, s.qtytosend AS qty_pending, s.duedate
           FROM mfgposub s
           JOIN mfgpo h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.poid = s.poid
           ${CUST("h")} ${ITEM("s", "itemid")}
           WHERE s.factory_id = $1 AND s.qtytosend > 0 AND COALESCE(s.statusc, false) = false
             AND COALESCE(h.cancl, false) = false AND COALESCE(h.isopenpo, false) = false
           UNION ALL
           SELECT 'Job-work PO', COALESCE(c.cust_name, 'Customer'), h.pono, h.podate,
                  COALESCE(i.item_code, ''), COALESCE(i.item_name, ''), s.qtytosend, s.duedate
           FROM labposub s
           JOIN labpo h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.poid = s.poid
           ${CUST("h")} ${ITEM("s", "itemid")}
           WHERE s.factory_id = $1 AND s.qtytosend > 0 AND COALESCE(s.statusc, false) = false
             AND COALESCE(h.cancl, false) = false AND COALESCE(h.isopenpo, false) = false AND COALESCE(h.statusc, false) = false`;
      const q = await pool.query(
        `SELECT x.*, ($2::date - x.duedate::date) AS days_late FROM (${sql}) x
         WHERE $3 < 0 OR (x.duedate IS NOT NULL AND ($2::date - x.duedate::date) > $3)
         ORDER BY x.duedate NULLS LAST, x.party`,
        [ctx.factoryId, ctx.today, p.minLate]
      );
      return q.rows.map((r) => ({
        kind: r.kind, party: r.party, poNo: String(r.po_no || "").trim(), poDate: String(r.po_date || "").slice(0, 10),
        item: [r.item_code, r.item_name].filter(Boolean).join(" "), qtyPending: round(r.qty_pending, 3),
        dueDate: r.duedate ? String(r.duedate).slice(0, 10) : "", daysLate: r.duedate ? Math.max(0, num(r.days_late)) : 0
      }));
    },
    chart: (rows) => {
      const groups = ["Not due", "1-7 days late", "8-30 days late", "30+ days late"];
      const n = { "Not due": 0, "1-7 days late": 0, "8-30 days late": 0, "30+ days late": 0 };
      for (const r of rows) n[r.daysLate <= 0 ? groups[0] : r.daysLate <= 7 ? groups[1] : r.daysLate <= 30 ? groups[2] : groups[3]] += 1;
      return { type: "bar", label: "Order lines", labels: groups, values: groups.map((g) => n[g]) };
    }
  },

  stock: {
    title: () => "Stock to order",
    roles: ["OWNER", "PLANT_MANAGER", "STORE_KEEPER"],
    params: () => ({}),
    columns: [
      { key: "code", label: "Item code", type: "text" },
      { key: "name", label: "Item", type: "text" },
      { key: "unit", label: "Unit", type: "text" },
      { key: "qty", label: "In stock", type: "num" },
      { key: "rol", label: "Reorder level", type: "num" },
      { key: "toOrder", label: "To order", type: "num" },
      { key: "value", label: "Stock value", type: "money" }
    ],
    async rows(pool, ctx) {
      const rows = await stockLevels(pool, { factoryId: ctx.factoryId, yearLabel: ctx.yearLabel });
      return rows
        .map((r) => {
          const qty = round(r.qty, 3);
          return { code: r.item_code || "", name: r.item_name || "", unit: r.measure_unit || "", qty, rol: num(String(r.rol || "").trim()),
            toOrder: num(stockToOrder(r.rol, qty)), value: round(r.value, 2) };
        })
        .filter((r) => r.toOrder > 0)
        .sort((a, b) => b.toOrder - a.toOrder);
    },
    chart: (rows) => topChart(rows, "code", "toOrder", "Qty to order")
  }
};

const RULES = [
  { key: "receivables_overdue", label: "Money owed to us, overdue", unit: "days", def: 60, roles: ["OWNER", "ACCOUNTS_BILLING", "PLANT_MANAGER"],
    report: "ageing", params: (t) => ({ side: "receivable", minDays: t }), sum: "balance" },
  { key: "payables_old", label: "Bills we owe, old", unit: "days", def: 45, roles: ["OWNER", "ACCOUNTS_BILLING"],
    report: "ageing", params: (t) => ({ side: "payable", minDays: t }), sum: "balance" },
  { key: "dispatch_not_invoiced", label: "Dispatched, not invoiced", unit: "days", def: 3, roles: ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"],
    report: "dispatch", params: (t) => ({ status: "pending", minDays: t }), sum: "value" },
  { key: "customer_orders_late", label: "Customer orders past due", unit: "days late", def: 0, roles: ["OWNER", "PLANT_MANAGER", "PRODUCTION_SUPERVISOR", "STORE_KEEPER"],
    report: "pending", params: (t) => ({ side: "customer", minLate: t }), sum: null },
  { key: "supplier_late", label: "Supplier deliveries late", unit: "days late", def: 7, roles: ["OWNER", "PLANT_MANAGER", "STORE_KEEPER"],
    report: "pending", params: (t) => ({ side: "supplier", minLate: t }), sum: null },
  { key: "stock_below_rol", label: "Stock below reorder level", unit: null, def: null, roles: ["OWNER", "PLANT_MANAGER", "STORE_KEEPER"],
    report: "stock", params: () => ({}), sum: null }
];

const canSeeMoney = (role) => MONEY_ROLES.includes(role);

function canOpen(role, key, params = {}) {
  const r = REPORTS[key];
  if (!r || !r.roles.includes(role)) return false;
  const side = params.side;
  if (r.sideRoles && side && r.sideRoles[side]) return r.sideRoles[side].includes(role);
  return true;
}

async function runReport(pool, ctx, key, rawParams = {}) {
  const r = REPORTS[key];
  if (!r) throw Object.assign(new Error("Unknown report."), { status: 400 });
  const p = r.params(rawParams || {}, ctx);
  if (!canOpen(ctx.role, key, p)) throw Object.assign(new Error("This report is not available to your role."), { status: 403 });
  const rows = await r.rows(pool, ctx, p);
  let columns = typeof r.columns === "function" ? r.columns(p) : r.columns;
  // Charts never plot money for reports a non-money role can open (dispatch, pending, stock count qty)
  const chart = r.chart(rows, p);
  if (!canSeeMoney(ctx.role)) {
    const moneyKeys = columns.filter((c) => c.type === "money").map((c) => c.key);
    columns = columns.filter((c) => c.type !== "money");
    for (const row of rows) for (const k of moneyKeys) delete row[k];
  }
  return { key, title: r.title(p), params: p, columns, rows, chart };
}

async function ruleSettings(pool, factoryId) {
  const q = await pool.query("SELECT rule_key, threshold, enabled FROM report_rule_settings WHERE factory_id = $1", [factoryId]);
  const saved = Object.fromEntries(q.rows.map((r) => [r.rule_key, r]));
  return RULES.map((rule) => {
    const s = saved[rule.key];
    return {
      key: rule.key, label: rule.label, unit: rule.unit, defaultThreshold: rule.def,
      threshold: rule.def == null ? null : (s && s.threshold != null ? Number(s.threshold) : rule.def),
      enabled: s ? s.enabled !== false : true, roles: rule.roles
    };
  });
}

async function saveRuleSettings(pool, factoryId, list) {
  for (const item of Array.isArray(list) ? list : []) {
    const rule = RULES.find((r) => r.key === item.key);
    if (!rule) continue;
    const t = rule.def == null ? null : Math.max(0, Math.min(3650, Math.floor(num(item.threshold))));
    await pool.query(
      `INSERT INTO report_rule_settings (factory_id, rule_key, threshold, enabled) VALUES ($1, $2, $3, $4)
       ON CONFLICT (factory_id, rule_key) DO UPDATE SET threshold = EXCLUDED.threshold, enabled = EXCLUDED.enabled`,
      [factoryId, rule.key, t, item.enabled !== false]
    );
  }
  return ruleSettings(pool, factoryId);
}

async function attention(pool, ctx) {
  const settings = await ruleSettings(pool, ctx.factoryId);
  const mine = RULES.filter((rule) => rule.roles.includes(ctx.role) && settings.find((s) => s.key === rule.key).enabled);
  const items = [];
  for (const rule of mine) {
    const s = settings.find((x) => x.key === rule.key);
    const params = rule.params(s.threshold);
    const result = await runReport(pool, ctx, rule.report, params);
    if (!result.rows.length) continue;
    const amount = rule.sum && canSeeMoney(ctx.role) ? round(result.rows.reduce((a, r) => a + num(r[rule.sum]), 0), 2) : null;
    items.push({ key: rule.key, label: rule.label, threshold: s.threshold, unit: rule.unit, count: result.rows.length, amount, report: rule.report, params });
  }
  // Worst first: money at stake, then how many records
  items.sort((a, b) => num(b.amount) - num(a.amount) || b.count - a.count);
  return { role: ctx.role, checks: mine.length, items };
}

function reportSheet(result, companyLine) {
  const head = result.columns.map((c) => c.label);
  const body = result.rows.map((r) => result.columns.map((c) => (r[c.key] == null ? "" : r[c.key])));
  const ws = XLSX.utils.aoa_to_sheet([[companyLine ? `${companyLine} - ${result.title}` : result.title], [], head, ...body]);
  ws["!cols"] = result.columns.map((c) => ({ wch: c.type === "text" ? 28 : 14 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, result.title.slice(0, 31).replace(/[:\\/?*[\]]/g, " "));
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

function reportsForRole(role) {
  return Object.entries(REPORTS).filter(([, r]) => r.roles.includes(role)).map(([key, r]) => ({ key, title: r.title(r.params({}, { today: "2000-01-01" })) }));
}

module.exports = {
  ALL_ROLES, MONEY_ROLES, REPORTS, RULES,
  ageBucket, stockToOrder, stockLevels, canOpen, canSeeMoney,
  runReport, attention, ruleSettings, saveRuleSettings, reportSheet, reportsForRole
};
