/**
 * SMART ERP - Modern GST Tax Engine
 * Handles CGST, SGST, IGST determination, HSN/SAC summaries, and GSTR reporting.
 */

const STATE_CODES = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh (New)",
  "38": "Ladakh",
  "96": "Other Countries",
  "97": "Other Territory"
};

const GST_RATES = [0, 5, 12, 18, 28];

/**
 * Validates a 15-character Indian GSTIN format
 * Format: 2 digits (State) + 10 chars (PAN) + 1 digit (Entity) + 1 char ('Z') + 1 check digit
 */
function validateGSTIN(gstin) {
  if (!gstin || typeof gstin !== "string") {
    return { valid: false, error: "GSTIN is required" };
  }
  const clean = gstin.trim().toUpperCase();
  if (clean.length !== 15) {
    return { valid: false, error: "GSTIN must be exactly 15 characters long" };
  }
  const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  if (!regex.test(clean)) {
    return { valid: false, error: "Invalid GSTIN format. Expected format: 29ABCDE1234F1Z5" };
  }
  const stateCode = clean.slice(0, 2);
  const stateName = STATE_CODES[stateCode] || "Unknown State";
  return { valid: true, gstin: clean, stateCode, stateName };
}

/**
 * Determines whether the supply is Intra-State (same state -> CGST+SGST)
 * or Inter-State (different state -> IGST).
 */
function isSameState(supplierState, buyerState) {
  const sCode = String(supplierState || "").trim().padStart(2, "0").slice(0, 2);
  const bCode = String(buyerState || "").trim().padStart(2, "0").slice(0, 2);
  if (!sCode || !bCode) return true; // Default to intra-state if missing
  return sCode === bCode;
}

/**
 * GSTR-1 Outward Supplies (Sales) Summary Generator
 * Includes both Manufacturing (dcinv) and Labour Work (dcoutgoinginv) invoices
 */
// Item lines of each GSTR-1 invoice (all DCs billed under its number), for the HSN summary (table 12).
async function attachGstr1Lines(pool, factoryId, yearLabel, rows) {
  const key = (type, no) => type + "|" + String(no || "").trim().toLowerCase();
  const byKey = new Map(rows.map((r) => [key(r.inv_type, r.invno), r]));
  for (const r of rows) r.lines = [];
  const nos = (type) => rows.filter((r) => r.inv_type === type).map((r) => String(r.invno).trim().toLowerCase());
  const mfg = nos("MFG"), lab = nos("LABOUR");
  const q = (sql, list) => (list.length ? pool.query(sql, [factoryId, yearLabel, list]) : Promise.resolve({ rows: [] }));
  const [m, l] = await Promise.all([
    q(`SELECT d.invno, i.hsn_code AS hsn, i.measure_unit AS uom, i.item_name AS descr, COALESCE(s.qty, 0) AS qty,
              COALESCE(NULLIF(s.amount, 0), COALESCE(s.qty, 0) * COALESCE(s.rate, 0)) AS amount
       FROM dcinvsub s
       JOIN dcinv d ON d.factory_id = s.factory_id AND d.year_label = s.year_label AND d.dcinvid = s.dcinvid
       LEFT JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.itemid
       WHERE s.factory_id = $1 AND s.year_label = $2 AND LOWER(TRIM(d.invno)) = ANY($3::text[])
         AND COALESCE(s.dcrowrem, '') <> 'NV'
       ORDER BY d.dcinvid, s.slno`, mfg),
    q(`SELECT d.invno, NULL::text AS hsn, i.measure_unit AS uom, i.item_name AS descr, COALESCE(s.qty, 0) AS qty,
              COALESCE(NULLIF(s.amount, 0), COALESCE(s.qty, 0) * COALESCE(s.rate, 0)) AS amount
       FROM dcoutgoingsubinv s
       JOIN dcoutgoinginv d ON d.factory_id = s.factory_id AND d.year_label = s.year_label AND d.dcid = s.dcid
       LEFT JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.itemid
       WHERE s.factory_id = $1 AND s.year_label = $2 AND LOWER(TRIM(d.invno)) = ANY($3::text[])
       ORDER BY d.dcid, s.slno`, lab)
  ]);
  for (const x of m.rows) { const r = byKey.get(key("MFG", x.invno)); if (r) r.lines.push(x); }
  for (const x of l.rows) { const r = byKey.get(key("LABOUR", x.invno)); if (r) r.lines.push(x); }
}

