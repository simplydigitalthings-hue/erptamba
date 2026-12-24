"use strict";

const crypto = require("node:crypto");

/**
 * Tamba Smart-ERP — Wave 4: 1-Click Export Documentation Suite & Customer Order-Tracking Portal Engine
 * Pure calculators, printable HTML packet renderers, and Postgres persistence / token-scoped portal resolution.
 */

const INCOTERMS = Object.freeze(["EXW", "FOB", "CFR", "CIF", "DAP", "DDP"]);
const CURRENCIES = Object.freeze(["USD", "EUR", "GBP", "AED", "INR"]);
const SHIPMENT_STATUSES = Object.freeze(["DRAFT", "READY_TO_SHIP", "SHIPPED", "REALIZED"]);
const DOC_KINDS = Object.freeze(["commercial_invoice", "packing_list", "coo_lut_rohs", "mtc_31", "full_packet"]);

function round2(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

function fmt2(n) {
  return round2(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtOpt2(v) {
  if (v === null || v === undefined || v === "") return "-";
  const num = Number(v);
  if (!Number.isFinite(num)) return "-";
  return fmt2(num);
}

function toLocalIsoToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function escapeHtml(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const day = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return isValidIsoDate(s) ? s : "";
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) {
    const p = s.slice(0, 10);
    return isValidIsoDate(p) ? p : "";
  }
  return "";
}

function parseNonNegNumber(val, fieldName, { max = Infinity } = {}) {
  if (val === "" || val === null || val === undefined) return 0;
  if (typeof val === "boolean" || Array.isArray(val) || typeof val === "object") {
    const err = new Error(`${fieldName} must be a non-negative number.`);
    err.status = 400;
    throw err;
  }
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    const err = new Error(`${fieldName} must be a non-negative number.`);
    err.status = 400;
    throw err;
  }
  if (n > max) {
    const err = new Error(`${fieldName} cannot exceed ${max}.`);
    err.status = 400;
    throw err;
  }
  return n;
}

function parseOptionalPosInt(val) {
  if (val === "" || val === null || val === undefined) return null;
  if (typeof val === "boolean" || Array.isArray(val) || typeof val === "object") {
    const err = new Error(`Invalid positive integer ID: "${val}"`);
    err.status = 400;
    throw err;
  }
  const str = String(val).trim();
  if (!str) return null;
  const n = Number(str);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) {
    const err = new Error(`Invalid positive integer ID: "${val}"`);
    err.status = 400;
    throw err;
  }
  return n;
}

function parseStrictBool(val, defaultVal = true) {
  if (val === undefined || val === null || val === "") return defaultVal;
  if (val === true || val === 1 || val === "true" || val === "1") return true;
  if (val === false || val === 0 || val === "false" || val === "0") return false;
  const err = new Error(`Invalid boolean flag value: "${val}"`);
  err.status = 400;
  throw err;
}

function calculateExportCommercials({
  incoterm = "FOB",
  fobValueFx = 0,
  freightFx = 0,
  insuranceFx = 0,
  invoiceFxRate = 0,
  realizedFxRate = 0,
  rodtepPct = 0,
  drawbackPct = 0
} = {}) {
  const term = String(incoterm || "FOB").trim().toUpperCase();
  if (!INCOTERMS.includes(term)) {
    const err = new Error(`Unsupported Incoterm: "${term}". Allowed: ${INCOTERMS.join(", ")}`);
    err.status = 400;
    throw err;
  }

  const fob = round2(parseNonNegNumber(fobValueFx, "fobValueFx"));
  const freight = round2(parseNonNegNumber(freightFx, "freightFx"));
  const insurance = round2(parseNonNegNumber(insuranceFx, "insuranceFx"));
  const invRate = parseNonNegNumber(invoiceFxRate, "invoiceFxRate");
  const realRate = parseNonNegNumber(realizedFxRate, "realizedFxRate");
  const rodtep = parseNonNegNumber(rodtepPct, "rodtepPct", { max: 100 });
  const drawback = parseNonNegNumber(drawbackPct, "drawbackPct", { max: 100 });

  let invoiceValueFx = fob;
  if (term === "CFR") invoiceValueFx = round2(fob + freight);
  else if (term === "CIF" || term === "DAP" || term === "DDP") invoiceValueFx = round2(fob + freight + insurance);

  const fobValueInr = invRate > 0 ? round2(fob * invRate) : 0;
  const invoiceValueInr = invRate > 0 ? round2(invoiceValueFx * invRate) : 0;
  const realizedValueInr = realRate > 0 ? round2(invoiceValueFx * realRate) : 0;
  const fxGainLossInr = invRate > 0 && realRate > 0 ? round2(realizedValueInr - invoiceValueInr) : 0;

  // RoDTEP & Duty Drawback are legally computed on FOB INR value
  const rodtepInr = fobValueInr > 0 && rodtep > 0 ? round2((fobValueInr * rodtep) / 100) : 0;
  const drawbackInr = fobValueInr > 0 && drawback > 0 ? round2((fobValueInr * drawback) / 100) : 0;
  const totalIncentiveInr = round2(rodtepInr + drawbackInr);

  return {
    incoterm: term,
    fobValueFx: fob,
    freightFx: freight,
    insuranceFx: insurance,
    invoiceValueFx,
    fobValueInr,
    invoiceValueInr,
    realizedValueInr,
    fxGainLossInr,
    rodtepInr,
    drawbackInr,
    totalIncentiveInr
  };
}

function generatePortalToken() {
  return crypto.randomBytes(24).toString("hex");
}

