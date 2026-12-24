"use strict";

const crypto = require("node:crypto");

/**
 * Tamba Smart-ERP — Wave 2: TallyPrime XML Sync & WhatsApp Business Engine
 * Pure XML/WhatsApp builders + Postgres persistence & live document catalog.
 */

const DEFAULT_TALLY_CONFIG = Object.freeze({
  company_name: "",
  sales_ledger: "Sales - GST",
  purchase_ledger: "Purchase - GST",
  cgst_output_ledger: "Output CGST",
  sgst_output_ledger: "Output SGST",
  igst_output_ledger: "Output IGST",
  cgst_input_ledger: "Input CGST",
  sgst_input_ledger: "Input SGST",
  igst_input_ledger: "Input IGST",
  roundoff_ledger: "Round Off",
  default_bank_ledger: "Bank Account",
  cash_ledger: "Cash"
});

const VALID_VOUCHER_TYPES = new Set(["sales", "purchase", "receipt", "payment"]);
const VALID_DOC_TYPES = new Set(["invoice", "dc", "quote", "po", "packing", "overdue_reminder", "owner_summary"]);
const WA_FINANCE_DOC_TYPES = new Set(["invoice", "overdue_reminder", "owner_summary", "po"]);

function round2(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

function fmtAmount(n) {
  return round2(n).toFixed(2);
}

function fmtINR(n) {
  return round2(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeXml(value) {
  if (value === null || value === undefined) return "";
  // Strip illegal XML 1.0 control characters before entity escaping
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isValidIsoDate(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function toIsoDate(val) {
  if (!val) return "";
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return isValidIsoDate(s) ? s : "";
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
    const dPart = s.slice(0, 10);
    return isValidIsoDate(dPart) ? dPart : "";
  }
  return "";
}

function toTallyDate(val) {
  const iso = toIsoDate(val);
  if (!iso) {
    const err = new Error(`Invalid date for Tally XML: "${val}"`);
    err.status = 400;
    throw err;
  }
  return iso.replace(/-/g, "");
}

function cleanPhoneNumber(phone) {
  if (!phone) return "";
  const firstToken = String(phone).split(/[/,;|]|\bext\.?\b/i)[0] || "";
  let digits = firstToken.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = "91" + digits;
  if (digits.length < 10 || digits.length > 15) return "";
  return digits;
}

function slugifyGuid(str) {
  const raw = String(str || "item").trim();
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36) || "item";
  const hash = crypto.createHash("sha256").update(raw).digest("hex").slice(0, 8);
  return `${slug}-${hash}`;
}

function isValidGstin(val) {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(String(val || "").trim().toUpperCase());
}

function buildLedgerEntryXml({ ledgerName, isDeemedPositive, amount }) {
  const amt = round2(amount);
  return [
    "          <ALLLEDGERENTRIES.LIST>",
    `            <LEDGERNAME>${escapeXml(ledgerName)}</LEDGERNAME>`,
    `            <ISDEEMEDPOSITIVE>${isDeemedPositive ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`,
    `            <AMOUNT>${fmtAmount(amt)}</AMOUNT>`,
    "          </ALLLEDGERENTRIES.LIST>"
  ].join("\n");
}

function buildSingleVoucherXml(v, cfg) {
  const type = String(v.voucherType || "Sales");
  const tallyDate = toTallyDate(v.date);
  const party = String(v.partyName || "Sundry Party").trim() || "Sundry Party";
  const voucherNo = String(v.voucherNo || "").trim();
  const total = round2(v.totalAmount);
  if (!(total > 0)) {
    const err = new Error(`Tally voucher "${voucherNo || type}" requires a positive totalAmount (got ${v.totalAmount}).`);
    err.status = 400;
    throw err;
  }

  const guid = String(
    v.guid || `tamba-${type.toLowerCase()}-${tallyDate}-${slugifyGuid(voucherNo || party)}`
  );
  const narration = String(v.narration || `${type} ${voucherNo}`).trim();

  const entries = [];

  if (type === "Sales") {
    const cgst = round2(v.cgstAmount);
    const sgst = round2(v.sgstAmount);
    const igst = round2(v.igstAmount);
    const rawTaxable = v.taxableAmount != null ? round2(v.taxableAmount) : round2(total - cgst - sgst - igst);
    const diff = round2(total - (rawTaxable + cgst + sgst + igst));
    // If diff exceeds Rs. 1.00 (e.g. packing/freight/other charges included in total), fold into Sales taxable
    // so thousands of rupees of charges are never dumped into Round Off.
    const taxable = Math.abs(diff) > 1 ? round2(total - cgst - sgst - igst) : rawTaxable;
    const computedRoundOff = round2(total - (taxable + cgst + sgst + igst));

    entries.push(buildLedgerEntryXml({ ledgerName: party, isDeemedPositive: true, amount: -total }));
    entries.push(buildLedgerEntryXml({ ledgerName: cfg.sales_ledger, isDeemedPositive: taxable < 0, amount: taxable }));
    if (cgst !== 0) entries.push(buildLedgerEntryXml({ ledgerName: cfg.cgst_output_ledger, isDeemedPositive: cgst < 0, amount: cgst }));
    if (sgst !== 0) entries.push(buildLedgerEntryXml({ ledgerName: cfg.sgst_output_ledger, isDeemedPositive: sgst < 0, amount: sgst }));
    if (igst !== 0) entries.push(buildLedgerEntryXml({ ledgerName: cfg.igst_output_ledger, isDeemedPositive: igst < 0, amount: igst }));
    if (Math.abs(computedRoundOff) >= 0.01) {
      entries.push(buildLedgerEntryXml({
        ledgerName: cfg.roundoff_ledger,
        isDeemedPositive: computedRoundOff < 0,
        amount: computedRoundOff
      }));
    }
  } else if (type === "Purchase") {
    const cgst = round2(v.cgstAmount);
    const sgst = round2(v.sgstAmount);
    const igst = round2(v.igstAmount);
    const rawTaxable = v.taxableAmount != null ? round2(v.taxableAmount) : round2(total - cgst - sgst - igst);
    const diff = round2(total - (rawTaxable + cgst + sgst + igst));
    const taxable = Math.abs(diff) > 1 ? round2(total - cgst - sgst - igst) : rawTaxable;
    const computedRoundOff = round2(total - (taxable + cgst + sgst + igst));

    entries.push(buildLedgerEntryXml({ ledgerName: party, isDeemedPositive: false, amount: total }));
    entries.push(buildLedgerEntryXml({ ledgerName: cfg.purchase_ledger, isDeemedPositive: taxable >= 0, amount: -taxable }));
    if (cgst !== 0) entries.push(buildLedgerEntryXml({ ledgerName: cfg.cgst_input_ledger, isDeemedPositive: cgst >= 0, amount: -cgst }));
    if (sgst !== 0) entries.push(buildLedgerEntryXml({ ledgerName: cfg.sgst_input_ledger, isDeemedPositive: sgst >= 0, amount: -sgst }));
    if (igst !== 0) entries.push(buildLedgerEntryXml({ ledgerName: cfg.igst_input_ledger, isDeemedPositive: igst >= 0, amount: -igst }));
    if (Math.abs(computedRoundOff) >= 0.01) {
      entries.push(buildLedgerEntryXml({
        ledgerName: cfg.roundoff_ledger,
        isDeemedPositive: computedRoundOff > 0,
        amount: -computedRoundOff
      }));
    }
  } else if (type === "Receipt") {
    const bankOrCash = String(v.bankLedger || cfg.default_bank_ledger || "Bank Account").trim();
    entries.push(buildLedgerEntryXml({ ledgerName: bankOrCash, isDeemedPositive: true, amount: -total }));
    entries.push(buildLedgerEntryXml({ ledgerName: party, isDeemedPositive: false, amount: total }));
  } else if (type === "Payment") {
    const bankOrCash = String(v.bankLedger || cfg.default_bank_ledger || "Bank Account").trim();
    entries.push(buildLedgerEntryXml({ ledgerName: party, isDeemedPositive: true, amount: -total }));
    entries.push(buildLedgerEntryXml({ ledgerName: bankOrCash, isDeemedPositive: false, amount: total }));
  } else {
    const err = new Error(`Unsupported Tally voucher type: ${type}`);
    err.status = 400;
    throw err;
  }

  return [
    "      <TALLYMESSAGE xmlns:UDF=\"TallyUDF\">",
    `        <VOUCHER VCHTYPE="${escapeXml(type)}" ACTION="Create" OBJVIEW="Accounting Voucher View">`,
    `          <GUID>${escapeXml(guid)}</GUID>`,
    `          <DATE>${tallyDate}</DATE>`,
    `          <EFFECTIVEDATE>${tallyDate}</EFFECTIVEDATE>`,
    `          <VOUCHERTYPENAME>${escapeXml(type)}</VOUCHERTYPENAME>`,
    `          <VOUCHERNUMBER>${escapeXml(voucherNo)}</VOUCHERNUMBER>`,
    `          <PARTYLEDGERNAME>${escapeXml(party)}</PARTYLEDGERNAME>`,
    v.gstin ? `          <PARTYGSTIN>${escapeXml(v.gstin)}</PARTYGSTIN>` : null,
    `          <NARRATION>${escapeXml(narration)}</NARRATION>`,
    "          <PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>",
    ...entries,
    "        </VOUCHER>",
    "      </TALLYMESSAGE>"
  ].filter(Boolean).join("\n");
}

function buildTallyEnvelopeXml({ companyName, reportName = "Vouchers", messagesXml }) {
  const company = String(companyName || "").trim();
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<ENVELOPE>`,
    `  <HEADER>`,
    `    <TALLYREQUEST>Import Data</TALLYREQUEST>`,
    `  </HEADER>`,
    `  <BODY>`,
    `    <IMPORTDATA>`,
    `      <REQUESTDESC>`,
    `        <REPORTNAME>${escapeXml(reportName)}</REPORTNAME>`,
    `        <STATICVARIABLES>`,
    company ? `          <SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY>` : null,
    `        </STATICVARIABLES>`,
    `      </REQUESTDESC>`,
    `      <REQUESTDATA>`,
    messagesXml,
    `      </REQUESTDATA>`,
    `    </IMPORTDATA>`,
    `  </BODY>`,
    `</ENVELOPE>`
  ].filter((line) => line !== null).join("\n");
}

function buildTallyVouchersXml({ companyName, vouchers = [], config = DEFAULT_TALLY_CONFIG }) {
  const cfg = { ...DEFAULT_TALLY_CONFIG, ...(config || {}) };
  const blocks = vouchers.map((v) => buildSingleVoucherXml(v, cfg));
  return buildTallyEnvelopeXml({
    companyName: companyName || cfg.company_name,
    reportName: "Vouchers",
    messagesXml: blocks.join("\n")
  });
}

function buildTallyMastersXml({
  companyName,
  factoryId = 1,
  customers = [],
  vendors = [],
  banks = [],
  config = DEFAULT_TALLY_CONFIG
}) {
  const cfg = { ...DEFAULT_TALLY_CONFIG, ...(config || {}) };
  const msgs = [];
  const seenNames = new Set();

  const pushLedger = ({ name, parent, gstin, state, address, openBal }) => {
    const cleanName = String(name || "").trim();
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    if (seenNames.has(key)) return;
    seenNames.add(key);

    const guid = `tamba-ledger-${factoryId}-${slugifyGuid(`${parent}|${cleanName.toLowerCase()}`)}`;
    const bal = round2(openBal);
    const cleanGstin = isValidGstin(gstin) ? String(gstin).trim().toUpperCase() : "";
    msgs.push([
      `      <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
      `        <LEDGER NAME="${escapeXml(cleanName)}" ACTION="Create">`,
      `          <GUID>${escapeXml(guid)}</GUID>`,
      `          <NAME.LIST><NAME>${escapeXml(cleanName)}</NAME></NAME.LIST>`,
      `          <PARENT>${escapeXml(parent)}</PARENT>`,
      cleanGstin ? `          <PARTYGSTIN>${escapeXml(cleanGstin)}</PARTYGSTIN>` : null,
      cleanGstin ? `          <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>` : null,
      state ? `          <LEDSTATENAME>${escapeXml(state)}</LEDSTATENAME>` : null,
      address ? `          <ADDRESS.LIST><ADDRESS>${escapeXml(address)}</ADDRESS></ADDRESS.LIST>` : null,
      bal !== 0 ? `          <OPENINGBALANCE>${fmtAmount(bal)}</OPENINGBALANCE>` : null,
      `        </LEDGER>`,
      `      </TALLYMESSAGE>`
    ].filter(Boolean).join("\n"));
  };

  pushLedger({ name: cfg.sales_ledger, parent: "Sales Accounts" });
  pushLedger({ name: cfg.purchase_ledger, parent: "Purchase Accounts" });
  pushLedger({ name: cfg.cgst_output_ledger, parent: "Duties & Taxes" });
  pushLedger({ name: cfg.sgst_output_ledger, parent: "Duties & Taxes" });
  pushLedger({ name: cfg.igst_output_ledger, parent: "Duties & Taxes" });
  pushLedger({ name: cfg.cgst_input_ledger, parent: "Duties & Taxes" });
  pushLedger({ name: cfg.sgst_input_ledger, parent: "Duties & Taxes" });
  pushLedger({ name: cfg.igst_input_ledger, parent: "Duties & Taxes" });
  pushLedger({ name: cfg.roundoff_ledger, parent: "Indirect Expenses" });
  pushLedger({ name: cfg.default_bank_ledger, parent: "Bank Accounts" });
  pushLedger({ name: cfg.cash_ledger, parent: "Cash-in-Hand" });

  for (const b of banks) {
    pushLedger({ name: b.bank_name || b.name, parent: "Bank Accounts" });
  }

  for (const c of customers) {
    const rawBal = Number(c.open_bal) || 0;
    // Sundry Debtors: positive receivable = Debit (negative in Tally); negative advance = Credit (positive in Tally)
    pushLedger({
      name: c.cust_name || c.name,
      parent: "Sundry Debtors",
      gstin: c.gstin,
      state: c.state_name,
      address: c.cust_addr,
      openBal: rawBal !== 0 ? -rawBal : 0
    });
  }
  for (const v of vendors) {
    const rawBal = Number(v.open_bal) || 0;
    // Sundry Creditors: positive payable = Credit (positive in Tally); negative advance = Debit (negative in Tally)
    pushLedger({
      name: v.vendor_name || v.name,
      parent: "Sundry Creditors",
      gstin: v.gstin,
      state: v.state_name,
      address: v.vendor_addr,
      openBal: rawBal
    });
  }

  return buildTallyEnvelopeXml({
    companyName: companyName || cfg.company_name,
    reportName: "All Masters",
    messagesXml: msgs.join("\n")
  });
}

