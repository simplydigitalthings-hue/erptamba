/* Tamba Smart-ERP — Phase 1 Split-Screen Master-Detail Workspace (Direction C: Precision Cockpit)
 * Upgrades #item, #customer, #supplier, and #vendor into a 2-column Split-Screen layout:
 * searchable left rail + clean right detail form, syncing non-destructively with existing <select> lists. */
(function () {
  const MASTER_SPECS = [
    { id: "item", title: "Items", singular: "Item", listSel: "#item-names", catSel: "#item-categories", newBtn: "#item-new" },
    { id: "customer", title: "Customers", singular: "Customer", listSel: "#customer-names", catSel: null, newBtn: "#customer-new" },
    { id: "supplier", title: "Suppliers", singular: "Supplier", listSel: "#supplier-names", catSel: null, newBtn: "#supplier-new" },
    { id: "vendor", title: "Vendors", singular: "Vendor", listSel: "#vendor-names", catSel: null, newBtn: "#vendor-new" }
  ];

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  function enhanceMaster(spec) {
    const section = document.getElementById(spec.id);
    const legacyList = section ? section.querySelector(spec.listSel) : null;
    if (!section || !legacyList || section.dataset.erpMasterSplit === "1") return;
    section.dataset.erpMasterSplit = "1";

    // Identify title/header element so split container sits right beneath it
    const first = section.firstElementChild;
    const isHeader = first && (first.tagName === "HEADER" || /title/i.test(first.className || ""));

    const split = document.createElement("div");
    split.className = "erp-master-split";

    const rail = document.createElement("aside");
    rail.className = "erp-ms-rail";
    rail.setAttribute("aria-label", `${spec.title} list`);
    rail.innerHTML = `
      <div class="erp-ms-rail-head">
        <button type="button" class="pc-btn-primary erp-ms-new" style="flex:1 !important;">+ New ${esc(spec.singular)}</button>
        <span class="erp-ms-count" data-ms-count>0</span>
      </div>
      ${spec.catSel ? `<select class="erp-ms-cat" aria-label="Category filter"></select>` : ""}
      <input type="search" class="erp-ms-search" placeholder="Filter ${esc(spec.title.toLowerCase())}..." autocomplete="off" aria-label="Filter ${esc(spec.title.toLowerCase())}">
      <ul class="erp-ms-items" data-ms-list></ul>
    `;

    const detail = document.createElement("div");
    detail.className = "erp-ms-detail";

    // Move all existing body children (after header) into detail pane — preserves every ID and listener!
    const toMove = [];
    let node = isHeader ? first.nextSibling : section.firstChild;
    while (node) {
      const next = node.nextSibling;
      toMove.push(node);
      node = next;
    }
    toMove.forEach((n) => detail.appendChild(n));

    split.appendChild(rail);
    split.appendChild(detail);
    section.appendChild(split);

    // Visually hide the redundant legacy list container in the right pane while keeping it live in DOM
    const legacyWrap = legacyList.closest(".list-box, .item-list-wrap, .master-list-wrap") || legacyList;
    legacyWrap.classList.add("erp-ms-mirrored-hidden");

    const catLegacy = spec.catSel ? section.querySelector(spec.catSel) : null;
    const catRail = rail.querySelector(".erp-ms-cat");
    const searchInp = rail.querySelector(".erp-ms-search");
    const listUl = rail.querySelector("[data-ms-list]");
    const countEl = rail.querySelector("[data-ms-count]");

    function syncCategories() {
      if (!catLegacy || !catRail) return;
      const opts = Array.from(catLegacy.options || []);
      catRail.innerHTML = opts.map((o, idx) => `<option value="${idx}"${o.selected ? " selected" : ""}>${esc(o.textContent.trim())}</option>`).join("");
    }

    function renderRail() {
      const q = (searchInp.value || "").trim().toLowerCase();
      const opts = Array.from(legacyList.options || []);
      const filtered = opts
        .map((o, idx) => ({ idx, label: o.textContent.trim(), value: o.value, selected: o.selected }))
        .filter((item) => !q || item.label.toLowerCase().includes(q));

      countEl.textContent = `${filtered.length}`;
      if (!filtered.length) {
        listUl.innerHTML = `<li class="erp-ms-empty">No matching ${esc(spec.title.toLowerCase())}.</li>`;
        return;
      }

      listUl.innerHTML = filtered.slice(0, 300).map((item) => `
        <li>
          <button type="button" class="erp-ms-item" data-opt-idx="${item.idx}"${item.selected ? ' aria-current="true"' : ""}>
            <span>${esc(item.label)}</span>
          </button>
        </li>`).join("");

      listUl.querySelectorAll(".erp-ms-item").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.optIdx);
          legacyList.selectedIndex = idx;
          legacyList.dispatchEvent(new Event("change", { bubbles: true }));
          legacyList.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          renderRail();
        });
      });
    }

    rail.querySelector(".erp-ms-new").addEventListener("click", () => {
      const newBtn = section.querySelector(spec.newBtn);
      if (newBtn && !newBtn.disabled) newBtn.click();
    });

    searchInp.addEventListener("input", renderRail);

    let railRaf = 0;
    function scheduleRailRender(withCategories) {
      if (railRaf) return;
      railRaf = requestAnimationFrame(() => {
        railRaf = 0;
        if (withCategories) syncCategories();
        renderRail();
      });
    }

    if (catLegacy && catRail) {
      catRail.addEventListener("change", () => {
        catLegacy.selectedIndex = Number(catRail.value);
        catLegacy.dispatchEvent(new Event("change", { bubbles: true }));
        catLegacy.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      new MutationObserver(() => scheduleRailRender(true)).observe(catLegacy, { childList: true, subtree: true, attributes: true });
      catLegacy.addEventListener("change", () => { syncCategories(); renderRail(); });
    }

    new MutationObserver(() => scheduleRailRender(false)).observe(legacyList, { childList: true, subtree: true, attributes: true });
    legacyList.addEventListener("change", renderRail);

    syncCategories();
    renderRail();

    // Helper for Ctrl+K global record search to open and select a specific master record
    window.erpOpenMasterRecord = window.erpOpenMasterRecord || function (masterId, matchText) {
      const m = MASTER_SPECS.find((x) => x.id === masterId);
      if (!m) return;
      const openMap = { item: "openItem", customer: "openCustomer", supplier: "openSupplier", vendor: "openVendor" };
      const opener = window[openMap[masterId]];
      if (typeof opener === "function") opener();
      setTimeout(() => {
        const sec = document.getElementById(masterId);
        const sel = sec ? sec.querySelector(m.listSel) : null;
        if (!sel || !matchText) return;
        const needle = String(matchText).toLowerCase();
        const idx = Array.from(sel.options).findIndex((o) => o.textContent.toLowerCase().includes(needle));
        if (idx >= 0) {
          sel.selectedIndex = idx;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          sel.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        }
      }, 320);
    };
  }

  function init() {
    MASTER_SPECS.forEach(enhanceMaster);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(init, 100));
  } else {
    setTimeout(init, 100);
  }
})();
