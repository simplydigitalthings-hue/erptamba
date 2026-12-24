(() => {
  const PINNED_KEY_PREFIX = "tamba_pinned_forms_";
  const RECENT_KEY_PREFIX = "tamba_recent_forms_";

  const FORM_TO_PANEL = {
    frmMisc: "company",
    frmUserEntry: "users",
    frmUserRights: "rights",
    frmViewImpSys: "status",
    frmAuditTrail: "audit-window",
    frmStaff: "staff",
    frmShiftAlloc: "shift",
    frmColHeadingPR: "headings",
    frmMachine: "machine",
    frmMachineRecipe: "recipe-hub",
    frmCustomer: "customer",
    frmSupplier: "supplier",
    frmVendor: "vendor",
    frmCategory: "category",
    frmItem: "item",
    frmStkRedDefine: "bom",
    frmStores: "stores",
    frmProcessID: "process",
    frmExpense: "expense",
    frmIncome: "income",
    frmBanks: "banks",
    frmCurrency: "currency",
    frmCurrToday: "curr-today",
    frmCostCenter: "cost",
    frmProdn: "prodn",
    frmProdnWOIssue: "iwo",
    frmProdnWOReturn: "iwo-return",
    frmProdnStoreCrNote: "scn",
    frmRouteTraveler: "traveler-hub",
    frmPackingSlip: "packing-hub",
    frmAssmReqAnaly: "assm",
    frmMatReqAnaly: "mat",
    frmPlanY: "plan",
    frmPlanProdCapacity: "capa",
    frmProdSchedule: "schd",
    frmEstimation: "esti",
    frmStock: "stock",
    frmTraceability: "traceability-window",
    frmStockIssue: "issue",
    frmToolCrib: "tool",
    frmSCNGen: "scngen",
    frmStoreInterTrans: "ist",
    frmEnquiry: "enq",
    frmPurchasePO: "po",
    frmPurchaseGRN: "grn",
    frmPurchStoreCrNote: "scnpurch",
    frmInvoicePurch: "invpurch",
    frmQuote: "quote",
    frmMfgPO: "mfgpo",
    frmDC: "dc",
    frmInvoice: "invoice-mfg",
    frmLabourPO: "labour-po",
    frmDCIncoming: "labour-dc-in",
    frmDCOutgoing: "labour-dc-out",
    frmInvoiceL: "labour-invoice",
    frmSubConPO: "subcon-po",
    frmDCSubConOut: "subcon-dc-out",
    frmDCSubConIn: "subcon-dc-in",
    frmDcSubConStoreCrNote: "subcon-scn",
    frmInvoiceSC: "subcon-invoice",
    frmPayments: "cashflow-hub",
    frmReceipts: "cashflow-hub",
    frmBankTrans: "cashflow-hub",
    frmAdvAdjust: "cashflow-hub",
    frmAttendance: "attendance",
    frmSalary: "salary",
    frmStaffLoan: "staff-loan",
    frmMaintain: "maintain-sch",
    frmMaintainPro: "maintain-pro",
    frmBrkDnMaint: "breakdown",
    frmCalibrate: "calibrate",
    frmGaugeRegister: "gauge-hub",
    frmInspection: "inspection-random",
    frmInspectionInde: "inspection-inde",
    frmInspectionSC: "inspection-sc",
    frmInspectionIn: "inspection-in",
    frmSpectroMTC: "spectro-hub",
    frmConv: "convert",
    frmGSTReports: "gst-reports",
    frmReports: "reports-window",
    frmBrassEconomics: "brass-economics-hub",
    frmTallyWhatsApp: "tally-whatsapp-hub",
    frmExportPortal: "export-portal-hub",
    frmUserGuide: "user-guide-window"
  };

  const PANEL_TITLES = {
    company: "Company Details",
    users: "Users",
    rights: "User Rights",
    status: "User Status",
    "audit-window": "Audit Trail",
    staff: "Employee Details",
    shift: "Shift Allocation",
    headings: "Salary Headings",
    machine: "Machine Master",
    "recipe-hub": "Tooling Recipe",
    customer: "Customers",
    supplier: "SubContract Suppliers",
    vendor: "Purchase Vendors",
    category: "Categories",
    item: "Item Master",
    bom: "Bill of Materials",
    stores: "Stores",
    process: "Processes",
    expense: "Expense Accounts",
    income: "Income Accounts",
    banks: "Bank Details",
    currency: "Currency",
    "curr-today": "Currency Today",
    cost: "Cost Centers",
    prodn: "Production Log",
    iwo: "Work Order & Issue",
    "iwo-return": "Material Return",
    scn: "Prodn Store Cr Note",
    "traveler-hub": "Route Card & QR",
    "packing-hub": "Packing Slip",
    assm: "Assembly Req.",
    mat: "Material Req.",
    plan: "Production Plan",
    capa: "Prod. Capacity",
    schd: "Prod. Schedule",
    esti: "Estimation",
    stock: "Stock Position",
    "traceability-window": "Batch Traceability",
    issue: "Material Issue",
    tool: "Tool Crib",
    scngen: "Store Cr Note (Gen)",
    ist: "Inter-Store Transfer",
    enq: "Purchase Enquiry",
    po: "Purchase Order",
    grn: "Goods Received Note",
    scnpurch: "Material Inspection (SCN)",
    invpurch: "Purchase Invoice",
    quote: "Quotation",
    mfgpo: "Customer PO (Inwards)",
    dc: "Delivery Challan",
    "invoice-mfg": "Sales Invoice",
    "labour-po": "Labour Work Order",
    "labour-dc-in": "Labour DC In",
    "labour-dc-out": "Labour DC Out",
    "labour-invoice": "Labour Invoice",
    "subcon-po": "SubCon Work Order",
    "subcon-dc-out": "SubCon DC Out",
    "subcon-dc-in": "SubCon GRN",
    "subcon-scn": "SubCon SCN",
    "subcon-invoice": "SubCon Invoice",
    "cashflow-hub": "Cash Flow Hub",
    attendance: "Attendance",
    salary: "Payroll & Salary",
    "staff-loan": "Staff Loans",
    "maintain-sch": "Maint. Schedule",
    "maintain-pro": "Maint. Process",
    breakdown: "Breakdown Maint.",
    calibrate: "Calibration",
    "gauge-hub": "Thread Gauges",
    "inspection-random": "Inspection (Random)",
    "inspection-inde": "Inspection (Indiv.)",
    "inspection-sc": "Inspection (SubCon)",
    "inspection-in": "Inspection Common",
    "spectro-hub": "Spectro MTC 3.1",
    convert: "Conversion",
    "gst-reports": "GST Tax Returns",
    "reports-window": "Reports & Insights",
    "brass-economics-hub": "Brass Metal & Scrap Hub",
    "tally-whatsapp-hub": "TallyPrime & WhatsApp Hub",
    "export-portal-hub": "Export Docs & Buyer Portal",
    "user-guide-window": "User Guide",
    corres: "Correspondences"
  };

  const MENU_ICONS = {
    master: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"></rect><rect x="14" y="3" width="7" height="7" rx="1"></rect><rect x="3" y="14" width="7" height="7" rx="1"></rect><rect x="14" y="14" width="7" height="7" rx="1"></rect></svg>',
    production: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>',
    planning: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>',
    inventory: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>',
    purchase: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>',
    sales: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>',
    contract: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>',
    cash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>',
    hr: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>',
    maintenance: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
    inspection: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4"></path><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>',
    utilities: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>',
    guide: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>'
  };

  const DOMAIN_DEFS = [
    { id: "sales", label: "Sales & Dispatch", menus: ["sales"], icon: MENU_ICONS.sales },
    { id: "purchasing", label: "Purchasing & Subcontract", menus: ["purchase", "contract"], icon: MENU_ICONS.purchase },
    { id: "production", label: "Production & Planning", menus: ["production", "planning"], icon: MENU_ICONS.production },
    { id: "inventory", label: "Inventory & Stores", menus: ["inventory"], icon: MENU_ICONS.inventory },
    { id: "quality", label: "Quality & Maintenance", menus: ["inspection", "maintenance"], icon: MENU_ICONS.inspection },
    { id: "finance", label: "Finance & People", menus: ["cash", "hr"], icon: MENU_ICONS.cash },
    { id: "masters", label: "Masters & Utilities", menus: ["master", "utilities", "guide"], icon: MENU_ICONS.master }
  ];

  const DOMAIN_FOR_MENU = {};
  DOMAIN_DEFS.forEach((d) => {
    d.menus.forEach((m) => { DOMAIN_FOR_MENU[m] = d; });
  });

  const CANONICAL_MENU_FOR_FORM = {
    frmPackingSlip: "sales",
    frmPurchStoreCrNote: "purchase",
    frmMachineRecipe: "production",
    frmGaugeRegister: "maintenance",
    frmAuditTrail: "utilities"
  };

  const DEFAULT_PINNED = ["frmPurchasePO", "frmPurchaseGRN", "frmStock", "frmDC", "frmInvoice", "frmRouteTraveler"];
  const dirtyPanels = new WeakSet();
  let paletteItems = [];
  let activePaletteIdx = 0;
  let paletteTrapCleanup = null;

  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
  }

  function userKey() {
    return (window.currentSession && window.currentSession.username) || "default";
  }

  function getPinnedForms() {
    try {
      const raw = localStorage.getItem(PINNED_KEY_PREFIX + userKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [...DEFAULT_PINNED];
  }

  function togglePin(formKey) {
    const list = getPinnedForms();
    const idx = list.indexOf(formKey);
    if (idx >= 0) list.splice(idx, 1);
    else list.unshift(formKey);
    try {
      localStorage.setItem(PINNED_KEY_PREFIX + userKey(), JSON.stringify(list.slice(0, 6)));
    } catch {}
    renderFavorites();
  }

  function getRecentForms() {
    try {
      const raw = localStorage.getItem(RECENT_KEY_PREFIX + userKey());
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function recordRecentForm(formKey) {
    if (!formKey) return;
    const list = getRecentForms().filter((k) => k !== formKey);
    list.unshift(formKey);
    try {
      localStorage.setItem(RECENT_KEY_PREFIX + userKey(), JSON.stringify(list.slice(0, 6)));
    } catch {}
    renderFavorites();
  }

  function isPanelVisible(panel) {
    if (!panel || !panel.isConnected) return false;
    return !panel.hidden && panel.style.display !== "none" && panel.getClientRects().length > 0;
  }

  function isCanonicalEntry(menuKey, formKey) {
    const canonical = CANONICAL_MENU_FOR_FORM[formKey];
    return !canonical || canonical === menuKey;
  }

  function flattenMenuItems() {
    const nav = window.ERP_NAV;
    if (!nav || !nav.MENUS) return [];
    const results = [];
    const seen = new Set();

    function walk(menuKey, domainLabel, items, parentPath) {
      (items || []).forEach((item) => {
        if (item.children) {
          walk(menuKey, domainLabel, item.children, [...parentPath, item.label]);
          return;
        }
        if (!item.form || !isCanonicalEntry(menuKey, item.form)) return;
        const disabled = nav.menuOff ? nav.menuOff(item) : false;
        if (seen.has(item.form)) return;
        seen.add(item.form);
        results.push({
          menuKey,
          menuTitle: domainLabel,
          path: parentPath.join(" / "),
          label: item.label,
          form: item.form,
          item,
          disabled
        });
      });
    }

    DOMAIN_DEFS.forEach((domain) => {
      domain.menus.forEach((menuKey) => {
        if (!Array.isArray(nav.MENUS[menuKey])) return;
        // A domain holding two menus (Purchase + Sub Contract) names the menu, so same-named screens stay distinguishable
        const menuBtn = domain.menus.length > 1 ? document.querySelector(`button[data-menu="${menuKey}"]`) : null;
        const menuLabel = menuBtn ? (menuBtn.querySelector(".nav-btn-text") || menuBtn).textContent.trim() : "";
        walk(menuKey, domain.label, nav.MENUS[menuKey], menuLabel ? [domain.label, menuLabel] : [domain.label]);
      });
    });
    return results;
  }

  function openMenuForm(entry) {
    const nav = window.ERP_NAV;
    if (!nav) return;
    if (entry.disabled || (nav.menuOff && nav.menuOff(entry.item))) {
      window.alert && window.alert("Access denied: you do not have permission for this module.");
      return;
    }

    const panelId = FORM_TO_PANEL[entry.form];
    const existingPanel = panelId ? document.getElementById(panelId) : null;
    const preserveExisting = existingPanel && (dirtyPanels.has(existingPanel) || existingPanel.dataset.docMode !== "view");
    if (existingPanel && isPanelVisible(existingPanel) && preserveExisting && entry.form !== "frmPayments" && entry.form !== "frmReceipts" && entry.form !== "frmBankTrans" && entry.form !== "frmAdvAdjust") {
      if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
      if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(existingPanel);
      recordRecentForm(entry.form);
      renderTabStrip();
      return;
    }

    nav.dispatchMenuItem(entry.item);
    recordRecentForm(entry.form);
    setTimeout(renderTabStrip, 30);
  }

  async function closePanelSafely(panel) {
    if (!panel) return;
    if (dirtyPanels.has(panel)) {
      const title = PANEL_TITLES[panel.id] || "screen";
      const ok = typeof window.erpConfirm === "function"
        ? await window.erpConfirm({
            title: `Close ${title}`,
            message: `Close ${title}? Any unsaved entries may be lost.`,
            confirmLabel: "Close Screen",
            cancelLabel: "Stay",
            tone: "danger"
          })
        : window.confirm(`Close ${title}? Any unsaved entries may be lost.`);
      if (!ok) return;
    }
    dirtyPanels.delete(panel);
    const closeBtn = panel.querySelector(
      ".window-close-btn-top, [data-close-target], .invmfg-close-btn, .grn-close-btn, .quote-close-btn, .dc-close-btn, .scnpurch-close-btn, button[id$='-close'], button[id$='-btn-close']"
    );
    if (closeBtn) {
      closeBtn.click();
    } else {
      panel.hidden = true;
    }
    setTimeout(renderTabStrip, 30);
  }

  function renderFavorites() {
    const box = document.getElementById("sidebar-favorites");
    if (!box) return;
    const all = flattenMenuItems().filter((x) => !x.disabled);
    const pinnedSet = new Set(getPinnedForms());
    const items = all.filter((x) => pinnedSet.has(x.form));
    const dedup = [];
    const usedForm = new Set();
    items.forEach((it) => {
      if (!usedForm.has(it.form)) {
        usedForm.add(it.form);
        dedup.push(it);
      }
    });

    if (!dedup.length) {
      box.innerHTML = `<div class="nav-fav-empty">Click the star icon next to any screen to pin quick shortcuts.</div>`;
      return;
    }

    box.innerHTML = "";
    dedup.slice(0, 6).forEach((entry) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nav-fav-item";
      btn.title = `${entry.path} - ${entry.label}`;
      btn.innerHTML = `<span class="nav-fav-dot"></span><span class="nav-fav-label">${esc(entry.label)}</span>`;
      btn.addEventListener("click", () => openMenuForm(entry));
      box.appendChild(btn);
    });
  }

  function expandDomainGroup(domainGroup, collapseSiblings = true) {
    if (!domainGroup) return;
    const sidebar = document.querySelector(".sidebar");
    const filterVal = document.getElementById("sidebar-filter")?.value.trim();
    if (collapseSiblings && sidebar && !filterVal) {
      sidebar.querySelectorAll(".nav-domain-group").forEach((g) => {
        if (g !== domainGroup) {
          g.classList.remove("is-open");
          const body = g.querySelector(".nav-domain-body");
          const btn = g.querySelector(".nav-domain-btn");
          if (body) body.hidden = true;
          if (btn) btn.setAttribute("aria-expanded", "false");
        }
      });
    }
    const body = domainGroup.querySelector(".nav-domain-body");
    const btn = domainGroup.querySelector(".nav-domain-btn");
    if (body) body.hidden = false;
    domainGroup.classList.add("is-open");
    if (btn) btn.setAttribute("aria-expanded", "true");
  }

  function syncActiveNavigation() {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return;
    const dash = document.getElementById("dashboard-cockpit");
    const activePanel = typeof window.erpGetActivePanel === "function" ? window.erpGetActivePanel() : null;
    const dashVisible = Boolean(
      dash && (dash.classList.contains("is-cockpit-active") || (!dash.hidden && dash.style.display !== "none" && !activePanel))
    );

    const cockpitBtn = document.getElementById("nav-btn-cockpit");
    if (cockpitBtn) {
      cockpitBtn.classList.toggle("is-active", dashVisible);
      if (dashVisible) cockpitBtn.setAttribute("aria-current", "page");
      else cockpitBtn.removeAttribute("aria-current");
    }

    sidebar.querySelectorAll(".nav-sub-btn, button[data-menu='cash'], button[data-menu='guide']").forEach((b) => {
      b.classList.remove("is-active");
      b.removeAttribute("aria-current");
    });

    if (dashVisible || !activePanel) return;

    const panelId = activePanel.id;
    let matchedEl = null;
    if (panelId === "user-guide-window") {
      matchedEl = sidebar.querySelector("button[data-menu='guide']");
    } else if (panelId === "cashflow-hub") {
      matchedEl = sidebar.querySelector("button[data-menu='cash']");
    } else {
      const subBtns = Array.from(sidebar.querySelectorAll(".nav-sub-btn"));
      matchedEl = subBtns.find((b) => FORM_TO_PANEL[b.dataset.formKey] === panelId) || null;
    }

    if (matchedEl) {
      matchedEl.classList.add("is-active");
      matchedEl.setAttribute("aria-current", "page");
      const domainGroup = matchedEl.closest(".nav-domain-group");
      if (domainGroup) expandDomainGroup(domainGroup, true);
      const accGroup = matchedEl.closest(".nav-accordion-group");
      if (accGroup) {
        const subList = accGroup.querySelector(".nav-accordion-list");
        const menuBtn = accGroup.querySelector("button[data-menu]");
        if (subList) subList.hidden = false;
        accGroup.classList.add("is-open");
        if (menuBtn) menuBtn.setAttribute("aria-expanded", "true");
      }
    }
  }

  function buildAccordionSidebar() {
    const sidebar = document.querySelector(".sidebar");
    const nav = window.ERP_NAV;
    if (!sidebar || !nav || !nav.MENUS || sidebar.dataset.accordionReady === "true") return;
    sidebar.dataset.accordionReady = "true";

    // Enable non-destructive multi-tab workspace
    window.ERP_MULTI_TAB = true;

    // 1. Insert search bar, Quick Pins & Cockpit button at top of sidebar
    const searchWrap = document.createElement("div");
    searchWrap.className = "sidebar-search-wrap";
    searchWrap.innerHTML = `
      <div class="sidebar-search-box">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input id="sidebar-filter" type="search" placeholder="Filter menu..." aria-label="Filter menu items">
      </div>
      <button id="nav-btn-cockpit" type="button" class="nav-cockpit-btn is-active" aria-current="page">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
        <span>Cockpit / Overview</span>
      </button>
      <div class="nav-section-caption">Quick pins</div>
      <div id="sidebar-favorites" class="sidebar-favorites"></div>
      <div class="nav-section-caption">Domains</div>
    `;
    sidebar.insertBefore(searchWrap, sidebar.firstChild);

    const cockpitBtn = document.getElementById("nav-btn-cockpit");
    if (cockpitBtn) {
      cockpitBtn.addEventListener("click", () => {
        if (typeof window.toggleDashboard === "function") window.toggleDashboard(true);
        syncActiveNavigation();
        renderTabStrip();
      });
    }

    // Index existing button[data-menu] elements before restructuring
    const menuBtnMap = new Map();
    Array.from(sidebar.querySelectorAll("button[data-menu]")).forEach((btn) => {
      menuBtnMap.set(btn.dataset.menu, btn);
    });

    const whoEl = sidebar.querySelector("#who");

    // 2. Build 7 operational domain accordions wrapping preserved 13 button[data-menu] triggers
    DOMAIN_DEFS.forEach((domain) => {
      const domainGroup = document.createElement("div");
      domainGroup.className = "nav-domain-group";
      domainGroup.dataset.domain = domain.id;

      const domainBtn = document.createElement("button");
      domainBtn.type = "button";
      domainBtn.className = "nav-domain-btn";
      domainBtn.setAttribute("aria-expanded", "false");
      domainBtn.innerHTML = `
        <span class="nav-btn-icon">${domain.icon || ""}</span>
        <span class="nav-btn-text">${esc(domain.label)}</span>
        <span class="nav-btn-chevron"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
      `;

      const domainBody = document.createElement("div");
      domainBody.className = "nav-domain-body";
      domainBody.hidden = true;

      domainGroup.append(domainBtn, domainBody);
      if (whoEl) sidebar.insertBefore(domainGroup, whoEl);
      else sidebar.appendChild(domainGroup);

      domainBtn.addEventListener("click", () => {
        const willOpen = domainBody.hidden;
        if (willOpen) {
          expandDomainGroup(domainGroup, true);
          if (domain.menus.length === 1) {
            const singleAcc = domainBody.querySelector(".nav-accordion-group");
            const singleList = singleAcc?.querySelector(".nav-accordion-list");
            const singleBtn = singleAcc?.querySelector("button[data-menu]");
            if (singleAcc && singleList) {
              singleList.hidden = false;
              singleAcc.classList.add("is-open");
              if (singleBtn) singleBtn.setAttribute("aria-expanded", "true");
            }
          }
        } else {
          domainBody.hidden = true;
          domainGroup.classList.remove("is-open");
          domainBtn.setAttribute("aria-expanded", "false");
        }
      });

      domain.menus.forEach((key) => {
        const btn = menuBtnMap.get(key);
        if (!btn) return;
        const iconSvg = MENU_ICONS[key] || "";
        const originalText = btn.textContent.trim();
        btn.textContent = "";

        const iconSpan = document.createElement("span");
        iconSpan.className = "nav-btn-icon";
        iconSpan.innerHTML = iconSvg;

        const labelSpan = document.createElement("span");
        labelSpan.className = "nav-btn-text";
        labelSpan.textContent = originalText;

        btn.append(iconSpan, labelSpan);

        const hasChildren = key !== "guide" && Array.isArray(nav.MENUS[key]);
        if (!hasChildren) {
          domainBody.appendChild(btn);
          btn.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            expandDomainGroup(domainGroup, true);
            if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
            if (key === "guide" && typeof window.openUserGuide === "function") window.openUserGuide();
          }, true);
          return;
        }

        const chev = document.createElement("span");
        chev.className = "nav-btn-chevron";
        chev.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`;
        btn.appendChild(chev);
        btn.setAttribute("aria-expanded", "false");

        const group = document.createElement("div");
        group.className = "nav-accordion-group";
        group.dataset.menuGroup = key;
        group.appendChild(btn);

        const subList = document.createElement("div");
        subList.className = "nav-accordion-list";
        subList.hidden = true;

        function appendMenuNodes(items, container) {
          (items || []).forEach((item) => {
            if (item.children) {
              const subHead = document.createElement("div");
              subHead.className = "nav-sub-heading";
              subHead.textContent = item.label;
              container.appendChild(subHead);
              appendMenuNodes(item.children, container);
              return;
            }
            if (!item.form || !isCanonicalEntry(key, item.form)) return;
            const row = document.createElement("div");
            row.className = "nav-sub-row";

            const itemBtn = document.createElement("button");
            itemBtn.type = "button";
            itemBtn.className = "nav-sub-btn";
            itemBtn.textContent = item.label;
            itemBtn.dataset.formKey = item.form;
            itemBtn.dataset.searchText = `${domain.label} ${originalText} ${item.label}`.toLowerCase();

            const pinBtn = document.createElement("button");
            pinBtn.type = "button";
            pinBtn.className = "nav-pin-btn";
            pinBtn.title = "Pin or unpin shortcut";
            pinBtn.setAttribute("aria-label", `Pin ${item.label}`);
            pinBtn.setAttribute("aria-pressed", "false");
            pinBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;

            const entry = { menuKey: key, menuTitle: domain.label, path: `${domain.label} / ${originalText}`, label: item.label, form: item.form, item, disabled: false };
            itemBtn.addEventListener("click", () => openMenuForm(entry));
            pinBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              togglePin(item.form);
              syncSidebarPermissions();
            });

            row.append(itemBtn, pinBtn);
            container.appendChild(row);
          });
        }

        appendMenuNodes(nav.MENUS[key], subList);
        group.appendChild(subList);
        domainBody.appendChild(group);

        // Capture-phase click intercepts legacy #popup trigger cleanly while keeping cash & direct clicks working
        btn.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopImmediatePropagation();
          const domainWasClosed = domainBody.hidden;
          expandDomainGroup(domainGroup, true);
          if (key === "cash") {
            subList.hidden = false;
            group.classList.add("is-open");
            btn.setAttribute("aria-expanded", "true");
            if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
            if (typeof window.openCashflowHub === "function") window.openCashflowHub();
            return;
          }
          const willOpen = domainWasClosed ? true : subList.hidden;
          if (willOpen && !document.getElementById("sidebar-filter")?.value.trim()) {
            domainBody.querySelectorAll(".nav-accordion-group").forEach((g) => {
              if (g !== group) {
                g.classList.remove("is-open");
                const l = g.querySelector(".nav-accordion-list");
                const b = g.querySelector("button[data-menu]");
                if (l) l.hidden = true;
                if (b) b.setAttribute("aria-expanded", "false");
              }
            });
          }
          subList.hidden = !willOpen;
          group.classList.toggle("is-open", willOpen);
          btn.setAttribute("aria-expanded", String(willOpen));
        }, true);
      });
    });

    // 3. Live Sidebar Filter (Domain-aware)
    const filterInput = document.getElementById("sidebar-filter");
    if (filterInput) {
      filterInput.addEventListener("input", () => {
        const q = filterInput.value.trim().toLowerCase();
        sidebar.querySelectorAll(".nav-domain-group").forEach((domainGroup) => {
          const domainBody = domainGroup.querySelector(".nav-domain-body");
          const domainBtn = domainGroup.querySelector(".nav-domain-btn");
          const accGroups = Array.from(domainGroup.querySelectorAll(".nav-accordion-group"));
          const guideBtn = domainGroup.querySelector("button[data-menu='guide']");
          let domainMatches = 0;

          accGroups.forEach((group) => {
            const rows = Array.from(group.querySelectorAll(".nav-sub-row"));
            const subHeads = Array.from(group.querySelectorAll(".nav-sub-heading"));
            const subList = group.querySelector(".nav-accordion-list");
            const menuBtn = group.querySelector("button[data-menu]");
            let visibleCount = 0;

            rows.forEach((row) => {
              const btn = row.querySelector(".nav-sub-btn");
              const match = !q || (btn && btn.dataset.searchText.includes(q));
              row.style.display = match ? "" : "none";
              if (match) visibleCount++;
            });
            subHeads.forEach((h) => {
              h.style.display = q ? "none" : "";
            });

            if (q) {
              group.style.display = visibleCount > 0 ? "" : "none";
              if (subList) subList.hidden = visibleCount === 0;
              group.classList.toggle("is-open", visibleCount > 0);
              if (menuBtn) menuBtn.setAttribute("aria-expanded", String(visibleCount > 0));
              domainMatches += visibleCount;
            } else {
              group.style.display = "";
              if (subList) subList.hidden = true;
              group.classList.remove("is-open");
              if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
            }
          });

          if (guideBtn) {
            const guideMatch = !q || "masters utilities user guide".includes(q);
            guideBtn.style.display = guideMatch ? "" : "none";
            if (q && guideMatch) domainMatches++;
          }

          if (q) {
            const showDomain = domainMatches > 0;
            domainGroup.style.display = showDomain ? "" : "none";
            if (domainBody) domainBody.hidden = !showDomain;
            domainGroup.classList.toggle("is-open", showDomain);
            if (domainBtn) domainBtn.setAttribute("aria-expanded", String(showDomain));
          } else {
            domainGroup.style.display = "";
            if (domainBody) domainBody.hidden = true;
            domainGroup.classList.remove("is-open");
            if (domainBtn) domainBtn.setAttribute("aria-expanded", "false");
          }
        });
        if (!q) syncActiveNavigation();
      });
    }

    syncSidebarPermissions();
    renderFavorites();
    syncActiveNavigation();
  }

  function syncSidebarPermissions() {
    const nav = window.ERP_NAV;
    if (!nav) return;
    const pinnedSet = new Set(getPinnedForms());
    document.querySelectorAll(".nav-sub-row").forEach((row) => {
      const btn = row.querySelector(".nav-sub-btn");
      const pin = row.querySelector(".nav-pin-btn");
      if (!btn) return;
      const disabled = nav.menuOff({ form: btn.dataset.formKey });
      btn.disabled = disabled;
      row.classList.toggle("is-disabled", disabled);
      if (pin) {
        const isPinned = pinnedSet.has(btn.dataset.formKey);
        pin.classList.toggle("is-pinned", isPinned);
        pin.setAttribute("aria-pressed", String(isPinned));
      }
    });
    renderFavorites();
  }

  let lastTabSnapshot = "";

  function renderTabStrip() {
    const strip = document.getElementById("erp-tab-strip");
    if (!strip) return;
    const mainWin = document.getElementById("main-window");
    if (!mainWin || mainWin.hidden) {
      lastTabSnapshot = "";
      strip.hidden = true;
      strip.innerHTML = "";
      return;
    }

    const openPanels = typeof window.erpGetOpenPanels === "function" ? window.erpGetOpenPanels() : [];
    const activePanel = typeof window.erpGetActivePanel === "function" ? window.erpGetActivePanel() : null;
    const dash = document.getElementById("dashboard-cockpit");
    const dashVisible = Boolean(
      dash && (dash.classList.contains("is-cockpit-active") || (!dash.hidden && dash.style.display !== "none" && !openPanels.length))
    );

    const tabSnapshot = `${dashVisible ? "dash" : (activePanel?.id || "none")}|${openPanels.map((p) => `${p.id}:${dirtyPanels.has(p) ? "1" : "0"}`).join(",")}`;
    if (tabSnapshot === lastTabSnapshot && strip.children.length > 0 && !strip.hidden) {
      syncActiveNavigation();
      return;
    }
    lastTabSnapshot = tabSnapshot;

    strip.hidden = false;
    strip.innerHTML = "";

    const homeBtn = document.createElement("button");
    homeBtn.type = "button";
    homeBtn.className = `erp-tab-btn${dashVisible ? " is-active" : ""}`;
    homeBtn.setAttribute("role", "tab");
    homeBtn.setAttribute("aria-selected", dashVisible ? "true" : "false");
    homeBtn.setAttribute("tabindex", dashVisible ? "0" : "-1");
    homeBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg><span>Cockpit</span>`;
    homeBtn.addEventListener("click", () => {
      if (typeof window.toggleDashboard === "function") window.toggleDashboard(true);
      syncActiveNavigation();
      renderTabStrip();
    });
    strip.appendChild(homeBtn);

    openPanels.forEach((panel) => {
      const isCurrent = !dashVisible && activePanel === panel;
      const title = PANEL_TITLES[panel.id] || panel.querySelector("h1 span, [class$='-title'], [class$='-titlebar'] span")?.textContent?.trim() || panel.id;

      const tabWrap = document.createElement("div");
      tabWrap.className = `erp-tab-item${isCurrent ? " is-active" : ""}`;

      const switchBtn = document.createElement("button");
      switchBtn.type = "button";
      switchBtn.className = `erp-tab-btn${isCurrent ? " is-active" : ""}`;
      switchBtn.setAttribute("role", "tab");
      switchBtn.setAttribute("aria-selected", isCurrent ? "true" : "false");
      switchBtn.setAttribute("tabindex", isCurrent ? "0" : "-1");
      switchBtn.innerHTML = `${dirtyPanels.has(panel) ? '<span class="erp-tab-dirty" title="Unsaved changes"></span>' : ""}<span>${esc(title)}</span>`;
      switchBtn.addEventListener("click", () => {
        if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
        if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(panel);
        syncActiveNavigation();
        renderTabStrip();
      });

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "erp-tab-close";
      closeBtn.title = `Close ${title}`;
      closeBtn.setAttribute("aria-label", `Close ${title}`);
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closePanelSafely(panel);
      });

      tabWrap.append(switchBtn, closeBtn);
      strip.appendChild(tabWrap);
    });

    syncActiveNavigation();
  }
  window.erpRenderTabStrip = renderTabStrip;

  // Command Palette (Ctrl+K)
  function buildCommandItems(query) {
    const q = String(query || "").trim().toLowerCase();
    const screens = flattenMenuItems().filter((x) => !x.disabled).map((x) => {
      const panelId = FORM_TO_PANEL[x.form];
      const panelTitle = panelId ? (PANEL_TITLES[panelId] || "") : "";
      const displayLabel = (x.form === "frmInvoice" && panelTitle) ? panelTitle : x.label;
      const searchBlob = `${displayLabel} ${x.label} ${panelTitle} ${x.meta || x.path || ""} Screen`.toLowerCase();
      return {
        kind: "Screen",
        label: displayLabel,
        meta: x.path,
        searchBlob,
        run: () => openMenuForm(x)
      };
    });
    const quick = [
      { kind: "Workspace", label: "Live Operations Dashboard", meta: "Home Cockpit", searchBlob: "live operations dashboard home cockpit workspace", run: () => { if (window.toggleDashboard) window.toggleDashboard(true); renderTabStrip(); } },
      { kind: "Help", label: "User Guide & Knowledge Base", meta: "15 Chapters", searchBlob: "user guide knowledge base 15 chapters help", run: () => { if (window.openUserGuide) window.openUserGuide(); } }
    ];
    const all = [...screens, ...quick];
    if (!q) return all.slice(0, 14);
    return all.filter((it) => it.searchBlob.includes(q)).slice(0, 18);
  }

  let recordSearchTimer = null;
  let recordSearchSeq = 0;

  function ensureRecordPill(input) {
    if (!input || !input.parentElement) return null;
    let pill = input.parentElement.querySelector(".cmd-record-pill");
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "cmd-record-pill";
      pill.textContent = "RECORD";
      pill.hidden = true;
      input.parentElement.insertBefore(pill, input);
    }
    return pill;
  }

  function renderPaletteRows(box, items, emptyMsg) {
    paletteItems = items;
    if (activePaletteIdx >= paletteItems.length) activePaletteIdx = 0;
    if (!paletteItems.length) {
      box.innerHTML = `<div class="cmd-palette-empty">${esc(emptyMsg)}</div>`;
      return;
    }
    box.innerHTML = "";
    paletteItems.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cmd-palette-row${idx === activePaletteIdx ? " is-selected" : ""}`;
      btn.setAttribute("role", "option");
      btn.dataset.kind = item.kind;
      btn.setAttribute("aria-selected", idx === activePaletteIdx ? "true" : "false");
      btn.innerHTML = `
        <span class="cmd-row-main">
          <strong>${esc(item.label)}</strong>
          <small>${esc(item.meta || "")}</small>
        </span>
        <span class="cmd-row-kind">${esc(item.kind)}</span>
      `;
      btn.addEventListener("mouseenter", () => {
        activePaletteIdx = idx;
        box.querySelectorAll(".cmd-palette-row").forEach((el, i) => {
          el.classList.toggle("is-selected", i === idx);
          el.setAttribute("aria-selected", i === idx ? "true" : "false");
        });
      });
      btn.addEventListener("click", () => {
        closeCmdPalette();
        item.run();
      });
      box.appendChild(btn);
    });
    const sel = box.querySelector(".cmd-palette-row.is-selected");
    if (sel) sel.scrollIntoView({ block: "nearest" });
  }

  function renderPaletteList() {
    const input = document.getElementById("cmd-palette-input");
    const box = document.getElementById("cmd-palette-results");
    if (!box) return;
    const raw = input ? String(input.value || "") : "";
    const recMatch = /^record(?:\s+(.*))?$/i.exec(raw.trimStart());
    const pill = ensureRecordPill(input);
    if (pill) pill.hidden = !recMatch;

    if (recMatch) {
      const term = String(recMatch[1] || "").trim();
      clearTimeout(recordSearchTimer);
      if (!term) {
        renderPaletteRows(box, [], "Type a PO no., Invoice no., Party name, or Item code after 'record '...");
        return;
      }
      const seq = ++recordSearchSeq;
      box.innerHTML = `<div class="cmd-palette-empty">Searching records for "${esc(term)}"...</div>`;
      recordSearchTimer = setTimeout(async () => {
        try {
          const resp = await fetch(`/api/global-record-search?q=${encodeURIComponent(term)}`);
          const data = await resp.json().catch(() => ({}));
          if (seq !== recordSearchSeq) return;
          const rows = Array.isArray(data.results) ? data.results : [];
          const mapped = rows.map((r) => ({
            kind: r.kind,
            label: r.label,
            meta: r.meta,
            run: () => {
              if (r.category === "document" && window.erpModernShell) {
                window.erpModernShell.openModuleRecord(r.sectionId, r.lookupValue);
              } else if (r.category === "master" && typeof window.erpOpenMasterRecord === "function") {
                window.erpOpenMasterRecord(r.masterId, r.matchText);
              }
            }
          }));
          renderPaletteRows(box, mapped, `No records matched "${term}".`);
        } catch (_) {
          if (seq !== recordSearchSeq) return;
          renderPaletteRows(box, [], "Could not search records right now.");
        }
      }, 220);
      return;
    }

    const items = buildCommandItems(raw);
    renderPaletteRows(box, items, "No screen matches that. Tip: type 'record ' to search POs, Invoices, Parties, or Items.");
  }

  function openCmdPalette() {
    const modal = document.getElementById("cmd-palette-modal");
    const input = document.getElementById("cmd-palette-input");
    const mainWin = document.getElementById("main-window");
    if (!modal || !mainWin || mainWin.hidden) return;
    const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    activePaletteIdx = 0;
    if (input) input.value = "";
    modal.hidden = false;
    renderPaletteList();
    if (typeof window.erpTrapFocus === "function") {
      paletteTrapCleanup = window.erpTrapFocus(modal, triggerEl);
    }
    setTimeout(() => input && input.focus(), 10);
  }

  function closeCmdPalette() {
    const modal = document.getElementById("cmd-palette-modal");
    if (modal) modal.hidden = true;
    if (typeof paletteTrapCleanup === "function") {
      paletteTrapCleanup();
      paletteTrapCleanup = null;
    }
  }

  const SAVE_PATH_TO_PANEL = {
    "/api/enquiry/save": "enq",
    "/api/po/save": "po",
    "/api/grn/save": "grn",
    "/api/scnpurch/save": "scnpurch",
    "/api/invpurch/save": "invpurch",
    "/api/quote/save": "quote",
    "/api/mfgpo/save": "mfgpo",
    "/api/dc/save": "dc",
    "/api/invoice-mfg/save": "invoice-mfg",
    "/api/labour-po/save": "labour-po",
    "/api/labour-dc-in/save": "labour-dc-in",
    "/api/labour-dc-out/save": "labour-dc-out",
    "/api/labour-invoice/save": "labour-invoice",
    "/api/subcon-po/save": "subcon-po",
    "/api/subcon-dc-out/save": "subcon-dc-out",
    "/api/subcon-dc-in/save": "subcon-dc-in",
    "/api/subcon-scn/save": "subcon-scn",
    "/api/subcon-invoice/save": "subcon-invoice",
    "/api/cashflow/batch-save": "cashflow-hub",
    "/api/payments/save": "payments",
    "/api/receipts/save": "receipts",
    "/api/bank-trans/save": "bank-trans",
    "/api/iwo/save": "iwo",
    "/api/iwo-return/save": "iwo-return",
    "/api/issue/save": "issue",
    "/api/scngen/save": "scngen",
    "/api/ist/save": "ist",
    "/api/esti/save": "esti",
    "/api/inspection/save": "inspection-random",
    "/api/inspection-inde/save": "inspection-inde",
    "/api/inspection-sc/save": "inspection-sc",
    "/api/inspection-in/save": "inspection-in",
    "/api/packing/save": "packing-hub",
    "/api/spectro/save": "spectro-hub",
    "/api/gauge/save": "gauge-hub",
    "/api/recipe/save": "recipe-hub",
    "/api/scn/save": "scn",
    "/api/plan/save": "plan",
    "/api/capa/save": "capa",
    "/api/schd/save": "schd",
    "/api/attendance/save": "attendance",
    "/api/staff-loan/save": "staff-loan",
    "/api/salary/save": "salary",
    "/api/breakdown/save": "breakdown",
    "/api/calibrate/save": "calibrate",
    "/api/calibrate/report/save": "calibrate",
    "/api/maintenance/schedule/save": "maintain-sch",
    "/api/maintenance/process/save": "maintain-pro",
    "/api/company": "company",
    "/api/users": "users",
    "/api/user-rights": "rights",
    "/api/staff": "staff",
    "/api/shift": "shift",
    "/api/salary-headings": "headings",
    "/api/machine": "machine",
    "/api/customer": "customer",
    "/api/supplier": "supplier",
    "/api/vendor": "vendor",
    "/api/category": "category",
    "/api/item": "item",
    "/api/item/category": "item",
    "/api/item/more-details": "item",
    "/api/bom": "bom",
    "/api/store": "stores",
    "/api/process": "process",
    "/api/expense": "expense",
    "/api/income": "income",
    "/api/bank": "banks",
    "/api/currency": "currency",
    "/api/currency-today": "curr-today",
    "/api/cost-center": "cost",
    "/api/prodn/save": "prodn"
  };

  const MASTER_SAVE_PATHS = new Set([
    "/api/company", "/api/users", "/api/user-rights", "/api/staff", "/api/shift",
    "/api/salary-headings", "/api/machine", "/api/customer", "/api/supplier", "/api/vendor",
    "/api/category", "/api/item", "/api/item/category", "/api/item/more-details",
    "/api/measure", "/api/bom", "/api/store", "/api/process", "/api/expense", "/api/income",
    "/api/bank", "/api/currency", "/api/currency-today", "/api/cost-center",
    "/api/prod-setup/stoppages", "/api/prod-setup/grouping", "/api/company-more",
    "/api/company-eou", "/api/pt-details", "/api/print-info"
  ]);

  const NON_SAVE_PATH_SUFFIXES = [
    "/delete", "/calc", "/calculate", "/batch-process", "/validate-gstin",
    "/generate-json", "/reconcile-2b", "/pdf-preview", "/login", "/logout"
  ];

  let pendingSavePanel = null;

  function isSaveEndpoint(pathname) {
    const p = String(pathname || "").toLowerCase();
    if (!p.startsWith("/api/")) return false;
    if (NON_SAVE_PATH_SUFFIXES.some((s) => p.endsWith(s))) return false;
    if (/^\/api\/(?:[a-z0-9-]+\/)*(?:save|batch-save)$/i.test(p)) return true;
    return MASTER_SAVE_PATHS.has(p);
  }

  function resolveSavePanel(pathname, clickedPanel) {
    const p = String(pathname || "").toLowerCase();
    if (p === "/api/adv-adjust/save") {
      if (clickedPanel && (clickedPanel.id === "cashflow-hub" || clickedPanel.id === "adv-adjust")) {
        return clickedPanel;
      }
      const hub = document.getElementById("cashflow-hub");
      if (hub && !hub.hidden) return hub;
      const adv = document.getElementById("adv-adjust");
      if (adv && !adv.hidden) return adv;
    }
    const mappedId = SAVE_PATH_TO_PANEL[p];
    if (mappedId) {
      const mappedEl = document.getElementById(mappedId);
      if (mappedEl) return mappedEl;
    }
    if (clickedPanel && clickedPanel.isConnected && !clickedPanel.hidden) {
      return clickedPanel;
    }
    return typeof window.erpGetActivePanel === "function" ? window.erpGetActivePanel() : null;
  }

  function installDirtyClearFetchHook() {
    if (window._erpNavDirtyFetchHooked || typeof window.fetch !== "function") return;
    window._erpNavDirtyFetchHooked = true;
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const urlStr = typeof input === "string" ? input : (input && input.url) || "";
      const method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      let pathname = "";
      try {
        pathname = new URL(urlStr, window.location.origin).pathname.toLowerCase();
      } catch {}
      const isSave = method === "POST" && isSaveEndpoint(pathname);
      const clickedPanel = isSave ? pendingSavePanel : null;
      if (isSave) pendingSavePanel = null;

      const resp = await origFetch(input, init);
      if (isSave && resp && resp.ok) {
        const targetPanel = resolveSavePanel(pathname, clickedPanel);
        if (targetPanel) {
          resp.clone().json().then((json) => {
            if (!json || (!json.error && json.ok !== false && !json.confirm && !json.needsConfirm)) {
              if (dirtyPanels.has(targetPanel)) {
                dirtyPanels.delete(targetPanel);
                renderTabStrip();
              }
            }
          }).catch(() => {});
        }
      }
      return resp;
    };
  }

  function bindGlobalEvents() {
    const trigger = document.getElementById("btn-cmd-palette");
    if (trigger) trigger.addEventListener("click", openCmdPalette);
    const closeBtn = document.getElementById("cmd-palette-close");
    if (closeBtn) closeBtn.addEventListener("click", closeCmdPalette);
    const backdrop = document.getElementById("cmd-palette-modal");
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeCmdPalette();
      });
    }
    const input = document.getElementById("cmd-palette-input");
    if (input) {
      input.addEventListener("input", () => {
        activePaletteIdx = 0;
        renderPaletteList();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          activePaletteIdx = (activePaletteIdx + 1) % Math.max(1, paletteItems.length);
          renderPaletteList();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          activePaletteIdx = (activePaletteIdx - 1 + Math.max(1, paletteItems.length)) % Math.max(1, paletteItems.length);
          renderPaletteList();
        } else if (e.key === "Enter" && paletteItems[activePaletteIdx]) {
          e.preventDefault();
          const picked = paletteItems[activePaletteIdx];
          closeCmdPalette();
          picked.run();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeCmdPalette();
        }
      });
    }

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const modal = document.getElementById("cmd-palette-modal");
        if (modal && !modal.hidden) closeCmdPalette();
        else openCmdPalette();
      }
    });

    document.addEventListener("erp:panels-changed", renderTabStrip);

    const tabStrip = document.getElementById("erp-tab-strip");
    if (tabStrip) {
      tabStrip.addEventListener("keydown", (e) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        const tabs = Array.from(tabStrip.querySelectorAll(".erp-tab-btn[role='tab']"));
        if (!tabs.length) return;
        const currentIdx = tabs.indexOf(document.activeElement);
        let nextIdx = currentIdx >= 0 ? currentIdx : 0;
        if (e.key === "ArrowRight") nextIdx = (nextIdx + 1) % tabs.length;
        else if (e.key === "ArrowLeft") nextIdx = (nextIdx - 1 + tabs.length) % tabs.length;
        else if (e.key === "Home") nextIdx = 0;
        else if (e.key === "End") nextIdx = tabs.length - 1;
        e.preventDefault();
        tabs.forEach((t, i) => t.setAttribute("tabindex", i === nextIdx ? "0" : "-1"));
        tabs[nextIdx].focus();
      });
    }

    // Track dirty edits inside active stage screens
    const stage = document.querySelector(".stage");
    if (stage) {
      stage.addEventListener("input", (e) => {
        const panel = e.target.closest("section[id]");
        if (panel && !panel.matches("#main-window, .modal, [role='dialog']")) {
          if (!dirtyPanels.has(panel)) {
            dirtyPanels.add(panel);
            renderTabStrip();
          }
        }
      });
    }

    // Track pending save panel without clearing dirty state until fetch save succeeds
    document.addEventListener("click", (e) => {
      const saveBtn = e.target.closest("button[id$='-save'], button[id$='-btn-save'], #cf-aa-btn-commit");
      if (saveBtn) {
        const panel = saveBtn.closest("section[id]");
        pendingSavePanel = (panel && !panel.matches("#main-window")) ? panel : null;
      } else if (
        e.target.closest("#ask-no, #info-ok") ||
        e.target.id === "ask" ||
        e.target.closest("button[id$='-new'], button[id$='-btn-new'], button[id$='-close'], button[id$='-btn-close'], button[id$='-btn-x'], button[id$='-delete'], button[id$='-btn-delete'], button[id$='-first'], button[id$='-prev'], button[id$='-next'], button[id$='-last'], button[id$='-find']")
      ) {
        pendingSavePanel = null;
      }
      if (e.target.closest("#btn-toggle-dashboard, #dash-btn-close-cockpit")) {
        setTimeout(renderTabStrip, 40);
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const askEl = document.getElementById("ask");
        const infoEl = document.getElementById("info");
        if ((askEl && !askEl.hidden) || (infoEl && !infoEl.hidden)) {
          pendingSavePanel = null;
        }
      }
    });
  }

  window.onErpSessionReady = () => {
    syncSidebarPermissions();
    renderTabStrip();
  };

  function init() {
    installDirtyClearFetchHook();
    buildAccordionSidebar();
    bindGlobalEvents();
    renderTabStrip();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