function buildWhatsAppSharePayload({ docType, doc = {}, company = {}, customPhone, customNote }) {
  const type = String(docType || "invoice").toLowerCase();
  const compName = String(company.name || "Tamba ERP").trim();
  const compGstin = String(company.gstin || "").trim();
  const phone = cleanPhoneNumber(customPhone !== undefined && customPhone !== "" ? customPhone : doc.phone);
  const docNo = String(doc.docNo || "").trim();
  const docDate = toIsoDate(doc.docDate) || String(doc.docDate || "").trim();
  const partyName = String(doc.partyName || "").trim();
  const note = String(customNote || "").trim();

  let lines = [];

  if (type === "invoice") {
    lines = [
      `*TAX INVOICE* - ${compName}`,
      `Invoice No: *${docNo}*`,
      docDate ? `Date: ${docDate}` : null,
      partyName ? `Party: ${partyName}` : null,
      `Invoice Total: *Rs. ${fmtINR(doc.totalAmount)}*`,
      Number(doc.balanceAmount) > 0 ? `Balance Due: Rs. ${fmtINR(doc.balanceAmount)}` : null,
      compGstin ? `GSTIN: ${compGstin}` : null,
      "",
      `Please find Tax Invoice *${docNo}* ready for your records and payment processing.`
    ];
  } else if (type === "dc") {
    lines = [
      `*DELIVERY CHALLAN / DISPATCH* - ${compName}`,
      `DC No: *${docNo}*`,
      docDate ? `Date: ${docDate}` : null,
      partyName ? `Consignee: ${partyName}` : null,
      doc.vehicleNo ? `Vehicle / LR: ${doc.vehicleNo}` : null,
      Number(doc.totalQty) > 0 ? `Dispatched Qty: ${doc.totalQty}` : null,
      "",
      `Your consignment under DC *${docNo}* has been dispatched.`
    ];
  } else if (type === "quote") {
    lines = [
      `*QUOTATION* - ${compName}`,
      `Quotation No: *${docNo}*`,
      docDate ? `Date: ${docDate}` : null,
      partyName ? `To: ${partyName}` : null,
      Number(doc.totalAmount) > 0 ? `Quoted Value: *Rs. ${fmtINR(doc.totalAmount)}*` : null,
      "",
      `Thank you for your enquiry. Please review Quotation *${docNo}* and let us know if we may proceed.`
    ];
  } else if (type === "po") {
    lines = [
      `*PURCHASE ORDER* - ${compName}`,
      `PO No: *${docNo}*`,
      docDate ? `Date: ${docDate}` : null,
      partyName ? `Vendor: ${partyName}` : null,
      Number(doc.totalAmount) > 0 ? `PO Value: *Rs. ${fmtINR(doc.totalAmount)}*` : null,
      "",
      `Please confirm acceptance and expected dispatch date for PO *${docNo}*.`
    ];
  } else if (type === "packing") {
    lines = [
      `*EXPORT / DISPATCH PACKING LIST* - ${compName}`,
      `Packing Slip: *${docNo}*`,
      docDate ? `Date: ${docDate}` : null,
      partyName ? `Buyer: ${partyName}` : null,
      doc.partCode ? `Part: ${doc.partCode}${doc.partName ? " - " + doc.partName : ""}` : null,
      `Packing: ${doc.totalCrates || 0} Crates / ${doc.totalCartons || 0} Boxes / ${doc.totalQty || 0} Pcs`,
      `Net Wt: ${round2(doc.netWeightKg)} kg | Gross Wt: ${round2(doc.grossWeightKg)} kg | CBM: ${Number(doc.totalCbm || 0).toFixed(3)}`
    ];
  } else if (type === "overdue_reminder") {
    lines = [
      `*PAYMENT REMINDER* - ${compName}`,
      partyName ? `Dear ${partyName},` : "Dear Sir/Madam,",
      `Invoice No: *${docNo}*${docDate ? ` (Dated ${docDate})` : ""}`,
      `Pending Balance: *Rs. ${fmtINR(doc.balanceAmount != null ? doc.balanceAmount : doc.totalAmount)}*`,
      Number(doc.daysOverdue) > 0 ? `Aged: *${Math.round(doc.daysOverdue)} days*` : null,
      "",
      `Kindly arrange remittance at your earliest convenience and share the UTR / payment advice.`
    ];
  } else if (type === "owner_summary") {
    lines = [
      `*DAILY FACTORY SUMMARY* - ${compName}`,
      `Date: ${doc.asOfDate || new Date().toISOString().slice(0, 10)}`,
      `Today's Sales Dispatch: *Rs. ${fmtINR(doc.todaySalesValue)}* (${doc.todayInvoiceCount || 0} invoices)`,
      `FY Total Sales: Rs. ${fmtINR(doc.fySalesValue)}`,
      `Open Receivables: *Rs. ${fmtINR(doc.overdueReceivables)}* (${doc.overdueInvoiceCount || 0} open bills)`,
      `Pending Vendor Payables: Rs. ${fmtINR(doc.pendingPayables)}`,
      `Packing Consignments: ${doc.packingCount || 0}`,
      doc.latestBrassRate ? `Latest Brass Rate: Rs. ${fmtINR(doc.latestBrassRate)} / kg (${doc.latestBrassAlloy || "Rod"})` : null
    ];
  } else {
    lines = [
      `*DOCUMENT SHARE* - ${compName}`,
      docNo ? `Ref: *${docNo}*` : null,
      partyName ? `Party: ${partyName}` : null
    ];
  }

  if (note) {
    lines.push("", `Note: ${note}`);
  }
  lines.push("", `- ${compName}`);

  const text = lines.filter((l) => l !== null && l !== undefined).join("\n");
  const encoded = encodeURIComponent(text);
  const waUrl = phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;

  return { phone, text, waUrl };
}