async function generateGSTR1Summary(pool, { factoryId, yearLabel, fromDate, toDate }) {
  let dateFilter = "";
  const params = [factoryId, yearLabel];
  let paramIdx = 3;

  if (fromDate) {
    dateFilter += ` AND inv.invdate >= $${paramIdx++}`;
    params.push(fromDate);
  }
  if (toDate) {
    dateFilter += ` AND inv.invdate <= $${paramIdx++}`;
    params.push(toDate);
  }

  const query = `
    SELECT 
      inv.dcinvid, inv.invno, inv.invdate, to_char(inv.invdate, 'DD-MM-YYYY') AS idt, inv.custid,
      c.cust_name, c.gstin AS customer_gstin, c.state_code AS customer_state,
      inv.taxable_amt, inv.cgst_amt, inv.sgst_amt, inv.igst_amt, inv.total_gst,
      inv.round_off, inv.total_inv_val, inv.inv_type,
      COALESCE(inv.supply_type, 'N') AS supply_type, inv.pos_state, inv.cgst_rate, inv.sgst_rate, inv.igst_rate, inv.todayval,
      inv.ship_bill_no, to_char(inv.ship_bill_date, 'DD-MM-YYYY') AS sbdt, inv.port_code, inv.sac_code
    FROM (
      SELECT
        dcinvid, invno, invdate, custid, factory_id, year_label,
        supply_type, pos_state, COALESCE(cgst_rate, 0) AS cgst_rate, COALESCE(sgst_rate, 0) AS sgst_rate, COALESCE(igst_rate, 0) AS igst_rate,
        COALESCE(NULLIF(todayval, 0), 1) AS todayval,
        ship_bill_no, ship_bill_date, port_code,
        COALESCE(taxable_amt, 0) AS taxable_amt,
        COALESCE(cgst_amt, 0) AS cgst_amt,
        COALESCE(sgst_amt, 0) AS sgst_amt,
        COALESCE(igst_amt, 0) AS igst_amt,
        COALESCE(total_gst, 0) AS total_gst,
        COALESCE(round_off, 0) AS round_off,
        COALESCE(totval, 0) AS total_inv_val,
        'MFG' AS inv_type, NULL::text AS sac_code
      FROM dcinv
      UNION ALL
      SELECT
        id AS dcinvid, invno, invdate, custid, factory_id, year_label,
        supply_type, pos_state, COALESCE(cgst_rate, 0) AS cgst_rate, COALESCE(sgst_rate, 0) AS sgst_rate, COALESCE(igst_rate, 0) AS igst_rate,
        COALESCE(NULLIF(todayval, 0), 1) AS todayval,
        NULL::text AS ship_bill_no, NULL::date AS ship_bill_date, NULL::text AS port_code,
        COALESCE(taxable_amt, 0) AS taxable_amt,
        COALESCE(cgst_amt, 0) AS cgst_amt,
        COALESCE(sgst_amt, 0) AS sgst_amt,
        COALESCE(igst_amt, 0) AS igst_amt,
        COALESCE(total_gst, 0) AS total_gst,
        COALESCE(round_off, 0) AS round_off,
        COALESCE(totval, 0) AS total_inv_val,
        'LABOUR' AS inv_type, sac_code
      FROM dcoutgoinginv
    ) inv
    LEFT JOIN customer c ON c.factory_id = inv.factory_id AND c.year_label = inv.year_label AND c.cust_id = inv.custid
    WHERE inv.factory_id = $1 AND inv.year_label = $2
      AND inv.invno IS NOT NULL AND TRIM(inv.invno) <> '' AND LOWER(TRIM(inv.invno)) <> 'nil'
      AND COALESCE(inv.total_inv_val, 0) > 0 ${dateFilter}
    ORDER BY inv.invdate, inv.dcinvid
  `;

  const res = await pool.query(query, params);
  const rows = res.rows;
  await attachGstr1Lines(pool, factoryId, yearLabel, rows);

  let totalTaxable = 0;
  let totalCGST = 0;
  let totalSGST = 0;
  let totalIGST = 0;
  let grandTotal = 0;

  for (const r of rows) {
    totalTaxable += Number(r.taxable_amt) || 0;
    totalCGST += Number(r.cgst_amt) || 0;
    totalSGST += Number(r.sgst_amt) || 0;
    totalIGST += Number(r.igst_amt) || 0;
    grandTotal += Number(r.total_inv_val) || 0;
  }

  return {
    reportType: "GSTR-1 Outward Supplies Summary",
    yearLabel,
    invoiceCount: rows.length,
    invoices: rows,
    totals: {
      totalTaxable: Math.round(totalTaxable * 100) / 100,
      totalCGST: Math.round(totalCGST * 100) / 100,
      totalSGST: Math.round(totalSGST * 100) / 100,
      totalIGST: Math.round(totalIGST * 100) / 100,
      totalGST: Math.round((totalCGST + totalSGST + totalIGST) * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100
    }
  };
}

/**
 * GSTR-1 portal JSON (offline tool format) from generateGSTR1Summary's invoices.
 * b2b: Normal with GSTIN (R), SEZ with IGST paid (SEWP), SEZ under LUT (SEWOP), grouped by ctin.
 * b2cl: Normal, no GSTIN, inter-state, value above Rs 1,00,000. b2cs: other Normal without GSTIN, summed by pos + rate.
 * exp: Export with IGST paid (WPAY), Export under LUT (WOPAY). Rates come from the saved invoice.
 * hsn (table 12): item lines, each invoice's taxable value and tax spread over its lines by amount. From the
 * 05-2025 period it is split into hsn_b2b (b2b supplies) and hsn_b2c (the rest, exports included); before that,
 * one hsn.data list. doc_issue (table 13): invoice series with first / last number and count. One item per
 * invoice in b2b / b2cl / exp is right here: an invoice carries one GST rate.
 */
const B2CL_LIMIT = 100000;
function gstr1SplitsHsn(fp) {
  const m = String(fp || "").match(/^(\d{2})(\d{4})$/);
  return !m || Number(m[2]) * 100 + Number(m[1]) >= 202505;
}

const gstr1LineHsn = (inv, line) => String((inv.inv_type === "LABOUR" ? inv.sac_code || "9988" : line.hsn) || "").trim();

// Invoices the HSN summary cannot be built for: no item lines, or a line whose item has no HSN.
function gstr1HsnProblems(report) {
  const bad = [];
  for (const inv of report.invoices || []) {
    if (!inv.lines || !inv.lines.length) bad.push(`${inv.invno} has no item lines`);
    else if (inv.lines.some((l) => !gstr1LineHsn(inv, l))) bad.push(`${inv.invno} has an item with no HSN code`);
  }
  return bad;
}

function gstr1Hsn(invoices, supplierState, split) {
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const groups = { b2b: new Map(), b2c: new Map() };
  for (const inv of invoices) {
    const lines = inv.lines || [];
    if (!lines.length) continue;
    const type = String(inv.supply_type || "N");
    const exportType = type === "LUT" || type === "IGST";
    const b2bSide = !exportType && (String(inv.customer_gstin || "").trim() || type === "SEZLUT" || type === "SEZIGST");
    const fx = Number(inv.todayval) > 0 ? Number(inv.todayval) : 1;
    const whole = { txval: r2(inv.taxable_amt * fx), iamt: r2(inv.igst_amt * fx), camt: r2(inv.cgst_amt * fx), samt: r2(inv.sgst_amt * fx) };
    const rt = r2(Number(inv.cgst_rate) + Number(inv.sgst_rate) + Number(inv.igst_rate));
    const sumAmt = lines.reduce((s, l) => s + Math.max(0, Number(l.amount) || 0), 0);
    const left = { ...whole };
    lines.forEach((l, i) => {
      const share = sumAmt > 0 ? Math.max(0, Number(l.amount) || 0) / sumAmt : 1 / lines.length;
      const last = i === lines.length - 1;
      const part = {};
      for (const k of Object.keys(whole)) { part[k] = last ? r2(left[k]) : r2(whole[k] * share); left[k] = r2(left[k] - part[k]); }
      const code = gstr1LineHsn(inv, l);
      const service = code.startsWith("99");
      const uqc = service ? "NA" : mapToGstUom(l.uom);
      const key = code + "|" + uqc + "|" + rt;
      const map = groups[b2bSide ? "b2b" : "b2c"];
      const g = map.get(key) || { hsn_sc: code, desc: String(l.descr || "").replace(/[^A-Za-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30),
        uqc, qty: 0, rt, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
      if (!service) g.qty = Math.round((g.qty + (Number(l.qty) || 0)) * 1000) / 1000;
      for (const k of Object.keys(whole)) g[k] = r2(g[k] + part[k]);
      map.set(key, g);
    });
  }
  const list = (map) => [...map.values()].map((g, i) => ({ num: i + 1, ...g }));
  if (!split) {
    const all = new Map();
    for (const side of ["b2b", "b2c"]) for (const [k, g] of groups[side]) {
      const a = all.get(k);
      if (!a) { all.set(k, { ...g }); continue; }
      a.qty = Math.round((a.qty + g.qty) * 1000) / 1000;
      for (const f of ["txval", "iamt", "camt", "samt"]) a[f] = r2(a[f] + g[f]);
    }
    return all.size ? { data: list(all) } : null;
  }
  const out = {};
  if (groups.b2b.size) out.hsn_b2b = list(groups.b2b); // the portal rejects empty lists
  if (groups.b2c.size) out.hsn_b2c = list(groups.b2c);
  return Object.keys(out).length ? out : null;
}

// Table 13: one row per invoice-number series (the text before the trailing digits).
function gstr1DocIssue(invoices) {
  const series = new Map();
  for (const inv of invoices) {
    const no = String(inv.invno || "").trim();
    const m = no.match(/^(.*?)(\d+)$/);
    const prefix = m ? m[1] : no, n = m ? Number(m[2]) : 0;
    const s = series.get(prefix) || { min: null, max: null, count: 0 };
    if (!s.min || n < s.min.n) s.min = { n, no };
    if (!s.max || n > s.max.n) s.max = { n, no };
    s.count += 1;
    series.set(prefix, s);
  }
  if (!series.size) return null;
  const docs = [...series.values()].map((s, i) => ({ num: i + 1, from: s.min.no, to: s.max.no, totnum: s.count, cancel: 0, net_issue: s.count }));
  return { doc_det: [{ doc_num: 1, doc_typ: "Invoices for outward supply", docs }] };
}

function buildGstr1Json(report, { gstin, fp }) {
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const supplierState = String(gstin || "").slice(0, 2);
  const out = { gstin: String(gstin || ""), fp: String(fp || ""), b2b: [], b2cl: [], b2cs: [], exp: [] };
  const b2b = new Map(), b2cl = new Map(), b2cs = new Map(), exp = new Map();
  for (const inv of report.invoices || []) {
    const type = String(inv.supply_type || "N");
    const pos = String(inv.pos_state || inv.customer_state || supplierState).padStart(2, "0");
    const ctin = String(inv.customer_gstin || "").trim().toUpperCase();
    const fx = Number(inv.todayval) > 0 ? Number(inv.todayval) : 1; // foreign-currency invoice -> rupees
    const camt = r2(inv.cgst_amt * fx), samt = r2(inv.sgst_amt * fx), iamt = r2(inv.igst_amt * fx);
    const val = r2(inv.total_inv_val * fx);
    const txval = r2(Number(inv.taxable_amt) ? inv.taxable_amt * fx : (val - camt - samt - iamt));
    const rt = r2((Number(inv.cgst_rate) + Number(inv.sgst_rate)) || Number(inv.igst_rate) || 0);
    const head = { inum: String(inv.invno || "").trim(), idt: inv.idt, val };
    if (type === "LUT" || type === "IGST") {
      const expTyp = type === "IGST" ? "WPAY" : "WOPAY";
      const row = { ...head, itms: [{ txval, rt, iamt, csamt: 0 }] };
      if (inv.port_code) row.sbpcode = inv.port_code;
      if (inv.ship_bill_no) row.sbnum = String(inv.ship_bill_no);
      if (inv.sbdt) row.sbdt = inv.sbdt;
      if (!exp.has(expTyp)) exp.set(expTyp, []);
      exp.get(expTyp).push(row);
    } else if (ctin || type === "SEZLUT" || type === "SEZIGST") {
      const invTyp = type === "SEZIGST" ? "SEWP" : type === "SEZLUT" ? "SEWOP" : "R";
      if (!b2b.has(ctin)) b2b.set(ctin, []);
      b2b.get(ctin).push({ ...head, pos, rchrg: "N", inv_typ: invTyp, itms: [{ num: 1, itm_det: { txval, rt, iamt, camt, samt, csamt: 0 } }] });
    } else {
      const inter = pos !== supplierState;
      if (inter && val > B2CL_LIMIT) {
        if (!b2cl.has(pos)) b2cl.set(pos, []);
        b2cl.get(pos).push({ ...head, itms: [{ num: 1, itm_det: { txval, rt, iamt, csamt: 0 } }] });
      } else {
        const key = pos + "|" + rt;
        const s = b2cs.get(key) || { sply_ty: inter ? "INTER" : "INTRA", pos, typ: "OE", rt, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 };
        s.txval = r2(s.txval + txval); s.iamt = r2(s.iamt + iamt); s.camt = r2(s.camt + camt); s.samt = r2(s.samt + samt);
        b2cs.set(key, s);
      }
    }
  }
  const hsn = gstr1Hsn(report.invoices || [], supplierState, gstr1SplitsHsn(fp));
  if (hsn) out.hsn = hsn;
  const docs = gstr1DocIssue(report.invoices || []);
  if (docs) out.doc_issue = docs;
  out.b2b = [...b2b].map(([ctin, inv]) => ({ ctin, inv }));
  out.b2cl = [...b2cl].map(([pos, inv]) => ({ pos, inv }));
  out.b2cs = [...b2cs.values()];
  out.exp = [...exp].map(([exp_typ, inv]) => ({ exp_typ, inv }));
  for (const k of ["b2b", "b2cl", "b2cs", "exp"]) if (!out[k].length) delete out[k];
  return out;
}

/**
 * GSTR-3B Input Tax Credit (ITC) Summary Generator
 */
async function generateGSTR3BSummary(pool, { factoryId, yearLabel, fromDate, toDate }) {
  let dateFilter = "";
  const params = [factoryId, yearLabel];
  let paramIdx = 3;

  if (fromDate) {
    dateFilter += ` AND p.invdate >= $${paramIdx++}`;
    params.push(fromDate);
  }
  if (toDate) {
    dateFilter += ` AND p.invdate <= $${paramIdx++}`;
    params.push(toDate);
  }

  const query = `
    SELECT 
      p.purchid, p.invno, p.invdate, p.vendorcode,
      COALESCE(v.vendor_name, s.supp_name, 'Unknown Vendor') AS vendor_name,
      COALESCE(v.gstin, s.gstin, '') AS vendor_gstin,
      COALESCE(v.state_code, s.state_code, '29') AS vendor_state,
      COALESCE(p.taxable_amt, 0) AS taxable_amt,
      COALESCE(p.cgst_amt, 0) AS cgst_amt,
      COALESCE(p.sgst_amt, 0) AS sgst_amt,
      COALESCE(p.igst_amt, 0) AS igst_amt,
      COALESCE(p.total_gst, 0) AS total_gst,
      COALESCE(p.totval, 0) AS total_purch_val
    FROM purchase p
    LEFT JOIN vendor v ON v.factory_id = p.factory_id AND v.year_label = p.year_label AND (v.vendor_code = p.vendorcode OR v.cust_code = p.vendorcode::text)
    LEFT JOIN supplier s ON s.factory_id = p.factory_id AND s.year_label = p.year_label AND (s.supp_id = p.vendorcode OR s.cust_code = p.vendorcode::text)
    WHERE p.factory_id = $1 AND p.year_label = $2
      AND p.invno IS NOT NULL AND TRIM(p.invno) <> '' ${dateFilter}
    ORDER BY p.invdate, p.purchid
  `;

  const res = await pool.query(query, params);
  const rows = res.rows;

  let itcTaxable = 0;
  let itcCGST = 0;
  let itcSGST = 0;
  let itcIGST = 0;
  let totalPurch = 0;

  for (const r of rows) {
    itcTaxable += Number(r.taxable_amt) || 0;
    itcCGST += Number(r.cgst_amt) || 0;
    itcSGST += Number(r.sgst_amt) || 0;
    itcIGST += Number(r.igst_amt) || 0;
    totalPurch += Number(r.total_purch_val) || 0;
  }

  return {
    reportType: "GSTR-3B Input Tax Credit (ITC) Summary",
    yearLabel,
    purchaseCount: rows.length,
    purchases: rows,
    itcEligible: {
      itcTaxable: Math.round(itcTaxable * 100) / 100,
      itcCGST: Math.round(itcCGST * 100) / 100,
      itcSGST: Math.round(itcSGST * 100) / 100,
      itcIGST: Math.round(itcIGST * 100) / 100,
      totalITC: Math.round((itcCGST + itcSGST + itcIGST) * 100) / 100,
      totalPurchases: Math.round(totalPurch * 100) / 100
    }
  };
}

/**
 * Format date to DD/MM/YYYY for GST Portal (NIC Schema)
 */
function formatGstDate(val) {
  if (!val) return "";
  const d = new Date(val);
  if (isNaN(d.getTime())) {
    const m = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return "";
  }
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Map SMART ERP UOM to official GST 3-character Unit Code
 */
function mapToGstUom(uom) {
  if (!uom) return "NOS";
  const u = String(uom).trim().toUpperCase();
  if (u.includes("KG")) return "KGS";
  if (u.includes("NO") || u.includes("NUM")) return "NOS";
  if (u.includes("PC")) return "PCS";
  if (u.includes("SET")) return "SET";
  if (u.includes("MTR") || u.includes("METER")) return "MTR";
  if (u.includes("BOX")) return "BOX";
  if (u.includes("LTR") || u.includes("LIT")) return "LTR";
  if (u.includes("TON") || u.includes("MT")) return "TON";
  if (u.includes("BAG")) return "BAG";
  if (u.includes("ROLL") || u.includes("ROL")) return "ROL";
  if (u.includes("DRM") || u.includes("DRUM")) return "DRM";
  if (u.includes("CAN")) return "CAN";
  if (u.includes("CTN") || u.includes("CARTON")) return "CTN";
  if (u.includes("PAC") || u.includes("PACK")) return "PAC";
  if (u.includes("DOZ")) return "DOZ";
  if (u.includes("PIPE")) return "NOS";

  const officialUqcs = [
    "BAG","BAL","BDL","BKL","BOU","BOX","BTL","BUN","CAN","CBM","CCM","CMS","CTN",
    "DOZ","DRM","GGK","GGR","GMS","GRS","GYD","KGS","KLR","KME","MLS","MLT","MTR",
    "MTS","NOS","PAC","PCS","PRS","QTL","ROL","SET","SQF","SQM","SQY","TBS","TGM",
    "THD","TON","TUB","UGS","UNT","YDS","OTH"
  ];
  if (officialUqcs.includes(u)) return u;
  return "NOS";
}

function extractPincode(addr, defaultPin = 560001) {
  if (!addr) return defaultPin;
  const match = String(addr).match(/\b[1-9][0-9]{5}\b/);
  return match ? Number(match[0]) : defaultPin;
}

function extractCity(addr, defaultCity = "Bengaluru") {
  if (!addr) return defaultCity;
  const parts = String(addr).split(",").map(p => p.trim()).filter(Boolean);
  if (parts.length > 0) {
    const last = parts[parts.length - 1].replace(/[0-9]/g, "").trim();
    if (last.length > 2) return last;
  }
  return defaultCity;
}

function sanitizeHsn(hsn, fallback = 8481) {
  if (!hsn) return fallback;
  const digits = String(hsn).replace(/[^0-9]/g, "");
  return digits.length >= 2 ? Number(digits.slice(0, 8)) : fallback;
}

/**
 * Generate Government-Compliant E-Way Bill JSON (NIC Schema v1.0.0521)
 */
function generateEWayBillJson({
  supplyType = "O", // Outward
  subSupplyType = "1", // 1 = Supply, 4 = Job Work, 8 = Others
  docType = "INV", // "INV" | "CHL"
  docNo,
  docDate,
  supplier = {},
  buyer = {},
  items = [],
  transport = {},
  totals = {}
}) {
  const userGstin = supplier.gstin || "URP";
  const sState = Number(supplier.stateCode || "29");
  const bState = Number(buyer.stateCode || buyer.posState || "29");
  const isIntra = sState === bState;

  const bill = {
    userGstin,
    supplyType,
    subSupplyType: String(subSupplyType || "1"),
    subSupplyDesc: subSupplyType === "8" ? "Delivery Challan" : (subSupplyType === "4" ? "Job Work" : ""),
    docType: docType || "INV",
    docNo: String(docNo || "").trim(),
    docDate: formatGstDate(docDate),
    transType: 1, // Regular
    fromGstin: supplier.gstin || "URP",
    fromTrdName: supplier.tradeName || supplier.legalName || "Supplier",
    fromAddr1: (supplier.address || "Address 1").slice(0, 100),
    fromAddr2: "",
    fromPlace: supplier.city || "Bengaluru",
    fromPincode: Number(supplier.pincode || 560058),
    actFromStateCode: sState,
    fromStateCode: sState,
    toGstin: buyer.gstin || "URP",
    toTrdName: buyer.name || "Customer",
    toAddr1: (buyer.address || "Address 1").slice(0, 100),
    toAddr2: "",
    toPlace: buyer.city || "Customer City",
    toPincode: Number(buyer.pincode || 560001),
    actToStateCode: bState,
    toStateCode: bState,
    transactionType: 1,
    otherValue: Number((totals.otherCharges || 0).toFixed(2)),
    totalValue: Number((totals.taxableAmt || 0).toFixed(2)),
    cgstValue: Number((totals.cgstAmt || 0).toFixed(2)),
    sgstValue: Number((totals.sgstAmt || 0).toFixed(2)),
    igstValue: Number((totals.igstAmt || 0).toFixed(2)),
    cessValue: 0.00,
    totInvValue: Number((totals.totalVal || 0).toFixed(2)),
    transDistance: String(Math.max(1, Number(transport.distance || 50))),
    transporterName: transport.transporterName || "",
    transporterId: transport.transporterId || "",
    transDocNo: transport.transDocNo || "",
    transDocDate: transport.transDocDate ? formatGstDate(transport.transDocDate) : "",
    transMode: String(transport.transMode || "1"),
    vehicleNo: (transport.vehicleNo || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase(),
    vehicleType: transport.vehicleType || "R",
    itemList: items.map((it, idx) => ({
      itemNo: idx + 1,
      productName: it.name || "Product",
      productDesc: it.desc || it.name || "Product",
      hsnCode: sanitizeHsn(it.hsnCode, subSupplyType === "4" ? 9988 : 8481),
      quantity: Number(it.qty || 0),
      qtyUnit: mapToGstUom(it.uom),
      taxableAmount: Number((it.taxableAmt || 0).toFixed(2)),
      cgstRate: isIntra ? Number((Number(it.gstRate ?? 18) / 2).toFixed(2)) : 0,
      sgstRate: isIntra ? Number((Number(it.gstRate ?? 18) / 2).toFixed(2)) : 0,
      igstRate: !isIntra ? Number(Number(it.gstRate ?? 18).toFixed(2)) : 0,
      cessRate: 0,
      cessNonAdvol: 0
    }))
  };

  return {
    version: "1.0.0521",
    billLists: [bill]
  };
}

/**
 * Generate Government-Compliant E-Invoice JSON (IRP Schema v1.03)
 */
function generateEInvoiceJson({
  docType = "INV",
  docNo,
  docDate,
  supplier = {},
  buyer = {},
  items = [],
  transport = {},
  totals = {},
  supplyType = "N", // see public/supply-tax.js: N, LUT, IGST, SEZLUT, SEZIGST
  intra,            // from the saved invoice (CGST + SGST charged); falls back to comparing states
  exportDetails = {}
}) {
  const type = ["LUT", "IGST", "SEZLUT", "SEZIGST"].includes(supplyType) ? supplyType : "N";
  const isExportType = type === "LUT" || type === "IGST";
  const sState = String(supplier.stateCode || "29").padStart(2, "0").slice(0, 2);
  const bState = isExportType ? "96" : String(buyer.stateCode || buyer.posState || "29").padStart(2, "0").slice(0, 2);
  const isIntra = type !== "N" ? false : (typeof intra === "boolean" ? intra : sState === bState);
  const supTyp = { LUT: "EXPWOP", IGST: "EXPWP", SEZLUT: "SEZWOP", SEZIGST: "SEZWP" }[type]
    || ((buyer.gstin && buyer.gstin !== "URP") ? "B2B" : "B2C");

  const einv = {
    Version: "1.1",
    TranDtls: {
      TaxSch: "GST",
      SupTyp: supTyp,
      RegRev: "N",
      EcmGstin: null,
      IgstOnIntra: type === "SEZIGST" && sState === String(buyer.posState || buyer.stateCode || "").padStart(2, "0") ? "Y" : "N"
    },
    DocDtls: {
      Typ: docType || "INV",
      No: String(docNo || "").trim(),
      Dt: formatGstDate(docDate)
    },
    SellerDtls: {
      Gstin: supplier.gstin || "URP",
      LglNm: supplier.legalName || "Seller",
      TrdNm: supplier.tradeName || supplier.legalName || "Seller",
      Addr1: (supplier.address || "Address 1").slice(0, 100),
      Addr2: "",
      Loc: supplier.city || "Bengaluru",
      Pin: Number(supplier.pincode || 560058),
      Stcd: sState
    },
    BuyerDtls: {
      Gstin: isExportType ? "URP" : (buyer.gstin || "URP"),
      LglNm: buyer.name || "Buyer",
      TrdNm: buyer.name || "Buyer",
      Pos: bState,
      Addr1: (buyer.address || "Address 1").slice(0, 100),
      Addr2: "",
      Loc: buyer.city || "Customer City",
      Pin: isExportType ? 999999 : Number(buyer.pincode || 560001),
      Stcd: bState
    },
    ItemList: items.map((it, idx) => {
      const taxable = Number((it.taxableAmt || 0).toFixed(2));
      const rate = Number(it.gstRate ?? 18); // 0 is a real rate (supply under LUT)
      const cgstAmt = isIntra ? Number((taxable * (rate / 2) / 100).toFixed(2)) : 0;
      const sgstAmt = isIntra ? Number((taxable * (rate / 2) / 100).toFixed(2)) : 0;
      const igstAmt = !isIntra ? Number((taxable * rate / 100).toFixed(2)) : 0;
      const totItemVal = Number((taxable + cgstAmt + sgstAmt + igstAmt).toFixed(2));

      return {
        SlNo: String(idx + 1),
        PrdDesc: it.name || "Item",
        IsServc: (it.isService || it.hsnCode === "9988" || it.hsnCode === 9988) ? "Y" : "N",
        HsnCd: String(sanitizeHsn(it.hsnCode, it.isService ? 9988 : 8481)),
        Qty: Number(it.qty || 0),
        Unit: mapToGstUom(it.uom),
        UnitPrice: Number(it.rate || 0),
        TotAmt: Number((it.qty * it.rate).toFixed(2)),
        Discount: Number(it.discountAmt || 0),
        AssAmt: taxable,
        GstRt: rate,
        CgstAmt: cgstAmt,
        SgstAmt: sgstAmt,
        IgstAmt: igstAmt,
        CesAmt: 0,
        TotItemVal: totItemVal
      };
    }),
    ValDtls: {
      AssVal: Number((totals.taxableAmt || 0).toFixed(2)),
      CgstVal: Number((totals.cgstAmt || 0).toFixed(2)),
      SgstVal: Number((totals.sgstAmt || 0).toFixed(2)),
      IgstVal: Number((totals.igstAmt || 0).toFixed(2)),
      CesVal: 0,
      RndOffAmt: Number((totals.roundOff || 0).toFixed(2)),
      TotInvVal: Number((totals.totalVal || 0).toFixed(2))
    },
    EwbDtls: {
      TransId: transport.transporterId || "",
      TransName: transport.transporterName || "",
      Distance: Math.max(1, Number(transport.distance || 50)),
      TransDocNo: transport.transDocNo || "",
      TransDocDt: transport.transDocDate ? formatGstDate(transport.transDocDate) : "",
      VehNo: (transport.vehicleNo || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase(),
      VehType: transport.vehicleType || "R",
      TransMode: String(transport.transMode || "1")
    }
  };
  const forCur = /^[A-Za-z]{3}$/.test(String(exportDetails.currency || "").trim()) ? String(exportDetails.currency).trim().toUpperCase() : "";
  if (isExportType && (exportDetails.shipBillNo || exportDetails.portCode || (forCur && forCur !== "INR"))) {
    einv.ExpDtls = {
      ShipBNo: String(exportDetails.shipBillNo || ""),
      ShipBDt: exportDetails.shipBillDate ? formatGstDate(exportDetails.shipBillDate) : "",
      Port: String(exportDetails.portCode || ""),
      RefClm: "N"
    };
    if (forCur && forCur !== "INR") einv.ExpDtls.ForCur = forCur;
  }

  return [einv];
}

/**
 * Normalizes an invoice number for fuzzy matching (removes non-alphanumeric, leading zeros, lowercases).
 */
function normalizeInvNo(inv) {
  if (!inv) return "";
  return String(inv).trim().toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^0+/, "");
}

/**
 * Reconciles Inward Purchase Bills (Books) against GSTR-2B Statement (Portal).
 *
 * @param {object} pool - PostgreSQL pool connection
 * @param {object} options
 * @param {number} options.factoryId
 * @param {string} options.yearLabel
 * @param {string} [options.fromDate]
 * @param {string} [options.toDate]
 * @param {object|Array} [options.gstr2bData] - Uploaded GSTR-2B JSON data
 */
async function reconcileGSTR2B(pool, { factoryId, yearLabel, fromDate, toDate, gstr2bData }) {
  let dateFilter = "";
  const params = [factoryId, yearLabel];
  let paramIdx = 3;

  if (fromDate) {
    dateFilter += ` AND p.invdate >= $${paramIdx++}`;
    params.push(fromDate);
  }
  if (toDate) {
    dateFilter += ` AND p.invdate <= $${paramIdx++}`;
    params.push(toDate);
  }

  // 1. Fetch Inward Purchase Bills in Books
  const query = `
    SELECT 
      p.purchid, p.invno, p.invdate, p.vendorcode,
      COALESCE(v.vendor_name, s.supp_name, 'Unknown Vendor') AS vendor_name,
      COALESCE(v.gstin, s.gstin, '') AS vendor_gstin,
      COALESCE(v.state_code, s.state_code, '29') AS vendor_state,
      COALESCE(p.taxable_amt, 0) AS taxable_amt,
      COALESCE(p.cgst_amt, 0) AS cgst_amt,
      COALESCE(p.sgst_amt, 0) AS sgst_amt,
      COALESCE(p.igst_amt, 0) AS igst_amt,
      COALESCE(p.total_gst, 0) AS total_gst,
      COALESCE(p.totval, 0) AS total_purch_val
    FROM purchase p
    LEFT JOIN vendor v ON v.factory_id = p.factory_id AND v.year_label = p.year_label AND v.vendor_code = p.vendorcode
    LEFT JOIN supplier s ON s.factory_id = p.factory_id AND s.year_label = p.year_label AND s.supp_id = p.vendorcode
    WHERE p.factory_id = $1 AND p.year_label = $2
      AND p.invno IS NOT NULL AND TRIM(p.invno) <> '' ${dateFilter}
    ORDER BY p.invdate, p.purchid
  `;

  const booksRes = await pool.query(query, params);
  const booksRows = booksRes.rows;

  // 2. Parse GSTR-2B Portal Records
  const portalInvoices = [];

  let b2bSections = [];
  if (gstr2bData) {
    if (Array.isArray(gstr2bData)) {
      b2bSections = gstr2bData;
    } else if (gstr2bData.data && Array.isArray(gstr2bData.data.b2b)) {
      b2bSections = gstr2bData.data.b2b;
    } else if (Array.isArray(gstr2bData.b2b)) {
      b2bSections = gstr2bData.b2b;
    }
  }

  for (const supp of b2bSections) {
    const ctin = String(supp.ctin || supp.gstin || "").trim().toUpperCase();
    const cpty = String(supp.cpty || supp.vendor_name || supp.trade_name || "").trim();
    const invList = Array.isArray(supp.inv) ? supp.inv : (Array.isArray(supp.invoices) ? supp.invoices : []);

    for (const inv of invList) {
      let txval = 0;
      let camt = 0;
      let samt = 0;
      let iamt = 0;

      if (Array.isArray(inv.items)) {
        for (const item of inv.items) {
          const d = item.itm_det || item;
          txval += Number(d.txval || 0);
          camt += Number(d.camt || 0);
          samt += Number(d.samt || 0);
          iamt += Number(d.iamt || 0);
        }
      } else {
        txval = Number(inv.taxable || inv.txval || inv.taxable_amt || 0);
        camt = Number(inv.cgst || inv.camt || inv.cgst_amt || 0);
        samt = Number(inv.sgst || inv.samt || inv.sgst_amt || 0);
        iamt = Number(inv.igst || inv.iamt || inv.igst_amt || 0);
      }

      portalInvoices.push({
        portalGstin: ctin,
        portalVendor: cpty,
        portalInvNo: String(inv.inum || inv.invno || "").trim(),
        portalInvDate: inv.dt || inv.invdate || "",
        portalTaxable: Math.round(txval * 100) / 100,
        portalCgst: Math.round(camt * 100) / 100,
        portalSgst: Math.round(samt * 100) / 100,
        portalIgst: Math.round(iamt * 100) / 100,
        portalTotalGst: Math.round((camt + samt + iamt) * 100) / 100,
        portalTotalVal: Math.round(Number(inv.val || (txval + camt + samt + iamt)) * 100) / 100,
        itcAvailable: (inv.itcavl || "Y").toUpperCase() === "Y",
        diffPercent: Number(inv.diffprcnt || 0),
        matched: false
      });
    }
  }

  // 3. Matching Algorithm
  const reconciledItems = [];

  // Match each Books invoice against Portal records
  for (const b of booksRows) {
    const bInvNoNorm = normalizeInvNo(b.invno);
    const bGstinNorm = String(b.vendor_gstin || "").trim().toUpperCase();
    const bTaxable = Number(b.taxable_amt) || 0;
    const bCgst = Number(b.cgst_amt) || 0;
    const bSgst = Number(b.sgst_amt) || 0;
    const bIgst = Number(b.igst_amt) || 0;
    const bTotalGst = bCgst + bSgst + bIgst;
    const bTotalVal = Number(b.total_purch_val) || 0;

    let matchedPortal = null;
    for (const p of portalInvoices) {
      if (p.matched) continue;
      const pInvNoNorm = normalizeInvNo(p.portalInvNo);
      const pGstinNorm = p.portalGstin;

      const invMatch = (pInvNoNorm === bInvNoNorm) || (p.portalInvNo.toLowerCase() === b.invno.toLowerCase());
      const gstinMatch = !pGstinNorm || !bGstinNorm || (pGstinNorm === bGstinNorm);

      if (invMatch && gstinMatch) {
        matchedPortal = p;
        p.matched = true;
        break;
      }
    }

    if (matchedPortal) {
      const diffTaxable = Math.round((bTaxable - matchedPortal.portalTaxable) * 100) / 100;
      const diffGst = Math.round((bTotalGst - matchedPortal.portalTotalGst) * 100) / 100;
      const isTaxMatched = Math.abs(diffTaxable) <= 1.00 && Math.abs(diffGst) <= 1.00;

      if (isTaxMatched) {
        reconciledItems.push({
          status: "MATCHED",
          statusLabel: "Fully Matched (Eligible ITC)",
          badgeClass: "badge-success",
          actionRequired: "None (Safe to claim in GSTR-3B)",
          vendorName: b.vendor_name || matchedPortal.portalVendor,
          vendorGstin: b.vendor_gstin || matchedPortal.portalGstin,
          invNo: b.invno,
          invDate: b.invdate,
          booksTaxable: bTaxable,
          booksGst: bTotalGst,
          booksTotalVal: bTotalVal,
          portalTaxable: matchedPortal.portalTaxable,
          portalGst: matchedPortal.portalTotalGst,
          portalTotalVal: matchedPortal.portalTotalVal,
          diffTaxable,
          diffGst,
          itcStatus: matchedPortal.itcAvailable ? "Eligible" : "Ineligible (Portal Flagged)"
        });
      } else {
        reconciledItems.push({
          status: "MISMATCH",
          statusLabel: "Value / Tax Mismatch",
          badgeClass: "badge-warning",
          actionRequired: `Verify difference (Tax diff: Rs. ${diffGst.toFixed(2)})`,
          vendorName: b.vendor_name || matchedPortal.portalVendor,
          vendorGstin: b.vendor_gstin || matchedPortal.portalGstin,
          invNo: b.invno,
          invDate: b.invdate,
          booksTaxable: bTaxable,
          booksGst: bTotalGst,
          booksTotalVal: bTotalVal,
          portalTaxable: matchedPortal.portalTaxable,
          portalGst: matchedPortal.portalTotalGst,
          portalTotalVal: matchedPortal.portalTotalVal,
          diffTaxable,
          diffGst,
          itcStatus: "Review Variance"
        });
      }
    } else {
      reconciledItems.push({
        status: "NOT_IN_2B",
        statusLabel: "Missing in GSTR-2B",
        badgeClass: "badge-danger",
        actionRequired: "Supplier follow-up: request vendor to file GSTR-1",
        vendorName: b.vendor_name,
        vendorGstin: b.vendor_gstin,
        invNo: b.invno,
        invDate: b.invdate,
        booksTaxable: bTaxable,
        booksGst: bTotalGst,
        booksTotalVal: bTotalVal,
        portalTaxable: 0,
        portalGst: 0,
        portalTotalVal: 0,
        diffTaxable: bTaxable,
        diffGst: bTotalGst,
        itcStatus: "ITC Ineligible under Rule 36(4)"
      });
    }
  }

  // Any unmatched portal records are NOT_IN_BOOKS
  for (const p of portalInvoices) {
    if (!p.matched) {
      reconciledItems.push({
        status: "NOT_IN_BOOKS",
        statusLabel: "Unclaimed in Books",
        badgeClass: "badge-info",
        actionRequired: "Verify with stores if material / bill was received",
        vendorName: p.portalVendor || "Portal Supplier",
        vendorGstin: p.portalGstin,
        invNo: p.portalInvNo,
        invDate: p.portalInvDate,
        booksTaxable: 0,
        booksGst: 0,
        booksTotalVal: 0,
        portalTaxable: p.portalTaxable,
        portalGst: p.portalTotalGst,
        portalTotalVal: p.portalTotalVal,
        diffTaxable: -p.portalTaxable,
        diffGst: -p.portalTotalGst,
        itcStatus: "Unclaimed ITC"
      });
    }
  }

  // 4. Summaries
  let totalBooksItc = 0;
  let totalPortalItc = 0;
  let matchedCount = 0;
  let matchedItc = 0;
  let mismatchCount = 0;
  let mismatchVariance = 0;
  let notIn2bCount = 0;
  let notIn2bItc = 0;
  let notInBooksCount = 0;
  let notInBooksItc = 0;

  for (const item of reconciledItems) {
    totalBooksItc += item.booksGst || 0;
    totalPortalItc += item.portalGst || 0;

    if (item.status === "MATCHED") {
      matchedCount++;
      matchedItc += item.booksGst;
    } else if (item.status === "MISMATCH") {
      mismatchCount++;
      mismatchVariance += Math.abs(item.diffGst);
    } else if (item.status === "NOT_IN_2B") {
      notIn2bCount++;
      notIn2bItc += item.booksGst;
    } else if (item.status === "NOT_IN_BOOKS") {
      notInBooksCount++;
      notInBooksItc += item.portalGst;
    }
  }

  return {
    reconciledAt: new Date().toISOString(),
    yearLabel,
    totalCount: reconciledItems.length,
    summary: {
      totalBooksItc: Math.round(totalBooksItc * 100) / 100,
      totalPortalItc: Math.round(totalPortalItc * 100) / 100,
      matchedCount,
      matchedItc: Math.round(matchedItc * 100) / 100,
      mismatchCount,
      mismatchVariance: Math.round(mismatchVariance * 100) / 100,
      notIn2bCount,
      notIn2bItc: Math.round(notIn2bItc * 100) / 100,
      notInBooksCount,
      notInBooksItc: Math.round(notInBooksItc * 100) / 100
    },
    items: reconciledItems
  };
}

module.exports = {
  STATE_CODES,
  GST_RATES,
  validateGSTIN,
  isSameState,
  generateGSTR1Summary,
  buildGstr1Json,
  gstr1HsnProblems,
  generateGSTR3BSummary,
  reconcileGSTR2B,
  formatGstDate,
  mapToGstUom,
  extractPincode,
  extractCity,
  sanitizeHsn,
  generateEWayBillJson,
  generateEInvoiceJson
};
