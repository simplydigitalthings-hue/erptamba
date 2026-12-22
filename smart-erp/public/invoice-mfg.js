(() => {
  let mode = "view"; // "view" | "new"
  let currentNote = null;
  let lines = [];
  let isSaving = false;
  let meta = {
    customers: [],
    allCustomers: [],
    currencies: [],
    ids: [],
    nextNo: "1"
  };

  const dom = {
    section: document.getElementById("invoice-mfg"),
    titlebar: document.querySelector(".invmfg-titlebar"),
    btnX: document.getElementById("invmfg-btn-x"),
    btnClose: document.getElementById("invmfg-btn-close"),
    btnCorres: document.getElementById("invmfg-btn-corres"),

    // Left panel
    cust: document.getElementById("invmfg-cust"),
    altCust: document.getElementById("invmfg-alt-cust"),
    dcs: document.getElementById("invmfg-dcs"),
    rem: document.getElementById("invmfg-rem"),
    btnDebit: document.getElementById("invmfg-btn-debit"),

    // Right panel
    no: document.getElementById("invmfg-no"),
    date: document.getElementById("invmfg-date"),
    time: document.getElementById("invmfg-time"),
    payterm: document.getElementById("invmfg-payterm"),
    pfPerc: document.getElementById("invmfg-pf-perc"),
    pfRs: document.getElementById("invmfg-pf-rs"),
    otherChrg: document.getElementById("invmfg-other-chrg"),
    totVal: document.getElementById("invmfg-tot-val"),
    curr: document.getElementById("invmfg-curr"),
    exchRow: document.getElementById("invmfg-exch-row"),
    todayVal: document.getElementById("invmfg-today-val"),

    // GST Regime & Controls
    regimeGst: document.getElementById("invmfg-regime-gst"),
    gstPanel: document.getElementById("invmfg-gst-panel"),
    posState: document.getElementById("invmfg-pos-state"),
    supplyType: document.getElementById("invmfg-supply-type"),
    supplyNature: document.getElementById("invmfg-supply-nature"),
    taxableAmt: document.getElementById("invmfg-taxable-amt"),
    totGst: document.getElementById("invmfg-tot-gst"),
    cgstSgstRow: document.getElementById("invmfg-cgst-sgst-row"),
    cgstAmt: document.getElementById("invmfg-cgst-amt"),
    sgstAmt: document.getElementById("invmfg-sgst-amt"),
    igstRow: document.getElementById("invmfg-igst-row"),
    igstLabel: document.querySelector('label[for="invmfg-igst-amt"]'),
    igstAmt: document.getElementById("invmfg-igst-amt"),
    roundOff: document.getElementById("invmfg-round-off"),

    // Grid
    gridBody: document.getElementById("invmfg-grid-body"),

    // Footer
    lblItem: document.getElementById("invmfg-item-name"),
    lblUom: document.getElementById("invmfg-uom-name"),
    chkPreformat: document.getElementById("invmfg-chk-preformat"),
    searchNo: document.getElementById("invmfg-search-no"),
    btnFind: document.getElementById("invmfg-btn-find"),

    btnTaxPrint: document.getElementById("invmfg-btn-tax-print"),
    btnExcPrint: document.getElementById("invmfg-btn-exc-print"),
    btnExpPrint: document.getElementById("invmfg-btn-exp-print"),
    btnGstPortal: document.getElementById("invmfg-btn-gst-portal"),
    btnMtc: document.getElementById("invmfg-btn-mtc"),
    btnPacking: document.getElementById("invmfg-btn-packing"),

    btnNew: document.getElementById("invmfg-btn-new"),
    btnSave: document.getElementById("invmfg-btn-save"),
    btnDelete: document.getElementById("invmfg-btn-delete"),
    btnFirst: document.getElementById("invmfg-btn-first"),
    btnPrev: document.getElementById("invmfg-btn-prev"),
    btnNext: document.getElementById("invmfg-btn-next"),
    btnLast: document.getElementById("invmfg-btn-last"),
    btnEou: document.getElementById("invmfg-btn-eou"),

    // EOU Modal
    eouModal: document.getElementById("invmfg-eou-modal"),
    eouLblInv: document.getElementById("invmfg-eou-lbl-inv"),
    eouType: document.getElementById("invmfg-eou-type"),
    eouAreNo: document.getElementById("invmfg-eou-are-no"),
    eouAreDate: document.getElementById("invmfg-eou-are-date"),
    eouAreSign: document.getElementById("invmfg-eou-are-sign"),
    eouD3No: document.getElementById("invmfg-eou-d3-no"),
    eouD3Date: document.getElementById("invmfg-eou-d3-date"),
    eouD3Sign: document.getElementById("invmfg-eou-d3-sign"),
    btnEouSave: document.getElementById("invmfg-eou-btn-save"),
    btnEouClose: document.getElementById("invmfg-eou-btn-close"),
    btnEouX: document.getElementById("invmfg-eou-btn-x"),
    btnExport: document.getElementById("invmfg-btn-export"),
    expModal: document.getElementById("invmfg-exp-modal"),
    expLblInv: document.getElementById("invmfg-exp-lbl-inv"),
    expSbNo: document.getElementById("invmfg-exp-sb-no"),
    expSbDate: document.getElementById("invmfg-exp-sb-date"),
    expPort: document.getElementById("invmfg-exp-port"),
    btnExpSave: document.getElementById("invmfg-exp-btn-save"),
    btnExpClose: document.getElementById("invmfg-exp-btn-close"),
    btnExpX: document.getElementById("invmfg-exp-btn-x"),

    // Debit Note Modal (frmDbCrNote)
    debitModal: document.getElementById("invmfg-debit-modal"),
    dbLblCust: document.getElementById("invmfg-db-lbl-cust"),
    dbLblInv: document.getElementById("invmfg-db-lbl-inv"),
    dbLblMax: document.getElementById("invmfg-db-lbl-max"),
    dbAmt: document.getElementById("invmfg-db-amt"),
    dbTds: document.getElementById("invmfg-db-tds"),
    dbTotal: document.getElementById("invmfg-db-total"),
    dbRem: document.getElementById("invmfg-db-rem"),
    dbLblNewBal: document.getElementById("invmfg-db-lbl-new-bal"),
    btnDbSave: document.getElementById("invmfg-db-btn-save"),
    btnDbClose: document.getElementById("invmfg-db-btn-close"),
    btnDbX: document.getElementById("invmfg-db-btn-x")
  };

  function fmt2(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(2) : "0.00";
  }

  async function apiGet(path) {
    const res = await fetch(path);
    return res.json();
  }

  async function apiPost(path, data) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    return res.json();
  }

  function setMode(m) {
    mode = m;
    if (dom.section) {
      dom.section.dataset.docMode = mode;
      if (typeof dom.section._erpSyncStatus === "function") dom.section._erpSyncStatus();
    }
    const isEdit = (mode === "new");

    dom.cust.disabled = !isEdit;
    dom.altCust.disabled = !isEdit;
    dom.dcs.disabled = !isEdit;
    dom.rem.readOnly = !isEdit;

    dom.no.readOnly = !isEdit;
    dom.date.readOnly = !isEdit;
    dom.time.readOnly = !isEdit;
    dom.payterm.readOnly = !isEdit;
    dom.pfPerc.readOnly = !isEdit;
    dom.pfRs.readOnly = !isEdit;
    dom.otherChrg.readOnly = !isEdit;
    dom.curr.disabled = !isEdit;
    if (dom.todayVal) dom.todayVal.readOnly = !isEdit;
    if (dom.supplyType) dom.supplyType.disabled = !isEdit;

    dom.btnNew.disabled = isEdit;
    dom.btnSave.disabled = !isEdit;
    dom.btnDelete.disabled = isEdit || !currentNote;
    if (dom.btnExport) dom.btnExport.disabled = isEdit || !currentNote || !window.erpSupplyTax.isExport(currentNote.supplyType);

    dom.btnFirst.disabled = isEdit || meta.ids.length === 0;
    dom.btnPrev.disabled = isEdit || meta.ids.length === 0;
    dom.btnNext.disabled = isEdit || meta.ids.length === 0;
    dom.btnLast.disabled = isEdit || meta.ids.length === 0;
    dom.btnFind.disabled = isEdit;
  }

  function populateDropdowns(forNew) {
    // Customer
    dom.cust.innerHTML = "";
    const emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = "-- Select Customer --";
    dom.cust.appendChild(emptyOpt);
    // forNew, not the current mode: the mode is still the previous record's here, so a saved invoice lost its
    // customer after New, and New listed every customer instead of those with DCs waiting
    const custList = (forNew && meta.customers.length > 0) ? meta.customers : meta.allCustomers;
    for (const c of custList) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      dom.cust.appendChild(opt);
    }

    // Alt Customer
    dom.altCust.innerHTML = "";
    const emptyAlt = document.createElement("option");
    emptyAlt.value = "";
    emptyAlt.textContent = "-- None --";
    dom.altCust.appendChild(emptyAlt);
    for (const c of meta.allCustomers) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      dom.altCust.appendChild(opt);
    }

    // Currencies
    dom.curr.innerHTML = "";
    for (const cu of meta.currencies) {
      const opt = document.createElement("option");
      opt.value = cu.id;
      opt.textContent = cu.name;
      dom.curr.appendChild(opt);
    }
    const rOpt = meta.currencies.find(c => c.name.toUpperCase().includes("RUPEE"));
    if (rOpt) dom.curr.value = rOpt.id;
    syncExchRow();
  }

  let factoryState = "29";
  let gstStates = [];

  // Exchange rate: asked only for a foreign currency; GSTR-1 and the e-invoice convert with it.
  function isRupeeCurrency(id) {
    const cu = (meta.currencies || []).find(c => String(c.id) === String(id));
    return !cu || cu.name.toUpperCase().includes("RUPEE");
  }
  function syncExchRow() {
    if (!dom.exchRow) return;
    const foreign = !isRupeeCurrency(dom.curr.value);
    dom.exchRow.style.display = foreign ? "flex" : "none";
    if (!foreign) dom.todayVal.value = 1;
  }


  async function loadGstStates() {
    if (gstStates.length || !dom.posState) return;
    try {
      const res = await fetch("/api/gst/states");
      const d = await res.json();
      if (d.ok && Array.isArray(d.states)) {
        gstStates = d.states;
        dom.posState.replaceChildren();
        for (const s of gstStates) {
          const opt = document.createElement("option");
          opt.value = s.code;
          opt.textContent = `${s.code} - ${s.name}`;
          dom.posState.append(opt);
        }
        dom.posState.value = factoryState || "29";
      }
    } catch (e) {
      console.warn("Failed to load GST states", e);
    }
  }

  function recalcTotals() {
    let basic = 0;
    for (const l of lines) {
      const q = Number(l.qty || 0);
      const r = Number(l.rate || 0);
      const d = Number(l.discount || 0);
      const amt = (q * r) * (1 - (d / 100));
      l.amount = Number(amt.toFixed(2));
      basic += l.amount;
    }

    const pfPerc = Number(dom.pfPerc.value || 0);
    const pfRs = Number(dom.pfRs.value || 0);
    const pfAmt = pfPerc > 0 ? (basic * pfPerc / 100) : pfRs;
    const otherChrg = Number(dom.otherChrg.value || 0);

    const taxableBase = Math.round((basic + pfAmt) * 100) / 100;
    const posState = dom.posState ? (dom.posState.value || factoryState || "29") : (factoryState || "29");
    const split = window.erpSupplyTax.gstSplit(taxableBase, dom.supplyType ? dom.supplyType.value : "N", posState, factoryState);
    const { cgstAmt, sgstAmt, igstAmt } = split;
    if (dom.supplyNature) dom.supplyNature.textContent = split.label;
    if (dom.cgstSgstRow) dom.cgstSgstRow.style.display = split.intra ? "flex" : "none";
    if (dom.igstRow) dom.igstRow.style.display = split.intra ? "none" : "flex";
    setIgstLabel();

    const totalGst = Math.round((cgstAmt + sgstAmt + igstAmt) * 100) / 100;
    const rawTotal = taxableBase + totalGst + otherChrg;
    const grandTotal = Math.round(rawTotal);
    const roundOff = Math.round((grandTotal - rawTotal) * 100) / 100;

    if (dom.taxableAmt) dom.taxableAmt.value = fmt2(taxableBase);
    if (dom.cgstAmt) dom.cgstAmt.value = fmt2(cgstAmt);
    if (dom.sgstAmt) dom.sgstAmt.value = fmt2(sgstAmt);
    if (dom.igstAmt) dom.igstAmt.value = fmt2(igstAmt);
    if (dom.totGst) dom.totGst.value = fmt2(totalGst);
    if (dom.roundOff) dom.roundOff.value = fmt2(roundOff);
    dom.totVal.value = fmt2(grandTotal);
  }

  function renderLines() {
    dom.gridBody.innerHTML = "";
    if (lines.length === 0) {
      dom.lblItem.textContent = "";
      dom.lblUom.textContent = "";
      return;
    }

    lines.forEach((l, idx) => {
      const tr = document.createElement("tr");

      tr.innerHTML = `
        <td style="text-align: center;">${idx + 1}</td>
        <td>${escapeHtml(l.code ? (l.code + ' - ' + l.name) : l.name)}</td>
        <td style="text-align: right;" class="invmfg-line-qty" data-qty="${Number(l.qty || 0)}">${fmt2(l.qty)}</td>
        <td><input type="number" step="0.01" class="invmfg-line-rate" value="${fmt2(l.rate)}" ${mode !== 'new' ? 'readonly' : ''}></td>
        <td><input type="number" step="0.01" class="invmfg-line-disc" value="${fmt2(l.discount)}" ${mode !== 'new' ? 'readonly' : ''}></td>
        <td style="text-align: right; font-weight: bold;" class="invmfg-line-amt">${fmt2(l.amount)}</td>
      `;

      tr.addEventListener("click", () => {
        document.querySelectorAll("#invmfg-grid-body tr").forEach(r => r.classList.remove("selected"));
        tr.classList.add("selected");
        dom.lblItem.textContent = l.code ? (l.code + ' - ' + l.name) : l.name;
        dom.lblUom.textContent = l.uom || "";
      });

      const inpRate = tr.querySelector(".invmfg-line-rate");
      const inpDisc = tr.querySelector(".invmfg-line-disc");
      const tdAmt = tr.querySelector(".invmfg-line-amt");

      inpRate.addEventListener("input", () => {
        l.rate = Number(inpRate.value || 0);
        const q = Number(l.qty || 0);
        const d = Number(l.discount || 0);
        l.amount = Number(((q * l.rate) * (1 - d / 100)).toFixed(2));
        tdAmt.textContent = fmt2(l.amount);
        recalcTotals();
      });

      inpDisc.addEventListener("input", () => {
        l.discount = Number(inpDisc.value || 0);
        const q = Number(l.qty || 0);
        const r = Number(l.rate || 0);
        l.amount = Number(((q * r) * (1 - l.discount / 100)).toFixed(2));
        tdAmt.textContent = fmt2(l.amount);
        recalcTotals();
      });

      dom.gridBody.appendChild(tr);
    });

    if (lines.length > 0) {
      dom.lblItem.textContent = lines[0].code ? (lines[0].code + ' - ' + lines[0].name) : lines[0].name;
      dom.lblUom.textContent = lines[0].uom || "";
    }
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
  }

  function renderGstSummaryFromNote(note) {
    if (!note) {
      if (dom.taxableAmt) dom.taxableAmt.value = "0.00";
      if (dom.cgstAmt) dom.cgstAmt.value = "0.00";
      if (dom.sgstAmt) dom.sgstAmt.value = "0.00";
      if (dom.igstAmt) dom.igstAmt.value = "0.00";
      if (dom.totGst) dom.totGst.value = "0.00";
      if (dom.roundOff) dom.roundOff.value = "0.00";
      const posState = dom.posState ? (dom.posState.value || factoryState || "29") : (factoryState || "29");
      const split = window.erpSupplyTax.gstSplit(0, dom.supplyType ? dom.supplyType.value : "N", posState, factoryState);
      const isIntra = split.intra;
      if (dom.supplyNature) dom.supplyNature.textContent = split.label;
      if (dom.cgstSgstRow) dom.cgstSgstRow.style.display = isIntra ? "flex" : "none";
      if (dom.igstRow) dom.igstRow.style.display = isIntra ? "none" : "flex";
      setIgstLabel();
      return;
    }

    const posState = String(note.posState || (dom.posState ? dom.posState.value : "") || factoryState || "29");
    const cgstAmt = Number(note.cgstAmt || 0);
    const sgstAmt = Number(note.sgstAmt || 0);
    const igstAmt = Number(note.igstAmt || 0);
    const taxableAmt = Number(note.taxableAmt || 0);
    const totalGst = Number(note.totalGst != null ? note.totalGst : (cgstAmt + sgstAmt + igstAmt));
    const roundOff = Number(note.roundOff || 0);

    const isIntra = (igstAmt > 0 && cgstAmt === 0 && sgstAmt === 0)
      ? false
      : ((cgstAmt > 0 || sgstAmt > 0) && igstAmt === 0 ? true : (posState === factoryState));

    if (dom.taxableAmt) dom.taxableAmt.value = fmt2(taxableAmt);
    if (dom.cgstAmt) dom.cgstAmt.value = fmt2(cgstAmt);
    if (dom.sgstAmt) dom.sgstAmt.value = fmt2(sgstAmt);
    if (dom.igstAmt) dom.igstAmt.value = fmt2(igstAmt);
    if (dom.totGst) dom.totGst.value = fmt2(totalGst);
    if (dom.roundOff) dom.roundOff.value = fmt2(roundOff);

    if (dom.supplyNature) {
      if (isIntra) {
        const cRate = Number(note.cgstRate ?? 9);
        const sRate = Number(note.sgstRate ?? 9);
        dom.supplyNature.textContent = `Intra-State Supply (State ${posState}: CGST ${cRate}% + SGST ${sRate}%)`;
      } else {
        const iRate = Number(note.igstRate ?? 18);
        dom.supplyNature.textContent = `Inter-State Supply (State ${posState}: IGST ${iRate}%)`;
      }
    }
    if (dom.supplyNature && note.supplyType && note.supplyType !== "N") {
      dom.supplyNature.textContent = window.erpSupplyTax.gstSplit(0, note.supplyType, posState, factoryState).label;
    }
    if (dom.cgstSgstRow) dom.cgstSgstRow.style.display = isIntra ? "flex" : "none";
    if (dom.igstRow) dom.igstRow.style.display = isIntra ? "none" : "flex";
    setIgstLabel();
  }

  // The IGST label in the markup says 18%; an export under LUT is 0%.
  function setIgstLabel() {
    if (dom.igstLabel) dom.igstLabel.textContent = `IGST (${dom.supplyType && window.erpSupplyTax.needsLut(dom.supplyType.value) ? 0 : window.erpSupplyTax.GST_RATE}%):`;
  }

  function localDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function renderNote(note) {
    clearAllFlags();
    currentNote = note;
    if (!note) {
      dom.cust.value = "";
      dom.altCust.value = "";
      dom.dcs.innerHTML = "";
      dom.rem.value = "";
      dom.no.value = meta.nextNo || "1";
      const now = new Date();
      dom.date.value = localDate(now);
      dom.time.value = now.toTimeString().slice(0, 5);
      dom.payterm.value = "";
      dom.pfPerc.value = "";
      dom.pfRs.value = "";
      dom.otherChrg.value = "";
      dom.totVal.value = "0.00";
      if (dom.posState) dom.posState.value = factoryState || "29";
      if (dom.supplyType) dom.supplyType.value = "N";
      const rOpt = meta.currencies.find(c => c.name.toUpperCase().includes("RUPEE"));
      if (rOpt) dom.curr.value = rOpt.id;
      syncExchRow();
      lines = [];
      renderLines();
      renderGstSummaryFromNote(null);
      setMode("view");
      updateCorresButton(0, 0);
      return;
    }

    dom.cust.value = note.custId || "";
    dom.altCust.value = note.altCustId || "";

    dom.dcs.innerHTML = "";
    if (note.dcNos && note.dcNos.length) {
      note.dcNos.forEach((no, idx) => {
        const opt = document.createElement("option");
        opt.value = note.dcInvIds ? note.dcInvIds[idx] : idx;
        opt.textContent = no;
        opt.selected = true;
        dom.dcs.appendChild(opt);
      });
    }

    dom.rem.value = note.invRem || "";
    dom.no.value = note.invNo || "";
    dom.date.value = note.invDate || "";
    if (note.invDateT && note.invDateT.includes("T")) {
      dom.time.value = note.invDateT.split("T")[1].slice(0, 5);
    }

    dom.payterm.value = note.payTerm || "";
    dom.pfPerc.value = note.packForwd ? String(note.packForwd) : "";
    dom.pfRs.value = note.packForwardInRs ? String(note.packForwardInRs) : "";
    dom.otherChrg.value = note.anyOtherChrg ? String(note.anyOtherChrg) : "";
    dom.totVal.value = fmt2(note.totVal || 0);
    dom.curr.value = note.currId || 1;
    if (dom.todayVal) dom.todayVal.value = Number(note.todayVal || 1);
    syncExchRow();

    if (dom.posState) dom.posState.value = note.posState || factoryState || "29";
    if (dom.supplyType) dom.supplyType.value = window.erpSupplyTax.typeOf(note.supplyType);

    lines = (note.lines || []).map(l => ({ ...l }));
    renderLines();
    renderGstSummaryFromNote(note);
    setMode("view");
    refreshCorresCount(note.invNo);
  }

  async function refreshCorresCount(invNo) {
    if (!invNo) {
      updateCorresButton(0, 0);
      return;
    }
    try {
      const data = await apiGet(`/api/corres/count?for=${encodeURIComponent("Invoice")}&ref=${encodeURIComponent(invNo)}`);
      updateCorresButton(data.current || 0, data.total || 0);
    } catch {
      updateCorresButton(0, 0);
    }
  }

  function updateCorresButton(curr, tot) {
    dom.btnCorres.textContent = `Correspondences (${curr}/${tot})`;
  }

  async function fetchBundle(invNo, isNew) {
    if (dom.section && isNew) dom.section.dataset.openingNew = "1";
    try {
      const q = isNew ? "?new=1" : (invNo ? `?invNo=${encodeURIComponent(invNo)}` : "");
      const data = await apiGet(`/api/invoice-mfg${q}`);
      if (data.error && isNew) {
        alert(data.error);
        return false;
      }

      meta.customers = data.customers || [];
      meta.allCustomers = data.allCustomers || [];
      meta.currencies = data.currencies || [];
      meta.ids = data.ids || [];
      meta.nextNo = data.nextNo || "1";
      if (data.factoryState) factoryState = String(data.factoryState);
      await loadGstStates();

      populateDropdowns(isNew);

      if (isNew) {
        clearAllFlags();
        currentNote = null;
        dom.cust.value = "";
        dom.altCust.value = "";
        dom.dcs.innerHTML = "";
        dom.rem.value = "";
        dom.no.value = meta.nextNo;
        const now = new Date();
        dom.date.value = localDate(now);
        dom.time.value = now.toTimeString().slice(0, 5);
        dom.payterm.value = "";
        dom.pfPerc.value = "";
        dom.pfRs.value = "";
        dom.otherChrg.value = "";
        dom.totVal.value = "0.00";
        const rOpt = meta.currencies.find(c => c.name.toUpperCase().includes("RUPEE"));
        if (rOpt) dom.curr.value = rOpt.id;
        syncExchRow();
        lines = [];
        renderLines();
        if (dom.posState) dom.posState.value = factoryState || "29";
        if (dom.supplyType) dom.supplyType.value = "N";
        renderGstSummaryFromNote(null);
        setMode("new");
        updateCorresButton(0, 0);
        return true;
      } else {
        if (data.note) {
          renderNote(data.note);
        } else if (meta.ids.length > 0) {
          await fetchBundle(meta.ids[meta.ids.length - 1], false);
        } else {
          renderNote(null);
        }
        return true;
      }
    } finally {
      if (dom.section) delete dom.section.dataset.openingNew;
    }
  }

  async function loadCustomerDcs(custId) {
    if (mode !== "new") return;
    dom.dcs.innerHTML = "";
    lines = [];
    renderLines();
    if (!custId) {
      if (dom.posState) dom.posState.value = factoryState || "29";
      if (dom.supplyType) dom.supplyType.value = "N";
      recalcTotals();
      return;
    }

    const cObj = (meta.customers || []).find(c => c.id === custId) || (meta.allCustomers || []).find(c => c.id === custId);
    if (cObj && dom.posState) {
      dom.posState.value = cObj.stateCode || factoryState || "29";
    }
    if (dom.supplyType) dom.supplyType.value = window.erpSupplyTax.defaultSupplyType(cObj && cObj.stateCode);
    recalcTotals();

    try {
      const res = await apiGet(`/api/invoice-mfg/customer-dcs?custId=${custId}`);
      for (const d of (res.dcs || [])) {
        const opt = document.createElement("option");
        opt.value = d.dcInvId;
        opt.textContent = `${d.dcNo} (${d.dcDate}) - Qty: ${d.totQty}`;
        dom.dcs.appendChild(opt);
      }
      if (res.defaults) {
        const def = res.defaults;
        if (def.packforwd) dom.pfPerc.value = String(def.packforwd);
        if (def.packforwardinrs) dom.pfRs.value = String(def.packforwardinrs);
        if (def.payterm) dom.payterm.value = def.payterm;
        if (def.currid) dom.curr.value = def.currid;
        syncExchRow();
      }
    } catch (err) {
      console.error("Failed to load customer DCs:", err);
    }
  }

  async function loadDcLines() {
    if (mode !== "new") return;
    const selectedIds = Array.from(dom.dcs.selectedOptions).map(o => o.value).filter(Boolean);
    if (selectedIds.length === 0) {
      lines = [];
      renderLines();
      recalcTotals();
      return;
    }

    try {
      const res = await apiGet(`/api/invoice-mfg/dc-lines?dcIds=${selectedIds.join(',')}`);
      lines = (res.lines || []).map(l => ({ ...l }));
      renderLines();
      recalcTotals();
    } catch (err) {
      console.error("Failed to load DC lines:", err);
    }
  }

  // Event Handlers
  dom.cust.addEventListener("change", async () => {
    const custId = Number(dom.cust.value || 0);
    await loadCustomerDcs(custId);
  });

  dom.dcs.addEventListener("change", async () => {
    await loadDcLines();
  });

  // Recalc on tax changes
  [
    dom.pfPerc, dom.pfRs, dom.excise, dom.cessEd, dom.highCessEd,
    dom.cst, dom.vat, dom.surchrg, dom.otherChrg
  ].forEach(inp => {
    if (inp) inp.addEventListener("input", recalcTotals);
  });

  if (dom.posState) dom.posState.addEventListener("change", recalcTotals);
  if (dom.supplyType) dom.supplyType.addEventListener("change", recalcTotals);
  dom.curr.addEventListener("change", syncExchRow);

  // Toolbar Actions
  dom.btnNew.addEventListener("click", async () => {
    await fetchBundle(null, true);
  });

  // Entry errors: shown inside the field label (invoice-mfg-layout.css), all at once, never as a pop-up.
  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    const noteId = el.getAttribute("aria-describedby");
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    if (noteId) document.getElementById(noteId)?.remove();
  }

  function flagField(el, message) {
    clearFlag(el);
    const note = document.createElement("span");
    note.className = "invmfg-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    (dom.section.querySelector(`label[for="${el.id}"]`) || el.parentElement).appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
    return el;
  }

  function clearAllFlags() {
    dom.section.querySelectorAll('[aria-invalid="true"]').forEach(clearFlag);
    delete dom.btnSave.dataset.problems;
  }

  dom.section.addEventListener("input", (e) => clearFlag(e.target));
  dom.section.addEventListener("change", (e) => clearFlag(e.target));

  dom.btnSave.addEventListener("click", async () => {
    if (isSaving) return;
    isSaving = true;
    try {
    clearAllFlags();
    const custId = Number(dom.cust.value || 0);
    const invNo = dom.no.value.trim();
    const currId = Number(dom.curr.value || 0);
    const dcIds = Array.from(dom.dcs.selectedOptions).map(o => Number(o.value)).filter(Boolean);
    recalcTotals();
    const totVal = Number(dom.totVal.value || 0);

    const problems = []; // focus targets, in screen order
    if (!custId) problems.push(flagField(dom.cust, "Choose the customer."));
    if (custId && dcIds.length === 0) {
      problems.push(flagField(dom.dcs, dom.dcs.options.length ? "Tick at least one DC to invoice." : "This customer has no DCs waiting for an invoice."));
    }
    if (!invNo) problems.push(flagField(dom.no, "Enter the invoice number."));
    if (dcIds.length && !(totVal > 0)) problems.push(flagField(dom.totVal, "The invoice value is 0: check the rates on the DC lines."));
    if (!currId) problems.push(flagField(dom.curr, "Choose the currency."));
    if (currId && dom.todayVal && !isRupeeCurrency(currId) && !(Number(dom.todayVal.value) > 0)) {
      problems.push(flagField(dom.todayVal, "Enter the exchange rate (Rs per unit of this currency)."));
    }
    if (custId && dom.supplyType) {
      const cObj = (meta.allCustomers || []).find(c => c.id === custId) || (meta.customers || []).find(c => c.id === custId);
      const party = window.erpSupplyTax.partyProblem(dom.supplyType.value, { posState: dom.posState ? dom.posState.value : "", gstin: cObj && cObj.gstin });
      if (party) problems.push(flagField(dom.supplyType, party));
    }
    if (Number(dom.pfPerc.value || 0) > 0 && Number(dom.pfRs.value || 0) > 0) {
      dom.pfRs.closest("details")?.setAttribute("open", ""); // P&F sits in the collapsed optional panel
      problems.push(flagField(dom.pfRs, "Fill P&F % or P&F Rs, not both."));
    }
    if (problems.length) {
      dom.btnSave.dataset.problems = String(problems.length);
      problems[0].focus();
      return;
    }

    const okSave = typeof window.erpConfirm === "function"
      ? await window.erpConfirm({ title: "Save Sales Invoice", message: "Are You Sure To Save ?", confirmLabel: "Save" })
      : confirm("Are You Sure To Save ?");
    if (!okSave) return;

    const activePosState = dom.posState ? (dom.posState.value || factoryState || "29") : (factoryState || "29");
    const supplyType = dom.supplyType ? dom.supplyType.value : "N";
    const split = window.erpSupplyTax.gstSplit(0, supplyType, activePosState, factoryState);
    const payload = {
      isNew: (mode === "new"),
      custId,
      altCustId: Number(dom.altCust.value || 0) || null,
      invNo,
      invDate: dom.date.value,
      invTime: dom.time.value,
      dcIds,
      payTerm: dom.payterm.value.trim(),
      packForwd: Number(dom.pfPerc.value || 0),
      packForwardInRs: Number(dom.pfRs.value || 0),
      excise: 0,
      cessOnED: 0,
      highCessOnED: 0,
      cst: 0,
      isFormC: false,
      surcharge: 0,
      isForm37: false,
      vat: 0,
      isFormH: false,
      otherCharges: Number(dom.otherChrg.value || 0),
      totVal,
      currId,
      todayVal: dom.todayVal && !isRupeeCurrency(currId) ? Number(dom.todayVal.value) : 1,
      invRem: dom.rem.value.trim(),
      taxRegime: "GST",
      posState: activePosState,
      supplyType,
      taxableAmt: Number(dom.taxableAmt ? dom.taxableAmt.value : 0) || 0,
      cgstRate: split.cgstRate,
      cgstAmt: Number(dom.cgstAmt ? dom.cgstAmt.value : 0) || 0,
      sgstRate: split.sgstRate,
      sgstAmt: Number(dom.sgstAmt ? dom.sgstAmt.value : 0) || 0,
      igstRate: split.igstRate,
      igstAmt: Number(dom.igstAmt ? dom.igstAmt.value : 0) || 0,
      totalGst: Number(dom.totGst ? dom.totGst.value : 0) || 0,
      roundOff: Number(dom.roundOff ? dom.roundOff.value : 0) || 0,
      lines: lines.map(l => ({
        dcInvId: l.dcInvId,
        subSlNo: l.subSlNo,
        rate: Number(l.rate || 0),
        discount: Number(l.discount || 0),
        amount: Number(l.amount || 0)
      }))
    };

    const res = await apiPost("/api/invoice-mfg/save", payload);
    if (res.error && res.field === "supplyType" && dom.supplyType) {
      dom.btnSave.dataset.problems = "1";
      flagField(dom.supplyType, res.error).focus();
      return;
    }
    if (res.error) {
      alert(res.error);
      return;
    }
    if (res.warning && typeof window.showToast === "function") window.showToast(res.warning, "warning", 10000);

    await fetchBundle(res.invNo || invNo, false);
    if (!window._erpSuppressSaveAlert) {
      if (typeof window.showToast === "function") window.showToast(res.message || "Invoice Saved", "success");
      else alert(res.message || "Record Stored successfully .");
    }
    } finally {
      isSaving = false;
    }
  });

  dom.btnDelete.addEventListener("click", async () => {
    if (!currentNote) return;
    if (!confirm("Are You Sure To DELETE this INVOICE ? ")) return;

    const res = await apiPost("/api/invoice-mfg/delete", { invNo: currentNote.invNo });
    if (res.error) {
      alert(res.error);
      return;
    }

    alert(res.message || "Records Deleted");
    await fetchBundle(null, false);
  });

  // Navigation
  function getCurrentIndex() {
    if (!currentNote) return -1;
    return meta.ids.indexOf(currentNote.invNo);
  }

  dom.btnFirst.addEventListener("click", async () => {
    if (meta.ids.length > 0) await fetchBundle(meta.ids[0], false);
  });

  dom.btnPrev.addEventListener("click", async () => {
    const idx = getCurrentIndex();
    if (idx > 0) await fetchBundle(meta.ids[idx - 1], false);
  });

  dom.btnNext.addEventListener("click", async () => {
    const idx = getCurrentIndex();
    if (idx >= 0 && idx < meta.ids.length - 1) await fetchBundle(meta.ids[idx + 1], false);
  });

  dom.btnLast.addEventListener("click", async () => {
    if (meta.ids.length > 0) await fetchBundle(meta.ids[meta.ids.length - 1], false);
  });

  dom.btnFind.addEventListener("click", async () => {
    const query = dom.searchNo.value.trim();
    if (!query) {
      alert("Enter the Invoice Number to search.");
      return;
    }
    await fetchBundle(query, false);
  });

  // Number to Words and Format Helpers
  const ones = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const teens = ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

  function pairWords(value) {
    const number = Number(value) || 0;
    if (number < 10) return ones[number];
    if (number < 20) return teens[number - 10];
    const ten = tens[Math.floor(number / 10)];
    const one = ones[number % 10];
    return one ? `${ten} ${one}` : ten;
  }

  function moneyToWords(value) {
    let number = Math.floor(Math.abs(Number(value) || 0));
    if (!number) return "";
    const scales = [[10000000, " CRORE, "], [100000, " LAKH, "], [1000, " THOUSAND, "]];
    let text = "";
    scales.forEach(([size, label]) => {
      const count = Math.floor(number / size);
      if (!count) return;
      text += `${pairWords(count)}${label}`;
      number %= size;
    });
    const hundred = Math.floor(number / 100);
    if (hundred) text += `${ones[hundred]} HUNDRED, `;
    if (number % 100) text += pairWords(number % 100);
    return text.replace(/,\s*$/, "").replace(/\s+/g, " ").trim();
  }

  function rupeesInWords(total, currName = "RUPEES") {
    const number = Number(total) || 0;
    const whole = Math.floor(Math.abs(number));
    const paise = Math.round((Math.abs(number) - whole) * 100);
    const words = moneyToWords(whole);
    const coins = paise ? ` AND PAISE ${moneyToWords(paise)}` : "";
    return `${currName.toUpperCase()} ${words || "ZERO"}${coins} ONLY`.replace(/\s+/g, " ").toUpperCase();
  }

  function formatDate(value) {
    if (!value) return "";
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
  }

  function splitCompanyHead(headStr) {
    return String(headStr || "")
      .split(/\r\n|\n|\r/)
      .map(s => s.replace(/^[\*\-\#]\s*/, '').trim())
      .filter(Boolean);
  }

  function getCurrencyName(currId) {
    const c = meta.currencies.find(cu => cu.id === currId || cu.curr_id === currId);
    return c ? (c.name || c.curr_name || "Rupees") : "Rupees";
  }

  // LUT / IGST-paid export line on the prints (GLOSSARY.md: Supply type)
  function exportDeclaration(note, compRaw) {
    const text = window.erpSupplyTax.declaration(note.supplyType, compRaw && compRaw.lutNo);
    return text ? `<div class="doc-note-alert">${window.PrintKit.esc(text)}</div>` : "";
  }

  function printTaxInvoice(note, compRaw) {
    const PK = window.PrintKit;
    const comp = PK.companyContext(compRaw);
    const currName = getCurrencyName(note.currId);

    const basicSum = (note.lines || []).reduce((acc, l) => acc + Number(l.amount || 0), 0);
    const pfPerc = Number(note.packForwd || 0);
    const pfRs = Number(note.packForwardInRs || 0);
    const pfAmt = pfPerc > 0 ? (basicSum * pfPerc / 100) : pfRs;
    const assessable = basicSum + pfAmt;

    const isInter = (note.posState && note.posState !== factoryState) || (note.igstAmt > 0) || (note.supplyType && note.supplyType !== "N");
    const posState = note.posState || comp.stateCode || "29";
    const taxableAmt = note.taxableAmt != null ? Number(note.taxableAmt) : assessable;
    const cgstAmt = note.cgstAmt != null ? Number(note.cgstAmt) : (!isInter ? Math.round(taxableAmt * 9) / 100 : 0);
    const sgstAmt = note.sgstAmt != null ? Number(note.sgstAmt) : (!isInter ? Math.round(taxableAmt * 9) / 100 : 0);
    const igstAmt = note.igstAmt != null ? Number(note.igstAmt) : (isInter ? Math.round(taxableAmt * 18) / 100 : 0);
    const totalGst = note.totalGst != null ? Number(note.totalGst) : (cgstAmt + sgstAmt + igstAmt);
    const roundOff = Number(note.roundOff || 0);
    const otherChrg = Number(note.anyOtherChrg || 0);
    const grandTotal = Number(note.totVal || Math.round(taxableAmt + totalGst + otherChrg));

    const dcNosStr = (note.dcNos && note.dcNos.length) ? note.dcNos.join(", ") : "-";
    const dcDatesStr = (note.dcDates && note.dcDates.length) ? note.dcDates.map(formatDate).join(", ") : "-";

    const html = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Section 31 CGST Act · Rule 46", title: "TAX INVOICE", subtitle: note.invNo, copyLabel: "ORIGINAL FOR RECIPIENT" })}
        <div class="doc-meta-grid doc-meta-grid--3">
          ${PK.partyCard("Consignee (Ship To)", {
            name: note.custName,
            address: note.custAddr,
            gstin: note.custGstin || note.gstin || "",
            code: note.vendCode || ""
          })}
          ${PK.partyCard("Buyer (Bill To)", {
            name: note.altCustName || note.custName,
            address: note.altCustName ? (note.altCustAddr || "") : "Same as Consignee",
            gstin: note.custGstin || note.gstin || ""
          })}
          ${PK.metaCard("Invoice & Dispatch Info", [
            ["Invoice No.", note.invNo, true],
            ["Invoice Date", PK.fmtDate(note.invDate)],
            ["Place of Supply", `State Code ${posState}`],
            ["Removal Time", note.invDateT ? note.invDateT.slice(11, 16) : ""],
            ["Challan No(s)", `${dcNosStr}${dcDatesStr !== "-" ? " (" + dcDatesStr + ")" : ""}`],
            ["Buyer PO Ref", note.poNo ? `${note.poNo}${note.poDate ? " Dt " + PK.fmtDate(note.poDate) : ""}` : ""],
            ["Transport / Veh", `${note.transport || "-"}${note.vehicleNo ? " (" + note.vehicleNo + ")" : ""}`]
          ])}
        </div>
        ${exportDeclaration(note, compRaw)}
        ${note.areNo ? `<div class="doc-note-alert">${PK.esc(note.areType || "ARE-1")}: ${PK.esc(note.areNo)} Dt ${PK.fmtDate(note.areDate)}${note.d3SalesNo ? ` | D-3 Sales: ${PK.esc(note.d3SalesNo)} Dt ${PK.fmtDate(note.d3SalesDate)}` : ""}</div>` : ""}
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:30px;">Sl</th>
              <th>Description of Goods / Part No.</th>
              <th class="doc-center" style="width:52px;">HSN</th>
              <th class="doc-num" style="width:60px;">Qty</th>
              <th class="doc-center" style="width:44px;">UOM</th>
              <th class="doc-num" style="width:70px;">Rate</th>
              <th class="doc-num" style="width:46px;">Disc%</th>
              <th class="doc-num" style="width:86px;">Taxable Amt</th>
            </tr>
          </thead>
          <tbody>
            ${(note.lines || []).map((l, i) => `
              <tr>
                <td class="doc-center">${i + 1}</td>
                <td>
                  <div class="doc-item-code">${PK.esc(l.code || "")}</div>
                  <div class="doc-item-desc">${PK.esc(l.name || "")}</div>
                  ${l.dcNo ? `<div class="doc-item-meta">DC: ${PK.esc(l.dcNo)}</div>` : ""}
                </td>
                <td class="doc-center">${PK.esc(l.hsnCode || "8481.80")}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
                <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
                <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
                <td class="doc-num">${Number(l.discount || 0) ? PK.fmtNum(l.discount, 2) + "%" : "-"}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.amount, 2)}</strong></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
        <div class="doc-summary-grid doc-avoid-break">
          <div>
            <div class="doc-words-bar">
              <strong>Total Invoice Value in Words</strong>
              ${PK.esc(PK.wordsINR(grandTotal, currName))}
            </div>
            ${note.invRem ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${PK.esc(note.invRem)}</div></div>` : ""}
            <div class="doc-card">
              <div class="doc-card-label">GST Declaration</div>
              <div class="doc-terms-list">We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</div>
            </div>
          </div>
          <div class="doc-summary-box">
            <table class="doc-summary-table">
              <tr><td>Sub Total (Basic)</td><td class="doc-num">${PK.fmtRs(basicSum)}</td></tr>
              ${pfAmt > 0 ? `<tr><td>Packing &amp; Forwarding ${pfPerc > 0 ? "(" + pfPerc + "%)" : ""}</td><td class="doc-num">${PK.fmtRs(pfAmt)}</td></tr>` : ""}
              <tr><td><strong>Taxable Value</strong></td><td class="doc-num"><strong>${PK.fmtRs(taxableAmt)}</strong></td></tr>
              ${!isInter ? `
                <tr><td>CGST @ 9%</td><td class="doc-num">${PK.fmtRs(cgstAmt)}</td></tr>
                <tr><td>SGST @ 9%</td><td class="doc-num">${PK.fmtRs(sgstAmt)}</td></tr>
              ` : `<tr><td>IGST @ ${window.erpSupplyTax.needsLut(note.supplyType) ? 0 : 18}%</td><td class="doc-num">${PK.fmtRs(igstAmt)}</td></tr>`}
              <tr><td><strong>Total GST</strong></td><td class="doc-num"><strong>${PK.fmtRs(totalGst)}</strong></td></tr>
              ${otherChrg > 0 ? `<tr><td>Other Charges</td><td class="doc-num">${PK.fmtRs(otherChrg)}</td></tr>` : ""}
              ${roundOff !== 0 ? `<tr><td>Round Off</td><td class="doc-num">${PK.fmtRs(roundOff)}</td></tr>` : ""}
              <tr class="doc-grand-total"><td>Grand Invoice Value</td><td class="doc-num">${PK.fmtRs(grandTotal)}</td></tr>
            </table>
          </div>
        </div>
        ${PK.bankBox(comp) ? `<div style="margin-bottom:8px;">${PK.bankBox(comp)}</div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Customer's Acceptance Signature", rightLabel: "Authorised Signatory" })}
      </div>
    `;
    window.openPrintPreview({
      title: `Tax Invoice - ${note.invNo}`,
      html,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "ORIGINAL FOR RECIPIENT"
    });
  }

  function printExciseInvoice(note, compRaw) {
    const PK = window.PrintKit;
    const comp = PK.companyContext(compRaw);

    const basicSum = (note.lines || []).reduce((acc, l) => acc + Number(l.amount || 0), 0);
    const pfPerc = Number(note.packForwd || 0);
    const pfRs = Number(note.packForwardInRs || 0);
    const pfAmt = pfPerc > 0 ? (basicSum * pfPerc / 100) : pfRs;
    const assessable = basicSum + pfAmt;

    const excisePerc = Number(note.excise || 0);
    const exciseAmt = assessable * excisePerc / 100;
    const cessPerc = Number(note.cessOnED || 0);
    const cessAmt = exciseAmt * cessPerc / 100;
    const highCessPerc = Number(note.highCessOnED || 0);
    const highCessAmt = exciseAmt * highCessPerc / 100;
    const totalDuty = exciseAmt + cessAmt + highCessAmt;
    const dcNosStr = (note.dcNos && note.dcNos.length) ? note.dcNos.join(", ") : "-";

    const html = `
      <div class="doc-sheet doc-sheet--compact">
        ${PK.masthead(comp, { kicker: "Rule 11 Central Excise Rules, 2002", title: "EXCISE INVOICE", subtitle: note.invNo, copyLabel: "ORIGINAL FOR BUYER" })}
        <div class="doc-meta-grid doc-meta-grid--3">
          ${PK.partyCard("Consignee", { name: note.custName, address: note.custAddr, gstin: note.custTin || "" })}
          ${PK.partyCard("Buyer (If Different)", { name: note.altCustName || "Same as Consignee", address: note.altCustName ? note.altCustAddr : "" })}
          ${PK.metaCard("Excise & Removal Info", [
            ["Invoice No.", note.invNo, true],
            ["Issue Date / Time", `${PK.fmtDate(note.invDate)} ${note.invDateT ? note.invDateT.slice(11, 16) : ""}`],
            ["CE Reg No.", compRaw.ce || "-"],
            ["Range / Div", `${compRaw.rng || "-"} / ${compRaw.divi || "-"}`],
            ["Transport / Veh", `${note.transport || "-"} / ${note.vehicleNo || "-"}`],
            ["DC No(s)", dcNosStr]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:22px;">Sl</th>
              <th>Description of Excisable Goods</th>
              <th class="doc-center" style="width:52px;">Tariff</th>
              <th class="doc-num" style="width:56px;">Qty</th>
              <th class="doc-num" style="width:66px;">Assessable</th>
              <th class="doc-num" style="width:52px;">CE Duty</th>
              <th class="doc-num" style="width:48px;">ED Cess</th>
              <th class="doc-num" style="width:52px;">H.ED Cess</th>
              <th class="doc-num" style="width:64px;">Total Duty</th>
            </tr>
          </thead>
          <tbody>
            ${(note.lines || []).map((l, i) => {
              const lineAssessable = Number(l.amount || 0);
              const lineExcise = lineAssessable * excisePerc / 100;
              const lineCess = lineExcise * cessPerc / 100;
              const lineHCess = lineExcise * highCessPerc / 100;
              return `
                <tr>
                  <td class="doc-center">${i + 1}</td>
                  <td><div class="doc-item-code">${PK.esc(l.code || "")}</div><div class="doc-item-desc">${PK.esc(l.name || "")}</div></td>
                  <td class="doc-center">8481.80</td>
                  <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong>${l.uom ? `<div class="doc-item-meta">${PK.esc(l.uom)}</div>` : ""}</td>
                  <td class="doc-num">${PK.fmtNum(lineAssessable, 2)}</td>
                  <td class="doc-num">${PK.fmtNum(lineExcise, 2)}<div class="doc-item-meta">${excisePerc}%</div></td>
                  <td class="doc-num">${PK.fmtNum(lineCess, 2)}<div class="doc-item-meta">${cessPerc}%</div></td>
                  <td class="doc-num">${PK.fmtNum(lineHCess, 2)}<div class="doc-item-meta">${highCessPerc}%</div></td>
                  <td class="doc-num"><strong>${PK.fmtNum(lineExcise + lineCess + lineHCess, 2)}</strong></td>
                </tr>
              `;
            }).join("")}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="4" class="doc-num">Totals</td>
              <td class="doc-num">${PK.fmtNum(assessable, 2)}</td>
              <td class="doc-num">${PK.fmtNum(exciseAmt, 2)}</td>
              <td class="doc-num">${PK.fmtNum(cessAmt, 2)}</td>
              <td class="doc-num">${PK.fmtNum(highCessAmt, 2)}</td>
              <td class="doc-num">${PK.fmtRs(totalDuty)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Total Duty Payable in Words | Invoice Value: ${PK.fmtRs(note.totVal)}</strong>
          ${PK.esc(PK.wordsINR(totalDuty))}
        </div>
        ${PK.signatures(comp, { leftLabel: "Consignee Receipt", rightLabel: "Authorised Signatory" })}
      </div>
    `;
    window.openPrintPreview({
      title: `Rule 11 Central Excise Invoice - ${note.invNo}`,
      html,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "ORIGINAL FOR RECIPIENT"
    });
  }

  function printExportInvoice(note, compRaw) {
    const PK = window.PrintKit;
    const comp = PK.companyContext(compRaw);
    const currName = getCurrencyName(note.currId);
    const totalQty = (note.lines || []).reduce((acc, l) => acc + Number(l.qty || 0), 0);
    const grandTotal = Number(note.totVal || 0);

    const html = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: note.supplyType && note.supplyType !== "N" ? window.erpSupplyTax.SUPPLY_TYPES[note.supplyType] : "Export Invoice", title: "COMMERCIAL EXPORT INVOICE", subtitle: note.invNo, copyLabel: "EXPORT ORIGINAL" })}
        <div class="doc-meta-grid doc-meta-grid--3">
          ${PK.partyCard("Consignee / Importer", { name: note.custName, address: note.custAddr })}
          ${PK.partyCard("Buyer (If Other)", { name: note.altCustName || "Same as Consignee", address: note.altCustName ? note.altCustAddr : "" })}
          ${PK.metaCard("Export & Customs Details", [
            ["Export Inv No.", note.invNo, true],
            ["Invoice Date", PK.fmtDate(note.invDate)],
            ["Buyer Order / PO", note.poNo ? `${note.poNo}${note.poDate ? " Dt " + PK.fmtDate(note.poDate) : ""}` : ""],
            ["ARE Type / No.", `${note.areType || "ARE-1"} - ${note.areNo || "N/A"}`],
            ...(note.shipBillNo ? [["Shipping Bill", `${note.shipBillNo}${note.shipBillDate ? " Dt " + PK.fmtDate(note.shipBillDate) : ""}`]] : []),
            ...(note.portCode ? [["Port Code", note.portCode]] : []),
            ["Country of Origin", "INDIA"],
            ["Destination", note.transTo || "OVERSEAS"],
            ["Terms", note.payTerm || "LC / TT"]
          ])}
        </div>
        ${exportDeclaration(note, compRaw)}
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:32px;">Sl</th>
              <th>Item Code &amp; Description of Goods</th>
              <th class="doc-num" style="width:72px;">Quantity</th>
              <th class="doc-center" style="width:48px;">UOM</th>
              <th class="doc-num" style="width:86px;">Rate (${PK.esc(currName)})</th>
              <th class="doc-num" style="width:98px;">Amount (${PK.esc(currName)})</th>
            </tr>
          </thead>
          <tbody>
            ${(note.lines || []).map((l, i) => `
              <tr>
                <td class="doc-center">${i + 1}</td>
                <td><div class="doc-item-code">${PK.esc(l.code || "")}</div><div class="doc-item-desc">${PK.esc(l.name || "")}</div></td>
                <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
                <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
                <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.amount, 2)}</strong></td>
              </tr>
            `).join("")}
          </tbody>
          <tfoot>
            ${Number(note.igstAmt || 0) > 0 ? `<tr><td colspan="5" class="doc-num">IGST @ 18% (included in the total)</td><td class="doc-num">${PK.fmtNum(note.igstAmt, 2)}</td></tr>` : ""}
            <tr>
              <td colspan="2" class="doc-num">Total Quantity</td>
              <td class="doc-num">${PK.fmtNum(totalQty, 2)}</td>
              <td colspan="2" class="doc-num">Total FOB / Export Value</td>
              <td class="doc-num">${PK.esc(currName)} ${PK.fmtNum(grandTotal, 2)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Amount Chargeable in Words</strong>
          ${PK.esc(PK.wordsINR(grandTotal, currName))}
        </div>
        ${PK.signatures(comp, { leftLabel: "Exporter Declaration", rightLabel: note.areAuthorisedSign || "Authorised Signatory" })}
      </div>
    `;
    window.openPrintPreview({
      title: `Commercial Export Invoice - ${note.invNo}`,
      html,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "EXPORT ORIGINAL"
    });
  }

  // EOU Handlers
  dom.btnEou.addEventListener("click", () => {
    if (!currentNote || !currentNote.invNo) {
      alert("No data to Edit EOU Details...");
      return;
    }

    const poList = (currentNote.lines || []).map(l => l.poNo).filter(Boolean);
    const distinctPos = [...new Set(poList)];
    if (distinctPos.length > 1) {
      const ok = confirm("Since More than one P.O. involved in this Invoice, Proforma Invoice is different for each P.O. !!!!\n\nIt is advisable not to proceed further...\n\nAnyhow you want to proceed with adding EOU Details to this Invoice !!!");
      if (!ok) return;
    }

    dom.eouLblInv.textContent = currentNote.invNo;
    dom.eouType.value = currentNote.areType || "ARE-1";
    dom.eouAreNo.value = currentNote.areNo || "";
    dom.eouAreDate.value = currentNote.areDate ? currentNote.areDate.slice(0, 10) : "";
    dom.eouAreSign.value = currentNote.areAuthorisedSign || "";
    dom.eouD3No.value = currentNote.d3SalesNo || "";
    dom.eouD3Date.value = currentNote.d3SalesDate ? currentNote.d3SalesDate.slice(0, 10) : "";
    dom.eouD3Sign.value = currentNote.d3AuthorisedSign || "";

    dom.eouModal.hidden = false;
  });

  const closeEou = () => { dom.eouModal.hidden = true; };
  dom.btnEouClose.addEventListener("click", closeEou);
  dom.btnEouX.addEventListener("click", closeEou);

  dom.btnEouSave.addEventListener("click", async () => {
    if (!currentNote || !currentNote.invNo) return;
    const areNo = dom.eouAreNo.value.trim();
    const d3SalesNo = dom.eouD3No.value.trim();
    if (d3SalesNo && !areNo) {
      alert("With out ARE Number, you cannot store the D3 No. !!!");
      return;
    }

    const payload = {
      invNo: currentNote.invNo,
      areType: dom.eouType.value,
      areNo: areNo,
      areDate: dom.eouAreDate.value || null,
      areAuthorisedSign: dom.eouAreSign.value.trim(),
      d3SalesNo: d3SalesNo,
      d3SalesDate: dom.eouD3Date.value || null,
      d3AuthorisedSign: dom.eouD3Sign.value.trim()
    };

    const res = await apiPost("/api/invoice-mfg/eou", payload);
    if (res.error) {
      alert(res.error);
      return;
    }

    Object.assign(currentNote, {
      areType: payload.areType,
      areNo: payload.areNo,
      areDate: payload.areDate,
      areAuthorisedSign: payload.areAuthorisedSign,
      d3SalesNo: payload.d3SalesNo,
      d3SalesDate: payload.d3SalesDate,
      d3AuthorisedSign: payload.d3AuthorisedSign
    });

    alert(res.message || "EOU Details saved successfully.");
    dom.eouModal.hidden = true;
  });

  // Export Details: shipping bill and port code of a saved export invoice (the modal sits outside dom.section)
  const expFlag = (el, message) => {
    const note = document.createElement("span");
    note.className = "invmfg-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    el.parentElement.appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
    el.focus();
  };
  const expClearFlags = () => dom.expModal.querySelectorAll(".invmfg-field-err").forEach((n) => {
    const el = document.getElementById(n.id.replace(/-err$/, ""));
    if (el) { el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby"); }
    n.remove();
  });
  if (dom.btnExport) {
    dom.btnExport.addEventListener("click", () => {
      if (!currentNote || !window.erpSupplyTax.isExport(currentNote.supplyType)) return;
      expClearFlags();
      dom.expLblInv.textContent = currentNote.invNo;
      dom.expSbNo.value = currentNote.shipBillNo || "";
      dom.expSbDate.value = currentNote.shipBillDate || "";
      dom.expPort.value = currentNote.portCode || "";
      dom.expModal.hidden = false;
      dom.expSbNo.focus();
    });
    const closeExp = () => { dom.expModal.hidden = true; dom.btnExport.focus(); };
    dom.btnExpClose.addEventListener("click", closeExp);
    dom.btnExpX.addEventListener("click", closeExp);
    dom.expModal.addEventListener("input", expClearFlags);
    dom.btnExpSave.addEventListener("click", async () => {
      expClearFlags();
      const payload = {
        invNo: currentNote.invNo,
        shipBillNo: dom.expSbNo.value.trim(),
        shipBillDate: dom.expSbDate.value,
        portCode: dom.expPort.value.trim().toUpperCase()
      };
      if (payload.shipBillNo && !/^\d{1,7}$/.test(payload.shipBillNo)) return expFlag(dom.expSbNo, "The shipping bill number is up to 7 digits.");
      if (payload.portCode && !/^[A-Z0-9]{6}$/.test(payload.portCode)) return expFlag(dom.expPort, "The port code is 6 letters or digits, for example INNSA1.");
      const res = await apiPost("/api/invoice-mfg/export-details", payload);
      if (res.error) {
        const el = { shipBillNo: dom.expSbNo, shipBillDate: dom.expSbDate, portCode: dom.expPort }[res.field] || dom.expSbNo;
        return expFlag(el, res.error);
      }
      Object.assign(currentNote, { shipBillNo: res.shipBillNo, shipBillDate: res.shipBillDate, portCode: res.portCode });
      if (typeof window.showToast === "function") window.showToast("Export Details saved.", "success");
      closeExp();
    });
  }

  // Debit Note Dialog (frmDbCrNote)
  let debitMaxAllowed = 0;
  let debitOldBalance = 0;
  let debitOldAmt = 0;

  function updateDebitBalPreview() {
    const entered = parseFloat(dom.dbAmt.value) || 0;
    dom.dbTotal.value = fmt2(entered);
    const newBal = (debitOldBalance + debitOldAmt) - entered;
    dom.dbLblNewBal.textContent = "Rs. " + fmt2(newBal);
    if (newBal < 0) {
      dom.dbLblNewBal.style.color = "#cc0000";
    } else {
      dom.dbLblNewBal.style.color = "#000080";
    }
  }

  dom.dbAmt.addEventListener("input", updateDebitBalPreview);

  const closeDebitModal = () => { dom.debitModal.hidden = true; };
  dom.btnDbClose.addEventListener("click", closeDebitModal);
  dom.btnDbX.addEventListener("click", closeDebitModal);

  dom.btnDebit.addEventListener("click", () => {
    if (!currentNote || !currentNote.invNo) {
      alert("Please save or open an invoice record first.");
      return;
    }
    const custOpt = dom.cust.selectedOptions[0];
    const custName = custOpt ? custOpt.textContent.trim() : (currentNote.custName || "");
    dom.dbLblCust.textContent = custName;
    dom.dbLblInv.textContent = currentNote.invNo;

    debitOldBalance = Number(currentNote.balance != null ? currentNote.balance : currentNote.totVal) || 0;
    debitOldAmt = Number(currentNote.debitAmt || currentNote.debit || 0);
    debitMaxAllowed = Number((debitOldBalance + debitOldAmt).toFixed(2));
    dom.dbLblMax.textContent = fmt2(debitMaxAllowed);

    dom.dbAmt.value = debitOldAmt > 0 ? debitOldAmt.toFixed(2) : "";
    dom.dbTotal.value = fmt2(debitOldAmt);
    dom.dbRem.value = currentNote.debitRem || "";
    dom.btnDbSave.textContent = (debitOldAmt === 0 && !currentNote.debitRem) ? "Save" : "Modify";

    updateDebitBalPreview();
    dom.debitModal.hidden = false;
    dom.dbAmt.focus();
  });

  dom.btnDbSave.addEventListener("click", async () => {
    if (!currentNote || !currentNote.invNo) return;
    const debit = parseFloat(dom.dbAmt.value) || 0;
    if (debit < 0) {
      alert("Debit Amount cannot be negative.");
      return;
    }
    if (debit > debitMaxAllowed) {
      alert("The (Amount + TDS) should not exceed Rs. " + fmt2(debitMaxAllowed));
      dom.dbAmt.value = fmt2(debitMaxAllowed);
      updateDebitBalPreview();
      return;
    }

    const actionText = dom.btnDbSave.textContent.trim().replace("&", "");
    if (!confirm("Are you sure to " + actionText + "?")) return;

    const payload = {
      invNo: currentNote.invNo,
      debit: debit,
      tds: 0,
      debitRem: dom.dbRem.value.trim()
    };

    const res = await apiPost("/api/invoice-mfg/debit-note", payload);
    if (res.error) {
      alert(res.error);
      return;
    }
    alert(res.message || "Debit Note updated successfully.");
    dom.debitModal.hidden = true;
    await fetchBundle(currentNote.invNo, false);
  });

  // Printer Event Listeners
  dom.btnTaxPrint.addEventListener("click", async () => {
    if (!currentNote || !currentNote.invNo) {
      alert("No data to Print...");
      return;
    }
    const comp = await apiGet("/api/print-head");
    if (comp.error) {
      alert(comp.error);
      return;
    }
    printTaxInvoice(currentNote, comp);
  });

  dom.btnExcPrint.addEventListener("click", async () => {
    if (!currentNote || !currentNote.invNo) {
      alert("No data to Print...");
      return;
    }
    const comp = await apiGet("/api/print-head");
    if (comp.error) {
      alert(comp.error);
      return;
    }
    printExciseInvoice(currentNote, comp);
  });

  dom.btnExpPrint.addEventListener("click", async () => {
    if (!currentNote || !currentNote.invNo) {
      alert("You have save the record first, to prepare Export Invoice!!!");
      return;
    }
    const comp = await apiGet("/api/print-head");
    if (comp.error) {
      alert(comp.error);
      return;
    }
    printExportInvoice(currentNote, comp);
  });

  if (dom.btnGstPortal) {
    dom.btnGstPortal.addEventListener("click", () => {
      if (!currentNote || !currentNote.invNo) {
        alert("Please select or save an Invoice first.");
        return;
      }
      if (window.openGstPortalModal) {
        window.openGstPortalModal({
          docType: "mfg",
          docNo: currentNote.invNo,
          docDate: currentNote.invDate,
          custName: currentNote.custName,
          custGstin: currentNote.custGstin,
          posState: currentNote.posState,
          taxableAmt: currentNote.taxableAmt,
          totVal: currentNote.totVal,
          vehicleNo: currentNote.vehicleNo,
          transporter: currentNote.transport
        });
      }
    });
  }

  if (dom.btnMtc) {
    dom.btnMtc.addEventListener("click", () => {
      if (!currentNote || !currentNote.invNo) {
        alert("Please select or save an Invoice first.");
        return;
      }
      let heat = "";
      if (lines && lines.length > 0) {
        heat = lines[0].heat_no || lines[0].heat || "";
      }
      if (!heat) {
        heat = prompt("Enter Heat Number for MTC 3.1 Certificate:", "");
      }
      if (heat && heat.trim()) {
        const url = `/api/print?type=mtc&heat_no=${encodeURIComponent(heat.trim())}`;
        if (typeof window.openServerPrintPreview === "function") {
          window.openServerPrintPreview(url, { title: `EN 10204 3.1 MTC (${heat.trim()})`, size: "a4", orientation: "portrait" });
        } else {
          window.open(url, "_blank");
        }
      }
    });
  }

  if (dom.btnPacking) {
    dom.btnPacking.addEventListener("click", () => {
      if (!currentNote || !currentNote.invNo) {
        alert("Please select or save an Invoice first.");
        return;
      }
      const firstLine = lines && lines.length > 0 ? lines[0] : {};
      const custName = currentNote.custName || dom.cust?.selectedOptions?.[0]?.textContent?.trim() || "";
      const prefill = {
        refDocType: "INVOICE",
        refDocNo: currentNote.invNo,
        customerName: custName,
        partCode: firstLine.item_code || firstLine.code || "",
        partName: firstLine.item_name || firstLine.name || "",
        heatNo: firstLine.heat_no || "",
        batchNo: firstLine.batch_no || "",
        targetQty: Number(firstLine.qty || 0)
      };
      if (window.openPackingHub) window.openPackingHub(prefill);
    });
  }

  // Interactive DC Checklist Cards synced with #invmfg-dcs
  function syncDcChecklist() {
    if (!dom.dcs) return;
    let listEl = document.getElementById("invmfg-dc-checklist");
    if (!listEl) {
      listEl = document.createElement("div");
      listEl.id = "invmfg-dc-checklist";
      listEl.className = "erp-dc-checklist";
      dom.dcs.insertAdjacentElement("afterend", listEl);
      dom.dcs.classList.add("sr-only");
    }
    const opts = Array.from(dom.dcs.options || []).filter((o) => o.value);
    if (!opts.length) {
      listEl.innerHTML = `<div class="erp-reg-muted-note">Select a customer to view pending Delivery Challans.</div>`;
      return;
    }
    listEl.innerHTML = "";
    opts.forEach((opt) => {
      const card = document.createElement("label");
      card.className = `erp-dc-card${opt.selected ? " is-checked" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = opt.selected;
      cb.disabled = dom.dcs.disabled;
      cb.addEventListener("change", () => {
        opt.selected = cb.checked;
        card.classList.toggle("is-checked", cb.checked);
        dom.dcs.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const metaBox = document.createElement("span");
      metaBox.className = "erp-dc-card-meta";
      metaBox.innerHTML = `<span class="erp-dc-card-no">${escapeHtml(opt.textContent.trim())}</span><span class="erp-dc-card-sub">Click to include in invoice</span>`;
      card.append(cb, metaBox);
      listEl.appendChild(card);
    });
  }
  if (dom.dcs) {
    new MutationObserver(syncDcChecklist).observe(dom.dcs, { childList: true, attributes: true, attributeFilter: ["disabled"] });
    dom.dcs.addEventListener("change", syncDcChecklist);
    syncDcChecklist();
  }

  window.getInvoiceMfgContext = function () {
    const selectedOpts = dom.dcs ? Array.from(dom.dcs.selectedOptions || []) : [];
    const custName = currentNote?.custName || dom.cust?.selectedOptions?.[0]?.textContent?.trim() || "";
    const invNo = currentNote?.invNo || dom.no?.value || "";
    const invDate = currentNote?.invDate || dom.date?.value || "";
    const totVal = Number(currentNote?.totVal ?? dom.totVal?.value ?? 0);
    return {
      custId: Number(currentNote?.custId || dom.cust?.value || 0),
      custName,
      invNo,
      invDate,
      totVal,
      dcInvIds: selectedOpts.map((o) => Number(o.value)).filter(Boolean),
      dcNos: selectedOpts.map((o) => o.textContent.trim()).filter(Boolean),
      partyType: "Customer",
      partyName: custName,
      amount: totVal,
      refNo: invNo,
      narration: invNo ? `Receipt against Sales Invoice ${invNo}${custName ? ` (${custName})` : ""}` : ""
    };
  };

  window.openInvoiceMfgFromDc = async function (ctx) {
    dockChrome();
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    dom.section.classList.remove("erp-panel-parked");
    dom.section.removeAttribute("aria-hidden");
    dom.section.hidden = false;
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(dom.section);
    await fetchBundle(null, true);
    if (ctx && ctx.custId && dom.cust) {
      dom.cust.value = String(ctx.custId);
      await loadCustomerDcs(Number(ctx.custId));
      if (ctx.dcInvId && dom.dcs) {
        Array.from(dom.dcs.options).forEach((o) => {
          o.selected = Number(o.value) === Number(ctx.dcInvId);
        });
        syncDcChecklist();
        await loadDcLines();
      }
    }
  };

  dom.btnX.addEventListener("click", () => window.closeInvoiceMfg());
  dom.btnClose.addEventListener("click", () => window.closeInvoiceMfg());

  // Window openers
  // Compact layout (invoice-mfg-layout.css): wizard bar joins the title bar, Find goes back to the search box and
  // "More Actions" sits next to Save. Only with that stylesheet linked, so removing its <link> reverts it.
  function dockChrome() {
    if (!document.querySelector('link[href*="invoice-mfg-layout.css"]')) return;
    const title = dom.section.querySelector(".invmfg-titlebar");
    const bar = dom.section.querySelector(".invmfg-card > .erp-wizard-bar");
    if (title && bar) title.insertBefore(bar, title.lastElementChild);
    if (dom.btnFind.parentElement !== dom.searchNo.parentElement) {
      dom.btnFind.classList.remove("erp-more-menu-item");
      dom.btnFind.removeAttribute("role");
      dom.searchNo.after(dom.btnFind);
    }
    const more = dom.section.querySelector(".invmfg-footer > .erp-more-actions-wrap");
    if (more) dom.btnSave.after(more);
  }
  window.addEventListener("load", dockChrome);

  window.openInvoiceMfg = async function (isNew = false) {
    dockChrome();
    if (!window.ERP_MULTI_TAB) {
      if (window.closeCompany) window.closeCompany();
      if (window.closeProdn) window.closeProdn();
      if (window.closeScn) window.closeScn();
      if (window.closeAssm) window.closeAssm();
      if (window.closeMat) window.closeMat();
      if (window.closeQuote) window.closeQuote();
      if (window.closeMfgPO) window.closeMfgPO();
      if (window.closeDC) window.closeDC();
    }

    dom.section.hidden = false;
    dom.section.classList.remove("erp-panel-parked");
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(dom.section);
    await fetchBundle(null, Boolean(isNew));
    if (!isNew && !currentNote && meta.ids.length === 0) {
      await fetchBundle(null, true);
    }
  };

  window.closeInvoiceMfg = function () {
    dom.section.hidden = true;
  };
})();
