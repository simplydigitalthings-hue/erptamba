/* Tamba Smart-ERP — Phase 1 List-First Transaction Shell + Safe Edit Guard (Direction C: Precision Cockpit)
 * Wraps the 6 core transactions (#enq, #po, #grn, #quote, #dc, #invoice-mfg) with a live Register List view
 * powered by GET /api/doc-register, clean Detail view transitions, and Safe Edit Protection so saved/linked
 * records cannot be accidentally overwritten. */
(function () {
  function findByClick(inpSel, btnSel) {
    return (val) => {
      const inp = document.querySelector(inpSel);
      const btn = document.querySelector(btnSel);
      if (!inp || !btn) return;
      inp.value = val;
      btn.disabled = false;
      btn.click();
    };
  }

  function findByEnter(inpSel) {
    return (val) => {
      const inp = document.querySelector(inpSel);
      if (!inp) return;
      inp.value = val;
      inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    };
  }

  const INSPECTOR_SECTIONS = new Set(["enq", "po", "grn", "scnpurch", "invpurch", "quote", "mfgpo", "dc", "invoice-mfg"]);

  const TX_SPECS = {
    enq: {
      sectionId: "enq",
      docType: "enq",
      domain: "Purchasing",
      title: "Purchase Enquiries",
      singular: "Enquiry",
      openFns: ["openEnq"],
      carryFns: [],
      newBtn: "#enq-new",
      modifyBtn: "#enq-modify",
      docNumFields: ["#enq-prefix", "#enq-no"],
      titleSel: ".enq-title",
      findAction: findByEnter("#enq-find"),
      docNoRead: () => ((valOf("#enq-prefix") + valOf("#enq-no")).trim() || "New Enquiry")
    },
    po: {
      sectionId: "po",
      docType: "po",
      domain: "Purchasing",
      title: "Purchase Orders",
      singular: "Purchase Order",
      openFns: ["openPo", "openPO"],
      carryFns: ["openPoFromEnquiry"],
      newBtn: "#po-new",
      modifyBtn: "#po-modify",
      docNumFields: ["#po-prefix", "#po-no"],
      titleSel: ".po-title",
      findAction: findByEnter("#po-find"),
      docNoRead: () => ((valOf("#po-prefix") + valOf("#po-no")).trim() || "New PO")
    },
    grn: {
      sectionId: "grn",
      docType: "grn",
      domain: "Purchasing",
      title: "Goods Received Notes",
      singular: "GRN",
      openFns: ["openGrn"],
      carryFns: ["openGrnFromPo"],
      newBtn: "#grn-btn-new",
      modifyBtn: "#grn-btn-modify",
      docNumFields: ["#grn-purch-id"],
      titleSel: ".grn-titlebar",
      findAction: findByClick("#grn-search-id", "#grn-btn-search"),
      docNoRead: () => (valOf("#grn-purch-id") ? `GRN #${valOf("#grn-purch-id")}` : "New GRN")
    },
    scnpurch: {
      sectionId: "scnpurch",
      docType: "scnpurch",
      domain: "Purchasing",
      title: "Material Inspection & Acceptance (SCN)",
      singular: "Inspection / SCN",
      openFns: ["openScnPurch"],
      carryFns: ["openScnPurchFromGrn"],
      newBtn: "#scnpurch-btn-new",
      modifyBtn: "#scnpurch-btn-modify",
      docNumFields: ["#scnpurch-id"],
      titleSel: ".scnpurch-titlebar",
      findAction: findByClick("#scnpurch-search-id", "#scnpurch-btn-search"),
      docNoRead: () => (valOf("#scnpurch-id") ? `SCN #${valOf("#scnpurch-id")}` : "New SCN")
    },
    invpurch: {
      sectionId: "invpurch",
      docType: "invpurch",
      domain: "Purchasing",
      title: "Purchase Bills (Invoice Inwards)",
      singular: "Purchase Bill",
      openFns: ["openInvPurch"],
      carryFns: [],
      newBtn: "#invpurch-btn-new",
      modifyBtn: "#invpurch-btn-modify",
      docNumFields: [],
      titleSel: ".invpurch-titlebar",
      findAction: findByClick("#invpurch-search-no", "#invpurch-btn-search"),
      docNoRead: () => (valOf("#invpurch-no") || "New Purchase Bill")
    },
    quote: {
      sectionId: "quote",
      docType: "quote",
      domain: "Sales",
      title: "Quotations",
      singular: "Quotation",
      openFns: ["openQuote"],
      carryFns: [],
      newBtn: "#quote-btn-new",
      modifyBtn: "#quote-btn-modify",
      docNumFields: ["#quote-prefix", "#quote-no"],
      titleSel: ".quote-titlebar",
      findAction: findByClick("#quote-search-input", "#quote-btn-find"),
      docNoRead: () => ((valOf("#quote-prefix") + valOf("#quote-no")).trim() || "New Quote")
    },
    mfgpo: {
      sectionId: "mfgpo",
      docType: "mfgpo",
      domain: "Sales",
      title: "Customer Purchase Orders",
      singular: "Customer PO",
      openFns: ["openMfgPO", "openMfgPo"],
      carryFns: ["openMfgPoFromQuote"],
      newBtn: "#mfgpo-btn-new",
      modifyBtn: "#mfgpo-btn-modify",
      docNumFields: [],
      titleSel: ".mfgpo-titlebar",
      findAction: findByClick("#mfgpo-search-no", "#mfgpo-btn-find"),
      docNoRead: () => (valOf("#mfgpo-no") || "New Customer PO")
    },
    dc: {
      sectionId: "dc",
      docType: "dc",
      domain: "Sales",
      title: "Delivery Challans",
      singular: "Delivery Challan",
      openFns: ["openDC", "openDc"],
      carryFns: ["openDcFromMfgPo"],
      newBtn: "#dc-btn-new",
      modifyBtn: "#dc-btn-modify",
      docNumFields: ["#dc-no"],
      titleSel: ".dc-titlebar",
      findAction: findByClick("#dc-search-input", "#dc-btn-find"),
      docNoRead: () => (valOf("#dc-no") || "New DC")
    },
    "invoice-mfg": {
      sectionId: "invoice-mfg",
      docType: "invmfg",
      domain: "Sales",
      title: "Sales Invoices",
      singular: "Sales Invoice",
      openFns: ["openInvoiceMfg"],
      carryFns: ["openInvoiceMfgFromDc"],
      newBtn: "#invmfg-btn-new",
      modifyBtn: null,
      docNumFields: ["#invmfg-no"],
      titleSel: ".invmfg-titlebar",
      findAction: findByClick("#invmfg-search-no", "#invmfg-btn-find"),
      docNoRead: () => (valOf("#invmfg-no") || "New Invoice")
    },
    "labour-po": {
      sectionId: "labour-po",
      docType: "labour-po",
      domain: "Labour",
      title: "Labour Work Orders",
      singular: "Labour PO",
      openFns: ["openLabourPO"],
      carryFns: [],
      newBtn: "#labpo-btn-new",
      modifyBtn: "#labpo-btn-modify",
      docNumFields: [],
      titleSel: ".mfgpo-titlebar",
      findAction: findByClick("#labpo-search-no", "#labpo-btn-find"),
      docNoRead: () => (valOf("#labpo-no") || "New Labour PO")
    },
    "labour-dc-in": {
      sectionId: "labour-dc-in",
      docType: "labour-dc-in",
      domain: "Labour",
      title: "Labour DC Inwards",
      singular: "Labour DC In",
      openFns: ["openLabourDCIn"],
      carryFns: [],
      newBtn: "#dcin-btn-new",
      modifyBtn: "#dcin-btn-modify",
      docNumFields: [],
      titleSel: ".mfgpo-titlebar",
      findAction: findByClick("#dcin-search-no", "#dcin-btn-find"),
      docNoRead: () => (valOf("#dcin-dcno") || "New Labour DC In")
    },
    "labour-dc-out": {
      sectionId: "labour-dc-out",
      docType: "labour-dc-out",
      domain: "Labour",
      title: "Labour DC Outwards",
      singular: "Labour DC Out",
      openFns: ["openLabourDCOut"],
      carryFns: [],
      newBtn: "#dcout-btn-new",
      modifyBtn: "#dcout-btn-modify",
      docNumFields: ["#dcout-dcno"],
      titleSel: ".mfgpo-titlebar",
      findAction: findByClick("#dcout-search-no", "#dcout-btn-find"),
      docNoRead: () => (valOf("#dcout-dcno") || "New Labour DC Out")
    },
    "labour-invoice": {
      sectionId: "labour-invoice",
      docType: "labour-invoice",
      domain: "Labour",
      title: "Labour Invoices",
      singular: "Labour Invoice",
      openFns: ["openLabourInvoice"],
      carryFns: [],
      newBtn: "#invlab-btn-new",
      modifyBtn: null,
      docNumFields: ["#invlab-no"],
      titleSel: ".invmfg-titlebar",
      findAction: findByClick("#invlab-search-no", "#invlab-btn-find"),
      docNoRead: () => (valOf("#invlab-no") || "New Labour Invoice")
    },
    "subcon-po": {
      sectionId: "subcon-po",
      docType: "subcon-po",
      domain: "Subcontract",
      title: "Subcontract Purchase Orders",
      singular: "Subcon PO",
      openFns: ["openSubconPO"],
      carryFns: [],
      newBtn: "#subconpo-btn-new",
      modifyBtn: "#subconpo-btn-modify",
      docNumFields: ["#subconpo-prefix", "#subconpo-no"],
      titleSel: ".mfgpo-titlebar",
      findAction: findByClick("#subconpo-search-no", "#subconpo-btn-find"),
      docNoRead: () => ((valOf("#subconpo-prefix") + valOf("#subconpo-no")).trim() || "New Subcon PO")
    },
    "subcon-dc-out": {
      sectionId: "subcon-dc-out",
      docType: "subcon-dc-out",
      domain: "Subcontract",
      title: "Subcontract DC Outwards",
      singular: "Subcon DC Out",
      openFns: ["openSubconDcOut"],
      carryFns: [],
      newBtn: "#subcondcout-btn-new",
      modifyBtn: "#subcondcout-btn-modify",
      docNumFields: ["#subcondcout-dcno"],
      titleSel: ".mfgpo-titlebar",
      findAction: findByEnter("#subcondcout-search-dcno"),
      docNoRead: () => (valOf("#subcondcout-dcno") || "New Subcon DC Out")
    },
    "subcon-dc-in": {
      sectionId: "subcon-dc-in",
      docType: "subcon-dc-in",
      domain: "Subcontract",
      title: "Subcontract DC Inwards",
      singular: "Subcon DC In",
      openFns: ["openSubconDcIn"],
      carryFns: [],
      newBtn: "#subcondcin-btn-new",
      modifyBtn: "#subcondcin-btn-modify",
      docNumFields: [],
      titleSel: ".mfgpo-titlebar",
      findAction: (val) => {
        const inp = document.querySelector("#subcondcin-go-id, #subcondcin-search-grn");
        const btn = document.querySelector("#subcondcin-btn-go");
        if (inp && btn) { inp.value = val; btn.click(); return; }
        if (typeof window.openSubconDcIn === "function") {
          window._erpCarryForwardActive = true;
          window.openSubconDcIn(Number(val) || val);
        }
      },
      docNoRead: () => (valOf("#subcondcin-dcid") ? `SC-IN #${valOf("#subcondcin-dcid")}` : "New Subcon DC In")
    },
    "subcon-scn": {
      sectionId: "subcon-scn",
      docType: "subcon-scn",
      domain: "Subcontract",
      title: "Subcontract Inspection & SCN",
      singular: "Subcon SCN",
      openFns: ["openSubconScn"],
      carryFns: [],
      newBtn: "#subcon-scn-btn-new",
      modifyBtn: "#subcon-scn-btn-modify",
      docNumFields: ["#subcon-scn-id"],
      titleSel: ".scnpurch-titlebar",
      findAction: findByClick("#subcon-scn-search-id", "#subcon-scn-btn-search"),
      docNoRead: () => (valOf("#subcon-scn-id") ? `SC-SCN #${valOf("#subcon-scn-id")}` : "New Subcon SCN")
    },
    "subcon-invoice": {
      sectionId: "subcon-invoice",
      docType: "subcon-invoice",
      domain: "Subcontract",
      title: "Subcontract Invoices",
      singular: "Subcon Invoice",
      openFns: ["openSubconInvoice"],
      carryFns: [],
      newBtn: "#subcon-inv-btn-new",
      modifyBtn: null,
      docNumFields: [],
      titleSel: ".invmfg-titlebar",
      findAction: findByClick("#subcon-inv-search-no", "#subcon-inv-btn-search"),
      docNoRead: () => (valOf("#subcon-inv-no") || "New Subcon Invoice")
    },
    iwo: {
      sectionId: "iwo",
      docType: "iwo",
      domain: "Production",
      title: "Work Orders & Material Issue",
      singular: "Work Order",
      openFns: ["openIwo"],
      carryFns: [],
      newBtn: "#iwo-new",
      modifyBtn: "#iwo-modify",
      docNumFields: ["#iwo-no"],
      titleSel: ".window-titlebar, .issue-title",
      findAction: (val) => {
        window.dispatchEvent(new CustomEvent("erp:browse-select", { detail: { sectionId: "iwo", lookupValue: val } }));
      },
      docNoRead: () => (valOf("#iwo-no") ? `IWO #${valOf("#iwo-no")}` : "New Work Order")
    },
    issue: {
      sectionId: "issue",
      docType: "issue",
      domain: "Inventory",
      title: "Stock Issues",
      singular: "Stock Issue",
      openFns: ["openIssue"],
      carryFns: [],
      newBtn: "#issue-new",
      modifyBtn: "#issue-modify",
      docNumFields: ["#issue-no"],
      titleSel: ".window-titlebar, .issue-title",
      findAction: findByEnter("#issue-find"),
      docNoRead: () => (valOf("#issue-no") ? `Issue #${valOf("#issue-no")}` : "New Stock Issue")
    },
    scngen: {
      sectionId: "scngen",
      docType: "scngen",
      domain: "Inventory",
      title: "General Store Credit Notes",
      singular: "General SCN",
      openFns: ["openScnGen"],
      carryFns: [],
      newBtn: "#scngen-new",
      modifyBtn: "#scngen-modify",
      docNumFields: ["#scngen-no"],
      titleSel: ".window-titlebar, .issue-title",
      findAction: findByEnter("#scngen-find"),
      docNoRead: () => (valOf("#scngen-no") ? `SCN #${valOf("#scngen-no")}` : "New General SCN")
    },
    ist: {
      sectionId: "ist",
      docType: "ist",
      domain: "Inventory",
      title: "Inter-Store Transfers",
      singular: "Transfer",
      openFns: ["openIst"],
      carryFns: [],
      newBtn: "#ist-new",
      modifyBtn: "#ist-modify",
      docNumFields: ["#ist-no"],
      titleSel: ".window-titlebar, .issue-title",
      findAction: findByEnter("#ist-find"),
      docNoRead: () => (valOf("#ist-no") ? `IST #${valOf("#ist-no")}` : "New Transfer")
    }
  };

  const stateBySection = new Map();

  function valOf(sel) {
    const el = document.querySelector(sel);
    return el ? String(el.value || "").trim() : "";
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  function fmtMoney(n) {
    const num = Number(n) || 0;
    return "Rs. " + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function isDoneStatus(status) {
    const s = String(status || "").toLowerCase();
    return /done|closed|invoiced|received|converted|complete|accepted|paid/.test(s);
  }

  function ensureShell(spec) {
    const section = document.getElementById(spec.sectionId);
    if (!section) return null;
    if (stateBySection.has(spec.sectionId)) return stateBySection.get(spec.sectionId);

    section.dataset.erpModernTx = "1";
    const anchor = section.querySelector(`:scope > ${spec.titleSel}`) || section.firstElementChild;
    const hasInspector = INSPECTOR_SECTIONS.has(spec.sectionId);

    // 1. Single-row sleek Detail top chrome (Back + Doc Title + Guard + Inline Lifecycle + Inspector)
    const detailChrome = document.createElement("div");
    detailChrome.className = "erp-detail-chrome";
    detailChrome.innerHTML = `
      <div class="erp-detail-topbar">
        <div class="erp-detail-left">
          <button type="button" class="pc-btn-secondary erp-back-list-btn" data-back="${esc(spec.sectionId)}">&larr; View Records</button>
          <span class="erp-detail-doc-title" data-doc-title="${esc(spec.sectionId)}">${esc(spec.singular)}</span>
          <span class="erp-guard-pill is-draft" data-guard-pill="${esc(spec.sectionId)}">New Draft</span>
        </div>
        <div class="erp-detail-center erp-lifecycle-slot" data-lifecycle-slot="${esc(spec.sectionId)}"></div>
        <div class="erp-detail-right">
          <button type="button" class="pc-btn-accent erp-edit-unlock-btn" data-unlock="${esc(spec.sectionId)}" hidden>Edit</button>
          ${hasInspector ? `<button type="button" class="pc-btn-secondary erp-inspector-toggle-btn" data-insp-toggle="${esc(spec.sectionId)}" aria-pressed="false">Inspector</button>` : ""}
        </div>
      </div>
      <div class="erp-readonly-shield-note" data-shield-note="${esc(spec.sectionId)}">
        <span data-shield-text="${esc(spec.sectionId)}">This saved record is in Read-Only mode to prevent accidental changes.</span>
        <button type="button" class="pc-btn-accent erp-shield-edit-btn" data-unlock="${esc(spec.sectionId)}">Unlock to Edit</button>
      </div>
    `;

    // 2. List-First Register View
    const listView = document.createElement("div");
    listView.className = "erp-list-view";
    listView.dataset.section = spec.sectionId;
    listView.innerHTML = `
      <div class="erp-list-head">
        <div class="erp-list-title-wrap">
          <span class="erp-list-eyebrow">${esc(spec.domain)}</span>
          <h2 class="erp-list-title">${esc(spec.title)}</h2>
        </div>
        <div class="erp-list-head-actions">
          <button type="button" class="pc-btn-secondary erp-list-refresh">Refresh</button>
          <button type="button" class="pc-btn-primary erp-list-new">+ New ${esc(spec.singular)}</button>
        </div>
      </div>
      <div class="erp-list-kpis" data-kpis="${esc(spec.sectionId)}">
        <div class="erp-list-kpi"><span class="erp-list-kpi-label">Total Records</span><strong class="erp-list-kpi-val" data-kpi="total">-</strong></div>
        <div class="erp-list-kpi"><span class="erp-list-kpi-label">Open / Pending</span><strong class="erp-list-kpi-val" data-kpi="open">-</strong></div>
        <div class="erp-list-kpi"><span class="erp-list-kpi-label">Total Value</span><strong class="erp-list-kpi-val" data-kpi="value">-</strong></div>
        <div class="erp-list-kpi"><span class="erp-list-kpi-label">Financial Year</span><strong class="erp-list-kpi-val" data-kpi="fy">-</strong></div>
      </div>
      <div class="erp-list-toolbar">
        <input type="search" class="erp-list-search" placeholder="Search by Doc No., Party Name, or Reference..." aria-label="Search ${esc(spec.title)}">
        <select class="erp-list-fy" aria-label="Financial Year"><option value="">Active FY</option></select>
        <div class="erp-list-chips" role="group" aria-label="Filter by status">
          <button type="button" class="erp-list-chip is-active" data-filter="all">All</button>
          <button type="button" class="erp-list-chip" data-filter="open">Open / Pending</button>
          <button type="button" class="erp-list-chip" data-filter="done">Completed</button>
        </div>
      </div>
      <div class="erp-list-table-wrap">
        <table class="erp-list-table">
          <thead>
            <tr>
              <th data-sort="docNo">Doc No.</th>
              <th data-sort="date">Date</th>
              <th data-sort="partyName">Party</th>
              <th>Reference</th>
              <th data-sort="total" class="erp-list-num">Total</th>
              <th>Status</th>
              <th class="erp-list-num">Actions</th>
            </tr>
          </thead>
          <tbody><tr><td colspan="7" class="erp-list-empty">Loading records...</td></tr></tbody>
        </table>
      </div>
    `;

    if (anchor && anchor.nextSibling) {
      section.insertBefore(detailChrome, anchor.nextSibling);
      section.insertBefore(listView, detailChrome.nextSibling);
    } else {
      section.appendChild(detailChrome);
      section.appendChild(listView);
    }

    const st = {
      spec,
      section,
      listView,
      detailChrome,
      rows: [],
      activeYear: "",
      selectedYear: "",
      statusFilter: "all",
      query: "",
      sortKey: "date",
      sortDir: "desc",
      editState: "draft",
      lockReason: "",
      timer: null
    };
    stateBySection.set(spec.sectionId, st);

    // Bind List events
    listView.querySelector(".erp-list-new").addEventListener("click", () => openNew(spec.sectionId));
    listView.querySelector(".erp-list-refresh").addEventListener("click", () => fetchList(spec.sectionId));

    const searchInp = listView.querySelector(".erp-list-search");
    searchInp.addEventListener("input", () => {
      st.query = searchInp.value.trim();
      clearTimeout(st.timer);
      st.timer = setTimeout(() => fetchList(spec.sectionId), 220);
    });

    const fySel = listView.querySelector(".erp-list-fy");
    fySel.addEventListener("change", () => {
      st.selectedYear = fySel.value;
      fetchList(spec.sectionId);
    });

    listView.querySelectorAll(".erp-list-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        st.statusFilter = chip.dataset.filter;
        listView.querySelectorAll(".erp-list-chip").forEach((c) => c.classList.toggle("is-active", c === chip));
        renderRows(st);
      });
    });

    listView.querySelectorAll("th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const k = th.dataset.sort;
        st.sortDir = st.sortKey === k && st.sortDir === "desc" ? "asc" : "desc";
        st.sortKey = k;
        renderRows(st);
      });
    });

    // Bind Detail topbar events
    detailChrome.querySelector(".erp-back-list-btn").addEventListener("click", () => {
      setMode(spec.sectionId, "list");
      fetchList(spec.sectionId);
    });

    detailChrome.querySelectorAll("[data-unlock]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (st.editState === "locked") {
          const ok = window.confirm(`${st.lockReason}\n\nEditing a linked record can affect downstream stock or billing. Unlock anyway?`);
          if (!ok) return;
        }
        // Delegate to the screen's real Modify button so its internal view/modify/save state machine transitions cleanly
        const realMod = st.spec.modifyBtn ? document.querySelector(st.spec.modifyBtn) : null;
        if (realMod && !realMod.disabled) {
          realMod.click();
        }
        setEditState(spec.sectionId, "editing", "");
      });
    });

    const inspBtn = detailChrome.querySelector(".erp-inspector-toggle-btn");
    if (inspBtn) {
      inspBtn.addEventListener("click", () => {
        if (window.erpToggleInspector) window.erpToggleInspector(spec.sectionId);
      });
    }

    return st;
  }

  function applyFormEditLock(st, lockInputs) {
    // Only apply DOM input lock on screens without a native Modify state machine (e.g. invoice-mfg);
    // screens with native modifyBtn (enq, po, grn, quote, dc) already manage their own read-only view mode cleanly.
    if (st.spec.modifyBtn) return;
    const bodyEls = st.section.querySelectorAll("input, select, textarea");
    bodyEls.forEach((el) => {
      if (el.closest(".erp-detail-chrome") || el.closest(".erp-list-view") || el.closest(".issue-search-row") || el.closest(".grn-search-row")) return;
      if (lockInputs) {
        if (!el.dataset.erpPrevDisabled) {
          el.dataset.erpPrevDisabled = el.disabled ? "1" : "0";
        }
        el.disabled = true;
      } else if (el.dataset.erpPrevDisabled !== undefined) {
        el.disabled = el.dataset.erpPrevDisabled === "1";
        delete el.dataset.erpPrevDisabled;
      }
    });
  }

  function lockDocNumberFields(spec) {
    (spec.docNumFields || []).forEach((sel) => {
      const el = document.querySelector(sel);
      if (!el) return;
      el.readOnly = true;
      el.tabIndex = -1;
      el.classList.add("erp-autonum-locked");
      el.title = "Auto-incremented document number (locked for audit integrity)";
    });
  }

  function setEditState(sectionId, editState, lockReason) {
    const st = stateBySection.get(sectionId);
    if (!st) return;
    st.editState = editState;
    st.lockReason = lockReason || "";
    lockDocNumberFields(st.spec);

    const pill = st.detailChrome.querySelector("[data-guard-pill]");
    const unlockBtn = st.detailChrome.querySelector(".erp-edit-unlock-btn");
    const shieldText = st.detailChrome.querySelector("[data-shield-text]");
    const titleEl = st.detailChrome.querySelector("[data-doc-title]");

    if (titleEl) titleEl.textContent = st.spec.docNoRead();

    if (editState === "draft") {
      st.section.dataset.erpEditLock = "draft";
      if (pill) { pill.className = "erp-guard-pill is-draft"; pill.textContent = "New Draft"; }
      if (unlockBtn) unlockBtn.hidden = true;
      applyFormEditLock(st, false);
    } else if (editState === "editing") {
      st.section.dataset.erpEditLock = "editing";
      if (pill) { pill.className = "erp-guard-pill is-editing"; pill.textContent = "Editing"; }
      if (unlockBtn) unlockBtn.hidden = true;
      applyFormEditLock(st, false);
    } else if (editState === "locked") {
      st.section.dataset.erpEditLock = "readonly";
      if (pill) { pill.className = "erp-guard-pill is-locked"; pill.textContent = "Locked · Linked Downstream"; }
      if (unlockBtn) { unlockBtn.hidden = false; unlockBtn.textContent = "Override Lock"; }
      if (shieldText) shieldText.textContent = st.lockReason || "Linked to a downstream document. Editing is protected to prevent stock/billing mismatches.";
      applyFormEditLock(st, true);
    } else {
      st.section.dataset.erpEditLock = "readonly";
      if (pill) { pill.className = "erp-guard-pill is-readonly"; pill.textContent = "Saved · Read-Only"; }
      if (unlockBtn) { unlockBtn.hidden = false; unlockBtn.textContent = "Edit Record"; }
      if (shieldText) shieldText.textContent = "Saved record opened in Read-Only mode to prevent accidental changes.";
      applyFormEditLock(st, true);
    }

    if (window.erpRefreshLifecycle) window.erpRefreshLifecycle(sectionId);
  }

  function setMode(sectionId, mode) {
    const spec = TX_SPECS[sectionId];
    if (!spec) return;
    const st = ensureShell(spec);
    if (!st) return;
    st.section.dataset.erpMode = mode;

    // Enforce strict List vs Detail visibility with inline !important so no legacy
    // #id .class stylesheet (e.g. family-po-layout.css) can ever bleed through.
    const children = Array.from(st.section.children);
    if (mode === "list") {
      children.forEach((child) => {
        if (child === st.listView) {
          child.style.removeProperty("display");
        } else {
          child.dataset.erpListHidden = "1";
          child.style.setProperty("display", "none", "important");
        }
      });
      applyFormEditLock(st, false);
      if (window.erpHideInspector) window.erpHideInspector();
    } else {
      children.forEach((child) => {
        if (child === st.listView) {
          child.style.setProperty("display", "none", "important");
        } else if (child.dataset.erpListHidden === "1") {
          child.style.removeProperty("display");
          delete child.dataset.erpListHidden;
        }
      });
      setTimeout(() => {
        const titleEl = st.detailChrome.querySelector("[data-doc-title]");
        if (titleEl) titleEl.textContent = st.spec.docNoRead();
        if (window.erpRefreshLifecycle) window.erpRefreshLifecycle(sectionId);
      }, 220);
    }
  }

  function syncHeader(sectionId) {
    const st = stateBySection.get(sectionId);
    if (!st) return;
    lockDocNumberFields(st.spec);
    const titleEl = st.detailChrome.querySelector("[data-doc-title]");
    if (titleEl) titleEl.textContent = st.spec.docNoRead();
    if (window.erpRefreshLifecycle) window.erpRefreshLifecycle(sectionId);
  }

  function openNew(sectionId) {
    const st = stateBySection.get(sectionId) || ensureShell(TX_SPECS[sectionId]);
    if (!st) return;
    setMode(sectionId, "detail");
    setEditState(sectionId, "draft", "");
    const btn = st.spec.newBtn ? document.querySelector(st.spec.newBtn) : null;
    if (btn && !btn.disabled) btn.click();
    setTimeout(() => syncHeader(sectionId), 220);
    setTimeout(() => syncHeader(sectionId), 700);
  }

  function openRecord(sectionId, lookupVal, rowMeta) {
    const spec = TX_SPECS[sectionId];
    if (!spec) return;
    const st = ensureShell(spec);
    if (!st) return;
    setMode(sectionId, "detail");
    applyFormEditLock(st, false); // allow findAction to populate cleanly first
    spec.findAction(lookupVal);
    setTimeout(() => {
      const status = rowMeta && rowMeta.status ? rowMeta.status : "";
      if (isDoneStatus(status)) {
        setEditState(sectionId, "locked", `Status is "${status}" (linked downstream). Unlock only if you intend to amend a completed document.`);
      } else {
        setEditState(sectionId, "readonly", "");
      }
      syncHeader(sectionId);
    }, 380);
    setTimeout(() => syncHeader(sectionId), 800);
  }

  async function fetchList(sectionId) {
    const st = stateBySection.get(sectionId);
    if (!st) return;
    const tbody = st.listView.querySelector("tbody");
    tbody.innerHTML = '<tr><td colspan="7" class="erp-list-empty">Loading records...</td></tr>';
    try {
      const params = new URLSearchParams({ type: st.spec.docType });
      if (st.selectedYear) params.set("year", st.selectedYear);
      if (st.query) params.set("q", st.query);
      const res = await fetch(`/api/doc-register?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not load register.");
      st.rows = Array.isArray(data.rows) ? data.rows : [];
      st.activeYear = data.activeYear || "";
      const fySel = st.listView.querySelector(".erp-list-fy");
      if (fySel && Array.isArray(data.availableYears) && fySel.options.length <= 1) {
        fySel.innerHTML = [
          `<option value="">Active FY (${esc(st.activeYear || "Current")})</option>`,
          `<option value="ALL">All Financial Years</option>`,
          ...data.availableYears.map((y) => `<option value="${esc(y)}">${esc(y)}</option>`)
        ].join("");
        fySel.value = st.selectedYear || "";
      }
      renderKpis(st);
      renderRows(st);
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7" class="erp-list-empty">${esc(err.message)}</td></tr>`;
    }
  }

  function renderKpis(st) {
    const total = st.rows.length;
    const open = st.rows.filter((r) => !isDoneStatus(r.status)).length;
    const sum = st.rows.reduce((acc, r) => acc + (Number(r.total) || 0), 0);
    const set = (k, v) => {
      const el = st.listView.querySelector(`[data-kpi="${k}"]`);
      if (el) el.textContent = v;
    };
    set("total", total.toLocaleString("en-IN"));
    set("open", open.toLocaleString("en-IN"));
    set("value", sum > 0 ? fmtMoney(sum) : "-");
    set("fy", st.selectedYear === "ALL" ? "All Years" : (st.selectedYear || st.activeYear || "Current"));
  }

  function renderRows(st) {
    const tbody = st.listView.querySelector("tbody");
    let list = st.rows.slice();
    if (st.statusFilter === "open") list = list.filter((r) => !isDoneStatus(r.status));
    else if (st.statusFilter === "done") list = list.filter((r) => isDoneStatus(r.status));

    list.sort((a, b) => {
      const dir = st.sortDir === "asc" ? 1 : -1;
      if (st.sortKey === "total") return ((Number(a.total) || 0) - (Number(b.total) || 0)) * dir;
      const av = String(a[st.sortKey] || "");
      const bv = String(b[st.sortKey] || "");
      return av.localeCompare(bv, undefined, { numeric: true }) * dir;
    });

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="erp-list-empty">No ${esc(st.spec.title.toLowerCase())} found for this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.slice(0, 120).map((r, idx) => {
      const done = isDoneStatus(r.status);
      const isOtherFy = st.activeYear && r.yearLabel && r.yearLabel !== st.activeYear;
      return `
        <tr data-row-idx="${idx}">
          <td class="erp-list-docno">${esc(r.docNo || r.lookupValue || "#" + r.id)}</td>
          <td class="erp-list-num" style="text-align:left !important;">${esc(r.date || "-")}</td>
          <td>${esc(r.partyName || "-")}</td>
          <td>${esc(r.refNo || r.ref || "-")}</td>
          <td class="erp-list-num">${Number(r.total) ? fmtMoney(r.total) : "-"}</td>
          <td><span class="erp-status-pill ${done ? "is-done" : "is-open"}">${esc(r.status || "Open")}</span></td>
          <td class="erp-list-num">
            <span class="erp-list-row-actions">
              ${!isOtherFy ? '<button type="button" class="erp-list-row-btn" data-act="open">Open</button>' : ""}
              ${r.printUrl ? '<button type="button" class="erp-list-row-btn" data-act="print">Print</button>' : ""}
            </span>
          </td>
        </tr>`;
    }).join("");

    tbody.querySelectorAll("tr[data-row-idx]").forEach((tr) => {
      const row = list[Number(tr.dataset.rowIdx)];
      const isOtherFy = st.activeYear && row.yearLabel && row.yearLabel !== st.activeYear;
      tr.addEventListener("click", (e) => {
        const actBtn = e.target.closest("button[data-act]");
        if (actBtn && actBtn.dataset.act === "print") {
          e.stopPropagation();
          if (row.printUrl) {
            if (typeof window.openServerPrintPreview === "function") {
              window.openServerPrintPreview(row.printUrl, `${st.spec.singular} ${row.docNo}`);
            } else {
              window.open(row.printUrl, "_blank", "noopener");
            }
          }
          return;
        }
        if (isOtherFy) return;
        openRecord(st.spec.sectionId, row.lookupValue || row.docNo || String(row.id), row);
      });
    });
  }

  function wrapOpeners() {
    Object.values(TX_SPECS).forEach((spec) => {
      ensureShell(spec);

      // Default open functions -> List mode unless carry-forward or an explicit record ID is passed
      spec.openFns.forEach((fnName) => {
        const orig = window[fnName];
        if (typeof orig !== "function" || orig.__erpModernWrapped) return;
        const wrapped = function (...args) {
          const isCarry = Boolean(window._erpCarryForwardActive);
          const hasExplicitId = args.length > 0 && (typeof args[0] === "number" || (typeof args[0] === "string" && args[0].trim() !== ""));
          const res = orig.apply(this, args);
          if (isCarry || hasExplicitId) {
            setMode(spec.sectionId, "detail");
            setEditState(spec.sectionId, isCarry ? "draft" : "readonly", "");
          } else {
            setMode(spec.sectionId, "list");
            fetchList(spec.sectionId);
          }
          return res;
        };
        wrapped.__erpModernWrapped = true;
        window[fnName] = wrapped;
      });

      // Carry-forward functions -> ALWAYS open directly into Detail view as New Draft
      spec.carryFns.forEach((fnName) => {
        const orig = window[fnName];
        if (typeof orig !== "function" || orig.__erpModernWrapped) return;
        const wrapped = function (...args) {
          setMode(spec.sectionId, "detail");
          setEditState(spec.sectionId, "draft", "");
          return orig.apply(this, args);
        };
        wrapped.__erpModernWrapped = true;
        window[fnName] = wrapped;
      });
    });
  }

  window.erpModernShell = {
    specs: TX_SPECS,
    setMode,
    openNew,
    openRecord,
    refreshList: fetchList,
    setEditState,
    syncHeader,
    openModuleRecord(sectionId, lookupVal) {
      const spec = TX_SPECS[sectionId];
      if (!spec) return;
      const opener = window[spec.openFns[0]];
      if (typeof opener === "function") opener(false);
      setTimeout(() => openRecord(sectionId, lookupVal, {}), 180);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(wrapOpeners, 80));
  } else {
    setTimeout(wrapOpeners, 80);
  }
})();