// ============================================================================
// POSTGRES PERSISTENCE & LIVE ERP QUERIES
// ============================================================================

let _tablesPromise = null;

function ensureTables(pool) {
  if (!_tablesPromise) {
    _tablesPromise = pool.query(`
      CREATE TABLE IF NOT EXISTS tally_sync_config (
        factory_id integer NOT NULL REFERENCES factories(id),
        year_label text NOT NULL DEFAULT '',
        company_name text NOT NULL DEFAULT '',
        sales_ledger text NOT NULL DEFAULT 'Sales - GST',
        purchase_ledger text NOT NULL DEFAULT 'Purchase - GST',
        cgst_output_ledger text NOT NULL DEFAULT 'Output CGST',
        sgst_output_ledger text NOT NULL DEFAULT 'Output SGST',
        igst_output_ledger text NOT NULL DEFAULT 'Output IGST',
        cgst_input_ledger text NOT NULL DEFAULT 'Input CGST',
        sgst_input_ledger text NOT NULL DEFAULT 'Input SGST',
        igst_input_ledger text NOT NULL DEFAULT 'Input IGST',
        roundoff_ledger text NOT NULL DEFAULT 'Round Off',
        default_bank_ledger text NOT NULL DEFAULT 'Bank Account',
        cash_ledger text NOT NULL DEFAULT 'Cash',
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (factory_id, year_label)
      );
      CREATE TABLE IF NOT EXISTS tally_export_batches (
        id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        factory_id integer NOT NULL REFERENCES factories(id),
        year_label text NOT NULL DEFAULT '',
        export_type text NOT NULL DEFAULT 'ALL_VOUCHERS',
        date_from date,
        date_to date,
        voucher_count integer NOT NULL DEFAULT 0,
        total_amount double precision NOT NULL DEFAULT 0,
        file_name text NOT NULL DEFAULT '',
        exported_by text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_tally_batches_factory ON tally_export_batches (factory_id, year_label, created_at DESC);
      CREATE TABLE IF NOT EXISTS whatsapp_share_logs (
        id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        factory_id integer NOT NULL REFERENCES factories(id),
        year_label text NOT NULL DEFAULT '',
        doc_type text NOT NULL DEFAULT 'invoice',
        doc_no text NOT NULL DEFAULT '',
        party_name text NOT NULL DEFAULT '',
        phone text NOT NULL DEFAULT '',
        message_preview text NOT NULL DEFAULT '',
        channel text NOT NULL DEFAULT 'WHATSAPP_WEB',
        shared_by text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_wa_logs_factory ON whatsapp_share_logs (factory_id, year_label, created_at DESC);
    `).catch((err) => {
      _tablesPromise = null;
      throw err;
    });
  }
  return _tablesPromise;
}

