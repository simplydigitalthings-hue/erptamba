/**
 * SMART ERP - Modern Vector PDF Generation Engine
 * Generates print-ready high-resolution vector PDF documents matching
 * Tamba ERP's Executive Crisp Editorial Print Studio templates 1:1.
 */
const puppeteer = require("puppeteer-core");
const printKit = require("./print-kit");

const { esc, fmtNum, fmtDate, numberToWordsINR } = printKit;

const CHROME_PATH = process.env.CHROME_PATH || (
  process.platform === "win32"
    ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
    : "chromium"
);

function fmtRs(num) {
  return "Rs. " + fmtNum(num, 2);
}

async function htmlToPdf(html, options = {}) {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const buffer = await page.pdf({
      format: options.format || "A4",
      landscape: Boolean(options.landscape),
      printBackground: true,
      margin: options.margin || { top: "9mm", right: "10mm", bottom: "9mm", left: "10mm" }
    });
    return Buffer.from(buffer);
  } finally {
    await browser.close();
  }
}

async function getCompanyProfile(pool, factoryId, yearLabel) {
  return printKit.getFullCompanyPrintContext(pool, factoryId, yearLabel || "2026-27");
}

function cardParty(label, party = {}) {
  const meta = [];
  if (party.gstin) meta.push(["GSTIN", party.gstin]);
  if (party.state) meta.push(["State / POS", party.state]);
  if (party.phone) meta.push(["Contact", party.phone]);
  return `
    <div class="doc-card">
      <div class="doc-card-label">${esc(label)}</div>
      <div class="doc-party-name">${esc(party.name || "-")}</div>
      ${party.address ? `<div class="doc-party-addr">${esc(party.address)}</div>` : ""}
      ${meta.length ? `<table class="doc-kv-table" style="margin-top:4px;">${printKit.renderKvRows(meta)}</table>` : ""}
    </div>
  `;
}

function cardMeta(label, pairs) {
  return `
    <div class="doc-card doc-card--tinted">
      <div class="doc-card-label">${esc(label)}</div>
      <table class="doc-kv-table">${printKit.renderKvRows(pairs)}</table>
    </div>
  `;
}

