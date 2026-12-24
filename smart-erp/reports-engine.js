/**
 * Reports and "needs attention" rules (docs/ideas/reports-dashboard.md).
 * Interface: attention(pool, ctx), runReport(pool, ctx, key, params), reportSheet(result),
 * ruleSettings(pool, factoryId), saveRuleSettings(pool, factoryId, list), stockLevels, stockToOrder.
 * ctx = { factoryId, yearLabel, role, today: "YYYY-MM-DD" }.
 * A rule is its report run with a filter, so a rule's count always equals the rows its report shows.
 * Bills and open orders are read across all year_labels: last year's unpaid bill is still owed.
 */
const XLSX = require("xlsx");
const builder = require("./report-builder");

const { MONEY_ROLES, ALL_ROLES, canSeeMoney } = builder;

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const num = (v) => Number(v) || 0;
const round = (v, places) => Math.round(num(v) * 10 ** places) / 10 ** places;
const daysBefore = (iso, n) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

// Ageing buckets by days since the bill date (the outstanding dataset computes the same in SQL)
function ageBucket(days) {
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}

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

/* Standard reports: each is a builder spec (report-builder.js), so a rule, the standard report and a
 * user's "Save as" copy all run the same definition. params() settles the inputs; spec() builds the report. */
const REPORTS = {
  ageing: {
    title: (p) => (p.side === "payable" ? "Ageing: bills we owe" : "Ageing: money owed to us"),
    roles: ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"],
    sideRoles: { payable: ["OWNER", "ACCOUNTS_BILLING"] },
    params: (p) => ({ side: p.side === "payable" ? "payable" : "receivable", minDays: Math.max(0, Math.floor(num(p.minDays))) }),
    spec: (p) => ({
      dataset: "outstanding", columns: ["party", "billNo", "billDate", "days", "bucket", "amount", "balance"],
      filters: [{ field: "side", op: "is", value: p.side }, { field: "days", op: "gt", value: p.minDays }],
      chart: { type: "bar", by: "bucket", value: "balance" }
    })
  },
  sales: {
    title: (p) => (p.by === "item" ? "Sales by item" : "Sales by customer"),
    roles: ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"],
    params: (p, ctx) => ({
      by: p.by === "item" ? "item" : "customer",
      to: isDate(p.to) ? p.to : ctx.today,
      from: isDate(p.from) ? p.from : daysBefore(isDate(p.to) ? p.to : ctx.today, 29)
    }),
    spec: (p) => (p.by === "item"
      ? { dataset: "sales_lines", period: { kind: "custom", from: p.from, to: p.to }, groupBy: { field: "item" },
          values: [{ field: "qty", agg: "sum" }, { measure: "invoices" }, { field: "value", agg: "sum" }], sort: { key: "value_sum", dir: "desc" }, chart: { type: "bar", top: 10, value: "value_sum" } }
      : { dataset: "sales_invoices", period: { kind: "custom", from: p.from, to: p.to }, groupBy: { field: "party" },
          values: [{ measure: "invoices" }, { field: "qty", agg: "sum" }, { field: "value", agg: "sum" }], sort: { key: "value_sum", dir: "desc" }, chart: { type: "bar", top: 10, value: "value_sum" } })
  },
  dispatch: {
    title: (p) => (p.status === "pending" ? "Dispatched, not invoiced" : "Dispatch register"),
    roles: ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING", "STORE_KEEPER"],
    params: (p, ctx) => {
      const status = ["invoiced", "pending"].includes(p.status) ? p.status : "all";
      const to = isDate(p.to) ? p.to : ctx.today;
      // The "pending" filter is a backlog, so by default it is not limited to a date window
      const from = isDate(p.from) ? p.from : (status === "pending" ? "" : daysBefore(to, 29));
      return { status, from, to, minDays: Math.max(0, Math.floor(num(p.minDays))) };
    },
    spec: (p) => ({
      dataset: "dcs", columns: ["kind", "dcNo", "dcDate", "party", "qty", "value", "invNo", "days"],
      filters: [
        ...(p.status === "pending" ? [{ field: "status", op: "is", value: "Not invoiced" }, { field: "days", op: "gt", value: p.minDays }] : []),
        ...(p.status === "invoiced" ? [{ field: "status", op: "is_not", value: "Not invoiced" }] : [])
      ],
      ...(p.from ? { period: { kind: "custom", from: p.from, to: p.to } } : {}),
      chart: { type: "bar", by: "dcDate" }
    })
  },
  pending: {
    title: (p) => (p.side === "supplier" ? "Pending supplier deliveries" : "Pending customer orders"),
    roles: ["OWNER", "PLANT_MANAGER", "PRODUCTION_SUPERVISOR", "STORE_KEEPER"],
    sideRoles: { supplier: ["OWNER", "PLANT_MANAGER", "STORE_KEEPER"] },
    // minLate: only lines this many days past due; -1 = every open line, due or not
    params: (p) => ({ side: p.side === "supplier" ? "supplier" : "customer", minLate: p.minLate == null || p.minLate === "" ? -1 : Math.floor(num(p.minLate)) }),
    spec: (p) => ({
      dataset: "order_lines", columns: ["kind", "party", "poNo", "poDate", "item", "qtyPending", "dueDate", "daysLate"],
      filters: [{ field: "side", op: "is", value: p.side }, ...(p.minLate >= 0 ? [{ field: "daysLate", op: "gt", value: p.minLate }] : [])],
      chart: { type: "bar", by: "lateBand" }
    })
  },
  stock: {
    title: () => "Stock to order",
    roles: ["OWNER", "PLANT_MANAGER", "STORE_KEEPER"],
    params: () => ({}),
    spec: () => ({
      dataset: "stock", columns: ["code", "name", "unit", "qty", "rol", "toOrder", "value"],
      filters: [{ field: "toOrder", op: "gt", value: 0 }], sort: { key: "toOrder", dir: "desc" },
      chart: { type: "bar", by: "code", value: "toOrder", top: 10 }
    })
  },
  grn_rejection: {
    title: () => "Vendor GRN rejection %",
    roles: ["OWNER", "PLANT_MANAGER", "STORE_KEEPER", "QA_INSPECTOR"],
    params: (p, ctx) => ({
      to: isDate(p.to) ? p.to : ctx.today,
      from: isDate(p.from) ? p.from : daysBefore(isDate(p.to) ? p.to : ctx.today, 89)
    }),
    spec: (p) => ({
      dataset: "grn_lines", period: { kind: "custom", from: p.from, to: p.to }, groupBy: { field: "vendor" },
      values: [{ measure: "lines" }, { field: "received", agg: "sum" }, { field: "accepted", agg: "sum" }, { field: "rejected", agg: "sum" }, { measure: "rejectionPct" }],
      sort: { key: "rejectionPct", dir: "desc" }, chart: { type: "bar", top: 10, value: "rejectionPct" }
    })
  },
  prod_rejection: {
    title: () => "Production rejection %",
    roles: ["OWNER", "PLANT_MANAGER", "PRODUCTION_SUPERVISOR", "QA_INSPECTOR"],
    params: (p, ctx) => ({
      to: isDate(p.to) ? p.to : ctx.today,
      from: isDate(p.from) ? p.from : daysBefore(isDate(p.to) ? p.to : ctx.today, 89)
    }),
    spec: (p) => ({
      dataset: "wo_returns", period: { kind: "custom", from: p.from, to: p.to }, groupBy: { field: "item" },
      values: [{ measure: "lines" }, { field: "qty", agg: "sum" }, { field: "accepted", agg: "sum" }, { field: "rejected", agg: "sum" }, { measure: "rejectionPct" }],
      sort: { key: "rejectionPct", dir: "desc" }, chart: { type: "bar", top: 10, value: "rejectionPct" }
    })
  },
  subcon_rejection: {
    title: () => "Subcontract QC rejection %",
    roles: ["OWNER", "PLANT_MANAGER", "QA_INSPECTOR"],
    params: (p, ctx) => ({
      to: isDate(p.to) ? p.to : ctx.today,
      from: isDate(p.from) ? p.from : daysBefore(isDate(p.to) ? p.to : ctx.today, 89)
    }),
    spec: (p) => ({
      dataset: "subcon_inspections", period: { kind: "custom", from: p.from, to: p.to }, groupBy: { field: "supplier" },
      values: [{ measure: "inspections" }, { field: "qty", agg: "sum" }, { field: "rejected", agg: "sum" }, { measure: "rejectionPct" }],
      sort: { key: "rejectionPct", dir: "desc" }, chart: { type: "bar", top: 10, value: "rejectionPct" }
    })
  },
  breakdowns: {
    title: () => "Machine breakdowns & downtime",
    roles: ["OWNER", "PLANT_MANAGER", "PRODUCTION_SUPERVISOR"],
    params: (p, ctx) => ({
      to: isDate(p.to) ? p.to : ctx.today,
      from: isDate(p.from) ? p.from : daysBefore(isDate(p.to) ? p.to : ctx.today, 89)
    }),
    spec: (p) => ({
      dataset: "breakdowns", period: { kind: "custom", from: p.from, to: p.to }, groupBy: { field: "machine" },
      values: [{ measure: "breakdowns" }, { measure: "breakdownHours" }, { field: "repairCost", agg: "sum" }, { field: "downtimeCost", agg: "sum" }],
      sort: { key: "breakdownHours", dir: "desc" }, chart: { type: "bar", top: 10, value: "breakdownHours" }
    })
  },
  maintenance: {
    title: () => "Maintenance log",
    roles: ["OWNER", "PLANT_MANAGER", "PRODUCTION_SUPERVISOR"],
    params: (p, ctx) => ({
      to: isDate(p.to) ? p.to : ctx.today,
      from: isDate(p.from) ? p.from : daysBefore(isDate(p.to) ? p.to : ctx.today, 89)
    }),
    spec: (p) => ({
      dataset: "maintenance", period: { kind: "custom", from: p.from, to: p.to },
      columns: ["date", "machine", "task", "status", "notes"],
      chart: { type: "bar", by: "machine" }
    })
  }
};

