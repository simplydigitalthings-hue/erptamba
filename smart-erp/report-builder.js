/**
 * Custom report builder (docs/ideas/reports-dashboard.md). A report is a spec over a fixed dataset:
 *   { dataset, columns:[field], filters:[{field, op, value, value2}], period:{field, kind, from, to},
 *     groupBy:{field, bucket}, splitBy:{field, bucket}, values:[{field, agg} | {measure}],
 *     sort:{key, dir}, chart:{type, by, value, top} }
 * Interface: datasetsFor(role), compile(spec, ctx), run(pool, spec, ctx, opts), stripMoney(spec, role), periodRange.
 * ctx = { factoryId, yearLabel, role, today: "YYYY-MM-DD" }.
 * Every field, operator, aggregate and bucket is checked against the dataset; user values only ever reach SQL as $n.
 * Datasets read across all year_labels (an old unpaid bill is still owed); stock is per year, like the stock screen.
 */
const MONEY_ROLES = ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"];
const ALL_ROLES = ["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING", "STORE_KEEPER", "PRODUCTION_SUPERVISOR", "QA_INSPECTOR", "HR_PAYROLL"];
const canSeeMoney = (role) => MONEY_ROLES.includes(role);

const VALID_INV = "d.invno IS NOT NULL AND TRIM(d.invno) <> '' AND LOWER(TRIM(d.invno)) <> 'nil'";
// Name lookups prefer the record's own year, then any year
const CUST = (a) => `LEFT JOIN LATERAL (SELECT cust_name FROM customer c WHERE c.factory_id = ${a}.factory_id AND c.cust_id = ${a}.custid ORDER BY (c.year_label = ${a}.year_label) DESC LIMIT 1) c ON TRUE`;
const ITEM = (a, col) => `LEFT JOIN LATERAL (SELECT item_code, item_name FROM item i WHERE i.factory_id = ${a}.factory_id AND i.item_id = ${a}.${col} ORDER BY (i.year_label = ${a}.year_label) DESC LIMIT 1) i ON TRUE`;
const VEND = (a, col) => `LEFT JOIN LATERAL (SELECT vendor_name FROM vendor v WHERE v.factory_id = ${a}.factory_id AND v.vendor_code = ${a}.${col} ORDER BY (v.year_label = ${a}.year_label) DESC LIMIT 1) v ON TRUE`;
const SUPP = (a, col) => `LEFT JOIN LATERAL (SELECT supp_name FROM supplier sp WHERE sp.factory_id = ${a}.factory_id AND sp.supp_id = ${a}.${col} ORDER BY (sp.year_label = ${a}.year_label) DESC LIMIT 1) sp ON TRUE`;
const MACH = (a, col) => `LEFT JOIN LATERAL (SELECT mach_name, machine_hr_rate FROM machine m WHERE m.factory_id = ${a}.factory_id AND m.mach_id = ${a}.${col} ORDER BY (m.year_label = ${a}.year_label) DESC LIMIT 1) m ON TRUE`;
const ITEM_LABEL = "TRIM(COALESCE(i.item_code, '') || ' ' || COALESCE(i.item_name, ''))";
const INV_TEXT = (a) => `CASE WHEN ${VALID_INV.replace(/\bd\./g, a + ".")} THEN TRIM(${a}.invno) WHEN LOWER(TRIM(${a}.invno)) = 'nil' THEN 'Nil' ELSE '' END`;

// Hours from the breakdown's free text: "4.25 hrs" / "4.25", "2:30", else brkto - brkfrom ("10:30 AM"); crosses midnight
const TIME_RE = String.raw`^\s*[0-9]{1,2}:[0-5][0-9]\s*([AaPp][Mm])?\s*$`;
const minutesOf = (col) => String.raw`((split_part(TRIM(${col}), ':', 1)::int % CASE WHEN ${col} ~* '[ap]m' THEN 12 ELSE 24 END) * 60
  + CASE WHEN ${col} ~* 'pm' THEN 720 ELSE 0 END + substring(${col} from ':([0-5][0-9])')::int)`;
function hoursSql(spent, from, to) {
  return String.raw`(CASE
    WHEN ${spent} ~* '^\s*[0-9]+(\.[0-9]+)?\s*(h|hr|hrs|hour|hours)?\s*$' THEN substring(${spent} from '([0-9]+(\.[0-9]+)?)')::numeric
    WHEN ${spent} ~ '^\s*[0-9]+:[0-5][0-9]\s*$' THEN split_part(TRIM(${spent}), ':', 1)::numeric + split_part(TRIM(${spent}), ':', 2)::numeric / 60
    WHEN ${from} ~ '${TIME_RE}' AND ${to} ~ '${TIME_RE}' THEN ((${minutesOf(to)} - ${minutesOf(from)} + 1440) % 1440)::numeric / 60
    ELSE NULL END)`;
}

const R = { O: "OWNER", P: "PLANT_MANAGER", A: "ACCOUNTS_BILLING", S: "STORE_KEEPER", PR: "PRODUCTION_SUPERVISOR", Q: "QA_INSPECTOR" };
const f = (key, label, type, extra = {}) => ({ key, label, type, ...extra });
const rejPct = (rej, base) => `ROUND((100.0 * SUM(${rej}) / NULLIF(SUM(${base}), 0))::numeric, 2)`;

