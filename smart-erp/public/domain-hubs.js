/**
 * Tamba Smart-ERP — Phase 3: Six Tabbed Domain Hubs (#3)
 * Renders a compact 1-click Domain Hub bar right below #erp-tab-strip whenever
 * a business screen is active, letting operators jump between peer screens
 * in the same operational domain without hunting through nested menus.
 * Respects existing ERP_NAV.menuOff role permissions and never removes any
 * sidebar link or legacy handler.
 */
(function () {
  const DOMAIN_HUBS = [
    {
      id: "sales",
      label: "Sales & Dispatch",
      tabs: [
        { panel: "quote", form: "frmQuote", label: "Quotation" },
        { panel: "mfgpo", form: "frmMfgPO", label: "Customer PO" },
        { panel: "dc", form: "frmDC", label: "Delivery Challan" },
        { panel: "invoice-mfg", form: "frmInvoice", label: "Sales Invoice" },
        { panel: "packing-hub", form: "frmPackingSlip", label: "Packing Slip" },
        { panel: "labour-po", form: "frmLabourPO", label: "Labour PO" }
      ],
      memberPanels: ["quote", "mfgpo", "dc", "invoice-mfg", "packing-hub", "labour-po", "labour-dc-in", "labour-dc-out", "labour-invoice"]
    },
    {
      id: "purchasing",
      label: "Purchasing & Subcontract",
      tabs: [
        { panel: "enq", form: "frmEnquiry", label: "Enquiry" },
        { panel: "po", form: "frmPurchasePO", label: "Purchase Order" },
        { panel: "grn", form: "frmPurchaseGRN", label: "GRN" },
        { panel: "scnpurch", form: "frmPurchStoreCrNote", label: "Inspection / SCN" },
        { panel: "invpurch", form: "frmInvoicePurch", label: "Purchase Bill" },
        { panel: "subcon-po", form: "frmSubConPO", label: "Subcon PO" }
      ],
      memberPanels: ["enq", "po", "grn", "scnpurch", "invpurch", "subcon-po", "subcon-dc-out", "subcon-dc-in", "subcon-scn", "subcon-invoice"]
    },
    {
      id: "production",
      label: "Production & Planning",
      tabs: [
        { panel: "traveler-hub", form: "frmRouteTraveler", label: "Route Card & QR" },
        { panel: "iwo", form: "frmProdnWOIssue", label: "Work Order" },
        { panel: "prodn", form: "frmProdn", label: "Production Log" },
        { panel: "mat", form: "frmMatReqAnaly", label: "Mat. Req." },
        { panel: "schd", form: "frmProdSchedule", label: "Schedule" },
        { panel: "recipe-hub", form: "frmMachineRecipe", label: "Recipe" }
      ],
      memberPanels: ["traveler-hub", "iwo", "iwo-return", "scn", "prodn", "assm", "mat", "plan", "capa", "schd", "esti", "recipe-hub"]
    },
    {
      id: "inventory",
      label: "Inventory & Stores",
      tabs: [
        { panel: "stock", form: "frmStock", label: "Stock Position" },
        { panel: "issue", form: "frmStockIssue", label: "Stock Issue" },
        { panel: "tool", form: "frmToolCrib", label: "Tool Crib" },
        { panel: "ist", form: "frmStoreInterTrans", label: "Inter-Store Transfer" },
        { panel: "traceability-window", form: "frmTraceability", label: "Traceability" }
      ],
      memberPanels: ["stock", "issue", "tool", "scngen", "ist", "traceability-window"]
    },
    {
      id: "quality",
      label: "Quality & Maintenance",
      tabs: [
        { panel: "spectro-hub", form: "frmSpectroMTC", label: "Spectro / MTC" },
        { panel: "gauge-hub", form: "frmGaugeRegister", label: "Gauge Register" },
        { panel: "inspection-in", form: "frmInspectionIn", label: "Incoming Insp." },
        { panel: "maintain-sch", form: "frmMaintain", label: "Maintenance" },
        { panel: "breakdown", form: "frmBrkDnMaint", label: "Breakdown" },
        { panel: "calibrate", form: "frmCalibrate", label: "Calibration" }
      ],
      memberPanels: ["spectro-hub", "gauge-hub", "inspection-in", "inspection-random", "inspection-inde", "inspection-sc", "maintain-sch", "maintain-pro", "breakdown", "calibrate"]
    },
    {
      id: "finance",
      label: "Finance, HR & Masters",
      tabs: [
        { panel: "cashflow-hub", form: "frmPayments", label: "Cashflow" },
        { panel: "reports-window", form: "frmReports", label: "Reports" },
        { panel: "gst-reports", form: "frmGSTReports", label: "GST Reports" },
        { panel: "attendance", form: "frmAttendance", label: "Attendance" },
        { panel: "salary", form: "frmSalary", label: "Salary" },
        { panel: "item", form: "frmItem", label: "Item Master" },
        { panel: "customer", form: "frmCustomer", label: "Customers" },
        { panel: "vendor", form: "frmVendor", label: "Vendors" }
      ],
      memberPanels: [
        "cashflow-hub", "payments", "receipts", "bank-trans", "adv-adjust",
        "reports-window", "gst-reports", "attendance", "salary", "staff-loan",
        "item", "customer", "vendor", "supplier", "category", "bom", "stores",
        "company", "users", "rights", "audit-window", "staff", "shift", "machine"
      ]
    }
  ];

  const PANEL_TO_HUB = {};
  DOMAIN_HUBS.forEach((hub) => {
    hub.memberPanels.forEach((pid) => {
      PANEL_TO_HUB[pid] = hub;
    });
  });

  let hubBarEl = null;
  let lastPanelId = null;

  function ensureHubBar() {
    if (hubBarEl && hubBarEl.isConnected) return hubBarEl;
    const tabStrip = document.getElementById("erp-tab-strip");
    if (!tabStrip || !tabStrip.parentNode) return null;
    const bar = document.createElement("div");
    bar.id = "erp-domain-hub-bar";
    bar.className = "erp-domain-hub-bar";
    bar.setAttribute("role", "navigation");
    bar.setAttribute("aria-label", "Domain Hub Navigation");
    bar.hidden = true;
    tabStrip.insertAdjacentElement("afterend", bar);
    hubBarEl = bar;
    return bar;
  }

  function findMenuItemByForm(formKey) {
    const nav = window.ERP_NAV;
    if (!nav || !nav.MENUS) return null;
    for (const items of Object.values(nav.MENUS)) {
      const stack = Array.isArray(items) ? [...items] : [];
      while (stack.length) {
        const it = stack.shift();
        if (!it) continue;
        if (it.form === formKey) return it;
        if (Array.isArray(it.children)) stack.push(...it.children);
      }
    }
    return null;
  }

  function isFormDisabled(formKey) {
    const nav = window.ERP_NAV;
    if (!nav || typeof nav.menuOff !== "function") return false;
    const item = findMenuItemByForm(formKey) || { form: formKey };
    try {
      return Boolean(nav.menuOff(item));
    } catch {
      return false;
    }
  }

  function openHubForm(tab) {
    if (typeof window.toggleDashboard === "function") {
      window.toggleDashboard(false);
    }

    // 1. If target panel is already open in workspace, bring it straight to front
    const existing = document.getElementById(tab.panel);
    if (existing && !existing.hidden && existing.style.display !== "none" && tab.panel !== "cashflow-hub") {
      if (typeof window.erpActivatePanel === "function") {
        window.erpActivatePanel(existing);
      }
      renderHubForPanel(tab.panel);
      return;
    }

    // 2. Prefer real sidebar sub-button (preserves openMenuForm, dirty guard, tab strip & recent forms)
    const sidebarBtn = document.querySelector(`.sidebar button.nav-sub-btn[data-form-key="${tab.form}"], .sidebar button[data-form-key="${tab.form}"]`);
    if (sidebarBtn && !sidebarBtn.disabled) {
      sidebarBtn.click();
      setTimeout(() => {
        const el = document.getElementById(tab.panel);
        if (el && !el.hidden && typeof window.erpActivatePanel === "function") {
          window.erpActivatePanel(el);
        }
        syncDomainHub();
      }, 60);
      return;
    }

    // 3. Direct dispatch via ERP_NAV.dispatchMenuItem
    const nav = window.ERP_NAV;
    const item = findMenuItemByForm(tab.form);
    if (nav && item && typeof nav.dispatchMenuItem === "function") {
      if (nav.menuOff && nav.menuOff(item)) return;
      nav.dispatchMenuItem(item);
      setTimeout(() => {
        const el = document.getElementById(tab.panel);
        if (el && !el.hidden && typeof window.erpActivatePanel === "function") {
          window.erpActivatePanel(el);
        }
        syncDomainHub();
      }, 60);
      return;
    }

    // 4. Fallback for Cashflow Hub
    if (tab.panel === "cashflow-hub") {
      const cashBtn = document.querySelector('.sidebar button[data-menu="cash"]');
      if (cashBtn && !cashBtn.disabled) cashBtn.click();
    }
  }

  const PANEL_TO_TAB_ALIAS = {
    "labour-dc-in": "labour-po",
    "labour-dc-out": "labour-po",
    "labour-invoice": "labour-po",
    "subcon-dc-out": "subcon-po",
    "subcon-dc-in": "subcon-po",
    "subcon-scn": "subcon-po",
    "subcon-invoice": "subcon-po",
    "iwo-return": "iwo",
    scn: "prodn",
    assm: "mat",
    plan: "schd",
    capa: "schd",
    esti: "schd",
    scngen: "issue",
    "inspection-random": "inspection-in",
    "inspection-inde": "inspection-in",
    "inspection-sc": "inspection-in",
    "maintain-pro": "maintain-sch",
    payments: "cashflow-hub",
    receipts: "cashflow-hub",
    "bank-trans": "cashflow-hub",
    "adv-adjust": "cashflow-hub",
    "staff-loan": "salary",
    supplier: "vendor"
  };

  function detectActivePanelId() {
    const cockpit = document.getElementById("dashboard-cockpit");
    const activePanel = typeof window.erpGetActivePanel === "function" ? window.erpGetActivePanel() : null;
    if (cockpit && cockpit.classList.contains("is-cockpit-active") && !cockpit.hidden && getComputedStyle(cockpit).display !== "none" && !activePanel) {
      return null;
    }

    // 1. Authoritative workspace active panel from window-manager.js
    if (activePanel && activePanel.id && PANEL_TO_HUB[activePanel.id]) {
      return activePanel.id;
    }

    // 2. Active tab in #erp-tab-strip
    const activeTabBtn = document.querySelector("#erp-tab-strip .erp-tab-item.is-active [data-panel], #erp-tab-strip .erp-tab-item.is-active");
    if (activeTabBtn) {
      const tabPanel = activeTabBtn.getAttribute("data-panel") || activeTabBtn.dataset?.panel;
      if (tabPanel && PANEL_TO_HUB[tabPanel]) return tabPanel;
    }

    // 3. Fallback: visible panel with highest z-index
    let bestId = null;
    let bestZ = -Infinity;
    for (const pid of Object.keys(PANEL_TO_HUB)) {
      const el = document.getElementById(pid);
      if (!el || el.hidden || el.style.display === "none") continue;
      const cs = getComputedStyle(el);
      if (cs.display !== "none" && cs.visibility !== "hidden" && el.getClientRects().length > 0) {
        const z = parseInt(cs.zIndex, 10);
        const score = Number.isFinite(z) ? z : 0;
        if (score >= bestZ) {
          bestZ = score;
          bestId = pid;
        }
      }
    }
    return bestId;
  }

  function renderHubForPanel(panelId) {
    const bar = ensureHubBar();
    if (!bar) return;

    const hub = panelId ? PANEL_TO_HUB[panelId] : null;
    if (!hub) {
      bar.hidden = true;
      lastPanelId = null;
      return;
    }

    if (lastPanelId === panelId && !bar.hidden && bar.dataset.hubId === hub.id) {
      return;
    }
    lastPanelId = panelId;
    bar.dataset.hubId = hub.id;
    bar.innerHTML = "";

    const badge = document.createElement("span");
    badge.className = "erp-domain-hub-badge";
    badge.textContent = hub.label;
    bar.appendChild(badge);

    const tabsWrap = document.createElement("div");
    tabsWrap.className = "erp-domain-hub-tabs";
    tabsWrap.setAttribute("role", "tablist");

    const activeTabPanel = PANEL_TO_TAB_ALIAS[panelId] || panelId;
    hub.tabs.forEach((tab) => {
      const isActive = tab.panel === activeTabPanel;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "erp-domain-hub-tab" + (isActive ? " is-active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.dataset.hubPanel = tab.panel;
      btn.dataset.hubForm = tab.form;
      btn.textContent = tab.label;
      if (isFormDisabled(tab.form)) {
        btn.disabled = true;
        btn.title = "No access right for this screen";
      }
      btn.addEventListener("click", () => {
        if (tab.panel === panelId) return;
        openHubForm(tab);
        setTimeout(syncDomainHub, 120);
      });
      tabsWrap.appendChild(btn);
    });

    bar.appendChild(tabsWrap);
    bar.hidden = false;
  }

  let syncTimer = null;
  function syncDomainHub() {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const pid = detectActivePanelId();
      renderHubForPanel(pid);
    }, 40);
  }

  function hookActivatePanel() {
    if (typeof window.erpActivatePanel === "function" && !window.erpActivatePanel._erpDomainHubWrapped) {
      const orig = window.erpActivatePanel;
      const wrapped = function (...args) {
        const res = orig.apply(this, args);
        syncDomainHub();
        return res;
      };
      wrapped._erpDomainHubWrapped = true;
      window.erpActivatePanel = wrapped;
    }
  }

  function initDomainHubs() {
    ensureHubBar();
    hookActivatePanel();

    // Authoritative event dispatched by window-manager.js on every open/close/activate
    document.addEventListener("erp:panels-changed", (e) => {
      const active = e && e.detail && e.detail.active;
      if (active && active.id && PANEL_TO_HUB[active.id]) {
        renderHubForPanel(active.id);
      } else {
        syncDomainHub();
      }
    });

    window.addEventListener("erp:form-opened", () => {
      hookActivatePanel();
      syncDomainHub();
    });
    document.addEventListener("click", (e) => {
      if (e.target && e.target.closest("#erp-tab-strip, .sidebar, #btn-toggle-dashboard")) {
        setTimeout(syncDomainHub, 60);
      }
    });

    // Lightweight observer ONLY on the tiny #erp-tab-strip (~10 nodes), never the 8,989-node .stage subtree
    const tabStrip = document.getElementById("erp-tab-strip");
    if (tabStrip && typeof MutationObserver === "function") {
      const mo = new MutationObserver(() => syncDomainHub());
      mo.observe(tabStrip, { childList: true, attributes: true, subtree: true, attributeFilter: ["class"] });
    }
    syncDomainHub();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDomainHubs);
  } else {
    initDomainHubs();
  }

  window.erpDomainHubs = {
    hubs: DOMAIN_HUBS,
    sync: syncDomainHub
  };
})();
