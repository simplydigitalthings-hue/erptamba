"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const printKit = require("../print-kit");
const printTemplates = require("../print-templates");

const sampleCompany = {
  factoryId: 1,
  yearLabel: "2026-27",
  name: "Tamba Precision Brass Works",
  addressLines: ["Plot 45, GIDC Phase II, Dared", "Jamnagar - 361004, Gujarat"],
  shortAddress: "Plot 45, GIDC Phase II, Dared, Jamnagar",
  gstin: "24AABCT1234F1Z5",
  pan: "AABCT1234F",
  stateName: "Gujarat",
  stateCode: "24",
  phone: "+91 288 2560000",
  email: "accounts@tambahq.in",
  authorisedSign: "Managing Director",
  logoData: "",
  bankName: "HDFC Bank Ltd",
  bankAcNo: "50200012345678",
  bankIfsc: "HDFC0000123",
  bankBranch: "Udyognagar, Jamnagar"
};

test("PrintKit Core Utilities: Escaping, Words, Masthead, Optional Bank & Standalone Wrapper", () => {
  assert.equal(printKit.esc('<script>"&\''), "&lt;script&gt;&quot;&amp;&#39;");
  assert.equal(printKit.numberToWordsINR(1240.5), "Rupees One Thousand Two Hundred Forty and Fifty Paise Only");
  assert.equal(printKit.numberToWordsINR(12), "Rupees Twelve Only");

  const headerNoLogo = printKit.renderMasthead(sampleCompany, {
    kicker: "CGST Rule 46",
    title: "TAX INVOICE",
    subtitle: "INV-2627-001",
    copyLabel: "ORIGINAL FOR RECIPIENT"
  });
  assert.ok(headerNoLogo.includes("doc-monogram"), "Should fall back to monogram when logoData is empty");
  assert.ok(headerNoLogo.includes("24AABCT1234F1Z5"), "Masthead must render GSTIN");
  assert.ok(headerNoLogo.includes("HDFC") === false, "Masthead should not contain bank info");

  const headerWithLogo = printKit.renderMasthead({
    ...sampleCompany,
    logoData: "data:image/png;base64,iVBORw0KGgo="
  }, { title: "PURCHASE ORDER" });
  assert.ok(headerWithLogo.includes("doc-logo-box"), "Should render uploaded logo when logoData present");

  const bankVisible = printKit.renderBankBox(sampleCompany);
  assert.ok(bankVisible.includes("50200012345678"), "Bank box must render configured account number");
  assert.equal(printKit.renderBankBox({ name: "No Bank Co" }), "", "Bank box must be omitted cleanly when blank");

  const thermalDoc = printKit.wrapStandaloneHtml({
    title: "Cheque Test",
    bodyHtml: "<div>LEAF</div>",
    size: "200mm 90mm",
    isThermal: true
  });
  assert.ok(thermalDoc.includes('data-print-size="thermal"'), "Thermal documents must expose thermal Print Studio tag");
  assert.ok(thermalDoc.includes("@page { size: 200mm 90mm;"), "Thermal CSS @page must keep exact physical mm");
});

