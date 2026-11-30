"use strict";

const fs = require("fs");
const path = require("path");

let cachedPrintCss = null;
function getPrintThemeCss() {
  if (cachedPrintCss !== null) return cachedPrintCss;
  try {
    cachedPrintCss = fs.readFileSync(path.join(__dirname, "public", "print-theme.css"), "utf8");
  } catch (e) {
    cachedPrintCss = "";
  }
  return cachedPrintCss;
}

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[ch]);
}

function fmtNum(val, decimals = 2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return decimals > 0 ? (0).toFixed(decimals) : "0";
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function fmtRs(val, symbol = "Rs. ") {
  return symbol + fmtNum(val, 2);
}

function fmtDate(val) {
  if (!val) return "-";
  const str = String(val).trim();
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  if (/^\d{2}[\/\-]\d{2}[\/\-]\d{4}$/.test(str)) return str.replace(/-/g, "/");
  try {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
      const dd = String(dt.getDate()).padStart(2, "0");
      const mm = String(dt.getMonth() + 1).padStart(2, "0");
      const yyyy = dt.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
  } catch (e) {}
  return str;
}

function parsePrintHead(rawHead) {
  const lines = String(rawHead || "")
    .split(/\r\n|\n|\r/)
    .map((line) => line.replace(/^[\*\-\#]\s*/, "").trim())
    .filter(Boolean);
  return {
    name: lines[0] || "Tamba ERP Enterprise",
    addressLines: lines.slice(1)
  };
}

function numberToWordsINR(amount, currencyName = "Rupees") {
  const num = Number(amount) || 0;
  const whole = Math.floor(Math.abs(num));
  const paise = Math.round((Math.abs(num) - whole) * 100);

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function twoDigits(n) {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
  }

  function threeDigits(n) {
    let out = "";
    const h = Math.floor(n / 100);
    if (h > 0) out += ones[h] + " Hundred ";
    const rem = n % 100;
    if (rem > 0) out += twoDigits(rem);
    return out.trim();
  }

  if (whole === 0 && paise === 0) return `${currencyName} Zero Only`;

  const crore = Math.floor(whole / 10000000);
  let rem = whole % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  const hundred = rem % 1000;

  let parts = [];
  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${threeDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred > 0) parts.push(threeDigits(hundred));

  let res = parts.length ? `${currencyName} ${parts.join(" ")}` : "";
  if (paise > 0) {
    res += (res ? " and " : `${currencyName} Zero and `) + `${twoDigits(paise)} Paise`;
  }
  return `${res} Only`.replace(/\s+/g, " ").trim();
}

function initialsOf(name) {
  const words = String(name || "TE").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return String(words[0] || "TE").slice(0, 2).toUpperCase();
}

async function getFullCompanyPrintContext(pool, factoryId, yearLabel) {
  const [facQ, miscQ] = await Promise.all([
    pool.query("SELECT id, name, gstin, state_code, state_name FROM factories WHERE id = $1 LIMIT 1", [factoryId]),
    pool.query(
      `SELECT print_head, print_short_addr, my_kst, my_cst, my_vat_reg_no, my_serv_reg_no,
              my_pan_no, my_ce_reg_no, rng, divi, commission, authorised_sign, authorised_contact,
              eou_lic_no, print_logo_data, bank_name, bank_ac_no, bank_ifsc, bank_branch,
              company_phone, company_email
       FROM misc WHERE factory_id = $1 AND year_label = $2 LIMIT 1`,
      [factoryId, yearLabel]
    )
  ]);
  const fac = facQ.rows[0] || {};
  const misc = miscQ.rows[0] || {};
  const parsed = parsePrintHead(misc.print_head || fac.name || "Tamba ERP Operating Unit");
  const addrFromMisc = parsePrintHead(misc.print_short_addr || "");
  return {
    factoryId,
    yearLabel,
    name: parsed.name || fac.name || "Tamba ERP Operating Unit",
    headRaw: misc.print_head || fac.name || "",
    addressLines: parsed.addressLines.length ? parsed.addressLines : addrFromMisc.addressLines,
    shortAddress: (misc.print_short_addr || parsed.addressLines.join(", ") || "").trim(),
    gstin: String(fac.gstin || misc.my_vat_reg_no || "").trim(),
    pan: String(misc.my_pan_no || "").trim(),
    stateName: String(fac.state_name || "").trim(),
    stateCode: String(fac.state_code || "").trim(),
    phone: String(misc.company_phone || misc.authorised_contact || "").trim(),
    email: String(misc.company_email || "").trim(),
    ceRegNo: String(misc.my_ce_reg_no || "").trim(),
    eouLicNo: String(misc.eou_lic_no || "").trim(),
    authorisedSign: String(misc.authorised_sign || "").trim(),
    logoData: String(misc.print_logo_data || "").trim(),
    bankName: String(misc.bank_name || "").trim(),
    bankAcNo: String(misc.bank_ac_no || "").trim(),
    bankIfsc: String(misc.bank_ifsc || "").trim(),
    bankBranch: String(misc.bank_branch || "").trim()
  };
}

function renderMasthead(company, opts = {}) {
  const c = company || {};
  const logoHtml = c.logoData
    ? `<div class="doc-logo-box"><img src="${esc(c.logoData)}" alt="Logo"></div>`
    : `<div class="doc-monogram">${esc(initialsOf(c.name))}</div>`;

  const taxItems = [];
  if (c.gstin) taxItems.push(`<span><strong>GSTIN:</strong> ${esc(c.gstin)}</span>`);
  if (c.pan) taxItems.push(`<span><strong>PAN:</strong> ${esc(c.pan)}</span>`);
  if (c.stateName || c.stateCode) {
    taxItems.push(`<span><strong>State:</strong> ${esc(c.stateName)}${c.stateCode ? ` (${esc(c.stateCode)})` : ""}</span>`);
  }
  if (c.phone) taxItems.push(`<span><strong>Ph:</strong> ${esc(c.phone)}</span>`);
  if (c.email) taxItems.push(`<span><strong>Email:</strong> ${esc(c.email)}</span>`);

  const copyBadge = opts.copyLabel
    ? `<div class="doc-copy-pill" data-doc-copy-badge>${esc(opts.copyLabel)}</div>`
    : `<div class="doc-copy-pill" data-doc-copy-badge hidden></div>`;

  return `
    <header class="doc-header">
      <div class="doc-brand">
        ${logoHtml}
        <div>
          <h1 class="doc-company-name">${esc(c.name || "Tamba ERP")}</h1>
          <div class="doc-company-addr">${(c.addressLines || []).map((l) => esc(l)).join(" · ")}</div>
          ${taxItems.length ? `<div class="doc-company-tax">${taxItems.join("")}</div>` : ""}
        </div>
      </div>
      <div class="doc-title-block">
        ${opts.kicker ? `<div class="doc-type-kicker">${esc(opts.kicker)}</div>` : ""}
        <h2 class="doc-title">${esc(opts.title || "DOCUMENT")}</h2>
        ${opts.subtitle ? `<div class="doc-subtitle">${esc(opts.subtitle)}</div>` : ""}
        ${copyBadge}
      </div>
    </header>
  `;
}

function renderKvRows(pairs) {
  return (pairs || [])
    .filter((p) => p && p[1] !== undefined && p[1] !== null && String(p[1]).trim() !== "")
    .map(([k, v, highlight]) => `
      <tr>
        <td class="doc-kv-key">${esc(k)}</td>
        <td class="doc-kv-val${highlight ? " doc-kv-val--highlight" : ""}">${esc(v)}</td>
      </tr>
    `).join("");
}

function renderBankBox(company) {
  const c = company || {};
  if (!c.bankName && !c.bankAcNo && !c.bankIfsc) return "";
  return `
    <div class="doc-card doc-card--tinted">
      <div class="doc-card-label">Company Bank Details</div>
      <table class="doc-kv-table">
        ${renderKvRows([
          ["Bank Name", c.bankName],
          ["Account No.", c.bankAcNo, true],
          ["IFSC Code", c.bankIfsc],
          ["Branch", c.bankBranch]
        ])}
      </table>
    </div>
  `;
}

function renderSignatures(company, opts = {}) {
  const c = company || {};
  const leftLabel = opts.leftLabel || "Prepared By";
  const middleLabel = opts.middleLabel || "";
  const rightLabel = opts.rightLabel || "Authorised Signatory";
  const colsClass = middleLabel ? "doc-sign-row" : "doc-sign-row doc-sign-row--2";
  return `
    <footer class="doc-footer doc-avoid-break">
      <div class="${colsClass}">
        <div class="doc-sign-cell">
          <div class="doc-sign-line">${esc(leftLabel)}</div>
        </div>
        ${middleLabel ? `
          <div class="doc-sign-cell doc-sign-cell--center">
            <div class="doc-sign-line">${esc(middleLabel)}</div>
          </div>` : ""}
        <div class="doc-sign-cell doc-sign-cell--right">
          <div class="doc-sign-for">For ${esc(c.name || "Tamba ERP")}</div>
          <div class="doc-sign-line">${esc(rightLabel)}${c.authorisedSign ? ` (${esc(c.authorisedSign)})` : ""}</div>
        </div>
      </div>
      <div class="doc-sys-foot">
        <span>${esc(opts.footerNote || "Computer Generated Document — Verified under Tamba ERP")}</span>
        <span>${esc(c.yearLabel ? `FY ${c.yearLabel}` : "")}</span>
      </div>
    </footer>
  `;
}

function wrapStandaloneHtml({
  title = "Tamba ERP Document",
  bodyHtml = "",
  size = "A4",
  orientation = "portrait",
  margin = "10mm 11mm",
  extraCss = "",
  autoToolbar = true,
  isThermal = false
}) {
  const css = getPrintThemeCss();
  const pageRule = isThermal
    ? `@page { size: ${size}; margin: ${margin}; }`
    : `@page { size: ${size} ${orientation}; margin: ${margin}; }`;
  const toolbar = autoToolbar
    ? `
      <div class="no-print" style="background:#0f172a;color:#f8fafc;padding:8px 16px;display:flex;justify-content:space-between;align-items:center;font-family:'Segoe UI',Arial,sans-serif;border-bottom:2px solid #0f4f42;">
        <div style="font-size:13px;font-weight:700;">${esc(title)}</div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" onclick="window.print()" style="background:#0f4f42;color:#fff;border:1px solid #15803d;border-radius:6px;padding:5px 14px;font-size:12px;font-weight:700;cursor:pointer;">Print / Save PDF</button>
          <button type="button" onclick="window.close()" style="background:#334155;color:#f8fafc;border:1px solid #475569;border-radius:6px;padding:5px 12px;font-size:12px;font-weight:600;cursor:pointer;">Close</button>
        </div>
      </div>
    `
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${esc(title)}</title>
  <style>
    ${pageRule}
    ${css}
    body.standalone-print-body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      color: #0f172a;
      font-family: "Segoe UI", Arial, sans-serif;
    }
    .standalone-sheet-wrap {
      max-width: ${isThermal ? "fit-content" : (orientation === "landscape" ? "297mm" : size === "A5" ? "148mm" : "210mm")};
      margin: ${isThermal ? "16px auto" : "18px auto"};
      background: #ffffff;
      padding: ${isThermal ? "0" : "10mm 11mm"};
      box-shadow: 0 8px 30px rgba(15, 23, 42, 0.16);
      box-sizing: border-box;
    }
    @media print {
      body.standalone-print-body { background: #ffffff !important; }
      .standalone-sheet-wrap {
        max-width: none !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        box-shadow: none !important;
      }
    }
    ${extraCss}
  </style>
</head>
<body class="standalone-print-body" data-print-size="${esc(isThermal ? "thermal" : size)}" data-print-orientation="${esc(orientation)}">
  ${toolbar}
  <main class="standalone-sheet-wrap">
    ${bodyHtml}
  </main>
</body>
</html>`;
}

module.exports = {
  getPrintThemeCss,
  esc,
  fmtNum,
  fmtRs,
  fmtDate,
  parsePrintHead,
  numberToWordsINR,
  initialsOf,
  getFullCompanyPrintContext,
  renderMasthead,
  renderKvRows,
  renderBankBox,
  renderSignatures,
  wrapStandaloneHtml
};