async function getCompanyProfile(pool, { factoryId, yearLabel }) {
  const facRes = await pool.query("SELECT name, gstin, state_name FROM factories WHERE id = $1 LIMIT 1", [factoryId]);
  const miscRes = await pool.query(
    "SELECT print_head, print_short_addr, company_phone, company_email FROM misc WHERE factory_id = $1 AND year_label = $2 LIMIT 1",
    [factoryId, yearLabel]
  );
  const fac = facRes.rows[0] || {};
  const misc = miscRes.rows[0] || {};
  const firstPrintLine = String(misc.print_head || "").split(/\r?\n/)[0].trim();
  return {
    name: String(fac.name || firstPrintLine || "Tamba ERP").trim(),
    gstin: String(fac.gstin || "").trim(),
    stateName: String(fac.state_name || "").trim(),
    address: String(misc.print_short_addr || "").trim(),
    phone: String(misc.company_phone || "").trim()
  };
}

async function getTallyConfig(pool, { factoryId, yearLabel }) {
  await ensureTables(pool);
  const r = await pool.query(
    "SELECT * FROM tally_sync_config WHERE factory_id = $1 AND year_label = $2",
    [factoryId, yearLabel]
  );
  if (r.rowCount > 0) {
    return { ...DEFAULT_TALLY_CONFIG, ...r.rows[0] };
  }
  const comp = await getCompanyProfile(pool, { factoryId, yearLabel });
  return { ...DEFAULT_TALLY_CONFIG, factory_id: factoryId, year_label: yearLabel, company_name: comp.name };
}

async function saveTallyConfig(pool, { factoryId, yearLabel, ...body }) {
  await ensureTables(pool);
  const cur = await getTallyConfig(pool, { factoryId, yearLabel });
  const merged = {
    company_name: String(body.company_name ?? cur.company_name ?? "").trim(),
    sales_ledger: String(body.sales_ledger ?? cur.sales_ledger ?? DEFAULT_TALLY_CONFIG.sales_ledger).trim() || DEFAULT_TALLY_CONFIG.sales_ledger,
    purchase_ledger: String(body.purchase_ledger ?? cur.purchase_ledger ?? DEFAULT_TALLY_CONFIG.purchase_ledger).trim() || DEFAULT_TALLY_CONFIG.purchase_ledger,
    cgst_output_ledger: String(body.cgst_output_ledger ?? cur.cgst_output_ledger ?? DEFAULT_TALLY_CONFIG.cgst_output_ledger).trim() || DEFAULT_TALLY_CONFIG.cgst_output_ledger,
    sgst_output_ledger: String(body.sgst_output_ledger ?? cur.sgst_output_ledger ?? DEFAULT_TALLY_CONFIG.sgst_output_ledger).trim() || DEFAULT_TALLY_CONFIG.sgst_output_ledger,
    igst_output_ledger: String(body.igst_output_ledger ?? cur.igst_output_ledger ?? DEFAULT_TALLY_CONFIG.igst_output_ledger).trim() || DEFAULT_TALLY_CONFIG.igst_output_ledger,
    cgst_input_ledger: String(body.cgst_input_ledger ?? cur.cgst_input_ledger ?? DEFAULT_TALLY_CONFIG.cgst_input_ledger).trim() || DEFAULT_TALLY_CONFIG.cgst_input_ledger,
    sgst_input_ledger: String(body.sgst_input_ledger ?? cur.sgst_input_ledger ?? DEFAULT_TALLY_CONFIG.sgst_input_ledger).trim() || DEFAULT_TALLY_CONFIG.sgst_input_ledger,
    igst_input_ledger: String(body.igst_input_ledger ?? cur.igst_input_ledger ?? DEFAULT_TALLY_CONFIG.igst_input_ledger).trim() || DEFAULT_TALLY_CONFIG.igst_input_ledger,
    roundoff_ledger: String(body.roundoff_ledger ?? cur.roundoff_ledger ?? DEFAULT_TALLY_CONFIG.roundoff_ledger).trim() || DEFAULT_TALLY_CONFIG.roundoff_ledger,
    default_bank_ledger: String(body.default_bank_ledger ?? cur.default_bank_ledger ?? DEFAULT_TALLY_CONFIG.default_bank_ledger).trim() || DEFAULT_TALLY_CONFIG.default_bank_ledger,
    cash_ledger: String(body.cash_ledger ?? cur.cash_ledger ?? DEFAULT_TALLY_CONFIG.cash_ledger).trim() || DEFAULT_TALLY_CONFIG.cash_ledger
  };

  const res = await pool.query(
    `INSERT INTO tally_sync_config (
       factory_id, year_label, company_name, sales_ledger, purchase_ledger,
       cgst_output_ledger, sgst_output_ledger, igst_output_ledger,
       cgst_input_ledger, sgst_input_ledger, igst_input_ledger,
       roundoff_ledger, default_bank_ledger, cash_ledger, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())
     ON CONFLICT (factory_id, year_label) DO UPDATE SET
       company_name = EXCLUDED.company_name,
       sales_ledger = EXCLUDED.sales_ledger,
       purchase_ledger = EXCLUDED.purchase_ledger,
       cgst_output_ledger = EXCLUDED.cgst_output_ledger,
       sgst_output_ledger = EXCLUDED.sgst_output_ledger,
       igst_output_ledger = EXCLUDED.igst_output_ledger,
       cgst_input_ledger = EXCLUDED.cgst_input_ledger,
       sgst_input_ledger = EXCLUDED.sgst_input_ledger,
       igst_input_ledger = EXCLUDED.igst_input_ledger,
       roundoff_ledger = EXCLUDED.roundoff_ledger,
       default_bank_ledger = EXCLUDED.default_bank_ledger,
       cash_ledger = EXCLUDED.cash_ledger,
       updated_at = now()
     RETURNING *`,
    [
      factoryId, yearLabel,
      merged.company_name, merged.sales_ledger, merged.purchase_ledger,
      merged.cgst_output_ledger, merged.sgst_output_ledger, merged.igst_output_ledger,
      merged.cgst_input_ledger, merged.sgst_input_ledger, merged.igst_input_ledger,
      merged.roundoff_ledger, merged.default_bank_ledger, merged.cash_ledger
    ]
  );
  return res.rows[0];
}

