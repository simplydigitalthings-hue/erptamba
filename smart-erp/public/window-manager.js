/* Presentation-only stacking for business windows. Never close, reset, save,
 * or move their fields. Only blocking dialogs retain separate modal layers.
 */
(() => {
  function init() {
    const excluded = new Set(["main-window", "login-window", "packing-hub"]);
    const openerAliases = {
      openAuditTrail: "audit-window",
      openTraceability: "traceability-window",
      openUserStatus: "status",
    };
    let panels = [];
    let order = [];
    let pending = false;
    let syncing = false;
    let lastSnapshot = "";
    const wasVisible = new WeakMap();
    const wrapped = new WeakSet();
    const normalize = value => value.replace(/[^a-z0-9]/gi, "").toLowerCase();
    const visible = panel => !panel.hidden && panel.getClientRects().length > 0 &&
      (panel.classList.contains("erp-panel-parked") || getComputedStyle(panel).visibility !== "hidden");

    function applyLayers(forceDispatch = false) {
      order = order.filter(panel => panel.isConnected && visible(panel));
      order.forEach((panel, index) => {
        // Bounded layers: parked panels sit behind active Cockpit (200);
        // active workspace panels stack cleanly at 100+index.
        const layer = panel.classList.contains("erp-panel-parked") ? "1" : String(100 + index);
        if (panel.style.zIndex !== layer ||
            panel.style.getPropertyPriority("z-index") !== "important") {
          panel.style.setProperty("z-index", layer, "important");
        }
      });
      const snapshot = order.map(p => `${p.id}:${p.classList.contains("erp-panel-parked") ? "p" : "a"}`).join("|");
      if (forceDispatch || snapshot !== lastSnapshot) {
        lastSnapshot = snapshot;
        document.dispatchEvent(new CustomEvent("erp:panels-changed", {
          detail: { active: order.at(-1) || null, open: [...order] }
        }));
      }
    }

    function activate(panel) {
      if (typeof panel === "string") panel = document.getElementById(panel);
      if (!panel || !panels.includes(panel) || panel.hidden) return;
      const wasParked = panel.classList.contains("erp-panel-parked");
      if (wasParked) panel.classList.remove("erp-panel-parked");
      if (panel.hasAttribute("aria-hidden")) panel.removeAttribute("aria-hidden");
      if (!visible(panel)) return;
      const cockpit = document.getElementById("dashboard-cockpit");
      if (cockpit && cockpit.classList.contains("is-cockpit-active") &&
          typeof window.toggleDashboard === "function") {
        window.toggleDashboard(false);
      }
      if (order.at(-1) === panel && !wasParked) return;
      order = order.filter(other => other !== panel);
      order.push(panel);
      applyLayers(true);
    }

    function sync() {
      if (syncing) return;
      syncing = true;
      try {
        panels = Array.from(document.querySelectorAll("section[id]")).filter(panel => {
          if (excluded.has(panel.id) || panel.matches(".modal, [role='dialog'], .erp-workspace-modal, .no-layout-override")) return false;
          const parent = panel.parentElement.closest("section[id]");
          return !parent || parent.id === "main-window";
        });
        for (const panel of panels) {
          const shown = visible(panel);
          const newlyShown = shown && !wasVisible.get(panel);
          wasVisible.set(panel, shown);
          if (newlyShown) activate(panel);
        }
        applyLayers(false);
        // Screens opening/closing decide whether the live rates band shows (dashboard.js).
        if (typeof window.erpSyncMetalTicker === "function") window.erpSyncMetalTicker();
      } finally {
        syncing = false;
      }
    }

    function schedule() {
      if (pending || syncing) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; sync(); });
    }

    sync();
    // Existing openers still perform all original work and return the same
    // result. Also activate a window selected again while it is already open.
    for (const name of Object.keys(window).filter(name => /^open[A-Z]/.test(name))) {
      const original = window[name];
      const panel = panels.find(panel => panel.id === openerAliases[name] ||
        normalize(panel.id) === normalize(name.slice(4)));
      if (!panel || typeof original !== "function" || wrapped.has(original)) continue;
      const opener = function (...args) {
        const result = Reflect.apply(original, this, args);
        activate(panel);
        return result;
      };
      wrapped.add(opener);
      window[name] = opener;
    }

    new MutationObserver(records => {
      if (syncing) return;
      if (records.some(record => {
        if (record.type === "attributes") {
          if (!(panels.includes(record.target) || record.target.id === "main-window")) return false;
          if (record.attributeName === "hidden") return true;
          if (record.attributeName === "class") {
            const oldCls = String(record.oldValue || "");
            const hadParked = oldCls.includes("erp-panel-parked");
            const hasParked = record.target.classList.contains("erp-panel-parked");
            return hadParked !== hasParked;
          }
          return false;
        }
        return [...record.addedNodes, ...record.removedNodes].some(node =>
          node.nodeType === 1 && (node.matches("section[id]") ||
            node.querySelector("section[id]")));
      })) schedule();
    }).observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeOldValue: true,
      attributeFilter: ["hidden", "class"],
    });

    function activateFromEvent(event) {
      if (!(event.target instanceof Element) ||
          event.target.closest(".ask, .modal, [role='dialog'], .erp-workspace-modal, .no-layout-override")) return;
      const panel = event.target.closest("section[id]");
      if (panel) activate(panel);
    }
    document.addEventListener("pointerdown", activateFromEvent, true);
    document.addEventListener("focusin", activateFromEvent, true);
    window.erpActivatePanel = activate;
    window.erpGetOpenPanels = () => panels.filter(visible);
    window.erpGetActivePanel = () => order.at(-1) || null;
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else init();
})();