function deriveOrderTimeline({
  po = null,
  poNoFallback = "",
  travelers = [],
  spectro = [],
  packing = [],
  invoices = [],
  shipment = null,
  allowInvoice = true
} = {}) {
  const hasPo = Boolean(po && (po.pono || po.poid));
  const resolvedPoNo = (po && po.pono) || (shipment && shipment.po_no) || poNoFallback || "";
  const hasTraveler = Array.isArray(travelers) && travelers.length > 0;
  const travelerDone = hasTraveler && travelers.every((t) => String(t.status || "").toUpperCase() === "COMPLETED");
  const hasSpectro = Array.isArray(spectro) && spectro.length > 0;
  const spectroFailed = hasSpectro && spectro.some((s) => ["FAIL", "REJECT", "REJECTED", "HOLD"].includes(String(s.qa_status || "").toUpperCase()));
  const spectroPassed = hasSpectro && !spectroFailed && spectro.some((s) => String(s.qa_status || "").toUpperCase() === "PASS");
  const hasPacking = Array.isArray(packing) && packing.length > 0;
  const shipmentStatus = String((shipment && shipment.status) || "").toUpperCase();
  const isShipped =
    ["SHIPPED", "REALIZED"].includes(shipmentStatus) ||
    Boolean(shipment && shipment.bl_awb_no) ||
    (hasPacking && packing.some((p) => String(p.status || "").toUpperCase() === "DISPATCHED"));
  const hasInvoice = Array.isArray(invoices) && invoices.length > 0;

  const stages = [
    {
      key: "ORDER_CONFIRMED",
      label: "Order Confirmed",
      status: hasPo || resolvedPoNo || shipment ? "done" : "pending",
      detail: resolvedPoNo ? `PO ${resolvedPoNo}` : "Order registered",
      date: toIsoDate(po && po.podate) || toIsoDate(shipment && shipment.shipment_date) || ""
    },
    {
      key: "MACHINING",
      label: "Machining & Production",
      status: travelerDone ? "done" : (hasTraveler ? "in_progress" : (hasPacking || isShipped ? "done" : "pending")),
      detail: hasTraveler
        ? `${travelers.length} route card(s) — ${travelers[0].current_stage_name || travelers[0].status || "Active"}`
        : (hasPacking || isShipped ? "Production completed" : "Scheduled"),
      date: hasTraveler ? toIsoDate(travelers[0].updated_at) : ""
    },
    {
      key: "QC_SPECTRO",
      label: "QC & Spectro 3.1 MTC",
      status: spectroFailed ? "in_progress" : (spectroPassed ? "done" : (hasSpectro ? "in_progress" : (isShipped ? "done" : "pending"))),
      detail: hasSpectro
        ? `Heat ${spectro[0].heat_no || ""} (${spectro[0].qa_status || "TESTED"})`
        : (isShipped ? "Cleared for dispatch" : "Pending lab verification"),
      date: hasSpectro ? toIsoDate(spectro[0].sample_date) : ""
    },
    {
      key: "PACKED",
      label: "Export Packing & Crates",
      status: hasPacking || isShipped ? "done" : "pending",
      detail: hasPacking
        ? `${packing[0].packing_no || "Packed"} — ${packing[0].total_crates || 0} crate(s), ${packing[0].total_qty_pieces || 0} pcs`
        : (isShipped ? "Export packed" : "Not packed yet"),
      date: hasPacking ? toIsoDate(packing[0].packing_date) : ""
    },
    {
      key: "DISPATCHED",
      label: "Dispatched / Shipped",
      status: isShipped ? "done" : (hasInvoice ? "in_progress" : "pending"),
      detail: shipment && shipment.bl_awb_no
        ? `BL/AWB ${shipment.bl_awb_no}`
        : (isShipped
          ? "Dispatched"
          : (hasInvoice ? (allowInvoice ? `Invoice ${invoices[0].invno}` : "Ready for dispatch") : "Pending dispatch")),
      date: toIsoDate(shipment && shipment.shipping_bill_date) || toIsoDate(invoices[0] && invoices[0].invdate) || ""
    }
  ];

  const doneCount = stages.filter((s) => s.status === "done").length;
  const activeStage = stages.find((s) => s.status === "in_progress") || [...stages].reverse().find((s) => s.status === "done") || stages[0];
  const progressPct = Math.round((doneCount / stages.length) * 100);

  return {
    currentStage: activeStage.key,
    currentLabel: activeStage.label,
    progressPct,
    stages
  };
}