function validateDateRange(dateFrom, dateTo) {
  const fromStr = String(dateFrom || "").trim();
  const toStr = String(dateTo || "").trim();
  if (fromStr && !isValidIsoDate(fromStr)) {
    const err = new Error(`Invalid From Date: "${fromStr}". Expected YYYY-MM-DD.`);
    err.status = 400;
    throw err;
  }
  if (toStr && !isValidIsoDate(toStr)) {
    const err = new Error(`Invalid To Date: "${toStr}". Expected YYYY-MM-DD.`);
    err.status = 400;
    throw err;
  }
  if (fromStr && toStr && fromStr > toStr) {
    const err = new Error(`From Date (${fromStr}) cannot be after To Date (${toStr}).`);
    err.status = 400;
    throw err;
  }
  return { fromIso: fromStr, toIso: toStr };
}

async function fetchTallyVouchers(pool, { factoryId, yearLabel, types = ["sales", "purchase", "receipt", "payment"], dateFrom, dateTo, config }) {
  const { fromIso, toIso } = validateDateRange(dateFrom, dateTo);
  const typeSet = new Set((Array.isArray(types) ? types : [types]).map((t) => String(t).toLowerCase()));
  const cfg = { ...DEFAULT_TALLY_CONFIG, ...(config || {}) };
  const vouchers = [];

  if (typeSet.has("sales")) {
    const params = [factoryId, yearLabel];
    let dateSql = "";
    if (fromIso) { params.push(fromIso); dateSql += ` AND COALESCE(d.invdate, d.dcdate)::date >= $${params.length}::date`; }
    if (toIso) { params.push(toIso); dateSql += ` AND COALESCE(d.invdate, d.dcdate)::date <= $${params.length}::date`; }

    const r = await pool.query(
      `SELECT d.dcinvid, d.invno, COALESCE(d.invdate, d.dcdate)::date AS doc_date, d.dcno,
              d.totval, d.taxable_amt, d.cgst_amt, d.sgst_amt, d.igst_amt, d.round_off,
              d.todayval, d.invrem, c.cust_name, c.gstin
       FROM dcinv d
       LEFT JOIN customer c ON c.cust_id = d.custid AND c.factory_id = d.factory_id AND c.year_label = d.year_label
       WHERE d.factory_id = $1 AND d.year_label = $2
         AND COALESCE(TRIM(d.invno), '') <> ''
         AND LOWER(TRIM(d.invno)) <> 'nil'
         AND COALESCE(d.totval, 0) > 0
         ${dateSql}
       ORDER BY COALESCE(d.invdate, d.dcdate)::date ASC, d.dcinvid ASC`,
      params
    );
    for (const row of r.rows) {
      const dt = toIsoDate(row.doc_date);
      if (!dt) continue;
      const fx = Number(row.todayval) > 0 ? Number(row.todayval) : 1;
      const total = round2(Number(row.totval) * fx);
      const cgst = round2(Number(row.cgst_amt || 0) * fx);
      const sgst = round2(Number(row.sgst_amt || 0) * fx);
      const igst = round2(Number(row.igst_amt || 0) * fx);
      const taxable = row.taxable_amt != null && Number(row.taxable_amt) > 0
        ? round2(Number(row.taxable_amt) * fx)
        : round2(total - cgst - sgst - igst);
      const taxMismatch = Math.abs(round2(total - (taxable + cgst + sgst + igst))) > 1;
      const invNo = String(row.invno).trim();
      vouchers.push({
        voucherType: "Sales",
        guid: `tamba-sales-${factoryId}-${slugifyGuid(`${yearLabel}|${invNo}`)}`,
        voucherNo: invNo,
        date: dt,
        partyName: String(row.cust_name || "Cash / Walk-in Customer").trim(),
        gstin: String(row.gstin || "").trim(),
        taxableAmount: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        roundOff: round2(Number(row.round_off || 0) * fx),
        totalAmount: total,
        taxMismatch,
        narration: String(row.invrem || `Sales Invoice ${invNo}${row.dcno ? " / DC " + row.dcno : ""}`).trim()
      });
    }

    // Labour Sales Invoices (dcoutgoinginv)
    const labR = await pool.query(
      `SELECT l.id, l.invno, COALESCE(l.invdate, l.dcdate)::date AS doc_date, l.dcno,
              l.totval, l.taxable_amt, l.cgst_amt, l.sgst_amt, l.igst_amt, l.round_off,
              l.todayval, l.invrem, c.cust_name, c.gstin
       FROM dcoutgoinginv l
       LEFT JOIN customer c ON c.cust_id = l.custid AND c.factory_id = l.factory_id AND c.year_label = l.year_label
       WHERE l.factory_id = $1 AND l.year_label = $2
         AND COALESCE(TRIM(l.invno), '') <> ''
         AND LOWER(TRIM(l.invno)) <> 'nil'
         AND COALESCE(l.totval, 0) > 0
         ${dateSql.replace(/\bd\./g, "l.")}
       ORDER BY COALESCE(l.invdate, l.dcdate)::date ASC, l.id ASC`,
      params
    );
    for (const row of labR.rows) {
      const dt = toIsoDate(row.doc_date);
      if (!dt) continue;
      const fx = Number(row.todayval) > 0 ? Number(row.todayval) : 1;
      const total = round2(Number(row.totval) * fx);
      const cgst = round2(Number(row.cgst_amt || 0) * fx);
      const sgst = round2(Number(row.sgst_amt || 0) * fx);
      const igst = round2(Number(row.igst_amt || 0) * fx);
      const taxable = row.taxable_amt != null && Number(row.taxable_amt) > 0
        ? round2(Number(row.taxable_amt) * fx)
        : round2(total - cgst - sgst - igst);
      const taxMismatch = Math.abs(round2(total - (taxable + cgst + sgst + igst))) > 1;
      const invNo = String(row.invno).trim();
      vouchers.push({
        voucherType: "Sales",
        guid: `tamba-labsales-${factoryId}-${slugifyGuid(`${yearLabel}|${invNo}`)}`,
        voucherNo: invNo,
        date: dt,
        partyName: String(row.cust_name || "Labour Customer").trim(),
        gstin: String(row.gstin || "").trim(),
        taxableAmount: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        roundOff: round2(Number(row.round_off || 0) * fx),
        totalAmount: total,
        taxMismatch,
        narration: String(row.invrem || `Labour Invoice ${invNo}`).trim()
      });
    }
  }

  if (typeSet.has("purchase")) {
    const params = [factoryId, yearLabel];
    let dateSql = "";
    if (fromIso) { params.push(fromIso); dateSql += ` AND COALESCE(p.invdate, p.grndate)::date >= $${params.length}::date`; }
    if (toIso) { params.push(toIso); dateSql += ` AND COALESCE(p.invdate, p.grndate)::date <= $${params.length}::date`; }

    const r = await pool.query(
      `SELECT p.purchid, p.invno, COALESCE(p.invdate, p.grndate)::date AS doc_date,
              p.totval, p.taxable_amt, p.cgst_amt, p.sgst_amt, p.igst_amt, p.round_off,
              p.todayval, p.remark, v.vendor_name, v.gstin
       FROM purchase p
       LEFT JOIN vendor v ON v.vendor_code = p.vendorcode AND v.factory_id = p.factory_id AND v.year_label = p.year_label
       WHERE p.factory_id = $1 AND p.year_label = $2
         AND COALESCE(TRIM(p.invno), '') <> ''
         AND LOWER(TRIM(p.invno)) <> 'nil'
         AND COALESCE(p.totval, 0) > 0
         ${dateSql}
       ORDER BY COALESCE(p.invdate, p.grndate)::date ASC, p.purchid ASC`,
      params
    );
    for (const row of r.rows) {
      const dt = toIsoDate(row.doc_date);
      if (!dt) continue;
      const fx = Number(row.todayval) > 0 ? Number(row.todayval) : 1;
      const total = round2(Number(row.totval) * fx);
      const cgst = round2(Number(row.cgst_amt || 0) * fx);
      const sgst = round2(Number(row.sgst_amt || 0) * fx);
      const igst = round2(Number(row.igst_amt || 0) * fx);
      const taxable = row.taxable_amt != null && Number(row.taxable_amt) > 0
        ? round2(Number(row.taxable_amt) * fx)
        : round2(total - cgst - sgst - igst);
      const taxMismatch = Math.abs(round2(total - (taxable + cgst + sgst + igst))) > 1;
      vouchers.push({
        voucherType: "Purchase",
        guid: `tamba-purch-${factoryId}-${slugifyGuid(yearLabel)}-${row.purchid}`,
        voucherNo: String(row.invno).trim(),
        date: dt,
        partyName: String(row.vendor_name || "Sundry Supplier").trim(),
        gstin: String(row.gstin || "").trim(),
        taxableAmount: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        roundOff: round2(Number(row.round_off || 0) * fx),
        totalAmount: total,
        taxMismatch,
        narration: String(row.remark || `Purchase Bill ${row.invno}`).trim()
      });
    }
  }

  if (typeSet.has("receipt") || typeSet.has("payment")) {
    const params = [factoryId, yearLabel];
    let dateSql = "";
    if (fromIso) { params.push(fromIso); dateSql += ` AND f.datet >= $${params.length}::date`; }
    if (toIso) { params.push(toIso); dateSql += ` AND f.datet <= $${params.length}::date`; }

    const r = await pool.query(
      `SELECT f.id, f.fund_trans_id, f.p_r_a, f.is_expense, f.datet, f.p_r_a_src_dst,
              f.party_name, f.amount, f.bank_name, f.ch_no, f.description
       FROM fund_trans f
       WHERE f.factory_id = $1 AND f.year_label = $2
         AND f.status_c = true
         AND COALESCE(f.amount, 0) > 0
         ${dateSql}
       ORDER BY f.datet ASC, f.id ASC`,
      params
    );
    for (const row of r.rows) {
      const isPayment = row.is_expense === true;
      const isReceipt = row.is_expense === false;
      if (isReceipt && !typeSet.has("receipt")) continue;
      if (isPayment && !typeSet.has("payment")) continue;
      if (!isReceipt && !isPayment) continue;
      const dt = toIsoDate(row.datet);
      if (!dt) continue;

      const isCash = String(row.p_r_a_src_dst || "").trim().toLowerCase() === "cash";
      const bankOrCash = isCash
        ? cfg.cash_ledger
        : (String(row.bank_name || "").trim() || cfg.default_bank_ledger);

      vouchers.push({
        voucherType: isReceipt ? "Receipt" : "Payment",
        guid: `tamba-${isReceipt ? "rcpt" : "pay"}-${factoryId}-${slugifyGuid(yearLabel)}-${row.id}`,
        voucherNo: `${isReceipt ? "RCPT" : "PAY"}-${row.p_r_a || row.fund_trans_id || row.id}`,
        date: dt,
        partyName: String(row.party_name || "Sundry Party").trim(),
        bankLedger: bankOrCash,
        taxableAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        roundOff: 0,
        totalAmount: round2(row.amount),
        narration: String(row.description || `${isReceipt ? "Receipt" : "Payment"}${row.ch_no ? " Ref " + row.ch_no : ""}`).trim()
      });
    }
  }

  vouchers.sort((a, b) => a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo));
  return vouchers;
}