test("Server Print Templates: All Representative Document Categories Render Clean Executive Editorial HTML", () => {
  const payslip = printTemplates.renderSalaryPayslip(sampleCompany, {
    staff_name: "Ramesh Kumar",
    desig: "CNC Setter",
    dept: "Turning",
    monthname: "November",
    salyear: 2026,
    saldate: "2026-11-30",
    workingdays: 26,
    dayspresent: 25,
    basic: 22000,
    hra: 4000,
    pf: 1800,
    gross: 26000,
    totded: 1800,
    netpay: 24200
  });
  assert.ok(payslip.includes("SALARY SLIP") && payslip.includes("Ramesh Kumar") && !payslip.includes("undefined"));

  const salReg = printTemplates.renderSalaryRegister(sampleCompany, {
    monthName: "November",
    year: 2026,
    rows: [{ staff_name: "Ramesh", desig: "Operator", basic: 18000, da: 0, hra: 0, otamt: 0, attbonus: 0, splallow: 0, gross: 18000, pf: 1200, esi: 150, pt: 200, tds: 0, saladvance: 0, loanamtded: 0, totded: 1550, netpay: 16450 }]
  });
  assert.ok(salReg.includes('data-print-orientation="landscape"'), "Salary Register must default to A4 Landscape");

  const att = printTemplates.renderAttendanceRegister(sampleCompany, {
    monthName: "November",
    year: 2026,
    daysInMonth: 30,
    holStr: "2,9",
    staffRows: [{ staff_id: 1, staff_name: "Ramesh" }],
    attMap: new Map([["1", new Map([[1, { pres: true, ot: 2 }]])]])
  });
  assert.ok(att.includes('data-print-orientation="landscape"'), "Attendance Register must default to A4 Landscape");

  const payVouch = printTemplates.renderPaymentVoucher(sampleCompany, {
    paymentNo: 105,
    paymentDate: "2026-11-30",
    payTo: "Mahalaxmi Extrusion",
    expenseType: "Raw Material",
    isBank: true,
    bankName: "HDFC Bank",
    chNo: "445512",
    chDate: "2026-11-30",
    amount: 54000
  });
  assert.ok(payVouch.includes('data-print-size="A5"') && payVouch.includes('data-print-orientation="landscape"'), "Payment Voucher must use A5 Landscape");

  const rcptVouch = printTemplates.renderReceiptVoucher(sampleCompany, {
    receiptNo: 208,
    receiptDate: "2026-11-30",
    receivedFrom: "Schneider India",
    incomeType: "Sales Invoice",
    isBank: false,
    amount: 75000
  });
  assert.ok(rcptVouch.includes('data-print-size="A5"') && rcptVouch.includes("RECEIPT VOUCHER"));

  const cheque = printTemplates.renderChequeLeaf(sampleCompany, {
    paymentNo: 105,
    chNo: "445512",
    chDate: "2026-11-30",
    payTo: "Mahalaxmi Extrusion",
    amount: 54000
  });
  assert.ok(cheque.includes('data-print-size="thermal"') && cheque.includes("A/C PAYEE ONLY"));

  const stockPos = printTemplates.renderStockPosition(sampleCompany, {
    storeLabel: "Main Raw Material Store",
    catLabel: "All",
    todayStr: "30/11/2026",
    rows: [{ code: "RM-IS319", name: "Brass Rod 19mm Hex", qty: "250.00", value: 130000, rol: "50", unit: "KG", toOrder: 0, rack: "A1" }],
    totVal: 130000
  });
  assert.ok(stockPos.includes('data-print-orientation="landscape"') && stockPos.includes("RM-IS319"));

  const subInv = printTemplates.renderSubconInvoice(sampleCompany, {
    inv: { invNo: "SCI-09", invDate: "2026-11-30", recDate: "2026-11-30", suppName: "Balaji Plating", totVal: 11800, packForwd: 0, vat: 0, servTax: 0, otherCharges: 0 },
    lines: [{ dcNo: "SD-12", itemCode: "B1-VLV", itemName: "Valve Body", measureUnit: "NOS", accpQty: 1000, rate: 10, discount: 0, amount: 10000 }],
    totals: { basicAmount: 10000, gstRate: 18, cgstVal: 900, sgstVal: 900, totGst: 1800 },
    dcNumbers: "SD-12"
  });
  assert.ok(subInv.includes("SUB-CONTRACT INVOICE") && subInv.includes("Balaji Plating"));

  const poHtml = printTemplates.renderPurchaseOrder(sampleCompany, {
    prefix: "PO",
    note: { no: "42/26-27", date: "2026-11-30", purchVal: 25000, lines: [{ code: "BR-19", name: "Brass Rod", uom: "KG", qty: 50, rate: 500, discount: 0, amount: 25000 }] },
    vendor: { vendor_name: "Mahalaxmi Extrusion", gstin: "24AABCM1234F1Z2" }
  });
  assert.ok(poHtml.includes("PURCHASE ORDER") && poHtml.includes("PO 42/26-27"));

  const inspHtml = printTemplates.renderInspectionReport(sampleCompany, {
    title: "INCOMING QUALITY INSPECTION",
    kicker: "QC Check",
    subtitle: "INS-09",
    leftMeta: ["Vendor Details", [["Vendor", "Mahalaxmi"]]],
    rightMeta: ["Inspection Info", [["Report No.", "INS-09"]]],
    colHeaders: ["Sl", "Dimension", "Observed", "Result"],
    gridRows: [["1", "OD 19.00mm", "19.01mm", "OK"]],
    remarks: "Lot accepted",
    insBy: "QC Engineer"
  });
  assert.ok(inspHtml.includes("INCOMING QUALITY INSPECTION") && inspHtml.includes("INS-09"));
});

