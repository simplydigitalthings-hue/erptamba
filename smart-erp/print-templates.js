"use strict";

const {
  esc,
  fmtNum,
  fmtRs,
  fmtDate,
  numberToWordsINR,
  renderMasthead,
  renderKvRows,
  renderBankBox,
  renderSignatures,
  wrapStandaloneHtml
} = require("./print-kit");

function cardParty(label, party = {}) {
  const meta = [];
  if (party.gstin) meta.push(["GSTIN", party.gstin]);
  if (party.code) meta.push(["Code", party.code]);
  if (party.attn) meta.push(["Kind Attn", party.attn]);
  if (party.phone) meta.push(["Contact", party.phone]);
  return `
    <div class="doc-card">
      <div class="doc-card-label">${esc(label)}</div>
      <div class="doc-party-name">${esc(party.name || "-")}</div>
      ${party.address ? `<div class="doc-party-addr">${esc(party.address)}</div>` : ""}
      ${meta.length ? `<table class="doc-kv-table" style="margin-top:4px;">${renderKvRows(meta)}</table>` : ""}
    </div>
  `;
}

function cardMeta(label, pairs) {
  return `
    <div class="doc-card doc-card--tinted">
      <div class="doc-card-label">${esc(label)}</div>
      <table class="doc-kv-table">${renderKvRows(pairs)}</table>
    </div>
  `;
}

function renderSalaryPayslip(company, r) {
  const earnings = [
    ["Basic Pay Earned", Number(r.basic || 0)],
    ["Dearness Allowance (D.A.)", Number(r.da || 0)],
    ["House Rent Allowance (H.R.A.)", Number(r.hra || 0)],
    ["Conveyance Allowance", Number(r.conveyance || 0)],
    ["Medical Allowance", Number(r.medicalallow || 0)],
    ["Attendance Bonus", Number(r.attbonus || 0)],
    [`Overtime Pay (${r.ot || 0} hrs)`, Number(r.ot || 0) * Number(r.ottimes || 1)],
    ["Special Allowance", Number(r.splallow || 0)],
    ["Other Allowances", Number(r.otherallow || 0)],
    ["Misc Earnings", Number(r.miscearning || 0)]
  ].filter(([, v], idx) => idx === 0 || v > 0);

  const deductions = [
    ["Provident Fund (PF)", Number(r.pf || 0)],
    ["E.S.I. Contribution", Number(r.esi || 0)],
    ["Professional Tax (PT)", Number(r.pt || 0)],
    ["Salary Advance", Number(r.saladvance || 0)],
    ["Staff Loan Recovery", Number(r.loanamtded || 0)],
    ["T.D.S. Deductions", Number(r.tds || 0)],
    ["Society Contribution", Number(r.society || 0)],
    ["Group Insurance", Number(r.insurance || 0)],
    ["Fines Deducted", Number(r.fines || 0)],
    ["Damage / Material Loss", Number(r.damageloss || 0)],
    ["Other Deductions", Number(r.otherded || 0)]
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
      ${renderMasthead(company, {
        kicker: "Payroll & Compensation",
        title: "SALARY SLIP",
        subtitle: `${r.monthname || ""} ${r.salyear || ""}`.trim()
      })}
      <div class="doc-meta-grid">
        ${cardMeta("Employee Details", [
          ["Employee Name", r.staff_name, true],
          ["Designation", r.desig || "-"],
          ["Department", r.dept || "Industrial Staff"],
          ["PF Account No.", r.pf_code || "-"],
          ["ESI IP No.", r.esi_code || "-"]
        ])}
        ${cardMeta("Attendance & Disbursement", [
          ["Pay Period", `${r.monthname || ""} ${r.salyear || ""}`.trim(), true],
          ["Payment Date", fmtDate(r.saldate)],
          ["Working Days", r.workingdays ?? "-"],
          ["Days Present", r.dayspresent ?? "-"],
          ["Leave / OT Hrs", `${r.leavedays || 0} Leave / ${r.ot || 0} OT hrs`]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th>Earnings &amp; Allowances</th>
            <th class="doc-num" style="width:92px;">Amount (Rs.)</th>
            <th>Deductions &amp; Recoveries</th>
            <th class="doc-num" style="width:92px;">Amount (Rs.)</th>
          </tr>
        </thead>
        <tbody>${splitRows}</tbody>
        <tfoot>
          <tr>
            <td>Gross Earnings</td>
            <td class="doc-num">${fmtRs(r.gross || 0)}</td>
            <td>Total Deductions</td>
            <td class="doc-num">${fmtRs(r.totded || 0)}</td>
          </tr>
        </tfoot>
      </table>
      <div class="doc-netpay-banner doc-avoid-break">
        <div>
          <div style="font-size:8pt;text-transform:uppercase;letter-spacing:0.06em;opacity:0.85;">Net Salary Payable</div>
          <div style="font-size:8.6pt;margin-top:2px;">${esc(numberToWordsINR(netPay))}</div>
        </div>
        <div class="val">${fmtRs(netPay)}</div>
      </div>
      ${renderSignatures(company, { leftLabel: "Employee Signature", rightLabel: "Authorised Signatory", footerNote: "Confidential Payroll Document — Tamba ERP" })}
    </div>
  `;

  return wrapStandaloneHtml({
    title: `Payslip - ${r.staff_name} (${r.monthname || ""} ${r.salyear || ""})`,
    bodyHtml,
    size: "A4",
    orientation: "portrait"
  });
}

function renderSalaryRegister(company, { monthName, year, rows }) {
  let totGross = 0, totDed = 0, totNet = 0, totPaid = 0;
  const rowsHtml = rows.map((r, idx) => {
    totGross += Number(r.gross || 0);
    totDed += Number(r.totded || 0);
    totNet += Number(r.netpay || 0);
    totPaid += Number(r.paid || 0);
    return `
      <tr>
        <td class="doc-center">${idx + 1}</td>
        <td><strong>${esc(r.staff_name)}</strong>${r.desig ? `<div class="doc-item-meta">${esc(r.desig)}</div>` : ""}</td>
        <td class="doc-center">${r.workingdays}</td>
        <td class="doc-center">${r.dayspresent}</td>
        <td class="doc-num">${fmtNum(r.basic, 2)}</td>
        <td class="doc-num">${fmtNum(r.gross, 2)}</td>
        <td class="doc-num">${fmtNum(r.pf, 2)}</td>
        <td class="doc-num">${fmtNum(r.esi, 2)}</td>
        <td class="doc-num">${fmtNum(r.pt, 2)}</td>
        <td class="doc-num">${fmtNum(r.loanamtded, 2)}</td>
        <td class="doc-num">${fmtNum(r.totded, 2)}</td>
        <td class="doc-num"><strong>${fmtNum(r.netpay, 2)}</strong></td>
        <td class="doc-num">${fmtNum(r.paid, 2)}</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, {
        kicker: "Payroll Register",
        title: "SALARY REGISTER",
        subtitle: `${String(monthName).toUpperCase()} ${year}`
      })}
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:28px;">Sl</th>
            <th>Employee Name</th>
            <th class="doc-center" style="width:42px;">W.Days</th>
            <th class="doc-center" style="width:42px;">P.Days</th>
            <th class="doc-num">Basic</th>
            <th class="doc-num">Gross</th>
            <th class="doc-num">PF</th>
            <th class="doc-num">ESI</th>
            <th class="doc-num">PT</th>
            <th class="doc-num">Loan Ded</th>
            <th class="doc-num">Total Ded</th>
            <th class="doc-num">Net Pay</th>
            <th class="doc-num">Paid</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || `<tr><td colspan="13" class="doc-center">No salary records found for this period</td></tr>`}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="5" class="doc-num">Totals (${rows.length} Employees)</td>
            <td class="doc-num">${fmtRs(totGross)}</td>
            <td colspan="4"></td>
            <td class="doc-num">${fmtRs(totDed)}</td>
            <td class="doc-num">${fmtRs(totNet)}</td>
            <td class="doc-num">${fmtRs(totPaid)}</td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Prepared By (HR / Payroll)", middleLabel: "Checked By (Accounts)", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({
    title: `Salary Register - ${monthName} ${year}`,
    bodyHtml,
    size: "A4",
    orientation: "landscape"
  });
}