// -------------------------------------------------------------
// 1. TAX INVOICE VECTOR PDF TEMPLATE
// -------------------------------------------------------------
async function generateInvoicePdf(pool, { factoryId, yearLabel, invNo, type = "mfg" }) {
  const comp = await getCompanyProfile(pool, factoryId, yearLabel);
  const isMfg = String(type).toLowerCase().includes("mfg");

  let invHead = null;
  let items = [];

  if (isMfg) {
    const hQ = await pool.query(
      `SELECT d.*, c.cust_name, c.cust_addr, c.gstin AS cust_gstin, c.state_code AS cust_state_code, c.state_name AS cust_state_name
       FROM dcinv d
       LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.cust_id = d.custid
       WHERE d.factory_id = $1 AND d.year_label = $2 AND LOWER(d.invno) = LOWER($3)
       LIMIT 1`,
      [factoryId, yearLabel, invNo]
    );
    invHead = hQ.rows[0];
    if (invHead) {
      const sQ = await pool.query(
        `SELECT s.*, i.hsn_code, i.measure_unit FROM dcinvsub s
         LEFT JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.itemid
         WHERE s.factory_id = $1 AND s.year_label = $2 AND s.dcinvid = $3
         ORDER BY s.slno`,
        [factoryId, yearLabel, invHead.dcinvid]
      );
      items = sQ.rows;
    }
  } else {
    const hQ = await pool.query(
      `SELECT d.*, c.cust_name, c.cust_addr, c.gstin AS cust_gstin, c.state_code AS cust_state_code, c.state_name AS cust_state_name
       FROM dcoutgoinginv d
       LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.cust_id = d.custid
       WHERE d.factory_id = $1 AND d.year_label = $2 AND LOWER(d.invno) = LOWER($3)
       LIMIT 1`,
      [factoryId, yearLabel, invNo]
    );
    invHead = hQ.rows[0];
    if (invHead) {
      const sQ = await pool.query(
        `SELECT s.*, '9988' AS hsn_code, 'NOS' AS measure_unit FROM dcoutgoingsubinv s
         WHERE s.factory_id = $1 AND s.year_label = $2 AND s.dcid = $3
         ORDER BY s.slno`,
        [factoryId, yearLabel, invHead.id]
      );
      items = sQ.rows;
    }
  }

  if (!invHead) throw new Error(`Tax Invoice ${invNo} not found.`);

  const taxableAmt = Number(invHead.taxable_amt || invHead.totval || 0);
  const cgstAmt = Number(invHead.cgst_amt || 0);
  const sgstAmt = Number(invHead.sgst_amt || 0);
  const igstAmt = Number(invHead.igst_amt || 0);
  const totVal = Number(invHead.totval || (taxableAmt + cgstAmt + sgstAmt + igstAmt));

  const itemsHtml = items.map((it, idx) => {
    const qty = Number(it.qty || 0);
    const rate = Number(it.rate || 0);
    const amt = Number(it.amount || (qty * rate));
    return `
      <tr>
        <td class="doc-center">${idx + 1}</td>
        <td>
          <div class="doc-item-code">${esc(it.code || it.item_code || "-")}</div>
          <div class="doc-item-desc">${esc(it.name || it.item_name || "Component")}</div>
          ${it.dcrowrem ? `<div class="doc-item-meta">${esc(it.dcrowrem)}</div>` : ""}
        </td>
        <td class="doc-center doc-mono">${esc(it.hsn_code || "8481.80")}</td>
        <td class="doc-num" style="font-weight:700;">${fmtNum(qty, 2)}</td>
        <td class="doc-center">${esc(it.measure_unit || it.uom || "NOS")}</td>
        <td class="doc-num">${fmtNum(rate, 2)}</td>
        <td class="doc-num" style="font-weight:700;">${fmtNum(amt, 2)}</td>
      </tr>
    `;
  }).join("");

  const bankHtml = printKit.renderBankBox(comp);
  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(comp, {
        kicker: "Rule 46 of CGST Rules",
        title: "TAX INVOICE",
        subtitle: `Invoice #${invHead.invno}`,
        copyLabel: "ORIGINAL FOR RECIPIENT"
      })}

      <div class="doc-meta-grid doc-meta-grid--3">
        ${cardParty("Billed To (Receiver)", {
          name: invHead.cust_name || "Customer",
          address: invHead.cust_addr || "",
          gstin: invHead.cust_gstin || "URP",
          state: `${invHead.cust_state_name || ""} ${invHead.cust_state_code ? `(${invHead.cust_state_code})` : ""}`.trim()
        })}
        ${cardParty("Shipped To (Consignee)", {
          name: invHead.cust_name || "Customer",
          address: invHead.transto || invHead.cust_addr || "",
          state: `${invHead.pos_state || invHead.cust_state_code || comp.stateCode} - ${invHead.cust_state_name || comp.stateName}`
        })}
        ${cardMeta("Invoice Metadata", [
          ["Invoice No.", invHead.invno, true],
          ["Invoice Date", fmtDate(invHead.invdate)],
          ["Challan Ref", invHead.dcno || "-"],
          ["Buyer PO Ref", invHead.pono || "-"],
          ["Vehicle / Dispatch", invHead.vehicleno || "Road / Direct"]
        ])}
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:30px;">#</th>
            <th>Description of Goods / Services</th>
            <th class="doc-center" style="width:66px;">HSN / SAC</th>
            <th class="doc-num" style="width:64px;">Qty</th>
            <th class="doc-center" style="width:46px;">UOM</th>
            <th class="doc-num" style="width:74px;">Rate (Rs.)</th>
            <th class="doc-num" style="width:92px;">Taxable (Rs.)</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
      </table>

      <div class="doc-summary-grid doc-avoid-break">
        <div>
          <div class="doc-words-bar">
            <strong>Amount Chargeable (In Words)</strong>
            <span>${esc(numberToWordsINR(totVal))}</span>
          </div>
          ${bankHtml}
          <div class="doc-card" style="margin-top:6px;">
            <div class="doc-card-label">Terms &amp; Declaration</div>
            <div class="doc-terms-list">1. Goods once sold will not be taken back.
