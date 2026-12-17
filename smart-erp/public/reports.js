/* Reports & Insights screen (reports-engine.js on the server). Opened from Utilities or from the
 * cockpit's "Needs attention" list: window.openReports({ key, params, role }). */
(function () {
  const panel = document.getElementById("reports-window");
  const body = document.getElementById("reports-body");
  if (!panel || !body) return;

  // Which inputs each report takes
  const CONTROLS = {
    ageing: [
      { name: "side", label: "Side", type: "select", options: [["receivable", "Money owed to us"], ["payable", "Bills we owe"]] },
      { name: "minDays", label: "Older than (days)", type: "number" }
    ],
    sales: [
      { name: "by", label: "Group by", type: "select", options: [["customer", "Customer"], ["item", "Item"]] },
      { name: "from", label: "From", type: "date" },
      { name: "to", label: "To", type: "date" }
    ],
    dispatch: [
      { name: "status", label: "Invoice", type: "select", options: [["all", "All DCs"], ["invoiced", "Invoiced"], ["pending", "Not invoiced"]] },
      { name: "minDays", label: "Not invoiced for (days)", type: "number" },
      { name: "from", label: "From", type: "date" },
      { name: "to", label: "To", type: "date" }
    ],
    pending: [
      { name: "side", label: "Side", type: "select", options: [["customer", "Customer orders"], ["supplier", "Supplier deliveries"]] },
      { name: "minLate", label: "Late by more than (days, blank = all)", type: "number" }
    ],
    stock: []
  };

  const state = { role: "", reports: [], key: "", params: {}, result: null, chart: null, canEditRules: false, view: "report" };

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const qty = (n) => (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });
  const day = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
  const cell = (c, v) => (c.type === "money" ? money(v) : c.type === "num" ? qty(v) : c.type === "date" ? day(v) : esc(v));
  const roleQs = () => (state.role ? `role=${encodeURIComponent(state.role)}` : "");

  function queryString() {
    const qs = new URLSearchParams({ key: state.key });
    if (state.role) qs.set("role", state.role);
    for (const [k, v] of Object.entries(state.params)) if (v !== "" && v != null) qs.set(k, v);
    return qs.toString();
  }

  function shell() {
    const options = state.reports.map((r) => `<option value="${esc(r.key)}"${r.key === state.key ? " selected" : ""}>${esc(r.title)}</option>`).join("");
    body.innerHTML = `
      <div class="rpt-bar">
        <label class="rpt-field"><span>Report</span><select id="rpt-key">${options}</select></label>
        <div id="rpt-controls" class="rpt-controls"></div>
        <div class="rpt-actions">
          <button type="button" class="btn" id="rpt-run">Run</button>
          <button type="button" class="btn" id="rpt-excel">Excel</button>
          <button type="button" class="btn" id="rpt-pdf">PDF</button>
          ${state.canEditRules ? `<button type="button" class="btn" id="rpt-rules" aria-pressed="${state.view === "rules"}">Rules</button>` : ""}
        </div>
      </div>
      <p id="rpt-status" class="rpt-status" role="status"></p>
      <div id="rpt-main"></div>`;
    body.querySelector("#rpt-key").addEventListener("change", (e) => { state.key = e.target.value; state.params = {}; state.view = "report"; renderControls(); run(); });
    body.querySelector("#rpt-run").addEventListener("click", () => { readControls(); state.view = "report"; run(); });
    body.querySelector("#rpt-excel").addEventListener("click", exportExcel);
    body.querySelector("#rpt-pdf").addEventListener("click", printPdf);
    const rulesBtn = body.querySelector("#rpt-rules");
    if (rulesBtn) rulesBtn.addEventListener("click", () => { state.view = state.view === "rules" ? "report" : "rules"; rulesBtn.setAttribute("aria-pressed", String(state.view === "rules")); state.view === "rules" ? showRules() : run(); });
    renderControls();
  }

  function renderControls() {
    const wrap = body.querySelector("#rpt-controls");
    wrap.innerHTML = (CONTROLS[state.key] || []).map((c) => {
      const v = state.params[c.name] == null ? "" : state.params[c.name];
      const input = c.type === "select"
        ? `<select data-p="${c.name}">${c.options.map(([val, txt]) => `<option value="${val}"${String(v) === val ? " selected" : ""}>${esc(txt)}</option>`).join("")}</select>`
        : `<input data-p="${c.name}" type="${c.type}" value="${esc(v)}"${c.type === "number" ? ' min="0" step="1" inputmode="numeric"' : ""}>`;
      return `<label class="rpt-field"><span>${esc(c.label)}</span>${input}</label>`;
    }).join("");
    wrap.querySelectorAll("select[data-p]").forEach((el) => el.addEventListener("change", () => { readControls(); run(); }));
  }

  function readControls() {
    body.querySelectorAll("#rpt-controls [data-p]").forEach((el) => { state.params[el.dataset.p] = el.value; });
  }

  function setStatus(text) {
    const el = body.querySelector("#rpt-status");
    if (el) el.textContent = text;
  }

  async function run() {
    if (!state.key) return;
    setStatus("Loading...");
    try {
      const res = await fetch(`/api/reports/run?${queryString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not run the report.");
      state.result = data;
      // Keep the filters the server settled on (defaults, clamped numbers) in the inputs
      state.params = { ...data.params };
      if (data.params.minLate === -1) state.params.minLate = "";
      if (data.params.from === "1900-01-01") state.params.from = "";
      renderControls();
      renderResult();
    } catch (err) {
      state.result = null;
      body.querySelector("#rpt-main").innerHTML = "";
      setStatus(err.message);
    }
  }

  function renderResult() {
    const r = state.result;
    const moneyCol = r.columns.find((c) => c.key === "balance") || r.columns.find((c) => c.type === "money");
    const total = moneyCol ? r.rows.reduce((a, row) => a + (Number(row[moneyCol.key]) || 0), 0) : null;
    setStatus(r.rows.length
      ? `${r.rows.length} record${r.rows.length === 1 ? "" : "s"}${total != null ? `, ${moneyCol.label.toLowerCase()} Rs. ${money(total)}` : ""}`
      : "Nothing to show for these filters.");
    const head = r.columns.map((c) => `<th scope="col" class="${c.type === "text" || c.type === "date" ? "" : "rpt-num"}">${esc(c.label)}</th>`).join("");
    const rows = r.rows.map((row) => `<tr>${r.columns.map((c) => `<td class="${c.type === "text" || c.type === "date" ? "" : "rpt-num"}">${cell(c, row[c.key])}</td>`).join("")}</tr>`).join("");
    const hasChart = r.chart && r.chart.values && r.chart.values.length > 0 && r.rows.length > 0;
    body.querySelector("#rpt-main").innerHTML = `
      ${hasChart ? `<figure class="rpt-chart"><figcaption>${esc(r.chart.label)}</figcaption><div class="rpt-chart-box"><canvas id="rpt-canvas" aria-label="${esc(r.chart.label)}" role="img"></canvas></div></figure>` : ""}
      ${r.rows.length ? `<div class="rpt-table-wrap"><table class="rpt-table"><caption class="rpt-sr">${esc(r.title)}</caption><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>` : ""}`;
    drawChart(hasChart ? r.chart : null);
  }

  function drawChart(chart) {
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    const canvas = body.querySelector("#rpt-canvas");
    if (!chart || !canvas || !window.Chart) return;
    const css = getComputedStyle(panel);
    const accent = css.getPropertyValue("--primary").trim();
    const ink = css.getPropertyValue("--ink-secondary").trim();
    const grid = css.getPropertyValue("--hairline-subtle").trim();
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    state.chart = new window.Chart(canvas, {
      type: "bar",
      data: { labels: chart.labels, datasets: [{ label: chart.label, data: chart.values, backgroundColor: accent, borderRadius: 3, maxBarThickness: 44 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: reduce ? false : { duration: 250 },
        plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: ink }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: ink, callback: (v) => Number(v).toLocaleString("en-IN") }, grid: { color: grid } } }
      }
    });
  }

  async function exportExcel() {
    if (!state.key) return;
    readControls();
    setStatus("Preparing Excel...");
    try {
      const res = await fetch(`/api/reports/export?${queryString()}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Export failed.");
      const blob = await res.blob();
      const name = (/filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "") || [])[1] || "report.xlsx";
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      setStatus(`Downloaded ${name}.`);
    } catch (err) {
      setStatus(err.message);
    }
  }

  async function printPdf() {
    const r = state.result;
    const PK = window.PrintKit;
    if (!r || !PK || !window.openPrintPreview) return;
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) { const d = await resp.json(); if (d && d.head) compRaw = d; }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);
    const p = r.params || {};
    const period = p.from && p.to && p.from !== "1900-01-01" ? `Period: ${PK.fmtDate(p.from)} to ${PK.fmtDate(p.to)}` : `As on ${PK.fmtDate(new Date().toISOString().slice(0, 10))}`;
    const head = r.columns.map((c) => `<th class="${c.type === "text" || c.type === "date" ? "" : "doc-num"}">${PK.esc(c.label)}</th>`).join("");
    const rows = r.rows.map((row) => `<tr>${r.columns.map((c) => `<td class="${c.type === "text" || c.type === "date" ? "" : "doc-num"}">${c.type === "money" ? PK.fmtNum(row[c.key], 2) : c.type === "date" ? PK.fmtDate(row[c.key]) : PK.esc(c.type === "num" ? qty(row[c.key]) : row[c.key])}</td>`).join("")}</tr>`).join("");
    // A report has no "original / duplicate" copies: drop the copy badge slot, which also hides the preview's copy picker
    const mast = PK.masthead(comp, { kicker: "Report", title: r.title.toUpperCase(), subtitle: period }).replace(/<div class="doc-copy-pill" data-doc-copy-badge[^>]*>[^<]*<\/div>/, "");
    const html = `
      <div class="doc-sheet doc-sheet--compact">
        ${mast}
        <table class="doc-table"><thead><tr>${head}</tr></thead>
          <tbody>${rows || `<tr><td colspan="${r.columns.length}" class="doc-center">Nothing to show for these filters.</td></tr>`}</tbody></table>
      </div>`;
    window.openPrintPreview({ title: r.title, html, size: "a4", orientation: r.columns.length > 6 ? "landscape" : "portrait" });
  }

  async function showRules() {
    setStatus("Loading rules...");
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    try {
      const res = await fetch("/api/reports/rules");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load the rules.");
      const ROLE_NAMES = { OWNER: "Owner", PLANT_MANAGER: "Plant Manager", ACCOUNTS_BILLING: "Accounts", STORE_KEEPER: "Store", PRODUCTION_SUPERVISOR: "Production", QA_INSPECTOR: "QA", HR_PAYROLL: "HR" };
      body.querySelector("#rpt-main").innerHTML = `
        <form id="rpt-rules-form" class="rpt-rules">
          <div class="rpt-table-wrap"><table class="rpt-table">
            <caption class="rpt-sr">Needs attention rules</caption>
            <thead><tr><th scope="col">Rule</th><th scope="col" class="rpt-num">Threshold</th><th scope="col">On</th><th scope="col">Shown to</th></tr></thead>
            <tbody>${data.rules.map((r) => `
              <tr data-key="${esc(r.key)}">
                <td>${esc(r.label)}</td>
                <td class="rpt-num">${r.unit ? `<label><span class="rpt-sr">${esc(r.label)} threshold in ${esc(r.unit)}</span><input type="number" min="0" max="3650" step="1" value="${esc(r.threshold)}" data-f="threshold"></label> ${esc(r.unit)}` : "none"}</td>
                <td><label><span class="rpt-sr">${esc(r.label)} on</span><input type="checkbox" data-f="enabled"${r.enabled ? " checked" : ""}></label></td>
                <td>${esc(r.roles.map((x) => ROLE_NAMES[x] || x).join(", "))}</td>
              </tr>`).join("")}</tbody>
          </table></div>
          <button type="submit" class="btn">Save rules</button>
        </form>`;
      setStatus("Thresholds apply to every user of this company.");
      body.querySelector("#rpt-rules-form").addEventListener("submit", saveRules);
    } catch (err) {
      setStatus(err.message);
    }
  }

  async function saveRules(e) {
    e.preventDefault();
    const rules = [...e.target.querySelectorAll("tr[data-key]")].map((tr) => {
      const t = tr.querySelector('[data-f="threshold"]');
      return { key: tr.dataset.key, threshold: t ? Number(t.value) || 0 : null, enabled: tr.querySelector('[data-f="enabled"]').checked };
    });
    setStatus("Saving...");
    try {
      const res = await fetch("/api/reports/rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save the rules.");
      setStatus("Rules saved.");
      if (window.refreshDashboardAttention) window.refreshDashboardAttention();
    } catch (err) {
      setStatus(err.message);
    }
  }

  async function openReports(opts = {}) {
    state.role = opts.role || "";
    panel.hidden = false;
    panel.style.display = "flex";
    body.innerHTML = '<p class="rpt-status" role="status">Loading...</p>';
    try {
      const res = await fetch(`/api/reports/attention?${roleQs()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load reports.");
      state.reports = data.reports || [];
      state.canEditRules = Boolean(data.canEditRules);
      if (!state.reports.length) {
        body.innerHTML = '<p class="rpt-status" role="status">No reports for this role yet.</p>';
        return;
      }
      state.key = state.reports.some((r) => r.key === opts.key) ? opts.key : state.reports[0].key;
      state.params = { ...(opts.params || {}) };
      state.view = "report";
      shell();
      run();
    } catch (err) {
      body.innerHTML = `<p class="rpt-status" role="status">${esc(err.message)}</p>`;
    }
  }

  function closeReports() {
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    panel.hidden = true;
    panel.style.display = "none";
  }

  document.getElementById("reports-btn-x").addEventListener("click", closeReports);
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") closeReports(); });
  window.openReports = openReports;
  window.closeReports = closeReports;
})();