async function fetchTallyMasters(pool, { factoryId, yearLabel }) {
  const [custRes, vendRes, bankRes] = await Promise.all([
    pool.query(
      `SELECT cust_id, cust_name, cust_addr, gstin, state_name, open_bal
       FROM customer
       WHERE factory_id = $1 AND year_label = $2 AND COALESCE(inactive, false) = false
       ORDER BY cust_name ASC`,
      [factoryId, yearLabel]
    ),
    pool.query(
      `SELECT vendor_code, vendor_name, vendor_addr, gstin, state_name, open_bal
       FROM vendor
       WHERE factory_id = $1 AND year_label = $2 AND COALESCE(inactive, false) = false
       ORDER BY vendor_name ASC`,
      [factoryId, yearLabel]
    ),
    pool.query(
      `SELECT bank_name FROM bank WHERE factory_id = $1 AND year_label = $2 ORDER BY bank_name ASC`,
      [factoryId, yearLabel]
    )
  ]);
  return { customers: custRes.rows, vendors: vendRes.rows, banks: bankRes.rows };
}

async function recordTallyExportBatch(pool, {
  factoryId, yearLabel, export_type, date_from, date_to, voucher_count, total_amount, file_name, exported_by
}) {
  await ensureTables(pool);
  const res = await pool.query(
    `INSERT INTO tally_export_batches
       (factory_id, year_label, export_type, date_from, date_to, voucher_count, total_amount, file_name, exported_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING *`,
    [
      factoryId,
      yearLabel,
      String(export_type || "ALL_VOUCHERS"),
      date_from && isValidIsoDate(String(date_from)) ? String(date_from) : null,
      date_to && isValidIsoDate(String(date_to)) ? String(date_to) : null,
      Number(voucher_count) || 0,
      round2(total_amount),
      String(file_name || ""),
      String(exported_by || "")
    ]
  );
  return res.rows[0];
}

async function listTallyExportBatches(pool, { factoryId, yearLabel, limit = 25 }) {
  await ensureTables(pool);
  const lim = Math.max(1, Math.min(100, Number(limit) || 25));
  const res = await pool.query(
    `SELECT * FROM tally_export_batches
     WHERE factory_id = $1 AND year_label = $2
     ORDER BY created_at DESC, id DESC
     LIMIT $3`,
    [factoryId, yearLabel, lim]
  );
  return res.rows;
}

function escapeLike(str) {
  return String(str || "").replace(/[\\%_]/g, (m) => "\\" + m);
}