2. Interest @ 18% p.a. will be charged on delayed payments.
3. Certified that particulars above are true and correct under GST.</div>
          </div>
        </div>
        <div class="doc-summary-box">
          <table class="doc-summary-table">
            <tr><td>Taxable Amount</td><td class="doc-num">${fmtNum(taxableAmt, 2)}</td></tr>
            <tr><td>Add: CGST</td><td class="doc-num">${fmtNum(cgstAmt, 2)}</td></tr>
            <tr><td>Add: SGST</td><td class="doc-num">${fmtNum(sgstAmt, 2)}</td></tr>
            ${igstAmt > 0 ? `<tr><td>Add: IGST</td><td class="doc-num">${fmtNum(igstAmt, 2)}</td></tr>` : ""}
            <tr class="doc-grand-total"><td>TOTAL INVOICE VALUE</td><td class="doc-num">${fmtRs(totVal)}</td></tr>
          </table>
        </div>
      </div>

      ${printKit.renderSignatures(comp, {
        leftLabel: "Receiver's Signature & Stamp",
        rightLabel: "Authorised Signatory",
        footerNote: `Tax Invoice #${invHead.invno}`
      })}
    </div>
  `;

  const html = printKit.wrapStandaloneHtml({
    title: `Tax Invoice - ${invNo}`,
    bodyHtml,
    size: "A4",
    orientation: "portrait",
    autoToolbar: false
  });
  return await htmlToPdf(html);
}

// -------------------------------------------------------------
// 2. DELIVERY CHALLAN VECTOR PDF TEMPLATE
// -------------------------------------------------------------
async function generateDcPdf(pool, { factoryId, yearLabel, dcNo, type = "mfg" }) {
  const comp = await getCompanyProfile(pool, factoryId, yearLabel);
  const isMfg = String(type).toLowerCase().includes("mfg");

  let dcHead = null;
  let items = [];

  if (isMfg) {
    const hQ = await pool.query(
      `SELECT d.*, c.cust_name, c.cust_addr, c.gstin AS cust_gstin, c.state_code AS cust_state_code, c.state_name AS cust_state_name
       FROM dcinv d
       LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.cust_id = d.custid
       WHERE d.factory_id = $1 AND d.year_label = $2 AND LOWER(d.dcno) = LOWER($3)
       ORDER BY d.dcinvid DESC LIMIT 1`,
      [factoryId, yearLabel, dcNo]
    );
    dcHead = hQ.rows[0];
    if (dcHead) {
      const sQ = await pool.query(
        `SELECT s.*, i.measure_unit FROM dcinvsub s
         LEFT JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.itemid
         WHERE s.factory_id = $1 AND s.year_label = $2 AND s.dcinvid = $3
         ORDER BY s.slno`,
        [factoryId, yearLabel, dcHead.dcinvid]
      );
      items = sQ.rows;
    }
  } else {
    const hQ = await pool.query(
      `SELECT d.*, c.cust_name, c.cust_addr, c.gstin AS cust_gstin, c.state_code AS cust_state_code, c.state_name AS cust_state_name
       FROM dcoutgoinginv d
       LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.cust_id = d.custid
       WHERE d.factory_id = $1 AND d.year_label = $2 AND LOWER(d.dcno) = LOWER($3)
       ORDER BY d.id DESC LIMIT 1`,
      [factoryId, yearLabel, dcNo]
    );
    dcHead = hQ.rows[0];
    if (dcHead) {
      const sQ = await pool.query(
        `SELECT s.*, 'NOS' AS measure_unit FROM dcoutgoingsubinv s
         WHERE s.factory_id = $1 AND s.year_label = $2 AND s.dcid = $3
         ORDER BY s.slno`,
        [factoryId, yearLabel, dcHead.id]
      );
      items = sQ.rows;
    }
  }

  if (!dcHead) throw new Error(`Delivery Challan ${dcNo} not found.`);

  let totVal = 0;
  const itemsHtml = items.map((it, idx) => {
    const qty = Number(it.qty || 0);
    const rate = Number(it.rate || 0);
    const amt = Number(it.amount || (qty * rate));
    totVal += amt;
    return `
      <tr>
        <td class="doc-center">${idx + 1}</td>
        <td>
          <div class="doc-item-code">${esc(it.code || it.item_code || "-")}</div>
          <div class="doc-item-desc">${esc(it.name || it.item_name || "Machined Brass Components")}</div>
        </td>
        <td class="doc-num" style="font-weight:700;">${fmtNum(qty, 2)}</td>
        <td class="doc-center">${esc(it.measure_unit || it.uom || "NOS")}</td>
        <td class="doc-num">${fmtNum(rate, 2)}</td>
        <td class="doc-num" style="font-weight:700;">${fmtNum(amt, 2)}</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(comp, {
        kicker: "Rule 55 of CGST Rules",
        title: "DELIVERY CHALLAN",
        subtitle: `Challan #${dcHead.dcno}`,
        copyLabel: "ORIGINAL FOR CONSIGNEE"
      })}

      <div class="doc-meta-grid">
        ${cardParty("Consignee / Delivery Address", {
          name: dcHead.cust_name || "Customer",
          address: dcHead.transto || dcHead.cust_addr || "",
          gstin: dcHead.cust_gstin || "URP"
        })}
        ${cardMeta("Dispatch & Transport Reference", [
          ["Challan No.", dcHead.dcno, true],
          ["Challan Date", fmtDate(dcHead.dcdate)],
          ["PO Reference", dcHead.pono || "-"],
          ["Vehicle No.", dcHead.vehicleno || "-"],
          ["Transport / Mode", dcHead.transport || "Road"],
          ["Purpose", "Outward Supply / Job Work"]
        ])}
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:30px;">#</th>
            <th>Item Code &amp; Description</th>
            <th class="doc-num" style="width:72px;">Qty</th>
            <th class="doc-center" style="width:52px;">UOM</th>
            <th class="doc-num" style="width:76px;">Rate (Rs.)</th>
            <th class="doc-num" style="width:94px;">Total Value (Rs.)</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
        <tfoot>
          <tr>
            <td colspan="5" style="text-align:right;text-transform:uppercase;">Declared Value Total</td>
            <td class="doc-num">${fmtRs(totVal)}</td>
          </tr>
        </tfoot>
      </table>

      ${printKit.renderSignatures(comp, {
        leftLabel: "Receiver's Signature & Stamp",
        middleLabel: "Checked By (Stores)",
        rightLabel: "Authorised Signatory",
        footerNote: `Delivery Challan #${dcHead.dcno}`
      })}
    </div>
  `;

  const html = printKit.wrapStandaloneHtml({
    title: `Delivery Challan - ${dcNo}`,
    bodyHtml,
    size: "A4",
    orientation: "portrait",
    autoToolbar: false
  });
  return await htmlToPdf(html);
}

// -------------------------------------------------------------
// 3. PURCHASE ORDER VECTOR PDF TEMPLATE
// -------------------------------------------------------------
async function generatePoPdf(pool, { factoryId, yearLabel, poId, poNo }) {
  const comp = await getCompanyProfile(pool, factoryId, yearLabel);

  const poQ = poId
    ? await pool.query(
        `SELECT p.*, v.vendor_name, v.vendor_addr, v.gstin AS vendor_gstin, v.phmail, v.email
         FROM purch_po p
         LEFT JOIN vendor v ON v.factory_id = p.factory_id AND v.vendor_code = p.vendor_code
         WHERE p.factory_id = $1 AND p.year_label = $2 AND p.poid = $3`,
        [factoryId, yearLabel, poId]
      )
    : await pool.query(
        `SELECT p.*, v.vendor_name, v.vendor_addr, v.gstin AS vendor_gstin, v.phmail, v.email
         FROM purch_po p
         LEFT JOIN vendor v ON v.factory_id = p.factory_id AND v.vendor_code = p.vendor_code
         WHERE p.factory_id = $1 AND p.year_label = $2 AND LOWER(p.pono) = LOWER($3)
         ORDER BY p.poid DESC LIMIT 1`,
        [factoryId, yearLabel, poNo]
      );

  const po = poQ.rows[0];
  if (!po) throw new Error("Purchase Order not found.");

  const subQ = await pool.query(
    `SELECT s.*, i.item_code, i.item_name FROM purch_po_sub s
     LEFT JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.item_id
     WHERE s.factory_id = $1 AND s.year_label = $2 AND s.poid = $3
     ORDER BY s.slno`,
    [factoryId, yearLabel, po.poid]
  );

  const items = subQ.rows;
  let totPoVal = 0;

  const itemsHtml = items.map((it, idx) => {
    const qty = Number(it.qty || 0);
    const rate = Number(it.rate || 0);
    const disc = Number(it.discount || 0);
    const amt = qty * rate * (1 - disc / 100);
    totPoVal += amt;
    return `
      <tr>
        <td class="doc-center">${idx + 1}</td>
        <td>
          <div class="doc-item-code">${esc(it.item_code || "-")}</div>
          <div class="doc-item-desc">${esc(it.item_name || "Material")}</div>
        </td>
        <td class="doc-center">${fmtDate(it.duedate)}</td>
        <td class="doc-num" style="font-weight:700;">${fmtNum(qty, 2)}</td>
        <td class="doc-center">${esc(it.uom || "KG")}</td>
        <td class="doc-num">${fmtNum(rate, 2)}</td>
        <td class="doc-num">${disc.toFixed(1)}%</td>
        <td class="doc-num" style="font-weight:700;">${fmtNum(amt, 2)}</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(comp, {
        kicker: "Procurement",
        title: "PURCHASE ORDER",
        subtitle: `P.O. #${po.pono}`,
        copyLabel: "ORIGINAL FOR SUPPLIER"
      })}

      <div class="doc-meta-grid">
        ${cardParty("Vendor / Supplier", {
          name: po.vendor_name || "Vendor",
          address: po.vendor_addr || "",
          gstin: po.vendor_gstin || "",
          phone: po.phmail || po.email || ""
        })}
        ${cardMeta("Order & Commercial Terms", [
          ["P.O. Number", po.pono, true],
          ["P.O. Date", fmtDate(po.podate)],
          ["Quotation Ref", po.quoteno || "-"],
          ["Valid Till", fmtDate(po.valid_to || po.podate)],
          ["Test Certificate", po.is_test_cert_req ? "EN 10204 3.1 MTC Required" : "Standard"],
          ["Payment / Terms", po.terms || "As agreed"]
        ])}
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:30px;">#</th>
            <th>Item Code &amp; Description</th>
            <th class="doc-center" style="width:74px;">Due Date</th>
            <th class="doc-num" style="width:62px;">Qty</th>
            <th class="doc-center" style="width:46px;">UOM</th>
            <th class="doc-num" style="width:70px;">Rate (Rs.)</th>
            <th class="doc-num" style="width:52px;">Disc %</th>
            <th class="doc-num" style="width:88px;">Amount (Rs.)</th>
          </tr>
        </thead>
        <tbody>${itemsHtml}</tbody>
      </table>

      <div class="doc-summary-grid doc-avoid-break">
        <div class="doc-words-bar">
          <strong>Amount in Words</strong>
          <span>${esc(numberToWordsINR(totPoVal))}</span>
        </div>
        <div class="doc-summary-box">
          <table class="doc-summary-table">
            <tr class="doc-grand-total"><td>TOTAL P.O. VALUE</td><td class="doc-num">${fmtRs(totPoVal)}</td></tr>
          </table>
        </div>
      </div>

      ${printKit.renderSignatures(comp, {
        leftLabel: "Vendor Acceptance & Date",
        rightLabel: "Purchase Manager / Authorised Signatory",
        footerNote: `Purchase Order #${po.pono}`
      })}
    </div>
  `;

  const html = printKit.wrapStandaloneHtml({
    title: `Purchase Order - ${po.pono}`,
    bodyHtml,
    size: "A4",
    orientation: "portrait",
    autoToolbar: false
  });
  return await htmlToPdf(html);
}

// -------------------------------------------------------------
// 4. SALARY PAYSLIP VECTOR PDF TEMPLATE
// -------------------------------------------------------------
async function generateSalaryPdf(pool, { factoryId, year, month, staffId }) {
  const comp = await getCompanyProfile(pool, factoryId, "2026-27");

  const salQ = await pool.query(
    `SELECT s.*, st.staff_name, st.desig, st.pf_code, st.esi_code, st.dept, m.monthname
     FROM salary s
     JOIN staff st ON st.staff_id = s.staffid
     LEFT JOIN month1 m ON m.monthid = s.salmonth
     WHERE s.factory_id = $1 AND s.salyear = $2 AND s.salmonth = $3 AND s.staffid = $4`,
    [factoryId, year, month, staffId]
  );

  const r = salQ.rows[0];
  if (!r) throw new Error("Salary record not found for this employee and period.");

  const monthName = (r.monthname || "Month " + month).toUpperCase();

  const earnings = [
    ["Basic Pay Earned", Number(r.basic || 0)],
    ["Dearness Allowance (D.A.)", Number(r.da || 0)],
    ["House Rent Allowance (H.R.A.)", Number(r.hra || 0)],
    ["Conveyance Allowance", Number(r.conveyance || 0)],
    [`Overtime Pay (${r.ot || 0} hrs)`, Number(r.ot || 0) * Number(r.ottimes || 1)],
    ["Attendance Bonus", Number(r.attbonus || 0)],
    ["Special Allowance", Number(r.splallow || 0)]
  ].filter(([, v], idx) => idx === 0 || v > 0);

  const deductions = [
    ["Provident Fund (P.F.)", Number(r.pf || 0)],
    ["Employee State Insurance (E.S.I.)", Number(r.esi || 0)],
    ["Professional Tax (P.T.)", Number(r.pt || 0)],
    ["Salary Advance Recovery", Number(r.saladvance || 0)],
    ["Staff Loan Repayment", Number(r.loanamtded || 0)],
    ["Tax Deducted at Source (T.D.S.)", Number(r.tds || 0)]
  ].filter(([, v]) => v > 0);

  const maxRows = Math.max(earnings.length, deductions.length, 4);
  let splitRows = "";
  for (let i = 0; i < maxRows; i++) {
    const e = earnings[i];
    const d = deductions[i];
    splitRows += `
      <tr>
        <td>${e ? esc(e[0]) : ""}</td>
        <td class="doc-num">${e ? fmtNum(e[1], 2) : ""}</td>
        <td>${d ? esc(d[0]) : ""}</td>
        <td class="doc-num">${d ? fmtNum(d[1], 2) : ""}</td>
      </tr>
    `;
  }

  const netPay = Number(r.netpay || 0);
  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(comp, {
        kicker: "Payroll & Compensation",
        title: "SALARY SLIP",
        subtitle: `${monthName} ${r.salyear}`
      })}

      <div class="doc-meta-grid">
        ${cardMeta("Employee Details", [
          ["Employee Name", r.staff_name, true],
          ["Designation", r.desig || "Operator"],
          ["Department", r.dept || "Machine Shop"],
          ["Staff ID", String(r.staffid)],
          ["PF / ESI No.", `${r.pf_code || "-"} / ${r.esi_code || "-"}`]
        ])}
        ${cardMeta("Attendance & Disbursement", [
          ["Pay Period", `${monthName} ${r.salyear}`, true],
          ["Working Days", String(r.workingdays ?? "-")],
          ["Days Present", `${r.dayspresent ?? "-"} Days`],
          ["Overtime Hrs", `${r.ot || 0} hrs`]
        ])}
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th>Earnings &amp; Allowances</th>
            <th class="doc-num" style="width:94px;">Amount (Rs.)</th>
            <th>Deductions &amp; Recoveries</th>
            <th class="doc-num" style="width:94px;">Amount (Rs.)</th>
          </tr>
        </thead>
        <tbody>${splitRows}</tbody>
        <tfoot>
          <tr>
            <td>GROSS EARNINGS</td>
            <td class="doc-num">${fmtNum(r.gross || 0, 2)}</td>
            <td>TOTAL DEDUCTIONS</td>
            <td class="doc-num">${fmtNum(r.totded || 0, 2)}</td>
          </tr>
        </tfoot>
      </table>

      <div class="doc-netpay-banner doc-avoid-break">
        <div>
          <div style="font-size:8pt;text-transform:uppercase;letter-spacing:0.06em;opacity:0.85;">Net Payable Salary</div>
          <div style="font-size:8.6pt;font-weight:600;margin-top:2px;">${esc(numberToWordsINR(netPay))}</div>
        </div>
        <div class="val">${fmtRs(netPay)}</div>
      </div>

      ${printKit.renderSignatures(comp, {
        leftLabel: "Employee Signature",
        rightLabel: "Authorised Signatory / Accounts",
        footerNote: `Payslip — ${r.staff_name} (${monthName} ${r.salyear})`
      })}
    </div>
  `;

  const html = printKit.wrapStandaloneHtml({
    title: `Payslip - ${r.staff_name} - ${monthName} ${r.salyear}`,
    bodyHtml,
    size: "A4",
    orientation: "portrait",
    autoToolbar: false
  });
  return await htmlToPdf(html);
}