/* Base SQL tokens: {F} factory id, {T} today, {Y} logged-in year. Fields are columns of the base query. */
const DATASETS = {
  sales_invoices: {
    title: "Sales invoices", roles: [R.O, R.P, R.A], dateField: "invDate",
    sql: `SELECT 'Sales' AS kind, COALESCE(c.cust_name, 'Customer') AS party, TRIM(d.invno) AS "invNo", d.invdate::date AS "invDate",
                 TRIM(d.dcno) AS "dcNo", d.totqty AS qty, d.taxable_amt AS taxable, d.total_gst AS gst, d.totval AS value, d.balance
          FROM dcinv d ${CUST("d")} WHERE d.factory_id = {F} AND ${VALID_INV}
          UNION ALL
          SELECT 'Job work', COALESCE(c.cust_name, 'Customer'), TRIM(d.invno), d.invdate::date, TRIM(d.dcno), d.totqty, d.taxable_amt, d.total_gst, d.totval, d.balance
          FROM dcoutgoinginv d ${CUST("d")} WHERE d.factory_id = {F} AND ${VALID_INV}`,
    fields: [f("kind", "Type", "text"), f("party", "Customer", "text"), f("invNo", "Invoice no.", "text"), f("invDate", "Invoice date", "date"),
      f("dcNo", "DC no.", "text"), f("qty", "Qty", "num"), f("taxable", "Taxable value", "money"), f("gst", "GST", "money"),
      f("value", "Invoice value", "money"), f("balance", "Balance", "money")],
    measures: [{ key: "invoices", label: "Invoices", type: "int", sql: "COUNT(*)" }],
    sort: `x."invDate" DESC, x."invNo" DESC`
  },

  sales_lines: {
    title: "Sales invoice lines", roles: [R.O, R.P, R.A, R.PR], dateField: "invDate",
    sql: `SELECT 'Sales' AS kind, COALESCE(c.cust_name, 'Customer') AS party, TRIM(d.invno) AS "invNo", d.invdate::date AS "invDate",
                 TRIM(COALESCE(NULLIF(TRIM(s.code), ''), 'Item') || ' ' || COALESCE(s.name, '')) AS item, s.qty, s.rate, s.amount AS value, 'm' || d.dcinvid AS inv_key
          FROM dcinv d JOIN dcinvsub s ON s.factory_id = d.factory_id AND s.year_label = d.year_label AND s.dcinvid = d.dcinvid ${CUST("d")}
          WHERE d.factory_id = {F} AND ${VALID_INV}
          UNION ALL
          SELECT 'Job work', COALESCE(c.cust_name, 'Customer'), TRIM(d.invno), d.invdate::date,
                 TRIM(COALESCE(NULLIF(TRIM(s.code), ''), 'Item') || ' ' || COALESCE(s.name, '')), s.qty, s.rate, s.amount, 'l' || d.id
          FROM dcoutgoinginv d JOIN dcoutgoingsubinv s ON s.factory_id = d.factory_id AND s.year_label = d.year_label AND s.dcid = d.id ${CUST("d")}
          WHERE d.factory_id = {F} AND ${VALID_INV}`,
    fields: [f("kind", "Type", "text"), f("party", "Customer", "text"), f("invNo", "Invoice no.", "text"), f("invDate", "Invoice date", "date"),
      f("item", "Item", "text"), f("qty", "Qty", "num"), f("rate", "Rate", "money", { noTotal: true }), f("value", "Value", "money")],
    measures: [{ key: "invoices", label: "Invoices", type: "int", sql: "COUNT(DISTINCT x.inv_key)" }],
    sort: `x."invDate" DESC, x."invNo" DESC`
  },

  dcs: {
    title: "Delivery challans", roles: [R.O, R.P, R.A, R.S], dateField: "dcDate",
    sql: `SELECT o.*, ({T} - o."dcDate") AS days FROM (
            SELECT 'Sales' AS kind, TRIM(d.dcno) AS "dcNo", d.dcdate AS "dcDate", COALESCE(c.cust_name, 'Customer') AS party,
                   d.totqty AS qty, d.totval AS value, ${INV_TEXT("d")} AS "invNo"
            FROM dcinv d ${CUST("d")} WHERE d.factory_id = {F}
            UNION ALL
            SELECT 'Job work', TRIM(d.dcno), d.dcdate, COALESCE(c.cust_name, 'Customer'), d.totqty, d.totval, ${INV_TEXT("d")}
            FROM dcoutgoinginv d ${CUST("d")} WHERE d.factory_id = {F}
          ) o`,
    // status: "Nil" on a DC means no invoice is due
    fields: [f("kind", "Type", "text"), f("dcNo", "DC no.", "text"), f("dcDate", "DC date", "date"), f("party", "Customer", "text"),
      f("qty", "Qty", "num"), f("value", "Value", "money"), f("invNo", "Invoice no.", "text"), f("days", "Days since DC", "int"),
      f("status", "Invoice status", "text", { sql: `CASE WHEN x."invNo" = '' THEN 'Not invoiced' WHEN x."invNo" = 'Nil' THEN 'No invoice due' ELSE 'Invoiced' END` })],
    measures: [{ key: "dcs", label: "DCs", type: "int", sql: "COUNT(*)" }],
    sort: `x."dcDate" DESC, x."dcNo" DESC`
  },

  outstanding: {
    title: "Outstanding bills", roles: [R.O, R.P, R.A], dateField: "billDate",
    restrict: { PLANT_MANAGER: `x.side = 'receivable'` },
    sql: `SELECT o.*, ({T} - o."billDate") AS days,
                 CASE WHEN {T} - o."billDate" <= 30 THEN '0-30' WHEN {T} - o."billDate" <= 60 THEN '31-60'
                      WHEN {T} - o."billDate" <= 90 THEN '61-90' ELSE '90+' END AS bucket
          FROM (
            SELECT 'receivable' AS side, 'Sales' AS kind, COALESCE(c.cust_name, 'Customer') AS party, TRIM(d.invno) AS "billNo",
                   COALESCE(d.invdate::date, d.dcdate) AS "billDate", d.totval AS amount, d.balance
            FROM dcinv d ${CUST("d")} WHERE d.factory_id = {F} AND d.balance > 0 AND ${VALID_INV}
            UNION ALL
            SELECT 'receivable', 'Job work', COALESCE(c.cust_name, 'Customer'), TRIM(d.invno), COALESCE(d.invdate::date, d.dcdate), d.totval, d.balance
            FROM dcoutgoinginv d ${CUST("d")} WHERE d.factory_id = {F} AND d.balance > 0 AND ${VALID_INV}
            UNION ALL
            SELECT 'payable', 'Purchase', COALESCE(v.vendor_name, 'Vendor'), TRIM(d.invno), COALESCE(d.invdate::date, d.grndate), d.totval, d.balance
            FROM purchase d ${VEND("d", "vendorcode")} WHERE d.factory_id = {F} AND d.balance > 0 AND ${VALID_INV}
            UNION ALL
            SELECT 'payable', 'SubContract', COALESCE(sp.supp_name, 'Supplier'), TRIM(d.invno), COALESCE(d.invdate, d.dcdate), d.totval, d.balance
            FROM dcsubconincoming d ${SUPP("d", "suppid")} WHERE d.factory_id = {F} AND d.balance > 0 AND ${VALID_INV}
          ) o`,
    fields: [f("side", "Side", "text", { options: ["receivable", "payable"] }), f("kind", "Type", "text"), f("party", "Party", "text"),
      f("billNo", "Bill no.", "text"), f("billDate", "Bill date", "date"), f("days", "Days", "int"),
      f("bucket", "Age", "text", { order: ["0-30", "31-60", "61-90", "90+"] }),
      f("amount", "Bill amount", "money"), f("balance", "Balance", "money")],
    measures: [{ key: "bills", label: "Bills", type: "int", sql: "COUNT(*)" },
      { key: "avgAge", label: "Average age of unpaid bills (days)", type: "num", sql: `ROUND(AVG(x.days)::numeric, 1)` }],
    sort: `x.days DESC, x.party`
  },

  order_lines: {
    title: "Open order lines", roles: [R.O, R.P, R.PR, R.S], dateField: "dueDate",
    restrict: { PRODUCTION_SUPERVISOR: `x.side = 'customer'` },
    sql: `SELECT o.*, CASE WHEN o."dueDate" IS NULL THEN 0 ELSE GREATEST(0, {T} - o."dueDate") END AS "daysLate",
                 CASE WHEN o."dueDate" IS NULL OR {T} - o."dueDate" <= 0 THEN 'Not due' WHEN {T} - o."dueDate" <= 7 THEN '1-7 days late'
                      WHEN {T} - o."dueDate" <= 30 THEN '8-30 days late' ELSE '30+ days late' END AS "lateBand"
          FROM (
            SELECT 'customer' AS side, 'Customer PO' AS kind, COALESCE(c.cust_name, 'Customer') AS party, TRIM(h.pono) AS "poNo", h.podate AS "poDate",
                   ${ITEM_LABEL} AS item, s.qtytosend AS "qtyPending", s.duedate AS "dueDate"
            FROM mfgposub s JOIN mfgpo h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.poid = s.poid
            ${CUST("h")} ${ITEM("s", "itemid")}
            WHERE s.factory_id = {F} AND s.qtytosend > 0 AND COALESCE(s.statusc, false) = false
              AND COALESCE(h.cancl, false) = false AND COALESCE(h.isopenpo, false) = false
            UNION ALL
            SELECT 'customer', 'Job-work PO', COALESCE(c.cust_name, 'Customer'), TRIM(h.pono), h.podate, ${ITEM_LABEL}, s.qtytosend, s.duedate
            FROM labposub s JOIN labpo h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.poid = s.poid
            ${CUST("h")} ${ITEM("s", "itemid")}
            WHERE s.factory_id = {F} AND s.qtytosend > 0 AND COALESCE(s.statusc, false) = false
              AND COALESCE(h.cancl, false) = false AND COALESCE(h.isopenpo, false) = false AND COALESCE(h.statusc, false) = false
            UNION ALL
            SELECT 'supplier', 'Purchase', COALESCE(v.vendor_name, 'Vendor'), TRIM(h.pono),
                   CASE WHEN h.podate ~ '^\\d{4}-\\d{2}-\\d{2}' THEN LEFT(h.podate, 10)::date END, ${ITEM_LABEL}, s.qty_to_reci, s.duedate
            FROM purch_po_sub s JOIN purch_po h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.poid = s.poid
            ${VEND("h", "vendor_code")} ${ITEM("s", "item_id")}
            WHERE s.factory_id = {F} AND s.qty_to_reci > 0 AND COALESCE(h.cancl, false) = false AND COALESCE(h.is_open_po, false) = false
          ) o`,
    fields: [f("side", "Side", "text", { options: ["customer", "supplier"] }), f("kind", "Type", "text"), f("party", "Party", "text"),
      f("poNo", "PO no.", "text"), f("poDate", "PO date", "date"), f("item", "Item", "text"), f("qtyPending", "Qty pending", "num"),
      f("dueDate", "Due date", "date"), f("daysLate", "Days late", "int"),
      f("lateBand", "Lateness", "text", { order: ["Not due", "1-7 days late", "8-30 days late", "30+ days late"] })],
    measures: [{ key: "lines", label: "Order lines", type: "int", sql: "COUNT(*)" }],
    sort: `x."dueDate" NULLS LAST, x.party`
  },

  stock: {
    title: "Stock (this year)", roles: [R.O, R.P, R.S], dateField: null,
    // Same sums as stockLevels() and the "To Order" rule of the stock screen
    sql: `SELECT o.*, CASE WHEN o.rol > 0 AND o.rol - o.qty > 0 THEN ROUND((o.rol - o.qty)::numeric, 3) ELSE 0 END AS "toOrder" FROM (
            SELECT i.item_code AS code, i.item_name AS name, COALESCE(i.measure_unit, '') AS unit,
                   COALESCE(SUM(s.bal_qty) FILTER (WHERE s.bal_qty > 0), 0) AS qty,
                   CASE WHEN TRIM(COALESCE(i.rol, '')) ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN TRIM(i.rol)::numeric ELSE 0 END AS rol,
                   COALESCE(SUM(s.bal_qty * s.rate) FILTER (WHERE s.bal_qty > 0), 0) AS value
            FROM item i
            LEFT JOIN store_add_sub s ON s.factory_id = i.factory_id AND s.year_label = i.year_label AND s.item_id = i.item_id
            WHERE i.factory_id = {F} AND i.year_label = {Y} AND (i.hide = false OR i.hide IS NULL)
            GROUP BY i.item_id, i.item_code, i.item_name, i.measure_unit, i.rol
          ) o`,
    fields: [f("code", "Item code", "text"), f("name", "Item", "text"), f("unit", "Unit", "text"), f("qty", "In stock", "num"),
      f("rol", "Reorder level", "num", { noTotal: true }), f("toOrder", "To order", "num"), f("value", "Stock value", "money")],
    measures: [{ key: "items", label: "Items", type: "int", sql: "COUNT(*)" }],
    sort: `x.code`
  },

  grn_lines: {
    title: "Goods received (GRN lines)", roles: [R.O, R.P, R.S, R.Q], dateField: "grnDate",
    sql: `SELECT d.purchid::text AS "grnNo", d.grndate AS "grnDate", COALESCE(v.vendor_name, 'Vendor') AS vendor, TRIM(d.dcno) AS "dcNo",
                 ${ITEM_LABEL} AS item, s.qty AS received, s.accpqty AS accepted, s.rejqty AS rejected, s.amount AS value
          FROM purchase_sub s JOIN purchase d ON d.factory_id = s.factory_id AND d.year_label = s.year_label AND d.purchid = s.purchid
          ${VEND("d", "vendorcode")} ${ITEM("s", "itemid")}
          WHERE s.factory_id = {F}`,
    fields: [f("grnNo", "GRN no.", "text"), f("grnDate", "GRN date", "date"), f("vendor", "Vendor", "text"), f("dcNo", "DC no.", "text"),
      f("item", "Item", "text"), f("received", "Received", "num"), f("accepted", "Accepted", "num"), f("rejected", "Rejected", "num"),
      f("value", "Value", "money")],
    // Only inspected lines (accepted + rejected > 0) count towards rejection
    measures: [{ key: "lines", label: "Lines", type: "int", sql: "COUNT(*)" },
      { key: "rejectionPct", label: "Rejection %", type: "pct", sql: rejPct("x.rejected", "x.accepted + x.rejected") }],
    sort: `x."grnDate" DESC, x."grnNo" DESC`
  },

  wo_returns: {
    title: "Work-order returns", roles: [R.O, R.P, R.PR, R.Q], dateField: "dcDate",
    sql: `SELECT TRIM(h.dc_no) AS "dcNo", h.dc_date AS "dcDate", COALESCE(h.from_whom, '') AS "fromWhom", ${ITEM_LABEL} AS item,
                 TRIM(COALESCE(p.item_code, '') || ' ' || COALESCE(p.item_name, '')) AS product, s.qty, s.accp_qty AS accepted, s.rej_qty AS rejected
          FROM prodn_iwo_ret_sub s JOIN prodn_iwo_ret h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.dc_id = s.dc_id
          ${ITEM("s", "item_id")}
          LEFT JOIN LATERAL (SELECT item_code, item_name FROM item p WHERE p.factory_id = s.factory_id AND p.item_id = s.product_id ORDER BY (p.year_label = s.year_label) DESC LIMIT 1) p ON TRUE
          WHERE s.factory_id = {F}`,
    fields: [f("dcNo", "DC no.", "text"), f("dcDate", "Date", "date"), f("fromWhom", "From", "text"), f("item", "Item", "text"),
      f("product", "Product", "text"), f("qty", "Qty", "num"), f("accepted", "Accepted", "num"), f("rejected", "Rejected", "num")],
    measures: [{ key: "lines", label: "Lines", type: "int", sql: "COUNT(*)" },
      { key: "rejectionPct", label: "Rejection %", type: "pct", sql: rejPct("x.rejected", "x.accepted + x.rejected") }],
    sort: `x."dcDate" DESC, x."dcNo" DESC`
  },

  subcon_inspections: {
    title: "Sub-contract inspections", roles: [R.O, R.P, R.Q], dateField: "insDate",
    sql: `SELECT TRIM(n.ins_no) AS "insNo", n.ins_date AS "insDate", COALESCE(sp.supp_name, 'Supplier') AS supplier, TRIM(n.dc_no) AS "dcNo",
                 ${ITEM_LABEL} AS item, n.qty, n.rej_qty AS rejected, COALESCE(n.ins_by, '') AS inspector
          FROM inspection_sc n ${SUPP("n", "supp_id")} ${ITEM("n", "item_id")}
          WHERE n.factory_id = {F}`,
    fields: [f("insNo", "Inspection no.", "text"), f("insDate", "Date", "date"), f("supplier", "Supplier", "text"), f("dcNo", "DC no.", "text"),
      f("item", "Item", "text"), f("qty", "Qty inspected", "num"), f("rejected", "Rejected", "num"), f("inspector", "Inspected by", "text")],
    measures: [{ key: "inspections", label: "Inspections", type: "int", sql: "COUNT(*)" },
      { key: "rejectionPct", label: "Rejection %", type: "pct", sql: rejPct("x.rejected", "x.qty") }],
    sort: `x."insDate" DESC`
  },

  breakdowns: {
    title: "Machine breakdowns", roles: [R.O, R.P, R.PR], dateField: "date",
    sql: `SELECT o.*, ROUND((o.hours * o.rate)::numeric, 2) AS "downtimeCost" FROM (
            SELECT b.brkdate AS date, COALESCE(m.mach_name, 'Machine') AS machine, COALESCE(b.brkdet, '') AS problem,
                   COALESCE(b.detcorrect, '') AS correction, ROUND(${hoursSql("b.timespent", "b.brkfrom", "b.brkto")}, 2) AS hours,
                   b.amt AS "repairCost", COALESCE(m.machine_hr_rate, 0) AS rate
            FROM brkdown b ${MACH("b", "machid")} WHERE b.factory_id = {F}
          ) o`,
    fields: [f("date", "Date", "date"), f("machine", "Machine", "text"), f("problem", "Problem", "text"), f("correction", "Correction", "text"),
      f("hours", "Hours", "num"), f("repairCost", "Repair cost", "money"), f("downtimeCost", "Downtime cost", "money")],
    measures: [{ key: "breakdowns", label: "Breakdowns", type: "int", sql: "COUNT(*)" },
      { key: "breakdownHours", label: "Breakdown hours", type: "num", sql: "ROUND(SUM(x.hours), 2)" }],
    sort: `x.date DESC`
  },

  maintenance: {
    title: "Maintenance done", roles: [R.O, R.P, R.PR], dateField: "date",
    sql: `SELECT d.maindate AS date, COALESCE(m.mach_name, 'Machine') AS machine, COALESCE(t.mainname, '') AS task, COALESCE(d.descr, '') AS notes,
                 CASE WHEN d.statusc THEN 'Done' ELSE 'Not done' END AS status
          FROM maintaindata d ${MACH("d", "machid")}
          LEFT JOIN LATERAL (SELECT mainname FROM maintenance t WHERE t.factory_id = d.factory_id AND t.mainid = d.mainid ORDER BY (t.year_label = d.year_label) DESC LIMIT 1) t ON TRUE
          WHERE d.factory_id = {F}`,
    fields: [f("date", "Date", "date"), f("machine", "Machine", "text"), f("task", "Task", "text"), f("notes", "Notes", "text"),
      f("status", "Status", "text", { options: ["Done", "Not done"] })],
    measures: [{ key: "jobs", label: "Jobs", type: "int", sql: "COUNT(*)" }],
    sort: `x.date DESC`
  }
};

