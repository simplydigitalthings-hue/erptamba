/**
 * SMART ERP - Material Batch & Heat Number Traceability UI
 * EN 10204 3.1 Inspection Standards & Forward/Backward Lineage
 */
(() => {
  const panel = document.getElementById("traceability-window");
  if (!panel) return;

  const btnClose = document.getElementById("trace-btn-close");
  const btnX = document.getElementById("trace-btn-close-x");
  const inputQuery = document.getElementById("trace-query-input");
  const btnRun = document.getElementById("trace-btn-run");
  const btnSampleBackward = document.getElementById("trace-sample-backward");
  const btnSampleForward = document.getElementById("trace-sample-forward");
  const btnPrint = document.getElementById("trace-btn-print");
  const resultsArea = document.getElementById("trace-results-area");
  const statusMsg = document.getElementById("trace-status-msg");

  let currentTraceData = null;

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
  }

  function fmtRs(n) {
    const num = Number(n) || 0;
    return "Rs. " + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function getSelectedDirection() {
    const checked = document.querySelector('input[name="trace-dir"]:checked');
    return checked ? checked.value : "backward";
  }

  async function performTrace(customQuery, customDir) {
    const dir = customDir || getSelectedDirection();
    const q = (customQuery !== undefined ? customQuery : (inputQuery ? inputQuery.value : "")).trim();

    if (!q) {
      if (statusMsg) {
        statusMsg.textContent = "Enter an Invoice No., DC No., Heat No. or Batch No. to trace.";
        statusMsg.style.color = "#800000";
      }
      return;
    }

    if (inputQuery) inputQuery.value = q;
    const radio = document.querySelector(`input[name="trace-dir"][value="${dir}"]`);
    if (radio) radio.checked = true;

    if (statusMsg) {
      statusMsg.textContent = `Tracing ${dir === "forward" ? "Forward" : "Backward"} for "${q}"...`;
      statusMsg.style.color = "#003366";
    }

    try {
      const res = await fetch(`/api/inventory/trace?dir=${encodeURIComponent(dir)}&q=${encodeURIComponent(q)}`);
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      const json = await res.json();
      if (!json.ok || !json.data || !json.data.found) {
        const errMsg = json.data?.error || json.error || `No lineage found matching "${q}".`;
        if (statusMsg) {
          statusMsg.textContent = errMsg;
          statusMsg.style.color = "#800000";
        }
        if (resultsArea) {
          resultsArea.innerHTML = `
            <div style="padding: 24px; text-align: center; color: #800000; font-weight: bold; background: #fff8f8; border: 1px dashed #d9534f; border-radius: 4px;">
              
              <p style="margin-top: 6px;">${esc(errMsg)}</p>
            </div>`;
        }
        currentTraceData = null;
        if (btnPrint) btnPrint.disabled = true;
        return;
      }

      currentTraceData = json.data;
      if (btnPrint) btnPrint.disabled = false;
      if (statusMsg) {
        statusMsg.textContent = `Trace complete for heat ${currentTraceData.heatNo}: ${(currentTraceData.inward || []).length} purchase line(s), ${(currentTraceData.dispatches || []).length} dispatch line(s).`;
        statusMsg.style.color = "#006600";
      }
      renderTraceResults(currentTraceData);
    } catch (err) {
      console.error("Trace error:", err);
      if (statusMsg) {
        statusMsg.textContent = `Trace failed: ${err.message}`;
        statusMsg.style.color = "#800000";
      }
    }
  }

  // One layout for both directions; every value comes from a recorded row (traceability-engine.js).
  const NR = "Not recorded";
  const val = (v) => (v === null || v === undefined || v === "" ? NR : v);
  const th = (t, right) => `<th style="padding: 5px; text-align: ${right ? "right" : "left"};">${t}</th>`;
  const td = (v, extra = "") => `<td style="padding: 5px; ${extra}">${esc(val(v))}</td>`;

  function inwardRowsHtml(data) {
    return (data.inward || []).map((r) => `
      <tr style="border-bottom: 1px solid #e0e0e0;">
        ${td(r.grnNo, "font-weight: bold;")}${td(r.grnDate)}${td(r.supplierName)}${td(r.supplierGstin, "font-size: 10px;")}
        ${td(r.itemCode ? r.itemCode + " - " + r.itemName : "")}${td(r.qty + (r.uom ? " " + r.uom : ""), "text-align: right;")}
        ${td(r.batchNo)}${td(r.mtcNo)}
      </tr>`).join("");
  }

  function dispatchRowsHtml(data) {
    return (data.dispatches || []).map((r) => `
      <tr style="border-bottom: 1px solid #e0e0e0;">
        ${td(r.kind)}${td(r.invNo, "font-weight: bold;")}${td(r.invDate)}${td(r.dcNo)}${td(r.customerName)}
        ${td(r.customerGstin, "font-size: 10px;")}${td(r.itemCode ? r.itemCode + " - " + r.itemName : "")}${td(r.qty, "text-align: right;")}
      </tr>`).join("");
  }

  function analysisText(a) {
    if (!a) return "No Spectro analysis is recorded for this heat.";
    const mech = [
      a.tensileMpa != null ? `Tensile ${a.tensileMpa} MPa` : "",
      a.elongationPct != null ? `Elongation ${a.elongationPct}%` : "",
      a.hardness != null ? `Hardness ${a.hardness}` : ""
    ].filter(Boolean).join(" | ");
    return [
      a.alloyGrade && `Grade: ${a.alloyGrade}`,
      a.sampleDate && `Sampled: ${a.sampleDate}${a.testedBy ? " by " + a.testedBy : ""}`,
      a.chemistry && `Chemistry: ${a.chemistry}`,
      mech && `Mechanical: ${mech}`,
      `QA status: ${a.qaStatus || NR}`
    ].filter(Boolean).join("  ·  ");
  }

  function renderTraceResults(data) {
    if (!resultsArea) return;
    const inward = inwardRowsHtml(data);
    const disp = dispatchRowsHtml(data);
    const other = (data.otherHeats || []).length ? ` | Other heats on this document: <b>${esc(data.otherHeats.join(", "))}</b> (trace each)` : "";
    resultsArea.innerHTML = `
      <div style="background: linear-gradient(90deg, #103b60, #2c6e9e); color: #fff; padding: 10px 14px; border-radius: 4px; margin-bottom: 12px;">
        <div style="font-size: 13px; font-weight: bold;">${data.direction === "forward" ? "Forward trace: where this heat went" : "Backward trace: where this material came from"}</div>
        <div style="font-size: 11px; opacity: 0.9;">Searched: <b>${esc(data.searchedTerm)}</b> | Heat: <b>${esc(data.heatNo)}</b> | Batch: <b>${esc(val(data.batchNo))}</b> | MTC: <b>${esc(val(data.mtcNo))}</b>${other}</div>
      </div>

      <div style="background: #fff; border: 1px solid #7a98af; border-radius: 4px; padding: 10px; font-size: 11px; margin-bottom: 10px;">
        <div style="font-weight: bold; color: #003366; margin-bottom: 6px;">Inward purchase lines with this heat</div>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
          <thead><tr style="background: #f0f4f8;">${th("GRN")}${th("Date")}${th("Supplier")}${th("GSTIN")}${th("Material")}${th("Qty", true)}${th("Batch")}${th("MTC No.")}</tr></thead>
          <tbody>${inward || '<tr><td colspan="8" style="text-align: center; padding: 10px; color: #888;">No purchase line records this heat.</td></tr>'}</tbody>
        </table>
      </div>

      <div style="background: #fff; border: 1px solid #7a98af; border-radius: 4px; padding: 10px; font-size: 11px; margin-bottom: 10px;">
        <div style="font-weight: bold; color: #003366; margin-bottom: 6px;">Spectro heat analysis</div>
        <div>${esc(analysisText(data.analysis))}</div>
      </div>

      <div style="background: #fff; border: 1px solid #7a98af; border-radius: 4px; padding: 10px; font-size: 11px;">
        <div style="font-weight: bold; color: #800000; margin-bottom: 6px;">${data.direction === "forward" ? "Dispatch lines carrying this heat" : "Lines of the searched invoice / DC with this heat"} (${(data.dispatches || []).length})</div>
        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
          <thead><tr style="background: #f0f4f8;">${th("Type")}${th("Invoice No")}${th("Date")}${th("DC No")}${th("Customer")}${th("GSTIN")}${th("Part")}${th("Qty", true)}</tr></thead>
          <tbody>${disp || '<tr><td colspan="8" style="text-align: center; padding: 10px; color: #888;">No dispatch line records this heat.</td></tr>'}</tbody>
        </table>
      </div>
    `;
  }

  async function printTraceabilityDossier() {
    if (!currentTraceData) return;
    const PK = window.PrintKit;
    let compRaw = { head: "" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);
    const data = currentTraceData;
    const row = (cells) => `<tr>${cells.map((c) => `<td>${PK.esc(val(c))}</td>`).join("")}</tr>`;
    const inward = (data.inward || []).map((r) => row([r.grnNo, r.grnDate, r.supplierName, r.itemName, r.qty + (r.uom ? " " + r.uom : ""), r.batchNo, r.mtcNo])).join("")
      || `<tr><td colspan="7">No purchase line records this heat.</td></tr>`;
    const disp = (data.dispatches || []).map((r) => row([r.kind, r.invNo, r.invDate, r.dcNo, r.customerName, r.itemName, r.qty])).join("")
      || `<tr><td colspan="7">No dispatch line records this heat.</td></tr>`;

    const html = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Heat traceability", title: "TRACEABILITY REPORT", subtitle: `Heat ${data.heatNo}` })}
        <div class="doc-meta-grid">
          ${PK.metaCard("Heat", [
            ["Heat No.", data.heatNo, true],
            ["Batch No.", val(data.batchNo)],
            ["MTC No.", val(data.mtcNo)]
          ])}
          ${PK.metaCard("Report", [
            ["Searched", data.searchedTerm],
            ["Direction", String(data.direction || "").toUpperCase()],
            ["Date", new Date().toLocaleDateString("en-IN")]
          ])}
        </div>
        <div class="doc-card-label">Inward purchase lines</div>
        <table class="doc-table"><thead><tr><th>GRN</th><th>Date</th><th>Supplier</th><th>Material</th><th class="doc-num">Qty</th><th>Batch</th><th>MTC No.</th></tr></thead><tbody>${inward}</tbody></table>
        <div class="doc-card doc-card--tinted"><div class="doc-card-label">Spectro heat analysis</div><div style="font-size:8.6pt;">${PK.esc(analysisText(data.analysis))}</div></div>
        <div class="doc-card-label">Dispatch lines</div>
        <table class="doc-table"><thead><tr><th>Type</th><th>Invoice</th><th>Date</th><th>DC</th><th>Customer</th><th>Part</th><th class="doc-num">Qty</th></tr></thead><tbody>${disp}</tbody></table>
        ${PK.signatures(comp, { leftLabel: "Prepared By (Stores & QC)", rightLabel: "QA Manager" })}
      </div>`;

    window.openPrintPreview({ title: `Traceability Report - Heat ${data.heatNo}`, html, size: "a4", orientation: "portrait" });
  }

  // Event Listeners
  if (btnRun) {
    btnRun.addEventListener("click", () => performTrace());
  }

  if (inputQuery) {
    inputQuery.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        performTrace();
      }
    });
  }

  // The sample presets traced made-up numbers; hidden now that traces use recorded heats only.
  if (btnSampleBackward) btnSampleBackward.hidden = true;
  if (btnSampleForward) btnSampleForward.hidden = true;

  if (btnPrint) {
    btnPrint.addEventListener("click", () => {
      printTraceabilityDossier();
    });
  }

  const btnTraveler = document.getElementById("trace-btn-traveler");
  if (btnTraveler) {
    btnTraveler.addEventListener("click", () => {
      const q = currentTraceData?.heatNo || (inputQuery ? inputQuery.value : "");
      if (window.openTravelerHub) {
        window.openTravelerHub(q);
      }
    });
  }

  const btnSpectro = document.getElementById("trace-btn-spectro");
  if (btnSpectro) {
    btnSpectro.addEventListener("click", () => {
      const q = currentTraceData?.heatNo || (inputQuery ? inputQuery.value : "");
      if (window.openSpectroHub) {
        window.openSpectroHub(q);
      }
    });
  }

  const btnPacking = document.getElementById("trace-btn-packing");
  if (btnPacking) {
    btnPacking.addEventListener("click", () => {
      const q = currentTraceData?.heatNo || (inputQuery ? inputQuery.value : "");
      if (window.openPackingHub) {
        window.openPackingHub({ heatNo: q });
      }
    });
  }

  if (btnClose) {
    btnClose.addEventListener("click", () => window.closeTraceability());
  }

  if (btnX) {
    btnX.addEventListener("click", () => window.closeTraceability());
  }

  // Window exports
  window.openTraceability = (initQ = "7047", initDir = "backward") => {
    panel.hidden = false;
    panel.style.display = "block";
    performTrace(initQ, initDir);
  };

  window.closeTraceability = () => {
    panel.hidden = true;
    panel.style.display = "none";
  };
})();
