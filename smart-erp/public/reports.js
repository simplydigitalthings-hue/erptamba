/* Real-World Manufacturing Reports & Intelligence Hub (section#reports-window).
 * Department-grouped Standard Reports, Overview Gallery with live Needs Attention alerts,
 * 1-click Period Pills, Instant Table Search, Quick Chart Switcher, Custom Query Builder,
 * Excel/PDF Export, Saved & Shared Reports, and Alert Rules.
 * Opened from Sidebar/Utilities or Cockpit: window.openReports({ key, params, role }). */
(function () {
  const panel = document.getElementById("reports-window");
  const body = document.getElementById("reports-body");
  if (!panel || !body) return;

  const ROLE_NAMES = { OWNER: "Owner", PLANT_MANAGER: "Plant Manager", ACCOUNTS_BILLING: "Accounts", STORE_KEEPER: "Store", PRODUCTION_SUPERVISOR: "Production", QA_INSPECTOR: "QA", HR_PAYROLL: "HR" };
  const PERIOD_NAMES = { all: "All dates", this_month: "This month", last_month: "Last month", this_quarter: "This quarter", this_fy: "This FY", last_fy: "Last FY", last_30: "Last 30d", custom: "Custom" };
  const QUICK_PERIODS = ["this_month", "last_month", "this_quarter", "this_fy", "last_fy", "last_30", "all", "custom"];
  const BUCKET_NAMES = { day: "Day", week: "Week", month: "Month", quarter: "Quarter", fy: "Financial year" };
  const OP_NAMES = { is: "is", is_not: "is not", contains: "contains", gt: "more than", lt: "less than", between: "between" };
  const DATE_OP_NAMES = { gt: "after", lt: "before", between: "between" };
  const CHART_NAMES = { bar: "Bar", line: "Line", pie: "Pie", none: "Off" };
  const CAT_ORDER = ["Finance & Cash", "Sales & Dispatch", "Orders & Inventory", "Quality & Rejections", "Plant & Maintenance", "General"];

  const state = {
    role: "", meta: null, lists: { standard: [], mine: [], shared: [] }, attention: null,
    source: { type: "new" }, spec: null, name: "", dirty: false, result: null, chart: null,
    view: "home", timer: null, seq: 0, sharing: false, builderOpen: false,
    listFilter: "", rowSearch: ""
  };

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const qty = (n) => (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });
  const day = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
  const isNum = (t) => t === "num" || t === "money" || t === "int" || t === "pct";
  const rawCell = (c, v) => (v == null || v === "" ? "" : c.type === "money" ? money(v) : c.type === "pct" ? `${qty(v)}%` : isNum(c.type) ? qty(v) : c.type === "date" ? day(v) : String(v));
  const roleQs = (sep = "?") => (state.role ? `${sep}role=${encodeURIComponent(state.role)}` : "");
  const opt = (value, label, current) => `<option value="${esc(value)}"${String(current) === String(value) ? " selected" : ""}>${esc(label)}</option>`;
  const ds = () => (state.meta && state.spec ? state.meta.datasets.find((d) => d.key === state.spec.dataset) : null);
  const fieldOf = (key) => ((ds() || { fields: [] }).fields.find((f) => f.key === key));
  const copy = (v) => JSON.parse(JSON.stringify(v));

  function formatCellHtml(c, v, isTotal = false) {
    if (v == null || v === "") return "";
    if (!isTotal) {
      if (c.key === "bucket") {
        const s = String(v);
        const cls = s === "90+" ? "rpt-tag--bad" : s === "61-90" ? "rpt-tag--warn" : s === "0-30" ? "rpt-tag--good" : "rpt-tag--info";
        return `<span class="rpt-tag ${cls}">${esc(s)} d</span>`;
      }
      if (c.type === "pct" || c.key === "rejectionPct") {
        const n = Number(v) || 0;
        const cls = n >= 5 ? "rpt-tag--bad" : n >= 2 ? "rpt-tag--warn" : "rpt-tag--good";
        return `<span class="rpt-tag ${cls}">${qty(n)}%</span>`;
      }
      if (c.key === "status" || c.key === "invNo") {
        const s = String(v);
        if (/not invoiced|not done|pending/i.test(s)) return `<span class="rpt-tag rpt-tag--warn">${esc(s)}</span>`;
        if (/^done$|^invoiced$/i.test(s)) return `<span class="rpt-tag rpt-tag--good">${esc(s)}</span>`;
      }
      if (c.key === "daysLate" && Number(v) > 0) {
        const n = Number(v);
        const cls = n >= 14 ? "rpt-tag--bad" : "rpt-tag--warn";
        return `<span class="rpt-tag ${cls}">+${qty(n)} d</span>`;
      }
    }
    return esc(rawCell(c, v));
  }

  async function api(path, options = {}) {
    const res = await fetch(path + roleQs(path.includes("?") ? "&" : "?"), options);
    if (options.blob) {
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Request failed.");
      return res;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed.");
    return data;
  }
  const post = (path, payload, extra = {}) => api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), ...extra });

  function setStatus(text) {
    const el = body.querySelector("#rpt-status");
    if (el) el.textContent = text;
  }

  function groupedStandard() {
    const map = new Map();
    CAT_ORDER.forEach((c) => map.set(c, []));
    state.lists.standard.forEach((r, i) => {
      const cat = r.category || "General";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push({ r, i });
    });
    return [...map.entries()].filter(([, list]) => list.length > 0);
  }

  // ---- Left Department Rail ---------------------------------------------------------------------------
  function listGroupsHtml() {
    const q = state.listFilter.trim().toLowerCase();
    const match = (...parts) => !q || parts.some((p) => String(p || "").toLowerCase().includes(q));
    const item = (kind, id, title, sub) => {
      const on = state.view === "report" && (
        (kind === "standard" && state.source.type === "standard" && state.source.id === id) ||
        (kind === "saved" && state.source.type === "saved" && state.source.row.id === id)
      );
      return `<li><button type="button" class="rpt-item" data-kind="${kind}" data-id="${esc(id)}"${on ? ' aria-current="true"' : ""}><span>${esc(title)}</span>${sub ? `<span class="rpt-item-sub">${esc(sub)}</span>` : ""}</button></li>`;
    };
    const group = (title, items, empty, showIfEmpty = false) => {
      if (!items.length && !showIfEmpty) return "";
      return `<h3 class="rpt-list-head"><span>${esc(title)}</span><span class="rpt-list-head-count">${items.length}</span></h3>${items.length ? `<ul>${items.join("")}</ul>` : `<p class="rpt-list-empty">${esc(q ? "No matching reports." : empty)}</p>`}`;
    };

    const stdGroupsHtml = groupedStandard().map(([cat, list]) => {
      const items = list.filter(({ r }) => match(r.title, r.category, r.description)).map(({ r, i }) => item("standard", String(i), r.title));
      return group(cat, items, "", false);
    }).join("");

    const { mine, shared } = state.lists;
    const mineItems = mine.filter((r) => match(r.name)).map((r) => item("saved", r.id, r.name, r.sharedRoles.length ? `Shared: ${r.sharedRoles.map((x) => ROLE_NAMES[x] || x).join(", ")}` : ""));
    const sharedItems = shared.filter((r) => match(r.name, r.owner)).map((r) => item("saved", r.id, r.name, `By ${r.owner}`));

    return `
      ${stdGroupsHtml || `<p class="rpt-list-empty">${esc(q ? "No matching reports." : "No standard reports for this role.")}</p>`}
      ${group("My Saved Reports", mineItems, "Reports you save appear here.", true)}
      ${group("Shared With Me", sharedItems, "Nothing shared yet.", sharedItems.length > 0)}`;
  }

  function bindListItems(nav) {
    nav.querySelectorAll(".rpt-item[data-kind]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.kind === "standard") openStandard(Number(b.dataset.id));
      else openSaved(Number(b.dataset.id));
    }));
  }

  function renderList() {
    const nav = body.querySelector("#rpt-list");
    if (!nav) return;
    nav.innerHTML = `
      <div class="rpt-list-top">
        <button type="button" class="rpt-item" id="rpt-home-btn"${state.view === "home" ? ' aria-current="true"' : ""}>
          <span>Overview &amp; All Reports</span>
        </button>
        <div class="rpt-list-search">
          <label class="rpt-sr" for="rpt-list-filter">Filter reports</label>
          <input id="rpt-list-filter" type="search" placeholder="Search reports..." value="${esc(state.listFilter)}" autocomplete="off">
        </div>
      </div>
      <div id="rpt-list-groups" class="rpt-list-groups">${listGroupsHtml()}</div>
      <div class="rpt-list-foot">
        <button type="button" class="btn rpt-new" id="rpt-new">+ Custom Report</button>
        ${state.meta && state.meta.canEditRules ? `<button type="button" class="btn rpt-rules-btn" id="rpt-rules" aria-pressed="${state.view === "rules"}">Alert Rules</button>` : ""}
      </div>`;

    nav.querySelector("#rpt-home-btn").addEventListener("click", () => {
      state.view = "home";
      drawChart(null);
      renderAll();
      renderHome();
    });
    nav.querySelector("#rpt-new").addEventListener("click", newReport);
    const search = nav.querySelector("#rpt-list-filter");
    search.addEventListener("input", (e) => {
      state.listFilter = e.target.value;
      const groups = nav.querySelector("#rpt-list-groups");
      if (groups) { groups.innerHTML = listGroupsHtml(); bindListItems(nav); }
    });
    bindListItems(nav);
    const rules = nav.querySelector("#rpt-rules");
    if (rules) rules.addEventListener("click", () => {
      state.view = state.view === "rules" ? "home" : "rules";
      renderAll();
      if (state.view === "rules") showRules();
      else renderHome();
    });
  }

  async function loadLists() {
    const data = await api("/api/report-builder/saved");
    state.lists = { standard: data.standard || [], mine: data.mine || [], shared: data.shared || [] };
  }

  async function loadAttention() {
    try {
      state.attention = await api("/api/reports/attention");
    } catch {
      state.attention = { items: [] };
    }
  }

  // ---- Overview / Report Gallery Home View ------------------------------------------------------------
  function renderHome() {
    const main = body.querySelector("#rpt-main");
    if (!main) return;
    setStatus("");
    drawChart(null);

    const attItems = (state.attention && Array.isArray(state.attention.items)) ? state.attention.items : [];
    const attHtml = attItems.length ? `
      <section>
        <h4 class="rpt-home-sec-title">Needs Attention Right Now (${attItems.length})</h4>
        <div class="rpt-att-grid">
          ${attItems.map((a, idx) => `
            <button type="button" class="rpt-att-card" data-att-idx="${idx}">
              <span class="rpt-att-card-title">${esc(a.label)}</span>
              <span class="rpt-att-card-meta">
                <span>${a.count.toLocaleString("en-IN")} item${a.count === 1 ? "" : "s"}</span>
                ${a.amount != null ? `<span>Rs. ${money(a.amount)}</span>` : ""}
              </span>
            </button>`).join("")}
        </div>
      </section>` : "";

    const catsHtml = groupedStandard().map(([cat, list]) => `
      <section>
        <h4 class="rpt-home-sec-title">${esc(cat)}</h4>
        <div class="rpt-cat-grid">
          ${list.map(({ r, i }) => `
            <button type="button" class="rpt-card" data-std-idx="${i}">
              <span class="rpt-card-title">${esc(r.title)}</span>
              <span class="rpt-card-desc">${esc(r.description || "Run standard operational report.")}</span>
            </button>`).join("")}
        </div>
      </section>`).join("");

    main.innerHTML = `
      <div class="rpt-home">
        <div class="rpt-home-banner">
          <div>
            <h3>Reports &amp; Plant Intelligence</h3>
            <p>Pick a ready-made department report below, drill into live exceptions, or build your own custom report with Excel &amp; PDF export.</p>
          </div>
          <button type="button" class="btn rpt-btn-primary" id="rpt-home-new">+ Build Custom Report</button>
        </div>
        ${attHtml}
        ${catsHtml}
      </div>`;

    const btnNew = main.querySelector("#rpt-home-new");
    if (btnNew) btnNew.addEventListener("click", newReport);

    main.querySelectorAll("[data-std-idx]").forEach((btn) => {
      btn.addEventListener("click", () => openStandard(Number(btn.dataset.stdIdx)));
    });
    main.querySelectorAll("[data-att-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const a = attItems[Number(btn.dataset.attIdx)];
        if (!a) return;
        const p = a.params || {};
        const exact = state.lists.standard.findIndex((r) => r.key === a.report && Object.entries(r.params).every(([k, v]) => p[k] == null || String(p[k]) === String(v)));
        const pick = exact >= 0 ? exact : state.lists.standard.findIndex((r) => r.key === a.report);
        if (pick >= 0) openStandard(pick, p);
      });
    });
  }

  // ---- Opening reports --------------------------------------------------------------------------------
  function open(source, name, spec, builderOpen = false) {
    Object.assign(state, { source, name, spec, dirty: false, view: "report", sharing: false, builderOpen, rowSearch: "" });
    renderAll();
    return run();
  }

  function openStandard(i, params) {
    const r = state.lists.standard[i];
    if (r) open({ type: "standard", id: String(i), key: r.key, category: r.category, description: r.description, params: { ...r.params, ...(params || {}) } }, r.title, null, false);
  }

  function openSaved(id) {
    const row = [...state.lists.mine, ...state.lists.shared].find((r) => r.id === id);
    if (row) open({ type: "saved", row }, row.name, copy(row.spec), false);
  }

  function newReport() {
    const first = state.meta.datasets[0];
    if (!first) return;
    open({ type: "new" }, "", { dataset: first.key, columns: first.fields.slice(0, 6).map((f) => f.key), filters: [], period: { kind: first.dateField ? "this_month" : "all" }, chart: { type: "bar" } }, true);
  }

  function markChanged() {
    state.dirty = true;
    if (state.source.type === "standard") { state.source = { type: "copy", from: state.name, category: state.source.category }; return true; }
    return false;
  }

  function changed() {
    markChanged();
    renderBuilder();
    renderTop();
    renderQuickBar();
    renderList();
    clearTimeout(state.timer);
    state.timer = setTimeout(run, 350);
  }

  // ---- Header & Instant Quick Control Bar -------------------------------------------------------------
  function canSave() {
    return state.source.type === "saved" ? state.source.row.canEdit : state.source.type === "new" || state.source.type === "copy";
  }

  function activeFilterCount() {
    if (!state.spec || !Array.isArray(state.spec.filters)) return 0;
    return state.spec.filters.filter((f) => f.value !== "" && f.value != null && (f.op !== "between" || (f.value2 !== "" && f.value2 != null))).length;
  }

  function renderTop() {
    const top = body.querySelector("#rpt-top");
    if (!top) return;
    const saved = state.source.type === "saved" ? state.source.row : null;
    const readOnly = state.source.type === "standard" || (saved && !saved.canEdit);
    const savePrimary = canSave() && (state.dirty || state.source.type === "new" || state.source.type === "copy");
    const fltCount = activeFilterCount();
    const d = ds();
    const catLabel = state.source.category || (d ? d.title : "Custom Report");

    const note = state.source.type === "standard" ? (state.source.description || "Standard report. Use quick period pills below or open Customize to save your own copy.")
      : saved && !saved.canEdit ? `Shared by ${saved.owner}. Click Save as to create your own editable copy.`
        : state.source.type === "copy" ? `Customized from "${state.source.from}" (unsaved).`
          : saved && state.dirty ? "Unsaved changes." : "";

    top.innerHTML = `
      <div class="rpt-top-row">
        <div class="rpt-title-block">
          <div class="rpt-title-line">
            ${readOnly
              ? `<h2 class="rpt-title-text">${esc(state.name || "Report")}</h2>`
              : `<input id="rpt-name" class="rpt-name-input" type="text" maxlength="80" placeholder="Untitled custom report..." value="${esc(state.name)}">`}
            <span class="rpt-cat-pill">${esc(catLabel)}</span>
          </div>
          ${note ? `<p class="rpt-note">${esc(note)}</p>` : ""}
        </div>

        <div class="rpt-actions">
          <button type="button" class="btn rpt-toggle-builder" id="rpt-toggle-builder" aria-pressed="${state.builderOpen}">${state.builderOpen ? "Hide Builder" : "Customize"}${fltCount ? `<span class="rpt-badge" aria-label="${fltCount} active filters">${fltCount}</span>` : ""}</button>
          ${canSave() ? `<button type="button" class="btn${savePrimary ? " rpt-btn-primary" : ""}" id="rpt-save">Save</button>` : ""}
          ${state.source.type !== "new" ? '<button type="button" class="btn" id="rpt-saveas">Save as</button>' : ""}
          ${saved && state.meta.canShare ? `<button type="button" class="btn" id="rpt-share" aria-pressed="${state.sharing}">Share</button>` : ""}
          ${saved && saved.canEdit ? '<button type="button" class="btn rpt-btn-danger" id="rpt-delete">Delete</button>' : ""}
          <button type="button" class="btn${!savePrimary ? " rpt-btn-primary" : ""}" id="rpt-excel">Excel</button>
          <button type="button" class="btn" id="rpt-pdf">PDF / Print</button>
        </div>
      </div>
      ${state.sharing && saved ? `<fieldset class="rpt-share"><legend>Share with roles</legend>
        ${state.meta.roles.filter((r) => r !== "OWNER").map((r) => `<label><input type="checkbox" value="${r}"${saved.sharedRoles.includes(r) ? " checked" : ""}> ${esc(ROLE_NAMES[r] || r)}</label>`).join("")}
        <button type="button" class="btn rpt-btn-accent" id="rpt-share-save">Save sharing</button></fieldset>` : ""}`;

    const nameInput = top.querySelector("#rpt-name");
    if (nameInput) nameInput.addEventListener("input", (e) => { state.name = e.target.value; });
    const on = (id, fn) => { const el = top.querySelector(id); if (el) el.addEventListener("click", fn); };
    on("#rpt-toggle-builder", () => { state.builderOpen = !state.builderOpen; renderBuilder(); renderTop(); });
    on("#rpt-save", () => save(false));
    on("#rpt-saveas", () => save(true));
    on("#rpt-share", () => { state.sharing = !state.sharing; renderTop(); });
    on("#rpt-share-save", shareSave);
    on("#rpt-delete", remove);
    on("#rpt-excel", exportExcel);
    on("#rpt-pdf", printPdf);
  }

  function renderQuickBar() {
    const bar = body.querySelector("#rpt-quickbar");
    if (!bar) return;
    const d = ds();
    const s = state.spec;
    if (!d || !s) { bar.innerHTML = ""; bar.hidden = true; return; }
    bar.hidden = false;

    const hasDate = d.fields.some((f) => f.type === "date");
    const curPeriod = (s.period && s.period.kind) || "all";
    const curChart = (s.chart && s.chart.type) || "none";

    const pillsHtml = hasDate ? `
      <div class="rpt-pills" role="group" aria-label="Quick date period">
        ${QUICK_PERIODS.map((pk) => `<button type="button" class="btn rpt-pill" data-qperiod="${pk}" aria-pressed="${curPeriod === pk}">${esc(PERIOD_NAMES[pk] || pk)}</button>`).join("")}
        ${curPeriod === "custom" ? `
          <span class="rpt-custom-dates">
            <input type="date" id="rpt-qfrom" value="${esc(s.period && s.period.from || "")}" aria-label="From date">
            <span>to</span>
            <input type="date" id="rpt-qto" value="${esc(s.period && s.period.to || "")}" aria-label="To date">
          </span>` : ""}
      </div>` : `<span style="font-size: 11.5px; color: var(--pc-muted);">Live snapshot (current financial year)</span>`;

    bar.innerHTML = `
      ${pillsHtml}
      <div class="rpt-quick-right">
        <input type="search" id="rpt-row-search" class="rpt-row-search" placeholder="Search rows (party, item, bill)..." value="${esc(state.rowSearch)}" autocomplete="off">
        <div class="rpt-chart-seg" role="group" aria-label="Chart type">
          ${["bar", "line", "pie", "none"].map((ct) => `<button type="button" class="btn rpt-seg-btn" data-qchart="${ct}" aria-pressed="${curChart === ct}">${esc(CHART_NAMES[ct])}</button>`).join("")}
        </div>
      </div>`;

    bar.querySelectorAll("[data-qperiod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pk = btn.dataset.qperiod;
        s.period = { ...(s.period || {}), kind: pk };
        if (pk === "custom" && !s.period.from) {
          const t = new Date().toISOString().slice(0, 10);
          s.period.from = t.slice(0, 8) + "01";
          s.period.to = t;
        }
        changed();
      });
    });
    const qfrom = bar.querySelector("#rpt-qfrom");
    const qto = bar.querySelector("#rpt-qto");
    if (qfrom) qfrom.addEventListener("change", (e) => { s.period.from = e.target.value; changed(); });
    if (qto) qto.addEventListener("change", (e) => { s.period.to = e.target.value; changed(); });

    const rowSearchEl = bar.querySelector("#rpt-row-search");
    if (rowSearchEl) {
      rowSearchEl.addEventListener("input", (e) => {
        state.rowSearch = e.target.value;
        if (state.result) renderResult();
      });
    }

    bar.querySelectorAll("[data-qchart]").forEach((btn) => {
      btn.addEventListener("click", () => {
        s.chart = { ...(s.chart || {}), type: btn.dataset.qchart };
        changed();
      });
    });
  }

  // ---- Advanced Query Builder Drawer ------------------------------------------------------------------
  function valueOptions(d, current) {
    return [
      ...d.measures.map((m) => opt(`m:${m.key}`, m.label, current)),
      opt("count", "Count of records", current),
      ...d.fields.filter((f) => isNum(f.type)).map((f) => opt(`f:${f.key}`, f.label, current))
    ].join("");
  }

  function renderBuilder() {
    const form = body.querySelector("#rpt-builder");
    const d = ds();
    if (!form) return;
    if (!d || !state.spec) { form.innerHTML = ""; form.hidden = true; return; }
    form.hidden = !state.builderOpen;
    const s = state.spec;
    const dateFields = d.fields.filter((f) => f.type === "date");
    const groupable = d.fields.filter((f) => f.type === "text" || f.type === "date");
    const period = s.period || { kind: "all" };
    const grouped = Boolean(s.groupBy && s.groupBy.field);
    const gField = grouped ? fieldOf(s.groupBy.field) : null;
    const sField = s.splitBy && s.splitBy.field ? fieldOf(s.splitBy.field) : null;
    const bucketSel = (name, cur) => `<select data-b="${name}">${state.meta.buckets.map((b) => opt(b, BUCKET_NAMES[b] || b, cur || "month")).join("")}</select>`;
    const filters = (s.filters || []).map((flt, i) => {
      const f = fieldOf(flt.field) || d.fields[0];
      const ops = f.type === "text" ? ["is", "is_not", "contains"] : ["gt", "lt", "between"];
      const names = f.type === "date" ? DATE_OP_NAMES : OP_NAMES;
      const type = f.type === "date" ? "date" : f.type === "text" ? "text" : "number";
      const list = f.options ? ` list="rpt-opt-${esc(f.key)}"` : "";
      return `<div class="rpt-row" data-filter="${i}">
        <select data-k="field" aria-label="Filter field">${d.fields.map((x) => opt(x.key, x.label, f.key)).join("")}</select>
        <select data-k="op" aria-label="Filter condition">${ops.map((o) => opt(o, names[o], flt.op)).join("")}</select>
        <input data-k="value" type="${type}" value="${esc(flt.value)}" aria-label="Filter value"${list}>
        ${flt.op === "between" ? `<span>and</span><input data-k="value2" type="${type}" value="${esc(flt.value2)}" aria-label="Second filter value">` : ""}
        ${f.options ? `<datalist id="rpt-opt-${esc(f.key)}">${f.options.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>` : ""}
        <button type="button" class="btn rpt-x" data-remove-filter="${i}">Remove</button>
      </div>`;
    }).join("");
    const values = (s.values && s.values.length ? s.values : [{ agg: "count" }]).map((v, i) => {
      const cur = v.measure ? `m:${v.measure}` : v.field ? `f:${v.field}` : "count";
      return `<div class="rpt-row" data-value="${i}">
        <select data-k="what" aria-label="Value">${valueOptions(d, cur)}</select>
        ${v.field ? `<select data-k="agg" aria-label="Calculation">${["sum", "avg", "min", "max", "count"].map((a) => opt(a, state.meta.aggs[a], v.agg)).join("")}</select>` : ""}
        ${(s.values || []).length > 1 && !sField ? `<button type="button" class="btn rpt-x" data-remove-value="${i}">Remove</button>` : ""}
      </div>`;
    }).join("");
    const chart = s.chart || { type: "none" };
    const detailChartBy = !grouped && chart.type !== "none"
      ? `<label class="rpt-field"><span>Chart by</span><select data-c="by">${opt("", "Choose a field", chart.by || "")}${groupable.map((f) => opt(f.key, f.label, chart.by)).join("")}</select></label>
         <label class="rpt-field"><span>Chart value</span><select data-c="value">${opt("", "Count of records", chart.value || "")}${d.fields.filter((f) => isNum(f.type) && (s.columns || []).includes(f.key)).map((f) => opt(f.key, `Sum of ${f.label.toLowerCase()}`, chart.value)).join("")}</select></label>` : "";

    form.innerHTML = `
      <div class="rpt-grid">
        <label class="rpt-field"><span>Dataset</span><select id="rpt-ds">${state.meta.datasets.map((x) => opt(x.key, x.title, s.dataset)).join("")}</select></label>
        ${dateFields.length > 1 && period.kind !== "all" ? `<label class="rpt-field"><span>Date field</span><select id="rpt-period-field">${dateFields.map((f) => opt(f.key, f.label, period.field || d.dateField)).join("")}</select></label>` : ""}
        <label class="rpt-field"><span>Group by</span><select id="rpt-group">${opt("", "No grouping (detail rows)", grouped ? s.groupBy.field : "")}${groupable.map((f) => opt(f.key, f.label, grouped ? s.groupBy.field : "")).join("")}</select></label>
        ${gField && gField.type === "date" ? `<label class="rpt-field"><span>Group dates by</span>${bucketSel("group", s.groupBy.bucket)}</label>` : ""}
        ${grouped ? `<label class="rpt-field"><span>Split by</span><select id="rpt-split">${opt("", "No split", sField ? sField.key : "")}${groupable.filter((f) => f.key !== s.groupBy.field).map((f) => opt(f.key, f.label, sField ? sField.key : "")).join("")}</select></label>` : ""}
        ${sField && sField.type === "date" ? `<label class="rpt-field"><span>Split dates by</span>${bucketSel("split", s.splitBy.bucket)}</label>` : ""}
        ${detailChartBy}
      </div>
      ${grouped
        ? `<fieldset class="rpt-set"><legend>Calculated Values${sField ? " (one value when split)" : ""}</legend>${values}
            ${sField || (s.values || []).length >= 8 ? "" : '<button type="button" class="btn" id="rpt-add-value">+ Add value</button>'}</fieldset>`
        : `<fieldset class="rpt-set"><legend>Visible Columns</legend><div class="rpt-checks">${d.fields.map((f) => `<label><input type="checkbox" data-col="${esc(f.key)}"${(s.columns || []).includes(f.key) ? " checked" : ""}> ${esc(f.label)}</label>`).join("")}</div></fieldset>`}
      <fieldset class="rpt-set"><legend>Filters</legend>${filters || '<p class="rpt-list-empty">No filters applied.</p>'}
        ${(s.filters || []).length >= 20 ? "" : '<button type="button" class="btn" id="rpt-add-filter">+ Add filter</button>'}</fieldset>`;
    bindBuilder(form, d);
  }

  function bindBuilder(form, d) {
    const s = state.spec;
    const on = (sel, ev, fn) => { const el = form.querySelector(sel); if (el) el.addEventListener(ev, fn); };
    on("#rpt-ds", "change", (e) => {
      const nd = state.meta.datasets.find((x) => x.key === e.target.value);
      state.spec = { dataset: nd.key, columns: nd.fields.slice(0, 6).map((f) => f.key), filters: [], period: { kind: nd.dateField ? (s.period && s.period.kind) || "this_month" : "all" }, chart: { type: (s.chart && s.chart.type) || "bar" } };
      changed();
    });
    on("#rpt-period-field", "change", (e) => { s.period.field = e.target.value; changed(); });
    on("#rpt-group", "change", (e) => {
      if (!e.target.value) { delete s.groupBy; delete s.splitBy; delete s.values; if (!s.columns || !s.columns.length) s.columns = d.fields.slice(0, 6).map((f) => f.key); }
      else { s.groupBy = { field: e.target.value }; if (!s.values || !s.values.length) s.values = [{ agg: "count" }]; if (s.splitBy && s.splitBy.field === e.target.value) delete s.splitBy; }
      delete s.sort;
      if (s.chart) { delete s.chart.by; delete s.chart.value; delete s.chart.top; }
      changed();
    });
    on("#rpt-split", "change", (e) => {
      if (!e.target.value) delete s.splitBy; else { s.splitBy = { field: e.target.value }; s.values = (s.values || [{ agg: "count" }]).slice(0, 1); }
      changed();
    });
    form.querySelectorAll("select[data-b]").forEach((el) => el.addEventListener("change", () => { (el.dataset.b === "group" ? s.groupBy : s.splitBy).bucket = el.value; changed(); }));
    form.querySelectorAll("select[data-c]").forEach((el) => el.addEventListener("change", () => { s.chart[el.dataset.c] = el.value || undefined; changed(); }));
    form.querySelectorAll("input[data-col]").forEach((el) => el.addEventListener("change", () => {
      const set = new Set(s.columns || []);
      if (el.checked) set.add(el.dataset.col); else set.delete(el.dataset.col);
      s.columns = d.fields.map((f) => f.key).filter((k) => set.has(k));
      changed();
    }));
    form.querySelectorAll("[data-value]").forEach((row) => {
      const i = Number(row.dataset.value);
      if (!s.values || !s.values.length) s.values = [{ agg: "count" }];
      row.querySelector('[data-k="what"]').addEventListener("change", (e) => {
        const v = e.target.value;
        s.values[i] = v === "count" ? { agg: "count" } : v.startsWith("m:") ? { measure: v.slice(2) } : { field: v.slice(2), agg: "sum" };
        changed();
      });
      const agg = row.querySelector('[data-k="agg"]');
      if (agg) agg.addEventListener("change", (e) => { s.values[i].agg = e.target.value; changed(); });
    });
    form.querySelectorAll("[data-remove-value]").forEach((b) => b.addEventListener("click", () => { s.values.splice(Number(b.dataset.removeValue), 1); changed(); }));
    on("#rpt-add-value", "click", () => { s.values = [...(s.values || [{ agg: "count" }]), { agg: "count" }]; changed(); });
    form.querySelectorAll("[data-filter]").forEach((row) => {
      const flt = s.filters[Number(row.dataset.filter)];
      row.querySelector('[data-k="field"]').addEventListener("change", (e) => {
        const f = fieldOf(e.target.value);
        Object.assign(flt, { field: f.key, op: f.type === "text" ? "is" : "gt", value: "", value2: "" });
        changed();
      });
      row.querySelector('[data-k="op"]').addEventListener("change", (e) => { flt.op = e.target.value; changed(); });
      row.querySelectorAll("input[data-k]").forEach((el) => el.addEventListener("input", () => {
        flt[el.dataset.k] = el.value;
        if (markChanged()) { renderTop(); renderList(); }
        clearTimeout(state.timer);
        state.timer = setTimeout(run, 400);
      }));
    });
    form.querySelectorAll("[data-remove-filter]").forEach((b) => b.addEventListener("click", () => { s.filters.splice(Number(b.dataset.removeFilter), 1); changed(); }));
    on("#rpt-add-filter", "click", () => {
      const f = d.fields[0];
      s.filters = [...(s.filters || []), { field: f.key, op: f.type === "text" ? "is" : "gt", value: "" }];
      renderBuilder();
    });
  }

  // ---- Running & Rendering Results --------------------------------------------------------------------
  function runnableSpec() {
    const s = copy(state.spec);
    s.filters = (s.filters || []).filter((f) => f.value !== "" && f.value != null && (f.op !== "between" || (f.value2 !== "" && f.value2 != null)));
    if (s.period && s.period.kind === "custom" && !(s.period.from && s.period.to)) s.period = { kind: "all" };
    return s;
  }

  function runBody() {
    if (state.source.type === "standard") return { standard: state.source.key, params: state.source.params };
    if (state.source.type === "saved" && !state.dirty) return { savedId: state.source.row.id };
    return { spec: runnableSpec(), name: state.name };
  }

  async function run() {
    if (state.view !== "report" || (state.source.type !== "standard" && !state.spec)) return;
    const seq = ++state.seq;
    const req = runBody();
    setStatus("Loading report data...");
    try {
      const data = await post("/api/report-builder/run", req);
      if (seq !== state.seq) return;
      state.result = data;
      if (!req.spec) { state.spec = copy(data.spec); renderBuilder(); renderTop(); renderQuickBar(); }
      renderResult();
    } catch (err) {
      if (seq !== state.seq) return;
      state.result = null;
      drawChart(null);
      body.querySelector("#rpt-main").innerHTML = "";
      setStatus(err.message);
    }
  }

  function renderResult() {
    const r = state.result;
    if (!r) return;
    const grouped = r.columns[0] && r.columns[0].key === "group";
    const q = state.rowSearch.trim().toLowerCase();
    const visibleRows = q
      ? r.rows.filter((row) => r.columns.some((c) => rawCell(c, row[c.key]).toLowerCase().includes(q)))
      : r.rows;

    const parts = [
      q ? `Showing ${visibleRows.length.toLocaleString("en-IN")} of ${r.count.toLocaleString("en-IN")} ${grouped ? "groups" : "records"}`
        : r.count ? `${r.count.toLocaleString("en-IN")} ${grouped ? "group" : "record"}${r.count === 1 ? "" : "s"}` : "No records found for these filters"
    ];
    if (r.period) parts.push(`${day(r.period.from)} to ${day(r.period.to)}`);
    if (r.truncated) parts.push(`showing first ${r.limit.toLocaleString("en-IN")}; Excel exports up to 50,000`);
    if (r.hidden && r.hidden.length) parts.push(`hidden for role: ${r.hidden.join(", ")}`);
    setStatus(parts.join("  |  "));

    const sort = state.spec && state.spec.sort;
    const head = r.columns.map((c) => {
      const dir = sort && sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none";
      return `<th scope="col" class="${isNum(c.type) ? "rpt-num" : ""}" aria-sort="${dir}"><button type="button" class="rpt-sort" data-sort="${esc(c.key)}">${esc(c.label)}</button></th>`;
    }).join("");

    const rowsHtml = visibleRows.map((row) => `<tr>${r.columns.map((c) => `<td class="${isNum(c.type) ? "rpt-num" : ""}">${formatCellHtml(c, row[c.key], false)}</td>`).join("")}</tr>`).join("");
    const hasTotal = r.total && Object.values(r.total).some((v) => v != null);
    const foot = hasTotal && !q ? `<tfoot><tr>${r.columns.map((c, i) => `<td class="${isNum(c.type) ? "rpt-num" : ""}">${i === 0 ? "Grand Total" : formatCellHtml(c, r.total[c.key], true)}</td>`).join("")}</tr></tfoot>` : "";
    const hasChart = r.chart && r.chart.labels && r.chart.labels.length > 0 && r.rows.length > 0;

    const primaryMoneyCol = hasTotal ? r.columns.find((c) => c.type === "money" && r.total[c.key] != null) : null;
    const primaryNumCol = hasTotal ? r.columns.find((c) => c.type !== "money" && isNum(c.type) && r.total[c.key] != null) : null;
    const fltCount = activeFilterCount();

    const kpiCards = [
      { label: grouped ? "Total Groups" : "Total Records", value: r.count.toLocaleString("en-IN"), sub: q ? `${visibleRows.length} matching search` : (r.truncated ? `First ${r.limit.toLocaleString("en-IN")} shown` : ""), accent: false },
      ...(primaryMoneyCol ? [{ label: `Total ${primaryMoneyCol.label}`, value: `Rs. ${money(r.total[primaryMoneyCol.key])}`, sub: "", accent: true }] : []),
      ...(primaryNumCol ? [{ label: `Total ${primaryNumCol.label}`, value: rawCell(primaryNumCol, r.total[primaryNumCol.key]), sub: "", accent: !primaryMoneyCol }] : []),
      { label: "Period", value: r.period ? `${day(r.period.from)} - ${day(r.period.to)}` : "All dates", sub: fltCount ? `${fltCount} custom filter${fltCount === 1 ? "" : "s"} active` : "Standard scope", accent: false }
    ];

    const kpisHtml = `<div class="rpt-kpis" id="rpt-kpis" aria-label="Report summary">${kpiCards.map((k) => `<div class="rpt-kpi${k.accent ? " rpt-kpi--accent" : ""}"><span class="rpt-kpi-label">${esc(k.label)}</span><strong class="rpt-kpi-val">${esc(k.value)}</strong>${k.sub ? `<span class="rpt-kpi-sub">${esc(k.sub)}</span>` : ""}</div>`).join("")}</div>`;
    const emptyHtml = `<div class="rpt-empty"><p>${q ? `No rows match "${esc(state.rowSearch)}".` : "No records match the current period and filters."}</p>${!q && !state.builderOpen ? '<button type="button" class="btn rpt-btn-accent" id="rpt-empty-customize">Adjust Period or Filters</button>' : ""}</div>`;

    body.querySelector("#rpt-main").innerHTML = `
      ${kpisHtml}
      ${hasChart ? `<figure class="rpt-chart">${r.chart.label ? `<figcaption>${esc(r.chart.label)}</figcaption>` : ""}<div class="rpt-chart-box"><canvas id="rpt-canvas" aria-label="${esc(r.chart.label || r.title)}" role="img"></canvas></div></figure>` : ""}
      ${visibleRows.length ? `<div class="rpt-table-wrap"><table class="rpt-table"><caption class="rpt-sr">${esc(r.title)}</caption><thead><tr>${head}</tr></thead><tbody>${rowsHtml}</tbody>${foot}</table></div>` : emptyHtml}`;

    const emptyBtn = body.querySelector("#rpt-empty-customize");
    if (emptyBtn) emptyBtn.addEventListener("click", () => { state.builderOpen = true; renderBuilder(); renderTop(); renderResult(); });
    body.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
      if (!state.spec || (r.columns.length && r.columns[0].key === "group" && state.spec.splitBy)) return;
      const key = b.dataset.sort;
      const cur = state.spec.sort;
      state.spec.sort = { key, dir: cur && cur.key === key && cur.dir === "desc" ? "asc" : "desc" };
      changed();
    }));
    drawChart(hasChart ? r.chart : null);
  }

  function drawChart(chart) {
    if (state.chart) { state.chart.destroy(); state.chart = null; }
    const canvas = body.querySelector("#rpt-canvas");
    if (!chart || !canvas || !window.Chart) return;
    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue("--pc-muted").trim() || "#8b949e";
    const grid = css.getPropertyValue("--pc-border-subtle").trim() || "rgba(148,163,184,0.16)";
    const surface = css.getPropertyValue("--pc-surface").trim() || "#161b22";
    const palette = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4", "#ef4444", "#84cc16"];
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pie = chart.type === "pie";
    const many = chart.series.length > 1;
    state.chart = new window.Chart(canvas, {
      type: chart.type,
      data: {
        labels: chart.labels,
        datasets: chart.series.map((s, i) => ({
          label: s.label,
          data: s.values,
          backgroundColor: pie ? s.values.map((_, j) => palette[j % palette.length]) : palette[i % palette.length],
          borderColor: pie ? surface : palette[i % palette.length],
          borderRadius: pie ? 0 : 4,
          maxBarThickness: 44,
          tension: 0.25,
          fill: false
        }))
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduce ? false : { duration: 220 },
        plugins: { legend: { display: pie || many, labels: { color: ink, font: { family: "'DM Sans', sans-serif", size: 12 } } } },
        scales: pie ? {} : {
          x: { stacked: many && chart.type === "bar", ticks: { color: ink, font: { family: "'DM Sans', sans-serif", size: 11 } }, grid: { display: false } },
          y: { stacked: many && chart.type === "bar", beginAtZero: true, ticks: { color: ink, font: { family: "'DM Mono', ui-monospace, monospace", size: 11 }, callback: (v) => Number(v).toLocaleString("en-IN") }, grid: { color: grid } }
        }
      }
    });
  }

  // ---- Save, Share, Delete, Export, Rules -------------------------------------------------------------
  async function save(asNew) {
    if (!state.spec) return;
    const saved = state.source.type === "saved" ? state.source.row : null;
    let name = state.name.trim();
    if (asNew && saved && name === saved.name) name = `${name} (copy)`.slice(0, 80);
    if (!name) {
      const entered = window.prompt("Name for this saved report:", state.source.from ? `${state.source.from} (Custom)` : "Custom Report");
      if (!entered || !entered.trim()) return;
      name = entered.trim().slice(0, 80);
      state.name = name;
    }
    setStatus("Saving...");
    try {
      const payload = { name, spec: runnableSpec() };
      if (!asNew && saved) payload.id = saved.id;
      const data = await post("/api/report-builder/saved", payload);
      await loadLists();
      await open({ type: "saved", row: data.report }, data.report.name, copy(data.report.spec));
      setStatus(`Saved "${data.report.name}".`);
    } catch (err) {
      setStatus(err.message);
    }
  }

  async function shareSave() {
    const row = state.source.row;
    const roles = [...body.querySelectorAll(".rpt-share input:checked")].map((el) => el.value);
    setStatus("Saving sharing...");
    try {
      const data = await post("/api/report-builder/saved", { id: row.id, name: row.name, spec: row.spec, sharedRoles: roles });
      await loadLists();
      state.source = { type: "saved", row: data.report };
      state.sharing = false;
      renderList();
      renderTop();
      setStatus(roles.length ? `Shared with ${roles.map((x) => ROLE_NAMES[x] || x).join(", ")}.` : "Not shared.");
    } catch (err) {
      setStatus(err.message);
    }
  }

  async function remove() {
    const row = state.source.row;
    if (!window.confirm(`Delete the report "${row.name}"? This cannot be undone.`)) return;
    try {
      await api(`/api/report-builder/saved?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      await loadLists();
      state.view = "home";
      renderAll();
      renderHome();
      setStatus(`Deleted "${row.name}".`);
    } catch (err) {
      setStatus(err.message);
    }
  }

  async function exportExcel() {
    setStatus("Preparing Excel...");
    try {
      const res = await post("/api/report-builder/export", runBody(), { blob: true });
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
    const title = state.name.trim() || r.title;
    const period = r.period ? `Period: ${PK.fmtDate(r.period.from)} to ${PK.fmtDate(r.period.to)}` : `As on ${PK.fmtDate(new Date().toISOString().slice(0, 10))}`;
    const pdfCell = (c, v) => (v == null || v === "" ? "" : c.type === "money" ? PK.fmtNum(v, 2) : c.type === "date" ? PK.fmtDate(v) : c.type === "pct" ? `${qty(v)}%` : PK.esc(isNum(c.type) ? qty(v) : v));
    const cls = (c) => (isNum(c.type) ? "doc-num" : "");
    const head = r.columns.map((c) => `<th class="${cls(c)}">${PK.esc(c.label)}</th>`).join("");
    const rows = r.rows.map((row) => `<tr>${r.columns.map((c) => `<td class="${cls(c)}">${pdfCell(c, row[c.key])}</td>`).join("")}</tr>`).join("");
    const hasTotal = r.total && Object.values(r.total).some((v) => v != null);
    const total = hasTotal ? `<tr>${r.columns.map((c, i) => `<td class="${cls(c)}"><strong>${i === 0 ? "Grand Total" : pdfCell(c, r.total[c.key])}</strong></td>`).join("")}</tr>` : "";
    const mast = PK.masthead(comp, { kicker: "Report", title: title.toUpperCase(), subtitle: period }).replace(/<div class="doc-copy-pill" data-doc-copy-badge[^>]*>[^<]*<\/div>/, "");
    const html = `
      <div class="doc-sheet doc-sheet--compact">
        ${mast}
        <table class="doc-table"><thead><tr>${head}</tr></thead>
          <tbody>${rows || `<tr><td colspan="${r.columns.length}" class="doc-center">Nothing to show for these filters.</td></tr>`}${total}</tbody></table>
      </div>`;
    window.openPrintPreview({ title, html, size: "a4", orientation: r.columns.length > 6 ? "landscape" : "portrait" });
  }

  async function showRules() {
    setStatus("Loading rules...");
    drawChart(null);
    try {
      const data = await api("/api/reports/rules");
      body.querySelector("#rpt-main").innerHTML = `
        <form id="rpt-rules-form" class="rpt-rules">
          <div class="rpt-rules-head"><h3>Needs Attention Alert Rules</h3><p>Thresholds apply to every user in this company and drive the Cockpit &amp; Reports Overview alerts.</p></div>
          <div class="rpt-table-wrap"><table class="rpt-table">
            <caption class="rpt-sr">Needs attention rules</caption>
            <thead><tr><th scope="col">Alert Rule</th><th scope="col" class="rpt-num">Threshold</th><th scope="col">Active</th><th scope="col">Visible To</th></tr></thead>
            <tbody>${data.rules.map((r) => `
              <tr data-key="${esc(r.key)}">
                <td>${esc(r.label)}</td>
                <td class="rpt-num">${r.unit ? `<label><span class="rpt-sr">${esc(r.label)} threshold in ${esc(r.unit)}</span><input type="number" min="0" max="3650" step="1" value="${esc(r.threshold)}" data-f="threshold"></label> ${esc(r.unit)}` : "Always on"}</td>
                <td><label><span class="rpt-sr">${esc(r.label)} on</span><input type="checkbox" data-f="enabled"${r.enabled ? " checked" : ""}></label></td>
                <td>${esc(r.roles.map((x) => ROLE_NAMES[x] || x).join(", "))}</td>
              </tr>`).join("")}</tbody>
          </table></div>
          <button type="submit" class="btn rpt-btn-primary">Save Alert Rules</button>
        </form>`;
      setStatus("");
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
    setStatus("Saving rules...");
    try {
      await post("/api/reports/rules", { rules });
      await loadAttention();
      setStatus("Alert rules saved.");
      if (window.refreshDashboardAttention) window.refreshDashboardAttention();
    } catch (err) {
      setStatus(err.message);
    }
  }

  // ---- Shell ------------------------------------------------------------------------------------------
  function renderAll() {
    body.innerHTML = `
      <div class="rpt-layout">
        <nav id="rpt-list" class="rpt-list" aria-label="Reports"></nav>
        <div class="rpt-work">
          ${state.view === "report" ? '<div id="rpt-top" class="rpt-top"></div><div id="rpt-quickbar" class="rpt-quickbar" hidden></div><form id="rpt-builder" class="rpt-builder" aria-label="Build the report" hidden></form>' : ""}
          <p id="rpt-status" class="rpt-status" role="status"></p>
          <div id="rpt-main"></div>
        </div>
      </div>`;
    const form = body.querySelector("#rpt-builder");
    if (form) form.addEventListener("submit", (e) => e.preventDefault());
    renderList();
    if (state.view === "report") { renderTop(); renderQuickBar(); renderBuilder(); }
  }

  async function openReports(opts = {}) {
    state.role = opts.role || "";
    panel.hidden = false;
    panel.removeAttribute("hidden");
    panel.style.display = "flex";
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(panel);
    body.innerHTML = '<div style="padding: 20px;"><p class="rpt-status" role="status">Loading Reports Hub...</p></div>';
    try {
      const [meta] = await Promise.all([api("/api/report-builder/datasets"), loadLists(), loadAttention()]);
      state.meta = meta;
      if (!meta.datasets.length) {
        body.innerHTML = '<div style="padding: 20px;"><p class="rpt-status" role="status">No report datasets available for this role yet.</p></div>';
        return;
      }
      if (opts.key) {
        const p = opts.params || {};
        const exact = state.lists.standard.findIndex((r) => r.key === opts.key && Object.entries(r.params).every(([k, v]) => p[k] == null || String(p[k]) === String(v)));
        const pick = exact >= 0 ? exact : state.lists.standard.findIndex((r) => r.key === opts.key);
        if (pick >= 0) { openStandard(pick, p); return; }
      }
      state.view = "home";
      renderAll();
      renderHome();
    } catch (err) {
      body.innerHTML = `<div style="padding: 20px;"><p class="rpt-status" role="status">${esc(err.message)}</p></div>`;
    }
  }

  function closeReports() {
    clearTimeout(state.timer);
    drawChart(null);
    panel.hidden = true;
    panel.setAttribute("hidden", "true");
    panel.style.display = "none";
  }

  document.getElementById("reports-btn-x").addEventListener("click", closeReports);
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") closeReports(); });
  window.openReports = openReports;
  window.closeReports = closeReports;
})();