function renderExportPacketHtml({
  docKind = "commercial_invoice",
  shipment = {},
  company = {},
  items = [],
  packing = null,
  crates = [],
  spectro = null
} = {}) {
  const kind = String(docKind || "commercial_invoice").toLowerCase();
  const ccy = escapeHtml(shipment.currency || "USD");
  const term = escapeHtml(shipment.incoterm || "FOB");
  const compName = escapeHtml(company.name || "Exporter");
  const compAddr = escapeHtml(company.address || "");
  const compGstin = escapeHtml(company.gstin || "");
  const compPan = escapeHtml(company.pan || "");
  const lutNo = escapeHtml(shipment.lut_no || company.lutNo || "");

  const invoiceSection = `
    <div class="doc-sheet">
      <div class="doc-top">
        <div>
          <div class="doc-kicker">EXPORT COMMERCIAL INVOICE</div>
          <h1>${compName}</h1>
          <div class="muted">${compAddr}</div>
          <div class="muted">${compGstin ? `GSTIN: ${compGstin}` : ""}${compPan ? ` | PAN: ${compPan}` : ""}${lutNo ? ` | LUT: ${lutNo}` : ""}</div>
        </div>
        <div class="meta-box">
          <div><strong>Invoice / Shipment:</strong> ${escapeHtml(shipment.invoice_no || shipment.shipment_no || "-")}</div>
          <div><strong>Date:</strong> ${escapeHtml(toIsoDate(shipment.shipment_date) || "-")}</div>
          <div><strong>Buyer PO:</strong> ${escapeHtml(shipment.po_no || "-")}</div>
          <div><strong>Incoterm / Ccy:</strong> ${term} / ${ccy}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="box">
          <div class="box-title">Consignee / Buyer</div>
          <div><strong>${escapeHtml(shipment.customer_name || "-")}</strong></div>
          <div>${escapeHtml(shipment.buyer_country || "")}</div>
          <div>Final Destination: ${escapeHtml(shipment.final_destination || shipment.port_of_discharge || "-")}</div>
        </div>
        <div class="box">
          <div class="box-title">Logistics &amp; Customs</div>
          <div>Port of Loading: ${escapeHtml(shipment.port_of_loading || "-")}</div>
          <div>Port of Discharge: ${escapeHtml(shipment.port_of_discharge || "-")}</div>
          <div>Vessel / Flight: ${escapeHtml(shipment.vessel_flight || "-")} | BL/AWB: ${escapeHtml(shipment.bl_awb_no || "-")}</div>
          <div>Shipping Bill: ${escapeHtml(shipment.shipping_bill_no || "-")}${shipment.shipping_bill_date ? ` (${escapeHtml(toIsoDate(shipment.shipping_bill_date))})` : ""}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr><th>#</th><th>Part Code</th><th>Description</th><th>HSN</th><th class="num">Qty</th><th class="num">Rate (${ccy})</th><th class="num">Amount (${ccy})</th></tr>
        </thead>
        <tbody>
          ${items.length ? items.map((it, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td>${escapeHtml(it.code || "-")}</td>
              <td>${escapeHtml(it.name || "Precision Brass Component")}</td>
              <td>${escapeHtml(it.hsn || shipment.hs_code_summary || "-")}</td>
              <td class="num">${escapeHtml(it.qty || 0)}</td>
              <td class="num">${fmt2(it.rate)}</td>
              <td class="num">${fmt2(it.amount)}</td>
            </tr>
          `).join("") : `
            <tr>
              <td>1</td>
              <td>-</td>
              <td>Precision Brass Components (As per PO ${escapeHtml(shipment.po_no || "-")})</td>
              <td>${escapeHtml(shipment.hs_code_summary || "-")}</td>
              <td class="num">-</td>
              <td class="num">-</td>
              <td class="num">${fmt2(shipment.fob_value_fx)}</td>
            </tr>
          `}
        </tbody>
      </table>

      <div class="totals">
        <div><span>${term === "EXW" ? "Ex-Works (EXW) Value" : "FOB Value"} (${ccy})</span><strong>${fmt2(shipment.fob_value_fx)}</strong></div>
        ${["CFR", "CIF", "DAP", "DDP"].includes(term) && Number(shipment.freight_fx) > 0 ? `<div><span>Freight (${ccy})</span><strong>${fmt2(shipment.freight_fx)}</strong></div>` : ""}
        ${["CIF", "DAP", "DDP"].includes(term) && Number(shipment.insurance_fx) > 0 ? `<div><span>Insurance (${ccy})</span><strong>${fmt2(shipment.insurance_fx)}</strong></div>` : ""}
        <div class="grand"><span>Total ${term} Invoice Value (${ccy})</span><strong>${ccy} ${fmt2(shipment.invoice_value_fx || shipment.fob_value_fx)}</strong></div>
      </div>

      <div class="foot-note">
        <strong>LUT Declaration:</strong> Supply meant for export under Bond or Letter of Undertaking without payment of Integrated Tax (IGST)${lutNo ? ` — LUT Ref: ${lutNo}` : ""}.
        ${company.bankName ? `<br><strong>Remittance Bank:</strong> ${escapeHtml(company.bankName)} | A/C: ${escapeHtml(company.bankAcNo || "-")} | IFSC: ${escapeHtml(company.bankIfsc || "-")}` : ""}
      </div>
    </div>
  `;

  const packingSection = `
    <div class="doc-sheet">
      <div class="doc-top">
        <div>
          <div class="doc-kicker">EXPORT PACKING LIST (CRATE &amp; CBM)</div>
          <h1>${compName}</h1>
          <div class="muted">Buyer: ${escapeHtml(shipment.customer_name || "-")} (${escapeHtml(shipment.buyer_country || "-")})</div>
        </div>
        <div class="meta-box">
          <div><strong>Packing Slip:</strong> ${escapeHtml((packing && packing.packing_no) || shipment.packing_no || "-")}</div>
          <div><strong>Invoice Ref:</strong> ${escapeHtml(shipment.invoice_no || shipment.shipment_no || "-")}</div>
          <div><strong>ISPM-15 Cert:</strong> ${escapeHtml((packing && packing.fumigation_cert) || "-")}</div>
          <div><strong>Shipping Marks:</strong> ${escapeHtml((packing && packing.shipping_marks) || "-")}</div>
        </div>
      </div>
      <table>
        <thead>
          <tr><th>Crate #</th><th>Crate Type</th><th>Dimensions (cm)</th><th class="num">Boxes</th><th class="num">Net Wt (kg)</th><th class="num">Gross Wt (kg)</th><th class="num">CBM</th></tr>
        </thead>
        <tbody>
          ${crates.length ? crates.map((cr) => `
            <tr>
              <td>${escapeHtml(cr.crate_no || "-")}</td>
              <td>${escapeHtml(cr.crate_type || "ISPM-15 Wooden Crate")}</td>
              <td>${escapeHtml(cr.length_cm || 0)} x ${escapeHtml(cr.width_cm || 0)} x ${escapeHtml(cr.height_cm || 0)}</td>
              <td class="num">${escapeHtml(cr.total_boxes || 0)}</td>
              <td class="num">${fmt2(cr.net_weight_kg)}</td>
              <td class="num">${fmt2(cr.gross_weight_kg)}</td>
              <td class="num">${Number(cr.cbm || 0).toFixed(3)}</td>
            </tr>
          `).join("") : `
            <tr>
              <td colspan="7" class="muted">
                ${packing
                  ? `Summary: ${escapeHtml(packing.total_crates || 0)} Crate(s) | ${escapeHtml(packing.total_cartons || 0)} Box(es) | ${escapeHtml(packing.total_qty_pieces || 0)} Pcs | Net ${fmt2(packing.total_net_weight_kg)} kg | Gross ${fmt2(packing.dispatch_gross_weight_kg || packing.total_gross_weight_kg)} kg | CBM ${Number(packing.total_cbm || 0).toFixed(3)}`
                  : "No packing consignment linked yet. Link a Packing Slip in Export Shipments to populate crate weights & CBM."}
              </td>
            </tr>
          `}
        </tbody>
      </table>
    </div>
  `;

  const originText = escapeHtml(company.stateName ? `${company.stateName}, India` : "India");
  const spectroQaPassed = Boolean(spectro && String(spectro.qa_status || "").toUpperCase() === "PASS");
  const rohsLine = !spectro
    ? "Pending Lab Verification — No Spectro Heat Analysis linked yet."
    : (spectroQaPassed && spectro.rohs_compliant === true && spectro.reach_compliant === true
      ? `Materials verified compliant with EU RoHS 3 (2015/863/EU)${spectro.rohs_exemption ? ` (Exemption: ${escapeHtml(spectro.rohs_exemption)})` : ""} and REACH SVHC${spectro.alloy_grade ? ` for alloy grade <strong>${escapeHtml(spectro.alloy_grade)}</strong>` : ""}.`
      : `Non-Compliant / Pending QC Sign-off (QA: ${escapeHtml(spectro.qa_status || "PENDING")}, RoHS: ${spectro.rohs_compliant ? "PASS" : "CHECK"}, REACH: ${spectro.reach_compliant ? "PASS" : "CHECK"}).`);

  const cooSection = `
    <div class="doc-sheet">
      <div class="doc-top">
        <div>
          <div class="doc-kicker">CERTIFICATE OF ORIGIN / LUT / RoHS &amp; REACH DECLARATION</div>
          <h1>${compName}</h1>
          <div class="muted">${compAddr}</div>
          <div class="muted">Consignee / Buyer: <strong>${escapeHtml(shipment.customer_name || "-")}</strong> (${escapeHtml(shipment.buyer_country || "-")})</div>
        </div>
        <div class="meta-box">
          <div><strong>Shipment:</strong> ${escapeHtml(shipment.shipment_no || "-")}</div>
          <div><strong>Date:</strong> ${escapeHtml(toIsoDate(shipment.shipment_date) || "-")}</div>
          <div><strong>HS Code:</strong> ${escapeHtml(shipment.hs_code_summary || "-")}</div>
        </div>
      </div>
      <div class="box" style="margin-top:12px;line-height:1.6;">
        <p><strong>1. Country of Origin:</strong> We hereby certify that all goods covered under Reference <strong>${escapeHtml(shipment.invoice_no || shipment.shipment_no || "-")}</strong> (Buyer PO: <strong>${escapeHtml(shipment.po_no || "-")}</strong>) are manufactured in <strong>${originText}</strong>.</p>
        <p><strong>2. GST LUT Undertaking:</strong> ${lutNo ? `Exported under LUT <strong>${lutNo}</strong> without payment of IGST under Section 16(3)(a) of the IGST Act, 2017.` : "LUT reference not specified on this shipment."}</p>
        <p><strong>3. RoHS / REACH Status:</strong> ${rohsLine}</p>
      </div>
      <div class="sign-row">
        <div>For <strong>${compName}</strong><br><br>Authorized Signatory</div>
      </div>
    </div>
  `;

  const mtcSection = `
    <div class="doc-sheet">
      <div class="doc-top">
        <div>
          <div class="doc-kicker">EN 10204 3.1 MATERIAL TEST CERTIFICATE (SPECTRO LAB)</div>
          <h1>${compName}</h1>
          <div class="muted">Customer: ${escapeHtml(shipment.customer_name || "-")} | PO: ${escapeHtml(shipment.po_no || "-")}</div>
        </div>
        <div class="meta-box">
          <div><strong>Heat / Melt No:</strong> ${escapeHtml((spectro && spectro.heat_no) || (packing && packing.heat_no) || "-")}</div>
          <div><strong>Alloy Grade:</strong> ${escapeHtml((spectro && spectro.alloy_grade) || "-")}</div>
          <div><strong>Sample Date:</strong> ${escapeHtml(toIsoDate(spectro && spectro.sample_date) || "-")}</div>
          <div><strong>QA Status:</strong> ${escapeHtml((spectro && spectro.qa_status) || "PENDING")}</div>
        </div>
      </div>
      ${spectro ? `
        <table>
          <thead><tr><th>Cu %</th><th>Zn %</th><th>Pb %</th><th>Fe %</th><th>Sn %</th><th>Ni %</th><th>Al %</th><th>RoHS</th><th>REACH</th></tr></thead>
          <tbody>
            <tr>
              <td class="num">${fmtOpt2(spectro.cu_pct)}</td>
              <td class="num">${fmtOpt2(spectro.zn_pct)}</td>
              <td class="num">${fmtOpt2(spectro.pb_pct)}</td>
              <td class="num">${fmtOpt2(spectro.fe_pct)}</td>
              <td class="num">${fmtOpt2(spectro.sn_pct)}</td>
              <td class="num">${fmtOpt2(spectro.ni_pct)}</td>
              <td class="num">${fmtOpt2(spectro.al_pct)}</td>
              <td>${spectro.rohs_compliant ? "COMPLIANT" : "CHECK"}</td>
              <td>${spectro.reach_compliant ? "COMPLIANT" : "CHECK"}</td>
            </tr>
          </tbody>
        </table>
      ` : `<div class="box muted" style="margin-top:12px;">No Spectro Heat Analysis record linked to this shipment's Heat/Batch number yet.</div>`}
    </div>
  `;

  let bodyHtml = invoiceSection;
  if (kind === "packing_list") bodyHtml = packingSection;
  else if (kind === "coo_lut_rohs") bodyHtml = cooSection;
  else if (kind === "mtc_31") bodyHtml = mtcSection;
  else if (kind === "full_packet") bodyHtml = [invoiceSection, packingSection, cooSection, mtcSection].join('<div class="page-break"></div>');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Export Document — ${escapeHtml(shipment.shipment_no || shipment.invoice_no || "Tamba ERP")}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111827; background: #f3f4f6; margin: 0; padding: 20px; }
    .doc-sheet { max-width: 860px; margin: 0 auto 20px; background: #ffffff; border: 1px solid #d1d5db; border-radius: 8px; padding: 24px 28px; }
    .doc-top { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 14px; }
    .doc-kicker { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; color: #1d4ed8; margin-bottom: 4px; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    .muted { font-size: 12.5px; color: #4b5563; }
    .meta-box { font-size: 12.5px; line-height: 1.55; text-align: right; min-width: 240px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .box { border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px 12px; font-size: 12.5px; line-height: 1.5; }
    .box-title { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #1d4ed8; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12.5px; }
    th, td { border: 1px solid #d1d5db; padding: 7px 9px; text-align: left; }
    th { background: #f8fafc; font-size: 11px; text-transform: uppercase; color: #374151; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .totals { max-width: 340px; margin: 14px 0 0 auto; font-size: 13px; }
    .totals > div { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px solid #e5e7eb; }
    .totals > div.grand { font-size: 15px; border-top: 2px solid #111827; border-bottom: 2px solid #111827; margin-top: 4px; padding: 8px 0; }
    .foot-note { margin-top: 16px; padding: 10px 12px; background: #f8fafc; border-left: 3px solid #1d4ed8; font-size: 12px; line-height: 1.5; }
    .sign-row { margin-top: 32px; display: flex; justify-content: flex-end; text-align: right; font-size: 13px; }
    .page-break { page-break-after: always; height: 1px; }
    .print-bar { max-width: 860px; margin: 0 auto 14px; display: flex; justify-content: flex-end; }
    .print-btn { background: #1d4ed8; color: #fff; border: none; border-radius: 6px; padding: 8px 16px; font-weight: 600; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .print-bar { display: none; } .doc-sheet { border: none; margin: 0; padding: 12px; } }
  </style>
</head>
<body>
  <div class="print-bar"><button class="print-btn" onclick="window.print()">Print / Save PDF</button></div>
  ${bodyHtml}
</body>
</html>`;
}

