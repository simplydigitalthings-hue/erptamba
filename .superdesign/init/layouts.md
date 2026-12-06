# Layouts — Tamba ERP (vanilla JS SPA, no framework)

App shell lives in `smart-erp/public/index.html` (`#main-window`): top bar `.main-bar` (sidebar toggle, brand, FY pill, Ctrl+K command palette trigger, Dark Theme toggle, Live Dashboard toggle, user pill menu), left `nav.sidebar` (rebuilt at runtime by nav-shell.js as an accordion: filter box, Cockpit/Overview, Quick Pins, Domains), and `main.workspace-main` with `#erp-tab-strip` (open screens as tabs) and `.stage` (dashboard cockpit + module windows). Footer: 'Tamba ERP developed by simplydigitalthings.com'.

### `smart-erp/public/index.html` (lines 124-191)

```html
  <section id="main-window" class="main-window" hidden>
    <header class="main-bar" role="banner">
      <div class="main-bar-left">
        <button id="chevron" type="button" class="chevron" aria-expanded="true" aria-label="Toggle Navigation Sidebar" title="Toggle Navigation Sidebar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
            <line x1="9" y1="3" x2="9" y2="21"></line>
            <polyline points="15 9 12 12 15 15"></polyline>
          </svg>
        </button>
        <span class="app-brand">Tamba <span>ERP</span></span>
        <span id="topbar-fy-pill" class="topbar-fy-pill" hidden></span>
      </div>
      <button id="btn-cmd-palette" type="button" class="cmd-palette-trigger" title="Quick Jump to Any Screen (Ctrl+K)">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <span class="cmd-palette-placeholder">Jump to screen or task...</span>
        <kbd class="cmd-kbd">Ctrl+K</kbd>
      </button>
      <div class="main-bar-right">
        <button id="btn-toggle-theme" type="button" class="theme-toggle-btn" title="Switch between Dark and Light theme"><svg class="icon-svg icon-moon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg><span class="theme-label">Dark Theme</span></button>
        <button id="btn-toggle-dashboard" type="button" class="theme-toggle-btn is-active" aria-pressed="true" title="Toggle Operations Dashboard">Live Dashboard</button>
        <div id="topbar-user-menu-wrap" class="topbar-user-menu-wrap" hidden>
          <button id="topbar-user-pill" type="button" class="topbar-user-pill" aria-haspopup="menu" aria-expanded="false" hidden>
            <span id="topbar-user-name"></span>
            <span id="topbar-user-meta" class="topbar-user-meta"></span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div id="topbar-user-menu" class="topbar-user-menu" role="menu" hidden>
            <button id="topbar-btn-guide" type="button" role="menuitem" class="theme-toggle-btn" title="Open Beginner's User Guide &amp; Knowledge Base" onclick="if(window.openUserGuide) window.openUserGuide();">User Guide</button>
            <button id="exit" type="button" role="menuitem" class="exit">Exit / Log Out</button>
          </div>
        </div>
      </div>
    </header>
    <div class="workspace">
      <nav class="sidebar" role="navigation" aria-label="Main menu">
        <button type="button" data-menu="master">Master</button>
        <button type="button" data-menu="production">Production</button>
        <button type="button" data-menu="planning">Planning</button>
        <button type="button" data-menu="inventory">Inventory</button>
        <button type="button" data-menu="purchase">Purchase</button>
        <button type="button" data-menu="sales">Sales / Labour</button>
        <button type="button" data-menu="contract">Sub Contract</button>
        <button type="button" data-menu="cash">Cash Flow</button>
        <button type="button" data-menu="hr">Human Resource</button>
        <button type="button" data-menu="maintenance">Maintenance</button>
        <button type="button" data-menu="inspection">Inspection</button>
        <button type="button" data-menu="utilities">Utilities</button>
        <button type="button" data-menu="guide" id="btn-menu-guide">User Guide</button>
        <p id="who" class="who sr-only"></p>
      </nav>
      <div id="sidebar-scrim" class="sidebar-scrim" hidden></div>
      <main class="workspace-main" role="main">
        <div id="erp-tab-strip" class="erp-tab-strip" role="tablist" aria-label="Open screens"></div>
        <div class="stage">
        <!-- Live Operations Dashboard Cockpit -->
        <div id="dashboard-cockpit" class="dashboard-cockpit is-cockpit-active">
          <!-- Multi-Role & Date Filter Toolbar (Populated by dashboard.js) -->
          <div id="dash-toolbar-container"></div>

          <!-- Dynamic Role-Tailored Cockpit Body (Populated by dashboard.js) -->
          <div id="dash-dynamic-content">
            <div class="dash-loading-placeholder">
              Loading enterprise cockpit...
            </div>
          </div>
        </div>

```