function renderStaffLoanStatement(company, { emp, loans, recoveries }) {
  let totalLoanAmt = 0, totalBal = 0;
  const loanRowsHtml = loans.map((l, idx) => {
    totalLoanAmt += Number(l.loanamt || 0);
    totalBal += Number(l.balance || 0);
    return `
      <tr>
        <td class="doc-center"><strong>${l.loanid}</strong></td>
        <td class="doc-center">${idx + 1}</td>
        <td>${esc(l.reason || "-")}</td>
        <td class="doc-num">${fmtNum(l.loanamt, 2)}</td>
        <td class="doc-center">${l.repayperiod || 0} mos</td>
        <td class="doc-center">${esc(l.loandate || "-")}</td>
        <td class="doc-num"><strong>${fmtNum(l.balance, 2)}</strong></td>
      </tr>
    `;
  }).join("");

  let totalDed = 0;
  const recRowsHtml = recoveries.map((r) => {
    totalDed += Number(r.loanamtded || 0);
    return `
      <tr>
        <td class="doc-center">${r.loandedid}</td>
        <td class="doc-center">${esc(r.saldate || "-")}</td>
        <td class="doc-num"><strong>${fmtNum(r.loanamtded, 2)}</strong></td>
        <td class="doc-center">Payroll Deduction</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Employee Advances & Loans", title: "STAFF LOAN STATEMENT", subtitle: emp.staff_name })}
      <div class="doc-meta-grid">
        ${cardMeta("Employee Profile", [
          ["Employee Name", emp.staff_name, true],
          ["Designation", emp.desig || "Staff"],
          ["Department", emp.dept || "-"]
        ])}
        ${cardMeta("Loan Ledger Summary", [
          ["Total Sanctioned", fmtRs(totalLoanAmt)],
          ["Total Recovered", fmtRs(totalDed)],
          ["Outstanding Balance", fmtRs(totalBal), true]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:62px;">Loan No.</th>
            <th class="doc-center" style="width:42px;">Sl</th>
            <th>Purpose / Reason</th>
            <th class="doc-num" style="width:90px;">Loan Amt</th>
            <th class="doc-center" style="width:74px;">Tenure</th>
            <th class="doc-center" style="width:88px;">Issue Date</th>
            <th class="doc-num" style="width:90px;">Balance</th>
          </tr>
        </thead>
        <tbody>${loanRowsHtml || `<tr><td colspan="7" class="doc-center">No loans recorded</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="3" class="doc-num">Total</td>
            <td class="doc-num">${fmtRs(totalLoanAmt)}</td>
            <td colspan="2"></td>
            <td class="doc-num">${fmtRs(totalBal)}</td>
          </tr>
        </tfoot>
      </table>
      ${recoveries.length ? `
        <div class="doc-card-label" style="margin-top:8px;">Recovery History</div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:80px;">Loan No.</th>
              <th class="doc-center" style="width:110px;">Deduction Date</th>
              <th class="doc-num" style="width:110px;">Amount Deducted</th>
              <th class="doc-center">Source</th>
            </tr>
          </thead>
          <tbody>${recRowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="2" class="doc-num">Total Recovered</td>
              <td class="doc-num">${fmtRs(totalDed)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      ` : ""}
      ${renderSignatures(company, { leftLabel: "Employee Acknowledgement", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({
    title: `Staff Loan Statement - ${emp.staff_name}`,
    bodyHtml,
    size: "A4",
    orientation: "portrait"
  });
}

function renderAttendanceRegister(company, { monthName, year, daysInMonth, holStr, staffRows, attMap }) {
  let dayHeads = "";
  for (let d = 1; d <= daysInMonth; d++) {
    const isH = holStr[d - 1] === "1";
    dayHeads += `<th class="doc-center" style="padding:2px 2px !important;${isH ? "background:#fee2e2 !important;color:#991b1b !important;" : ""}">${d}</th>`;
  }
  const rowsHtml = staffRows.map((st, idx) => {
    const att = attMap.get(Number(st.staff_id)) || {};
    const ldetail = att.ldetail || "";
    const otArr = (att.otdetail || "").split(",").map((v) => Number(v) || 0);
    let pCnt = 0, lCnt = 0, aCnt = 0, hCnt = 0, totalOt = 0;
    let dayCells = "";
    let otCells = "";
    for (let d = 0; d < daysInMonth; d++) {
      const code = (ldetail[d] || " ").toUpperCase();
      if (code === "P") pCnt += 1;
      else if (code === "M" || code === "N") { pCnt += 0.5; if (code === "M") lCnt += 0.5; else aCnt += 0.5; }
      else if (code === "L") lCnt += 1;
      else if (code === "A") aCnt += 1;
      else if (code === "H") hCnt += 1;
      const otVal = otArr[d] || 0;
      totalOt += otVal;
      const isH = holStr[d] === "1";
      dayCells += `<td class="doc-center" style="padding:2px 2px !important;${isH ? "background:#fef2f2 !important;font-weight:700;" : ""}">${code === " " ? "" : esc(code)}</td>`;
      otCells += `<td class="doc-center" style="padding:1.5px 2px !important;color:#64748b;font-size:7pt;">${otVal > 0 ? otVal : "-"}</td>`;
    }
    return `
      <tr>
        <td class="doc-center">${idx + 1}</td>
        <td class="doc-center">${st.staff_id}</td>
        <td><strong>${esc(st.staff_name)}</strong></td>
        ${dayCells}
        <td class="doc-center"><strong>${pCnt}</strong></td>
        <td class="doc-center">${lCnt}</td>
        <td class="doc-center">${aCnt}</td>
        <td class="doc-center">${hCnt}</td>
        <td class="doc-num"><strong>${totalOt.toFixed(1)}</strong></td>
      </tr>
      <tr>
        <td></td><td></td>
        <td style="color:#64748b;font-size:7pt;font-style:italic;">OT Hrs</td>
        ${otCells}
        <td colspan="4"></td>
        <td class="doc-num" style="color:#64748b;font-size:7pt;">${totalOt.toFixed(1)}</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, {
        kicker: "Time Office & Muster Roll",
        title: "MONTHLY ATTENDANCE REGISTER",
        subtitle: `${String(monthName).toUpperCase()} ${year}`
      })}
      <table class="doc-table" style="font-size:7.6pt;">
        <thead>
          <tr>
            <th class="doc-center" style="width:24px;">Sl</th>
            <th class="doc-center" style="width:36px;">ID</th>
            <th style="min-width:110px;">Employee Name</th>
            ${dayHeads}
            <th class="doc-center" style="width:26px;">P</th>
            <th class="doc-center" style="width:24px;">L</th>
            <th class="doc-center" style="width:24px;">A</th>
            <th class="doc-center" style="width:24px;">H</th>
            <th class="doc-num" style="width:42px;">OT</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="doc-words-bar">
        <strong>Attendance Code Legend</strong>
        P: Present | L: Leave | M: Half Day Leave | A: Absent | N: Half Day Absent | H: Holiday
      </div>
      ${renderSignatures(company, { leftLabel: "Time Keeper", rightLabel: "HR / Factory Manager" })}
    </div>
  `;
  return wrapStandaloneHtml({
    title: `Attendance Register - ${monthName} ${year}`,
    bodyHtml,
    size: "A4",
    orientation: "landscape"
  });
}

function renderSubconDcIn(company, rec) {
  const rows = (rec.lines || []).map((l, idx) => `
    <tr>
      <td class="doc-center">${l.slNo || (idx + 1)}</td>
      <td><div class="doc-item-code">${esc(l.code || "")}</div><div class="doc-item-desc">${esc(l.name || "")}</div></td>
      <td class="doc-center">${esc(l.measureUnit || "")}</td>
      <td class="doc-num">${fmtNum(l.dnQty, 2)}</td>
      <td class="doc-num"><strong>${fmtNum(l.qty, 2)}</strong></td>
      <td class="doc-num">${Number(l.rejQty || 0) > 0 ? `<span class="doc-pill doc-pill--fail">${fmtNum(l.rejQty, 2)}</span>` : "0.00"}</td>
      <td class="doc-num">${fmtNum(l.rewQty, 2)}</td>
      <td class="doc-num">${fmtNum(l.rate, 2)}</td>
      <td class="doc-num"><strong>${fmtNum(l.amount, 2)}</strong></td>
      <td>${esc(l.dcRowRem || "")}</td>
    </tr>
  `).join("");
  const totDn = (rec.lines || []).reduce((acc, l) => acc + Number(l.dnQty || 0), 0);
  const totRecd = (rec.lines || []).reduce((acc, l) => acc + Number(l.qty || 0), 0);
  const totRej = (rec.lines || []).reduce((acc, l) => acc + Number(l.rejQty || 0), 0);
  const totRew = (rec.lines || []).reduce((acc, l) => acc + Number(l.rewQty || 0), 0);
  const totAmt = (rec.lines || []).reduce((acc, l) => acc + Number(l.amount || 0), 0);

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, { kicker: "Sub-Contract Receipt", title: "SUB-CONTRACT GRN (INWARDS)", subtitle: `GRN #${rec.dcId || ""}`, copyLabel: "STORE COPY" })}
      <div class="doc-meta-grid">
        ${cardParty("Sub-Contractor / Supplier", {
          name: rec.suppName || "-",
          address: rec.suppAddr || "",
          gstin: rec.kstNo || rec.cstNo || ""
        })}
        ${cardMeta("GRN & Reference", [
          ["GRN No.", rec.dcId || "-", true],
          ["GRN Date", fmtDate(rec.grnDate)],
          ["Party DC No.", `${rec.dcNo || "-"} ${rec.dcDate ? "Dt " + fmtDate(rec.dcDate) : ""}`],
          ["Our Outward DC", `${rec.refDcNo || "-"} ${rec.refDcDate ? "Dt " + fmtDate(rec.refDcDate) : ""}`],
          ["Work Order", `${rec.poNo || "-"} ${rec.poDate ? "Dt " + fmtDate(rec.poDate) : ""}`],
          ["Receiving Store", rec.storeName || "-"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:26px;">Sl</th>
            <th>Part No / Description</th>
            <th class="doc-center" style="width:42px;">UOM</th>
            <th class="doc-num">DN Qty</th>
            <th class="doc-num">Recd Qty</th>
            <th class="doc-num">Rej Qty</th>
            <th class="doc-num">Rew Qty</th>
            <th class="doc-num">Rate</th>
            <th class="doc-num">Amount</th>
            <th style="width:82px;">Remarks</th>
          </tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="10" class="doc-center">No items recorded</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="3" class="doc-num">Totals</td>
            <td class="doc-num">${fmtNum(totDn, 2)}</td>
            <td class="doc-num">${fmtNum(totRecd, 2)}</td>
            <td class="doc-num">${fmtNum(totRej, 2)}</td>
            <td class="doc-num">${fmtNum(totRew, 2)}</td>
            <td></td>
            <td class="doc-num">${fmtRs(totAmt || rec.totVal)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      ${(rec.dcRem || rec.rejRem) ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${esc([rec.dcRem, rec.rejRem].filter(Boolean).join("\n"))}</div></div>` : ""}
      ${renderSignatures(company, { leftLabel: "Store In-Charge", middleLabel: "Quality Control", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `SubCon GRN - ${rec.dcNo || rec.dcId}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderSubconScn(company, rec) {
  const rows = (rec.lines || []).map((l, idx) => `
    <tr>
      <td class="doc-center">${idx + 1}</td>
      <td><div class="doc-item-code">${esc(l.itemCode)}</div><div class="doc-item-desc">${esc(l.itemName)}</div></td>
      <td class="doc-center">${esc(l.uom || "")}</td>
      <td class="doc-num">${fmtNum(l.dnQty, 2)}</td>
      <td class="doc-num">${fmtNum(l.qtyRecd, 2)}</td>
      <td class="doc-num"><span class="doc-pill doc-pill--pass">${fmtNum(l.qtyAccp, 2)}</span></td>
      <td class="doc-num">${Number(l.qtyRej || 0) > 0 ? `<span class="doc-pill doc-pill--fail">${fmtNum(l.qtyRej, 2)}</span>` : "0.00"}</td>
      <td class="doc-num"><strong>${fmtNum(l.qtyToStock, 2)}</strong></td>
      <td>${esc(l.remarks || "")}</td>
    </tr>
  `).join("");
  const totToStock = (rec.lines || []).reduce((acc, l) => acc + (Number(l.qtyToStock) || 0), 0);

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, { kicker: "Sub-Contract Store Credit", title: "STORE CREDIT NOTE (SUBCONTRACT)", subtitle: `SCN #${rec.scnSubConId}` })}
      <div class="doc-meta-grid">
        ${cardParty("Sub-Contractor", { name: rec.suppName || "N/A" })}
        ${cardMeta("SCN & Store Reference", [
          ["SCN No.", rec.scnSubConId, true],
          ["SCN Date", fmtDate(rec.scnSubConDate)],
          ["SubCon GRN No.", rec.dcId],
          ["Party DC", `${rec.dcNo || ""} ${rec.dcDate ? "Dt " + fmtDate(rec.dcDate) : ""}`],
          ["From -> To Store", `${rec.sourceStoreName || ""} -> ${rec.destStoreName || ""}`]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:28px;">Sl</th>
            <th>Part No. / Description</th>
            <th class="doc-center" style="width:44px;">UOM</th>
            <th class="doc-num">DN Qty</th>
            <th class="doc-num">Recd</th>
            <th class="doc-num">Accepted</th>
            <th class="doc-num">Rejected</th>
            <th class="doc-num">To Stock</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="9" class="doc-center">No items recorded</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="7" class="doc-num">Total Quantity Credited to Stock</td>
            <td class="doc-num">${fmtNum(totToStock, 2)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Store Keeper", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `SubCon SCN - ${rec.scnSubConId}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderSubconInvoice(company, { inv, lines, totals, dcNumbers }) {
  const effectiveGstRate = Number(totals.gstRate ?? inv.gstRate ?? 18);
  const igstVal = Number(totals.igstVal ?? inv.igstAmt ?? 0);
  const isIgst = igstVal > 0 && Number(inv.cgstAmt || 0) === 0 && Number(inv.sgstAmt || 0) === 0;
  const rowsHtml = lines.map((line, idx) => `
    <tr>
      <td class="doc-center">${idx + 1}</td>
      <td>${esc(line.dcNo || "")}</td>
      <td><div class="doc-item-code">${esc(line.itemCode || "")}</div><div class="doc-item-desc">${esc(line.itemName || "")}</div></td>
      <td class="doc-center">${esc(line.measureUnit || "")}</td>
      <td class="doc-num"><strong>${fmtNum(line.accpQty, 2)}</strong></td>
      <td class="doc-num">${fmtNum(line.rate, 2)}</td>
      <td class="doc-num">${Number(line.discount || 0) ? fmtNum(line.discount, 2) + "%" : "-"}</td>
      <td class="doc-num"><strong>${fmtNum(line.amount, 2)}</strong></td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Sub-Contract Inward Billing", title: "SUB-CONTRACT INVOICE (INWARDS)", subtitle: inv.invNo, copyLabel: "ACCOUNTS COPY" })}
      <div class="doc-meta-grid">
        ${cardParty("Sub-Contractor / Supplier", { name: inv.suppName || "-" })}
        ${cardMeta("Invoice Reference", [
          ["Invoice No.", inv.invNo, true],
          ["Invoice Date", fmtDate(inv.invDate)],
          ["Receipt Date", fmtDate(inv.recDate)],
          ["Payment Terms", inv.payTerm || "Immediate"],
          ["Delivery Challans", dcNumbers || "-"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:28px;">Sl</th>
            <th style="width:74px;">DC No</th>
            <th>Part No / Description</th>
            <th class="doc-center" style="width:46px;">UOM</th>
            <th class="doc-num" style="width:68px;">Accp Qty</th>
            <th class="doc-num" style="width:68px;">Rate</th>
            <th class="doc-num" style="width:52px;">Disc %</th>
            <th class="doc-num" style="width:86px;">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="8" class="doc-center">No items recorded</td></tr>`}</tbody>
      </table>
      <div class="doc-summary-grid doc-avoid-break">
        <div>
          <div class="doc-words-bar">
            <strong>Total Invoice Value in Words</strong>
            ${esc(numberToWordsINR(inv.totVal))}
          </div>
          ${inv.invRem ? `<div class="doc-card doc-card--tinted"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${esc(inv.invRem)}</div></div>` : ""}
        </div>
        <div class="doc-summary-box">
          <table class="doc-summary-table">
            <tr><td>Basic Total</td><td class="doc-num">${fmtRs(totals.basicAmount)}</td></tr>
            ${inv.packForwd > 0 ? `<tr><td>P &amp; F Charges</td><td class="doc-num">${fmtRs(inv.packForwd)}</td></tr>` : ""}
            ${totals.totGst > 0 || (Number(inv.vat || 0) === 0 && Number(inv.servTax || 0) === 0) ? (isIgst ? `
              <tr><td>IGST (${effectiveGstRate}%)</td><td class="doc-num">${fmtRs(igstVal)}</td></tr>
              <tr><td><strong>Total GST</strong></td><td class="doc-num"><strong>${fmtRs(totals.totGst ?? inv.totalGst ?? igstVal)}</strong></td></tr>
            ` : `
              <tr><td>CGST (${effectiveGstRate / 2}%)</td><td class="doc-num">${fmtRs(totals.cgstVal ?? inv.cgstAmt ?? 0)}</td></tr>
              <tr><td>SGST (${effectiveGstRate / 2}%)</td><td class="doc-num">${fmtRs(totals.sgstVal ?? inv.sgstAmt ?? 0)}</td></tr>
              <tr><td><strong>Total GST</strong></td><td class="doc-num"><strong>${fmtRs(totals.totGst ?? inv.totalGst ?? 0)}</strong></td></tr>
            `) : `
              ${inv.vat > 0 ? `<tr><td>VAT (${inv.vat}%)</td><td class="doc-num">${fmtRs(totals.vatVal)}</td></tr>` : ""}
              ${inv.servTax > 0 ? `<tr><td>Service Tax (${inv.servTax}%)</td><td class="doc-num">${fmtRs(totals.servTaxVal)}</td></tr>` : ""}
            `}
            ${inv.otherCharges > 0 ? `<tr><td>Other Charges</td><td class="doc-num">${fmtRs(inv.otherCharges)}</td></tr>` : ""}
            <tr class="doc-grand-total"><td>Total Invoice Value</td><td class="doc-num">${fmtRs(inv.totVal)}</td></tr>
          </table>
        </div>
      </div>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Checked / Accounts", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Subcontract Invoice - ${inv.invNo}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderPaymentVoucher(company, payment) {
  const amtWords = numberToWordsINR(payment.amount);
  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Treasury Outflow", title: "PAYMENT VOUCHER", subtitle: `#${payment.paymentNo || "-"}` })}
      <div class="doc-meta-grid">
        ${cardParty("Paid To", { name: payment.payTo || "-" })}
        ${cardMeta("Payment Metadata", [
          ["Voucher No.", payment.paymentNo || "-", true],
          ["Voucher Date", fmtDate(payment.paymentDate)],
          ["Mode", payment.isBank ? "BANK" : "CASH"],
          ["Expense Head", payment.expenseType || "-"],
          ["Bank / Cheque", payment.isBank ? `${payment.bankName || "-"} (${payment.chNo || "-"})` : ""],
          ["Cheque Date", payment.isBank && payment.chDate ? fmtDate(payment.chDate) : ""]
        ])}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px;">
        <div class="doc-card" style="flex:1;">
          <div class="doc-card-label">Particulars / Bill Settlement</div>
          <div class="doc-terms-list">${esc(payment.description || ("Payment towards " + (payment.expenseType || "Expense")))}${payment.trackBill ? `\nAgainst Bill(s): ${esc(payment.trackBill)}` : ""}</div>
        </div>
        <div class="doc-voucher-amount-badge">${fmtRs(payment.amount)}</div>
      </div>
      <div class="doc-words-bar">
        <strong>Amount Paid in Words</strong>
        ${esc(amtWords)}
      </div>
      ${renderSignatures(company, { leftLabel: "Prepared / Checked By", middleLabel: "Receiver's Signature", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Payment Voucher - #${payment.paymentNo}`, bodyHtml, size: "A5", orientation: "landscape" });
}

function renderReceiptVoucher(company, receipt) {
  const amtWords = numberToWordsINR(receipt.amount);
  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Treasury Inflow", title: "RECEIPT VOUCHER", subtitle: `#${receipt.receiptNo || "-"}` })}
      <div class="doc-meta-grid">
        ${cardParty("Received With Thanks From", { name: receipt.receivedFrom || "-" })}
        ${cardMeta("Receipt Metadata", [
          ["Receipt No.", receipt.receiptNo || "-", true],
          ["Receipt Date", fmtDate(receipt.receiptDate)],
          ["Mode", receipt.isBank ? "BANK" : "CASH"],
          ["Income Category", receipt.incomeType || "-"],
          ["Bank / Ref", receipt.isBank ? `${receipt.bankName || "-"} (${receipt.chNo || "-"})` : ""],
          ["Instrument Date", receipt.isBank && receipt.chDate ? fmtDate(receipt.chDate) : ""]
        ])}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px;">
        <div class="doc-card" style="flex:1;">
          <div class="doc-card-label">Particulars / Bill Settlement</div>
          <div class="doc-terms-list">${esc(receipt.description || ("Receipt towards " + (receipt.incomeType || "Income")))}${receipt.trackBill ? `\nAgainst Bill(s): ${esc(receipt.trackBill)}` : ""}</div>
        </div>
        <div class="doc-voucher-amount-badge">${fmtRs(receipt.amount)}</div>
      </div>
      <div class="doc-words-bar">
        <strong>Amount Received in Words</strong>
        ${esc(amtWords)}
      </div>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Checked By", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Receipt Voucher - #${receipt.receiptNo}`, bodyHtml, size: "A5", orientation: "landscape" });
}

function renderChequeLeaf(company, payment) {
  const amtWords = numberToWordsINR(payment.amount);
  const dt = String(payment.chDate || payment.paymentDate || "");
  const [yyyy, mm, dd] = dt.split("-");
  const bodyHtml = `
    <div style="width:200mm;height:90mm;border:1px dashed #94a3b8;position:relative;font-family:'Courier New',monospace;padding:15mm;box-sizing:border-box;background:#fff;margin:0 auto;">
      <div style="position:absolute;top:12mm;left:15mm;border-top:2px solid #000;border-bottom:2px solid #000;padding:2px 8px;font-size:10px;font-weight:bold;letter-spacing:1px;transform:rotate(-20deg);">A/C PAYEE ONLY</div>
      <div style="position:absolute;top:12mm;right:15mm;font-size:14px;font-weight:bold;letter-spacing:5px;">${esc(dd || "  ")} ${esc(mm || "  ")} ${esc(yyyy || "    ")}</div>
      <div style="margin-top:18mm;font-size:14px;font-weight:bold;">
        <span class="no-print" style="font-size:10px;font-weight:normal;color:#64748b;font-family:Arial;">PAY: </span>*** ${esc(payment.payTo || "")} ***
      </div>
      <div style="margin-top:6mm;font-size:13px;font-weight:bold;line-height:1.6;">
        <span class="no-print" style="font-size:10px;font-weight:normal;color:#64748b;font-family:Arial;">RUPEES: </span>*** ${esc(amtWords)} ***
      </div>
      <div style="position:absolute;bottom:25mm;right:20mm;border:1.5px solid #000;padding:4px 14px;font-size:16px;font-weight:bold;background:#fff;">Rs. **${fmtNum(payment.amount, 2)}/-</div>
      <div class="no-print" style="position:absolute;bottom:12mm;right:20mm;font-size:11px;font-family:Arial;text-align:right;color:#475569;">For <b>${esc(company.name)}</b></div>
    </div>
  `;
  return wrapStandaloneHtml({
    title: `Cheque Leaf - ${payment.chNo || payment.paymentNo}`,
    bodyHtml,
    size: "200mm 90mm",
    orientation: "portrait",
    margin: "0mm",
    isThermal: true
  });
}

function renderInspectionReport(company, { title, kicker, subtitle, leftMeta, rightMeta, colHeaders, gridRows, remarks, insBy }) {
  const sampleHeaders = colHeaders && colHeaders.length === 10
    ? colHeaders
    : ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

  const rowsHtml = (gridRows || []).map((row, idx) => `
    <tr>
      <td class="doc-center">${row.slNo || (idx + 1)}</td>
      <td><strong>${esc(row.desc || "")}</strong></td>
      <td class="doc-num">${esc(row.dimens || "")}</td>
      <td class="doc-num">${esc(row.loTol || "")}</td>
      <td class="doc-num">${esc(row.hiTol || "")}</td>
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<td class="doc-num">${esc(row[`comp${n}`] || "")}</td>`).join("")}
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, { kicker: kicker || "Quality Assurance", title, subtitle })}
      <div class="doc-meta-grid">
        ${cardMeta("Part & Challan Metadata", leftMeta)}
        ${cardMeta("Inspection Control", rightMeta)}
      </div>
      <table class="doc-table" style="font-size:7.8pt;">
        <thead>
          <tr>
            <th class="doc-center" style="width:24px;">Sl</th>
            <th style="min-width:110px;">Parameter</th>
            <th class="doc-num" style="width:46px;">Nom.</th>
            <th class="doc-num" style="width:40px;">Lo</th>
            <th class="doc-num" style="width:40px;">Hi</th>
            ${sampleHeaders.map((h) => `<th class="doc-num">${esc(h)}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || `<tr><td colspan="15" class="doc-center">No inspection measurements recorded.</td></tr>`}
        </tbody>
      </table>
      ${remarks ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Inspection Remarks</div><div class="doc-terms-list">${esc(remarks)}</div></div>` : ""}
      ${renderSignatures(company, { leftLabel: `Inspected By (${insBy || "QC"})`, middleLabel: "Quality Head", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `${title} - ${subtitle || ""}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderStockPosition(company, { storeLabel, catLabel, todayStr, rows, totVal }) {
  const rowsHtml = rows.map((r, idx) => `
    <tr>
      <td class="doc-center">${idx + 1}</td>
      <td class="doc-item-code">${esc(r.code)}</td>
      <td class="doc-item-desc">${esc(r.name)}</td>
      <td class="doc-num"><strong>${esc(r.qty)}</strong></td>
      <td class="doc-num">${fmtNum(r.value, 2)}</td>
      <td class="doc-center">${esc(r.rol)}</td>
      <td class="doc-center">${esc(r.unit)}</td>
      <td class="doc-num">${r.toOrder ? `<span class="doc-pill doc-pill--fail">${esc(r.toOrder)}</span>` : "-"}</td>
      <td class="doc-center">${esc(r.rack)}</td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, {
        kicker: "Inventory Valuation",
        title: "STOCK POSITION STATEMENT",
        subtitle: `As on ${todayStr}`
      })}
      <div class="doc-words-bar" style="display:flex;justify-content:space-between;align-items:center;">
        <div><strong>Scope</strong> ${esc(storeLabel)}${catLabel ? ` · ${esc(catLabel)}` : ""}</div>
        <div style="text-align:right;"><strong>Total Inventory Valuation</strong> ${fmtRs(totVal)} (${rows.length} SKUs)</div>
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:32px;">Sl</th>
            <th style="width:120px;">Item Code / Part No.</th>
            <th>Item / Component Name</th>
            <th class="doc-num" style="width:76px;">Qty On Hand</th>
            <th class="doc-num" style="width:86px;">Value (Rs.)</th>
            <th class="doc-center" style="width:50px;">ROL</th>
            <th class="doc-center" style="width:46px;">Unit</th>
            <th class="doc-num" style="width:68px;">To Order</th>
            <th class="doc-center" style="width:62px;">Rack</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr>
            <td colspan="4" class="doc-num">Total Stock Value (${rows.length} Items)</td>
            <td class="doc-num">${fmtRs(totVal)}</td>
            <td colspan="4"></td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Stores In-Charge", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Stock Position Statement - ${todayStr}`, bodyHtml, size: "A4", orientation: "landscape" });
}

function renderMaterialIssue(company, { note, subs }) {
  const rowsHtml = subs.map((row, i) => `
    <tr>
      <td class="doc-center">${row.sl_no || (i + 1)}</td>
      <td class="doc-item-code">${esc(row.item_code || "")}</td>
      <td class="doc-item-desc">${esc(row.item_name || "")}</td>
      <td class="doc-num"><strong>${row.qty != null ? fmtNum(row.qty, 2) : ""}</strong></td>
      <td class="doc-center">${esc(row.measure_unit || "")}</td>
      <td>${esc(row.dc_row_rem || "")}</td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Stores Requisition & Issue", title: "MATERIAL ISSUE NOTE", subtitle: note.issue_no || "" })}
      <div class="doc-meta-grid">
        ${cardMeta("Issue Details", [
          ["Issue No.", note.issue_no || "-", true],
          ["Issue Date", fmtDate(note.issue_date)],
          ["Issuing Store", note.store_name || "-"]
        ])}
        ${cardMeta("Allocation", [
          ["Issued To Whom", note.to_whom || "-"],
          ["Cost Center", note.cost_cntr || "-"],
          ["Remarks", note.remark || "-"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:36px;">Sl</th>
            <th style="width:140px;">Item Code / Part No.</th>
            <th>Item / Component Name</th>
            <th class="doc-num" style="width:74px;">Qty</th>
            <th class="doc-center" style="width:52px;">UOM</th>
            <th style="width:140px;">Remarks</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="6" class="doc-center">No items recorded</td></tr>`}</tbody>
      </table>
      ${renderSignatures(company, { leftLabel: "Issued By / Store Keeper", middleLabel: "Received By", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Material Issue Note - ${note.issue_no || ""}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderToolCribStatement(company, { todayStr, list }) {
  const rowsHtml = list.map((row, i) => `
    <tr>
      <td class="doc-center">${row.sl || (i + 1)}</td>
      <td><strong>${esc(row.whom || "")}</strong></td>
      <td class="doc-item-code">${esc(row.code || "")}</td>
      <td class="doc-num"><strong>${row.qty}</strong></td>
      <td class="doc-center">${esc(row.date || "")}</td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Tool Room Ledger", title: "TOOL CRIB ISSUE STATEMENT", subtitle: `As on ${todayStr}` })}
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:36px;">Sl</th>
            <th>Issued To</th>
            <th>Item Code / Tool Description</th>
            <th class="doc-num" style="width:86px;">Qty Issued</th>
            <th class="doc-center" style="width:100px;">Date Issued</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${renderSignatures(company, { leftLabel: "Tool Crib Keeper", rightLabel: "Production / Stores In-Charge" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Tool Crib Statement - ${todayStr}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderScnGeneral(company, { note, lines }) {
  let totalQty = 0;
  const rowsHtml = lines.map((row, i) => {
    const q = Number(row.qty) || 0;
    totalQty += q;
    return `
      <tr>
        <td class="doc-center">${row.sl_no || (i + 1)}</td>
        <td class="doc-item-code">${esc(row.item_code || "")}</td>
        <td class="doc-item-desc">${esc(row.item_name || "")}</td>
        <td class="doc-center">${esc(row.measure_unit || "")}</td>
        <td class="doc-num"><strong>${fmtNum(q, 2)}</strong></td>
        <td>${esc(row.dc_row_rem || "")}</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "General Store Credit", title: "STORE CREDIT NOTE (GENERAL)", subtitle: note.scn_no || "" })}
      <div class="doc-meta-grid">
        ${cardMeta("SCN Reference", [
          ["SCN No.", note.scn_no || "-", true],
          ["SCN Date", fmtDate(note.scn_date)],
          ["Added To Store", note.store_name || "-"]
        ])}
        ${cardMeta("Origin & Notes", [
          ["Cost Center", note.cost_cntr || "-"],
          ["Prepared By", note.prep_by || "-"],
          ["Remarks", note.rem_any || "-"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:36px;">Sl</th>
            <th style="width:130px;">Part No. / Code</th>
            <th>Item / Component Name</th>
            <th class="doc-center" style="width:54px;">Unit</th>
            <th class="doc-num" style="width:76px;">Qty</th>
            <th style="width:140px;">Remarks</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr>
            <td colspan="4" class="doc-num">Total Quantity Credited</td>
            <td class="doc-num">${fmtNum(totalQty, 2)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Stores In-Charge", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `SCN General - ${note.scn_no || ""}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderInterStoreTransfer(company, { note, lines }) {
  let totalQty = 0, totalAmt = 0;
  const rowsHtml = lines.map((row, i) => {
    const q = Number(row.qty) || 0;
    const r = Number(row.rate) || 0;
    const amt = q * r;
    totalQty += q;
    totalAmt += amt;
    return `
      <tr>
        <td class="doc-center">${row.sl_no || (i + 1)}</td>
        <td class="doc-item-code">${esc(row.item_code || "")}</td>
        <td class="doc-item-desc">${esc(row.item_name || "")}</td>
        <td class="doc-center">${esc(row.measure_unit || "")}</td>
        <td class="doc-num"><strong>${fmtNum(q, 2)}</strong></td>
        <td class="doc-num">${r > 0 ? fmtNum(r, 2) : "-"}</td>
        <td class="doc-num">${amt > 0 ? fmtNum(amt, 2) : "-"}</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Internal Stock Movement", title: "INTER-STORE TRANSFER NOTE", subtitle: note.ist_no || "" })}
      <div class="doc-meta-grid">
        ${cardMeta("Transfer Route", [
          ["IST No.", note.ist_no || "-", true],
          ["Transfer Date", fmtDate(note.ist_date)],
          ["From Store", note.source_store || "-"],
          ["To Store", note.dest_store || "-"]
        ])}
        ${cardMeta("Reference", [
          ["Cost Center", note.cost_cntr || "-"],
          ["Prepared By", note.prep_by || "-"],
          ["Remarks", note.rem_any || "-"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:36px;">Sl</th>
            <th style="width:130px;">Part No. / Code</th>
            <th>Item / Component Name</th>
            <th class="doc-center" style="width:52px;">Unit</th>
            <th class="doc-num" style="width:74px;">Qty</th>
            <th class="doc-num" style="width:74px;">Rate</th>
            <th class="doc-num" style="width:86px;">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr>
            <td colspan="4" class="doc-num">Totals</td>
            <td class="doc-num">${fmtNum(totalQty, 2)}</td>
            <td></td>
            <td class="doc-num">${totalAmt > 0 ? fmtRs(totalAmt) : "-"}</td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Issued By (Source Store)", middleLabel: "Received By (Dest Store)", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Inter-Store Transfer - ${note.ist_no || ""}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderEstimationSheet(company, { esti, lines }) {
  const operRows = lines.map((line, idx) => {
    const rate = Number(line.hrly_rate) || 0;
    const hrs = Number(line.hrs) || 0;
    const amt = rate * hrs;
    return `
      <tr>
        <td class="doc-center">${idx + 1}</td>
        <td>${esc(line.proc_name || `Process #${line.proc_id}`)}</td>
        <td class="doc-num">${fmtNum(rate, 2)}</td>
        <td class="doc-num">${fmtNum(hrs, 2)}</td>
        <td class="doc-num"><strong>${fmtNum(amt, 2)}</strong></td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, { kicker: "Engineering Costing", title: "COST ESTIMATION SHEET", subtitle: `Est #${esti.id}` })}
      <div class="doc-meta-grid">
        ${cardMeta("Component & Customer", [
          ["Estimate ID / Sl", `${esti.id} / ${esti.sno || "-"}`, true],
          ["Customer", esti.cust_name || "-"],
          ["Dwg / Item Code", esti.item_code || "-"],
          ["Part Name", esti.item_name || "-"]
        ])}
        ${cardMeta("Costing Parameters", [
          ["Date", fmtDate(esti.dat)],
          ["Batch Qty", esti.qty || 0],
          ["Type of Work", esti.typeofwork || "-"],
          ["Kind Attn / Ref", esti.contact || "-"]
        ])}
      </div>
      <div class="doc-card-label">1. Raw Material Costing</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th>Section</th>
            <th>Material</th>
            <th>Finish Size</th>
            <th>Dimensions (mm)</th>
            <th class="doc-center">Density</th>
            <th class="doc-num">Wt (Kg)</th>
            <th class="doc-num">Rate/Kg</th>
            <th class="doc-num">Cost (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Square</strong></td>
            <td>${esc(esti.mtlsqr || "-")}</td>
            <td>${esc(esti.fnsizesqr || "-")}</td>
            <td>${esti.rmlensqr || 0} x ${esti.rmwdsqr || 0} x ${esti.rmthsqr || 0}</td>
            <td class="doc-center">${esti.densqr || 0}</td>
            <td class="doc-num">${fmtNum(esti.rmkgsqr, 2)}</td>
            <td class="doc-num">${fmtNum(esti.rmratesqr, 2)}</td>
            <td class="doc-num"><strong>${fmtNum(esti.rmcostsqr, 2)}</strong></td>
          </tr>
          <tr>
            <td><strong>Round</strong></td>
            <td>${esc(esti.mtlrnd || "-")}</td>
            <td>${esc(esti.fnsizernd || "-")}</td>
            <td>Dia ${esti.rmdiarnd || 0} x ${esti.rmlenrnd || 0}</td>
            <td class="doc-center">${esti.densityrnd || 0}</td>
            <td class="doc-num">${fmtNum(esti.rmkgrnd, 2)}</td>
            <td class="doc-num">${fmtNum(esti.rmratrnd, 2)}</td>
            <td class="doc-num"><strong>${fmtNum(esti.rmcostnd, 2)}</strong></td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td colspan="7" class="doc-num">Total Raw Material Cost</td>
            <td class="doc-num">${fmtRs(esti.totalrmcost)}</td>
          </tr>
        </tfoot>
      </table>
      <div class="doc-card-label">2. Machining &amp; Processing Operations</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:34px;">Sl</th>
            <th>Operation / Process</th>
            <th class="doc-num" style="width:82px;">Hr. Rate</th>
            <th class="doc-num" style="width:74px;">Hours</th>
            <th class="doc-num" style="width:92px;">Amount</th>
          </tr>
        </thead>
        <tbody>${operRows || `<tr><td colspan="5" class="doc-center">No operations recorded</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="4" class="doc-num">Subtotal Conversion Cost</td>
            <td class="doc-num">${fmtRs(esti.conv)}</td>
          </tr>
        </tfoot>
      </table>
      <div class="doc-summary-grid doc-avoid-break">
        <div class="doc-words-bar">
          <strong>Grand Estimate in Words</strong>
          ${esc(numberToWordsINR(esti.grand))}
        </div>
        <div class="doc-summary-box">
          <table class="doc-summary-table">
            <tr><td>Production Cost (RM + Conv)</td><td class="doc-num">${fmtRs(esti.totalcost)}</td></tr>
            <tr><td>Overheads (${esti.overp || 0}%)</td><td class="doc-num">${fmtRs(esti.over_amt)}</td></tr>
            <tr><td>Margin (${esti.marp || 0}%)</td><td class="doc-num">${fmtRs(esti.mar_amt)}</td></tr>
            <tr><td>Risk Factor (${esti.riskp || 0}%)</td><td class="doc-num">${fmtRs(esti.risk_amt)}</td></tr>
            <tr class="doc-grand-total"><td>GRAND TOTAL ESTIMATE</td><td class="doc-num">${fmtRs(esti.grand)}</td></tr>
          </table>
        </div>
      </div>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Checked By", rightLabel: "Approved By" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Cost Estimation Sheet - #${esti.id}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderProductionSchedule(company, { sch, schMonthName, numDays, lines }) {
  let totalTargetSum = 0, totalPlanSum = 0;
  const dailyTotals = Array(numDays).fill(0);
  const rowsHtml = lines.map((r) => {
    const targetVal = Number(r.target_qty) || 0;
    totalTargetSum += targetVal;
    const dArr = Array.isArray(r.day_qty) ? r.day_qty : [];
    let rowPlanSum = 0;
    let daysTd = "";
    for (let d = 0; d < numDays; d++) {
      const dVal = Number(dArr[d]) || 0;
      rowPlanSum += dVal;
      dailyTotals[d] += dVal;
      daysTd += `<td class="doc-num" style="padding:2px 2px !important;">${dVal > 0 ? dVal : "-"}</td>`;
    }
    totalPlanSum += rowPlanSum;
    return `
      <tr>
        <td class="doc-center">${r.sl_no}</td>
        <td class="doc-item-code">${esc(r.item_code || "")}</td>
        <td class="doc-num"><strong>${fmtNum(targetVal, 2)}</strong></td>
        ${daysTd}
        <td class="doc-num"><strong>${fmtNum(rowPlanSum, 2)}</strong></td>
      </tr>
    `;
  }).join("");

  let dayHeads = "";
  let dailyTotalTd = "";
  for (let d = 0; d < numDays; d++) {
    dayHeads += `<th class="doc-center" style="padding:2px 2px !important;">${d + 1}</th>`;
    dailyTotalTd += `<td class="doc-num" style="padding:2px 2px !important;">${dailyTotals[d] > 0 ? dailyTotals[d].toFixed(0) : "-"}</td>`;
  }

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, {
        kicker: "Production Planning & Control",
        title: "PRODUCTION SCHEDULE",
        subtitle: `Schedule #${sch.sch_id} · ${schMonthName} ${sch.sch_year}`
      })}
      <table class="doc-table" style="font-size:7.3pt;">
        <thead>
          <tr>
            <th class="doc-center" style="width:24px;">Sl</th>
            <th style="min-width:90px;">Component</th>
            <th class="doc-num" style="width:52px;">Target</th>
            ${dayHeads}
            <th class="doc-num" style="width:52px;">Plan</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="${numDays + 4}" class="doc-center">No scheduled line items.</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="2" class="doc-num">Total</td>
            <td class="doc-num">${fmtNum(totalTargetSum, 2)}</td>
            ${dailyTotalTd}
            <td class="doc-num">${fmtNum(totalPlanSum, 2)}</td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Planning In-Charge", rightLabel: "Approved By" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Production Schedule - #${sch.sch_id}`, bodyHtml, size: "A4", orientation: "landscape" });
}

function renderAssemblyRequirement(company, { assm, reqQty, lines, minPossible }) {
  const rowsHtml = lines.map((r) => {
    const util = Number(r.util_qty) || 0;
    const onHand = Number(r.on_hand) || 0;
    const need = util * reqQty;
    const ok = onHand >= need;
    return `
      <tr>
        <td class="doc-center">${r.sl_no}</td>
        <td class="doc-item-code">${esc(r.item_code || "")}</td>
        <td class="doc-num">${util.toFixed(3)}</td>
        <td class="doc-num"><strong>${fmtNum(need, 2)}</strong></td>
        <td class="doc-num">${fmtNum(onHand, 2)}</td>
        <td class="doc-center"><span class="doc-pill ${ok ? "doc-pill--pass" : "doc-pill--fail"}">${ok ? "Sufficient" : `Short ${fmtNum(need - onHand, 2)}`}</span></td>
        <td class="doc-center">${esc(r.measure_unit || "")}</td>
      </tr>
    `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "BOM Material Feasibility", title: "ASSEMBLY REQUIREMENT ANALYSIS", subtitle: assm.item_code || "" })}
      <div class="doc-meta-grid">
        ${cardMeta("Assembly Specification", [
          ["Assembly Code", assm.item_code || "-", true],
          ["Assembly Name", assm.item_name || "-"]
        ])}
        ${cardMeta("Feasibility Summary", [
          ["Required Batch Qty", reqQty],
          ["Max Possible Builds", String(minPossible !== null ? minPossible : 0), true]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:36px;">Sl</th>
            <th>Component Item</th>
            <th class="doc-num" style="width:80px;">BOM Ratio</th>
            <th class="doc-num" style="width:80px;">Required</th>
            <th class="doc-num" style="width:80px;">On Hand</th>
            <th class="doc-center" style="width:105px;">Status</th>
            <th class="doc-center" style="width:46px;">UOM</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="7" class="doc-center">No component items defined.</td></tr>`}</tbody>
      </table>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Planning In-Charge", rightLabel: "Approved By" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Assembly Requirement - ${assm.item_code || ""}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderInternalWorkOrder(company, { h, items }) {
  const rowsHtml = items.map((r) => `
    <tr>
      <td class="doc-center">${r.slno}</td>
      <td><div class="doc-item-code">${esc(r.codeOut)}</div><div class="doc-item-desc">${esc(r.nameOut)}</div></td>
      <td class="doc-center">${esc(r.uomOut)}</td>
      <td class="doc-num"><strong>${esc(r.qtyOut)}</strong></td>
      <td><div class="doc-item-code">${esc(r.codeIn)}</div><div class="doc-item-desc">${esc(r.nameIn)}</div></td>
      <td class="doc-center">${esc(r.uomIn)}</td>
      <td class="doc-num"><strong>${esc(r.qtyIn)}</strong></td>
      <td>${esc(r.remarks)}</td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet doc-sheet--compact">
      ${renderMasthead(company, { kicker: "Shop-Floor Conversion Order", title: "INTERNAL WORK ORDER", subtitle: h.dc_no || "" })}
      <div class="doc-meta-grid">
        ${cardMeta("Work Order Allocation", [
          ["Work Order No.", h.dc_no || "-", true],
          ["Date", fmtDate(h.dc_date)],
          ["Issued To Whom", h.to_whom || "-"],
          ["Cost Center", h.cost_cntr || "-"]
        ])}
        ${cardMeta("Store & Customer Ref", [
          ["Source Store", h.store_name || "-"],
          ["Customer", h.cust_name || "-"],
          ["PO Ref", h.po_no ? `${h.po_no}${h.po_date ? " Dt " + fmtDate(h.po_date) : ""}` : "-"],
          ["Remarks", h.dc_rem || "-"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th rowspan="2" class="doc-center" style="width:28px;">Sl</th>
            <th colspan="3" class="doc-center">Material Issued (OUT)</th>
            <th colspan="3" class="doc-center">Expected Product (IN)</th>
            <th rowspan="2" style="width:90px;">Remarks</th>
          </tr>
          <tr>
            <th>Item / Part</th><th class="doc-center">UOM</th><th class="doc-num">Qty</th>
            <th>Item / Part</th><th class="doc-center">UOM</th><th class="doc-num">Qty</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="8" class="doc-center">No items recorded</td></tr>`}</tbody>
      </table>
      ${renderSignatures(company, { leftLabel: "Issued By (Stores)", middleLabel: "Received By (Floor)", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Internal Work Order - ${h.dc_no || ""}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderPurchaseOrder(company, { note, vendor, prefix }) {
  const poFullNo = `${prefix || ""} ${note.no}`.trim();
  const totalVal = Number(note.purchVal || (note.lines || []).reduce((s, l) => s + Number(l.amount || 0), 0));
  const rowsHtml = (note.lines || []).map((l, i) => `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td><div class="doc-item-code">${esc(l.code || "")}</div><div class="doc-item-desc">${esc(l.name || "")}</div></td>
      <td class="doc-center">${esc(l.uom || "NOS")}</td>
      <td class="doc-num"><strong>${fmtNum(l.qty, 2)}</strong></td>
      <td class="doc-num">${fmtNum(l.rate, 2)}</td>
      <td class="doc-num">${Number(l.discount || 0) ? fmtNum(l.discount, 2) + "%" : "-"}</td>
      <td class="doc-num"><strong>${fmtNum(l.amount, 2)}</strong></td>
      <td class="doc-center">${l.dueDate ? esc(fmtDate(l.dueDate)) : "-"}</td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Procurement Order", title: "PURCHASE ORDER", subtitle: poFullNo, copyLabel: "ORIGINAL FOR SUPPLIER" })}
      <div class="doc-meta-grid doc-meta-grid--3">
        ${cardParty("Supplier / Vendor", { name: vendor.vendor_name || vendor.name || "-", address: vendor.vendor_addr || vendor.address || "", gstin: vendor.gstin || "", attn: note.kindAttn || "" })}
        ${cardParty("Deliver / Bill To", { name: company.name, address: (company.addressLines || []).join("\n"), gstin: company.gstin })}
        ${cardMeta("Order Reference", [
          ["PO No.", poFullNo, true],
          ["PO Date", fmtDate(note.date)],
          ["Ref Quotation", note.refQuoteNo || ""]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:30px;">Sl</th>
            <th>Item Code / Description</th>
            <th class="doc-center" style="width:45px;">UOM</th>
            <th class="doc-num" style="width:64px;">Qty</th>
            <th class="doc-num" style="width:68px;">Rate</th>
            <th class="doc-num" style="width:50px;">Disc%</th>
            <th class="doc-num" style="width:84px;">Amount</th>
            <th class="doc-center" style="width:74px;">Due Date</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="8" class="doc-center">No items</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="6" class="doc-num">Total Order Value</td>
            <td class="doc-num">${fmtRs(totalVal)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      <div class="doc-words-bar">
        <strong>Order Value in Words</strong>
        ${esc(numberToWordsINR(totalVal))}
      </div>
      ${note.body ? `<div class="doc-card" style="margin-bottom:8px;"><div class="doc-card-label">Terms &amp; Conditions</div><div class="doc-terms-list">${esc(note.body)}</div></div>` : ""}
      ${renderSignatures(company, { leftLabel: "Supplier's Acceptance", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Purchase Order - ${poFullNo}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderEnquiry(company, { note, vendor = {}, prefix = "" }) {
  const enqNo = `${prefix || ""}${note.no ?? note.enqNo ?? note.id ?? ""}`;
  const totalVal = Number(note.total ?? note.totVal ?? (note.lines || []).reduce((s, l) => s + Number(l.amount || 0), 0));
  const rowsHtml = (note.lines || []).map((l, i) => `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td><div class="doc-item-code">${esc(l.code || l.itemCode || "")}</div><div class="doc-item-desc">${esc(l.name || l.itemName || "")}</div></td>
      <td class="doc-center">${esc(l.uom || "NOS")}</td>
      <td class="doc-num">${esc(l.moq || "-")}</td>
      <td class="doc-num">${fmtNum(l.rate, 2)}</td>
      <td class="doc-num"><strong>${fmtNum(l.amount || (Number(l.moq || 0) * Number(l.rate || 0)), 2)}</strong></td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Request for Quotation", title: "PURCHASE ENQUIRY", subtitle: enqNo })}
      <div class="doc-meta-grid">
        ${cardParty("Vendor / Supplier", { name: vendor.name || vendor.vendor_name || "-", address: vendor.address || vendor.addr || "", attn: note.attn || note.kindAttn || "" })}
        ${cardMeta("Enquiry Reference", [
          ["Enquiry No.", enqNo, true],
          ["Date", fmtDate(note.date || note.enqDate)],
          ["Test Cert", note.cert ? "Required" : "Standard"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:32px;">Sl</th>
            <th>Item Code / Description</th>
            <th class="doc-center" style="width:48px;">UOM</th>
            <th class="doc-num" style="width:64px;">MOQ / Qty</th>
            <th class="doc-num" style="width:76px;">Est. Rate</th>
            <th class="doc-num" style="width:88px;">Est. Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="6" class="doc-center">No items</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="5" class="doc-num">Estimated Total</td>
            <td class="doc-num">${fmtRs(totalVal)}</td>
          </tr>
        </tfoot>
      </table>
      ${(note.remark || note.remarks) ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${esc(note.remark || note.remarks)}</div></div>` : ""}
      ${renderSignatures(company, { leftLabel: "Prepared By", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Purchase Enquiry - ${enqNo}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderQuotation(company, { note, cust = {}, prefix = "" }) {
  const rawQuoteNo = note.no ?? note.quoteNo ?? note.id ?? "";
  const quoteNo = `${prefix || ""}${rawQuoteNo}`;
  const quoteDate = note.date || note.quoteDate || "";
  const kindAttn = note.attn || note.kindAttn || "";
  const remarks = note.remark || note.remarks || "";
  const totalVal = Number(note.total ?? note.totVal ?? (note.lines || []).reduce((s, l) => s + Number(l.amount || 0), 0));
  const rowsHtml = (note.lines || []).map((l, i) => `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td><div class="doc-item-code">${esc(l.code || l.itemCode || "")}</div><div class="doc-item-desc">${esc(l.name || l.itemName || "")}</div></td>
      <td class="doc-center">${esc(l.uom || "NOS")}</td>
      <td class="doc-num">${l.moq || "-"}</td>
      <td class="doc-num">${fmtNum(l.rate, 2)}</td>
      <td class="doc-num"><strong>${fmtNum(l.amount || (Number(l.moq || 0) * Number(l.rate || 0)), 2)}</strong></td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Commercial Proposal", title: "QUOTATION", subtitle: quoteNo })}
      <div class="doc-meta-grid">
        ${cardParty("Customer / Party", { name: cust.name || "-", address: cust.address || cust.addr || "", gstin: cust.gstin || "", attn: kindAttn })}
        ${cardMeta("Quotation Reference", [
          ["Quotation No.", quoteNo, true],
          ["Date", fmtDate(quoteDate)],
          ["Validity", note.validity || ""]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:32px;">Sl</th>
            <th>Item Code / Description</th>
            <th class="doc-center" style="width:48px;">UOM</th>
            <th class="doc-num" style="width:64px;">MOQ</th>
            <th class="doc-num" style="width:76px;">Rate (Rs.)</th>
            <th class="doc-num" style="width:88px;">Amount (Rs.)</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="6" class="doc-center">No items</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="5" class="doc-num">Total Quoted Value</td>
            <td class="doc-num">${fmtRs(totalVal)}</td>
          </tr>
        </tfoot>
      </table>
      <div class="doc-words-bar">
        <strong>Quoted Value in Words</strong>
        ${esc(numberToWordsINR(totalVal))}
      </div>
      ${remarks ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${esc(remarks)}</div></div>` : ""}
      ${renderSignatures(company, { leftLabel: "Customer Acceptance", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Quotation - ${quoteNo}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderDeliveryChallan(company, { note, cust, lines }) {
  const totalQty = lines.reduce((acc, l) => acc + (Number(l.qty) || 0), 0);
  const rowsHtml = lines.map((l, i) => `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td><div class="doc-item-code">${esc(l.code || "")}</div><div class="doc-item-desc">${esc(l.name || "")}</div></td>
      <td class="doc-num"><strong>${fmtNum(l.qty, 2)}</strong></td>
      <td>${esc(l.remarks || "")}</td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Rule 55 Dispatch Challan", title: "DELIVERY CHALLAN", subtitle: note.dcNo, copyLabel: "ORIGINAL FOR RECIPIENT" })}
      <div class="doc-meta-grid">
        ${cardParty("Consignee / Customer", { name: cust.name || "-", address: cust.address || "", gstin: cust.gstin || "" })}
        ${cardMeta("Challan Reference", [
          ["D.C. No.", note.dcNo, true],
          ["D.C. Date", fmtDate(note.dcDate)],
          ["PO Reference", note.poNo || ""]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:36px;">Sl</th>
            <th>Item Code / Description</th>
            <th class="doc-num" style="width:92px;">Dispatch Qty</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="4" class="doc-center">No items</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="2" class="doc-num">Total Quantity</td>
            <td class="doc-num">${fmtNum(totalQty, 2)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Prepared By", middleLabel: "Receiver's Signature", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Delivery Challan - ${note.dcNo}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderGrn(company, { note, vendor, lines }) {
  const rowsHtml = lines.map((l, i) => {
    // dnQty = supplier DC qty, qty = received; accpQty and rejQty come from the Store Credit Note inspection.
    // toStock is the temporary stock booked at receipt, not the accepted qty. Before inspection Accepted shows "-".
    const dcQty = Number(l.dnQty) || 0;
    const reciQty = Number(l.qty) || 0;
    const rejQty = Number(l.rejQty) || 0;
    const accpQty = Number(l.accpQty) || 0;
    const inspected = accpQty + rejQty > 0;
    return `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td><div class="doc-item-code">${esc(l.itemCode || "")}</div><div class="doc-item-desc">${esc(l.itemName || "")}</div></td>
      <td class="doc-center">${esc(l.uom || "NOS")}</td>
      <td class="doc-num">${fmtNum(dcQty, 2)}</td>
      <td class="doc-num"><strong>${fmtNum(reciQty, 2)}</strong></td>
      <td class="doc-num">${inspected ? `<span class="doc-pill doc-pill--pass">${fmtNum(accpQty, 2)}</span>` : "-"}</td>
      <td class="doc-num">${Number(rejQty || 0) > 0 ? `<span class="doc-pill doc-pill--fail">${fmtNum(rejQty, 2)}</span>` : "0.00"}</td>
    </tr>
  `;
  }).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Inward Receiving & QC", title: "GOODS RECEIPT NOTE", subtitle: `GRN #${note.purchId}`, copyLabel: "STORE COPY" })}
      <div class="doc-meta-grid">
        ${cardParty("Supplier / Vendor", { name: vendor.name || "-" })}
        ${cardMeta("GRN Details", [
          ["GRN No.", note.purchId, true],
          ["Date", note.grnDateTime ? fmtDate(note.grnDateTime.slice(0, 10)) : "-"],
          ["Supplier DC", note.dcNo || ""]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:32px;">Sl</th>
            <th>Item Code / Description</th>
            <th class="doc-center" style="width:48px;">UOM</th>
            <th class="doc-num" style="width:76px;">DC Qty</th>
            <th class="doc-num" style="width:76px;">Received</th>
            <th class="doc-num" style="width:76px;">Accepted</th>
            <th class="doc-num" style="width:76px;">Rejected</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="7" class="doc-center">No items</td></tr>`}</tbody>
      </table>
      ${renderSignatures(company, { leftLabel: "Store Incharge", middleLabel: "Quality Control", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `GRN - ${note.purchId}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderScnPurch(company, { note, lines }) {
  const getQty = (l) => Number(l.qtyAccp ?? l.qtyToStock ?? l.qty ?? 0);
  const totalQty = lines.reduce((acc, l) => acc + getQty(l), 0);
  const rowsHtml = lines.map((l, i) => `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td><div class="doc-item-code">${esc(l.itemCode || "")}</div><div class="doc-item-desc">${esc(l.itemName || "")}</div></td>
      <td class="doc-center">${esc(l.uom || "NOS")}</td>
      <td class="doc-num"><strong>${fmtNum(getQty(l), 2)}</strong></td>
      <td>${esc(l.remarks || "")}</td>
    </tr>
  `).join("");

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Stores Credit Voucher", title: "STORE CREDIT NOTE (PURCHASE)", subtitle: `SCN #${note.scnPurchId}` })}
      <div class="doc-meta-grid">
        ${cardParty("Vendor", { name: note.vendorName || "-" })}
        ${cardMeta("SCN Reference", [
          ["SCN No.", note.scnPurchId, true],
          ["SCN Date", fmtDate(note.scnPurchDate)],
          ["GRN Ref", `${note.purchId} ${note.grnDate ? "Dt " + fmtDate(note.grnDate) : ""}`],
          ["Supplier DC / Inv", note.dcNo ? `${note.dcNo} ${note.dcDate ? "Dt " + fmtDate(note.dcDate) : ""}` : ""]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:32px;">Sl</th>
            <th>Item Code / Description</th>
            <th class="doc-center" style="width:48px;">UOM</th>
            <th class="doc-num" style="width:92px;">Accepted Qty</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="5" class="doc-center">No items</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <td colspan="3" class="doc-num">Total Accepted Qty</td>
            <td class="doc-num">${fmtNum(totalQty, 2)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatures(company, { leftLabel: "Store Keeper", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `SCN Purchase - ${note.scnPurchId}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderInvPurch(company, { note, vendor = {}, lines = [] }) {
  const rowsHtml = lines.map((l, i) => `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td>${esc(l.dcNo || "")}</td>
      <td><div class="doc-item-code">${esc(l.itemCode || "")}</div><div class="doc-item-desc">${esc(l.itemName || "")}</div></td>
      <td class="doc-center">${esc(l.hsnCode || "-")}</td>
      <td class="doc-center">${esc(l.uom || "NOS")}</td>
      <td class="doc-num"><strong>${fmtNum(l.accpQty, 2)}</strong></td>
      <td class="doc-num">${fmtNum(l.rate, 2)}</td>
      <td class="doc-num"><strong>${fmtNum(l.amount, 2)}</strong></td>
    </tr>
  `).join("");

  const totVal = Number(note.totVal || 0);
  const taxableAmt = Number(note.taxableAmt || 0);
  const cgstAmt = Number(note.cgstAmt || 0);
  const sgstAmt = Number(note.sgstAmt || 0);
  const igstAmt = Number(note.igstAmt || 0);
  const totalGst = Number(note.totalGst ?? (cgstAmt + sgstAmt + igstAmt)) || 0;
  const otherChrg = Number(note.anyOtherChrg || 0);
  const roundOff = Number(note.roundOff || 0);
  const showGst = note.taxRegime === "GST" || totalGst > 0;
  const isIgst = igstAmt > 0 && cgstAmt === 0 && sgstAmt === 0;

  const taxRows = [];
  if (showGst) {
    taxRows.push(`<tr><td colspan="7" class="doc-num">Taxable Amount</td><td class="doc-num">${fmtRs(taxableAmt)}</td></tr>`);
    if (isIgst) {
      taxRows.push(`<tr><td colspan="7" class="doc-num">IGST</td><td class="doc-num">${fmtRs(igstAmt)}</td></tr>`);
    } else {
      taxRows.push(`<tr><td colspan="7" class="doc-num">CGST</td><td class="doc-num">${fmtRs(cgstAmt)}</td></tr>`);
      taxRows.push(`<tr><td colspan="7" class="doc-num">SGST</td><td class="doc-num">${fmtRs(sgstAmt)}</td></tr>`);
    }
    taxRows.push(`<tr><td colspan="7" class="doc-num"><strong>Total GST</strong></td><td class="doc-num"><strong>${fmtRs(totalGst)}</strong></td></tr>`);
  }
  if (otherChrg !== 0) {
    taxRows.push(`<tr><td colspan="7" class="doc-num">Other Charges</td><td class="doc-num">${fmtRs(otherChrg)}</td></tr>`);
  }
  if (roundOff !== 0) {
    taxRows.push(`<tr><td colspan="7" class="doc-num">Round Off</td><td class="doc-num">${fmtRs(roundOff)}</td></tr>`);
  }

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "Inward GST Accounting", title: "PURCHASE INVOICE (INWARDS)", subtitle: note.invNo, copyLabel: "ACCOUNTS COPY" })}
      <div class="doc-meta-grid">
        ${cardParty("Supplier / Consignor", { name: vendor.vendor_name || vendor.name || note.vendorName || "-", gstin: vendor.gstin || "" })}
        ${cardMeta("Invoice Metadata", [
          ["Invoice No.", note.invNo, true],
          ["Invoice Date", fmtDate(note.invDate)],
          ["Payment Terms", note.payTerm || "CASH"]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:28px;">Sl</th>
            <th style="width:72px;">DC No</th>
            <th>Item Description</th>
            <th class="doc-center" style="width:52px;">HSN</th>
            <th class="doc-center" style="width:45px;">UOM</th>
            <th class="doc-num" style="width:66px;">Qty</th>
            <th class="doc-num" style="width:72px;">Rate</th>
            <th class="doc-num" style="width:88px;">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="8" class="doc-center">No items</td></tr>`}</tbody>
        <tfoot>
          ${taxRows.join("")}
          <tr>
            <td colspan="7" class="doc-num"><strong>Total Invoice Value</strong></td>
            <td class="doc-num"><strong>${fmtRs(totVal)}</strong></td>
          </tr>
        </tfoot>
      </table>
      <div class="doc-words-bar">
        <strong>Invoice Value in Words</strong>
        ${esc(numberToWordsINR(note.totVal || 0))}
      </div>
      ${renderSignatures(company, { leftLabel: "Store Verification", middleLabel: "Accounts / Audit", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Invoice (Inwards) - ${note.invNo}`, bodyHtml, size: "A4", orientation: "portrait" });
}

function renderTaxInvoiceMfg(company, { note, lines = [] }) {
  const itemLines = lines.length ? lines : (note.lines || []);
  const rowsHtml = itemLines.map((l, i) => `
    <tr>
      <td class="doc-center">${i + 1}</td>
      <td>${esc(l.dcNo || "")}</td>
      <td><div class="doc-item-code">${esc(l.code || l.itemCode || "")}</div><div class="doc-item-desc">${esc(l.name || l.itemName || "")}</div></td>
      <td class="doc-center">${esc(l.hsnCode || "-")}</td>
      <td class="doc-center">${esc(l.uom || "NOS")}</td>
      <td class="doc-num"><strong>${fmtNum(l.qty, 2)}</strong></td>
      <td class="doc-num">${fmtNum(l.rate, 2)}</td>
      <td class="doc-num">${Number(l.discount || 0) ? fmtNum(l.discount, 2) + "%" : "-"}</td>
      <td class="doc-num"><strong>${fmtNum(l.amount || (Number(l.qty || 0) * Number(l.rate || 0)), 2)}</strong></td>
    </tr>
  `).join("");

  const dcList = Array.isArray(note.dcNos) ? note.dcNos.join(", ") : "";
  const totVal = Number(note.totVal || 0);
  const taxableAmt = Number(note.taxableAmt || 0);
  const cgstAmt = Number(note.cgstAmt || 0);
  const sgstAmt = Number(note.sgstAmt || 0);
  const igstAmt = Number(note.igstAmt || 0);
  const otherChrg = Number(note.anyOtherChrg || 0);
  const roundOff = Number(note.roundOff || 0);

  const taxRows = [];
  if (taxableAmt > 0) taxRows.push(`<tr><td colspan="8" class="doc-num">Taxable Value</td><td class="doc-num">${fmtNum(taxableAmt, 2)}</td></tr>`);
  if (cgstAmt > 0) taxRows.push(`<tr><td colspan="8" class="doc-num">CGST (${fmtNum(note.cgstRate, 2)}%)</td><td class="doc-num">${fmtNum(cgstAmt, 2)}</td></tr>`);
  if (sgstAmt > 0) taxRows.push(`<tr><td colspan="8" class="doc-num">SGST (${fmtNum(note.sgstRate, 2)}%)</td><td class="doc-num">${fmtNum(sgstAmt, 2)}</td></tr>`);
  if (igstAmt > 0) taxRows.push(`<tr><td colspan="8" class="doc-num">IGST (${fmtNum(note.igstRate, 2)}%)</td><td class="doc-num">${fmtNum(igstAmt, 2)}</td></tr>`);
  if (otherChrg !== 0) taxRows.push(`<tr><td colspan="8" class="doc-num">Other Charges</td><td class="doc-num">${fmtNum(otherChrg, 2)}</td></tr>`);
  if (roundOff !== 0) taxRows.push(`<tr><td colspan="8" class="doc-num">Round Off</td><td class="doc-num">${fmtNum(roundOff, 2)}</td></tr>`);

  const bodyHtml = `
    <div class="doc-sheet">
      ${renderMasthead(company, { kicker: "GST Tax Invoice (Manufacturing)", title: "TAX INVOICE", subtitle: note.invNo, copyLabel: "ORIGINAL FOR RECIPIENT" })}
      <div class="doc-meta-grid">
        ${cardParty("Billed To / Customer", { name: note.custName || "-", address: note.custAddr || "", gstin: note.customerGstin || "" })}
        ${cardMeta("Invoice Metadata", [
          ["Invoice No.", note.invNo, true],
          ["Invoice Date", fmtDate(note.invDate)],
          ["D.C. Ref", dcList],
          ["P.O. Ref", note.poNo || ""],
          ["Payment Terms", note.payTerm || ""]
        ])}
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="doc-center" style="width:28px;">Sl</th>
            <th style="width:68px;">DC No</th>
            <th>Item Description</th>
            <th class="doc-center" style="width:52px;">HSN</th>
            <th class="doc-center" style="width:45px;">UOM</th>
            <th class="doc-num" style="width:64px;">Qty</th>
            <th class="doc-num" style="width:72px;">Rate</th>
            <th class="doc-num" style="width:46px;">Disc%</th>
            <th class="doc-num" style="width:88px;">Amount</th>
          </tr>
        </thead>
        <tbody>${rowsHtml || `<tr><td colspan="9" class="doc-center">No items</td></tr>`}</tbody>
        <tfoot>
          ${taxRows.join("")}
          <tr>
            <td colspan="8" class="doc-num"><strong>Grand Total</strong></td>
            <td class="doc-num"><strong>${fmtRs(totVal)}</strong></td>
          </tr>
        </tfoot>
      </table>
      <div class="doc-words-bar">
        <strong>Invoice Value in Words</strong>
        ${esc(numberToWordsINR(totVal))}
      </div>
      ${note.invRem ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${esc(note.invRem)}</div></div>` : ""}
      ${renderSignatures(company, { leftLabel: "Receiver's Signature", rightLabel: "Authorised Signatory" })}
    </div>
  `;
  return wrapStandaloneHtml({ title: `Tax Invoice - ${note.invNo}`, bodyHtml, size: "A4", orientation: "portrait" });
}

module.exports = {
  renderSalaryPayslip,
  renderSalaryRegister,
  renderStaffLoanStatement,
  renderAttendanceRegister,
  renderSubconDcIn,
  renderSubconScn,
  renderSubconInvoice,
  renderPaymentVoucher,
  renderReceiptVoucher,
  renderChequeLeaf,
  renderInspectionReport,
  renderStockPosition,
  renderMaterialIssue,
  renderToolCribStatement,
  renderScnGeneral,
  renderInterStoreTransfer,
  renderEstimationSheet,
  renderProductionSchedule,
  renderAssemblyRequirement,
  renderInternalWorkOrder,
  renderEnquiry,
  renderPurchaseOrder,
  renderQuotation,
  renderDeliveryChallan,
  renderGrn,
  renderScnPurch,
  renderInvPurch,
  renderTaxInvoiceMfg
};
