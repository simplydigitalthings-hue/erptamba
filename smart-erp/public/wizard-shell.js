(() => {
  const MODE_STORAGE_KEY = "tamba_wizard_all_steps";

  const WIZARD_SPECS = {
    enq: {
      docType: "enq",
      title: "Enquiry",
      titleSelector: ".enq-title",
      footerSelector: ".actions",
      findInput: "#enq-find",
      findAction: (val) => {
        const inp = document.querySelector("#enq-find");
        if (!inp) return;
        inp.value = val;
        inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      },
      summaryFields: () => ({
        party: selectedText("#enq-vendor"),
        docNo: (val("#enq-prefix") + val("#enq-no")).trim() || "New",
        date: val("#enq-date"),
        ref: val("#enq-attn") || "-",
        total: val("#enq-total") ? `Rs. ${val("#enq-total")}` : "Rs. 0.00",
        notes: val("#enq-remark")
      }),
      steps: [
        { id: "party", label: "1. Vendor & Info", selectors: [".enq-head"] },
        { id: "items", label: "2. Items & MOQ", selectors: ["#enq-grid"] },
        { id: "review", label: "3. Search, Review & Print", selectors: [".issue-search-row"] }
      ]
    },
    po: {
      docType: "po",
      title: "Purchase Order",
      titleSelector: ".po-title",
      footerSelector: ".actions",
      findInput: "#po-find",
      findAction: (val) => {
        const inp = document.querySelector("#po-find");
        if (!inp) return;
        inp.value = val;
        inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      },
      summaryFields: () => ({
        party: selectedText("#po-vendor"),
        docNo: (val("#po-prefix") + val("#po-no")).trim() || "New",
        date: val("#po-date"),
        ref: val("#po-quote-no") || val("#po-pr-no") || "-",
        total: val("#po-total") ? `Rs. ${val("#po-total")}` : "Rs. 0.00",
        notes: val("#po-remark")
      }),
      steps: [
        { id: "party", label: "1. Vendor & Enquiry", selectors: [".po-head"] },
        { id: "items", label: "2. Order Items & Qty", selectors: ["#po-grid"] },
        { id: "review", label: "3. Review, Print & Save", selectors: [".issue-search-row"] }
      ]
    },
    grn: {
      docType: "grn",
      title: "Goods Received Note",
      titleSelector: ".grn-titlebar",
      footerSelector: ".grn-toolbar",
      findInput: "#grn-search-id",
      findAction: (lookupVal) => new Promise((resolve) => {
        const inp = document.querySelector("#grn-search-id");
        const btn = document.querySelector("#grn-btn-search");
        if (!inp || !btn) { resolve(); return; }
        inp.value = lookupVal;
        btn.disabled = false;
        btn.click();
        setTimeout(resolve, 260);
      }),
      summaryFields: () => ({
        party: selectedText("#grn-vendor"),
        docNo: val("#grn-purch-id") ? `GRN #${val("#grn-purch-id")}` : "New",
        date: (val("#grn-date-time") || "").slice(0, 10),
        ref: [val("#grn-dc-no") ? `DC ${val("#grn-dc-no")}` : "", val("#grn-po-no") ? `PO ${val("#grn-po-no")}` : ""].filter(Boolean).join(" / ") || "-",
        total: selectedText("#grn-store") ? `Store: ${selectedText("#grn-store")}` : "-",
        notes: val("#grn-remarks")
      }),
      steps: [
        { id: "party", label: "1. Vendor & DC/PO Ref", selectors: [".grn-top-row", ".grn-panels-grid"] },
        { id: "items", label: "2. Received Qty & Store", selectors: [".grn-body > fieldset.grn-fieldset"] },
        { id: "review", label: "3. Review, Find & Save", selectors: [".grn-search-row"] }
      ]
    },
    quote: {
      docType: "quote",
      title: "Quotation",
      titleSelector: ".quote-titlebar",
      footerSelector: ".quote-bottom-bar",
      findInput: "#quote-search-input",
      findAction: (val) => {
        const inp = document.querySelector("#quote-search-input");
        const btn = document.querySelector("#quote-btn-find");
        if (!inp || !btn) return;
        inp.value = val;
        btn.disabled = false;
        btn.click();
      },
      summaryFields: () => ({
        party: selectedText("#quote-cust"),
        docNo: (val("#quote-prefix") + val("#quote-no")).trim() || "New",
        date: val("#quote-date"),
        ref: val("#quote-ref-enq-no") || "-",
        total: val("#quote-tot-val") ? `Rs. ${val("#quote-tot-val")}` : "Rs. 0.00",
        notes: val("#quote-rem")
      }),
      steps: [
        { id: "party", label: "1. Customer & Ref", selectors: [".quote-header-grid"] },
        { id: "items", label: "2. Quoted Items & Rates", selectors: [".quote-grid-wrap", "#quote-add-bar"] },
        { id: "review", label: "3. Terms, Summary & Print", selectors: [".quote-terms-box", ".quote-legend-row"] }
      ]
    },
    dc: {
      docType: "dc",
      title: "Delivery Challan",
      titleSelector: ".dc-titlebar",
      footerSelector: ".dc-footer",
      findInput: "#dc-search-input",
      findAction: (val) => {
        const inp = document.querySelector("#dc-search-input");
        const btn = document.querySelector("#dc-btn-find");
        if (!inp || !btn) return;
        inp.value = val;
        btn.disabled = false;
        btn.click();
      },
      summaryFields: () => ({
        party: selectedText("#dc-cust"),
        docNo: val("#dc-no") || "New",
        date: val("#dc-date"),
        ref: selectedText("#dc-po-no") || "-",
        total: selectedText("#dc-store") ? `From: ${selectedText("#dc-store")}` : "-",
        notes: val("#dc-rem")
      }),
      steps: [
        { id: "party", label: "1. Customer & Dispatch", selectors: [".dc-panels"] },
        { id: "items", label: "2. Dispatch Items & Qty", selectors: [".dc-grid-section", "#dc-add-bar"] },
        { id: "review", label: "3. Review, E-Way & Print", selectors: [".erp-dc-step3-panel"] }
      ]
    },
    "invoice-mfg": {
      docType: "invmfg",
      title: "Sales Invoice",
      titleSelector: ".invmfg-titlebar",
      footerSelector: ".invmfg-footer",
      findInput: "#invmfg-search-no",
      findAction: (val) => {
        const inp = document.querySelector("#invmfg-search-no");
        const btn = document.querySelector("#invmfg-btn-find");
        if (!inp || !btn) return;
        inp.value = val;
        btn.disabled = false;
        btn.click();
      },
      summaryFields: () => ({
        party: selectedText("#invmfg-cust"),
        docNo: val("#invmfg-no") || "New",
        date: val("#invmfg-date"),
        ref: Array.from(document.querySelectorAll("#invmfg-dcs option:checked")).map((o) => o.textContent.trim()).join(", ") || "-",
        total: val("#invmfg-tot-val") ? `Rs. ${val("#invmfg-tot-val")} (GST: Rs. ${val("#invmfg-tot-gst") || "0.00"})` : "Rs. 0.00",
        notes: val("#invmfg-rem")
      }),
      steps: [
        { id: "party", label: "1. Customer, DCs & Tax", selectors: [".invmfg-panels"] },
        { id: "items", label: "2. Invoice Line Items", selectors: [".invmfg-grid-wrap"] },
        { id: "review", label: "3. GST Review, E-Inv & Print", selectors: [".erp-invmfg-step3-panel"] }
      ]
    }
  };

  function val(sel) {
    const el = document.querySelector(sel);
    return el ? String(el.value || "").trim() : "";
  }

  function selectedText(sel) {
    const el = document.querySelector(sel);
    if (!el || el.selectedIndex < 0) return "";
    const opt = el.options[el.selectedIndex];
    return opt ? String(opt.textContent || "").trim() : "";
  }

  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
  }

  function isAllStepsMode() {
    // Full single-screen forms: all sections remain visible at all times.
    return true;
  }

  let regTrapCleanup = null;

  function closeRegisterDrawer() {
    const drawer = document.getElementById("erp-doc-register-drawer");
    if (drawer) drawer.hidden = true;
    if (typeof regTrapCleanup === "function") {
      regTrapCleanup();
      regTrapCleanup = null;
    }
  }

  function ensureRegisterDrawer() {
    let drawer = document.getElementById("erp-doc-register-drawer");
    if (drawer) return drawer;

    drawer = document.createElement("div");
    drawer.id = "erp-doc-register-drawer";
    drawer.className = "erp-register-backdrop";
    drawer.hidden = true;
    drawer.innerHTML = `
      <div class="erp-register-panel" role="dialog" aria-modal="true" aria-labelledby="erp-reg-title">
        <div class="erp-register-head">
          <div>
            <h2 id="erp-reg-title">Recent Records</h2>
            <p id="erp-reg-sub">Open an active-FY document or Print across financial years.</p>
          </div>
          <button type="button" id="erp-reg-close" class="erp-reg-close-btn" title="Close" aria-label="Close">×</button>
        </div>
        <div class="erp-register-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input id="erp-reg-query" type="search" placeholder="Search by Doc No., Party Name, or Reference...">
          <select id="erp-reg-year" class="erp-reg-year" aria-label="Financial Year"></select>
          <span id="erp-reg-count" class="erp-reg-count" role="status" aria-live="polite"></span>
        </div>
        <div class="erp-reg-chips" role="group" aria-label="Filter by status">
          <button type="button" class="erp-reg-chip is-active" data-filter="all" aria-pressed="true">All</button>
          <button type="button" class="erp-reg-chip" data-filter="open" aria-pressed="false">Open / Pending</button>
          <button type="button" class="erp-reg-chip" data-filter="done" aria-pressed="false">Completed / Invoiced</button>
        </div>
        <div class="erp-register-table-wrap">
          <table class="erp-register-table">
            <thead>
              <tr>
                <th data-sort="docNo" aria-sort="none" class="erp-reg-sortable" tabindex="0">Doc No.</th>
                <th data-sort="date" aria-sort="descending" class="erp-reg-sortable" tabindex="0">Date</th>
                <th data-sort="partyName" aria-sort="none" class="erp-reg-sortable" tabindex="0">Party</th>
                <th>Ref / Link</th>
                <th data-sort="total" aria-sort="none" class="erp-reg-sortable" style="text-align:right;" tabindex="0">Total</th>
                <th>Status</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody id="erp-reg-tbody"></tbody>
          </table>
        </div>
        <div class="erp-reg-pagination" id="erp-reg-pagination" hidden>
          <button type="button" class="btn erp-reg-page-prev">Prev</button>
          <span class="erp-reg-page-info">Page 1 of 1</span>
          <button type="button" class="btn erp-reg-page-next">Next</button>
        </div>
      </div>
    `;
    document.body.appendChild(drawer);

    drawer.addEventListener("click", (e) => {
      if (e.target === drawer) closeRegisterDrawer();
    });
    drawer.querySelector("#erp-reg-close").addEventListener("click", closeRegisterDrawer);
    drawer.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRegisterDrawer();
      }
    });
    return drawer;
  }

  async function openRegisterFor(spec, sectionId) {
    const triggerEl = document.activeElement;
    const drawer = ensureRegisterDrawer();
    const titleEl = drawer.querySelector("#erp-reg-title");
    const subEl = drawer.querySelector("#erp-reg-sub");
    const queryEl = drawer.querySelector("#erp-reg-query");
    const yearEl = drawer.querySelector("#erp-reg-year");
    const countEl = drawer.querySelector("#erp-reg-count");
    const tbody = drawer.querySelector("#erp-reg-tbody");
    const chips = Array.from(drawer.querySelectorAll(".erp-reg-chip"));
    const sortHeaders = Array.from(drawer.querySelectorAll("th.erp-reg-sortable"));
    const pagWrap = drawer.querySelector("#erp-reg-pagination");
    const prevPageBtn = pagWrap.querySelector(".erp-reg-page-prev");
    const nextPageBtn = pagWrap.querySelector(".erp-reg-page-next");
    const pageInfo = pagWrap.querySelector(".erp-reg-page-info");

    titleEl.textContent = `${spec.title} — Recent & Search Register`;
    subEl.textContent = "Open an active-FY document into the screen, or Print across financial years.";
    queryEl.value = "";
    yearEl.innerHTML = `<option value="">Active FY</option>`;
    yearEl.value = "";
    countEl.textContent = "";
    drawer.hidden = false;
    if (typeof window.erpTrapFocus === "function") {
      if (typeof regTrapCleanup === "function") regTrapCleanup();
      regTrapCleanup = window.erpTrapFocus(drawer.querySelector(".erp-register-panel"), triggerEl);
    }

    let debounceTimer = null;
    let yearsPopulated = false;
    let rawRows = [];
    let activeYear = "";
    let statusFilter = "all";
    let sortKey = "date";
    let sortDir = "desc";
    let page = 1;
    const PAGE_SIZE = 25;

    chips.forEach((c) => {
      const active = c.dataset.filter === "all";
      c.classList.toggle("is-active", active);
      c.setAttribute("aria-pressed", active ? "true" : "false");
    });

    function openRowPrint(r) {
      if (!r.printUrl) return;
      if (typeof window.openServerPrintPreview === "function") {
        window.openServerPrintPreview(r.printUrl, {
          title: `${spec.title} - ${r.docNo}`,
          size: "a4",
          orientation: "portrait"
        });
      } else {
        window.open(r.printUrl, "_blank");
      }
    }

    async function openActiveRow(r) {
      closeRegisterDrawer();
      await Promise.resolve(spec.findAction(r.lookupValue || r.docNo));
      const sec = sectionId ? document.getElementById(sectionId) : null;
      if (sec && typeof sec._erpJumpToReview === "function") {
        setTimeout(() => sec._erpJumpToReview(), 220);
      }
    }

    function matchesStatus(r) {
      if (statusFilter === "all") return true;
      const tone = String(r.tone || "").toLowerCase();
      const st = String(r.status || "").toLowerCase();
      const isDone = tone === "success" || /invoiced|received|closed|complete|approved|created|inspected|fulfilled/.test(st);
      return statusFilter === "done" ? isDone : !isDone;
    }

    function renderTable() {
      const filtered = rawRows.filter(matchesStatus);
      const sorted = [...filtered].sort((a, b) => {
        let cmp = 0;
        if (sortKey === "total") cmp = (Number(a.total) || 0) - (Number(b.total) || 0);
        else cmp = String(a[sortKey] || "").localeCompare(String(b[sortKey] || ""), undefined, { numeric: true, sensitivity: "base" });
        return sortDir === "asc" ? cmp : -cmp;
      });

      const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
      if (page > totalPages) page = totalPages;
      const startIdx = (page - 1) * PAGE_SIZE;
      const slice = sorted.slice(startIdx, startIdx + PAGE_SIZE);

      const capNote = rawRows.length >= 200 ? " (latest 200 matches — refine search to narrow)" : "";
      countEl.textContent = sorted.length
        ? `Showing ${startIdx + 1}-${startIdx + slice.length} of ${sorted.length}${capNote}`
        : "0 matches";

      pagWrap.hidden = totalPages <= 1;
      pageInfo.textContent = `Page ${page} of ${totalPages}`;
      prevPageBtn.disabled = page <= 1;
      nextPageBtn.disabled = page >= totalPages;

      if (!slice.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="erp-reg-state">No matching records found.</td></tr>`;
        return;
      }

      tbody.innerHTML = "";
      slice.forEach((r) => {
        const tr = document.createElement("tr");
        tr.className = "erp-reg-row";
        const isOtherFy = Boolean(r.yearLabel && activeYear && r.yearLabel !== activeYear);
        const totalText = r.total > 0 ? `Rs. ${Number(r.total).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "-";
        const fyTag = isOtherFy ? `<div class="erp-reg-fy-tag">FY ${esc(r.yearLabel)}</div>` : "";
        const openBtnHtml = !isOtherFy ? `<button type="button" class="erp-reg-open-btn">Open</button>` : "";
        const printBtnHtml = r.printUrl ? `<button type="button" class="erp-reg-print-btn">${isOtherFy ? "View / Print" : "Print"}</button>` : "";
        const actionHtml = (openBtnHtml || printBtnHtml)
          ? `<div class="erp-reg-row-actions">${openBtnHtml}${printBtnHtml}</div>`
          : `<span class="erp-reg-muted-note">${isOtherFy ? "Switch FY to open" : "-"}</span>`;

        tr.innerHTML = `
          <td class="mono strong" data-label="Doc No.">${esc(r.docNo)}</td>
          <td class="mono" data-label="Date">${esc(r.date || "-")}${fyTag}</td>
          <td data-label="Party">${esc(r.partyName || "-")}</td>
          <td data-label="Ref / Link">${esc(r.refNo || "-")}</td>
          <td class="mono" style="text-align:right;" data-label="Total">${esc(totalText)}</td>
          <td data-label="Status"><span class="reg-badge tone-${esc(r.tone || "neutral")}">${esc(r.status || "")}</span></td>
          <td style="text-align:right;" data-label="Actions">${actionHtml}</td>
        `;
        const oBtn = tr.querySelector(".erp-reg-open-btn");
        if (oBtn) {
          oBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openActiveRow(r);
          });
        }
        const pBtn = tr.querySelector(".erp-reg-print-btn");
        if (pBtn) {
          pBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openRowPrint(r);
          });
        }
        tr.addEventListener("click", () => {
          if (isOtherFy) {
            if (r.printUrl) {
              subEl.textContent = `FY ${r.yearLabel} record — opened Print Preview. Log into FY ${r.yearLabel} to edit.`;
              openRowPrint(r);
            } else {
              subEl.textContent = `FY ${r.yearLabel} record — log into FY ${r.yearLabel} to open or edit this document.`;
            }
            return;
          }
          openActiveRow(r);
        });
        tbody.appendChild(tr);
      });
    }

    async function loadRows() {
      const q = encodeURIComponent(queryEl.value.trim());
      const yr = encodeURIComponent(yearEl.value || "");
      tbody.innerHTML = `<tr><td colspan="7" class="erp-reg-state">Loading recent ${esc(spec.title)} records...</td></tr>`;
      try {
        const resp = await fetch(`/api/doc-register?type=${encodeURIComponent(spec.docType)}&q=${q}&year=${yr}`);
        if (!resp.ok) throw new Error("Failed to load register");
        const data = await resp.json();
        activeYear = data.activeYear || "";
        if (!yearsPopulated && Array.isArray(data.availableYears)) {
          yearsPopulated = true;
          const prevVal = yearEl.value;
          yearEl.innerHTML = "";
          const activeOpt = document.createElement("option");
          activeOpt.value = activeYear;
          activeOpt.textContent = activeYear ? `Active FY (${activeYear})` : "Active FY";
          yearEl.appendChild(activeOpt);
          data.availableYears.forEach((y) => {
            if (!y || y === activeYear) return;
            const opt = document.createElement("option");
            opt.value = y;
            opt.textContent = `FY ${y}`;
            yearEl.appendChild(opt);
          });
          const allOpt = document.createElement("option");
          allOpt.value = "ALL";
          allOpt.textContent = "All Financial Years";
          yearEl.appendChild(allOpt);
          yearEl.value = prevVal || activeYear;
        }
        rawRows = data.rows || [];
        page = 1;
        renderTable();
      } catch (err) {
        countEl.textContent = "";
        pagWrap.hidden = true;
        tbody.innerHTML = `<tr><td colspan="7" class="erp-reg-state">Could not load records: ${esc(err.message)}</td></tr>`;
      }
    }

    chips.forEach((c) => {
      c.onclick = () => {
        statusFilter = c.dataset.filter || "all";
        chips.forEach((x) => {
          const isAct = x === c;
          x.classList.toggle("is-active", isAct);
          x.setAttribute("aria-pressed", isAct ? "true" : "false");
        });
        page = 1;
        renderTable();
      };
    });

    sortHeaders.forEach((th) => {
      const toggleSort = () => {
        const key = th.dataset.sort;
        if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
        else { sortKey = key; sortDir = key === "date" || key === "total" ? "desc" : "asc"; }
        sortHeaders.forEach((h) => h.setAttribute("aria-sort", h === th ? (sortDir === "asc" ? "ascending" : "descending") : "none"));
        page = 1;
        renderTable();
      };
      th.onclick = toggleSort;
      th.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleSort(); } };
    });

    prevPageBtn.onclick = () => { if (page > 1) { page--; renderTable(); } };
    nextPageBtn.onclick = () => { page++; renderTable(); };

    queryEl.oninput = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(loadRows, 220);
    };
    yearEl.onchange = () => loadRows();

    loadRows();
    setTimeout(() => queryEl.focus(), 20);
  }

  function enhanceSection(sectionId, spec) {
    const section = document.getElementById(sectionId);
    if (!section || section.dataset.wizardReady === "true") return;
    const titleEl = section.querySelector(spec.titleSelector);
    if (!titleEl) return;
    section.dataset.wizardReady = "true";

    let activeStepIdx = 0;

    // 1. Create Step Bar below titlebar
    const bar = document.createElement("div");
    bar.className = "erp-wizard-bar";
    bar.innerHTML = `
      <div class="erp-wiz-steps-wrap">
        <span class="erp-doc-status-pill tone-draft" role="status" aria-live="polite">Draft</span>
        <div class="erp-wiz-steps" role="tablist" aria-label="${esc(spec.title)} Steps"></div>
      </div>
      <div class="erp-wiz-tools">
        <button type="button" class="erp-wiz-tool-btn erp-wiz-f5" title="Open Item Master (F5)">[F5] Item Master</button>
        <button type="button" class="erp-wiz-tool-btn erp-wiz-browse" title="Browse & search saved records">Browse Records</button>
        <button type="button" class="erp-wiz-tool-btn erp-wiz-mode-toggle" title="Toggle between 3-Step Wizard and All Steps on one screen"></button>
      </div>
    `;
    titleEl.after(bar);

    const statusPill = bar.querySelector(".erp-doc-status-pill");
    const saveBtn = section.querySelector("button[id$='-save'], button[id$='-btn-save']");
    const modBtn = section.querySelector("button[id$='-modify'], button[id$='-btn-modify']");
    const delBtn = section.querySelector("button[id$='-delete'], button[id$='-btn-delete']");
    function syncStatusPill() {
      if (!statusPill) return;
      const lockBanner = section.querySelector("#grn-lock-banner:not([hidden])");
      const docMode = section.dataset.docMode || "";
      let label = "Draft";
      let tone = "draft";
      if (lockBanner) {
        label = "Locked";
        tone = "locked";
      } else if (docMode === "view") {
        label = "Saved";
        tone = "saved";
      } else if (docMode === "modify") {
        label = "Editing";
        tone = "edit";
      } else if (docMode === "new") {
        label = "Draft";
        tone = "draft";
      } else if (saveBtn && saveBtn.disabled && (!modBtn || !modBtn.disabled)) {
        label = "Saved";
        tone = "saved";
      } else if (saveBtn && !saveBtn.disabled && modBtn && modBtn.disabled && delBtn && !delBtn.disabled) {
        label = "Editing";
        tone = "edit";
      }
      if (statusPill.textContent !== label) {
        statusPill.textContent = label;
      }
      const nextCls = `erp-doc-status-pill tone-${tone}`;
      if (statusPill.className !== nextCls) {
        statusPill.className = nextCls;
      }
    }

    const errorBar = document.createElement("div");
    errorBar.className = "erp-wiz-error";
    errorBar.hidden = true;
    errorBar.setAttribute("role", "alert");
    bar.after(errorBar);

    let errTimer = null;
    function clearFieldErrors() {
      section.querySelectorAll(".input-error").forEach((el) => el.classList.remove("input-error"));
      section.querySelectorAll(".erp-field-error").forEach((el) => el.remove());
    }
    function markFieldError(el, msg) {
      if (!el) return;
      el.classList.add("input-error");
      const err = document.createElement("span");
      err.className = "erp-field-error";
      err.setAttribute("role", "alert");
      err.textContent = msg;
      el.insertAdjacentElement("afterend", err);
    }
    function clearWizError() {
      clearTimeout(errTimer);
      errorBar.hidden = true;
      errorBar.textContent = "";
      clearFieldErrors();
    }
    function showWizError(msg) {
      errorBar.textContent = msg;
      errorBar.hidden = false;
      clearTimeout(errTimer);
      errTimer = setTimeout(clearWizError, 5000);
    }

    const stepsContainer = bar.querySelector(".erp-wiz-steps");
    const browseBtn = bar.querySelector(".erp-wiz-browse");
    const f5Btn = bar.querySelector(".erp-wiz-f5");
    const modeBtn = bar.querySelector(".erp-wiz-mode-toggle");

    // 2. Create Step 1 Items Preview & Quick-Jump Card + Step 3 Review Card (before footer)
    const footerEl = section.querySelector(spec.footerSelector);
    const itemsBridge = document.createElement("div");
    itemsBridge.className = "erp-wiz-items-bridge";
    itemsBridge.innerHTML = `
      <div class="erp-wiz-bridge-info">
        <div class="erp-wiz-bridge-title">
          <span>Line Items</span>
          <span class="erp-wiz-count-pill">0 items</span>
        </div>
        <div class="erp-wiz-bridge-body"></div>
      </div>
      <button type="button" class="btn erp-btn-primary erp-wiz-jump-items">+ Add Items (Step 2) -&gt;</button>
    `;
    const bridgeCountPill = itemsBridge.querySelector(".erp-wiz-count-pill");
    const bridgeBody = itemsBridge.querySelector(".erp-wiz-bridge-body");
    const bridgeJumpBtn = itemsBridge.querySelector(".erp-wiz-jump-items");
    bridgeJumpBtn.addEventListener("click", () => {
      if (!tryGoToStep(1)) return;
      const targetSel = spec.steps[1] && spec.steps[1].selectors[0];
      const targetRoot = targetSel ? section.querySelector(targetSel) : null;
      if (targetRoot) {
        const focusEl = targetRoot.querySelector("[data-code='0'], [data-field='code'], input, button.erp-btn-add-line");
        if (focusEl && !focusEl.disabled) focusEl.focus({ preventScroll: true });
      }
    });

    const reviewCard = document.createElement("div");
    reviewCard.className = "erp-wiz-review-box";
    if (footerEl && footerEl.parentNode) {
      footerEl.parentNode.insertBefore(itemsBridge, footerEl);
      footerEl.parentNode.insertBefore(reviewCard, footerEl);
    } else {
      section.appendChild(itemsBridge);
      section.appendChild(reviewCard);
    }

    function readGridPreview() {
      const gridSel = spec.steps[1] && spec.steps[1].selectors[0];
      const gridRoot = gridSel ? section.querySelector(gridSel) : null;
      if (!gridRoot) return [];
      const rows = Array.from(gridRoot.querySelectorAll("tbody tr"));
      const items = [];
      rows.forEach((tr) => {
        const codeEl = tr.querySelector("input[data-code], input[data-field='code'], td:nth-child(2) input");
        if (codeEl) {
          const codeVal = String(codeEl.value || "").trim();
          if (!codeVal) return;
          const qtyEl = tr.querySelector("input[data-qty], input[data-moq], input[data-field='qty'], input[data-field='moq']");
          const qtyVal = qtyEl ? String(qtyEl.value || "").trim() : "";
          items.push(qtyVal ? `${codeVal} (${qtyVal})` : codeVal);
          return;
        }
        const cloneCells = Array.from(tr.cells).map((c) => {
          const clone = c.cloneNode(true);
          clone.querySelectorAll("button").forEach((b) => b.remove());
          return clone.textContent.trim();
        }).filter(Boolean);
        if (cloneCells.length > 1) items.push(cloneCells[1]);
      });
      return items;
    }

    function updateItemsBridge() {
      const items = readGridPreview();
      const count = items.length;
      const isInvoice = sectionId === "invoice-mfg";
      const btnLabel = isInvoice
        ? "View / Check Items ->"
        : (count > 0 ? `Edit Items (${count}) ->` : "+ Add Items (Step 2) ->");
      const previewHtml = count > 0
        ? `<div class="erp-wiz-chips">${items.slice(0, 5).map((t) => `<span class="erp-wiz-chip">${esc(t)}</span>`).join("")}${count > 5 ? `<span class="erp-wiz-chip muted">+${count - 5} more</span>` : ""}</div>`
        : `<p class="erp-wiz-bridge-hint">${isInvoice ? "Select a Customer and one or more DCs above, then review invoice items in Step 2." : "No items added yet. Click '+ Add Items (Step 2)' to enter item codes, quantities, and rates."}</p>`;

      bridgeCountPill.textContent = `${count} ${count === 1 ? "item" : "items"}`;
      bridgeBody.innerHTML = previewHtml;
      bridgeJumpBtn.textContent = btnLabel;
    }

    // 3. Inject Prev / Next step buttons + Next-Step Hint + More Actions overflow menu inside footer bar
    let stepNavWrap = null;
    let nextHintEl = null;
    let moreMenuEl = null;
    let moreBtnEl = null;
    if (footerEl) {
      stepNavWrap = document.createElement("div");
      stepNavWrap.className = "erp-wiz-footer-nav";
      stepNavWrap.innerHTML = `
        <button type="button" class="btn erp-wiz-prev">Back</button>
        <span class="erp-next-step-hint" aria-live="polite"></span>
        <button type="button" class="btn erp-wiz-next">Next Step -&gt;</button>
      `;
      nextHintEl = stepNavWrap.querySelector(".erp-next-step-hint");
      footerEl.insertBefore(stepNavWrap, footerEl.firstChild);
      stepNavWrap.querySelector(".erp-wiz-prev").addEventListener("click", () => {
        if (activeStepIdx > 0) tryGoToStep(activeStepIdx - 1);
      });
      stepNavWrap.querySelector(".erp-wiz-next").addEventListener("click", () => {
        if (activeStepIdx < spec.steps.length - 1) tryGoToStep(activeStepIdx + 1);
      });

      // Group secondary footer buttons into a single-ID "More Actions" ARIA menu (zero duplicate IDs)
      const keepVisibleRe = /(^|[-_])(save|print|tax-print|close|btn-close|prev|next)$/;
      const candidateBtns = Array.from(footerEl.querySelectorAll("button[id]")).filter((b) => {
        if (b.closest(".erp-wiz-footer-nav")) return false;
        const bid = String(b.id || "").toLowerCase();
        if (keepVisibleRe.test(bid) || bid.includes("-save") || bid.endsWith("-print") || bid.endsWith("-printer") || bid.endsWith("-close")) return false;
        return true;
      });
      if (candidateBtns.length >= 3) {
        const moreWrap = document.createElement("div");
        moreWrap.className = "erp-more-actions-wrap";
        moreBtnEl = document.createElement("button");
        moreBtnEl.type = "button";
        moreBtnEl.className = "btn erp-more-actions-btn";
        moreBtnEl.setAttribute("aria-haspopup", "menu");
        moreBtnEl.setAttribute("aria-expanded", "false");
        moreBtnEl.textContent = "More Actions";
        moreMenuEl = document.createElement("div");
        moreMenuEl.className = "erp-more-actions-menu";
        moreMenuEl.setAttribute("role", "menu");
        moreMenuEl.hidden = true;

        const dangerBtns = [];
        candidateBtns.forEach((b) => {
          b.setAttribute("role", "menuitem");
          b.classList.add("erp-more-menu-item");
          if (/delete/i.test(b.id || b.textContent || "")) dangerBtns.push(b);
          else moreMenuEl.appendChild(b);
        });
        if (dangerBtns.length) {
          const sep = document.createElement("div");
          sep.className = "erp-more-menu-sep";
          sep.setAttribute("role", "separator");
          moreMenuEl.appendChild(sep);
          dangerBtns.forEach((b) => moreMenuEl.appendChild(b));
        }

        moreWrap.append(moreBtnEl, moreMenuEl);
        footerEl.insertBefore(moreWrap, stepNavWrap.nextSibling);

        const closeMore = () => {
          moreMenuEl.hidden = true;
          moreBtnEl.setAttribute("aria-expanded", "false");
        };
        moreBtnEl.addEventListener("click", (e) => {
          e.stopPropagation();
          const opening = moreMenuEl.hidden;
          moreMenuEl.hidden = !opening;
          moreBtnEl.setAttribute("aria-expanded", opening ? "true" : "false");
          if (opening) {
            const firstItem = moreMenuEl.querySelector("button:not(:disabled)");
            if (firstItem) firstItem.focus();
          }
        });
        moreMenuEl.addEventListener("click", () => closeMore());
        moreMenuEl.addEventListener("keydown", (e) => {
          if (e.key === "Escape" && !moreMenuEl.hidden) { e.stopPropagation(); closeMore(); moreBtnEl.focus(); }
        });
        document.addEventListener("click", (e) => {
          if (!moreWrap.contains(e.target)) closeMore();
        });
      }
    }

    // 4. Render clickable connected step pills
    spec.steps.forEach((step, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "erp-wiz-step-btn";
      btn.innerHTML = `<span class="erp-step-dot" aria-hidden="true">${idx + 1}</span><span class="erp-step-label">${esc(step.label.replace(/^\d+\.\s*/, ""))}</span>`;
      btn.setAttribute("role", "tab");
      btn.addEventListener("click", () => tryGoToStep(idx));
      stepsContainer.appendChild(btn);
    });

    function validateStep(stepIdx) {
      clearFieldErrors();
      if (stepIdx === 0) {
        const partySel = FIRST_SELECTION_MAP[sectionId];
        const partyEl = partySel ? section.querySelector(partySel) : null;
        if (partyEl && (!String(partyEl.value || "").trim() || String(partyEl.value).trim() === "0")) {
          const msg = "Please select a Vendor / Customer before moving to Step 2.";
          markFieldError(partyEl, "Required selection");
          try { partyEl.focus({ preventScroll: true }); } catch { partyEl.focus(); }
          partyEl.classList.remove("erp-start-pulse");
          void partyEl.offsetWidth;
          partyEl.classList.add("erp-start-pulse");
          return msg;
        }
        if (sectionId === "invoice-mfg") {
          const dcSelect = section.querySelector("#invmfg-dcs");
          const selectedDcs = dcSelect ? Array.from(dcSelect.selectedOptions || []).filter((o) => o.value) : [];
          if (selectedDcs.length === 0) {
            const checklist = section.querySelector("#invmfg-dc-checklist") || dcSelect;
            markFieldError(checklist, "Select at least one Delivery Challan");
            return "Please select at least one Delivery Challan before moving to Invoice Line Items.";
          }
        }
      }
      if (stepIdx === 1) {
        // Scheduled PO (#po-sch) may be saved without line items
        if (sectionId === "po" && section.querySelector("#po-sch")?.checked) {
          return "";
        }
        const gridSel = spec.steps[1] && spec.steps[1].selectors[0];
        const gridRoot = gridSel ? section.querySelector(gridSel) : null;
        if (gridRoot) {
          const rows = Array.from(gridRoot.querySelectorAll("tbody tr"));
          let validCount = 0;
          let firstMissing = null;
          for (const tr of rows) {
            if (sectionId === "invoice-mfg") {
              const qtyCell = tr.querySelector(".invmfg-line-qty, td[data-qty], td:nth-child(4)");
              const qtyVal = qtyCell ? Number(String(qtyCell.textContent || "").replace(/[^0-9.-]/g, "")) : 0;
              if (qtyVal > 0) validCount++;
              continue;
            }
            const codeEl = tr.querySelector("input[data-code], input[data-field='code'], td:nth-child(2) input");
            if (codeEl) {
              const codeVal = String(codeEl.value || "").trim();
              const qtyEl = tr.querySelector("input[data-qty], input[data-moq], input[data-field='qty'], input[data-field='moq'], input[type='number']");
              const qtyVal = qtyEl ? Number(qtyEl.value || 0) : 1;
              if (codeVal && qtyVal > 0) {
                validCount++;
              } else if (!firstMissing) {
                firstMissing = !codeVal ? codeEl : qtyEl;
              }
            } else {
              const txt = tr.textContent.replace(/\s+/g, " ").trim();
              if (!txt || /no items|no pending|click/i.test(txt)) continue;
              const qtyEls = Array.from(tr.querySelectorAll("input[type='number'], input[data-qty]"));
              const qtyEl = (sectionId === "grn" && qtyEls.length > 1) ? qtyEls[1] : qtyEls[0];
              if (qtyEl && Number(qtyEl.value || 0) <= 0) {
                if (!firstMissing) firstMissing = qtyEl;
                continue;
              }
              validCount++;
            }
          }
          if (validCount === 0) {
            const target = firstMissing || gridRoot.querySelector("button.erp-btn-add-line, input");
            if (target && !target.disabled) {
              markFieldError(target, "Item & Qty > 0 required");
              try { target.focus({ preventScroll: true }); } catch { target.focus(); }
            }
            return "Please add at least one item with Qty > 0 before moving to Review.";
          }
        }
      }
      return "";
    }

    function tryGoToStep(targetIdx) {
      if (isAllStepsMode() || targetIdx <= activeStepIdx) {
        clearWizError();
        setStep(targetIdx);
        return true;
      }
      for (let s = activeStepIdx; s < targetIdx; s++) {
        const msg = validateStep(s);
        if (msg) {
          if (s !== activeStepIdx) setStep(s);
          showWizError(msg);
          return false;
        }
      }
      clearWizError();
      setStep(targetIdx);
      return true;
    }

    function updateReviewCard() {
      const s = spec.summaryFields();
      reviewCard.innerHTML = `
        <div class="erp-wiz-review-head">
          <span>Document Summary — Review Before Saving / Printing</span>
        </div>
        <div class="erp-wiz-review-grid">
          <div><small>Party</small><strong>${esc(s.party || "(Not Selected)")}</strong></div>
          <div><small>Document No.</small><strong class="mono">${esc(s.docNo || "New")}</strong></div>
          <div><small>Date</small><strong class="mono">${esc(s.date || "-")}</strong></div>
          <div><small>Reference / PO / DC</small><strong>${esc(s.ref || "-")}</strong></div>
          <div><small>Value / Target</small><strong class="mono">${esc(s.total || "-")}</strong></div>
          <div><small>Notes / Remarks</small><strong>${esc(s.notes || "-")}</strong></div>
        </div>
      `;
    }

    function setStep(idx) {
      activeStepIdx = idx;
      const allMode = isAllStepsMode();

      modeBtn.textContent = allMode ? "Wizard Mode" : "All Steps View";
      modeBtn.classList.toggle("is-active", allMode);
      modeBtn.hidden = allMode;
      stepsContainer.hidden = allMode;

      const stepBtns = stepsContainer.querySelectorAll(".erp-wiz-step-btn");
      stepBtns.forEach((b, i) => {
        const current = !allMode && i === activeStepIdx;
        const done = !allMode && i < activeStepIdx;
        const upcoming = !allMode && i > activeStepIdx;
        b.classList.toggle("is-active", current);
        b.classList.toggle("is-done", done);
        b.classList.toggle("is-upcoming", upcoming);
        b.setAttribute("aria-selected", current ? "true" : "false");
        if (current) b.setAttribute("aria-current", "step");
        else b.removeAttribute("aria-current");
        const dot = b.querySelector(".erp-step-dot");
        if (dot) dot.textContent = done ? "✓" : String(i + 1);
      });

      spec.steps.forEach((step, i) => {
        const show = allMode || i === activeStepIdx;
        step.selectors.forEach((sel) => {
          section.querySelectorAll(sel).forEach((el) => {
            el.classList.toggle("wiz-step-hidden", !show);
          });
        });
      });

      const showBridge = !allMode && activeStepIdx === 0;
      itemsBridge.classList.toggle("wiz-step-hidden", !showBridge);
      if (showBridge) updateItemsBridge();

      const showReview = !allMode && activeStepIdx === spec.steps.length - 1;
      reviewCard.classList.toggle("wiz-step-hidden", !showReview);
      if (showReview) updateReviewCard();

      if (stepNavWrap) {
        stepNavWrap.hidden = allMode;
        if (allMode) stepNavWrap.style.setProperty("display", "none", "important");
        else stepNavWrap.style.removeProperty("display");
        const prevBtn = stepNavWrap.querySelector(".erp-wiz-prev");
        const nextBtn = stepNavWrap.querySelector(".erp-wiz-next");
        const isLast = activeStepIdx >= spec.steps.length - 1;
        const nextStep = !isLast ? spec.steps[activeStepIdx + 1] : null;
        prevBtn.disabled = activeStepIdx === 0;
        prevBtn.hidden = activeStepIdx === 0;
        nextBtn.hidden = isLast;
        if (isLast) nextBtn.style.setProperty("display", "none", "important");
        else {
          nextBtn.style.removeProperty("display");
          const cleanNext = nextStep ? nextStep.label.replace(/^\d+\.\s*/, "") : "Next";
          nextBtn.textContent = `Next: ${cleanNext} ->`;
        }
        nextBtn.classList.toggle("erp-btn-primary", !isLast);
        if (saveBtn) {
          saveBtn.classList.toggle("erp-btn-primary", allMode || isLast);
        }
        if (nextHintEl) {
          nextHintEl.textContent = isLast
            ? "Final step: Review summary and Save"
            : `Next: ${nextStep ? nextStep.label : ""}`;
        }
      }

      syncStatusPill();
      section.scrollTop = 0;
    }

    section._erpJumpToReview = () => {
      if (!isAllStepsMode()) setStep(spec.steps.length - 1);
      syncStatusPill();
    };
    section._erpSyncStatus = syncStatusPill;

    section.addEventListener("input", () => { clearWizError(); syncStatusPill(); });
    section.addEventListener("change", () => { clearWizError(); syncStatusPill(); });

    let bridgeTimer = null;
    const scheduleBridgeSync = (records) => {
      if (Array.isArray(records) && records.every((r) => r.target && r.target.closest && r.target.closest(".erp-wizard-bar, .erp-wiz-error, .erp-items-bridge"))) {
        return;
      }
      if (bridgeTimer) return;
      bridgeTimer = setTimeout(() => {
        bridgeTimer = null;
        syncStatusPill();
        if (!isAllStepsMode() && activeStepIdx === 0) updateItemsBridge();
      }, 60);
    };
    section.addEventListener("change", () => scheduleBridgeSync());
    new MutationObserver((records) => scheduleBridgeSync(records)).observe(section, { subtree: true, childList: true });

    browseBtn.addEventListener("click", () => openRegisterFor(spec, sectionId));
    f5Btn.addEventListener("click", () => {
      if (typeof window.openItemMaster === "function") window.openItemMaster();
      else if (typeof window.openItem === "function") window.openItem();
    });
    modeBtn.addEventListener("click", () => {
      const nextAll = !isAllStepsMode();
      try {
        localStorage.setItem(MODE_STORAGE_KEY, nextAll ? "1" : "0");
      } catch {}
      setStep(activeStepIdx);
    });

    // Reset back to Step 1 neatly when New button is clicked
    section._erpResetWizard = () => {
      if (!isAllStepsMode()) setStep(0);
    };
    const newBtn = section.querySelector("button[id$='-new'], button[id$='-btn-new']");
    if (newBtn) {
      newBtn.addEventListener("click", () => {
        section._erpResetWizard();
      });
    }

    // Observe save/modify/lock state attributes so status pill updates immediately
    const attrObs = new MutationObserver(() => syncStatusPill());
    if (saveBtn) attrObs.observe(saveBtn, { attributes: true, attributeFilter: ["disabled"] });
    if (modBtn) attrObs.observe(modBtn, { attributes: true, attributeFilter: ["disabled"] });
    const lockEl = section.querySelector("#grn-lock-banner");
    if (lockEl) attrObs.observe(lockEl, { attributes: true, attributeFilter: ["hidden"] });
    if (delBtn) delBtn.classList.add("erp-btn-danger");

    setStep(0);
  }

  function triggerSearch(inputSelector, btnSelector, val) {
    const inp = document.querySelector(inputSelector);
    if (!inp) return;
    inp.value = val;
    if (btnSelector) {
      const btn = document.querySelector(btnSelector);
      if (btn) {
        btn.click();
        return;
      }
    }
    inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  }

  function dispatchBrowseSelect(sectionId, lookupValue) {
    window.dispatchEvent(new CustomEvent("erp:browse-select", {
      detail: { sectionId, lookupValue }
    }));
  }

  const BROWSE_ONLY_SPECS = {
    scnpurch: { docType: "scnpurch", title: "Purchase SCN", findAction: (v) => triggerSearch("#scnpurch-search-id", "#scnpurch-btn-search", v) },
    invpurch: { docType: "invpurch", title: "Purchase Invoice (Inwards)", findAction: (v) => triggerSearch("#invpurch-search-no", "#invpurch-btn-search", v) },
    mfgpo: { docType: "mfgpo", title: "Manufacturing PO (Inwards)", findAction: (v) => triggerSearch("#mfgpo-search-no", "#mfgpo-btn-find", v) },
    "labour-po": { docType: "labour-po", title: "Labour Work Order", findAction: (v) => triggerSearch("#labpo-search-no", "#labpo-btn-find", v) },
    "labour-dc-in": { docType: "labour-dc-in", title: "Labour DC Inwards", findAction: (v) => triggerSearch("#dcin-search-no", "#dcin-btn-find", v) },
    "labour-dc-out": { docType: "labour-dc-out", title: "Labour DC Outwards", findAction: (v) => triggerSearch("#dcout-search-no", "#dcout-btn-find", v) },
    "labour-invoice": { docType: "labour-invoice", title: "Labour Invoice", findAction: (v) => triggerSearch("#invlab-search-no", "#invlab-btn-find", v) },
    "subcon-po": { docType: "subcon-po", title: "Subcontract Work Order", findAction: (v) => triggerSearch("#subconpo-search-no", "#subconpo-btn-find", v) },
    "subcon-dc-out": { docType: "subcon-dc-out", title: "Subcontract DC Outwards", findAction: (v) => triggerSearch("#subcondcout-search-dcno", null, v) },
    "subcon-dc-in": { docType: "subcon-dc-in", title: "Subcontract DC Inwards", findAction: (v) => triggerSearch("#subcondcin-txt-go", "#subcondcin-btn-go", v) },
    "subcon-scn": { docType: "subcon-scn", title: "Subcontract SCN", findAction: (v) => triggerSearch("#subcon-scn-search-id", "#subcon-scn-btn-search", v) },
    "subcon-invoice": { docType: "subcon-invoice", title: "Subcontract Invoice (Inwards)", findAction: (v) => triggerSearch("#subcon-inv-search-no", "#subcon-inv-btn-search", v) },
    payments: { docType: "payments", title: "Payment Voucher", findAction: (v) => dispatchBrowseSelect("payments", v) },
    receipts: { docType: "receipts", title: "Receipt Voucher", findAction: (v) => dispatchBrowseSelect("receipts", v) },
    iwo: { docType: "iwo", title: "Internal Work Order", findAction: (v) => dispatchBrowseSelect("iwo", v) },
    issue: { docType: "issue", title: "Material Issue Note", findAction: (v) => triggerSearch("#issue-find", null, v) },
    scngen: { docType: "scngen", title: "Store Credit Note (General)", findAction: (v) => triggerSearch("#scngen-find", null, v) },
    ist: { docType: "ist", title: "Inter-Store Transfer", findAction: (v) => triggerSearch("#ist-find", null, v) },
    esti: { docType: "esti", title: "Cost Estimation", findAction: (v) => dispatchBrowseSelect("esti", v) },
    "inspection-random": { docType: "inspection-random", title: "Final Inspection (Random)", findAction: (v) => triggerSearch("#ins-search-no", "#ins-btn-search", v) },
    "inspection-inde": { docType: "inspection-inde", title: "Final Inspection (Individual)", findAction: (v) => triggerSearch("#insinde-search-no", "#insinde-btn-search", v) },
    "inspection-sc": { docType: "inspection-sc", title: "Final Inspection (Subcontract)", findAction: (v) => triggerSearch("#inssc-search-no", "#inssc-btn-find", v) },
    "inspection-in": { docType: "inspection-in", title: "Final Inspection (Common)", findAction: (v) => triggerSearch("#insin-search-no", "#insin-btn-find", v) }
  };

  function enhanceBrowseHeader(sectionId, spec) {
    const section = document.getElementById(sectionId);
    if (!section || section.dataset.browseReady === "true") return;
    const header = section.querySelector(".invpurch-titlebar, .mfgpo-titlebar, .scnpurch-titlebar, .invmfg-titlebar, :scope > h1");
    if (!header) return;
    section.dataset.browseReady = "true";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "erp-browse-header-btn";
    btn.textContent = "Browse Records";
    btn.title = `Browse & search saved ${spec.title} records`;
    btn.addEventListener("click", () => openRegisterFor(spec));

    const anchor = header.querySelector(".invpurch-title-right, .mfgpo-title-right, .scnpurch-close-btn, .invmfg-close-btn, .window-close-btn-top");
    if (anchor && anchor.parentNode === header) {
      header.insertBefore(btn, anchor);
    } else {
      header.appendChild(btn);
    }
  }

  const FIRST_SELECTION_MAP = {
    enq: "#enq-vendor",
    po: "#po-vendor",
    grn: "#grn-vendor",
    quote: "#quote-cust",
    dc: "#dc-cust",
    "invoice-mfg": "#invmfg-cust",
    scnpurch: "#scnpurch-grn-id",
    invpurch: "#invpurch-vendor",
    mfgpo: "#mfgpo-cust",
    "labour-po": "#labpo-cust",
    "labour-dc-in": "#dcin-cust",
    "labour-dc-out": "#dcout-cust",
    "labour-invoice": "#invlab-cust",
    "subcon-po": "#subconpo-supp",
    "subcon-dc-out": "#subcondcout-supp",
    "subcon-dc-in": "#subcondcin-supp",
    "subcon-scn": "#subcon-scn-dc-id",
    "subcon-invoice": "#subcon-inv-supp",
    payments: "#pay-exp-type",
    receipts: "#recp-inc-type",
    iwo: "#iwo-whom",
    issue: "#issue-store",
    scngen: "#scngen-store",
    ist: "#ist-from",
    esti: "#esti-cust",
    "inspection-random": "#ins-dc-type",
    "inspection-inde": "#insinde-sno",
    "inspection-sc": "#inssc-dc-type",
    "inspection-in": "#insin-cust"
  };

  function focusFirstSelection(section) {
    if (!section || section.hidden) return;
    const stage = document.querySelector(".stage");
    if (stage) stage.scrollTop = 0;
    section.scrollTop = 0;

    const preferredSel = FIRST_SELECTION_MAP[section.id];
    let target = preferredSel ? section.querySelector(preferredSel) : null;
    if (!target || target.disabled || target.offsetParent === null) {
      target = Array.from(section.querySelectorAll("select, input:not([type='hidden']):not([type='search']):not([readonly])"))
        .find((el) => !el.disabled && el.offsetParent !== null && !/(-find|search)/i.test(el.id || ""));
    }
    if (!target) return;

    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
    target.classList.remove("erp-start-pulse");
    void target.offsetWidth;
    target.classList.add("erp-start-pulse");
    clearTimeout(target._erpPulseTimer);
    target._erpPulseTimer = setTimeout(() => target.classList.remove("erp-start-pulse"), 1400);
  }

  function startFormFresh(section) {
    if (!section || section.hidden) return;
    if (typeof section._erpCancelFresh === "function") {
      section._erpCancelFresh();
    }
    if (window._erpCarryForwardActive) {
      window._erpCarryForwardActive = false;
      if (typeof section._erpResetWizard === "function") section._erpResetWizard();
      if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(section);
      return;
    }

    if (typeof section._erpResetWizard === "function") {
      section._erpResetWizard();
    }
    if (typeof window.erpActivatePanel === "function") {
      window.erpActivatePanel(section);
    }

    const newBtn = section.querySelector("button[id$='-new'], button[id$='-btn-new']");
    const saveBtn = section.querySelector("button[id$='-save'], button[id$='-btn-save']");
    const alreadyNew = section.dataset.openingNew === "1"
      || section.dataset.docMode === "new"
      || Boolean(newBtn && newBtn.disabled && saveBtn && !saveBtn.disabled);

    if (alreadyNew) {
      setTimeout(() => {
        if (!section.hidden && (!document.activeElement || !section.contains(document.activeElement))) {
          focusFirstSelection(section);
        }
      }, 40);
      return;
    }

    let finished = false;
    let userInteracted = false;
    let maxTimer = null;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      clearTimeout(maxTimer);
      if (observer) observer.disconnect();
      section.removeEventListener("pointerdown", markInteracted, true);
      section.removeEventListener("keydown", markInteracted, true);
      section.removeEventListener("input", markInteracted, true);
      section.removeEventListener("change", markInteracted, true);
      window.removeEventListener("erp:browse-select", onBrowseSelect);
      if (section._erpCancelFresh === cleanup) delete section._erpCancelFresh;
    };

    const markInteracted = (ev) => {
      if (ev && ev.isTrusted === false && ev.type === "change") return;
      userInteracted = true;
      cleanup();
    };

    const onBrowseSelect = (ev) => {
      if (!ev?.detail?.sectionId || ev.detail.sectionId === section.id) {
        userInteracted = true;
        cleanup();
      }
    };

    const tryClickNew = () => {
      if (finished) return;
      if (userInteracted || section.hidden || window._erpCarryForwardActive) {
        cleanup();
        return;
      }
      if (section.dataset.openingNew === "1" || section.dataset.docMode === "new") {
        cleanup();
        return;
      }
      if (newBtn && !newBtn.disabled && !newBtn.hidden) {
        cleanup();
        newBtn.click();
        if (typeof section._erpResetWizard === "function") section._erpResetWizard();
        if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(section);
        setTimeout(() => {
          if (!section.hidden && (!document.activeElement || !section.contains(document.activeElement))) {
            focusFirstSelection(section);
          }
        }, 40);
      }
    };

    section._erpCancelFresh = cleanup;
    section.addEventListener("pointerdown", markInteracted, true);
    section.addEventListener("keydown", markInteracted, true);
    section.addEventListener("input", markInteracted, true);
    section.addEventListener("change", markInteracted, true);
    window.addEventListener("erp:browse-select", onBrowseSelect);

    const observer = newBtn
      ? new MutationObserver(() => tryClickNew())
      : null;
    if (observer && newBtn) {
      observer.observe(newBtn, { attributes: true, attributeFilter: ["disabled"] });
    }
    maxTimer = setTimeout(cleanup, 600);
    setTimeout(tryClickNew, 0);
  }

  function enableEnterNextField(section) {
    if (!section || section.dataset.enterNavReady === "true") return;
    section.dataset.enterNavReady = "true";
    section.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const t = e.target;
      if (!t || !t.matches("input, select")) return;
      if (t.type === "search" || /(-find|search)/i.test(t.id || "")) return;
      if (t.closest("textarea, button, table, .item-menu, .erp-register-panel, .erp-wizard-bar")) return;

      const fields = Array.from(section.querySelectorAll("input:not([type='hidden']):not([type='search']), select"))
        .filter((el) => {
          if (el.disabled || el.readOnly) return false;
          if (el.offsetParent === null) return false;
          if (/(-find|search)/i.test(el.id || "")) return false;
          if (el.closest("table, .erp-wizard-bar, .actions, .mfgpo-actions, .invmfg-actions")) return false;
          return true;
        });
      const idx = fields.indexOf(t);
      if (idx >= 0 && idx + 1 < fields.length) {
        e.preventDefault();
        fields[idx + 1].focus();
      }
    });
  }

  const FORM_TO_SECTION_MAP = {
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
    frmPayments: "payments",
    frmReceipts: "receipts",
    frmProdnWOIssue: "iwo",
    frmStockIssue: "issue",
    frmSCNGen: "scngen",
    frmStoreInterTrans: "ist",
    frmEstimation: "esti",
    frmInspection: "inspection-random",
    frmInspectionInde: "inspection-inde",
    frmInspectionSC: "inspection-sc",
    frmInspectionIn: "inspection-in"
  };

  const URL_TO_SECTION_MAP = {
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
    "/api/payments/save": "payments",
    "/api/receipts/save": "receipts",
    "/api/iwo/save": "iwo",
    "/api/issue/save": "issue",
    "/api/scngen/save": "scngen",
    "/api/ist/save": "ist",
    "/api/esti/save": "esti",
    "/api/inspection/save": "inspection-random",
    "/api/inspection-inde/save": "inspection-inde",
    "/api/inspection-sc/save": "inspection-sc",
    "/api/inspection-in/save": "inspection-in"
  };

  const CLOSE_FN_MAP = {
    enq: () => window.closeEnq?.(),
    po: () => window.closePo?.(),
    grn: () => window.closeGrn?.(),
    quote: () => window.closeQuote?.(),
    dc: () => window.closeDC?.(),
    "invoice-mfg": () => window.closeInvoiceMfg?.()
  };

  const NEXT_FLOW_MAP = {
    enq: { nextForm: "frmPurchasePO", nextLabel: "Purchase Order", customNext: () => {
      const ctx = typeof window.getEnqContext === "function" ? window.getEnqContext() : null;
      const enqId = Number(ctx?.enqId || document.getElementById("enq-id")?.value || 0);
      if (enqId > 0 && typeof window.openPoFromEnquiry === "function") {
        window._erpCarryForwardActive = true;
        window.openPoFromEnquiry(enqId);
        return true;
      }
      return false;
    } },
    po: { nextForm: "frmPurchaseGRN", nextLabel: "Goods Receipt Note (GRN)", customNext: () => {
      const ctx = typeof window.getPoContext === "function" ? window.getPoContext() : null;
      if (ctx && typeof window.openGrnFromPo === "function") {
        window._erpCarryForwardActive = true;
        window.openGrnFromPo(ctx);
        return true;
      }
      return false;
    } },
    grn: { nextForm: "frmPurchStoreCrNote", nextLabel: "Purchase SCN", customNext: () => {
      const ctx = typeof window.getGrnContext === "function" ? window.getGrnContext() : null;
      if (ctx && typeof window.openScnPurchFromGrn === "function") {
        window._erpCarryForwardActive = true;
        window.openScnPurchFromGrn(ctx);
        return true;
      }
      return false;
    } },
    scnpurch: { nextForm: "frmInvoicePurch", nextLabel: "Purchase Invoice" },
    invpurch: { nextForm: "NEW", nextLabel: "New Purchase Invoice" },
    esti: { nextForm: "frmQuote", nextLabel: "Quotation" },
    quote: { nextForm: "frmMfgPO", nextLabel: "Manufacturing PO (Inwards)", customNext: () => {
      const ctx = typeof window.getQuoteContext === "function" ? window.getQuoteContext() : null;
      if (ctx && typeof window.openMfgPoFromQuote === "function") {
        window._erpCarryForwardActive = true;
        window.openMfgPoFromQuote(ctx);
        return true;
      }
      return false;
    } },
    mfgpo: { nextForm: "frmDC", nextLabel: "Delivery Challan", customNext: () => {
      const ctx = typeof window.getMfgPoContext === "function" ? window.getMfgPoContext() : null;
      if (ctx && typeof window.openDcFromMfgPo === "function") {
        window._erpCarryForwardActive = true;
        window.openDcFromMfgPo(ctx);
        return true;
      }
      return false;
    } },
    dc: { nextForm: "frmInvoice", nextLabel: "Manufacturing Invoice", customNext: () => {
      const ctx = typeof window.getDcContext === "function" ? window.getDcContext() : null;
      if (ctx && typeof window.openInvoiceMfgFromDc === "function") {
        window._erpCarryForwardActive = true;
        window.openInvoiceMfgFromDc(ctx);
        return true;
      }
      return false;
    } },
    "invoice-mfg": { nextForm: "frmReceipts", nextLabel: "Receipt Voucher", customNext: () => {
      const ctx = typeof window.getInvoiceMfgContext === "function" ? window.getInvoiceMfgContext() : null;
      if (ctx && typeof window.openCashflowHub === "function") {
        window._erpCarryForwardActive = true;
        window.openCashflowHub("voucher", "Receipt", ctx);
        return true;
      }
      if (ctx && typeof window.openReceiptsFromInvoice === "function") {
        window._erpCarryForwardActive = true;
        window.openReceiptsFromInvoice(ctx);
        return true;
      }
      return false;
    } },
    "labour-po": { nextForm: "frmDCIncoming", nextLabel: "Labour DC Inwards" },
    "labour-dc-in": { nextForm: "frmDCOutgoing", nextLabel: "Labour DC Outwards" },
    "labour-dc-out": { nextForm: "frmInvoiceL", nextLabel: "Labour Invoice" },
    "labour-invoice": { nextForm: "NEW", nextLabel: "New Labour Invoice" },
    "subcon-po": { nextForm: "frmDCSubConOut", nextLabel: "Subcontract DC Outwards" },
    "subcon-dc-out": { nextForm: "frmDCSubConIn", nextLabel: "Subcontract DC Inwards" },
    "subcon-dc-in": { nextForm: "frmDcSubConStoreCrNote", nextLabel: "Subcontract SCN" },
    "subcon-scn": { nextForm: "frmInvoiceSC", nextLabel: "Subcontract Invoice" },
    "subcon-invoice": { nextForm: "NEW", nextLabel: "New Subcontract Invoice" },
    iwo: { nextForm: "frmStockIssue", nextLabel: "Material Issue Note" },
    issue: { nextForm: "NEW", nextLabel: "New Material Issue" },
    scngen: { nextForm: "NEW", nextLabel: "New General SCN" },
    ist: { nextForm: "NEW", nextLabel: "New Inter-Store Transfer" },
    payments: { nextForm: "NEW", nextLabel: "New Payment Voucher" },
    receipts: { nextForm: "NEW", nextLabel: "New Receipt Voucher" },
    "inspection-random": { nextForm: "NEW", nextLabel: "New Inspection Report" },
    "inspection-inde": { nextForm: "NEW", nextLabel: "New Individual Inspection" },
    "inspection-sc": { nextForm: "NEW", nextLabel: "New Subcontract Inspection" },
    "inspection-in": { nextForm: "NEW", nextLabel: "New Incoming Inspection" }
  };

  let psTrapCleanup = null;

  function closePostSaveModal() {
    const modal = document.getElementById("erp-post-save-modal");
    if (modal) modal.hidden = true;
    lastPostSaveModalAt = 0;
    lastPostSaveModalSection = "";
    if (typeof psTrapCleanup === "function") {
      psTrapCleanup();
      psTrapCleanup = null;
    }
  }

  function ensurePostSaveModal() {
    let modal = document.getElementById("erp-post-save-modal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "erp-post-save-modal";
    modal.className = "erp-register-backdrop";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="erp-post-save-panel" role="dialog" aria-modal="true" aria-labelledby="erp-ps-title">
        <div class="erp-register-head">
          <div>
            <h2 id="erp-ps-title">Record Saved</h2>
            <p id="erp-ps-sub">Choose what you would like to do next.</p>
          </div>
          <button type="button" id="erp-ps-close" class="erp-reg-close-btn" title="Stay here" aria-label="Close">×</button>
        </div>
        <div id="erp-ps-summary" class="erp-post-save-summary"></div>
        <div class="erp-post-save-actions">
          <button type="button" id="erp-ps-print-continue" class="btn erp-btn-primary erp-post-save-btn erp-post-save-btn--primary">Print &amp; Continue</button>
          <button type="button" id="erp-ps-continue" class="btn erp-post-save-btn">Continue</button>
          <button type="button" id="erp-ps-print" class="btn erp-post-save-btn">Print Only</button>
          <button type="button" id="erp-ps-new-another" class="btn erp-post-save-btn">Create Another</button>
          <button type="button" id="erp-ps-stay" class="btn erp-post-save-btn erp-post-save-btn--ghost">Stay on Screen</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closePostSaveModal();
    });
    modal.querySelector("#erp-ps-close").addEventListener("click", closePostSaveModal);
    modal.querySelector("#erp-ps-stay").addEventListener("click", closePostSaveModal);
    modal.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closePostSaveModal();
      }
    });
    return modal;
  }

  function runContinueFlow(section, cfg) {
    if (!cfg) return;
    if (cfg.nextForm === "NEW") {
      const newBtn = section.querySelector("button[id$='-new'], button[id$='-btn-new']");
      if (newBtn && !newBtn.disabled) newBtn.click();
      if (typeof section._erpResetWizard === "function") section._erpResetWizard();
      setTimeout(() => focusFirstSelection(section), 50);
      return;
    }
    const closer = CLOSE_FN_MAP[section.id];
    if (typeof closer === "function") closer();
    else section.hidden = true;
    if (typeof cfg.customNext === "function") {
      let handled = false;
      try {
        handled = Boolean(cfg.customNext());
      } finally {
        window._erpCarryForwardActive = false;
      }
      if (handled) return;
    }
    if (window.ERP_NAV && typeof window.ERP_NAV.dispatchMenuItem === "function") {
      window.ERP_NAV.dispatchMenuItem({ form: cfg.nextForm, label: cfg.nextLabel });
    }
  }

  let lastPostSaveModalAt = 0;
  let lastPostSaveModalSection = "";
  let suppressAlertTimer = null;

  function setSuppressSaveAlert(on, ttlMs = 1500) {
    if (suppressAlertTimer) {
      clearTimeout(suppressAlertTimer);
      suppressAlertTimer = null;
    }
    window._erpSuppressSaveAlert = Boolean(on);
    if (on && ttlMs > 0) {
      suppressAlertTimer = setTimeout(() => {
        suppressAlertTimer = null;
        window._erpSuppressSaveAlert = false;
      }, ttlMs);
    }
  }

  function openPostSaveModal(section) {
    if (!section || section.hidden) return;
    if (lastPostSaveModalSection === section.id && Date.now() - lastPostSaveModalAt < 1500) return;
    const cfg = NEXT_FLOW_MAP[section.id];
    if (!cfg) return;
    lastPostSaveModalAt = Date.now();
    lastPostSaveModalSection = section.id;
    setSuppressSaveAlert(true, 1200);

    const infoBox = document.getElementById("info");
    const infoTextEl = document.getElementById("info-text");
    if (infoBox && !infoBox.hidden && infoTextEl && /\b(saved|modified|stored|updated|created)\b/i.test(infoTextEl.textContent || "")) {
      const okBtn = document.getElementById("info-ok");
      if (okBtn) okBtn.click();
      else infoBox.hidden = true;
    }

    const triggerEl = document.activeElement;
    const modal = ensurePostSaveModal();
    const wSpec = WIZARD_SPECS[section.id];
    const specTitle = wSpec?.title || BROWSE_ONLY_SPECS[section.id]?.title || "Document";
    const summary = wSpec && typeof wSpec.summaryFields === "function" ? wSpec.summaryFields() : null;
    const printBtn = section.querySelector("button[id$='-print'], button[id$='-btn-print'], button[id$='-printer'], button[id$='-tax-print']");
    const hasPrint = Boolean(printBtn && !printBtn.hidden);

    const docLabel = summary?.docNo && summary.docNo !== "New" ? `${specTitle} ${summary.docNo}` : specTitle;
    modal.querySelector("#erp-ps-title").textContent = `${docLabel} Saved`;
    modal.querySelector("#erp-ps-sub").textContent = cfg.nextForm === "NEW"
      ? `Next: Start a new ${specTitle} entry or print this document.`
      : `Next in workflow: Open ${cfg.nextLabel} pre-filled with this ${specTitle}'s details. (No record will be created until you save.)`;

    const sumBox = modal.querySelector("#erp-ps-summary");
    if (summary) {
      sumBox.hidden = false;
      sumBox.innerHTML = `
        <div><small>Party</small><strong>${esc(summary.party || "-")}</strong></div>
        <div><small>Date</small><strong class="mono">${esc(summary.date || "-")}</strong></div>
        <div><small>Total / Target</small><strong class="mono">${esc(summary.total || "-")}</strong></div>
      `;
    } else {
      sumBox.hidden = true;
      sumBox.innerHTML = "";
    }

    const btnPrint = modal.querySelector("#erp-ps-print");
    const btnPrintContinue = modal.querySelector("#erp-ps-print-continue");
    const btnContinue = modal.querySelector("#erp-ps-continue");
    const btnNewAnother = modal.querySelector("#erp-ps-new-another");

    btnPrint.hidden = !hasPrint;
    btnPrintContinue.hidden = !hasPrint;
    btnPrintContinue.textContent = `Print & Continue -> ${cfg.nextLabel}`;
    btnContinue.textContent = `Continue -> ${cfg.nextLabel}`;
    btnNewAnother.textContent = `Create Another ${specTitle}`;
    btnNewAnother.hidden = cfg.nextForm === "NEW";

    btnPrint.onclick = () => {
      closePostSaveModal();
      if (printBtn) printBtn.click();
    };
    btnContinue.onclick = () => {
      closePostSaveModal();
      runContinueFlow(section, cfg);
    };
    btnNewAnother.onclick = () => {
      closePostSaveModal();
      const newBtn = section.querySelector("button[id$='-new'], button[id$='-btn-new']");
      if (newBtn && !newBtn.disabled) newBtn.click();
      if (typeof section._erpResetWizard === "function") section._erpResetWizard();
      setTimeout(() => focusFirstSelection(section), 50);
    };
    btnPrintContinue.onclick = () => {
      closePostSaveModal();
      const previewModal = document.getElementById("print-preview-modal");
      if (previewModal) {
        let sawOpen = !previewModal.hidden;
        let done = false;
        const obs = new MutationObserver(() => {
          if (!previewModal.hidden) {
            sawOpen = true;
          } else if (sawOpen && !done) {
            done = true;
            obs.disconnect();
            clearTimeout(safetyTimer);
            runContinueFlow(section, cfg);
          }
        });
        obs.observe(previewModal, { attributes: true, attributeFilter: ["hidden"] });
        const safetyTimer = setTimeout(() => {
          if (!sawOpen && !done) {
            done = true;
            obs.disconnect();
          }
        }, 5000);
      }
      if (printBtn) printBtn.click();
    };

    modal.hidden = false;
    if (typeof window.erpTrapFocus === "function") {
      if (typeof psTrapCleanup === "function") psTrapCleanup();
      psTrapCleanup = window.erpTrapFocus(modal.querySelector(".erp-post-save-panel"), triggerEl);
    }
    setTimeout(() => (hasPrint ? btnPrintContinue : btnContinue).focus(), 20);
  }

  const verifiedSaveAt = new Map();
  const MAPPED_SAVE_SECTIONS = new Set(Object.values(URL_TO_SECTION_MAP));

  function attachSaveObserver(section) {
    if (!section || section.dataset.saveObsReady === "true") return;
    const saveBtn = section.querySelector("button[id$='-save'], button[id$='-btn-save']");
    if (!saveBtn) return;
    section.dataset.saveObsReady = "true";

    let pendingSaveAt = 0;
    const clearPending = () => { pendingSaveAt = 0; };

    saveBtn.addEventListener("click", () => {
      pendingSaveAt = Date.now();
    });

    document.addEventListener("click", (e) => {
      if (!pendingSaveAt) return;
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest("#ask-no, #info-ok, .erp-wiz-browse") || t.id === "ask") {
        clearPending();
        return;
      }
      const inSecBtn = t.closest("button");
      if (inSecBtn && section.contains(inSecBtn) && inSecBtn !== saveBtn && !inSecBtn.closest("#ask-yes")) {
        const bid = String(inSecBtn.id || "");
        if (/(-new|-first|-prev|-next|-last|-find|-close|-x|-delete)$/i.test(bid)) {
          clearPending();
        }
      }
    }, true);

    document.addEventListener("erp:save-aborted", (e) => {
      if (!e?.detail?.sectionId || e.detail.sectionId === section.id) clearPending();
    });
    document.addEventListener("erp:form-opened", clearPending);
    window.addEventListener("erp:browse-select", clearPending);

    const visObs = new MutationObserver(() => {
      if (section.hidden) clearPending();
    });
    visObs.observe(section, { attributes: true, attributeFilter: ["hidden"] });

    const obs = new MutationObserver(() => {
      if (!pendingSaveAt) return;
      if (Date.now() - pendingSaveAt > 8000) {
        pendingSaveAt = 0;
        return;
      }
      const isActive = typeof window.erpGetActivePanel === "function"
        ? window.erpGetActivePanel() === section
        : !section.hidden;
      if (saveBtn.disabled && !section.hidden && isActive) {
        const requiresFetchVerify = MAPPED_SAVE_SECTIONS.has(section.id);
        pendingSaveAt = 0;
        // Mapped endpoints trigger openPostSaveModal directly from installSaveFetchHook on verified HTTP 200
        if (requiresFetchVerify) return;
        setTimeout(() => openPostSaveModal(section), 120);
      }
    });
    obs.observe(saveBtn, { attributes: true, attributeFilter: ["disabled"] });
  }

  function installSaveFetchHook() {
    if (window._erpSaveFetchHooked || typeof window.fetch !== "function") return;
    window._erpSaveFetchHooked = true;
    const origFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const resp = await origFetch(input, init);
      try {
        const urlStr = typeof input === "string" ? input : (input && input.url) || "";
        const method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
        const savePathMatch = urlStr.match(/(\/api\/[a-z0-9-]+\/save)(?:\?|$)/i);
        if (method === "POST" && savePathMatch) {
          const savePath = savePathMatch[1].toLowerCase();
          const mappedId = URL_TO_SECTION_MAP[savePath];
          if (!resp.ok) {
            setSuppressSaveAlert(false, 0);
            document.dispatchEvent(new CustomEvent("erp:save-aborted", { detail: { sectionId: mappedId } }));
            return resp;
          }
          // Set suppression synchronously before caller's `await response.json()` resolves,
          // preventing a microtask race where #info opens on top of #erp-post-save-modal.
          if (mappedId && NEXT_FLOW_MAP[mappedId]) {
            setSuppressSaveAlert(true, 1500);
          }
          const cloned = resp.clone();
          cloned.json().then((json) => {
            if (json && (json.error || json.ok === false || json.confirm || json.needsConfirm)) {
              setSuppressSaveAlert(false, 0);
              document.dispatchEvent(new CustomEvent("erp:save-aborted", { detail: { sectionId: mappedId } }));
              return;
            }
            let active = mappedId ? document.getElementById(mappedId) : null;
            if (!active || active.hidden) {
              const front = typeof window.erpGetActivePanel === "function" ? window.erpGetActivePanel() : null;
              active = (front && NEXT_FLOW_MAP[front.id] && !front.hidden)
                ? front
                : Object.keys(NEXT_FLOW_MAP).map((id) => document.getElementById(id)).find((sec) => sec && !sec.hidden);
            }
            if (!active) {
              setSuppressSaveAlert(false, 0);
              return;
            }

            verifiedSaveAt.set(active.id, Date.now());
            setSuppressSaveAlert(true, 1500);
            setTimeout(() => openPostSaveModal(active), 120);
          }).catch(() => {
            setSuppressSaveAlert(false, 0);
          });
        }
      } catch {}
      return resp;
    };
  }

  function init() {
    installSaveFetchHook();
    Object.entries(WIZARD_SPECS).forEach(([id, spec]) => enhanceSection(id, spec));
    Object.entries(BROWSE_ONLY_SPECS).forEach(([id, spec]) => enhanceBrowseHeader(id, spec));
    Object.keys(FIRST_SELECTION_MAP).forEach((id) => {
      const sec = document.getElementById(id);
      if (!sec) return;
      enableEnterNextField(sec);
      attachSaveObserver(sec);
      const newBtn = sec.querySelector("button[id$='-new'], button[id$='-btn-new']");
      if (newBtn && newBtn.dataset.focusHooked !== "true") {
        newBtn.dataset.focusHooked = "true";
        newBtn.addEventListener("click", () => {
          setTimeout(() => focusFirstSelection(sec), 50);
        });
      }
    });

    document.addEventListener("erp:form-opened", (e) => {
      const formName = e.detail?.form || "";
      const mappedId = FORM_TO_SECTION_MAP[formName];
      if (formName && !mappedId) return;
      let active = mappedId ? document.getElementById(mappedId) : null;
      if (!active || active.hidden) {
        const front = typeof window.erpGetActivePanel === "function" ? window.erpGetActivePanel() : null;
        active = (front && FIRST_SELECTION_MAP[front.id] && !front.hidden)
          ? front
          : Object.keys(FIRST_SELECTION_MAP).map((id) => document.getElementById(id)).find((sec) => sec && !sec.hidden);
      }
      if (active) startFormFresh(active);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