async function fetchWhatsAppDocCatalog(pool, { factoryId, yearLabel, docType = "invoice", search = "" }) {
  const type = String(docType || "invoice").toLowerCase();
  if (!VALID_DOC_TYPES.has(type)) {
    const err = new Error(`Unsupported WhatsApp document type: "${type}"`);
    err.status = 400;
    throw err;
  }
  const q = String(search || "").trim().toLowerCase();
  const like = `%${escapeLike(q)}%`;

  if (type === "invoice" || type === "overdue_reminder") {
    const overdueOnly = type === "overdue_reminder";
    const r = await pool.query(
      `SELECT * FROM (
         SELECT ('mfg-' || d.dcinvid::text) AS id, d.invno AS doc_no, COALESCE(d.invdate, d.dcdate)::date AS doc_date,
                d.totval * CASE WHEN COALESCE(d.todayval, 0) > 0 THEN d.todayval ELSE 1 END AS total_amount,
                COALESCE(d.balance, d.totval) * CASE WHEN COALESCE(d.todayval, 0) > 0 THEN d.todayval ELSE 1 END AS balance_amount,
                c.cust_name AS party_name, COALESCE(c.phmail, '') AS phone,
                GREATEST(0, (CURRENT_DATE - COALESCE(d.invdate, d.dcdate)::date)::int) AS days_overdue
         FROM dcinv d
         LEFT JOIN customer c ON c.cust_id = d.custid AND c.factory_id = d.factory_id AND c.year_label = d.year_label
         WHERE d.factory_id = $1 AND d.year_label = $2
           AND COALESCE(TRIM(d.invno), '') <> ''
           AND LOWER(TRIM(d.invno)) <> 'nil'
           AND COALESCE(d.totval, 0) > 0
           ${overdueOnly ? "AND COALESCE(d.balance, 0) > 0" : ""}
           AND ($3 = '' OR LOWER(d.invno) LIKE $4 ESCAPE '\\' OR LOWER(COALESCE(c.cust_name, '')) LIKE $4 ESCAPE '\\')
         UNION ALL
         SELECT ('lab-' || l.id::text) AS id, l.invno AS doc_no, COALESCE(l.invdate, l.dcdate)::date AS doc_date,
                l.totval * CASE WHEN COALESCE(l.todayval, 0) > 0 THEN l.todayval ELSE 1 END AS total_amount,
                COALESCE(l.balance, l.totval) * CASE WHEN COALESCE(l.todayval, 0) > 0 THEN l.todayval ELSE 1 END AS balance_amount,
                c.cust_name AS party_name, COALESCE(c.phmail, '') AS phone,
                GREATEST(0, (CURRENT_DATE - COALESCE(l.invdate, l.dcdate)::date)::int) AS days_overdue
         FROM dcoutgoinginv l
         LEFT JOIN customer c ON c.cust_id = l.custid AND c.factory_id = l.factory_id AND c.year_label = l.year_label
         WHERE l.factory_id = $1 AND l.year_label = $2
           AND COALESCE(TRIM(l.invno), '') <> ''
           AND LOWER(TRIM(l.invno)) <> 'nil'
           AND COALESCE(l.totval, 0) > 0
           ${overdueOnly ? "AND COALESCE(l.balance, 0) > 0" : ""}
           AND ($3 = '' OR LOWER(l.invno) LIKE $4 ESCAPE '\\' OR LOWER(COALESCE(c.cust_name, '')) LIKE $4 ESCAPE '\\')
       ) combined
       ORDER BY doc_date DESC, id DESC
       LIMIT 60`,
      [factoryId, yearLabel, q, like]
    );
    return r.rows.map((row) => ({
      id: row.id,
      docType: type,
      docNo: String(row.doc_no).trim(),
      docDate: toIsoDate(row.doc_date),
      partyName: String(row.party_name || "").trim(),
      phone: String(row.phone || "").trim(),
      totalAmount: round2(row.total_amount),
      balanceAmount: round2(row.balance_amount),
      daysOverdue: Number(row.days_overdue) || 0
    }));
  }

  if (type === "dc") {
    const r = await pool.query(
      `SELECT d.dcinvid AS id, d.dcno AS doc_no, d.dcdate::date AS doc_date,
              d.totqty AS total_qty, d.vehicleno AS vehicle_no,
              c.cust_name AS party_name, COALESCE(c.phmail, '') AS phone
       FROM dcinv d
       LEFT JOIN customer c ON c.cust_id = d.custid AND c.factory_id = d.factory_id AND c.year_label = d.year_label
       WHERE d.factory_id = $1 AND d.year_label = $2
         AND COALESCE(TRIM(d.dcno), '') <> ''
         AND ($3 = '' OR LOWER(d.dcno) LIKE $4 ESCAPE '\\' OR LOWER(COALESCE(c.cust_name, '')) LIKE $4 ESCAPE '\\')
       ORDER BY d.dcdate::date DESC NULLS LAST, d.dcinvid DESC
       LIMIT 60`,
      [factoryId, yearLabel, q, like]
    );
    return r.rows.map((row) => ({
      id: row.id,
      docType: "dc",
      docNo: String(row.doc_no).trim(),
      docDate: toIsoDate(row.doc_date),
      partyName: String(row.party_name || "").trim(),
      phone: String(row.phone || "").trim(),
      totalQty: Number(row.total_qty) || 0,
      vehicleNo: String(row.vehicle_no || "").trim(),
      totalAmount: 0
    }));
  }

  if (type === "quote") {
    const r = await pool.query(
      `SELECT q.quote_id AS id, q.quote_no AS doc_no, q.quote_date::date AS doc_date,
              q.tot_val AS total_amount,
              c.cust_name AS party_name, COALESCE(c.phmail, '') AS phone
       FROM quote q
       LEFT JOIN customer c ON c.cust_id = q.cust_id AND c.factory_id = q.factory_id AND c.year_label = q.year_label
       WHERE q.factory_id = $1 AND q.year_label = $2
         AND ($3 = '' OR LOWER(COALESCE(q.quote_no, '')) LIKE $4 ESCAPE '\\' OR LOWER(COALESCE(c.cust_name, '')) LIKE $4 ESCAPE '\\')
       ORDER BY q.quote_date::date DESC NULLS LAST, q.quote_id DESC
       LIMIT 60`,
      [factoryId, yearLabel, q, like]
    );
    return r.rows.map((row) => ({
      id: row.id,
      docType: "quote",
      docNo: String(row.doc_no || row.id).trim(),
      docDate: toIsoDate(row.doc_date),
      partyName: String(row.party_name || "").trim(),
      phone: String(row.phone || "").trim(),
      totalAmount: round2(row.total_amount)
    }));
  }

  if (type === "po") {
    const r = await pool.query(
      `SELECT p.poid AS id, p.pono AS doc_no, p.podate::date AS doc_date,
              COALESCE(p.purch_val, 0) AS total_amount,
              v.vendor_name AS party_name, COALESCE(v.phmail, '') AS phone
       FROM purch_po p
       LEFT JOIN vendor v ON v.vendor_code = p.vendor_code AND v.factory_id = p.factory_id AND v.year_label = p.year_label
       WHERE p.factory_id = $1 AND p.year_label = $2
         AND COALESCE(p.cancl, false) = false
         AND ($3 = '' OR LOWER(COALESCE(p.pono, '')) LIKE $4 ESCAPE '\\' OR LOWER(COALESCE(v.vendor_name, '')) LIKE $4 ESCAPE '\\')
       ORDER BY p.podate::date DESC NULLS LAST, p.poid DESC
       LIMIT 60`,
      [factoryId, yearLabel, q, like]
    );
    return r.rows.map((row) => ({
      id: row.id,
      docType: "po",
      docNo: String(row.doc_no || row.id).trim(),
      docDate: toIsoDate(row.doc_date),
      partyName: String(row.party_name || "").trim(),
      phone: String(row.phone || "").trim(),
      totalAmount: round2(row.total_amount)
    }));
  }

  if (type === "packing") {
    const r = await pool.query(
      `SELECT p.packing_id AS id, p.packing_no AS doc_no, p.packing_date::date AS doc_date,
              p.customer_name AS party_name, p.part_code, p.part_name,
              p.total_crates, p.total_cartons, p.total_qty_pieces,
              p.total_net_weight_kg, COALESCE(NULLIF(p.dispatch_gross_weight_kg, 0), p.total_gross_weight_kg) AS gross_wt,
              p.total_cbm,
              COALESCE(c.phmail, '') AS phone
       FROM packing_consignments p
       LEFT JOIN customer c ON c.cust_id = p.customer_id AND c.factory_id = p.factory_id AND c.year_label = p.year_label
       WHERE p.factory_id = $1 AND p.year_label = $2
         AND ($3 = '' OR LOWER(COALESCE(p.packing_no, '')) LIKE $4 ESCAPE '\\' OR LOWER(COALESCE(p.customer_name, '')) LIKE $4 ESCAPE '\\' OR LOWER(COALESCE(p.part_code, '')) LIKE $4 ESCAPE '\\')
       ORDER BY p.packing_date::date DESC NULLS LAST, p.packing_id DESC
       LIMIT 60`,
      [factoryId, yearLabel, q, like]
    );
    return r.rows.map((row) => ({
      id: row.id,
      docType: "packing",
      docNo: String(row.doc_no || row.id).trim(),
      docDate: toIsoDate(row.doc_date),
      partyName: String(row.party_name || "").trim(),
      phone: String(row.phone || "").trim(),
      partCode: String(row.part_code || "").trim(),
      partName: String(row.part_name || "").trim(),
      totalCrates: Number(row.total_crates) || 0,
      totalCartons: Number(row.total_cartons) || 0,
      totalQty: Number(row.total_qty_pieces) || 0,
      netWeightKg: round2(row.total_net_weight_kg),
      grossWeightKg: round2(row.gross_wt),
      totalCbm: Number(row.total_cbm) || 0
    }));
  }

  return [];
}