### `smart-erp/public/workspace-layout.css`

```css
/* Screen-only workspace geometry. Printing and compact dialogs keep their own
   layouts. Field and table order is unchanged. */
@layer layout {
@media screen {
  /* Outrank the legacy theme's multiple ID exclusions, including dark mode.
     overflow:hidden allows scripted scrollTop but blocks wheel/touch scrolling. */
  :is(#main-window, body) section.erp-workspace-window:not(#login-window):not(#main-window):not(#closed) {
    position: fixed !important;
    left: var(--erp-workspace-left) !important;
    top: var(--erp-workspace-top) !important;
    right: auto !important;
    bottom: auto !important;
    width: var(--erp-workspace-width) !important;
    height: var(--erp-workspace-height) !important;
    min-width: 0 !important;
    min-height: 0 !important;
    max-width: none !important;
    max-height: none !important;
    margin: 0 !important;
    transform: none !important;
    padding: 12px !important;
    border-radius: 8px !important;
    overflow-x: hidden !important;
    overflow-y: auto !important;
    scrollbar-gutter: stable;
    flex-direction: column !important;
    gap: 8px;
    scroll-padding: 16px 12px 90px;
    overflow-wrap: anywhere;
  }
  :is(#main-window, body) section.erp-workspace-window:not([hidden]):not([style*="display: none"]):not([style*="display:none"]) {
    display: flex !important;
  }
  .erp-workspace-window > * {
    min-width: 0;
    max-width: 100%;
    flex-shrink: 0;
  }
  .erp-workspace-window div {
    min-width: 0 !important;
    max-width: 100% !important;
  }
  .erp-workspace-window .erp-flex-row {
    flex-wrap: wrap !important;
    min-width: 0 !important;
  }
  .erp-flex-row > * { min-width: 0 !important; max-width: 100%; }
  .erp-workspace-window button {
    max-width: 100% !important;
    white-space: normal !important;
    overflow-wrap: anywhere;
    height: auto !important;
    min-height: 30px;
  }
  .erp-workspace-window .erp-single-grid {
    grid-template-columns: minmax(0, 1fr) !important;
  }
  .erp-workspace-window :is(fieldset, label, [class$="-head"], [class$="-top"],
    [class$="-body"], [class$="-panel"], [class$="-panels"]) {
    min-width: 0 !important;
    min-inline-size: 0 !important;
    max-width: 100%;
  }
  .erp-workspace-window :is(label, legend, .hint, .optional) {
    white-space: normal !important;
    overflow-wrap: anywhere;
  }
  .erp-workspace-window :is(input, select, textarea) {
    min-width: 0 !important;
    max-width: 100% !important;
    box-sizing: border-box !important;
  }
  :is(#main-window, body) .erp-workspace-window .erp-panel-grid {
    grid-template-columns: repeat(var(--erp-panel-columns, 2), minmax(0, 1fr)) !important;
    min-width: 0 !important;
  }
  .erp-panel-grid > * { min-width: 0 !important; max-width: 100%; }
  .erp-workspace-window > :is(h1, h2, [class$="-title"], [class$="-titlebar"]) {
    flex: 0 0 auto !important;
    max-width: 100%;
    height: auto !important;
    min-height: 32px;
  }
  :is(#main-window, body) .erp-workspace-window > .erp-form-frame {
    display: flex !important;
    flex-direction: column !important;
    flex: 1 0 auto !important;
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    max-width: none !important;
    max-height: none !important;
    overflow: visible !important;
  }
  .erp-workspace-window .erp-form-body {
    min-width: 0 !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    flex-shrink: 0 !important;
  }
  :is(#main-window, body) .erp-workspace-window .erp-table-scroll {
    flex: 1 0 180px !important;
    min-width: 0 !important;
    width: 100% !important;
    max-width: 100% !important;
    min-height: 180px !important;
    height: auto !important;
    max-height: none !important;
    overflow: auto !important;
    overscroll-behavior: contain;
  }
  :is(#main-window, body) .erp-workspace-window table.erp-data-table {
    width: 100% !important;
    min-width: var(--erp-table-min-width, 720px) !important;
    max-width: none !important;
  }
  .erp-data-table :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea) {
    width: 100% !important;
    min-width: 56px !important;
    max-width: 100% !important;
  }
  .erp-workspace-window :is([class*="actions"], .issue-cmds, .issue-move, .issue-end,
    .issue-search-row, .enq-pair, .invmfg-bottom) {
    min-width: 0 !important;
    max-width: 100%;
    height: auto !important;
    flex-wrap: wrap !important;
  }
  :is(#main-window, body) .erp-workspace-window .erp-window-actions {
    display: flex !important;
    flex: 0 0 auto !important;
    flex-wrap: wrap !important;
    position: sticky !important;
    bottom: 0 !important;
    z-index: var(--z-sticky-footer, 220) !important;
    width: 100% !important;
    height: auto !important;
    min-height: 44px;
    margin: auto 0 0 !important;
    padding: 8px 0 4px !important;
    gap: 8px !important;
    background: var(--bg-surface) !important;
    border-top: 1px solid var(--border-color, #e2e8f0) !important;
  }
  .erp-workspace-window .name-list {
    margin-bottom: 6px;
  }
  .erp-workspace-window :is(.issue-cmds, .issue-move, .issue-end) {
    display: flex !important;
    gap: 6px !important;
  }
  .erp-workspace-window > .users-grid {
    flex: 1 0 auto !important;
    align-items: stretch;
  }
  .erp-workspace-window .user-list-wrap {
    display: flex;
    flex-direction: column;
    min-height: 180px;
  }
  .erp-workspace-window .user-list-wrap select {
    flex: 1 0 180px;
    height: auto !important;
  }
  #audit-window.erp-workspace-window::before,
  #traceability-window.erp-workspace-window::before,
  #gst-reports.erp-workspace-window::before { display: none !important; }

  /* Populated reconciliation rows need room for both follow-up text and the
     action. Let the table scroll, never compress an action into single letters. */
  #gst-reports table.erp-data-table:has(.gst-btn-copy-notice) {
    table-layout: auto !important;
    min-width: 1120px !important;
  }
  #gst-reports td:has(.gst-btn-copy-notice) { min-width: 320px !important; }
  #gst-reports td:has(.gst-btn-copy-notice) > div {
    flex-wrap: nowrap !important;
    gap: 12px !important;
  }
  #gst-reports td:has(.gst-btn-copy-notice) > div > span {
    min-width: 160px !important;
    white-space: normal !important;
    overflow-wrap: normal !important;
  }
  #gst-reports .gst-btn-copy-notice {
    flex: 0 0 auto !important;
    min-width: 104px !important;
    white-space: nowrap !important;
    overflow-wrap: normal !important;
    word-break: normal !important;
    font-size: 12px !important;
  }

  .erp-medium :is(#main-window, body) .erp-workspace-window .erp-panel-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  }
  .erp-medium :is(#main-window, body) .erp-workspace-window .erp-field-row {
    grid-template-columns: repeat(var(--erp-panel-columns, 2), minmax(0, 1fr)) !important;
  }
  .erp-compact :is(#main-window, body) .erp-workspace-window .erp-panel-grid,
  .erp-compact :is(#main-window, body) .erp-workspace-window .erp-field-row {
    grid-template-columns: minmax(0, 1fr) !important;
  }
  .erp-compact .erp-workspace-window .erp-field-row > * {
    grid-column: auto !important;
    min-width: 0 !important;
    max-width: 100% !important;
  }
  .erp-compact :is(#main-window, body) .erp-workspace-window .erp-window-actions {
    position: static !important;
  }
  .erp-compact .erp-workspace-window .action-gap { display: none; }
  .erp-narrow .erp-workspace-window :is(.enq-pair, .issue-search, .issue-search-row) {
    display: flex !important;
    flex-wrap: wrap !important;
    width: 100% !important;
    min-width: 0 !important;
  }
  .erp-narrow .erp-workspace-window .enq-pair > input {
    flex: 1 1 72px !important;
    width: 0 !important;
  }
  .erp-narrow .erp-workspace-window button { min-height: 36px !important; }
  .erp-narrow .erp-workspace-window :is(input, select):not([type="checkbox"]):not([type="radio"]):not([type="hidden"]) {
    min-height: 32px;
  }
  .erp-narrow .erp-workspace-window .erp-window-actions button { flex: 0 1 auto; }
}
}

/* In CSS Cascade Level 5, @layer legacy !important has highest precedence
   over @layer components !important (since legacy is first in styles.css). */
@layer legacy {
@media screen and (max-width: 1024px) {
  .main-window .workspace { position: relative; min-width: 0; }
  :is(#main-window, body) section.erp-workspace-window[data-wizard-ready="true"] {
    overflow-x: hidden !important;
    overflow-y: auto !important;
  }
  :is(#main-window, body) section.erp-workspace-window[data-wizard-ready="true"] .erp-window-actions {
    position: sticky !important;
    bottom: 0 !important;
    z-index: var(--z-sticky-footer, 220) !important;
    background: var(--bg-surface) !important;
  }
  :is(#main-window, body) .erp-workspace-window .erp-table-scroll,
  :is(#main-window, body) section[data-wizard-ready="true"] .erp-table-scroll {
    overflow-x: auto !important;
    overflow-y: auto !important;
    max-width: 100% !important;
  }
  .main-window .sidebar {
    position: fixed !important;
    top: 52px !important;
    left: 0 !important;
    bottom: 0 !important;
    width: min(280px, 85vw) !important;
    min-width: min(280px, 85vw) !important;
    max-width: min(280px, 85vw) !important;
    z-index: var(--z-sidebar-drawer, 1000) !important;
    box-shadow: var(--shadow-overlay, 0 12px 32px rgba(20, 34, 31, 0.18)) !important;
  }
}

@media screen and (max-width: 1024px), (pointer: coarse) {
  .chevron,
  .erp-tab-btn,
  .erp-tab-close,
  .nav-cockpit-btn,
  .nav-domain-btn,
  .nav-sub-btn,
  .nav-pin-btn,
  .erp-row-del,
  .erp-wiz-step-btn,
  .erp-reg-close-btn,
  .erp-window-actions button,
  .erp-wiz-tool-btn,
  .erp-wiz-browse,
  .erp-wiz-jump-items,
  .erp-more-actions-btn,
  .invmfg-close-btn,
  .scnpurch-close-btn,
  .window-close-btn-top,
  .mfgpo-close-btn,
  .grn-close-btn,
  .cf-tab-btn,
  .cf-btn,
  .invmfg-toolbar button,
  #topbar-user-pill,
  .topbar-user-menu > button,
  #btn-toggle-theme,
  #btn-toggle-dashboard,
  #btn-cmd-palette {
    min-height: 44px !important;
    height: auto !important;
  }
  .chevron,
  .erp-tab-close,
  .nav-pin-btn,
  .erp-row-del,
  .erp-reg-close-btn,
  .invmfg-close-btn,
  .scnpurch-close-btn,
  .window-close-btn-top,
  .mfgpo-close-btn,
  .grn-close-btn {
    min-width: 44px !important;
  }
  .sidebar button.nav-pin-btn {
    opacity: 1 !important;
  }
}

@media screen and (max-width: 640px) {
  .erp-tab-strip {
    scrollbar-width: thin;
  }
  .erp-window-actions .erp-btn-primary {
    width: 100%;
    justify-content: center;
  }
}
}
```

### `smart-erp/public/nav-shell.js` (lines 363-860)

```js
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
      <div class="nav-section-caption">Quick Pins</div>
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
```