const AGGS = { sum: "Sum", count: "Count", avg: "Average", min: "Lowest", max: "Highest" };
const OPS = { text: ["is", "is_not", "contains"], other: ["gt", "lt", "between"] };
const BUCKETS = ["day", "week", "month", "quarter", "fy"];
const PERIODS = ["this_month", "last_month", "this_quarter", "this_fy", "last_fy", "last_30", "custom", "all"];
const CHARTS = ["bar", "line", "pie", "none"];
const NUMERIC = new Set(["num", "money", "int", "pct"]);
const LIMIT_SCREEN = 5000;
const LIMIT_EXPORT = 50000;
const MAX_SPLIT = 24;

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const iso = (d) => d.toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));

// Relative periods are resolved on every run, so a saved "this month" report rolls forward
function periodRange(period, today) {
  if (!period || !period.kind || period.kind === "all") return null;
  if (!PERIODS.includes(period.kind)) fail(400, "Unknown period.");
  const [y, m, d] = today.split("-").map(Number);
  const mi = m - 1;
  const fyStart = mi >= 3 ? y : y - 1;
  switch (period.kind) {
    case "this_month": return [iso(utc(y, mi, 1)), iso(utc(y, mi + 1, 0))];
    case "last_month": return [iso(utc(y, mi - 1, 1)), iso(utc(y, mi, 0))];
    case "this_quarter": { const q = Math.floor(mi / 3) * 3; return [iso(utc(y, q, 1)), iso(utc(y, q + 3, 0))]; }
    case "this_fy": return [`${fyStart}-04-01`, `${fyStart + 1}-03-31`];
    case "last_fy": return [`${fyStart - 1}-04-01`, `${fyStart}-03-31`];
    case "last_30": return [iso(utc(y, mi, d - 29)), today];
    case "custom": {
      if (!isDate(period.from) || !isDate(period.to)) fail(400, "Pick both dates for a custom period.");
      return period.from <= period.to ? [period.from, period.to] : [period.to, period.from];
    }
  }
  return null;
}

