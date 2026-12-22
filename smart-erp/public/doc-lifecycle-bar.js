/* Tamba Smart-ERP — Phase 1 Visual Document Lifecycle Strip + Smart Context Inspector (Direction C)
 * Renders the connected Procurement / Sales chain at the top of each Detail view and provides the
 * collapsible right-hand Smart Context Inspector (Next Action, Linked Documents, Party Snapshot). */
(function () {
  const CHAINS = {
    procurement: [
      { key: "enq", label: "Enquiry", open: () => window.openEnq && window.openEnq() },
      { key: "po", label: "Purchase Order", open: () => window.openPo && window.openPo() },
      { key: "grn", label: "GRN", open: () => window.openGrn && window.openGrn() },
      { key: "scnpurch", label: "Inspection / SCN", open: () => window.openScnPurch && window.openScnPurch() },
      { key: "invpurch", label: "Purchase Bill", open: () => window.openInvPurch && window.openInvPurch() }
    ],
    sales: [
      { key: "quote", label: "Quotation", open: () => window.openQuote && window.openQuote() },
      { key: "mfgpo", label: "Customer PO", open: () => (window.openMfgPO || window.openMfgPo) && (window.openMfgPO || window.openMfgPo)() },
      { key: "dc", label: "Delivery Challan", open: () => (window.openDC || window.openDc) && (window.openDC || window.openDc)() },
      { key: "invoice-mfg", label: "Sales Invoice", open: () => window.openInvoiceMfg && window.openInvoiceMfg() }
    ]
  };

  const DOC_META = {
    enq: {
      chain: "procurement",
      docNo: () => ((val("#enq-prefix") + val("#enq-no")).trim() || "New Enquiry"),
      party: () => selText("#enq-vendor") || "Not selected",
      date: () => val("#enq-date") || "-",
      total: () => (val("#enq-total") ? `Rs. ${val("#enq-total")}` : "-"),
      upstream: () => null,
      nextLabel: "Create Purchase Order",
      nextAction: () => {
        hideInspector();
        const ctx = typeof window.getEnqContext === "function" ? window.getEnqContext() : null;
        const id = Number((ctx && ctx.enqId) || val("#enq-id") || val("#enq-no")) || 0;
        if (id > 0 && typeof window.openPoFromEnquiry === "function") {
          window._erpCarryForwardActive = true;
          window.openPoFromEnquiry(id);
        } else if (window.openPo) {
          window._erpCarryForwardActive = true;
          window.openPo(true);
        }
      }
    },
    po: {
      chain: "procurement",
      docNo: () => ((val("#po-prefix") + val("#po-no")).trim() || "New PO"),
      party: () => selText("#po-vendor") || "Not selected",
      date: () => val("#po-date") || "-",
      total: () => (val("#po-total") ? `Rs. ${val("#po-total")}` : "-"),
      upstream: () => {
        const ref = val("#po-quote-no") || val("#po-pr-no");
        return ref ? { key: "enq", label: `Ref: ${ref}` } : null;
      },
      nextLabel: "Receive Goods (Create GRN)",
      nextAction: () => {
        hideInspector();
        const ctx = typeof window.getPoContext === "function" ? window.getPoContext() : null;
        if (ctx && typeof window.openGrnFromPo === "function") {
          window._erpCarryForwardActive = true;
          window.openGrnFromPo(ctx);
        } else if (window.openGrn) {
          window.openGrn();
        }
      }
    },
    grn: {
      chain: "procurement",
      docNo: () => (val("#grn-purch-id") ? `GRN #${val("#grn-purch-id")}` : "New GRN"),
      party: () => selText("#grn-vendor") || "Not selected",
      date: () => (val("#grn-date-time") || "").slice(0, 10) || "-",
      total: () => (selText("#grn-store") ? `Store: ${selText("#grn-store")}` : "-"),
      upstream: () => {
        const po = val("#grn-po-no");
        return po ? { key: "po", label: `PO ${po}` } : null;
      },
      nextLabel: "Open Inspection / SCN",
      nextAction: () => {
        hideInspector();
        const ctx = typeof window.getGrnContext === "function" ? window.getGrnContext() : null;
        if (ctx && typeof window.openScnPurchFromGrn === "function") {
          window._erpCarryForwardActive = true;
          window.openScnPurchFromGrn(ctx);
        } else if (typeof window.openScnPurch === "function") {
          window.openScnPurch();
        }
      }
    },
    scnpurch: {
      chain: "procurement",
      docNo: () => (val("#scnpurch-id") ? `SCN #${val("#scnpurch-id")}` : "New SCN"),
      party: () => (document.getElementById("scnpurch-card-vendor")?.textContent || "").trim() || "From GRN",
      date: () => val("#scnpurch-date") || "-",
      total: () => (selText("#scnpurch-dest-store") ? `To: ${selText("#scnpurch-dest-store")}` : "-"),
      upstream: () => {
        const grn = selText("#scnpurch-grn-no");
        return grn && !grn.includes("Select") ? { key: "grn", label: `GRN ${grn}` } : null;
      },
      nextLabel: "Record Purchase Bill",
      nextAction: () => {
        hideInspector();
        if (typeof window.openInvPurch === "function") window.openInvPurch();
      }
    },
    invpurch: {
      chain: "procurement",
      docNo: () => (val("#invpurch-no") || "New Purchase Bill"),
      party: () => selText("#invpurch-vendor") || "Not selected",
      date: () => val("#invpurch-date") || "-",
      total: () => (val("#invpurch-tot-val") ? `Rs. ${val("#invpurch-tot-val")}` : "-"),
      upstream: () => null,
      nextLabel: "Record Payment (Cashflow)",
      nextAction: () => {
        hideInspector();
        if (typeof window.openCashflowHub === "function") window.openCashflowHub();
      }
    },
    quote: {
      chain: "sales",
      docNo: () => ((val("#quote-prefix") + val("#quote-no")).trim() || "New Quote"),
      party: () => selText("#quote-cust") || "Not selected",
      date: () => val("#quote-date") || "-",
      total: () => (val("#quote-tot-val") ? `Rs. ${val("#quote-tot-val")}` : "-"),
      upstream: () => null,
      nextLabel: "Create Customer PO",
      nextAction: () => {
        hideInspector();
        const ctx = typeof window.getQuoteContext === "function" ? window.getQuoteContext() : null;
        if (ctx && typeof window.openMfgPoFromQuote === "function") {
          window._erpCarryForwardActive = true;
          window.openMfgPoFromQuote(ctx);
        } else if (window.openMfgPO || window.openMfgPo) {
          (window.openMfgPO || window.openMfgPo)(true);
        }
      }
    },
    mfgpo: {
      chain: "sales",
      docNo: () => (val("#mfgpo-no") || "New Customer PO"),
      party: () => selText("#mfgpo-cust") || "Not selected",
      date: () => val("#mfgpo-date") || "-",
      total: () => (val("#mfgpo-tot-val") ? `Rs. ${val("#mfgpo-tot-val")}` : "-"),
      upstream: () => {
        const q = val("#mfgpo-quote-no");
        return q ? { key: "quote", label: `Quote ${q}` } : null;
      },
      nextLabel: "Create Delivery Challan",
      nextAction: () => {
        hideInspector();
        if (typeof window.openDC === "function") window.openDC();
      }
    },
    dc: {
      chain: "sales",
      docNo: () => (val("#dc-no") || "New DC"),
      party: () => selText("#dc-cust") || "Not selected",
      date: () => val("#dc-date") || "-",
      total: () => (selText("#dc-store") ? `From: ${selText("#dc-store")}` : "-"),
      upstream: () => {
        const po = selText("#dc-po-no");
        return po ? { key: "mfgpo", label: `PO ${po}` } : null;
      },
      nextLabel: "Create Sales Invoice",
      nextAction: () => {
        hideInspector();
        const ctx = typeof window.getDcContext === "function" ? window.getDcContext() : null;
        if (ctx && typeof window.openInvoiceMfgFromDc === "function") {
          window._erpCarryForwardActive = true;
          window.openInvoiceMfgFromDc(ctx);
        } else if (window.openInvoiceMfg) {
          window._erpCarryForwardActive = true;
          window.openInvoiceMfg(true);
        }
      }
    },
    "invoice-mfg": {
      chain: "sales",
      docNo: () => (val("#invmfg-no") || "New Invoice"),
      party: () => selText("#invmfg-cust") || "Not selected",
      date: () => val("#invmfg-date") || "-",
      total: () => (val("#invmfg-tot-val") ? `Rs. ${val("#invmfg-tot-val")}` : "-"),
      upstream: () => {
        const dcs = Array.from(document.querySelectorAll("#invmfg-dcs option:checked")).map((o) => o.textContent.trim()).filter(Boolean);
        return dcs.length ? { key: "dc", label: `DC ${dcs.join(", ")}` } : null;
      },
      nextLabel: "Record Customer Receipt",
      nextAction: () => {
        hideInspector();
        const ctx = typeof window.getInvoiceMfgContext === "function" ? window.getInvoiceMfgContext() : null;
        if (ctx && typeof window.openCashflowHub === "function") {
          window._erpCarryForwardActive = true;
          window.openCashflowHub("voucher", "Receipt", ctx);
        } else if (ctx && typeof window.openReceiptsFromInvoice === "function") {
          window._erpCarryForwardActive = true;
          window.openReceiptsFromInvoice(ctx);
        } else if (typeof window.openReceipts === "function") {
          window.openReceipts();
        }
      }
    }
  };

  let activeInspectorSection = null;
  let inspectorOpen = false;

  function val(sel) {
    const el = document.querySelector(sel);
    return el ? String(el.value || "").trim() : "";
  }

  function selText(sel) {
    const el = document.querySelector(sel);
    if (!el || el.selectedIndex < 0) return "";
    const opt = el.options[el.selectedIndex];
    if (!opt || !String(opt.value || "").trim()) return "";
    const txt = String(opt.textContent || "").trim();
    return /^--\s*select/i.test(txt) ? "" : txt;
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  function ensureInspectorDrawer() {
    let drawer = document.getElementById("erp-smart-inspector");
    if (drawer) return drawer;
    drawer = document.createElement("aside");
    drawer.id = "erp-smart-inspector";
    drawer.className = "erp-inspector-drawer";
    drawer.setAttribute("aria-label", "Smart Context Inspector");
    drawer.hidden = true;
    document.body.appendChild(drawer);
    return drawer;
  }

  function renderLifecycle(sectionId) {
    const meta = DOC_META[sectionId];
    if (!meta) return;
    const slot = document.querySelector(`[data-lifecycle-slot="${sectionId}"]`);
    if (!slot) return;

    const steps = CHAINS[meta.chain];
    const currentIdx = steps.findIndex((s) => s.key === sectionId);
    const up = meta.upstream();
    const section = document.getElementById(sectionId);
    const isDraft = !section || section.dataset.erpEditLock === "draft";

    const stepsHtml = steps.map((step, i) => {
      const cls = i < currentIdx ? "is-done" : i === currentIdx ? "is-current" : "";
      const refText = i === currentIdx ? "" : (up && up.key === step.key ? up.label : "");
      return `
        ${i > 0 ? '<span class="erp-lc-arrow" aria-hidden="true">&rarr;</span>' : ""}
        <button type="button" class="erp-lc-step ${cls}" data-lc-key="${esc(step.key)}" ${i > currentIdx ? "disabled" : ""}>
          <span class="erp-lc-dot"></span>
          <span>${esc(step.label)}</span>
          ${refText ? `<span class="erp-lc-ref">${esc(refText)}</span>` : ""}
        </button>`;
    }).join("");

    slot.innerHTML = `
      <div class="erp-lifecycle-bar">
        <div class="erp-lc-steps">${stepsHtml}</div>
        <button type="button" class="pc-btn-accent erp-lc-next"${isDraft ? " hidden" : ""}>${esc(meta.nextLabel)} &rarr;</button>
      </div>`;

    slot.querySelectorAll(".erp-lc-step.is-done").forEach((btn) => {
      const target = steps.find((s) => s.key === btn.dataset.lcKey);
      if (target && typeof target.open === "function") {
        btn.addEventListener("click", () => { hideInspector(); target.open(); });
      }
    });
    const nextBtn = slot.querySelector(".erp-lc-next");
    if (nextBtn) nextBtn.addEventListener("click", () => meta.nextAction());

    if (inspectorOpen && activeInspectorSection === sectionId) {
      renderInspector(sectionId);
    }
  }

  function renderInspector(sectionId) {
    const meta = DOC_META[sectionId];
    const drawer = ensureInspectorDrawer();
    if (!meta) { drawer.hidden = true; return; }
    const section = document.getElementById(sectionId);
    const lockState = section ? (section.dataset.erpEditLock || "draft") : "draft";
    const isDraft = lockState === "draft";
    const up = meta.upstream();

    drawer.innerHTML = `
      <div class="erp-insp-head">
        <h3 class="erp-insp-title">Smart Context Inspector</h3>
        <button type="button" class="pc-btn-secondary" id="erp-insp-close" style="min-height:24px !important; padding:0 8px !important;">Close</button>
      </div>
      <div class="erp-insp-card">
        <h4>Next Action</h4>
        <p class="erp-insp-note">${isDraft
          ? "Save this document first to carry its details forward to the next step."
          : "Continue this workflow to the next connected step with details carried forward automatically."}</p>
        <button type="button" class="pc-btn-primary" id="erp-insp-next" style="width:100% !important;${isDraft ? " opacity:0.5 !important; cursor:not-allowed !important;" : ""}"${isDraft ? " disabled" : ""}>${esc(meta.nextLabel)} &rarr;</button>
      </div>
      <div class="erp-insp-card">
        <h4>Linked Documents</h4>
        <div class="erp-insp-kv"><span>Current Doc</span><strong>${esc(meta.docNo())}</strong></div>
        <div class="erp-insp-kv"><span>Upstream Ref</span><strong>${esc(up ? up.label : "Standalone")}</strong></div>
        <div class="erp-insp-kv"><span>Edit Guard</span><strong>${esc(lockState === "locked" ? "Protected" : lockState === "readonly" ? "Read-Only" : "New Draft")}</strong></div>
      </div>
      <div class="erp-insp-card">
        <h4>Party & Document Snapshot</h4>
        <div class="erp-insp-kv"><span>Party</span><strong>${esc(meta.party())}</strong></div>
        <div class="erp-insp-kv"><span>Date</span><strong>${esc(meta.date())}</strong></div>
        <div class="erp-insp-kv"><span>Value / Store</span><strong>${esc(meta.total())}</strong></div>
      </div>
      <div class="erp-insp-card" id="erp-insp-tasks-card">
        <h4>Tasks &amp; Handoffs</h4>
        <div id="erp-insp-tasks-list" class="erp-insp-note">Checking linked tasks...</div>
        <button type="button" class="pc-btn-accent" id="erp-insp-assign-task" style="width:100% !important;">+ Assign / Hand Off Task</button>
      </div>
    `;
    drawer.hidden = false;
    drawer.querySelector("#erp-insp-close").addEventListener("click", () => hideInspector());
    const nextBtn = drawer.querySelector("#erp-insp-next");
    if (nextBtn && !isDraft) nextBtn.addEventListener("click", () => meta.nextAction());
    const assignBtn = drawer.querySelector("#erp-insp-assign-task");
    if (assignBtn) {
      assignBtn.addEventListener("click", () => {
        if (window.erpTasks) {
          const docRef = meta.docNo();
          window.erpTasks.openAssignModal({
            docType: sectionId,
            docRef,
            docLookup: docRef,
            defaultTitle: `Follow up on ${docRef}`,
            onSaved: () => renderInspector(sectionId)
          });
        }
      });
    }
    if (window.erpTasks) {
      window.erpTasks.fetchForDoc(sectionId, meta.docNo()).then((tasks) => {
        const listEl = drawer.querySelector("#erp-insp-tasks-list");
        if (!listEl) return;
        if (!tasks.length) {
          listEl.textContent = "No tasks linked to this document yet.";
          return;
        }
        listEl.innerHTML = tasks.slice(0, 4).map((t) =>
          `<div class="erp-insp-kv"><span>${esc(t.title)}</span><strong>${esc(t.status)}</strong></div>`
        ).join("");
      });
    }
  }

  function hideInspector() {
    inspectorOpen = false;
    const drawer = document.getElementById("erp-smart-inspector");
    if (drawer) drawer.hidden = true;
    document.querySelectorAll(".erp-inspector-toggle-btn").forEach((b) => b.setAttribute("aria-pressed", "false"));
  }

  function toggleInspector(sectionId) {
    if (inspectorOpen && activeInspectorSection === sectionId) {
      hideInspector();
      return;
    }
    activeInspectorSection = sectionId;
    inspectorOpen = true;
    document.querySelectorAll(".erp-inspector-toggle-btn").forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.inspToggle === sectionId ? "true" : "false");
    });
    renderInspector(sectionId);
  }

  // Keep lifecycle & inspector live when fields change
  document.addEventListener("change", (e) => {
    const sec = e.target && e.target.closest ? e.target.closest("section") : null;
    if (sec && DOC_META[sec.id] && sec.dataset.erpMode === "detail") {
      renderLifecycle(sec.id);
    }
  });

  // Auto-close inspector when switching active ERP window/tab
  window.addEventListener("erp:active-panel-changed", (e) => {
    const activeId = e && e.detail && e.detail.panelId ? e.detail.panelId : "";
    if (inspectorOpen && activeInspectorSection && activeId !== activeInspectorSection) {
      hideInspector();
    }
  });

  window.erpRefreshLifecycle = renderLifecycle;
  window.erpToggleInspector = toggleInspector;
  window.erpHideInspector = hideInspector;
})();