// The Standard list on the Reports screen: each report with its common starting inputs, department category & plain-English summary
const STANDARD = [
  ["ageing", { side: "receivable" }, "Finance & Cash", "Unpaid customer invoices grouped by 0-30, 31-60, 61-90 and 90+ days overdue."],
  ["ageing", { side: "payable" }, "Finance & Cash", "Unpaid vendor and subcontractor bills we owe by ageing bucket."],
  ["sales", { by: "customer" }, "Sales & Dispatch", "Top customers by invoiced value, invoice count, and dispatched quantity."],
  ["sales", { by: "item" }, "Sales & Dispatch", "Best-selling parts and products ranked by sales revenue and volume."],
  ["dispatch", { status: "all" }, "Sales & Dispatch", "All outward delivery challans with party, quantity, value, and invoice link."],
  ["dispatch", { status: "pending" }, "Sales & Dispatch", "Goods already dispatched on DC that have not been billed on an invoice yet."],
  ["pending", { side: "customer" }, "Orders & Inventory", "Open customer purchase order lines still pending dispatch, with days late."],
  ["pending", { side: "supplier" }, "Orders & Inventory", "Open vendor PO lines not yet received at stores, flagging late deliveries."],
  ["stock", {}, "Orders & Inventory", "Items currently below reorder level (ROL) with exact quantity to order."],
  ["grn_rejection", {}, "Quality & Rejections", "Incoming vendor material quality ranked by GRN rejection percentage."],
  ["prod_rejection", {}, "Quality & Rejections", "Shop-floor work-order returns ranked by part rejection percentage."],
  ["subcon_rejection", {}, "Quality & Rejections", "Job-work and subcontractor QC inspections ranked by rejection percentage."],
  ["breakdowns", {}, "Plant & Maintenance", "Machine downtime hours, breakdown count, repair cost, and lost machine cost."],
  ["maintenance", {}, "Plant & Maintenance", "Preventive and corrective maintenance jobs completed or pending by machine."]
];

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

