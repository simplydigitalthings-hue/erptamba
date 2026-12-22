/**
 * SMART ERP - Multi-Role Dashboard Engine
 * Supports dedicated, role-tailored landing cockpits for:
 * - OWNER (Business Owner / Managing Director) with Chart.js analytics & custom date range
 * - PLANT_MANAGER (Plant Manager / Administrator)
 * - ACCOUNTS_BILLING (Accounts & Billing Controller)
 * - STORE_KEEPER (Stores & Warehouse Manager)
 * - PRODUCTION_SUPERVISOR (Production Supervisor / Shop-Floor)
 * - QA_INSPECTOR (Quality Assurance Officer)
 * - HR_PAYROLL (HR & Payroll Executive)
 *
 * Includes:
 * 1. Executive Role Switcher for Owner & Plant Manager
 * 2. Quick Date Range Presets (Today, This Month, This Quarter, Current FY) + Custom From/To
 * 3. Self-Hosted Chart.js interactive graphs (Revenue vs Inward Purchases, Top 5 Customers, Bank Liquidity)
 * 4. Background auto-refresh (60s) preserving active filters
 */

(() => {
  let isDashboardVisible = true;
  let cachedData = null;
  let activeRole = null;
  let activePreset = "all";
  let activeRange = "30"; // Owner / Plant analytics window: 7 | 30 | 90 | fy
  let activeFrom = "";
  let activeTo = "";
  let chartInstances = [];
  let metalModalTrapCleanup = null;

  function isSessionActive() {
    const mainWin = document.getElementById("main-window");
    return Boolean(window.currentSession && window.currentSession.username && mainWin && !mainWin.hidden);
  }

  function fmtRs(num) {
    const n = Number(num) || 0;
    return "Rs. " + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
  }

  function destroyCharts() {
    chartInstances.forEach((c) => {
      try { c.destroy(); } catch (e) {}
    });
    chartInstances = [];
  }

  function getDatePresetRange(preset) {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const pad = (n) => String(n).padStart(2, "0");
    const fmt = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;

    if (preset === "today") {
      const todayStr = fmt(now);
      return { from: todayStr, to: todayStr };
    }
    if (preset === "month") {
      const firstDay = new Date(y, m, 1);
      const lastDay = new Date(y, m + 1, 0);
      return { from: fmt(firstDay), to: fmt(lastDay) };
    }
    if (preset === "quarter") {
      let qStartMonth = 0;
      if (m >= 3 && m <= 5) qStartMonth = 3;
      else if (m >= 6 && m <= 8) qStartMonth = 6;
      else if (m >= 9 && m <= 11) qStartMonth = 9;
      else qStartMonth = 0;

      const qStart = new Date(y, qStartMonth, 1);
      const qEnd = new Date(y, qStartMonth + 3, 0);
      return { from: fmt(qStart), to: fmt(qEnd) };
    }
    return { from: "", to: "" };
  }

  async function loadDashboard(roleOverride, fromDate, toDate) {
    const cockpit = document.getElementById("dashboard-cockpit");
    if (!cockpit || !isSessionActive()) return;

    if (roleOverride) activeRole = roleOverride;
    if (fromDate !== undefined) activeFrom = fromDate;
    if (toDate !== undefined) activeTo = toDate;

    let url = "/api/dashboard/summary";
    const params = new URLSearchParams();
    if (activeRole) params.set("role", activeRole);
    if (activeFrom && activeTo) {
      params.set("from", activeFrom);
      params.set("to", activeTo);
    }
    const qs = params.toString();
    if (qs) url += "?" + qs;

    try {
      const res = await fetch(url);
      if (!res.ok) {
        console.warn("Failed to load dashboard summary, status:", res.status);
        return;
      }
      const data = await res.json();
      if (!data.ok) return;

      cachedData = data;
      activeRole = data.activeRole || "OWNER";
      const [analytics, attention] = await Promise.all([
        isNonAnalyticsRole(activeRole) ? null : fetchAnalytics(analyticsRoleOf(activeRole)),
        fetchAttention(activeRole)
      ]);
      if (analytics) data.analytics = analytics;
      data.attention = attention;
      renderDashboard(data);
    } catch (e) {
      console.error("Dashboard load error:", e);
    }
  }

  function renderDashboard(data) {
    destroyCharts();

    const role = data.activeRole || "OWNER";
    const isExecutive = Boolean(data.isExecutive);

    // 1. Render Control Toolbar
    renderControlToolbar(data);

    // 2. Render Role-Tailored Cockpit Content
    const contentContainer = document.getElementById("dash-dynamic-content");
    if (!contentContainer) return;

    if (role === "OWNER") {
      contentContainer.innerHTML = buildAnalyticsCockpitHtml(data);
      renderAnalyticsCharts(data.analytics);
    } else if (role === "ACCOUNTS_BILLING") {
      contentContainer.innerHTML = buildAccountsCockpitHtml(data);
    } else if (role === "STORE_KEEPER") {
      contentContainer.innerHTML = buildStoreCockpitHtml(data);
    } else if (role === "PRODUCTION_SUPERVISOR") {
      contentContainer.innerHTML = buildProductionCockpitHtml(data);
    } else if (role === "QA_INSPECTOR") {
      contentContainer.innerHTML = buildQACockpitHtml(data);
    } else if (role === "HR_PAYROLL") {
      contentContainer.innerHTML = buildHRCockpitHtml(data);
    } else {
      // Default to PLANT_MANAGER
      contentContainer.innerHTML = buildAnalyticsCockpitHtml({ ...data, activeRole: "PLANT_MANAGER" });
      renderAnalyticsCharts(data.analytics);
    }

    // "Needs attention" from the reports rules + Tasks & Handoffs Hub, above every role's cockpit
    contentContainer.insertAdjacentHTML("afterbegin", attentionHtml(data.attention) + '<div id="dash-tasks-slot"></div>');
    bindAttention(contentContainer, role);
    if (window.erpTasks) window.erpTasks.mount(contentContainer.querySelector("#dash-tasks-slot"));

    // 3. Render Metal Rates if widget present
    renderMetalRates(data.metalRates);

    // 4. Wire Action Buttons & Launchers
    bindRoleActions(data);
    bindQuickLaunchers();
  }

  function renderControlToolbar(data) {
    const container = document.getElementById("dash-toolbar-container");
    if (!container) return;

    const role = data.activeRole || "OWNER";
    const roleBadges = {
      OWNER: { name: "Business Owner", badgeClass: "badge-owner", icon: "" },
      PLANT_MANAGER: { name: "Plant Manager", badgeClass: "badge-primary", icon: "" },
      ACCOUNTS_BILLING: { name: "Accounts & Billing", badgeClass: "badge-info", icon: "" },
      STORE_KEEPER: { name: "Store & Warehouse", badgeClass: "badge-warning", icon: "" },
      PRODUCTION_SUPERVISOR: { name: "Production Shop-Floor", badgeClass: "badge-danger", icon: "" },
      QA_INSPECTOR: { name: "Quality Assurance", badgeClass: "badge-success", icon: "" },
      HR_PAYROLL: { name: "HR & Payroll", badgeClass: "badge-generic", icon: "" }
    };

    const currentBadge = roleBadges[role] || { name: role, badgeClass: "badge-primary", icon: "" };
    const allowedRoles = data.allowedRoles || [];

    container.innerHTML = `
      <div class="dash-toolbar-row">
        <div class="dash-role-container">
          <span class="dash-role-badge ${currentBadge.badgeClass}">
            ${currentBadge.icon} ${currentBadge.name} Cockpit
          </span>

          ${data.isExecutive && allowedRoles.length ? `
            <label style="font-size: 11px; font-weight: 600; color: var(--text-muted); display: inline-flex; align-items: center; gap: 4px;">
              <span style="white-space: nowrap;">View as</span>
              <select id="dash-role-select" class="dash-role-select" title="Switch Departmental Dashboard View">
                ${allowedRoles.map(r => `
                  <option value="${r.key}" ${r.key === role ? "selected" : ""}>${r.name}</option>
                `).join('')}
              </select>
            </label>
          ` : ''}

          <span style="font-size: 11px; color: var(--text-muted); font-weight: 500;">
            FY: ${data.company?.yearLabel || "2026-27"} &bull; ${escapeHtml(data.company?.name || "Tamba ERP")}
          </span>
        </div>

        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          ${!isNonAnalyticsRole(role) ? `
          <div class="dash-date-pills dash-range-pills" role="group" aria-label="Analytics range">
            ${ANALYTICS_RANGES.map(([v, label]) => `<button type="button" class="dash-date-pill ${activeRange === v ? 'active' : ''}" data-range="${v}" aria-pressed="${activeRange === v}">${label}</button>`).join('')}
          </div>
          ` : `
          <div class="dash-date-pills">
            <button type="button" class="dash-date-pill ${activePreset === 'all' ? 'active' : ''}" data-preset="all">Current FY</button>
            <button type="button" class="dash-date-pill ${activePreset === 'today' ? 'active' : ''}" data-preset="today">Today</button>
            <button type="button" class="dash-date-pill ${activePreset === 'month' ? 'active' : ''}" data-preset="month">This Month</button>
            <button type="button" class="dash-date-pill ${activePreset === 'quarter' ? 'active' : ''}" data-preset="quarter">This Quarter</button>
            <button type="button" class="dash-date-pill ${activePreset === 'custom' ? 'active' : ''}" data-preset="custom">Custom</button>
          </div>

          <div id="dash-custom-date-box" class="dash-custom-date-box" style="display: ${activePreset === 'custom' ? 'flex' : 'none'};">
            <input type="date" id="dash-date-from" class="dash-date-input" value="${activeFrom || ''}" />
            <span>to</span>
            <input type="date" id="dash-date-to" class="dash-date-input" value="${activeTo || ''}" />
            <button type="button" id="dash-btn-apply-date" class="dash-apply-btn">Apply</button>
          </div>
          `}

          <button type="button" id="dash-btn-refresh-view" class="dash-apply-btn" style="background: var(--bg-surface); color: var(--text-main); border: 1px solid var(--border-color);" title="Refresh live view">↻</button>
        </div>
      </div>
    `;

    // Wire Role Switcher
    const roleSelect = document.getElementById("dash-role-select");
    if (roleSelect) {
      roleSelect.addEventListener("change", (e) => {
        loadDashboard(e.target.value, activeFrom, activeTo);
      });
    }

    // Wire analytics range pills (Owner / Plant Manager)
    container.querySelectorAll(".dash-date-pill[data-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeRange = btn.dataset.range;
        loadDashboard(activeRole);
      });
    });

    // Wire Date Presets
    container.querySelectorAll(".dash-date-pill[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.preset;
        activePreset = preset;
        const customBox = document.getElementById("dash-custom-date-box");
        if (preset === "custom") {
          if (customBox) customBox.style.display = "flex";
          container.querySelectorAll(".dash-date-pill").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          return;
        }

        if (customBox) customBox.style.display = "none";
        const range = getDatePresetRange(preset);
        activeFrom = range.from;
        activeTo = range.to;
        loadDashboard(activeRole, activeFrom, activeTo);
      });
    });

    // Wire Custom Apply Button
    const applyBtn = document.getElementById("dash-btn-apply-date");
    if (applyBtn) {
      applyBtn.addEventListener("click", () => {
        const f = document.getElementById("dash-date-from")?.value || "";
        const t = document.getElementById("dash-date-to")?.value || "";
        if (!f || !t) {
          alert("Please select both From and To dates.");
          return;
        }
        activeFrom = f;
        activeTo = t;
        loadDashboard(activeRole, activeFrom, activeTo);
      });
    }

    // Wire Refresh View
    const refreshBtn = document.getElementById("dash-btn-refresh-view");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => {
        loadDashboard(activeRole, activeFrom, activeTo);
      });
    }
  }

  // =========================================================================
  // 1-2. OWNER + PLANT MANAGER ANALYTICS COCKPIT
  // (daily series from /api/dashboard/analytics, helpers in analytics-helpers.js)
  // =========================================================================
  const ANALYTICS_ROLES = {
    OWNER: {
      title: "Business overview", sub: "Sales, purchases and margin", chartTitle: "Revenue & spend",
      kpiColors: ["#7c6cf0", "#f59e42", "#34d399", "#ec4899"],
      listTitle: "Recent documents", search: "Search doc no or party",
      largestLabel: "Largest invoice", avgDocLabel: "Avg per invoice", avgDayLabel: "Avg per active day",
      empty: "No documents in this range.",
    },
    PLANT_MANAGER: {
      title: "Plant floor overview", sub: "Dispatch and inward movement", chartTitle: "Dispatch & inward",
      kpiColors: ["#7c6cf0", "#22d3ee", "#f59e42", "#ec4899"],
      listTitle: "Un-invoiced DCs", search: "Search DC no or party",
      largestLabel: "Largest DC", avgDocLabel: "Avg per DC", avgDayLabel: "Avg DCs per active day",
      empty: "All dispatched DCs have been billed.",
    },
  };
  const NON_ANALYTICS_ROLES = ["ACCOUNTS_BILLING", "STORE_KEEPER", "PRODUCTION_SUPERVISOR", "QA_INSPECTOR", "HR_PAYROLL"];
  const isNonAnalyticsRole = (role) => NON_ANALYTICS_ROLES.includes(role);
  const analyticsRoleOf = (role) => role === "OWNER" ? "OWNER" : "PLANT_MANAGER"; // matches the PLANT_MANAGER fallback in renderDashboard
  const ANALYTICS_RANGES = [["7", "7D"], ["30", "30D"], ["90", "90D"], ["fy", "FY"]];
  const SERIES_COLORS = { mfg: "#7c6cf0", lab: "#34d399", pur: "#f59e42" };
  const HEX_COLORS = ["#1f2523", "#3b2f86", "#7c6cf0", "#ec4899", "#f59e42", "#facc15"];
  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const compactIN = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
  const sumArr = (arr) => arr.reduce((a, b) => a + b, 0);
  const fmtRs0 = (n) => "Rs. " + Math.round(Number(n) || 0).toLocaleString("en-IN");
  const fmtNum = (n) => (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 1 });
  const fmtAmt = (n) => (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const shortDate = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }) : "";

  async function fetchAttention(role) {
    try {
      const res = await fetch(`/api/reports/attention?role=${encodeURIComponent(role)}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json.ok ? json : null;
    } catch (e) {
      console.error("Attention load error:", e);
      return null;
    }
  }

  function attentionHtml(att) {
    if (!att) return "";
    if (!att.checks) return "";
    const unitText = (i) => (i.unit && i.threshold ? ` (over ${i.threshold} days)` : "");
    const items = (att.items || []).map((i, n) => `
      <li>
        <span class="att-label">${escapeHtml(i.label)}${escapeHtml(unitText(i))}</span>
        <span class="att-count">${i.count} record${i.count === 1 ? "" : "s"}</span>
        ${i.amount != null ? `<span class="att-amount">${fmtRs(i.amount)}</span>` : ""}
        <button type="button" class="btn att-open" data-att="${n}">Open report</button>
      </li>`).join("");
    return `
      <section class="dash-attention" aria-labelledby="dash-attention-title">
        <h3 id="dash-attention-title">Needs attention</h3>
        ${items ? `<ol>${items}</ol>` : `<p class="att-none">Nothing off target in the ${att.checks} check${att.checks === 1 ? "" : "s"} for this role.</p>`}
      </section>`;
  }

  function bindAttention(container, role) {
    const att = cachedData && cachedData.attention;
    container.querySelectorAll(".att-open[data-att]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = att && att.items[Number(btn.dataset.att)];
        if (item && window.openReports) window.openReports({ key: item.report, params: item.params, role });
      });
    });
  }

  async function fetchAnalytics(role) {
    try {
      const res = await fetch(`/api/dashboard/analytics?role=${encodeURIComponent(role)}&range=${encodeURIComponent(activeRange)}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json.ok ? json : null;
    } catch (e) {
      console.error("Analytics load error:", e);
      return null;
    }
  }

  function smoothPath(pts) {
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)}` +
        ` ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  }

  function sparkSvg(values, color, id) {
    if (!values || values.length < 2) return "";
    const W = 220, H = 48, max = Math.max(...values.map(Math.abs)) || 1;
    const line = smoothPath(values.map((v, i) => [i * W / (values.length - 1), H - 4 - (Math.max(v, 0) / max) * (H - 10)]));
    return `<svg class="dash-an-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".45"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
      <path d="${line} L${W},${H} L0,${H} Z" fill="url(#${id})"/>
      <path d="${line}" fill="none" stroke="${color}" stroke-width="3" opacity=".35" class="dash-an-spark-glow"/>
      <path d="${line}" fill="none" stroke="${color}" stroke-width="1.6"/>
    </svg>`;
  }

  function kpiCardHtml(k, color, i, periodText) {
    const value = k.fmt === "rs" ? fmtRs0(k.value) : fmtNum(k.value) + (k.suffix || "");
    let delta;
    if (k.note) {
      delta = `<div class="dash-an-kpi-delta is-flat">${escapeHtml(k.note)}</div>`;
    } else if (k.prev == null) {
      delta = `<div class="dash-an-kpi-delta is-flat">${periodText}</div>`;
    } else {
      const pct = window.ErpAnalytics.pctChange(k.value, k.prev);
      if (pct == null) {
        delta = `<div class="dash-an-kpi-delta is-flat">${k.value ? "New" : "No activity"} <span>vs previous ${activeRange} days</span></div>`;
      } else {
        const good = k.goodDown ? pct <= 0 : pct >= 0;
        delta = `<div class="dash-an-kpi-delta ${good ? "is-up" : "is-down"}">${pct >= 0 ? "&uarr;" : "&darr;"} ${Math.abs(pct).toFixed(1)}% <span>vs previous ${activeRange} days</span></div>`;
      }
    }
    return `<div class="dash-an-card dash-an-kpi" style="--c:${color}">
      <div class="dash-an-kpi-label"><span class="dash-an-dot"></span>${escapeHtml(k.label)}</div>
      <div class="dash-an-kpi-value">${value}</div>
      ${delta}
      ${k.spark ? sparkSvg(k.spark, color, `dash-an-spark-${i}`) : '<div class="dash-an-spark"></div>'}
    </div>`;
  }

  function heatmapSvg(heat, fmtV) {
    const R = 9, w = Math.sqrt(3) * R, gap = 2, pad = 26, rowH = R * 1.5 + gap;
    const offset = heat.length ? (new Date(heat[0].day + "T00:00:00Z").getUTCDay() + 6) % 7 : 0; // Monday = row 0
    const cols = Math.ceil((heat.length + offset) / 7);
    const max = Math.max(0, ...heat.map((h) => h.v));
    const cells = heat.map((h, i) => {
      const k = i + offset, col = Math.floor(k / 7), row = k % 7;
      const cx = pad + col * (w + gap) + (row % 2 ? (w + gap) / 2 : 0) + w / 2, cy = R + row * rowH;
      const pts = [-90, -30, 30, 90, 150, 210].map((a) => `${(cx + R * Math.cos(a * Math.PI / 180)).toFixed(1)},${(cy + R * Math.sin(a * Math.PI / 180)).toFixed(1)}`).join(" ");
      const lvl = window.ErpAnalytics.heatLevel(h.v, max);
      return `<polygon points="${pts}" fill="${HEX_COLORS[lvl]}"${lvl === 5 ? ' class="is-peak"' : ""}><title>${shortDate(h.day)}: ${fmtV(h.v)}</title></polygon>`;
    }).join("");
    const labels = ["Mon", "", "Wed", "", "Fri", "", ""].map((t, row) => t ? `<text x="0" y="${(R + row * rowH + 3).toFixed(1)}">${t}</text>` : "").join("");
    const width = pad + cols * (w + gap) + w / 2, height = R * 2 + 6 * rowH;
    return `<svg class="dash-an-heat" viewBox="0 0 ${width.toFixed(1)} ${height.toFixed(1)}" role="img" aria-label="Daily activity, last ${heat.length} days">${labels}${cells}</svg>`;
  }

  function buildAnalyticsCockpitHtml(data) {
    const role = data.activeRole;
    const cfg = ANALYTICS_ROLES[role];
    const a = data.analytics;
    if (!a) {
      return `<div class="dash-analytics"><div class="dash-an-card dash-an-empty">Analytics could not be loaded. Use the refresh button to try again.</div></div>${buildQuickLaunchpadHtml()}`;
    }
    const isOwner = role === "OWNER";
    const periodText = activeRange === "fy" ? "Financial year to date" : `Last ${activeRange} days`;
    const kpis = a.kpis.slice();
    if (!isOwner) {
      const crit = (data.kpis && data.kpis.criticalStockCount) || 0;
      kpis.push({ label: "Critical stock", fmt: "count", value: crit, suffix: crit === 1 ? " item" : " items", note: "Below re-order level", spark: null });
    }

    // Activity stats (primary metric: sales value for Owner, DC count for Plant).
    const fmtHeat = isOwner ? fmtRs0 : fmtNum;
    const heatVals = a.heat.map((h) => h.v);
    const activeDays = heatVals.filter((v) => v > 0).length;
    const streaks = window.ErpAnalytics.computeStreaks(heatVals);
    const busiest = window.ErpAnalytics.busiestWeekday(a.heat);
    const primaryCount = isOwner ? a.kpis[3].value : a.kpis[0].value;
    const primaryValue = isOwner ? a.kpis[0].value : a.kpis[1].value;
    const winActive = a.days.filter((_, i) => a.series[0].count[i] + a.series[1].count[i] > 0).length;
    const stats = [
      ["Active days", `${activeDays} / ${a.heat.length}`, `${a.heat.length ? Math.round(activeDays / a.heat.length * 100) : 0}% of days`],
      ["Current streak", `${streaks.current} day${streaks.current === 1 ? "" : "s"}`, `Longest ${streaks.longest} days`],
      ["Busiest day", busiest ? WEEKDAYS[busiest.weekday] : "-", busiest ? `Avg ${fmtHeat(busiest.avg)}` : ""],
      [cfg.largestLabel, a.largest ? fmtRs0(a.largest.amount) : "-", a.largest ? escapeHtml(a.largest.no) : ""],
      [cfg.avgDocLabel, primaryCount ? fmtRs0(primaryValue / primaryCount) : "-", periodText],
      [cfg.avgDayLabel, winActive ? (isOwner ? fmtRs0(primaryValue / winActive) : fmtNum(primaryCount / winActive)) : "-", periodText],
    ];

    const maxAmt = Math.max(0, ...a.list.map((r) => r.amount));
    const pillFor = (r) => {
      if (isOwner) return { mfg: ["Mfg invoice", SERIES_COLORS.mfg], lab: ["Labour invoice", SERIES_COLORS.lab], pur: ["Purchase", SERIES_COLORS.pur] }[r.type];
      const age = r.age || 0;
      return [age <= 0 ? "Today" : `${age} day${age === 1 ? "" : "s"}`, age <= 1 ? "#34d399" : age <= 5 ? "#f59e42" : "#e07a77"];
    };
    const rows = a.list.map((r) => {
      const [pill, color] = pillFor(r);
      const sub = r.qty ? `${fmtNum(r.qty)} qty` : "";
      const action = isOwner
        ? `<span class="dash-an-muted-num" title="Taxable value">${fmtAmt(r.taxable)}</span>`
        : `<button type="button" class="btn dash-btn-bill" data-type="${r.type === "lab" ? "Labour" : "Mfg"}">Bill Now</button>`;
      return `<div class="dash-an-row" data-search="${escapeHtml(`${r.no} ${r.party}`.toLowerCase())}">
        <div class="dash-an-doc">
          <div class="dash-an-no">${escapeHtml(r.no)}${isOwner ? "" : ` <small>${r.type === "lab" ? "Labour DC" : "Mfg DC"}</small>`}</div>
          <div class="dash-an-party">${escapeHtml(r.party)} &middot; ${shortDate(r.day)}</div>
          <div class="dash-an-share"><span style="width:${maxAmt ? Math.max(2, Math.round(r.amount / maxAmt * 100)) : 0}%;background:${SERIES_COLORS[r.type] || color}"></span></div>
        </div>
        <div class="dash-an-amt">${fmtAmt(r.amount)}<small>${sub}</small></div>
        <div><span class="dash-an-pill" style="--c:${color}">${pill}</span></div>
        <div class="dash-an-act">${action}</div>
      </div>`;
    }).join("");

    return `
      <div class="dash-analytics">
        <div class="dash-an-header">
          <h2>${cfg.title}</h2>
          <p>${cfg.sub} &middot; ${periodText} &middot; ${shortDate(a.from)} &ndash; ${shortDate(a.to)}</p>
        </div>

        <div class="dash-an-kpis">${kpis.map((k, i) => kpiCardHtml(k, cfg.kpiColors[i], i, periodText)).join("")}</div>

        <div class="dash-an-card dash-an-chart">
          <div class="dash-an-head">
            <div>
              <div class="dash-an-title">${cfg.chartTitle}</div>
              <div class="dash-an-sub">Daily, stacked by business line</div>
            </div>
            <div class="dash-an-tabs" role="group" aria-label="Chart metric">
              <button type="button" data-metric="value" aria-pressed="true">Value &#8377;</button>
              <button type="button" data-metric="count" aria-pressed="false">Documents</button>
            </div>
          </div>
          <div class="dash-an-totals">
            ${a.series.map((s, i) => `<div><span>${escapeHtml(s.name)}</span><b id="dash-an-total-${i}">${fmtRs0(sumArr(s.value))}</b></div>`).join("")}
          </div>
          <div class="dash-an-plot">
            <div class="dash-an-canvas"><canvas id="dash-an-main" aria-label="${cfg.chartTitle} chart"></canvas></div>
            <div class="dash-an-events" id="dash-an-events" aria-hidden="true"></div>
          </div>
          <div class="dash-an-chips">
            ${a.series.map((s, i) => `<button type="button" class="dash-an-chip" data-series="${i}" aria-pressed="true" style="--c:${SERIES_COLORS[s.key]}"><span class="dash-an-dot"></span>${escapeHtml(s.name)}</button>`).join("")}
          </div>
        </div>

        <div class="dash-an-bottom">
          <div class="dash-an-card dash-an-list">
            <div class="dash-an-head">
              <div class="dash-an-title">${cfg.listTitle} <span class="dash-an-count">${a.listTotal}</span></div>
              <label class="dash-an-search">
                <span class="sr-only">${cfg.search}</span>
                <input type="search" id="dash-an-search" placeholder="${cfg.search}..." autocomplete="off" />
              </label>
            </div>
            <div class="dash-an-rows" id="dash-an-rows">${rows || `<div class="dash-an-empty">${cfg.empty}</div>`}</div>
            <div class="dash-an-foot" id="dash-an-foot">${a.list.length ? `Showing ${a.list.length} of ${a.listTotal}` : ""}</div>
          </div>

          <div class="dash-an-card dash-an-activity">
            <div class="dash-an-head"><div class="dash-an-title">Activity</div><div class="dash-an-sub">Last 12 weeks</div></div>
            ${heatmapSvg(a.heat, fmtHeat)}
            <div class="dash-an-legend">Less ${HEX_COLORS.map((c) => `<span style="background:${c}"></span>`).join("")} More</div>
            <div class="dash-an-stats">
              ${stats.map(([l, v, s]) => `<div><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ""}</div>`).join("")}
            </div>
          </div>
        </div>
      </div>

      ${buildQuickLaunchpadHtml()}
    `;
  }

  function renderAnalyticsCharts(a) {
    const canvas = document.getElementById("dash-an-main");
    if (!a || !canvas || typeof Chart === "undefined") return;
    let metric = "value";
    const fmtMetric = (v) => metric === "value" ? fmtRs0(v) : `${fmtNum(v)} docs`;

    function drawEvents(chart) {
      const box = document.getElementById("dash-an-events");
      if (!box || !chart.scales.x) return;
      box.innerHTML = a.series.map((s, si) => chart.isDatasetVisible(si) ? s.count.map((c, i) => c > 0
        ? `<span style="left:${chart.scales.x.getPixelForValue(i).toFixed(1)}px;top:${si * 9}px;background:${SERIES_COLORS[s.key]}"></span>` : "").join("") : "").join("");
    }

    const chart = new Chart(canvas, {
      type: "line",
      data: {
        labels: a.days.map(shortDate),
        datasets: a.series.map((s, i) => {
          const color = SERIES_COLORS[s.key];
          return {
            label: s.name,
            data: s.value.slice(),
            borderColor: color,
            borderWidth: 1.8,
            tension: 0.4,
            pointRadius: 0,
            pointHoverRadius: 4,
            pointHoverBackgroundColor: "#0b0d0c",
            fill: i === 0 ? "origin" : "-1",
            backgroundColor: (ctx) => {
              const area = ctx.chart.chartArea;
              if (!area) return color + "40";
              const g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
              g.addColorStop(0, color + "8c");
              g.addColorStop(1, color + "1f");
              return g;
            },
          };
        }),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 300 },
        interaction: { mode: "index", intersect: false },
        onResize: (c) => requestAnimationFrame(() => drawEvents(c)),
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "rgba(16,19,18,0.95)", borderColor: "#2c3330", borderWidth: 1,
            titleColor: "#8e9b96", bodyColor: "#e4e8e6", padding: 10, boxPadding: 4, usePointStyle: true,
            callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${fmtMetric(ctx.parsed.y)}` },
          },
        },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { color: "#84918c", maxTicksLimit: 8, maxRotation: 0, font: { size: 10 } } },
          y: {
            stacked: true, beginAtZero: true,
            grid: { color: "rgba(255,255,255,0.05)" }, border: { display: false },
            ticks: { color: "#84918c", maxTicksLimit: 5, font: { size: 10 }, callback: (v) => metric === "value" ? compactIN.format(v) : v },
          },
        },
      },
    });
    chartInstances.push(chart);
    requestAnimationFrame(() => drawEvents(chart));

    document.querySelectorAll(".dash-an-tabs button").forEach((btn) => {
      btn.addEventListener("click", () => {
        metric = btn.dataset.metric;
        document.querySelectorAll(".dash-an-tabs button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        chart.data.datasets.forEach((ds, i) => { ds.data = a.series[i][metric].slice(); });
        chart.update();
        a.series.forEach((s, i) => {
          const el = document.getElementById(`dash-an-total-${i}`);
          if (el) el.textContent = fmtMetric(sumArr(s[metric]));
        });
      });
    });

    document.querySelectorAll(".dash-an-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const i = Number(chip.dataset.series);
        const visible = !chart.isDatasetVisible(i);
        chart.setDatasetVisibility(i, visible);
        chip.setAttribute("aria-pressed", String(visible));
        chart.update();
        drawEvents(chart);
      });
    });

    const search = document.getElementById("dash-an-search");
    if (search) {
      search.addEventListener("input", () => {
        const q = search.value.trim().toLowerCase();
        const rows = document.querySelectorAll("#dash-an-rows .dash-an-row");
        let shown = 0;
        rows.forEach((row) => {
          const hit = !q || row.dataset.search.includes(q);
          row.hidden = !hit;
          if (hit) shown += 1;
        });
        const foot = document.getElementById("dash-an-foot");
        if (foot && rows.length) foot.textContent = q ? `${shown} matching of ${rows.length} shown` : `Showing ${rows.length} of ${a.listTotal}`;
      });
    }
  }

  // =========================================================================
  // 3. ACCOUNTS & BILLING COCKPIT
  // =========================================================================
  function buildAccountsCockpitHtml(data) {
    const kpis = data.kpis || {};
    const uninvoicedDcs = data.uninvoicedDcs || [];
    const recentInvoices = data.recentInvoices || [];
    const banks = data.banks || [];

    return `
      <div class="dash-kpi-grid">
        <div class="dash-kpi-card kpi-amber">
          <div class="dash-kpi-label">UN-INVOICED DC VALUE</div>
          <div class="dash-kpi-value">${fmtRs(kpis.pendingDcVal)}</div>
          <div class="dash-kpi-sub">${kpis.pendingDcCount || 0} DCs Ready for Invoicing</div>
        </div>

        <div class="dash-kpi-card kpi-blue">
          <div class="dash-kpi-label">TOTAL BILLED SALES</div>
          <div class="dash-kpi-value">${fmtRs(kpis.totalSales)}</div>
          <div class="dash-kpi-sub">${kpis.salesCount || 0} Invoices Issued</div>
        </div>

        <div class="dash-kpi-card kpi-green">
          <div class="dash-kpi-label">INWARD PURCHASES</div>
          <div class="dash-kpi-value">${fmtRs(kpis.totalPurchases)}</div>
          <div class="dash-kpi-sub">${kpis.purchasesCount || 0} Bills Cleared</div>
        </div>

        <div class="dash-kpi-card kpi-blue">
          <div class="dash-kpi-label">BANK &amp; CASH BALANCE</div>
          <div class="dash-kpi-value">${fmtRs(kpis.bankBalance)}</div>
          <div class="dash-kpi-sub">${banks.length} Active Accounts</div>
        </div>
      </div>

      <!-- Outward DCs Pending Invoicing Table -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Outward DCs Awaiting Tax Invoices (Action Required)</span>
          <span class="dash-panel-subbadge">${uninvoicedDcs.length} Pending</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 140px;">DC No</th>
                <th style="width: 100px;">Date</th>
                <th style="width: 70px; text-align: center;">Type</th>
                <th>Customer Name</th>
                <th>Material Details</th>
                <th style="width: 90px; text-align: right;">Qty</th>
                <th style="width: 120px; text-align: right;">Total Value</th>
                <th style="width: 110px; text-align: center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${uninvoicedDcs.length ? uninvoicedDcs.map(d => `
                <tr>
                  <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">${escapeHtml(d.dcNo)}</td>
                  <td>${escapeHtml(d.date)}</td>
                  <td style="text-align: center;"><span class="badge ${d.type === 'Labour' ? 'badge-info' : 'badge-primary'}">${d.type}</span></td>
                  <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(d.custName)}</td>
                  <td>${escapeHtml(d.itemSummary)}</td>
                  <td style="text-align: right; font-family: var(--font-mono); font-weight: 600;">${d.qty.toLocaleString('en-IN')}</td>
                  <td style="text-align: right; font-family: var(--font-mono); font-weight: 700;">${fmtRs(d.val)}</td>
                  <td style="text-align: center;">
                    <button type="button" class="btn dash-btn-bill" data-type="${d.type}">Bill Now &gt;&gt;</button>
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="8" style="text-align: center; color: var(--success, #34c759); padding: 12px; font-weight: bold;">[OK] All delivery challans have been billed.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Recent Tax Invoices Table -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Recent Tax Invoices Issued</span>
          <span class="dash-panel-subbadge">Sales Journal</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 130px;">Invoice No</th>
                <th style="width: 100px;">Date</th>
                <th style="width: 70px; text-align: center;">Type</th>
                <th>Customer Name</th>
                <th style="width: 120px; text-align: right;">Taxable Amount</th>
                <th style="width: 130px; text-align: right;">Total Amount</th>
              </tr>
            </thead>
            <tbody>
              ${recentInvoices.length ? recentInvoices.map(inv => `
                <tr>
                  <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">${escapeHtml(inv.invNo)}</td>
                  <td>${escapeHtml(inv.invDate)}</td>
                  <td style="text-align: center;"><span class="badge ${inv.type === 'Labour' ? 'badge-info' : 'badge-primary'}">${inv.type}</span></td>
                  <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(inv.custName)}</td>
                  <td style="text-align: right; font-family: var(--font-mono);">${fmtRs(inv.taxableAmt)}</td>
                  <td style="text-align: right; font-family: var(--font-mono); font-weight: 700;">${fmtRs(inv.totVal)}</td>
                </tr>
              `).join('') : '<tr><td colspan="6" style="text-align: center; color: #888; padding: 12px;">No recent invoices recorded.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      ${buildQuickLaunchpadHtml()}
    `;
  }

  // =========================================================================
  // 4. STORE & WAREHOUSE COCKPIT
  // =========================================================================
  function buildStoreCockpitHtml(data) {
    const kpis = data.kpis || {};
    const stockWatch = data.stockWatch || [];
    const uninvoicedDcs = data.uninvoicedDcs || [];

    return `
      <div class="dash-kpi-grid">
        <div class="dash-kpi-card kpi-red">
          <div class="dash-kpi-label">CRITICAL ITEMS BELOW ROL</div>
          <div class="dash-kpi-value">${kpis.criticalStockCount || stockWatch.length} Items</div>
          <div class="dash-kpi-sub" style="color: var(--danger, #ff3b30); font-weight: bold;">Immediate PO Required</div>
        </div>

        <div class="dash-kpi-card kpi-amber">
          <div class="dash-kpi-label">DISPATCHED DCS AWAITING INVOICING</div>
          <div class="dash-kpi-value">${kpis.pendingDcCount || 0} DCs</div>
          <div class="dash-kpi-sub">Total Dispatched Material Out</div>
        </div>

        <div class="dash-kpi-card kpi-green">
          <div class="dash-kpi-label">INWARD PURCHASES</div>
          <div class="dash-kpi-value">${fmtRs(kpis.totalPurchases)}</div>
          <div class="dash-kpi-sub">${kpis.purchasesCount || 0} GRN Bills Cleared</div>
        </div>

        <div class="dash-kpi-card kpi-blue">
          <div class="dash-kpi-label">TOTAL SALES (FY)</div>
          <div class="dash-kpi-value">${fmtRs(kpis.totalSales)}</div>
          <div class="dash-kpi-sub">Finished Goods Dispatched</div>
        </div>
      </div>

      <!-- Critical Stock Watchlist -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Critical Raw Material Stock Watchlist (Below or Near ROL)</span>
          <span class="dash-panel-subbadge">Re-Order Alerts</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 120px;">Item Code</th>
                <th>Material Description</th>
                <th style="width: 70px; text-align: center;">UOM</th>
                <th style="width: 100px; text-align: right;">Current Stock</th>
                <th style="width: 100px; text-align: right;">ROL Level</th>
                <th style="width: 110px; text-align: center;">Deficit</th>
                <th style="width: 115px; text-align: center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${stockWatch.length ? stockWatch.map(item => {
                const deficit = Math.max(0, item.rol - item.stock);
                return `
                  <tr>
                    <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">${escapeHtml(item.code)}</td>
                    <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(item.name)}</td>
                    <td style="text-align: center;"><span class="dash-metal-sym-pill badge-generic">${escapeHtml(item.uom)}</span></td>
                    <td style="text-align: right; color: var(--danger, #ff3b30); font-weight: bold; font-family: var(--font-mono);">${item.stock.toLocaleString('en-IN')}</td>
                    <td style="text-align: right; font-weight: bold; font-family: var(--font-mono);">${item.rol.toLocaleString('en-IN')}</td>
                    <td style="text-align: center; color: var(--danger, #ff3b30); font-weight: bold;">-${deficit.toLocaleString('en-IN')}</td>
                    <td style="text-align: center;">
                      <button type="button" class="btn dash-btn-po" data-itemcode="${escapeHtml(item.code)}">Raise PO</button>
                    </td>
                  </tr>
                `;
              }).join('') : '<tr><td colspan="7" style="text-align: center; color: var(--success, #34c759); padding: 12px; font-weight: bold;">[OK] All inventory items are above their Re-Order Level.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Dispatched DCs Queue -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Dispatched Delivery Challans Queue</span>
          <span class="dash-panel-subbadge">Outward Material</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 130px;">DC No</th>
                <th style="width: 100px;">Date</th>
                <th style="width: 70px; text-align: center;">Type</th>
                <th>Customer / Destination</th>
                <th>Material Details</th>
                <th style="width: 90px; text-align: right;">Total Qty</th>
              </tr>
            </thead>
            <tbody>
              ${uninvoicedDcs.length ? uninvoicedDcs.map(d => `
                <tr>
                  <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">${escapeHtml(d.dcNo)}</td>
                  <td>${escapeHtml(d.date)}</td>
                  <td style="text-align: center;"><span class="badge ${d.type === 'Labour' ? 'badge-info' : 'badge-primary'}">${d.type}</span></td>
                  <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(d.custName)}</td>
                  <td>${escapeHtml(d.itemSummary)}</td>
                  <td style="text-align: right; font-family: var(--font-mono); font-weight: 600;">${d.qty.toLocaleString('en-IN')}</td>
                </tr>
              `).join('') : '<tr><td colspan="6" style="text-align: center; color: #888; padding: 12px;">No dispatched delivery challans pending.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      ${buildQuickLaunchpadHtml()}
    `;
  }

  // =========================================================================
  // 5. PRODUCTION SUPERVISOR COCKPIT
  // =========================================================================
  function buildProductionCockpitHtml(data) {
    const kpis = data.kpis || {};
    const prod = data.production || {};
    const iwos = prod.iwos || [];
    const breakdowns = prod.breakdowns || [];

    return `
      <div class="dash-kpi-grid">
        <div class="dash-kpi-card kpi-blue">
          <div class="dash-kpi-label">ACTIVE WORK ORDERS (IWO)</div>
          <div class="dash-kpi-value">${iwos.length} Orders</div>
          <div class="dash-kpi-sub">Shop-Floor Operations Active</div>
        </div>

        <div class="dash-kpi-card kpi-red">
          <div class="dash-kpi-label">MACHINE BREAKDOWN ALERTS</div>
          <div class="dash-kpi-value">${breakdowns.length} Incidents</div>
          <div class="dash-kpi-sub" style="color: ${breakdowns.length > 0 ? 'var(--danger, #ff3b30)' : 'var(--success, #34c759)'}; font-weight: bold;">
            ${breakdowns.length > 0 ? 'Attention Required on Machines' : 'All Machines Operational'}
          </div>
        </div>

        <div class="dash-kpi-card kpi-amber">
          <div class="dash-kpi-label">RAW MATERIAL LOW STOCK ALERTS</div>
          <div class="dash-kpi-value">${kpis.criticalStockCount || 0} Items</div>
          <div class="dash-kpi-sub">Raw Materials Near ROL</div>
        </div>

        <div class="dash-kpi-card kpi-green">
          <div class="dash-kpi-label">DISPATCHED FINISHED GOODS</div>
          <div class="dash-kpi-value">${kpis.pendingDcCount || 0} DCs</div>
          <div class="dash-kpi-sub">Dispatched from Shop Floor</div>
        </div>
      </div>

      <!-- Active Work Orders (IWO) Table -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Active Internal Work Orders (IWO) Queue</span>
          <span class="dash-panel-subbadge">Shop-Floor Dispatch</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 130px;">IWO No</th>
                <th style="width: 100px;">Date</th>
                <th>Assigned To / Department</th>
                <th>PO Reference</th>
                <th>Remarks / Work Order Notes</th>
              </tr>
            </thead>
            <tbody>
              ${iwos.length ? iwos.map(i => `
                <tr>
                  <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">${escapeHtml(i.no)}</td>
                  <td>${escapeHtml(i.date)}</td>
                  <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(i.toWhom)}</td>
                  <td style="font-family: var(--font-mono);">${escapeHtml(i.poNo || "-")}</td>
                  <td>${escapeHtml(i.remarks || "-")}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align: center; color: #888; padding: 12px;">No active work orders recorded.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Machine Maintenance & Breakdowns Table -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Machine Maintenance &amp; Breakdown Log</span>
          <span class="dash-panel-subbadge">Plant Uptime</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 100px;">Date</th>
                <th style="width: 150px;">Machine Name</th>
                <th>Breakdown Details</th>
                <th>Corrective Action Taken</th>
                <th style="width: 110px; text-align: center;">Downtime</th>
              </tr>
            </thead>
            <tbody>
              ${breakdowns.length ? breakdowns.map(b => `
                <tr>
                  <td>${escapeHtml(b.date)}</td>
                  <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(b.machine)}</td>
                  <td>${escapeHtml(b.detail || "-")}</td>
                  <td>${escapeHtml(b.correction || "-")}</td>
                  <td style="text-align: center; font-weight: bold; color: var(--danger, #ff3b30); font-family: var(--font-mono);">${escapeHtml(b.timeSpent || "-")}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align: center; color: var(--success, #34c759); padding: 12px; font-weight: bold;">[OK] Zero machine breakdowns reported.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      ${buildQuickLaunchpadHtml()}
    `;
  }

  // =========================================================================
  // 6. QUALITY ASSURANCE (QA) COCKPIT
  // =========================================================================
  function buildQACockpitHtml(data) {
    const kpis = data.kpis || {};
    const qa = data.qa || {};
    const inspections = qa.inspections || [];
    const calibration = qa.calibration || [];

    return `
      <div class="dash-kpi-grid">
        <div class="dash-kpi-card kpi-blue">
          <div class="dash-kpi-label">INWARD INSPECTIONS RECORDED</div>
          <div class="dash-kpi-value">${inspections.length} Lots</div>
          <div class="dash-kpi-sub">Material Inspection Log</div>
        </div>

        <div class="dash-kpi-card kpi-amber">
          <div class="dash-kpi-label">INSTRUMENTS CALIBRATION DUE</div>
          <div class="dash-kpi-value">${calibration.length} Gauges</div>
          <div class="dash-kpi-sub">Upcoming Calibration Schedule</div>
        </div>

        <div class="dash-kpi-card kpi-red">
          <div class="dash-kpi-label">RAW MATERIAL DEFICIT ALERTS</div>
          <div class="dash-kpi-value">${kpis.criticalStockCount || 0} Items</div>
          <div class="dash-kpi-sub">Critical Raw Material Lots</div>
        </div>

        <div class="dash-kpi-card kpi-green">
          <div class="dash-kpi-label">TOTAL DISPATCHED LOTS</div>
          <div class="dash-kpi-value">${kpis.pendingDcCount || 0} Lots</div>
          <div class="dash-kpi-sub">Outgoing Material Cleared</div>
        </div>
      </div>

      <!-- Inward Inspections Table -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Inward Material Inspection Records</span>
          <span class="dash-panel-subbadge">QC Clearance</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 130px;">Inspection No</th>
                <th style="width: 100px;">Date</th>
                <th>Part / Material Description</th>
                <th>Supplier / Vendor</th>
                <th style="width: 90px; text-align: right;">Inspected Qty</th>
                <th style="width: 110px;">Inspector</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${inspections.length ? inspections.map(q => `
                <tr>
                  <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">${escapeHtml(q.no)}</td>
                  <td>${escapeHtml(q.date)}</td>
                  <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(q.item)}</td>
                  <td>${escapeHtml(q.party)}</td>
                  <td style="text-align: right; font-family: var(--font-mono); font-weight: 600;">${q.qty.toLocaleString('en-IN')}</td>
                  <td>${escapeHtml(q.insBy || "-")}</td>
                  <td>${escapeHtml(q.remarks || "-")}</td>
                </tr>
              `).join('') : '<tr><td colspan="7" style="text-align: center; color: #888; padding: 12px;">No inward inspection records found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Instruments Calibration Due Table -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Instruments &amp; Gauges Calibration Schedule Due</span>
          <span class="dash-panel-subbadge">Calibration Traceability</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th>Instrument / Gauge Identification</th>
                <th style="width: 150px; text-align: center;">Frequency</th>
                <th style="width: 150px; text-align: center;">Next Calibration Date</th>
              </tr>
            </thead>
            <tbody>
              ${calibration.length ? calibration.map(c => `
                <tr>
                  <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">${escapeHtml(c.gaugeId)}</td>
                  <td style="text-align: center;">Every ${c.freq} Months</td>
                  <td style="text-align: center; font-weight: bold; color: var(--warning-text, #b45309);">${escapeHtml(c.nextDate)}</td>
                </tr>
              `).join('') : '<tr><td colspan="3" style="text-align: center; color: var(--success, #34c759); padding: 12px; font-weight: bold;">[OK] All inspection gauges are calibrated.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      ${buildQuickLaunchpadHtml()}
    `;
  }

  // =========================================================================
  // 7. HR & PAYROLL COCKPIT
  // =========================================================================
  function buildHRCockpitHtml(data) {
    const kpis = data.kpis || {};
    const hr = data.hr || {};
    const loans = hr.loans || [];

    return `
      <div class="dash-kpi-grid">
        <div class="dash-kpi-card kpi-blue">
          <div class="dash-kpi-label">ACTIVE EMPLOYEE HEADCOUNT</div>
          <div class="dash-kpi-value">${hr.activeStaff || 0} / ${hr.totalStaff || 0}</div>
          <div class="dash-kpi-sub">Active Staff Members on Roll</div>
        </div>

        <div class="dash-kpi-card kpi-amber">
          <div class="dash-kpi-label">ACTIVE STAFF LOANS &amp; ADVANCES</div>
          <div class="dash-kpi-value">${loans.length} Loans</div>
          <div class="dash-kpi-sub">Repayments Under Tracking</div>
        </div>

        <div class="dash-kpi-card kpi-green">
          <div class="dash-kpi-label">BILLED SALES (FY)</div>
          <div class="dash-kpi-value">${fmtRs(kpis.totalSales)}</div>
          <div class="dash-kpi-sub">Company Operational Revenue</div>
        </div>

        <div class="dash-kpi-card kpi-blue">
          <div class="dash-kpi-label">TOTAL PURCHASES (FY)</div>
          <div class="dash-kpi-value">${fmtRs(kpis.totalPurchases)}</div>
          <div class="dash-kpi-sub">Company Operating Expenditure</div>
        </div>
      </div>

      <!-- Active Staff Loans Table -->
      <div class="dash-panel" style="margin-bottom: 16px;">
        <div class="dash-panel-header">
          <span class="dash-panel-title">Active Staff Loans &amp; Advances Tracking</span>
          <span class="dash-panel-subbadge">Payroll Deductions</span>
        </div>
        <div class="dash-table-wrap">
          <table class="dash-table">
            <thead>
              <tr>
                <th style="width: 100px;">Loan ID</th>
                <th>Staff Employee Name</th>
                <th style="width: 110px;">Sanction Date</th>
                <th style="width: 130px; text-align: right;">Sanctioned (Rs)</th>
                <th style="width: 130px; text-align: right;">Balance Due (Rs)</th>
                <th>Reason / Loan Purpose</th>
              </tr>
            </thead>
            <tbody>
              ${loans.length ? loans.map(l => `
                <tr>
                  <td style="font-weight: 600; font-family: var(--font-mono); color: var(--primary);">#${l.id}</td>
                  <td style="font-weight: 600; color: var(--text-main);">${escapeHtml(l.name)}</td>
                  <td>${escapeHtml(l.date)}</td>
                  <td style="text-align: right; font-family: var(--font-mono);">${fmtRs(l.amount)}</td>
                  <td style="text-align: right; font-family: var(--font-mono); font-weight: 700; color: var(--danger, #ff3b30);">${fmtRs(l.balance)}</td>
                  <td>${escapeHtml(l.reason || "-")}</td>
                </tr>
              `).join('') : '<tr><td colspan="6" style="text-align: center; color: var(--success, #34c759); padding: 12px; font-weight: bold;">[OK] No active staff loans outstanding.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      ${buildQuickLaunchpadHtml()}
    `;
  }

  // =========================================================================
  // SHARED REUSABLE COMPONENTS
  // =========================================================================
  function buildQuickLaunchpadHtml() {
    return `
      <div class="dash-launchpad">
        <span class="dash-launchpad-title">Quick Launchpad</span>
        <div class="dash-launchpad-btns">
          <button type="button" class="dash-quick-btn" id="dash-btn-new-mfg-inv">+ New Mfg Invoice</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-new-lab-inv">+ New Labour Invoice</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-new-dc">+ New Delivery Challan</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-new-po">+ New Purchase PO</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-gst-reports">GST Reports &amp; Filing</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-traceability">Material Traceability</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-valuation">AS-2 Stock Valuation</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-export-center">Modern Export Center</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-audit-trail">Security &amp; Audit Trail</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-notify-hub">WhatsApp &amp; Email Dispatch</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-barcode-hub">Barcode &amp; QR Labels</button>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // METAL RATES RENDERING & MODAL
  // =========================================================================
  let hasMetalRates = false;

  // Live rates band under the top bar: visible with the Live Dashboard or when idle
  // (dashboard off, no screen open); hidden while any screen is open.
  function syncMetalTicker() {
    const band = document.getElementById("metal-ticker");
    if (!band) return;
    const openPanels = typeof window.erpGetOpenPanels === "function" ? window.erpGetOpenPanels() : [];
    const show = hasMetalRates && isSessionActive() && (isDashboardVisible || openPanels.length === 0);
    if (band.hidden === show) band.hidden = !show;
  }

  async function refreshMetalTicker() {
    try {
      const res = await fetch("/api/metal-rates");
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok) renderMetalRates(data.rates);
    } catch (e) {
      console.warn("Metal rates refresh failed:", e);
    }
  }

  function renderMetalRates(rates) {
    const container = document.getElementById("metal-ticker-items");
    const tsEl = document.getElementById("dash-metal-timestamp");
    if (!container || !rates || !rates.length) return;

    if (tsEl) {
      tsEl.textContent = `Synced ${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    }

    const sep = '<span class="metal-ticker-sep" aria-hidden="true"></span>';
    const itemsHtml = rates.map((m) => {
      const chgPct = Number(m.change_pct || 0);
      const trendClass = chgPct === 0 ? "metal-trend-flat" : (chgPct > 0 ? "metal-trend-up" : "metal-trend-down");
      const trendArrow = chgPct === 0 ? "● " : (chgPct > 0 ? "▲ +" : "▼ ");
      const rateFormatted = Number(m.rate).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return `
        <span class="metal-ticker-item" data-code="${escapeHtml(m.metal_code)}" title="${escapeHtml(m.metal_name)} | ${escapeHtml(m.source || 'Benchmark')} | High: ₹${m.high_rate || rateFormatted} | Low: ₹${m.low_rate || rateFormatted}">
          <span class="metal-ticker-sym">${escapeHtml(m.symbol)}</span>
          <span class="metal-ticker-rate">₹${rateFormatted}</span>
          <span class="metal-ticker-trend ${trendClass}">${trendArrow}${Math.abs(chgPct).toFixed(2)}%</span>
        </span>
      `;
    }).join(sep);
    // Two identical groups scroll by -50% for a seamless loop; the copy is hidden from screen readers.
    container.innerHTML = `
      <div class="metal-ticker-track">
        <span class="metal-ticker-group">${itemsHtml}${sep}</span>
        <span class="metal-ticker-group" aria-hidden="true">${itemsHtml}${sep}</span>
      </div>
    `;

    hasMetalRates = true;
    syncMetalTicker();
  }

  async function openMetalRatesModal() {
    const modal = document.getElementById("metal-rate-modal");
    const tbody = document.getElementById("metal-modal-tbody");
    const statusText = document.getElementById("metal-modal-status-text");
    if (!modal || !tbody) return;

    if (statusText) statusText.textContent = "Tip: Changes broadcast live across all client dashboards.";

    try {
      const res = await fetch("/api/metal-rates");
      const data = await res.json();
      const rates = data.rates || [];
      tbody.innerHTML = rates.map(m => `
        <tr style="border-bottom: 1px solid var(--border-light, #e2e8f0);">
          <td style="padding: 6px 10px; font-weight: bold; color: var(--primary);">${escapeHtml(m.symbol)}</td>
          <td style="padding: 6px 10px; font-weight: 500;">${escapeHtml(m.metal_name)}</td>
          <td style="padding: 6px 10px; color: #64748b; font-size: 10px;">${escapeHtml(m.source || 'Benchmark')}</td>
          <td style="padding: 6px 10px; text-align: right;">
            <input type="number" step="0.05" class="metal-modal-input-rate" data-code="${escapeHtml(m.metal_code)}" value="${Number(m.rate).toFixed(2)}" style="width: 105px; text-align: right; padding: 3px 6px; font-family: monospace; font-size: 11px; font-weight: bold; border: 1px solid #7f9db9; border-radius: 3px;">
          </td>
          <td style="padding: 6px 10px; color: #475569;">${escapeHtml(m.unit)}</td>
        </tr>
      `).join('');

      const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      modal.hidden = false;
      modal.style.display = "flex";
      if (typeof window.erpTrapFocus === "function") {
        metalModalTrapCleanup = window.erpTrapFocus(modal, trigger);
      }
    } catch (e) {
      alert("Failed to load metal rates: " + e.message);
    }
  }

  function closeMetalRatesModal() {
    const modal = document.getElementById("metal-rate-modal");
    if (modal) {
      modal.hidden = true;
      modal.style.display = "none";
    }
    if (typeof metalModalTrapCleanup === "function") {
      metalModalTrapCleanup();
      metalModalTrapCleanup = null;
    }
  }

  async function saveMetalRatesFromModal() {
    const modal = document.getElementById("metal-rate-modal");
    if (!modal) return;
    const inputs = modal.querySelectorAll(".metal-modal-input-rate");
    const sourceLabel = document.getElementById("metal-modal-source-label")?.value?.trim() || "Jamnagar Daily Mandi Fixing";
    const statusText = document.getElementById("metal-modal-status-text");

    const updates = [];
    inputs.forEach(inp => {
      const code = inp.dataset.code;
      const rate = Number(inp.value);
      if (code && rate > 0) {
        updates.push({ metalCode: code, rate });
      }
    });

    if (statusText) statusText.textContent = "Saving and broadcasting live rates...";

    try {
      const res = await fetch("/api/metal-rates/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates, source: sourceLabel })
      });
      const data = await res.json();
      if (data.ok) {
        if (statusText) statusText.textContent = "Rates saved and broadcast successfully.";
        setTimeout(() => {
          closeMetalRatesModal();
          loadDashboard(activeRole, activeFrom, activeTo);
        }, 500);
      } else {
        alert("Error saving rates: " + (data.error || "Unknown error"));
      }
    } catch (e) {
      alert("Network error saving rates: " + e.message);
    }
  }

  async function resetDefaultBenchmarks() {
    const confirmed = typeof window.erpConfirm === "function"
      ? await window.erpConfirm({
          title: "Restore Default Benchmarks",
          message: "Reset all Mandi rates back to official MCX/LME default benchmarks?",
          confirmLabel: "Restore",
          tone: "danger"
        })
      : window.confirm("Reset all Mandi rates back to official MCX/LME default benchmarks?");
    if (!confirmed) return;
    const defaults = [
      { metalCode: 'COPPER_MCX', rate: 848.50 },
      { metalCode: 'BRASS_ROD', rate: 524.00 },
      { metalCode: 'BRASS_HONEY_SCRAP', rate: 446.50 },
      { metalCode: 'ZINC_MCX', rate: 268.40 },
      { metalCode: 'ALUMINIUM_INGOT', rate: 234.10 },
      { metalCode: 'LEAD_INGOT', rate: 186.50 },
      { metalCode: 'USD_INR', rate: 84.32 }
    ];
    await fetch("/api/metal-rates/bulk-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates: defaults, source: "Official MCX / Jamnagar Benchmark" })
    });
    openMetalRatesModal();
    loadDashboard(activeRole, activeFrom, activeTo);
  }

  // =========================================================================
  // ACTIONS & QUICK LAUNCHERS WIRING
  // =========================================================================
  function bindRoleActions(data) {
    // Bill Now buttons in tables
    document.querySelectorAll(".dash-btn-bill").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleDashboard(false);
        const type = btn.dataset.type;
        if (type === "Labour") {
          if (window.openLabourInvoice) window.openLabourInvoice();
        } else {
          if (window.openInvoiceMfg) window.openInvoiceMfg();
        }
      });
    });

    // Raise PO buttons in tables
    document.querySelectorAll(".dash-btn-po").forEach((btn) => {
      btn.addEventListener("click", () => {
        toggleDashboard(false);
        if (typeof window.openPo === "function") window.openPo(true);
        else if (typeof window.openPO === "function") window.openPO(true);
      });
    });
  }

  function toggleDashboard(forceState) {
    const cockpit = document.getElementById("dashboard-cockpit");
    if (!cockpit) return;

    if (forceState !== undefined) {
      isDashboardVisible = Boolean(forceState);
    } else {
      isDashboardVisible = !isDashboardVisible;
    }

    const toggleBtn = document.getElementById("btn-toggle-dashboard");
    if (isDashboardVisible) {
      cockpit.hidden = false;
      cockpit.style.display = "block";
      cockpit.classList.add("is-cockpit-active");
      document.querySelectorAll("section.erp-workspace-window:not([hidden])").forEach((panel) => {
        panel.classList.add("erp-panel-parked");
        panel.setAttribute("aria-hidden", "true");
      });
      if (toggleBtn) {
        toggleBtn.textContent = "Live Dashboard";
        toggleBtn.classList.add("is-active");
        toggleBtn.setAttribute("aria-pressed", "true");
      }
      if (isSessionActive()) {
        loadDashboard(activeRole, activeFrom, activeTo);
      }
    } else {
      cockpit.classList.remove("is-cockpit-active");
      cockpit.hidden = true;
      cockpit.style.display = "none";
      const openWindows = Array.from(document.querySelectorAll("section.erp-workspace-window:not([hidden])"));
      openWindows.forEach((panel) => {
        panel.classList.remove("erp-panel-parked");
        panel.removeAttribute("aria-hidden");
      });
      const activePanel = typeof window.erpGetActivePanel === "function" ? window.erpGetActivePanel() : null;
      const targetPanel = (activePanel && !activePanel.hidden) ? activePanel : openWindows[openWindows.length - 1];
      if (targetPanel && typeof window.erpActivatePanel === "function") {
        window.erpActivatePanel(targetPanel);
      }
      if (toggleBtn) {
        toggleBtn.textContent = "Live Dashboard";
        toggleBtn.classList.remove("is-active");
        toggleBtn.setAttribute("aria-pressed", "false");
      }
    }
    if (typeof window.erpRenderTabStrip === "function") {
      window.erpRenderTabStrip();
    }
    syncMetalTicker();
  }

  function bindQuickLaunchers() {
    const map = [
      { id: "dash-btn-new-mfg-inv", fn: () => { toggleDashboard(false); window.openInvoiceMfg && window.openInvoiceMfg(); } },
      { id: "dash-btn-new-lab-inv", fn: () => { toggleDashboard(false); window.openLabourInvoice && window.openLabourInvoice(); } },
      { id: "dash-btn-new-dc", fn: () => { toggleDashboard(false); window.openDC && window.openDC(); } },
      { id: "dash-btn-new-po", fn: () => {
        toggleDashboard(false);
        if (typeof window.openPo === "function") window.openPo(true);
        else if (typeof window.openPO === "function") window.openPO(true);
        else {
          const po = document.getElementById("po");
          if (po) po.hidden = false;
        }
      }},
      { id: "dash-btn-gst-reports", fn: () => {
        toggleDashboard(false);
        if (typeof window.openGSTReports === "function") window.openGSTReports();
        else if (typeof window.openGstReports === "function") window.openGstReports();
        else if (typeof window.openGstReportsModal === "function") window.openGstReportsModal();
      }},
      { id: "dash-btn-traceability", fn: () => {
        toggleDashboard(false);
        if (typeof window.openTraceability === "function") window.openTraceability();
        else {
          const tr = document.getElementById("traceability-window");
          if (tr) { tr.hidden = false; tr.style.display = "block"; }
        }
      }},
      { id: "dash-btn-valuation", fn: () => {
        toggleDashboard(false);
        if (typeof window.openStockPosition === "function") window.openStockPosition();
        else if (typeof window.openStock === "function") window.openStock();
      }},
      { id: "dash-btn-export-center", fn: () => {
        toggleDashboard(false);
        if (typeof window.openExportCenter === "function") window.openExportCenter();
      }},
      { id: "dash-btn-audit-trail", fn: () => {
        toggleDashboard(false);
        if (typeof window.openAuditTrail === "function") window.openAuditTrail();
        else {
          const w = document.getElementById("audit-window");
          if (w) { w.hidden = false; w.style.display = "block"; }
        }
      }},
      { id: "dash-btn-notify-hub", fn: () => {
        toggleDashboard(false);
        if (typeof window.openNotificationModal === "function") {
          window.openNotificationModal({ docType: "invoice", docNo: "7047", subType: "mfg" });
        }
      }},
      { id: "dash-btn-barcode-hub", fn: () => {
        toggleDashboard(false);
        if (typeof window.openBarcodeModal === "function") {
          window.openBarcodeModal({});
        }
      }},
      { id: "dash-btn-refresh", fn: () => loadDashboard(activeRole, activeFrom, activeTo) },
      { id: "dash-btn-close-cockpit", fn: () => toggleDashboard(false) },
      { id: "btn-metal-edit-modal", fn: () => openMetalRatesModal() },
      { id: "btn-metal-refresh", fn: () => (isDashboardVisible ? loadDashboard(activeRole, activeFrom, activeTo) : refreshMetalTicker()) },
      { id: "metal-modal-close-x", fn: () => closeMetalRatesModal() },
      { id: "metal-modal-btn-close", fn: () => closeMetalRatesModal() },
      { id: "metal-modal-btn-save", fn: () => saveMetalRatesFromModal() },
      { id: "metal-modal-btn-reset-default", fn: () => resetDefaultBenchmarks() }
    ];

    map.forEach(({ id, fn }) => {
      const el = document.getElementById(id);
      if (el && el.dataset.dashLauncherBound !== "true") {
        el.dataset.dashLauncherBound = "true";
        el.addEventListener("click", fn);
      }
    });
  }

  // Header Dashboard Toggle Button Listener
  function bindHeaderDashboardButton() {
    const headerToggle = document.getElementById("btn-toggle-dashboard");
    if (headerToggle && !headerToggle.dataset.dashBound) {
      headerToggle.dataset.dashBound = "true";
      headerToggle.addEventListener("click", () => toggleDashboard());
    }
  }

  // Background auto-refresh (60 seconds) preserving active filters
  setInterval(() => {
    if (isDashboardVisible && isSessionActive()) {
      loadDashboard(activeRole, activeFrom, activeTo);
    } else if (isSessionActive() && !document.getElementById("metal-ticker")?.hidden) {
      refreshMetalTicker();
    }
  }, 60000);

  // Global Exports
  window.loadDashboard = loadDashboard;
  window.refreshDashboardAttention = () => loadDashboard();
  window.toggleDashboard = toggleDashboard;
  window.erpSyncMetalTicker = syncMetalTicker;
  window.minimizeDashboard = () => toggleDashboard(false);
  window.initDashboard = (session) => {
    if (session && (session.role_key || session.roleKey)) {
      activeRole = (session.role_key || session.roleKey).toUpperCase();
    }
    bindHeaderDashboardButton();
    isDashboardVisible = true;
    const cockpit = document.getElementById("dashboard-cockpit");
    if (cockpit) {
      cockpit.hidden = false;
      cockpit.style.display = "block";
      cockpit.classList.add("is-cockpit-active");
    }
    const toggleBtn = document.getElementById("btn-toggle-dashboard");
    if (toggleBtn) {
      toggleBtn.textContent = "Live Dashboard";
      toggleBtn.classList.add("is-active");
      toggleBtn.setAttribute("aria-pressed", "true");
    }
    if (isSessionActive()) {
      loadDashboard(activeRole, activeFrom, activeTo);
    }
    if (typeof window.erpRenderTabStrip === "function") {
      window.erpRenderTabStrip();
    }
  };

  // Bootstrap button wiring only (dashboard fetch awaits authenticated session)
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      bindHeaderDashboardButton();
    });
  } else {
    bindHeaderDashboardButton();
  }
})();
