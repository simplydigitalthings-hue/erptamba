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
      findAction: (lookupVal) => {
        const inp = document.querySelector("#grn-search-id");
        const btn = document.querySelector("#grn-btn-search");
        if (!inp || !btn) return;
        inp.value = lookupVal;
        const wasDisabled = btn.disabled;
        btn.disabled = false;
        btn.click();
        if (wasDisabled) setTimeout(() => { if (!document.querySelector("#grn-btn-save")?.disabled) btn.disabled = true; }, 200);
      },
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
        { id: "review", label: "3. Review, E-Way & Print", selectors: [] }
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
        { id: "review", label: "3. GST Review, E-Inv & Print", selectors: [] }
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
    return localStorage.getItem(MODE_STORAGE_KEY) === "1";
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
            <p id="erp-reg-sub">Click any document row to load it into the active screen.</p>
          </div>
          <button type="button" id="erp-reg-close" class="erp-reg-close-btn" title="Close">×</button>
        </div>
        <div class="erp-register-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input id="erp-reg-query" type="search" placeholder="Search by Doc No., Party Name, or Reference...">
          <select id="erp-reg-year" class="erp-reg-year" aria-label="Financial Year"></select>
          <span id="erp-reg-count" class="erp-reg-count"></span>
        </div>
        <div class="erp-register-table-wrap">
          <table class="erp-register-table">
            <thead>
              <tr>
                <th>Doc No.</th>
                <th>Date</th>
                <th>Party</th>
                <th>Ref / Link</th>
                <th style="text-align:right;">Total</th>
                <th>Status</th>
                <th style="text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody id="erp-reg-tbody"></tbody>
          </table>
        </div>
      </div>
    `;
    document.body.appendChild(drawer);

    drawer.addEventListener("click", (e) => {
      if (e.target === drawer) drawer.hidden = true;
    });
    drawer.querySelector("#erp-reg-close").addEventListener("click", () => {
      drawer.hidden = true;
    });
    return drawer;
  }

  async function openRegisterFor(spec) {
    const drawer = ensureRegisterDrawer();
    const titleEl = drawer.querySelector("#erp-reg-title");
    const subEl = drawer.querySelector("#erp-reg-sub");
    const queryEl = drawer.querySelector("#erp-reg-query");
    const yearEl = drawer.querySelector("#erp-reg-year");
    const countEl = drawer.querySelector("#erp-reg-count");
    const tbody = drawer.querySelector("#erp-reg-tbody");

    titleEl.textContent = `${spec.title} — Recent & Search Register`;
    subEl.textContent = "Click any active-FY row to load it into the screen, or use Print for quick viewing across financial years.";
    queryEl.value = "";
    yearEl.innerHTML = `<option value="">Active FY</option>`;
    yearEl.value = "";
    countEl.textContent = "";
    drawer.hidden = false;

    let debounceTimer = null;
    let yearsPopulated = false;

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

    async function loadRows() {
      const q = encodeURIComponent(queryEl.value.trim());
      const yr = encodeURIComponent(yearEl.value || "");
      tbody.innerHTML = `<tr><td colspan="7" class="erp-reg-state">Loading recent ${esc(spec.title)} records...</td></tr>`;
      try {
        const resp = await fetch(`/api/doc-register?type=${encodeURIComponent(spec.docType)}&q=${q}&year=${yr}`);
        if (!resp.ok) throw new Error("Failed to load register");
        const data = await resp.json();
        const activeYear = data.activeYear || "";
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
        const rows = data.rows || [];
        countEl.textContent = `${rows.length} shown`;
        if (!rows.length) {
          tbody.innerHTML = `<tr><td colspan="7" class="erp-reg-state">No matching records found.</td></tr>`;
          return;
        }
        tbody.innerHTML = "";
        rows.forEach((r) => {
          const tr = document.createElement("tr");
          tr.className = "erp-reg-row";
          const isOtherFy = Boolean(r.yearLabel && activeYear && r.yearLabel !== activeYear);
          const totalText = r.total > 0 ? `Rs. ${Number(r.total).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "-";
          const fyTag = isOtherFy ? `<div class="erp-reg-fy-tag">FY ${esc(r.yearLabel)}</div>` : "";
          const printBtnHtml = r.printUrl ? `<button type="button" class="erp-reg-print-btn">Print</button>` : "-";
          tr.innerHTML = `
            <td class="mono strong">${esc(r.docNo)}</td>
            <td class="mono">${esc(r.date || "-")}${fyTag}</td>
            <td>${esc(r.partyName || "-")}</td>
            <td>${esc(r.refNo || "-")}</td>
            <td class="mono" style="text-align:right;">${esc(totalText)}</td>
            <td><span class="reg-badge tone-${esc(r.tone || "neutral")}">${esc(r.status || "")}</span></td>
            <td style="text-align:right;">${printBtnHtml}</td>
          `;
          const pBtn = tr.querySelector(".erp-reg-print-btn");
          if (pBtn) {
            pBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              openRowPrint(r);
            });
          }
          tr.addEventListener("click", () => {
            if (isOtherFy && r.printUrl) {
              subEl.textContent = `FY ${r.yearLabel} record — opened Print Preview. Log into FY ${r.yearLabel} to edit.`;
              openRowPrint(r);
              return;
            }
            drawer.hidden = true;
            spec.findAction(r.lookupValue || r.docNo);
          });
          tbody.appendChild(tr);
        });
      } catch (err) {
        countEl.textContent = "";
        tbody.innerHTML = `<tr><td colspan="7" class="erp-reg-state">Could not load records: ${esc(err.message)}</td></tr>`;
      }
    }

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
      <div class="erp-wiz-steps" role="tablist" aria-label="${esc(spec.title)} Steps"></div>
      <div class="erp-wiz-tools">
        <button type="button" class="erp-wiz-tool-btn erp-wiz-f5" title="Open Item Master (F5)">[F5] Item Master</button>
        <button type="button" class="erp-wiz-tool-btn erp-wiz-browse" title="Browse & search saved records">Browse Records</button>
        <button type="button" class="erp-wiz-tool-btn erp-wiz-mode-toggle" title="Toggle between 3-Step Wizard and All Steps on one screen"></button>
      </div>
    `;
    titleEl.after(bar);

    const errorBar = document.createElement("div");
    errorBar.className = "erp-wiz-error";
    errorBar.hidden = true;
    errorBar.setAttribute("role", "alert");
    bar.after(errorBar);

    let errTimer = null;
    function clearWizError() {
      clearTimeout(errTimer);
      errorBar.hidden = true;
      errorBar.textContent = "";
    }
    function showWizError(msg) {
      errorBar.textContent = msg;
      errorBar.hidden = false;
      clearTimeout(errTimer);
      errTimer = setTimeout(clearWizError, 4500);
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

    // 3. Inject Prev / Next step buttons cleanly inside footer bar
    let stepNavWrap = null;
    if (footerEl) {
      stepNavWrap = document.createElement("div");
      stepNavWrap.className = "erp-wiz-footer-nav";
      stepNavWrap.innerHTML = `
        <button type="button" class="btn erp-wiz-prev">Back</button>
        <button type="button" class="btn erp-wiz-next">Next Step -&gt;</button>
      `;
      footerEl.insertBefore(stepNavWrap, footerEl.firstChild);
      stepNavWrap.querySelector(".erp-wiz-prev").addEventListener("click", () => {
        if (activeStepIdx > 0) tryGoToStep(activeStepIdx - 1);
      });
      stepNavWrap.querySelector(".erp-wiz-next").addEventListener("click", () => {
        if (activeStepIdx < spec.steps.length - 1) tryGoToStep(activeStepIdx + 1);
      });
    }

    // 4. Render clickable step pills
    spec.steps.forEach((step, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "erp-wiz-step-btn";
      btn.textContent = step.label;
      btn.setAttribute("role", "tab");
      btn.addEventListener("click", () => tryGoToStep(idx));
      stepsContainer.appendChild(btn);
    });

    function validateStep(stepIdx) {
      if (stepIdx === 0) {
        const partySel = FIRST_SELECTION_MAP[sectionId];
        const partyEl = partySel ? section.querySelector(partySel) : null;
        if (partyEl && (!String(partyEl.value || "").trim() || String(partyEl.value).trim() === "0")) {
          try { partyEl.focus({ preventScroll: true }); } catch { partyEl.focus(); }
          partyEl.classList.remove("erp-start-pulse");
          void partyEl.offsetWidth;
          partyEl.classList.add("erp-start-pulse");
          return "Please select a Vendor / Customer before moving to Step 2.";
        }
      }
      if (stepIdx === 1) {
        const gridSel = spec.steps[1] && spec.steps[1].selectors[0];
        const gridRoot = gridSel ? section.querySelector(gridSel) : null;
        if (gridRoot) {
          const rows = Array.from(gridRoot.querySelectorAll("tbody tr"));
          let validCount = 0;
          let firstMissing = null;
          for (const tr of rows) {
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
              const qtyEl = tr.querySelector("input[type='number'], input[data-qty]");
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

      const stepBtns = stepsContainer.querySelectorAll(".erp-wiz-step-btn");
      stepBtns.forEach((b, i) => {
        const current = !allMode && i === activeStepIdx;
        b.classList.toggle("is-active", current);
        b.setAttribute("aria-selected", current ? "true" : "false");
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
        const prevBtn = stepNavWrap.querySelector(".erp-wiz-prev");
        const nextBtn = stepNavWrap.querySelector(".erp-wiz-next");
        const isLast = activeStepIdx >= spec.steps.length - 1;
        prevBtn.disabled = activeStepIdx === 0;
        nextBtn.hidden = isLast;
        if (isLast) nextBtn.style.setProperty("display", "none", "important");
        else nextBtn.style.removeProperty("display");
        nextBtn.classList.toggle("erp-btn-primary", !isLast);
      }

      section.scrollTop = 0;
    }

    section.addEventListener("input", clearWizError);
    section.addEventListener("change", clearWizError);

    let bridgeTimer = null;
    const scheduleBridgeSync = () => {
      if (bridgeTimer || isAllStepsMode() || activeStepIdx !== 0) return;
      bridgeTimer = setTimeout(() => {
        bridgeTimer = null;
        if (!isAllStepsMode() && activeStepIdx === 0) updateItemsBridge();
      }, 60);
    };
    section.addEventListener("change", scheduleBridgeSync);
    new MutationObserver(scheduleBridgeSync).observe(section, { subtree: true, childList: true });

    browseBtn.addEventListener("click", () => openRegisterFor(spec));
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

    // Highlight primary Save CTA visually
    const saveBtn = section.querySelector("button[id$='-save'], button[id$='-btn-save']");
    if (saveBtn) saveBtn.classList.add("erp-btn-primary");
    const delBtn = section.querySelector("button[id$='-delete'], button[id$='-btn-delete']");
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
    let finished = false;
    let settleTimer = null;
    let maxTimer = null;

    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(settleTimer);
      clearTimeout(maxTimer);
      observer.disconnect();
      if (section.hidden) return;
      const newBtn = section.querySelector("button[id$='-new'], button[id$='-btn-new']");
      if (newBtn && !newBtn.disabled && !newBtn.hidden) {
        newBtn.click();
      }
      if (typeof section._erpResetWizard === "function") {
        section._erpResetWizard();
      }
      if (typeof window.erpActivatePanel === "function") {
        window.erpActivatePanel(section);
      }
      setTimeout(() => focusFirstSelection(section), 40);
    };

    const observer = new MutationObserver(() => {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(finish, 180);
    });
    observer.observe(section, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    settleTimer = setTimeout(finish, 180);
    maxTimer = setTimeout(finish, 1200);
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

  const NEXT_FLOW_MAP = {
    enq: { nextForm: "frmPurchasePO", nextLabel: "Purchase Order", customNext: () => {
      const enqId = Number(document.getElementById("enq-id")?.value || 0);
      if (enqId > 0 && typeof window.openPoFromEnquiry === "function") {
        window.openPoFromEnquiry(enqId);
        return true;
      }
      return false;
    } },
    po: { nextForm: "frmPurchaseGRN", nextLabel: "Goods Receipt Note (GRN)" },
    grn: { nextForm: "frmPurchStoreCrNote", nextLabel: "Purchase SCN" },
    scnpurch: { nextForm: "frmInvoicePurch", nextLabel: "Purchase Invoice" },
    invpurch: { nextForm: "NEW", nextLabel: "New Purchase Invoice" },
    esti: { nextForm: "frmQuote", nextLabel: "Quotation" },
    quote: { nextForm: "frmMfgPO", nextLabel: "Manufacturing PO (Inwards)" },
    mfgpo: { nextForm: "frmDC", nextLabel: "Delivery Challan" },
    dc: { nextForm: "frmInvoice", nextLabel: "Manufacturing Invoice" },
    "invoice-mfg": { nextForm: "frmReceipts", nextLabel: "Receipt Voucher" },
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
          <button type="button" id="erp-ps-close" class="erp-reg-close-btn" title="Stay here">×</button>
        </div>
        <div class="erp-post-save-actions">
          <button type="button" id="erp-ps-print" class="btn erp-post-save-btn">Print</button>
          <button type="button" id="erp-ps-print-continue" class="btn erp-btn-primary erp-post-save-btn erp-post-save-btn--primary">Print &amp; Continue</button>
          <button type="button" id="erp-ps-continue" class="btn erp-post-save-btn">Continue</button>
          <button type="button" id="erp-ps-stay" class="btn erp-post-save-btn erp-post-save-btn--ghost">Stay on Screen</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.hidden = true;
    });
    modal.querySelector("#erp-ps-close").addEventListener("click", () => { modal.hidden = true; });
    modal.querySelector("#erp-ps-stay").addEventListener("click", () => { modal.hidden = true; });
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
    section.hidden = true;
    if (typeof cfg.customNext === "function" && cfg.customNext()) return;
    if (window.ERP_NAV && typeof window.ERP_NAV.dispatchMenuItem === "function") {
      window.ERP_NAV.dispatchMenuItem({ form: cfg.nextForm, label: cfg.nextLabel });
    }
  }

  let lastPostSaveModalAt = 0;

  function openPostSaveModal(section) {
    if (!section || section.hidden) return;
    if (Date.now() - lastPostSaveModalAt < 1500) return;
    const cfg = NEXT_FLOW_MAP[section.id];
    if (!cfg) return;
    lastPostSaveModalAt = Date.now();
    const modal = ensurePostSaveModal();
    const specTitle = WIZARD_SPECS[section.id]?.title || BROWSE_ONLY_SPECS[section.id]?.title || "Document";
    const printBtn = section.querySelector("button[id$='-print'], button[id$='-btn-print'], button[id$='-printer']");
    const hasPrint = Boolean(printBtn && !printBtn.hidden);

    modal.querySelector("#erp-ps-title").textContent = `${specTitle} Saved`;
    modal.querySelector("#erp-ps-sub").textContent = `Next step: ${cfg.nextLabel}`;

    const btnPrint = modal.querySelector("#erp-ps-print");
    const btnPrintContinue = modal.querySelector("#erp-ps-print-continue");
    const btnContinue = modal.querySelector("#erp-ps-continue");

    btnPrint.hidden = !hasPrint;
    btnPrintContinue.hidden = !hasPrint;
    btnPrintContinue.textContent = `Print & Continue -> ${cfg.nextLabel}`;
    btnContinue.textContent = `Continue -> ${cfg.nextLabel}`;

    btnPrint.onclick = () => {
      modal.hidden = true;
      if (printBtn) printBtn.click();
    };
    btnContinue.onclick = () => {
      modal.hidden = true;
      runContinueFlow(section, cfg);
    };
    btnPrintContinue.onclick = () => {
      modal.hidden = true;
      const previewModal = document.getElementById("print-preview-modal");
      if (previewModal) {
        let sawOpen = !previewModal.hidden;
        const obs = new MutationObserver(() => {
          if (!previewModal.hidden) {
            sawOpen = true;
          } else if (sawOpen) {
            obs.disconnect();
            runContinueFlow(section, cfg);
          }
        });
        obs.observe(previewModal, { attributes: true, attributeFilter: ["hidden"] });
      }
      if (printBtn) printBtn.click();
    };

    modal.hidden = false;
    setTimeout(() => (hasPrint ? btnPrintContinue : btnContinue).focus(), 20);
  }

  function attachSaveObserver(section) {
    if (!section || section.dataset.saveObsReady === "true") return;
    const saveBtn = section.querySelector("button[id$='-save'], button[id$='-btn-save']");
    if (!saveBtn) return;
    section.dataset.saveObsReady = "true";

    let pendingSaveAt = 0;
    saveBtn.addEventListener("click", () => {
      pendingSaveAt = Date.now();
    });

    const obs = new MutationObserver(() => {
      if (!pendingSaveAt) return;
      if (Date.now() - pendingSaveAt > 8000) {
        pendingSaveAt = 0;
        return;
      }
      if (saveBtn.disabled && !section.hidden) {
        pendingSaveAt = 0;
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
        if (method === "POST" && /\/api\/[a-z0-9-]+\/save(?:\?|$)/i.test(urlStr) && resp.ok) {
          const cloned = resp.clone();
          cloned.json().then((json) => {
            if (json && (json.error || json.ok === false || json.confirm || json.needsConfirm)) return;
            const active = Object.keys(NEXT_FLOW_MAP)
              .map((id) => document.getElementById(id))
              .find((sec) => sec && !sec.hidden);
            if (!active) return;

            const dlg = document.getElementById("dialog-modal");
            const trigger = () => openPostSaveModal(active);
            if (dlg && !dlg.hidden) {
              const dlgObs = new MutationObserver(() => {
                if (dlg.hidden) {
                  dlgObs.disconnect();
                  setTimeout(trigger, 60);
                }
              });
              dlgObs.observe(dlg, { attributes: true, attributeFilter: ["hidden"] });
            } else {
              setTimeout(() => {
                if (dlg && !dlg.hidden) {
                  const dlgObs = new MutationObserver(() => {
                    if (dlg.hidden) {
                      dlgObs.disconnect();
                      setTimeout(trigger, 60);
                    }
                  });
                  dlgObs.observe(dlg, { attributes: true, attributeFilter: ["hidden"] });
                } else {
                  trigger();
                }
              }, 160);
            }
          }).catch(() => {});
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

    document.addEventListener("erp:form-opened", () => {
      const active = Object.keys(FIRST_SELECTION_MAP)
        .map((id) => document.getElementById(id))
        .find((sec) => sec && !sec.hidden);
      if (active) startFormFresh(active);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