function renderPublicPortalPageHtml(token) {
  const safeTok = escapeHtml(token);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Live Order Tracking Portal</title>
  <style>
    :root { --bg: #f1f5f9; --surface: #ffffff; --ink: #0f172a; --muted: #64748b; --border: #e2e8f0; --accent: #2563eb; --ok: #16a34a; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: var(--bg); color: var(--ink); padding: 20px; }
    .wrap { max-width: 900px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 20px 22px; }
    .kicker { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); }
    h1 { margin: 4px 0 6px; font-size: 22px; }
    .muted { color: var(--muted); font-size: 13px; }
    .progress-bar { height: 10px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin: 12px 0; }
    .progress-fill { height: 100%; background: var(--accent); transition: width 0.3s ease; }
    .stages { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 14px; }
    .stage { border: 1px solid var(--border); border-radius: 10px; padding: 12px; }
    .stage.done { border-color: rgba(22,163,74,0.4); background: rgba(22,163,74,0.06); }
    .stage.in_progress { border-color: rgba(37,99,235,0.45); background: rgba(37,99,235,0.06); }
    .stage-badge { font-size: 10px; font-weight: 700; text-transform: uppercase; color: var(--muted); }
    .stage.done .stage-badge { color: var(--ok); }
    .stage.in_progress .stage-badge { color: var(--accent); }
    .stage-name { font-size: 13.5px; font-weight: 700; margin: 4px 0; }
    .stage-detail { font-size: 12px; color: var(--muted); }
    .docs { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
    .doc-btn { display: inline-block; padding: 9px 15px; border-radius: 8px; background: var(--accent); color: #fff; text-decoration: none; font-size: 13px; font-weight: 600; }
    .meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 12px; }
    .meta-item { background: #f8fafc; border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; }
    .meta-label { font-size: 11px; text-transform: uppercase; color: var(--muted); font-weight: 700; }
    .meta-val { font-size: 14px; font-weight: 700; margin-top: 3px; }
    .err { color: #dc2626; font-weight: 600; }
  </style>
</head>
<body>
  <div id="portal-root" class="wrap"><div class="card">Loading live order status...</div></div>
  <script>
    (function () {
      const token = ${JSON.stringify(safeTok)};
      function esc(v) {
        return String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
      }
      fetch("/api/public/track/" + encodeURIComponent(token))
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          const root = document.getElementById("portal-root");
          if (!res.ok || !res.d.ok) {
            root.innerHTML = '<div class="card"><div class="err">This tracking link is invalid, expired, or has been revoked.</div></div>';
            return;
          }
          const data = res.d.data;
          const tl = data.timeline;
          const sh = data.shipment || {};
          const docs = [];
          if (data.permissions.allowInvoice) docs.push('<a class="doc-btn" target="_blank" rel="noopener" href="/api/public/track/' + encodeURIComponent(token) + '/doc/commercial_invoice">Commercial Invoice</a>');
          if (data.permissions.allowPacking) docs.push('<a class="doc-btn" target="_blank" rel="noopener" href="/api/public/track/' + encodeURIComponent(token) + '/doc/packing_list">Export Packing List</a>');
          if (data.permissions.allowMtc) docs.push('<a class="doc-btn" target="_blank" rel="noopener" href="/api/public/track/' + encodeURIComponent(token) + '/doc/mtc_31">EN 10204 3.1 MTC</a>');
          if (data.permissions.allowCoo) docs.push('<a class="doc-btn" target="_blank" rel="noopener" href="/api/public/track/' + encodeURIComponent(token) + '/doc/coo_lut_rohs">COO / RoHS Declaration</a>');

          root.innerHTML =
            '<div class="card">' +
              '<div class="kicker">LIVE CUSTOMER ORDER TRACKING</div>' +
              '<h1>' + esc(data.company.name) + '</h1>' +
              '<div class="muted">Prepared for <strong>' + esc(data.customerName) + '</strong>' + (data.poNo ? ' | Buyer PO: <strong>' + esc(data.poNo) + '</strong>' : '') + '</div>' +
              '<div class="meta-grid">' +
                '<div class="meta-item"><div class="meta-label">Current Stage</div><div class="meta-val">' + esc(tl.currentLabel) + ' (' + esc(tl.progressPct) + '%)</div></div>' +
                '<div class="meta-item"><div class="meta-label">Shipment / Invoice</div><div class="meta-val">' + esc(sh.invoice_no || sh.shipment_no || "In Production") + '</div></div>' +
                '<div class="meta-item"><div class="meta-label">Incoterm / Port</div><div class="meta-val">' + esc((sh.incoterm || "-") + (sh.port_of_discharge ? " / " + sh.port_of_discharge : "")) + '</div></div>' +
                '<div class="meta-item"><div class="meta-label">BL / AWB Ref</div><div class="meta-val">' + esc(sh.bl_awb_no || "Pending") + '</div></div>' +
              '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="kicker">ORDER PROGRESS TIMELINE</div>' +
              '<div class="progress-bar"><div class="progress-fill" style="width:' + Number(tl.progressPct || 0) + '%"></div></div>' +
              '<div class="stages">' +
                tl.stages.map(function (st) {
                  return '<div class="stage ' + esc(st.status) + '">' +
                    '<div class="stage-badge">' + esc(st.status.replace("_", " ")) + '</div>' +
                    '<div class="stage-name">' + esc(st.label) + '</div>' +
                    '<div class="stage-detail">' + esc(st.detail) + (st.date ? '<br>' + esc(st.date) : '') + '</div>' +
                  '</div>';
                }).join("") +
              '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="kicker">EXPORT &amp; QUALITY DOCUMENTS</div>' +
              '<div class="muted">Click any document below to open a printable A4 view or save as PDF.</div>' +
              '<div class="docs">' + docs.join("") + '</div>' +
            '</div>';
        })
        .catch(function () {
          document.getElementById("portal-root").innerHTML = '<div class="card"><div class="err">Unable to load tracking status. Please try again.</div></div>';
        });
    })();
  </script>
</body>
</html>`;
}

// ============================================================================
// POSTGRES PERSISTENCE & LIVE ERP QUERIES
// ============================================================================

let _tablesPromise = null;

function ensureTables(pool) {
  if (!_tablesPromise) {
    _tablesPromise = pool.query(`
      CREATE TABLE IF NOT EXISTS export_shipments (
        id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        factory_id integer NOT NULL REFERENCES factories(id),
        year_label text NOT NULL DEFAULT '',
        shipment_no text NOT NULL,
        shipment_date date NOT NULL DEFAULT CURRENT_DATE,
        po_id integer,
        po_no text NOT NULL DEFAULT '',
        invoice_id integer,
        invoice_no text NOT NULL DEFAULT '',
        packing_id integer,
        packing_no text NOT NULL DEFAULT '',
        customer_id integer,
        customer_name text NOT NULL DEFAULT '',
        buyer_country text NOT NULL DEFAULT '',
        currency text NOT NULL DEFAULT 'USD',
        incoterm text NOT NULL DEFAULT 'FOB',
        port_of_loading text NOT NULL DEFAULT '',
        port_of_discharge text NOT NULL DEFAULT '',
        final_destination text NOT NULL DEFAULT '',
        vessel_flight text NOT NULL DEFAULT '',
        shipping_bill_no text NOT NULL DEFAULT '',
        shipping_bill_date date,
        bl_awb_no text NOT NULL DEFAULT '',
        lut_no text NOT NULL DEFAULT '',
        hs_code_summary text NOT NULL DEFAULT '',
        fob_value_fx double precision NOT NULL DEFAULT 0,
        freight_fx double precision NOT NULL DEFAULT 0,
        insurance_fx double precision NOT NULL DEFAULT 0,
        invoice_value_fx double precision NOT NULL DEFAULT 0,
        invoice_fx_rate double precision NOT NULL DEFAULT 0,
        realized_fx_rate double precision NOT NULL DEFAULT 0,
        realized_date date,
        firc_no text NOT NULL DEFAULT '',
        rodtep_pct double precision NOT NULL DEFAULT 0,
        drawback_pct double precision NOT NULL DEFAULT 0,
        status text NOT NULL DEFAULT 'DRAFT',
        remarks text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_export_shipments_factory ON export_shipments (factory_id, year_label, shipment_date DESC);

      CREATE TABLE IF NOT EXISTS customer_portal_tokens (
        id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        factory_id integer NOT NULL REFERENCES factories(id),
        year_label text NOT NULL DEFAULT '',
        token text NOT NULL UNIQUE,
        customer_id integer,
        customer_name text NOT NULL DEFAULT '',
        po_id integer,
        po_no text NOT NULL DEFAULT '',
        shipment_id integer,
        allow_invoice boolean NOT NULL DEFAULT true,
        allow_packing boolean NOT NULL DEFAULT true,
        allow_mtc boolean NOT NULL DEFAULT true,
        allow_coo boolean NOT NULL DEFAULT true,
        expires_at timestamptz,
        revoked_at timestamptz,
        view_count integer NOT NULL DEFAULT 0,
        last_viewed_at timestamptz,
        created_by text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE customer_portal_tokens ADD COLUMN IF NOT EXISTS allow_coo boolean NOT NULL DEFAULT true;
      CREATE INDEX IF NOT EXISTS idx_portal_tokens_factory ON customer_portal_tokens (factory_id, year_label, created_at DESC);
    `).catch((err) => {
      _tablesPromise = null;
      throw err;
    });
  }
  return _tablesPromise;
}

async function getExportCompanyProfile(pool, { factoryId, yearLabel }) {
  const [facRes, miscRes] = await Promise.all([
    pool.query("SELECT name, gstin, state_name FROM factories WHERE id = $1 LIMIT 1", [factoryId]),
    pool.query(
      `SELECT print_head, print_short_addr, my_pan_no, lut_no, lut_upto, bank_name, bank_ac_no, bank_ifsc, bank_branch
       FROM misc WHERE factory_id = $1 AND year_label = $2 LIMIT 1`,
      [factoryId, yearLabel]
    )
  ]);
  const fac = facRes.rows[0] || {};
  const misc = miscRes.rows[0] || {};
  const firstPrintLine = String(misc.print_head || "").split(/\r?\n/)[0].trim();
  return {
    name: String(fac.name || firstPrintLine || "Tamba ERP").trim(),
    gstin: String(fac.gstin || "").trim(),
    stateName: String(fac.state_name || "").trim(),
    pan: String(misc.my_pan_no || "").trim(),
    address: String(misc.print_short_addr || "").trim(),
    lutNo: String(misc.lut_no || "").trim(),
    lutUpto: toIsoDate(misc.lut_upto),
    bankName: String(misc.bank_name || "").trim(),
    bankAcNo: String(misc.bank_ac_no || "").trim(),
    bankIfsc: String(misc.bank_ifsc || "").trim(),
    bankBranch: String(misc.bank_branch || "").trim()
  };
}

async function listExportShipments(pool, { factoryId, yearLabel }) {
  await ensureTables(pool);
  const res = await pool.query(
    `SELECT * FROM export_shipments
     WHERE factory_id = $1 AND year_label = $2
     ORDER BY shipment_date DESC, id DESC`,
    [factoryId, yearLabel]
  );
  return res.rows.map((row) => ({
    ...row,
    shipment_date: toIsoDate(row.shipment_date),
    shipping_bill_date: toIsoDate(row.shipping_bill_date),
    realized_date: toIsoDate(row.realized_date),
    commercials: calculateExportCommercials({
      incoterm: row.incoterm,
      fobValueFx: row.fob_value_fx,
      freightFx: row.freight_fx,
      insuranceFx: row.insurance_fx,
      invoiceFxRate: row.invoice_fx_rate,
      realizedFxRate: row.realized_fx_rate,
      rodtepPct: row.rodtep_pct,
      drawbackPct: row.drawback_pct
    })
  }));
}

async function getExportShipment(pool, { factoryId, yearLabel, id }) {
  await ensureTables(pool);
  const sid = parseOptionalPosInt(id);
  if (!sid) return null;
  const res = await pool.query(
    `SELECT * FROM export_shipments WHERE factory_id = $1 AND year_label = $2 AND id = $3`,
    [factoryId, yearLabel, sid]
  );
  return res.rows[0] || null;
}

async function saveExportShipment(pool, { factoryId, yearLabel, ...body }) {
  await ensureTables(pool);
  const shipmentNo = String(body.shipment_no || "").trim().slice(0, 60);
  if (!shipmentNo) {
    const err = new Error("Shipment No. is required.");
    err.status = 400;
    throw err;
  }
  const customerName = String(body.customer_name || "").trim().slice(0, 160);
  if (!customerName) {
    const err = new Error("Customer / Buyer Name is required.");
    err.status = 400;
    throw err;
  }

  const shipmentDate = body.shipment_date ? toIsoDate(body.shipment_date) : toLocalIsoToday();
  if (!shipmentDate) {
    const err = new Error("Invalid Shipment Date.");
    err.status = 400;
    throw err;
  }
  const sbDate = body.shipping_bill_date ? toIsoDate(body.shipping_bill_date) : null;
  if (body.shipping_bill_date && !sbDate) {
    const err = new Error("Invalid Shipping Bill Date.");
    err.status = 400;
    throw err;
  }
  const realizedDate = body.realized_date ? toIsoDate(body.realized_date) : null;
  if (body.realized_date && !realizedDate) {
    const err = new Error("Invalid Realized Date.");
    err.status = 400;
    throw err;
  }

  const currency = String(body.currency || "USD").trim().toUpperCase();
  if (!CURRENCIES.includes(currency)) {
    const err = new Error(`Unsupported currency: "${currency}"`);
    err.status = 400;
    throw err;
  }
  const status = String(body.status || "DRAFT").trim().toUpperCase();
  if (!SHIPMENT_STATUSES.includes(status)) {
    const err = new Error(`Unsupported shipment status: "${status}"`);
    err.status = 400;
    throw err;
  }

  const comm = calculateExportCommercials({
    incoterm: body.incoterm || "FOB",
    fobValueFx: body.fob_value_fx,
    freightFx: body.freight_fx,
    insuranceFx: body.insurance_fx,
    invoiceFxRate: body.invoice_fx_rate,
    realizedFxRate: body.realized_fx_rate,
    rodtepPct: body.rodtep_pct,
    drawbackPct: body.drawback_pct
  });

  const existingId = parseOptionalPosInt(body.id);
  const params = [
    factoryId,
    yearLabel,
    shipmentNo,
    shipmentDate,
    parseOptionalPosInt(body.po_id),
    String(body.po_no || "").trim().slice(0, 80),
    parseOptionalPosInt(body.invoice_id),
    String(body.invoice_no || "").trim().slice(0, 80),
    parseOptionalPosInt(body.packing_id),
    String(body.packing_no || "").trim().slice(0, 80),
    parseOptionalPosInt(body.customer_id),
    customerName,
    String(body.buyer_country || "").trim().slice(0, 80),
    currency,
    comm.incoterm,
    String(body.port_of_loading || "").trim().slice(0, 100),
    String(body.port_of_discharge || "").trim().slice(0, 100),
    String(body.final_destination || "").trim().slice(0, 100),
    String(body.vessel_flight || "").trim().slice(0, 100),
    String(body.shipping_bill_no || "").trim().slice(0, 80),
    sbDate,
    String(body.bl_awb_no || "").trim().slice(0, 80),
    String(body.lut_no || "").trim().slice(0, 80),
    String(body.hs_code_summary || "").trim().slice(0, 80),
    comm.fobValueFx,
    comm.freightFx,
    comm.insuranceFx,
    comm.invoiceValueFx,
    parseNonNegNumber(body.invoice_fx_rate, "invoice_fx_rate"),
    parseNonNegNumber(body.realized_fx_rate, "realized_fx_rate"),
    realizedDate,
    String(body.firc_no || "").trim().slice(0, 80),
    parseNonNegNumber(body.rodtep_pct, "rodtep_pct"),
    parseNonNegNumber(body.drawback_pct, "drawback_pct"),
    status,
    String(body.remarks || "").trim().slice(0, 500)
  ];

  if (existingId) {
    params.push(existingId);
    const upd = await pool.query(
      `UPDATE export_shipments SET
         shipment_no = $3, shipment_date = $4, po_id = $5, po_no = $6,
         invoice_id = $7, invoice_no = $8, packing_id = $9, packing_no = $10,
         customer_id = $11, customer_name = $12, buyer_country = $13, currency = $14,
         incoterm = $15, port_of_loading = $16, port_of_discharge = $17, final_destination = $18,
         vessel_flight = $19, shipping_bill_no = $20, shipping_bill_date = $21, bl_awb_no = $22,
         lut_no = $23, hs_code_summary = $24, fob_value_fx = $25, freight_fx = $26,
         insurance_fx = $27, invoice_value_fx = $28, invoice_fx_rate = $29, realized_fx_rate = $30,
         realized_date = $31, firc_no = $32, rodtep_pct = $33, drawback_pct = $34,
         status = $35, remarks = $36, updated_at = now()
       WHERE factory_id = $1 AND year_label = $2 AND id = $37
       RETURNING *`,
      params
    );
    if (!upd.rowCount) {
      const err = new Error("Export shipment not found.");
      err.status = 404;
      throw err;
    }
    return upd.rows[0];
  }

  const ins = await pool.query(
    `INSERT INTO export_shipments (
       factory_id, year_label, shipment_no, shipment_date, po_id, po_no,
       invoice_id, invoice_no, packing_id, packing_no, customer_id, customer_name,
       buyer_country, currency, incoterm, port_of_loading, port_of_discharge, final_destination,
       vessel_flight, shipping_bill_no, shipping_bill_date, bl_awb_no, lut_no, hs_code_summary,
       fob_value_fx, freight_fx, insurance_fx, invoice_value_fx, invoice_fx_rate, realized_fx_rate,
       realized_date, firc_no, rodtep_pct, drawback_pct, status, remarks
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
       $19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36
     ) RETURNING *`,
    params
  );
  return ins.rows[0];
}

async function deleteExportShipment(pool, { factoryId, yearLabel, id }) {
  await ensureTables(pool);
  const sid = parseOptionalPosInt(id);
  if (!sid) {
    const err = new Error("Valid shipment id is required.");
    err.status = 400;
    throw err;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = await client.query(
      `DELETE FROM export_shipments WHERE factory_id = $1 AND year_label = $2 AND id = $3 RETURNING id, shipment_no`,
      [factoryId, yearLabel, sid]
    );
    if (!del.rowCount) {
      await client.query("ROLLBACK");
      const err = new Error("Export shipment not found.");
      err.status = 404;
      throw err;
    }
    await client.query(
      `UPDATE customer_portal_tokens SET revoked_at = now()
       WHERE factory_id = $1 AND year_label = $2 AND shipment_id = $3 AND revoked_at IS NULL`,
      [factoryId, yearLabel, sid]
    );
    await client.query("COMMIT");
    return del.rows[0];
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function listSourceOrders(pool, { factoryId, yearLabel }) {
  const [posRes, invsRes, packsRes, custRes] = await Promise.all([
    pool.query(
      `SELECT p.poid AS id, p.pono, p.podate::date AS podate, p.custid, p.purchval, p.todayval,
              c.cust_name
       FROM mfgpo p
       LEFT JOIN customer c ON c.cust_id = p.custid AND c.factory_id = p.factory_id AND c.year_label = p.year_label
       WHERE p.factory_id = $1 AND p.year_label = $2 AND COALESCE(p.cancl, false) = false
       ORDER BY p.podate::date DESC NULLS LAST, p.poid DESC
       LIMIT 80`,
      [factoryId, yearLabel]
    ),
    pool.query(
      `SELECT d.dcinvid AS id, d.invno, COALESCE(d.invdate, d.dcdate)::date AS invdate, d.pono,
              d.custid, d.totval, d.todayval, d.ship_bill_no, d.ship_bill_date::date AS ship_bill_date, d.port_code,
              c.cust_name
       FROM dcinv d
       LEFT JOIN customer c ON c.cust_id = d.custid AND c.factory_id = d.factory_id AND c.year_label = d.year_label
       WHERE d.factory_id = $1 AND d.year_label = $2
         AND COALESCE(TRIM(d.invno), '') <> '' AND LOWER(TRIM(d.invno)) <> 'nil' AND COALESCE(d.totval, 0) > 0
       ORDER BY COALESCE(d.invdate, d.dcdate)::date DESC, d.dcinvid DESC
       LIMIT 80`,
      [factoryId, yearLabel]
    ),
    pool.query(
      `SELECT packing_id AS id, packing_no, packing_date::date AS packing_date, customer_id, customer_name,
              total_crates, total_cartons, total_qty_pieces, total_cbm, heat_no
       FROM packing_consignments
       WHERE factory_id = $1 AND year_label = $2
       ORDER BY packing_date::date DESC NULLS LAST, packing_id DESC
       LIMIT 80`,
      [factoryId, yearLabel]
    ),
    pool.query(
      `SELECT cust_id AS id, cust_name, state_name
       FROM customer
       WHERE factory_id = $1 AND year_label = $2 AND COALESCE(inactive, false) = false
       ORDER BY cust_name ASC`,
      [factoryId, yearLabel]
    )
  ]);
  return {
    pos: posRes.rows,
    invoices: invsRes.rows,
    packings: packsRes.rows,
    customers: custRes.rows
  };
}

async function loadShipmentPacketBundle(pool, { factoryId, yearLabel, shipment }) {
  const company = await getExportCompanyProfile(pool, { factoryId, yearLabel });

  let items = [];
  if (shipment.invoice_id) {
    const r = await pool.query(
      `SELECT s.code, s.name, COALESCE(i.hsn_code, '') AS hsn, s.qty, s.rate,
              CASE WHEN COALESCE(s.amount, 0) > 0 THEN s.amount ELSE s.qty * s.rate * (1 - COALESCE(s.discount, 0) / 100.0) END AS amount,
              s.heat_no, s.batch_no
       FROM dcinvsub s
       JOIN dcinv h ON h.dcinvid = s.dcinvid AND h.factory_id = s.factory_id AND h.year_label = s.year_label
       LEFT JOIN item i ON i.item_id = s.itemid AND i.factory_id = s.factory_id AND i.year_label = s.year_label
       WHERE s.factory_id = $1 AND s.year_label = $2
         AND COALESCE(s.dcrowrem, '') <> 'NV'
         AND (
           s.dcinvid = $3
           OR (
             COALESCE(TRIM($4), '') <> ''
             AND LOWER(TRIM($4)) <> 'nil'
             AND LOWER(TRIM(h.invno)) = LOWER(TRIM($4))
             AND h.custid = (SELECT custid FROM dcinv WHERE factory_id = $1 AND year_label = $2 AND dcinvid = $3)
           )
         )
       ORDER BY s.dcinvid ASC, s.slno ASC`,
      [factoryId, yearLabel, shipment.invoice_id, shipment.invoice_no || ""]
    );
    items = r.rows;
  } else if (shipment.po_id) {
    const r = await pool.query(
      `SELECT i.item_code AS code, i.item_name AS name, COALESCE(i.hsn_code, '') AS hsn, s.qty, s.rate,
              (s.qty * s.rate * (1 - COALESCE(s.discount, 0) / 100.0)) AS amount
       FROM mfgposub s
       LEFT JOIN item i ON i.item_id = s.itemid AND i.factory_id = s.factory_id AND i.year_label = s.year_label
       WHERE s.factory_id = $1 AND s.year_label = $2 AND s.poid = $3
       ORDER BY s.slno ASC`,
      [factoryId, yearLabel, shipment.po_id]
    );
    items = r.rows;
  }

  let packing = null;
  let crates = [];
  if (shipment.packing_id) {
    const pRes = await pool.query(
      `SELECT * FROM packing_consignments WHERE factory_id = $1 AND year_label = $2 AND packing_id = $3`,
      [factoryId, yearLabel, shipment.packing_id]
    );
    packing = pRes.rows[0] || null;
    if (packing) {
      const cRes = await pool.query(
        `SELECT * FROM packing_crates WHERE factory_id = $1 AND packing_id = $2 ORDER BY crate_no ASC`,
        [factoryId, packing.packing_id]
      );
      crates = cRes.rows;
    }
  }

  let spectro = null;
  const heatNo = (packing && packing.heat_no) || (items.find((x) => x.heat_no) && items.find((x) => x.heat_no).heat_no) || "";
  if (heatNo) {
    const spRes = await pool.query(
      `SELECT * FROM spectro_heat_analysis
       WHERE factory_id = $1 AND year_label = $2 AND LOWER(TRIM(heat_no)) = LOWER(TRIM($3))
       ORDER BY sample_date DESC NULLS LAST, analysis_id DESC LIMIT 1`,
      [factoryId, yearLabel, heatNo]
    );
    spectro = spRes.rows[0] || null;
  }

  return { company, items, packing, crates, spectro };
}

async function createPortalToken(pool, {
  factoryId,
  yearLabel,
  customer_id,
  customer_name,
  po_id,
  po_no,
  shipment_id,
  allow_invoice,
  allow_packing,
  allow_mtc,
  allow_coo,
  expires_in_days,
  created_by
}) {
  await ensureTables(pool);
  const custName = String(customer_name || "").trim().slice(0, 160);
  if (!custName) {
    const err = new Error("Customer name is required to create a tracking link.");
    err.status = 400;
    throw err;
  }
  const allowInvBool = parseStrictBool(allow_invoice, true);
  const allowPackBool = parseStrictBool(allow_packing, true);
  const allowMtcBool = parseStrictBool(allow_mtc, true);
  const allowCooBool = parseStrictBool(allow_coo, true);

  const shipIdParsed = parseOptionalPosInt(shipment_id);
  if (shipIdParsed) {
    const chk = await pool.query(
      `SELECT id FROM export_shipments WHERE factory_id = $1 AND year_label = $2 AND id = $3`,
      [factoryId, yearLabel, shipIdParsed]
    );
    if (!chk.rowCount) {
      const err = new Error("Linked export shipment does not exist in this factory/FY.");
      err.status = 400;
      throw err;
    }
  }

  const token = generatePortalToken();
  let expiresAt = null;
  if (expires_in_days !== "" && expires_in_days !== null && expires_in_days !== undefined) {
    const days = Number(expires_in_days);
    if (!Number.isInteger(days) || days <= 0 || days > 365) {
      const err = new Error("Expiry days must be an integer between 1 and 365.");
      err.status = 400;
      throw err;
    }
    expiresAt = new Date(Date.now() + days * 86400000).toISOString();
  }

  const ins = await pool.query(
    `INSERT INTO customer_portal_tokens (
       factory_id, year_label, token, customer_id, customer_name, po_id, po_no, shipment_id,
       allow_invoice, allow_packing, allow_mtc, allow_coo, expires_at, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING *`,
    [
      factoryId,
      yearLabel,
      token,
      parseOptionalPosInt(customer_id),
      custName,
      parseOptionalPosInt(po_id),
      String(po_no || "").trim().slice(0, 80),
      shipIdParsed,
      allowInvBool,
      allowPackBool,
      allowMtcBool,
      allowCooBool,
      expiresAt,
      String(created_by || "").slice(0, 80)
    ]
  );
  return ins.rows[0];
}

async function listPortalTokens(pool, { factoryId, yearLabel }) {
  await ensureTables(pool);
  const res = await pool.query(
    `SELECT * FROM customer_portal_tokens
     WHERE factory_id = $1 AND year_label = $2
     ORDER BY created_at DESC, id DESC
     LIMIT 100`,
    [factoryId, yearLabel]
  );
  return res.rows;
}

async function revokePortalToken(pool, { factoryId, yearLabel, id }) {
  await ensureTables(pool);
  const tid = parseOptionalPosInt(id);
  if (!tid) {
    const err = new Error("Valid token id is required.");
    err.status = 400;
    throw err;
  }
  const upd = await pool.query(
    `UPDATE customer_portal_tokens SET revoked_at = now()
     WHERE factory_id = $1 AND year_label = $2 AND id = $3 AND revoked_at IS NULL
     RETURNING id, customer_name, po_no`,
    [factoryId, yearLabel, tid]
  );
  if (!upd.rowCount) {
    const err = new Error("Active tracking token not found.");
    err.status = 404;
    throw err;
  }
  return upd.rows[0];
}

async function resolvePublicTracking(pool, rawToken, { recordView = true } = {}) {
  await ensureTables(pool);
  const tok = String(rawToken || "").trim().toLowerCase();
  if (!/^[a-f0-9]{48}$/.test(tok)) return null;

  const r = await pool.query(
    `SELECT * FROM customer_portal_tokens
     WHERE token = $1
       AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at > now())
     LIMIT 1`,
    [tok]
  );
  if (!r.rowCount) return null;
  const row = r.rows[0];

  if (recordView) {
    await pool.query(
      `UPDATE customer_portal_tokens SET view_count = view_count + 1, last_viewed_at = now() WHERE id = $1`,
      [row.id]
    ).catch(() => {});
  }

  const ctx = { factoryId: row.factory_id, yearLabel: row.year_label };
  const company = await getExportCompanyProfile(pool, ctx);

  let shipmentRaw = null;
  if (row.shipment_id) {
    shipmentRaw = await getExportShipment(pool, { ...ctx, id: row.shipment_id });
  }

  const scopedCustId = row.customer_id || (shipmentRaw && shipmentRaw.customer_id) || null;
  let po = null;
  const poId = row.po_id || (shipmentRaw && shipmentRaw.po_id);
  const poNo = row.po_no || (shipmentRaw && shipmentRaw.po_no) || "";
  if (poId) {
    const pRes = await pool.query(
      `SELECT poid, pono, podate::date AS podate FROM mfgpo WHERE factory_id = $1 AND year_label = $2 AND poid = $3`,
      [row.factory_id, row.year_label, poId]
    );
    po = pRes.rows[0] || null;
  } else if (poNo && scopedCustId) {
    const pRes = await pool.query(
      `SELECT poid, pono, podate::date AS podate FROM mfgpo
       WHERE factory_id = $1 AND year_label = $2 AND custid = $3 AND LOWER(TRIM(pono)) = LOWER(TRIM($4)) LIMIT 1`,
      [row.factory_id, row.year_label, scopedCustId, poNo]
    );
    po = pRes.rows[0] || null;
  }

  const invoices = [];
  if (shipmentRaw && shipmentRaw.invoice_id) {
    const invR = await pool.query(
      `SELECT dcinvid, invno, COALESCE(invdate, dcdate)::date AS invdate FROM dcinv WHERE factory_id = $1 AND year_label = $2 AND dcinvid = $3`,
      [row.factory_id, row.year_label, shipmentRaw.invoice_id]
    );
    if (invR.rowCount) invoices.push(invR.rows[0]);
  } else if (poNo && scopedCustId) {
    const invR = await pool.query(
      `SELECT dcinvid, invno, COALESCE(invdate, dcdate)::date AS invdate FROM dcinv
       WHERE factory_id = $1 AND year_label = $2 AND custid = $3 AND LOWER(TRIM(pono)) = LOWER(TRIM($4))
         AND COALESCE(TRIM(invno), '') <> '' AND LOWER(TRIM(invno)) <> 'nil'
       ORDER BY COALESCE(invdate, dcdate)::date DESC LIMIT 5`,
      [row.factory_id, row.year_label, scopedCustId, poNo]
    );
    invoices.push(...invR.rows);
  }

  const packing = [];
  if (shipmentRaw && shipmentRaw.packing_id) {
    const pkR = await pool.query(
      `SELECT packing_id, packing_no, status, total_crates, total_qty_pieces, packing_date::date AS packing_date, heat_no
       FROM packing_consignments WHERE factory_id = $1 AND year_label = $2 AND packing_id = $3`,
      [row.factory_id, row.year_label, shipmentRaw.packing_id]
    );
    if (pkR.rowCount) packing.push(pkR.rows[0]);
  }

  const spectro = [];
  const heatNo = packing[0] && packing[0].heat_no;
  if (heatNo) {
    const spR = await pool.query(
      `SELECT analysis_id, heat_no, alloy_grade, qa_status, sample_date::date AS sample_date
       FROM spectro_heat_analysis WHERE factory_id = $1 AND year_label = $2 AND LOWER(TRIM(heat_no)) = LOWER(TRIM($3)) LIMIT 3`,
      [row.factory_id, row.year_label, heatNo]
    );
    spectro.push(...spR.rows);
  }

  const travelers = [];
  const allowInv = Boolean(row.allow_invoice);
  const allowPack = Boolean(row.allow_packing);
  const allowMtc = Boolean(row.allow_mtc);
  const timeline = deriveOrderTimeline({
    po,
    poNoFallback: poNo,
    travelers,
    spectro: allowMtc ? spectro : [],
    packing: allowPack ? packing : [],
    invoices,
    shipment: shipmentRaw,
    allowInvoice: allowInv
  });

  // Strictly sanitized public shipment summary — ZERO internal FX realization, RoDTEP, Drawback, or remarks
  const safeStatus = !allowInv && shipmentRaw && String(shipmentRaw.status || "").toUpperCase() === "REALIZED"
    ? "SHIPPED"
    : (shipmentRaw ? shipmentRaw.status : "");
  const publicShipment = shipmentRaw ? {
    shipment_no: shipmentRaw.shipment_no,
    shipment_date: toIsoDate(shipmentRaw.shipment_date),
    po_no: shipmentRaw.po_no,
    ...(allowInv ? {
      invoice_no: shipmentRaw.invoice_no,
      currency: shipmentRaw.currency,
      invoice_value_fx: round2(shipmentRaw.invoice_value_fx)
    } : {}),
    ...(allowPack ? { packing_no: shipmentRaw.packing_no } : {}),
    buyer_country: shipmentRaw.buyer_country,
    incoterm: shipmentRaw.incoterm,
    port_of_loading: shipmentRaw.port_of_loading,
    port_of_discharge: shipmentRaw.port_of_discharge,
    final_destination: shipmentRaw.final_destination,
    vessel_flight: shipmentRaw.vessel_flight,
    bl_awb_no: shipmentRaw.bl_awb_no,
    status: safeStatus
  } : null;

  return {
    tokenRow: row,
    shipmentRaw,
    company: { name: company.name, address: company.address, gstin: company.gstin },
    customerName: row.customer_name,
    poNo: po ? po.pono : poNo,
    permissions: {
      allowInvoice: allowInv,
      allowPacking: allowPack,
      allowMtc: allowMtc,
      allowCoo: row.allow_coo !== false
    },
    shipment: publicShipment,
    timeline
  };
}

module.exports = {
  INCOTERMS,
  CURRENCIES,
  SHIPMENT_STATUSES,
  DOC_KINDS,
  escapeHtml,
  isValidIsoDate,
  toIsoDate,
  calculateExportCommercials,
  generatePortalToken,
  deriveOrderTimeline,
  renderExportPacketHtml,
  renderPublicPortalPageHtml,
  ensureTables,
  getExportCompanyProfile,
  listExportShipments,
  getExportShipment,
  saveExportShipment,
  deleteExportShipment,
  listSourceOrders,
  loadShipmentPacketBundle,
  createPortalToken,
  listPortalTokens,
  revokePortalToken,
  resolvePublicTracking
};