function canOpen(role, key, params = {}) {
  const r = REPORTS[key];
  if (!r || !r.roles.includes(role)) return false;
  const side = params.side;
  if (r.sideRoles && side && r.sideRoles[side]) return r.sideRoles[side].includes(role);
  return true;
}

// The standard report's spec, after the role check; money parts are dropped for roles without money access
function standardSpec(ctx, key, rawParams = {}) {
  const r = REPORTS[key];
  if (!r) throw Object.assign(new Error("Unknown report."), { status: 400 });
  const p = r.params(rawParams || {}, ctx);
  if (!canOpen(ctx.role, key, p)) throw Object.assign(new Error("This report is not available to your role."), { status: 403 });
  return { params: p, title: r.title(p), spec: r.spec(p) };
}

async function runReport(pool, ctx, key, rawParams = {}, { limit = builder.LIMIT_EXPORT } = {}) {
  const s = standardSpec(ctx, key, rawParams);
  const result = await builder.run(pool, s.spec, ctx, { limit, strip: true });
  return { ...result, key, title: s.title, params: s.params };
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
    if (!result.count) continue;
    const amount = rule.sum && canSeeMoney(ctx.role) ? round(result.total[rule.sum], 2) : null;
    items.push({ key: rule.key, label: rule.label, threshold: s.threshold, unit: rule.unit, count: result.count, amount, report: rule.report, params });
  }
  // Worst first: money at stake, then how many records
  items.sort((a, b) => num(b.amount) - num(a.amount) || b.count - a.count);
  return { role: ctx.role, checks: mine.length, items };
}

function reportSheet(result, companyLine) {
  const head = result.columns.map((c) => c.label);
  const body = result.rows.map((r) => result.columns.map((c) => (r[c.key] == null ? "" : r[c.key])));
  const total = result.total && Object.keys(result.total).length
    ? [result.columns.map((c, i) => (i === 0 ? "Total" : result.total[c.key] == null ? "" : result.total[c.key]))] : [];
  const note = result.truncated ? [[`First ${result.limit} rows only. Add a filter to see the rest.`]] : [];
  const ws = XLSX.utils.aoa_to_sheet([[companyLine ? `${companyLine} - ${result.title}` : result.title], ...note, [], head, ...body, ...total]);
  ws["!cols"] = result.columns.map((c) => ({ wch: c.type === "text" ? 28 : 14 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, result.title.slice(0, 31).replace(/[:\\/?*[\]]/g, " "));
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

function reportsForRole(role) {
  return STANDARD.filter(([key, p]) => canOpen(role, key, p)).map(([key, p, category, description]) => ({
    key,
    params: p,
    title: REPORTS[key].title(REPORTS[key].params(p, { today: "2000-01-01" })),
    category: category || "General",
    description: description || ""
  }));
}

module.exports = {
  ALL_ROLES, MONEY_ROLES, REPORTS, RULES,
  ageBucket, stockToOrder, stockLevels, canOpen, canSeeMoney,
  standardSpec, runReport, attention, ruleSettings, saveRuleSettings, reportSheet, reportsForRole
};