// What the screen may show: datasets for the role, fields without their SQL, money left out where not allowed
function datasetsFor(role) {
  const money = canSeeMoney(role);
  return Object.entries(DATASETS).filter(([, ds]) => ds.roles.includes(role)).map(([key, ds]) => ({
    key, title: ds.title, dateField: ds.dateField,
    fields: ds.fields.filter((x) => money || x.type !== "money").map(({ key: k, label, type, options, order }) => ({ key: k, label, type, options: options || order || undefined })),
    measures: ds.measures.filter((x) => money || x.type !== "money").map(({ key: k, label, type }) => ({ key: k, label, type }))
  }));
}

// A saved or standard report opened by a role without money access drops what mentions money
function stripMoney(spec, role) {
  const ds = DATASETS[spec && spec.dataset];
  if (!ds || canSeeMoney(role)) return { spec, hidden: [] };
  const isMoney = (k) => (ds.fields.find((x) => x.key === k) || {}).type === "money";
  const hidden = new Set();
  const keep = (k) => { if (isMoney(k)) { hidden.add(ds.fields.find((x) => x.key === k).label); return false; } return true; };
  const out = { ...spec };
  out.columns = (spec.columns || []).filter(keep);
  out.filters = (spec.filters || []).filter((x) => keep(x.field));
  out.values = (spec.values || []).filter((v) => !v.field || keep(v.field));
  if (spec.chart && spec.chart.value && !keep(spec.chart.value.replace(/_(sum|count|avg|min|max)$/, ""))) out.chart = { ...spec.chart, value: null };
  if (spec.groupBy && out.values.length === 0) out.values = [{ agg: "count" }];
  return { spec: out, hidden: [...hidden] };
}

