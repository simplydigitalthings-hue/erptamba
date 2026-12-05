/* Maximize business forms without moving fields or changing their behavior. */
(() => {
  function init() {
    const stage = document.querySelector(".stage");
    if (!stage) return;
    const excluded = new Set(["main-window", "login-window"]);
    const gridsSeen = new WeakSet();
    const tablesSeen = new WeakSet();
    let pending = false;
    let mobile = false;
    let desktopSidebarHidden = false;

    function tracks(value) {
      const repeat = value.match(/^repeat\(\s*(\d+)\s*,/);
      if (repeat) return Number(repeat[1]);
      let depth = 0;
      let count = 0;
      let token = false;
      for (const char of value) {
        if (char === "(" || char === "[") depth++;
        if (char === ")" || char === "]") depth--;
        if (/\s/.test(char) && depth === 0) token = false;
        else if (!token) { count++; token = true; }
      }
      return count;
    }

    function enhance(panel) {
      panel.classList.add("erp-workspace-window");
      for (const child of panel.children) {
        if (Array.from(child.classList).some(name => name.endsWith("-card"))) {
          child.classList.add("erp-form-frame");
        }
      }
      for (const el of panel.querySelectorAll("div, fieldset, label")) {
        if (gridsSeen.has(el) || el.closest("table, .modal, .ask, [role='dialog'], .erp-workspace-modal, .no-layout-override")) continue;
        gridsSeen.add(el);
        const style = getComputedStyle(el);
        if (Array.from(el.classList).some(name => name.endsWith("-body"))) {
          el.classList.add("erp-form-body");
        }
        if (style.display === "flex" && style.flexDirection === "row") {
          el.classList.add("erp-flex-row");
        }
        if (style.display !== "grid" || style.gridTemplateColumns === "none") continue;
        if (el.matches("label:has(> input[type='checkbox']), label:has(> input[type='radio'])")) continue;
        if (el.matches("#att-holiday-list, .no-layout-override, .att-top-frames, .att-top-frames *, .sal-layout-grid, .sal-layout-grid *, .loan-layout-grid, .loan-layout-grid *, .no-layout-override *")) continue;
        if (el.closest(".no-layout-override, #att-holiday-list, .att-top-frames, .sal-layout-grid, .loan-layout-grid")) continue;
        const fieldRow = el.tagName === "LABEL" ||
          /(?:^|[-\s])(line|row|field|split|name)(?:$|[-\s])/.test(el.className);
        if (/(actions|cmds|move|end)/.test(el.className)) continue;
        const count = Math.max(1, Math.min(6, tracks(style.gridTemplateColumns)));
        el.classList.add(count === 1 ? "erp-single-grid" :
          fieldRow ? "erp-field-row" : "erp-panel-grid");
        el.style.setProperty("--erp-panel-columns",
          String(count));
      }
      for (const wrap of panel.querySelectorAll(
        ".issue-grid, [class$='-grid-wrap'], [class$='-table-wrap']")) {
        if (!wrap.closest(".modal, .ask, [role='dialog'], .erp-workspace-modal, .no-layout-override")) wrap.classList.add("erp-table-scroll");
      }
      for (const table of panel.querySelectorAll("table")) {
        if (tablesSeen.has(table) || table.closest(".modal, .ask, [role='dialog'], .erp-workspace-modal, .no-layout-override, td, th")) continue;
        tablesSeen.add(table);
        table.classList.add("erp-data-table");
        const row = table.querySelector("thead tr") || table.rows[0];
        const columns = row ? Array.from(row.cells).reduce((n, cell) => n + cell.colSpan, 0) : 6;
        table.style.setProperty("--erp-table-min-width", `${Math.max(480, columns * 88)}px`);
        if (!table.closest(".erp-table-scroll")) {
          const parent = table.parentElement;
          const style = getComputedStyle(parent);
          if (parent !== panel && /(auto|scroll)/.test(style.overflowX + style.overflowY)) {
            parent.classList.add("erp-table-scroll");
          } else {
            const wrap = document.createElement("div");
            wrap.className = "erp-table-scroll";
            table.before(wrap);
            wrap.append(table);
          }
        }
      }
      for (const actions of panel.querySelectorAll(
        ".actions, [class$='-actions'], .invmfg-bottom, .status-modal-footer, .grn-toolbar, .quote-bottom-bar, .dc-footer, .invmfg-footer")) {
        if (actions.parentElement === panel ||
            actions.parentElement.matches(".erp-form-frame") ||
            actions.matches(".invmfg-bottom, .status-modal-footer, .grn-toolbar, .quote-bottom-bar, .dc-footer, .invmfg-footer")) {
          actions.classList.add("erp-window-actions");
        }
      }
    }

    function discover() {
      for (const panel of document.querySelectorAll("section[id]")) {
        if (excluded.has(panel.id) || panel.matches(".modal, [role='dialog'], .erp-workspace-modal, .no-layout-override")) continue;
        const parent = panel.parentElement.closest("section[id]");
        if (!parent || parent.id === "main-window") enhance(panel);
      }
    }

    function syncSidebarState() {
      const sidebar = document.querySelector(".sidebar");
      const chevron = document.getElementById("chevron");
      const scrim = document.getElementById("sidebar-scrim");
      const mainWin = document.getElementById("main-window");
      const isDrawerMode = window.innerWidth <= 1024;
      const isOpen = Boolean(sidebar && !sidebar.hidden && mainWin && !mainWin.hidden);
      if (chevron) {
        chevron.setAttribute("aria-expanded", String(Boolean(sidebar && !sidebar.hidden)));
      }
      if (scrim) {
        scrim.hidden = !(isDrawerMode && isOpen);
      }
    }
    window.erpSyncSidebarState = syncSidebarState;

    function resize() {
      const sidebar = document.querySelector(".sidebar");
      const nextMobile = window.innerWidth <= 1024;
      if (sidebar && nextMobile !== mobile) {
        if (nextMobile) {
          desktopSidebarHidden = sidebar.hidden;
          sidebar.hidden = true;
        } else sidebar.hidden = desktopSidebarHidden;
        mobile = nextMobile;
      }
      syncSidebarState();
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const root = document.documentElement;
      const geometry = {
        left: rect.left + 8, top: rect.top + 8,
        width: Math.max(0, rect.width - 16), height: Math.max(0, rect.height - 16),
      };
      for (const [key, value] of Object.entries(geometry)) {
        root.style.setProperty(`--erp-workspace-${key}`, `${value}px`);
      }
      root.classList.toggle("erp-medium", geometry.width < 1100);
      root.classList.toggle("erp-compact", geometry.width < 740);
      root.classList.toggle("erp-narrow", geometry.width < 440);
    }

    function schedule() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; discover(); resize(); });
    }
    discover();
    new ResizeObserver(resize).observe(stage);
    new MutationObserver(records => {
      if (records.some(record => record.type === "childList" &&
          Array.from(record.addedNodes).some(node =>
            node.nodeType === 1 &&
            !node.closest?.("#erp-tab-strip, .topbar, .sidebar, .erp-toast-container") &&
            (node.matches?.("section[id], table") || node.querySelector?.("section[id], table"))
          ))) schedule();
    }).observe(stage, { subtree: true, childList: true });
    window.addEventListener("resize", resize);
    const scrimEl = document.getElementById("sidebar-scrim");
    if (scrimEl) {
      scrimEl.addEventListener("click", () => {
        const sidebar = document.querySelector(".sidebar");
        if (sidebar) sidebar.hidden = true;
        syncSidebarState();
      });
    }
    document.addEventListener("click", event => {
      if (window.innerWidth > 1024) return;
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest("#popup button")) {
        // Let the full native click dispatch finish, including the menu's own
        // target handler, which clears and hides the popup.
        setTimeout(() => {
          if (document.querySelector("#popup")?.hidden) {
            const sidebar = document.querySelector(".sidebar");
            if (sidebar) sidebar.hidden = true;
            syncSidebarState();
          }
        }, 0);
        return;
      }
      if (target.closest(".nav-sub-btn, .nav-fav-item, .nav-cockpit-btn, button[data-menu='cash'], button[data-menu='guide']")) {
        setTimeout(() => {
          const sidebar = document.querySelector(".sidebar");
          if (sidebar && window.innerWidth <= 1024) {
            sidebar.hidden = true;
            syncSidebarState();
          }
        }, 0);
      }
    }, true);
    resize();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else init();
})();
