(() => {
  let mode = "view"; // "view" | "new"
  let currentNote = null;
  let lines = [];
  let meta = {
    customers: [],
    allCustomers: [],
    currencies: [],
    ids: [],
    nextNo: "1"
  };

  const dom = {
    section: document.getElementById("labour-invoice"),
    titlebar: document.querySelector("#labour-invoice .invmfg-titlebar"),
    btnX: document.getElementById("invlab-btn-x"),
    btnClose: document.getElementById("invlab-btn-close"),
    btnCorres: document.getElementById("invlab-btn-corres"),

    // Left panel
    cust: document.getElementById("invlab-cust"),
    altCust: document.getElementById("invlab-alt-cust"),
    dcs: document.getElementById("invlab-dcs"),
    rem: document.getElementById("invlab-rem"),
    btnDebit: document.getElementById("invlab-btn-debit"),

    // Right panel
    no: document.getElementById("invlab-no"),
    date: document.getElementById("invlab-date"),
    time: document.getElementById("invlab-time"),
    payterm: document.getElementById("invlab-payterm"),
    pfPerc: document.getElementById("invlab-pf-perc"),
    pfRs: document.getElementById("invlab-pf-rs"),

    // Modern GST Elements
    regimeGst: document.getElementById("invlab-regime-gst"),
    gstPanel: document.getElementById("invlab-gst-panel"),
    posState: document.getElementById("invlab-pos-state"),
    supplyType: document.getElementById("invlab-supply-type"),
    supplyNature: document.getElementById("invlab-supply-nature"),
    taxableAmt: document.getElementById("invlab-taxable-amt"),
    totGst: document.getElementById("invlab-tot-gst"),
    cgstSgstRow: document.getElementById("invlab-cgst-sgst-row"),
    cgstAmt: document.getElementById("invlab-cgst-amt"),
    sgstAmt: document.getElementById("invlab-sgst-amt"),
    igstRow: document.getElementById("invlab-igst-row"),
    igstLabel: document.querySelector('label[for="invlab-igst-amt"]'),
    igstAmt: document.getElementById("invlab-igst-amt"),
    roundOff: document.getElementById("invlab-round-off"),

    otherChrg: document.getElementById("invlab-other-chrg"),
    totVal: document.getElementById("invlab-tot-val"),
    curr: document.getElementById("invlab-curr"),

    // Grid
    gridBody: document.getElementById("invlab-grid-body"),

    // Footer
    lblItem: document.getElementById("invlab-item-name"),
    lblUom: document.getElementById("invlab-uom-name"),
    chkPreformat: document.getElementById("invlab-chk-preformat"),
    searchNo: document.getElementById("invlab-search-no"),
    btnFind: document.getElementById("invlab-btn-find"),

    btnTaxPrint: document.getElementById("invlab-btn-tax-print"),
    btnExcPrint: document.getElementById("invlab-btn-exc-print"),
    btnExpPrint: document.getElementById("invlab-btn-exp-print"),
    btnGstPortal: document.getElementById("invlab-btn-gst-portal"),

    btnNew: document.getElementById("invlab-btn-new"),
    btnSave: document.getElementById("invlab-btn-save"),
    btnDelete: document.getElementById("invlab-btn-delete"),
    btnFirst: document.getElementById("invlab-btn-first"),
    btnPrev: document.getElementById("invlab-btn-prev"),
    btnNext: document.getElementById("invlab-btn-next"),
    btnLast: document.getElementById("invlab-btn-last"),
    btnEou: document.getElementById("invlab-btn-eou"),

    // EOU Modal
    eouModal: document.getElementById("invlab-eou-modal"),
    eouLblInv: document.getElementById("invlab-eou-lbl-inv"),
    eouType: document.getElementById("invlab-eou-type"),
    eouAreNo: document.getElementById("invlab-eou-are-no"),
    eouAreDate: document.getElementById("invlab-eou-are-date"),
    eouAreSign: document.getElementById("invlab-eou-are-sign"),
    eouD3No: document.getElementById("invlab-eou-d3-no"),
    eouD3Date: document.getElementById("invlab-eou-d3-date"),
    eouD3Sign: document.getElementById("invlab-eou-d3-sign"),
    btnEouSave: document.getElementById("invlab-eou-btn-save"),
    btnEouClose: document.getElementById("invlab-eou-btn-close"),
    btnEouX: document.getElementById("invlab-eou-btn-x"),

    // Debit Note Modal (frmDbCrNote)
    debitModal: document.getElementById("invlab-debit-modal"),
    dbLblCust: document.getElementById("invlab-db-lbl-cust"),
    dbLblInv: document.getElementById("invlab-db-lbl-inv"),
    dbLblMax: document.getElementById("invlab-db-lbl-max"),
    dbAmt: document.getElementById("invlab-db-amt"),
    dbTds: document.getElementById("invlab-db-tds"),
    dbTotal: document.getElementById("invlab-db-total"),
    dbRem: document.getElementById("invlab-db-rem"),
    dbLblNewBal: document.getElementById("invlab-db-lbl-new-bal"),
    btnDbSave: document.getElementById("invlab-db-btn-save"),
    btnDbClose: document.getElementById("invlab-db-btn-close"),
    btnDbX: document.getElementById("invlab-db-btn-x")
  };
  const flags = window.erpFlags(dom.section, dom.btnSave); // inline Save errors (window-kit.js)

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

  let gstStates = [];
  let factoryState = "29";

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
      console.warn("Failed to load GST states for Labour Invoice", e);
    }
  }

  function setMode(m) {
    mode = m;
    const isEdit = (mode === "new");

    dom.cust.disabled = !isEdit;
    dom.altCust.disabled = !isEdit;
    dom.dcs.disabled = !isEdit;
    dom.rem.disabled = !isEdit;

    dom.no.readOnly = !isEdit;
    dom.date.disabled = !isEdit;
    dom.time.disabled = !isEdit;
    dom.payterm.disabled = !isEdit;
    dom.pfPerc.disabled = !isEdit;
    dom.pfRs.disabled = !isEdit;

    if (dom.posState) dom.posState.disabled = !isEdit;
    if (dom.supplyType) dom.supplyType.disabled = !isEdit;
    dom.otherChrg.disabled = !isEdit;
    dom.curr.disabled = !isEdit;

    dom.btnSave.disabled = !isEdit;
    dom.btnDelete.disabled = isEdit || !currentNote;
    dom.btnEou.disabled = isEdit || !currentNote;

    dom.btnFirst.disabled = isEdit || meta.ids.length === 0;
    dom.btnPrev.disabled = isEdit || meta.ids.length === 0;
    dom.btnNext.disabled = isEdit || meta.ids.length === 0;
    dom.btnLast.disabled = isEdit || meta.ids.length === 0;

    dom.btnTaxPrint.disabled = isEdit || !currentNote;
    dom.btnExcPrint.disabled = isEdit || !currentNote;
    dom.btnExpPrint.disabled = isEdit || !currentNote;
    if (dom.btnGstPortal) dom.btnGstPortal.disabled = isEdit || !currentNote;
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
    emptyAlt.textContent = "-- Optional Consignee / Party --";
    dom.altCust.appendChild(emptyAlt);
    for (const c of meta.allCustomers) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      dom.altCust.appendChild(opt);
    }

    // Currency
    dom.curr.innerHTML = "";
    for (const cu of meta.currencies) {
      const opt = document.createElement("option");
      opt.value = cu.id;
      opt.textContent = cu.name;
      dom.curr.appendChild(opt);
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
    const taxableBase = Math.round((basic + pfAmt) * 100) / 100;
    const otherChrg = Number(dom.otherChrg.value || 0);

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
        <td style="text-align: right;">${fmt2(l.qty)}</td>
        <td><input type="number" step="0.01" class="invmfg-line-rate" value="${fmt2(l.rate)}" ${mode !== 'new' ? 'readonly' : ''}></td>
        <td><input type="number" step="0.01" class="invmfg-line-disc" value="${fmt2(l.discount)}" ${mode !== 'new' ? 'readonly' : ''}></td>
        <td style="text-align: right; font-weight: bold;" class="invmfg-line-amt">${fmt2(l.amount)}</td>
      `;

      tr.addEventListener("click", () => {
        document.querySelectorAll("#invlab-grid-body tr").forEach(r => r.classList.remove("selected"));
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

  function renderGstSummary(note) {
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
    const isIntra = (igstAmt > 0 && cgstAmt === 0 && sgstAmt === 0)
      ? false
      : ((cgstAmt > 0 || sgstAmt > 0) && igstAmt === 0 ? true : (posState === factoryState));

    if (dom.taxableAmt) dom.taxableAmt.value = fmt2(note.taxableAmt || 0);
    if (dom.cgstAmt) dom.cgstAmt.value = fmt2(cgstAmt);
    if (dom.sgstAmt) dom.sgstAmt.value = fmt2(sgstAmt);
    if (dom.igstAmt) dom.igstAmt.value = fmt2(igstAmt);
    if (dom.totGst) dom.totGst.value = fmt2(note.totalGst || 0);
    if (dom.roundOff) dom.roundOff.value = fmt2(note.roundOff || 0);

    if (dom.supplyNature) {
      if (note.taxRegime && note.taxRegime !== "GST") {
        const prefix = isIntra ? "Intra-State Supply" : "Inter-State Supply";
        dom.supplyNature.textContent = `${prefix} (State ${posState}: Non-GST / Exempt 0%)`;
      } else if (isIntra) {
        const cRate = (note.cgstRate !== undefined && note.cgstRate !== null) ? Number(note.cgstRate) : 9;
        const sRate = (note.sgstRate !== undefined && note.sgstRate !== null) ? Number(note.sgstRate) : 9;
        dom.supplyNature.textContent = `Intra-State Supply (State ${posState}: CGST ${cRate}% + SGST ${sRate}%)`;
      } else {
        const iRate = (note.igstRate !== undefined && note.igstRate !== null) ? Number(note.igstRate) : 18;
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

  function renderNote(note) {
    currentNote = note;
    if (!note) {
      dom.cust.value = "";
      dom.altCust.value = "";
      dom.dcs.innerHTML = "";
      dom.rem.value = "";
      dom.no.value = meta.nextNo || "1";
      const now = new Date();
      dom.date.value = window.erpToday(now);
      dom.time.value = now.toTimeString().slice(0, 5);
      dom.payterm.value = "";
      dom.pfPerc.value = "";
      dom.pfRs.value = "";

      if (dom.posState) dom.posState.value = factoryState || "29";
      if (dom.supplyType) dom.supplyType.value = "N";
      renderGstSummary(null);

      dom.otherChrg.value = "";
      dom.totVal.value = "0.00";
      const rOpt = meta.currencies.find(c => c.name.toUpperCase().includes("RUPEE"));
      if (rOpt) dom.curr.value = rOpt.id;
      lines = [];
      renderLines();
      setMode("view");
      updateCorresButton(0, 0);
      return;
    }

    dom.cust.value = String(note.custId || "");
    dom.altCust.value = String(note.altCustId || "");

    dom.dcs.innerHTML = "";
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = note.dcNos ? `DC: ${note.dcNos}` : `Labour DC Outwards`;
    opt.selected = true;
    dom.dcs.appendChild(opt);

    dom.rem.value = note.invRem || "";
    dom.no.value = note.invNo || "";
    dom.date.value = note.invDate || "";
    if (note.invDateT && note.invDateT.includes("T")) {
      dom.time.value = note.invDateT.split("T")[1].slice(0, 5);
    } else {
      dom.time.value = "12:00";
    }

    dom.payterm.value = note.payTerm || "";
    dom.pfPerc.value = note.packForwd ? String(note.packForwd) : "";
    dom.pfRs.value = note.packForwardInRs ? String(note.packForwardInRs) : "";

    if (dom.posState) dom.posState.value = note.posState || factoryState || "29";
    if (dom.supplyType) dom.supplyType.value = window.erpSupplyTax.typeOf(note.supplyType);
    renderGstSummary(note);

    dom.otherChrg.value = note.anyOtherChrg ? String(note.anyOtherChrg) : "";
    dom.totVal.value = fmt2(note.totVal || 0);
    dom.curr.value = String(note.currId || (meta.currencies[0] && meta.currencies[0].id) || 1);

    lines = (note.lines || []).map(l => ({ ...l }));
    renderLines();
    setMode("view");
    loadCorresCount(note.invNo);
  }

  async function loadCorresCount(invNo) {
    if (!invNo) {
      updateCorresButton(0, 0);
      return;
    }
    try {
      const data = await apiGet(`/api/corres/count?for=Invoice&ref=${encodeURIComponent(invNo)}`);
      updateCorresButton(data.current || 0, data.total || 0);
    } catch {
      updateCorresButton(0, 0);
    }
  }

  function updateCorresButton(curr, tot) {
    dom.btnCorres.textContent = `Correspondences (${curr}/${tot})`;
  }

  async function fetchBundle(invNo, isNew) {
    await loadGstStates();
    const q = isNew ? "?new=1" : (invNo ? `?invNo=${encodeURIComponent(invNo)}` : "");
    const data = await apiGet(`/api/labour-invoice${q}`);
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

    populateDropdowns(isNew);

    if (isNew) {
      currentNote = null;
      dom.cust.value = "";
      dom.altCust.value = "";
      dom.dcs.innerHTML = "";
      dom.rem.value = "";
      dom.no.value = meta.nextNo;
      const now = new Date();
      dom.date.value = window.erpToday(now);
      dom.time.value = now.toTimeString().slice(0, 5);
      dom.payterm.value = "";
      dom.pfPerc.value = "";
      dom.pfRs.value = "";

      if (dom.posState) dom.posState.value = factoryState || "29";
      if (dom.supplyType) dom.supplyType.value = "N";
      renderGstSummary(null);

      dom.otherChrg.value = "";
      dom.totVal.value = "0.00";
      const rOpt = meta.currencies.find(c => c.name.toUpperCase().includes("RUPEE"));
      if (rOpt) dom.curr.value = rOpt.id;
      lines = [];
      renderLines();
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
  }

  // Event Handlers
  dom.cust.addEventListener("change", async () => {
    if (mode !== "new") return;
    const custId = Number(dom.cust.value || 0);
    dom.dcs.innerHTML = "";
    lines = [];
    renderLines();
    if (dom.supplyType) dom.supplyType.value = "N";
    recalcTotals();
    if (!custId) return;

    const cObj = (meta.customers || []).find(c => c.id === custId) || (meta.allCustomers || []).find(c => c.id === custId);
    if (cObj && dom.posState) {
      dom.posState.value = cObj.stateCode || factoryState || "29";
    }
    if (dom.supplyType) dom.supplyType.value = window.erpSupplyTax.defaultSupplyType(cObj && cObj.stateCode);
    recalcTotals();

    try {
      const res = await apiGet(`/api/labour-invoice/customer-dcs?custId=${custId}`);
      for (const d of res.dcs) {
        const opt = document.createElement("option");
        opt.value = d.dcId;
        opt.textContent = `${d.dcNo} (${d.dcDate}) - Qty: ${d.totQty} [PO: ${d.poNo || 'N/A'}]`;
        dom.dcs.appendChild(opt);
      }
      if (res.defaults) {
        const def = res.defaults;
        if (def.packforwd) dom.pfPerc.value = String(def.packforwd);
        if (def.packforwardinrs) dom.pfRs.value = String(def.packforwardinrs);
        if (def.payterm) dom.payterm.value = def.payterm;
        if (def.currid) dom.curr.value = def.currid;
      }
      recalcTotals();
    } catch (err) {
      console.error("Failed to load customer DCs:", err);
    }
  });

  dom.dcs.addEventListener("change", async () => {
    if (mode !== "new") return;
    const selectedIds = Array.from(dom.dcs.selectedOptions).map(o => o.value).filter(Boolean);
    if (selectedIds.length === 0) {
      lines = [];
      renderLines();
      recalcTotals();
      return;
    }

    try {
      const res = await apiGet(`/api/labour-invoice/dc-lines?dcIds=${selectedIds.join(',')}`);
      lines = (res.lines || []).map(l => ({ ...l }));
      renderLines();
      recalcTotals();
    } catch (err) {
      console.error("Failed to load DC lines:", err);
    }
  });

  // Recalc on tax changes
  [
    dom.pfPerc, dom.pfRs, dom.otherChrg
  ].filter(Boolean).forEach(inp => {
    inp.addEventListener("input", recalcTotals);
  });

  if (dom.posState) {
    dom.posState.addEventListener("change", recalcTotals);
  }
  if (dom.supplyType) dom.supplyType.addEventListener("change", recalcTotals);

  // Toolbar Actions
  dom.btnNew.addEventListener("click", async () => {
    await fetchBundle(null, true);
  });

  dom.btnSave.addEventListener("click", async () => {
    const custId = Number(dom.cust.value || 0);
    if (!custId) {
      return flags.stop(dom.cust, "Choose the customer.");
    }

    const invNo = dom.no.value.trim();
    if (!invNo) {
      return flags.stop(dom.no, "Enter the invoice number.");
    }

    const currId = Number(dom.curr.value || 0);
    if (!currId) {
      return flags.stop(dom.curr, "Choose the currency.");
    }

    const dcIds = Array.from(dom.dcs.selectedOptions).map(o => Number(o.value)).filter(Boolean);
    if (dcIds.length === 0) {
      return flags.stop(dom.dcs, dom.dcs.options.length ? "Tick at least one DC to invoice." : "This customer has no DCs waiting for an invoice.");
    }

    recalcTotals();
    const totVal = Number(dom.totVal.value || 0);
    if (!(totVal > 0)) {
      return flags.stop(dom.totVal, "The invoice value is 0: check the rates on the DC lines.");
    }

    if (Number(dom.pfPerc.value || 0) > 0 && Number(dom.pfRs.value || 0) > 0) {
      return flags.stop(dom.pfRs, "Fill P&F % or P&F Rs, not both.");
    }

    if (dom.supplyType) {
      const cObj = (meta.allCustomers || []).find(c => c.id === custId) || (meta.customers || []).find(c => c.id === custId);
      const party = window.erpSupplyTax.partyProblem(dom.supplyType.value, { posState: dom.posState ? dom.posState.value : "", gstin: cObj && cObj.gstin });
      if (party) return flags.stop(dom.supplyType, party);
    }

    if (!confirm("Are You Sure To Save ?")) return;

    const posStateVal = dom.posState ? (dom.posState.value || factoryState || "29") : (factoryState || "29");
    const supplyType = dom.supplyType ? dom.supplyType.value : "N";
    const split = window.erpSupplyTax.gstSplit(0, supplyType, posStateVal, factoryState);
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

      taxRegime: "GST",
      posState: posStateVal,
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

      servTax: 0,
      cessOnServTax: 0,
      highCessOnServTax: 0,
      cst: 0,
      vat: 0,
      isFormC: false,
      isForm37: false,
      isFormH: false,
      surcharge: 0,

      otherCharges: Number(dom.otherChrg.value || 0),
      totVal,
      currId,
      todayVal: 1.0,
      invRem: dom.rem.value.trim(),
      lines: lines.map(l => ({
        dcId: l.dcId,
        subSlNo: l.subSlNo,
        rate: Number(l.rate || 0),
        discount: Number(l.discount || 0),
        amount: Number(l.amount || 0)
      }))
    };

    const res = await apiPost("/api/labour-invoice/save", payload);
    if (res.error && res.field === "supplyType" && dom.supplyType) {
      return flags.stop(dom.supplyType, res.error);
    }
    if (res.error) {
      alert(res.error);
      return;
    }
    if (res.warning && typeof window.showToast === "function") window.showToast(res.warning, "warning", 10000);

    alert(res.message || "Record Stored successfully .");
    await fetchBundle(res.invNo || invNo, false);
  });

  dom.btnDelete.addEventListener("click", async () => {
    if (!currentNote) return;
    if (!confirm("Are You Sure To DELETE this INVOICE ? ")) return;

    const res = await apiPost("/api/labour-invoice/delete", { invNo: currentNote.invNo });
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
    const q = dom.searchNo.value.trim();
    if (!q) return;
    await fetchBundle(q, false);
  });

  dom.searchNo.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") {
      const q = dom.searchNo.value.trim();
      if (!q) return;
      await fetchBundle(q, false);
    }
  });

  // EOU Modal Handlers
  dom.btnEou.addEventListener("click", () => {
    if (!currentNote) return;
    dom.eouLblInv.textContent = currentNote.invNo;
    dom.eouType.value = currentNote.areType || "ARE-1";
    dom.eouAreNo.value = currentNote.areNo || "";
    dom.eouAreDate.value = currentNote.areDate || "";
    dom.eouAreSign.value = currentNote.areAuthorisedSign || "";
    dom.eouD3No.value = currentNote.d3SalesNo || "";
    dom.eouD3Date.value = currentNote.d3SalesDate || "";
    dom.eouD3Sign.value = currentNote.d3AuthorisedSign || "";
    dom.eouModal.hidden = false;
  });

  dom.btnEouClose.addEventListener("click", () => { dom.eouModal.hidden = true; });
  dom.btnEouX.addEventListener("click", () => { dom.eouModal.hidden = true; });

  dom.btnEouSave.addEventListener("click", async () => {
    if (!currentNote) return;
    const payload = {
      invNo: currentNote.invNo,
      areType: dom.eouType.value,
      areNo: dom.eouAreNo.value.trim(),
      areDate: dom.eouAreDate.value,
      areAuthorisedSign: dom.eouAreSign.value.trim(),
      d3SalesNo: dom.eouD3No.value.trim(),
      d3SalesDate: dom.eouD3Date.value,
      d3AuthorisedSign: dom.eouD3Sign.value.trim()
    };

    const res = await apiPost("/api/labour-invoice/eou", payload);
    if (res.error) {
      alert(res.error);
      return;
    }

    alert(res.message || "EOU Details Stored successfully .");
    dom.eouModal.hidden = true;
    await fetchBundle(currentNote.invNo, false);
  });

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

    const res = await apiPost("/api/labour-invoice/debit-note", payload);
    if (res.error) {
      alert(res.error);
      return;
    }
    alert(res.message || "Debit Note updated successfully.");
    dom.debitModal.hidden = true;
    await fetchBundle(currentNote.invNo, false);
  });

  // Correspondences button
  dom.btnCorres.addEventListener("click", () => {
    if (!currentNote || !currentNote.invNo) {
      alert("Save invoice record first to manage Correspondences.");
      return;
    }
    if (window.openCorres) {
      window.openCorres("Invoice", currentNote.invNo, currentNote.custName || "");
    }
  });

  // Close & X
  function closeWindow() {
    dom.section.hidden = true;
    dom.section.style.display = "none";
  }
  dom.btnClose.addEventListener("click", closeWindow);
  dom.btnX.addEventListener("click", closeWindow);

  // Printers (Tax, Excise, Export)
  async function printInvoice(type) {
    if (!currentNote) return;
    const PK = window.PrintKit;
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);

    const note = currentNote;
    const title = type === "tax" ? "TAX INVOICE (JOB WORK)" : (type === "excise" ? "TAX INVOICE (LABOUR)" : "EXPORT INVOICE (LABOUR)");
    const cgstAmt = Number(note.cgstAmt || 0);
    const sgstAmt = Number(note.sgstAmt || 0);
    const igstAmt = Number(note.igstAmt || 0);
    const isInter = (igstAmt > 0 && cgstAmt === 0 && sgstAmt === 0)
      ? true
      : ((cgstAmt > 0 || sgstAmt > 0) && igstAmt === 0 ? false : Boolean((note.supplyType && note.supplyType !== "N") || (note.posState && String(note.posState) !== String(factoryState))));
    const exportLine = window.erpSupplyTax.declaration(note.supplyType, compRaw.lutNo);
    const isNonGst = Boolean(note.taxRegime && note.taxRegime !== "GST");
    const cRate = Number(note.cgstRate ?? 9);
    const sRate = Number(note.sgstRate ?? 9);
    const iRate = Number(note.igstRate ?? 18);
    const grandTotal = Number(note.totVal || 0);

    const html = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Section 31 CGST · Job Work Services (SAC 9988)", title, subtitle: note.invNo, copyLabel: "ORIGINAL FOR RECIPIENT" })}
        <div class="doc-meta-grid doc-meta-grid--3">
          ${PK.partyCard("Buyer / Consignee", {
            name: note.custName,
            address: note.custAddr || "",
            gstin: note.custGstin || note.gstin || "",
            code: note.vendCode || "",
            phone: note.custContact || ""
          })}
          ${PK.partyCard("Party (If Other Than Consignee)", {
            name: note.altCustName || "Same as Consignee",
            address: note.altCustName ? (note.altCustAddr || "") : ""
          })}
          ${PK.metaCard("Invoice & Dispatch Details", [
            ["Invoice No.", note.invNo, true],
            ["Invoice Date", `${PK.fmtDate(note.invDate)} ${note.invDateT ? note.invDateT.slice(11, 16) : ""}`.trim()],
            ["Place of Supply", `State Code ${note.posState || comp.stateCode || "29"}`],
            ["Delivery Challan(s)", note.dcNos || "N/A"],
            ["Cust PO / WO", note.poNo ? `${note.poNo}${note.poDate ? " Dt " + PK.fmtDate(note.poDate) : ""}` : "N/A"],
            ["Payment Terms", note.payTerm || "Immediate / 30 Days"],
            ["ARE / D-3 Ref", note.areNo ? `${note.areNo}${note.d3SalesNo ? " / D-3: " + note.d3SalesNo : ""}` : ""]
          ])}
        </div>
        ${exportLine ? `<div class="doc-note-alert">${PK.esc(exportLine)}</div>` : ""}
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:30px;">Sl</th>
              <th>Particulars / Job Work Process</th>
              <th class="doc-center" style="width:52px;">SAC</th>
              <th class="doc-center" style="width:44px;">UOM</th>
              <th class="doc-num" style="width:62px;">Qty</th>
              <th class="doc-num" style="width:70px;">Rate</th>
              <th class="doc-num" style="width:48px;">Disc%</th>
              <th class="doc-num" style="width:86px;">Amount</th>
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
                <td class="doc-center">9988</td>
                <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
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
              ${PK.esc(PK.wordsINR(grandTotal))}
            </div>
            <div class="doc-card" style="margin-bottom:8px;">
              <div class="doc-card-label">Remarks &amp; Declaration</div>
              <div class="doc-terms-list">${PK.esc(note.invRem || "Job work carried out on customer raw material as per specifications under GST Rule 55.")}\n\nWe declare that this invoice shows the actual price of the services described and all particulars are true and correct.</div>
            </div>
          </div>
          <div class="doc-summary-box">
            <table class="doc-summary-table">
              <tr><td>Taxable Value</td><td class="doc-num">${PK.fmtRs(note.taxableAmt ?? grandTotal)}</td></tr>
              ${(note.packForwd || note.packForwardInRs) ? `<tr><td>P &amp; F</td><td class="doc-num">${PK.fmtRs(note.packForwd || note.packForwardInRs)}</td></tr>` : ""}
              ${isNonGst ? `
                <tr><td>Non-GST / Exempt (0%)</td><td class="doc-num">${PK.fmtRs(0)}</td></tr>
              ` : (!isInter ? `
                <tr><td>CGST (${cRate}%)</td><td class="doc-num">${PK.fmtRs(cgstAmt)}</td></tr>
                <tr><td>SGST (${sRate}%)</td><td class="doc-num">${PK.fmtRs(sgstAmt)}</td></tr>
              ` : `<tr><td>IGST (${iRate}%)</td><td class="doc-num">${PK.fmtRs(igstAmt)}</td></tr>`)}
              <tr><td><strong>Total GST</strong></td><td class="doc-num"><strong>${PK.fmtRs(note.totalGst || 0)}</strong></td></tr>
              ${note.anyOtherChrg ? `<tr><td>Other Charges</td><td class="doc-num">${PK.fmtRs(note.anyOtherChrg)}</td></tr>` : ""}
              ${note.roundOff ? `<tr><td>Round Off</td><td class="doc-num">${PK.fmtRs(note.roundOff)}</td></tr>` : ""}
              <tr class="doc-grand-total"><td>Total Invoice Value</td><td class="doc-num">${PK.fmtRs(grandTotal)}</td></tr>
            </table>
          </div>
        </div>
        ${PK.bankBox(comp) ? `<div style="margin-bottom:8px;">${PK.bankBox(comp)}</div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Customer's Signature & Stamp", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `${title} - ${note.invNo}`,
      html,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "ORIGINAL FOR RECIPIENT"
    });
  }

  dom.btnTaxPrint.addEventListener("click", () => printInvoice("tax"));
  dom.btnExcPrint.addEventListener("click", () => printInvoice("excise"));
  dom.btnExpPrint.addEventListener("click", () => printInvoice("export"));

  if (dom.btnGstPortal) {
    dom.btnGstPortal.addEventListener("click", () => {
      if (!currentNote || !currentNote.invNo) {
        alert("Please select or save a Labour Invoice first.");
        return;
      }
      if (window.openGstPortalModal) {
        window.openGstPortalModal({
          docType: "labour",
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

  // Global exports for app.js
  window.openLabourInvoice = async () => {
    document.querySelectorAll(".invmfg-window, .mfgpo-window, .content-section").forEach((el) => {
      el.hidden = true;
    });
    dom.section.hidden = false;
    dom.section.style.display = "flex";
    try {
      await fetchBundle(null, false);
    } catch (err) {
      console.error("openLabourInvoice fetchBundle error:", err);
    }
  };

  window.closeLabourInvoice = () => {
    dom.section.hidden = true;
    dom.section.style.display = "none";
  };
})();