function bucketSql(col, bucket) {
  switch (bucket) {
    case "day": return `${col}::date`;
    case "week": return `date_trunc('week', ${col}::date)::date`;
    case "month": return `date_trunc('month', ${col}::date)::date`;
    case "quarter": return `date_trunc('quarter', ${col}::date)::date`;
    case "fy": return `make_date(EXTRACT(YEAR FROM ${col}::date)::int - CASE WHEN EXTRACT(MONTH FROM ${col}::date) < 4 THEN 1 ELSE 0 END, 4, 1)`;
  }
  return col;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function bucketLabel(value, bucket) {
  if (value == null || value === "") return "(no date)";
  const v = String(value).slice(0, 10);
  const [y, m, d] = v.split("-").map(Number);
  switch (bucket) {
    case "week": return `Week of ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
    case "month": return `${MONTHS[m - 1]} ${y}`;
    case "quarter": return `${MONTHS[m - 1]}-${MONTHS[m + 1]} ${y}`;
    case "fy": return `FY ${y}-${String((y + 1) % 100).padStart(2, "0")}`;
  }
  return v;
}

/** Spec -> SQL. Pure: no database. Throws {status: 400|403} on anything not in the dataset's whitelist. */
function compile(spec, ctx, { limit = LIMIT_SCREEN } = {}) {
  if (!spec || typeof spec !== "object") fail(400, "Report spec is missing.");
  const ds = DATASETS[spec.dataset];
  if (!ds) fail(400, "Unknown dataset.");
  if (!ds.roles.includes(ctx.role)) fail(403, "This data is not available to your role.");
  const money = canSeeMoney(ctx.role);
  const field = (k) => {
    const x = ds.fields.find((y) => y.key === k);
    if (!x) fail(400, `Unknown field: ${String(k).slice(0, 40)}`);
    if (x.type === "money" && !money) fail(403, `${x.label} is not available to your role.`);
    return x;
  };
  const col = (x) => x.sql || `x."${x.key}"`;

  const params = [];
  const P = (v) => { params.push(v); return `$${params.length}`; };
  const tokens = {};
  const base = ds.sql
    .replace(/\{F\}/g, () => (tokens.F = tokens.F || P(ctx.factoryId) + "::int"))
    .replace(/\{T\}/g, () => (tokens.T = tokens.T || P(ctx.today) + "::date"))
    .replace(/\{Y\}/g, () => (tokens.Y = tokens.Y || P(ctx.yearLabel) + "::text"));

  const where = [];
  if (ds.restrict && ds.restrict[ctx.role]) where.push(ds.restrict[ctx.role]);
  const filters = Array.isArray(spec.filters) ? spec.filters : [];
  if (filters.length > 20) fail(400, "Too many filters.");
  for (const flt of filters) {
    const x = field(flt.field);
    const c = col(x);
    const ops = x.type === "text" ? OPS.text : OPS.other;
    if (!ops.includes(flt.op)) fail(400, `Unknown operator for ${x.label}.`);
    const val = (v) => {
      if (x.type === "text") return String(v == null ? "" : v).slice(0, 200);
      if (x.type === "date") { if (!isDate(v)) fail(400, `${x.label} needs a date.`); return v; }
      const n = Number(v);
      if (v === "" || v == null || !Number.isFinite(n)) fail(400, `${x.label} needs a number.`);
      return n;
    };
    const cast = x.type === "date" ? "::date" : x.type === "text" ? "::text" : "::numeric";
    if (flt.op === "is") where.push(`${c} = ${P(val(flt.value))}${cast}`);
    else if (flt.op === "is_not") where.push(`${c} IS DISTINCT FROM ${P(val(flt.value))}${cast}`);
    else if (flt.op === "contains") where.push(`${c} ILIKE '%' || ${P(val(flt.value).replace(/[\\%_]/g, (m) => "\\" + m))}::text || '%'`);
    else if (flt.op === "gt") where.push(`${c} > ${P(val(flt.value))}${cast}`);
    else if (flt.op === "lt") where.push(`${c} < ${P(val(flt.value))}${cast}`);
    else where.push(`${c} BETWEEN ${P(val(flt.value))}${cast} AND ${P(val(flt.value2))}${cast}`);
  }
  const range = periodRange(spec.period, ctx.today);
  if (range) {
    const pf = field((spec.period && spec.period.field) || ds.dateField);
    if (pf.type !== "date") fail(400, "The period needs a date field.");
    where.push(`${col(pf)}::date BETWEEN ${P(range[0])}::date AND ${P(range[1])}::date`);
  }
  const from = `FROM (${base}) x${where.length ? " WHERE " + where.join(" AND ") : ""}`;

  const chartType = spec.chart && CHARTS.includes(spec.chart.type) ? spec.chart.type : "bar";
  const sortDir = spec.sort && spec.sort.dir === "asc" ? "ASC" : "DESC";

  // Detail list: one row per record
  if (!spec.groupBy || !spec.groupBy.field) {
    const fields = [...new Set(Array.isArray(spec.columns) && spec.columns.length ? spec.columns : ds.fields.filter((x) => money || x.type !== "money").map((x) => x.key))]
      .slice(0, 40).map(field);
    const columns = fields.map((x) => ({ key: x.key, label: x.label, type: x.type }));
    const sortCol = spec.sort && fields.find((x) => x.key === spec.sort.key);
    const order = sortCol ? `${col(sortCol)} ${sortDir} NULLS LAST` : ds.sort;
    const totals = fields.filter((x) => (x.type === "num" || x.type === "money") && !x.noTotal);
    return {
      kind: "detail", columns, params, range, chartType,
      sql: `SELECT ${fields.map((x) => `${col(x)} AS "${x.key}"`).join(", ")} ${from} ORDER BY ${order} LIMIT ${limit + 1}`,
      totalSql: `SELECT COUNT(*) AS n${totals.map((x) => `, SUM(${col(x)}) AS "${x.key}"`).join("")} ${from}`,
      totalKeys: totals.map((x) => x.key)
    };
  }

  // Grouped: one row per group (and a column per split value)
  const gField = field(spec.groupBy.field);
  const gBucket = gField.type === "date" ? (BUCKETS.includes(spec.groupBy.bucket) ? spec.groupBy.bucket : "month") : null;
  if (gField.type !== "date" && gField.type !== "text") fail(400, `${gField.label} cannot be grouped on.`);
  const gSql = gBucket ? bucketSql(col(gField), gBucket) : col(gField);
  let sField = null, sBucket = null, sSql = null;
  if (spec.splitBy && spec.splitBy.field) {
    sField = field(spec.splitBy.field);
    if (sField.type !== "date" && sField.type !== "text") fail(400, `${sField.label} cannot be used to split.`);
    sBucket = sField.type === "date" ? (BUCKETS.includes(spec.splitBy.bucket) ? spec.splitBy.bucket : "month") : null;
    sSql = sBucket ? bucketSql(col(sField), sBucket) : col(sField);
  }
  const rawValues = Array.isArray(spec.values) && spec.values.length ? spec.values.slice(0, 8) : [{ agg: "count" }];
  const values = rawValues.map((v) => {
    if (v.measure) {
      const m = ds.measures.find((y) => y.key === v.measure);
      if (!m) fail(400, "Unknown measure.");
      if (m.type === "money" && !money) fail(403, `${m.label} is not available to your role.`);
      return { key: m.key, label: m.label, type: m.type, sql: m.sql };
    }
    if (!AGGS[v.agg]) fail(400, "Unknown calculation.");
    if (v.agg === "count" && !v.field) return { key: "count", label: "Count", type: "int", sql: "COUNT(*)" };
    const x = field(v.field);
    if (!NUMERIC.has(x.type) && !["count", "min", "max"].includes(v.agg)) fail(400, `${x.label} can only be counted.`);
    const type = v.agg === "count" ? "int" : v.agg === "avg" && x.type === "int" ? "num" : x.type;
    const label = v.agg === "count" ? `Count of ${x.label}` : `${AGGS[v.agg]} ${x.label.toLowerCase()}`;
    return { key: `${x.key}_${v.agg}`, label, type, sql: `${v.agg.toUpperCase()}(${col(x)})` };
  });
  if (sField && values.length !== 1) fail(400, "Split by works with one value column.");
  const seen = new Set();
  for (const v of values) { if (seen.has(v.key)) fail(400, `${v.label} is listed twice.`); seen.add(v.key); }
  const sortKey = spec.sort && values.find((v) => v.key === spec.sort.key);
  const order = sortKey ? `"${sortKey.key}" ${sortDir} NULLS LAST`
    : spec.sort && spec.sort.key === "group" ? `1 ${sortDir}`
      : gBucket || gField.order ? "1" : `"${values[0].key}" DESC NULLS LAST`;
  const vSel = values.map((v) => `${v.sql} AS "${v.key}"`).join(", ");
  return {
    kind: sField ? "split" : "grouped", params, range, chartType,
    group: { key: gField.key, label: gField.label, type: gBucket === "day" ? "date" : "text", bucket: gBucket, order: gField.order },
    split: sField ? { key: sField.key, label: sField.label, bucket: sBucket, order: sField.order } : null,
    values,
    sql: sField
      ? `SELECT ${gSql} AS grp, ${sSql} AS split, ${vSel} ${from} GROUP BY 1, 2 ORDER BY 1, 2 LIMIT ${limit * MAX_SPLIT + 1}`
      : `SELECT ${gSql} AS grp, ${vSel} ${from} GROUP BY 1 ORDER BY ${order} LIMIT ${limit + 1}`,
    // Totals are computed over all rows, so a ratio total is the true ratio, not a sum of group ratios
    totalSql: sField ? `SELECT ${sSql} AS split, ${vSel} ${from} GROUP BY 1` : `SELECT ${vSel} ${from}`
  };
}

const ROUND = { money: 2, num: 3, pct: 2, int: 0 };
const toValue = (v, type) => {
  if (v == null) return null;
  if (!NUMERIC.has(type)) return v;
  const n = Number(v);
  const p = 10 ** ROUND[type];
  return Number.isFinite(n) ? Math.round(n * p) / p : null;
};
const orderBy = (labels, order) => (order ? [...labels].sort((a, b) => {
  const ia = order.indexOf(a), ib = order.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
}) : labels);

// Chart data: grouped rows plot the first value; a detail list counts or sums rows by a field
function buildChart(c, spec, columns, rows, ds) {
  const want = spec.chart || {};
  if (c.chartType === "none") return null;
  let type = c.chartType;
  let labels = [], series = [];
  if (c.kind === "split") {
    labels = rows.map((r) => r.group);
    series = columns.slice(1).map((col) => ({ label: col.label, values: rows.map((r) => r[col.key] || 0) }));
  } else if (c.kind === "grouped") {
    const v = c.values.find((x) => x.key === want.value) || c.values[0];
    let picked = rows;
    if (want.top && !c.group.bucket && !c.group.order) picked = [...rows].sort((a, b) => (b[v.key] || 0) - (a[v.key] || 0)).slice(0, Math.min(50, Number(want.top) || 10));
    labels = picked.map((r) => r.group);
    series = [{ label: v.label, values: picked.map((r) => r[v.key] || 0) }];
  } else {
    const by = want.by && ds.fields.find((x) => x.key === want.by && (x.type === "text" || x.type === "date"));
    if (!by) return null;
    const val = want.value && columns.find((x) => x.key === want.value && NUMERIC.has(x.type));
    const sums = new Map();
    for (const r of rows) {
      const k = r[by.key] == null ? "" : String(r[by.key]);
      sums.set(k, (sums.get(k) || 0) + (val ? Number(r[val.key]) || 0 : 1));
    }
    labels = [...sums.keys()];
    if (by.type === "date") labels.sort();
    else if (by.order) labels = orderBy(labels, by.order);
    else labels.sort((a, b) => sums.get(b) - sums.get(a));
    if (want.top && by.type !== "date" && !by.order) labels = labels.slice(0, Math.min(50, Number(want.top) || 10));
    series = [{ label: val ? `${val.label} by ${by.label.toLowerCase()}` : `Records by ${by.label.toLowerCase()}`, values: labels.map((k) => Math.round(sums.get(k) * 100) / 100) }];
  }
  let notice = "";
  if (type === "pie" && (labels.length > 8 || series.length > 1)) { type = "bar"; notice = "A pie needs 8 slices or fewer, so this shows as bars."; }
  return { type, label: series.length === 1 ? series[0].label : "", labels, series, notice };
}

/**
 * Runs a spec read-only with a 15 s limit. opts.strip: drop money parts the role may not see (saved and
 * standard reports) instead of refusing (an ad-hoc spec asking for money is refused with 403).
 */
async function run(pool, inputSpec, ctx, { limit = LIMIT_SCREEN, strip = false } = {}) {
  const { spec, hidden } = strip ? stripMoney(inputSpec, ctx.role) : { spec: inputSpec, hidden: [] };
  const c = compile(spec, ctx, { limit });
  const ds = DATASETS[spec.dataset];
  const client = await pool.connect();
  let rowsQ, totalQ;
  try {
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '15s'");
    rowsQ = await client.query(c.sql, c.params);
    totalQ = await client.query(c.totalSql, c.params);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.code === "57014") fail(400, "This report took too long. Add a filter or a shorter period.");
    throw err;
  } finally {
    client.release();
  }

  let columns, rows, total, count, truncated;
  if (c.kind === "detail") {
    columns = c.columns;
    truncated = rowsQ.rows.length > limit;
    rows = rowsQ.rows.slice(0, limit).map((r) => Object.fromEntries(columns.map((x) => [x.key, toValue(r[x.key], x.type)])));
    const t = totalQ.rows[0] || {};
    count = Number(t.n) || 0;
    total = Object.fromEntries(c.totalKeys.map((k) => [k, toValue(t[k], columns.find((x) => x.key === k).type)]));
  } else if (c.kind === "grouped") {
    columns = [{ key: "group", label: c.group.label, type: c.group.type }, ...c.values.map(({ key, label, type }) => ({ key, label, type }))];
    truncated = rowsQ.rows.length > limit;
    rows = rowsQ.rows.slice(0, limit).map((r) => ({
      group: c.group.bucket ? bucketLabel(r.grp, c.group.bucket) : (r.grp == null || r.grp === "" ? "(blank)" : r.grp),
      ...Object.fromEntries(c.values.map((v) => [v.key, toValue(r[v.key], v.type)]))
    }));
    if (c.group.order && !(spec.sort && spec.sort.key)) {
      const ord = orderBy(rows.map((r) => r.group), c.group.order);
      rows.sort((a, b) => ord.indexOf(a.group) - ord.indexOf(b.group));
    }
    const t = totalQ.rows[0] || {};
    total = Object.fromEntries(c.values.map((v) => [v.key, toValue(t[v.key], v.type)]));
    count = rows.length;
  } else {
    const v = c.values[0];
    const label = (s) => (c.split.bucket ? bucketLabel(s, c.split.bucket) : (s == null || s === "" ? "(blank)" : String(s)));
    const splits = orderBy([...new Set(rowsQ.rows.map((r) => label(r.split)))], c.split.order);
    if (splits.length > MAX_SPLIT) fail(400, `Split by ${c.split.label.toLowerCase()} gives ${splits.length} columns; the limit is ${MAX_SPLIT}. Add a filter or pick a coarser split.`);
    const keyOf = (s) => "s" + splits.indexOf(s);
    columns = [{ key: "group", label: c.group.label, type: c.group.type }, ...splits.map((s) => ({ key: keyOf(s), label: s, type: v.type }))];
    const byGroup = new Map();
    for (const r of rowsQ.rows) {
      const g = c.group.bucket ? bucketLabel(r.grp, c.group.bucket) : (r.grp == null || r.grp === "" ? "(blank)" : r.grp);
      if (!byGroup.has(g)) byGroup.set(g, { group: g });
      byGroup.get(g)[keyOf(label(r.split))] = toValue(r[v.key], v.type);
    }
    rows = [...byGroup.values()];
    if (c.group.order) { const ord = orderBy(rows.map((r) => r.group), c.group.order); rows.sort((a, b) => ord.indexOf(a.group) - ord.indexOf(b.group)); }
    truncated = rows.length > limit;
    rows = rows.slice(0, limit);
    total = Object.fromEntries(totalQ.rows.map((r) => [keyOf(label(r.split)), toValue(r[v.key], v.type)]).filter(([k]) => k !== "s-1"));
    count = rows.length;
  }
  return {
    title: ds.title, dataset: spec.dataset, spec, hidden, columns, rows, total, count, truncated, limit,
    period: c.range ? { from: c.range[0], to: c.range[1] } : null,
    chart: buildChart(c, spec, columns, rows, ds)
  };
}

/* Saved reports. who = { factoryId, username, role } where role is the user's own role (not a "view as" role).
 * Everyone sees their own reports and those shared with their role; the Owner sees all.
 * Only the creator or the Owner edits or deletes; only the Owner shares. */
const savedRow = (r, who) => ({
  id: r.id, name: r.name, spec: r.spec, owner: r.owner_username, ownerRole: r.owner_role, sharedRoles: r.shared_roles || [],
  updatedAt: r.updated_at, canEdit: r.owner_username === who.username || who.role === "OWNER"
});

async function listSaved(pool, who, viewRole = who.role) {
  const q = await pool.query(
    `SELECT * FROM saved_reports WHERE factory_id = $1 AND ($2 = 'OWNER' OR owner_username = $3 OR $4 = ANY(shared_roles))
     ORDER BY LOWER(name), id`,
    [who.factoryId, who.role, who.username, viewRole]
  );
  const rows = q.rows.map((r) => savedRow(r, who));
  return { mine: rows.filter((r) => r.owner === who.username), shared: rows.filter((r) => r.owner !== who.username) };
}

async function getSaved(pool, who, id, viewRole = who.role) {
  const { mine, shared } = await listSaved(pool, who, viewRole);
  const row = [...mine, ...shared].find((r) => r.id === Number(id));
  if (!row) fail(404, "Report not found.");
  return row;
}

async function saveReport(pool, who, body, ctx) {
  const name = String((body && body.name) || "").trim();
  if (!name || name.length > 80) fail(400, "Give the report a name of up to 80 characters.");
  const spec = body.spec;
  if (JSON.stringify(spec || {}).length > 20000) fail(400, "This report is too large to save.");
  compile(spec, { ...ctx, role: who.role }); // a spec that would not run is never stored
  let shared = null;
  if (Array.isArray(body.sharedRoles)) {
    shared = [...new Set(body.sharedRoles.filter((r) => ALL_ROLES.includes(r)))];
    if (who.role !== "OWNER" && shared.length) fail(403, "Only the Owner can share reports.");
    if (who.role !== "OWNER") shared = null;
  }
  if (body.id) {
    const cur = await pool.query("SELECT * FROM saved_reports WHERE id = $1 AND factory_id = $2", [Number(body.id), who.factoryId]);
    if (!cur.rows.length) fail(404, "Report not found.");
    if (cur.rows[0].owner_username !== who.username && who.role !== "OWNER") fail(403, "Only the person who made this report, or the Owner, can change it. Use Save as.");
    const q = await pool.query(
      `UPDATE saved_reports SET name = $3, spec = $4, shared_roles = COALESCE($5::text[], shared_roles), updated_at = now()
       WHERE id = $1 AND factory_id = $2 RETURNING *`,
      [Number(body.id), who.factoryId, name, JSON.stringify(spec), shared]
    );
    return { row: savedRow(q.rows[0], who), created: false, before: savedRow(cur.rows[0], who) };
  }
  const q = await pool.query(
    `INSERT INTO saved_reports (factory_id, owner_username, owner_role, name, spec, shared_roles)
     VALUES ($1, $2, $3, $4, $5, COALESCE($6::text[], '{}')) RETURNING *`,
    [who.factoryId, who.username, who.role, name, JSON.stringify(spec), shared]
  );
  return { row: savedRow(q.rows[0], who), created: true };
}

async function deleteReport(pool, who, id) {
  const cur = await pool.query("SELECT * FROM saved_reports WHERE id = $1 AND factory_id = $2", [Number(id), who.factoryId]);
  if (!cur.rows.length) fail(404, "Report not found.");
  if (cur.rows[0].owner_username !== who.username && who.role !== "OWNER") fail(403, "Only the person who made this report, or the Owner, can delete it.");
  await pool.query("DELETE FROM saved_reports WHERE id = $1 AND factory_id = $2", [Number(id), who.factoryId]);
  return savedRow(cur.rows[0], who);
}

module.exports = {
  listSaved, getSaved, saveReport, deleteReport,
  ALL_ROLES, MONEY_ROLES, DATASETS, AGGS, BUCKETS, PERIODS, CHARTS, LIMIT_SCREEN, LIMIT_EXPORT,
  canSeeMoney, datasetsFor, compile, run, stripMoney, periodRange, bucketLabel, hoursSql
};