test("PDF Engine & Print Studio Wiring Integrity", () => {
  const pdfEngineSrc = fs.readFileSync(path.join(__dirname, "../pdf-engine.js"), "utf8");
  assert.ok(pdfEngineSrc.includes("getFullCompanyPrintContext"), "pdf-engine.js must use printKit.getFullCompanyPrintContext");
  assert.ok(!pdfEngineSrc.includes("State Bank of India"), "pdf-engine.js must not hardcode fake SBI account details");
  assert.ok(!pdfEngineSrc.includes("factory.address"), "pdf-engine.js must not query non-existent factory.address column");

  const serverSrc = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  assert.ok(serverSrc.includes("/api/export/pdf-preview"), "server.js must expose POST /api/export/pdf-preview");
  assert.ok(serverSrc.includes("print_logo_data"), "server.js must support print_logo_data field");

  const indexHtml = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
  assert.ok(indexHtml.includes('/print-theme.css?v='), "index.html must load print-theme.css");
  assert.ok(indexHtml.includes('id="print-preview-paper"'), "Print Studio must include paper size/orientation selector");
  assert.ok(indexHtml.includes('id="print-preview-copy"'), "Print Studio must include copy badge selector");
  assert.ok(indexHtml.includes('value="ALL_3"'), "Print Studio copy selector must include All 3 Copies option");
  assert.ok(indexHtml.includes('id="print-preview-btn-pdf"'), "Print Studio must include Download PDF action");
  assert.ok(indexHtml.includes('id="company-logo-input"'), "Company setup must include print logo uploader");
  assert.ok(indexHtml.includes('id="company-bank-name"'), "Company setup must include bank details inputs");

  const printThemeCss = fs.readFileSync(path.join(__dirname, "../public/print-theme.css"), "utf8");
  assert.ok(printThemeCss.includes("minmax(0, 1fr) minmax(0, 1fr)"), "3-column metadata grid must constrain tracks with minmax(0, ...)");
  assert.ok(printThemeCss.includes("overflow-wrap: anywhere"), "Metadata values must wrap long strings without horizontal overflow");
  assert.ok(printThemeCss.includes("white-space: normal !important;"), "Print stylesheet must override modern-theme.css nowrap !important");
  assert.ok(printThemeCss.includes(".doc-copy-page"), "Print stylesheet must define multi-copy page breaks");

  const printJs = fs.readFileSync(path.join(__dirname, "../public/print.js"), "utf8");
  assert.ok(printJs.includes("window.PrintKit"), "public/print.js must export window.PrintKit");
  assert.ok(printJs.includes("window.openServerPrintPreview"), "public/print.js must export window.openServerPrintPreview");
  assert.ok(printJs.includes("buildCopyAwareHtml") && printJs.includes("ALL_3_COPIES"), "public/print.js must render All 3 Copies mode");

  // Ensure legacy raw window.open('/api/print?...') in standard UI modules are wrapped cleanly with openServerPrintPreview
  const publicDir = path.join(__dirname, "../public");
  const checkedModules = [
    "assm.js", "attendance.js", "esti.js", "gauge.js", "inspection-in.js",
    "inspection-inde.js", "inspection-random.js", "inspection-sc.js", "issue.js",
    "ist.js", "iwo.js", "payments.js", "receipts.js", "recipe.js", "salary.js",
    "schd.js", "scngen.js", "spectro.js", "staff-loan.js", "stock.js",
    "subcon-dc-in.js", "subcon-invoice.js", "subcon-scn.js", "tool.js", "traveler.js"
  ];
  for (const mod of checkedModules) {
    const code = fs.readFileSync(path.join(publicDir, mod), "utf8");
    assert.ok(code.includes("openServerPrintPreview"), `${mod} must route server prints via openServerPrintPreview`);
  }

  // Regression checks: GRN bundle quantities (dnQty/qty/rejQty), DC note.lines + cust.addr, and &fy= cross-year print
  const grnHtml = printTemplates.renderGrn(sampleCompany, {
    note: { purchId: 3, grnDateTime: "2001-11-28", dcNo: "28" },
    vendor: { name: "MAHALAXMI EXTRUSION" },
    lines: [{ itemCode: "15", itemName: "15.00 R Rod", uom: "NOS", dnQty: 120, qty: 115, rejQty: 5 }]
  });
  assert.ok(grnHtml.includes("120.00") && grnHtml.includes("115.00") && grnHtml.includes("5.00"), "renderGrn must render dnQty, qty, and rejQty from grnBundle lines");

  const scnHtml = printTemplates.renderScnPurch(sampleCompany, {
    note: { scnPurchId: 4, scnPurchDate: "2026-11-30", purchId: 4, grnDate: "2026-11-30", vendorName: "MAHALAXMI EXTRUSION", dcNo: "1425", dcDate: "2026-11-30" },
    lines: [{ itemCode: "BBI-01", itemName: "1254", uom: "NOS", qtyAccp: 250, remarks: "OK" }]
  });
  assert.ok(scnHtml.includes("250.00"), "renderScnPurch must render qtyAccp from scnpurchBundle lines");

  const dcHtml = printTemplates.renderDeliveryChallan(sampleCompany, {
    note: { dcNo: "1", dcDate: "2026-11-15", poNo: "154" },
    cust: { name: "GHANSHYAM INDUSTRIES", address: "Plot 3239/B, Jamnagar" },
    lines: [{ code: "BBI-01", name: "Brass Pin", qty: 500, remarks: "Urgent" }]
  });
  assert.ok(dcHtml.includes("BBI-01") && dcHtml.includes("500.00") && dcHtml.includes("Plot 3239/B, Jamnagar"), "renderDeliveryChallan must render line items and customer address");

  assert.ok(serverSrc.includes("lines: note.lines || bundle.lines || []"), "server.js DC print handler must read note.lines");
  assert.ok(serverSrc.includes('url.searchParams.get("fy")'), "server.js handlePrintRoute must honor ?fy= for cross-FY printing");
  assert.ok(serverSrc.includes("&fy=${encodeURIComponent("), "server.js handleDocRegister must include &fy= in printUrl");
});