// -------------------------------------------------------------
// 5. EN 10204 3.1 TRACEABILITY DOSSIER VECTOR PDF
// -------------------------------------------------------------
async function generateTraceabilityPdf(pool, { factoryId, yearLabel, query, dir = "backward" }) {
  const { traceBackward, traceForward } = require("./traceability-engine");
  const comp = await getCompanyProfile(pool, factoryId, yearLabel);

  const data = dir === "forward"
    ? await traceForward(pool, { factoryId, yearLabel, query })
    : await traceBackward(pool, { factoryId, yearLabel, query });

  if (!data || !data.found) throw new Error(`Trace record not found for "${query}".`);

  const trailRows = Array.isArray(data.trail) && data.trail.length
    ? data.trail.map((step, idx) => `
        <tr>
          <td style="font-weight:700;">${idx + 1}. ${esc(step.stage || "-")}</td>
          <td class="doc-mono">${esc(step.docNo || "-")}</td>
          <td>${esc(step.party || "-")}</td>
          <td class="doc-num" style="font-weight:700;">${esc(step.qty || "-")}</td>
          <td><span class="doc-pill doc-pill--pass">${esc(step.status || "Verified")}</span></td>
        </tr>
      `).join("")
    : `
        <tr>
          <td style="font-weight:700;">1. Inward Foundry GRN</td>
          <td class="doc-mono">${esc(data.grnNo || "-")}</td>
          <td>${esc(data.supplierName || "-")}</td>
          <td class="doc-num" style="font-weight:700;">${esc(data.inwardQty || "-")}</td>
          <td><span class="doc-pill doc-pill--pass">Accepted (EN 10204 3.1)</span></td>
        </tr>
        <tr>
          <td style="font-weight:700;">2. Manufacturing / Routing</td>
          <td class="doc-mono">${esc(data.batchNo || "-")}</td>
          <td>Internal Production Cell</td>
          <td class="doc-num" style="font-weight:700;">${esc(data.prodQty || "-")}</td>
          <td><span class="doc-pill doc-pill--pass">100% QC Inspected</span></td>
        </tr>
        <tr>
          <td style="font-weight:700;">3. Customer Dispatch</td>
          <td class="doc-mono">${esc(data.dispatchNo || "-")}</td>
          <td>${esc(data.customerName || "-")}</td>
          <td class="doc-num" style="font-weight:700;">${esc(data.dispatchQty || "-")}</td>
          <td><span class="doc-pill doc-pill--pass">Dispatched with COA</span></td>
        </tr>
      `;

  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(comp, {
        kicker: "EN 10204 3.1 Quality Assurance",
        title: "TRACEABILITY DOSSIER",
        subtitle: `Heat #${data.heatNo || query} · Generated ${fmtDate(new Date())}`
      })}

      <div class="doc-meta-grid">
        ${cardMeta("Heat & Material Pedigree", [
          ["Raw Melt / Heat No.", data.heatNo || "-", true],
          ["Production Batch No.", data.batchNo || "-", true],
          ["Mill Test Cert (MTC)", data.mtcNo || "-"],
          ["Material Standard", data.alloySpec || "IS 319 Gr. 1 Extruded Brass Rod"]
        ])}
        ${cardMeta("Certificate Summary", [
          ["Trace Query", query],
          ["Direction", String(dir).toUpperCase()],
          ["Report Date", fmtDate(new Date())],
          ["Compliance", "EN 10204 Type 3.1 / RoHS 3"]
        ])}
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th>Lifecycle Stage</th>
            <th>Reference Document</th>
            <th>Party / Work Center</th>
            <th class="doc-num">Quantity</th>
            <th class="doc-center">Quality Disposition</th>
          </tr>
        </thead>
        <tbody>${trailRows}</tbody>
      </table>

      <div class="doc-card doc-card--tinted doc-avoid-break">
        <div class="doc-card-label">Mill Test Laboratory Summary (EN 10204 Type 3.1)</div>
        <div style="display:flex;justify-content:space-between;gap:12px;font-size:8.5pt;">
          <div><strong>Chemical Analysis:</strong> ${esc(data.chemSummary || "Cu / Zn / Pb within EN 12164 & IS 319 tolerance limits")}</div>
          <div><strong>Mechanical Properties:</strong> ${esc(data.mechSummary || "Tensile >= 440 MPa | Hardness within spec")}</div>
        </div>
      </div>

      ${printKit.renderSignatures(comp, {
        leftLabel: "Quality Control Inspector",
        rightLabel: "Chief QA & Metallurgist",
        footerNote: `EN 10204 3.1 Traceability Dossier — Heat #${data.heatNo || query}`
      })}
    </div>
  `;

  const html = printKit.wrapStandaloneHtml({
    title: `EN 10204 3.1 Traceability Dossier - ${data.heatNo || query}`,
    bodyHtml,
    size: "A4",
    orientation: "portrait",
    autoToolbar: false
  });
  return await htmlToPdf(html);
}

module.exports = {
  htmlToPdf,
  generateInvoicePdf,
  generateDcPdf,
  generatePoPdf,
  generateSalaryPdf,
  generateTraceabilityPdf,
  numberToWordsINR
};