async function buildOwnerDailySummary(pool, { factoryId, yearLabel }) {
  const [salesRes, purchRes, packRes] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN doc_date = CURRENT_DATE THEN inr_total ELSE 0 END), 0) AS today_sales,
         COUNT(*) FILTER (WHERE doc_date = CURRENT_DATE)::int AS today_count,
         COALESCE(SUM(inr_total), 0) AS fy_sales,
         COALESCE(SUM(CASE WHEN inr_balance > 0 THEN inr_balance ELSE 0 END), 0) AS overdue_recv,
         COUNT(*) FILTER (WHERE inr_balance > 0)::int AS overdue_count
       FROM (
         SELECT COALESCE(invdate, dcdate)::date AS doc_date,
                totval * CASE WHEN COALESCE(todayval, 0) > 0 THEN todayval ELSE 1 END AS inr_total,
                COALESCE(balance, 0) * CASE WHEN COALESCE(todayval, 0) > 0 THEN todayval ELSE 1 END AS inr_balance
         FROM dcinv
         WHERE factory_id = $1 AND year_label = $2
           AND COALESCE(TRIM(invno), '') <> ''
           AND LOWER(TRIM(invno)) <> 'nil'
           AND COALESCE(totval, 0) > 0
         UNION ALL
         SELECT COALESCE(invdate, dcdate)::date AS doc_date,
                totval * CASE WHEN COALESCE(todayval, 0) > 0 THEN todayval ELSE 1 END AS inr_total,
                COALESCE(balance, 0) * CASE WHEN COALESCE(todayval, 0) > 0 THEN todayval ELSE 1 END AS inr_balance
         FROM dcoutgoinginv
         WHERE factory_id = $1 AND year_label = $2
           AND COALESCE(TRIM(invno), '') <> ''
           AND LOWER(TRIM(invno)) <> 'nil'
           AND COALESCE(totval, 0) > 0
       ) all_sales`,
      [factoryId, yearLabel]
    ),
    pool.query(
      `SELECT COALESCE(SUM(CASE WHEN COALESCE(balance, 0) > 0 THEN balance * CASE WHEN COALESCE(todayval, 0) > 0 THEN todayval ELSE 1 END ELSE 0 END), 0) AS pending_payables
       FROM purchase
       WHERE factory_id = $1 AND year_label = $2
         AND COALESCE(TRIM(invno), '') <> ''
         AND LOWER(TRIM(invno)) <> 'nil'
         AND COALESCE(totval, 0) > 0`,
      [factoryId, yearLabel]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS packing_count
       FROM packing_consignments
       WHERE factory_id = $1 AND year_label = $2`,
      [factoryId, yearLabel]
    )
  ]);

  let latestBrassRate = 0;
  let latestBrassAlloy = "";
  try {
    const rateRes = await pool.query(
      `SELECT metal_code, metal_name, rate FROM metal_rates
       WHERE metal_code = 'BRASS_ROD' OR LOWER(metal_name) LIKE '%brass%'
       ORDER BY (metal_code = 'BRASS_ROD') DESC, updated_at DESC, id DESC LIMIT 1`
    );
    if (rateRes.rowCount > 0) {
      latestBrassRate = round2(rateRes.rows[0].rate);
      latestBrassAlloy = String(rateRes.rows[0].metal_name || "");
    }
  } catch (_) {
    // metal_rates table optional
  }

  const s = salesRes.rows[0] || {};
  const p = purchRes.rows[0] || {};
  const pk = packRes.rows[0] || {};

  return {
    asOfDate: new Date().toISOString().slice(0, 10),
    todaySalesValue: round2(s.today_sales),
    todayInvoiceCount: Number(s.today_count) || 0,
    fySalesValue: round2(s.fy_sales),
    overdueReceivables: round2(s.overdue_recv),
    overdueInvoiceCount: Number(s.overdue_count) || 0,
    pendingPayables: round2(p.pending_payables),
    packingCount: Number(pk.packing_count) || 0,
    latestBrassRate,
    latestBrassAlloy
  };
}

async function recordWhatsAppShareLog(pool, {
  factoryId, yearLabel, doc_type, doc_no, party_name, phone, message_preview, channel, shared_by
}) {
  await ensureTables(pool);
  const res = await pool.query(
    `INSERT INTO whatsapp_share_logs
       (factory_id, year_label, doc_type, doc_no, party_name, phone, message_preview, channel, shared_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING *`,
    [
      factoryId,
      yearLabel,
      String(doc_type || "invoice"),
      String(doc_no || ""),
      String(party_name || ""),
      cleanPhoneNumber(phone),
      String(message_preview || "").slice(0, 600),
      String(channel || "WHATSAPP_WEB"),
      String(shared_by || "")
    ]
  );
  return res.rows[0];
}

async function listWhatsAppShareLogs(pool, { factoryId, yearLabel, limit = 30, includeFinance = true }) {
  await ensureTables(pool);
  const lim = Math.max(1, Math.min(100, Number(limit) || 30));
  const finFilter = includeFinance
    ? ""
    : "AND doc_type NOT IN ('owner_summary', 'invoice', 'overdue_reminder', 'po')";
  const res = await pool.query(
    `SELECT * FROM whatsapp_share_logs
     WHERE factory_id = $1 AND year_label = $2
       ${finFilter}
     ORDER BY created_at DESC, id DESC
     LIMIT $3`,
    [factoryId, yearLabel, lim]
  );
  return res.rows;
}

module.exports = {
  DEFAULT_TALLY_CONFIG,
  VALID_VOUCHER_TYPES,
  VALID_DOC_TYPES,
  WA_FINANCE_DOC_TYPES,
  escapeXml,
  isValidIsoDate,
  validateDateRange,
  toIsoDate,
  toTallyDate,
  cleanPhoneNumber,
  buildTallyVouchersXml,
  buildTallyMastersXml,
  buildWhatsAppSharePayload,
  ensureTables,
  getCompanyProfile,
  getTallyConfig,
  saveTallyConfig,
  fetchTallyVouchers,
  fetchTallyMasters,
  recordTallyExportBatch,
  listTallyExportBatches,
  fetchWhatsAppDocCatalog,
  buildOwnerDailySummary,
  recordWhatsAppShareLog,
  listWhatsAppShareLogs
};
