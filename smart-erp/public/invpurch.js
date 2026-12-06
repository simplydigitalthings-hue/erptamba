(() => {
  let mode = "view"; // "view" | "new" | "modify"
  let currentNote = null;
  let currentLines = [];
  let meta = { uninvoicedVendors: [], allVendors: [], currencies: [] };
  let availableDcs = [];
  let selectedDcSet = new Set();
  let isLocked = false;
  let lockReason = "";

  const dom = {
    section: document.getElementById("invpurch"),
    btnX: document.getElementById("invpurch-btn-x"),
    btnClose: document.getElementById("invpurch-btn-close"),
    btnCorres: document.getElementById("invpurch-btn-corres"),
    btnCrNote: document.getElementById("invpurch-btn-crnote"),
    btnEou: document.getElementById("invpurch-btn-eou"),

    vendor: document.getElementById("invpurch-vendor"),
    altVendor: document.getElementById("invpurch-alt-vendor"),
    dcList: document.getElementById("invpurch-dc-list"),
    remarks: document.getElementById("invpurch-remarks"),

    invNo: document.getElementById("invpurch-no"),
    invDate: document.getElementById("invpurch-date"),
    payTerm: document.getElementById("invpurch-pay-term"),
    packForwd: document.getElementById("invpurch-pack-forwd"),
    insurance: document.getElementById("invpurch-insurance"),
    otherChrg: document.getElementById("invpurch-other-chrg"),
    radioGst: document.getElementById("invpurch-radio-gst"),
    lblTaxable: document.getElementById("invpurch-lbl-taxable"),
    lblSupply: document.getElementById("invpurch-lbl-supply"),
    lblCgst: document.getElementById("invpurch-lbl-cgst"),
    lblSgst: document.getElementById("invpurch-lbl-sgst"),
    lblIgst: document.getElementById("invpurch-lbl-igst"),
    lblRound: document.getElementById("invpurch-lbl-round"),
    totalVal: document.getElementById("invpurch-total-val"),
    curr: document.getElementById("invpurch-curr"),

    gstSummary: document.getElementById("invpurch-gst-summary"),
    tableHead: document.getElementById("invpurch-items-head"),
    tableBody: document.getElementById("invpurch-items-body"),
    guideItem: document.getElementById("invpurch-guide-item"),
    guideUom: document.getElementById("invpurch-guide-uom"),

    searchNo: document.getElementById("invpurch-search-no"),
    btnSearch: document.getElementById("invpurch-btn-search"),

    btnNew: document.getElementById("invpurch-btn-new"),
    btnSave: document.getElementById("invpurch-btn-save"),
    btnModify: document.getElementById("invpurch-btn-modify"),
    btnDelete: document.getElementById("invpurch-btn-delete"),

    btnFirst: document.getElementById("invpurch-btn-first"),
    btnPrev: document.getElementById("invpurch-btn-prev"),
    btnNext: document.getElementById("invpurch-btn-next"),
    btnLast: document.getElementById("invpurch-btn-last"),
    btnPrint: document.getElementById("invpurch-btn-print")
  };

  function fmt2(n) {
    const num = Number(n);
    return isNaN(num) ? "0.00" : num.toFixed(2);
  }

  function todayStr() {
    const d = new Date(); // local date: toISOString gives yesterday before 05:30 IST
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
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

  function setMode(newMode) {
    mode = newMode;
    const isEdit = (mode === "new" || mode === "modify");

    dom.vendor.disabled = (mode !== "new");
    dom.altVendor.disabled = !isEdit;
    dom.remarks.readOnly = !isEdit;

    dom.invNo.readOnly = !isEdit;
    dom.invDate.disabled = !isEdit;
    dom.payTerm.readOnly = !isEdit;
    dom.packForwd.readOnly = !isEdit;
    dom.insurance.readOnly = !isEdit;
    dom.otherChrg.readOnly = !isEdit;
    dom.curr.disabled = !isEdit;

    dom.btnSave.disabled = !isEdit;
    dom.btnNew.disabled = isEdit;
    dom.btnModify.disabled = isEdit || !currentNote || isLocked;
    dom.btnDelete.disabled = isEdit || !currentNote || isLocked;

    dom.btnFirst.disabled = isEdit;
    dom.btnPrev.disabled = isEdit;
    dom.btnNext.disabled = isEdit;
    dom.btnLast.disabled = isEdit;
    if (dom.btnPrint) dom.btnPrint.disabled = isEdit || !currentNote;

    // Line items input interactivity
    const inputs = dom.tableBody.querySelectorAll("input");
    inputs.forEach((inp) => (inp.disabled = !isEdit));

    if (isEdit) {
      if (mode === "new") {
        dom.invNo.focus();
      }
    }
  }

  function renderVendorOptions(selectedCode) {
    const list = (mode === "new") ? meta.uninvoicedVendors : meta.allVendors;
    dom.vendor.innerHTML = '<option value="0">-- Select Vendor --</option>' +
      list.map((v) => `<option value="${v.code}">${v.name}</option>`).join("");

    if (selectedCode) {
      dom.vendor.value = String(selectedCode);
    }

    // Alternate vendor dropdown
    dom.altVendor.innerHTML = '<option value="0">-- None / Same --</option>' +
      meta.allVendors.map((v) => `<option value="${v.code}">${v.name}</option>`).join("");
    if (currentNote && currentNote.altVendorCode) {
      dom.altVendor.value = String(currentNote.altVendorCode);
    }
  }

  function renderCurrencies(selectedId) {
    dom.curr.innerHTML = meta.currencies.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
    if (selectedId) dom.curr.value = String(selectedId);
  }

  function renderDcList() {
    if (!availableDcs.length) {
      dom.dcList.innerHTML = '<div style="color: #808080; padding: 4px;">No DCs available</div>';
      return;
    }

    dom.dcList.innerHTML = availableDcs.map((dc) => {
      const isChecked = selectedDcSet.has(dc.purchId);
      const disabledAttr = (mode === "view") ? "disabled" : "";
      return `
        <label class="invpurch-dc-item ${isChecked ? "selected" : ""}">
          <input type="checkbox" value="${dc.purchId}" ${isChecked ? "checked" : ""} ${disabledAttr} />
          <span><b>DC: ${dc.dcNo}</b> (${dc.dcDate || dc.grnDate}) ${dc.poNo ? `[PO: ${dc.poNo}]` : ""}</span>
        </label>
      `;
    }).join("");

    const checkboxes = dom.dcList.querySelectorAll("input[type=checkbox]");
    checkboxes.forEach((cb) => {
      cb.addEventListener("change", async (e) => {
        const pid = Number(e.target.value);
        if (e.target.checked) {
          selectedDcSet.add(pid);
        } else {
          selectedDcSet.delete(pid);
        }
        await reloadLinesForSelectedDcs();
      });
    });
  }

  async function reloadLinesForSelectedDcs() {
    const pids = Array.from(selectedDcSet);
    if (!pids.length) {
      currentLines = [];
      renderTable();
      recalcTotals();
      return;
    }

    const vCode = Number(dom.vendor.value) || 0;
    const taxRegime = "GST";
    const res = await apiGet(`/api/invpurch/dcs?vendor=${vCode}&dcs=${pids.join(",")}&taxRegime=${taxRegime}`);
    if (res && Array.isArray(res.lines)) {
      // Preserve any user-entered rates/discounts if line was already in table
      const oldMap = new Map();
      currentLines.forEach((l) => oldMap.set(`${l.purchId}_${l.slno}`, l));

      currentLines = res.lines.map((l) => {
        const key = `${l.purchId}_${l.slno}`;
        if (oldMap.has(key)) {
          const old = oldMap.get(key);
          return {
            ...l,
            rate: old.rate,
            discount: old.discount,
            hsnCode: old.hsnCode || l.hsnCode,
            cgstRate: old.cgstRate,
            sgstRate: old.sgstRate,
            igstRate: old.igstRate,
            _side: old._side,
            excise: 0,
            cessOnED: 0,
            highCessOnED: 0,
            taxes: 0
          };
        }
        l.excise = 0;
        l.cessOnED = 0;
        l.highCessOnED = 0;
        l.taxes = 0;
        return l;
      });

      renderTable();
      recalcTotals();
    }
  }

  let factoryState = "29";

  function recalcRow(l) {
    const qty = Number(l.accpQty !== undefined ? l.accpQty : l.qty) || 0;
    const rate = Number(l.rate) || 0;
    const disc = Number(l.discount) || 0;
    const packForwd = Number(dom.packForwd.value) || 0;

    // 1. Basic net item amount
    const gross = qty * rate;
    const netItem = gross - (gross * (disc / 100));

    // 2. Assessable value with P&F
    const assessable = netItem + (netItem * (packForwd / 100));

    // Under modern GST, legacy Central Excise Duty, ED Cess, and Higher ED Cess are 0
    l.excise = 0;
    l.cessOnED = 0;
    l.highCessOnED = 0;

    const vCode = Number(dom.vendor.value);
    const vObj = (meta.uninvoicedVendors || []).find(v => v.code === vCode) || (meta.allVendors || []).find(v => v.code === vCode);
    const vendorState = vObj ? (vObj.stateCode || "29") : "29";
    const isIntraState = (vendorState === factoryState);
    const defaultGstRate = Number(l.gstRate) || (Number(l.taxes) > 0 ? Number(l.taxes) : 18);

    l.taxableAmt = Math.round(assessable * 100) / 100;

    // Which side the line's rates are on now; when the vendor's state flips, carry the total rate across
    // (IGST 18 <-> CGST 9 + SGST 9). A line with all rates 0 has no side, so a deliberate 0% stays 0%.
    const lineCgst = Number(l.cgstRate) || 0, lineSgst = Number(l.sgstRate) || 0, lineIgst = Number(l.igstRate) || 0;
    const prevSide = l._side || (lineCgst + lineSgst > 0 ? "intra" : (lineIgst > 0 ? "inter" : null));

    if (isIntraState) {
      if (l.cgstRate === undefined && l.sgstRate === undefined) {
        l.cgstRate = defaultGstRate / 2;
        l.sgstRate = defaultGstRate / 2;
      } else if (prevSide === "inter") {
        l.cgstRate = lineIgst / 2;
        l.sgstRate = lineIgst / 2;
      }
      l.igstRate = 0;
      l._side = "intra";
      l.cgstAmt = Math.round(l.taxableAmt * (Number(l.cgstRate) || 0)) / 100;
      l.sgstAmt = Math.round(l.taxableAmt * (Number(l.sgstRate) || 0)) / 100;
      l.igstAmt = 0;
    } else {
      if (l.igstRate === undefined) {
        l.igstRate = defaultGstRate;
      } else if (prevSide === "intra") {
        l.igstRate = lineCgst + lineSgst;
      }
      l.cgstRate = 0;
      l.sgstRate = 0;
      l._side = "inter";
      l.cgstAmt = 0;
      l.sgstAmt = 0;
      l.igstAmt = Math.round(l.taxableAmt * (Number(l.igstRate) || 0)) / 100;
    }

    const amount = l.taxableAmt + l.cgstAmt + l.sgstAmt + l.igstAmt;
    l.amount = Number(amount.toFixed(2));
    return l.amount;
  }

  function recalcTotals() {
    let sumRowAmounts = 0;
    let sumItemBase = 0;
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;

    currentLines.forEach((l, idx) => {
      const amt = recalcRow(l);
      sumRowAmounts += amt;

      const taxableCell = document.getElementById(`invpurch-taxable-${idx}`);
      if (taxableCell) taxableCell.textContent = fmt2(l.taxableAmt);
      const amtCell = document.getElementById(`invpurch-amt-${idx}`);
      if (amtCell) amtCell.innerHTML = `<b>${fmt2(amt)}</b>`;

      const qty = Number(l.accpQty !== undefined ? l.accpQty : l.qty) || 0;
      const rate = Number(l.rate) || 0;
      const disc = Number(l.discount) || 0;
      const gross = qty * rate;
      sumItemBase += (gross - (gross * (disc / 100)));

      totalTaxable += Number(l.taxableAmt || 0);
      totalCgst += Number(l.cgstAmt || 0);
      totalSgst += Number(l.sgstAmt || 0);
      totalIgst += Number(l.igstAmt || 0);
    });

    const insurancePct = Number(dom.insurance.value) || 0;
    const insuranceAmt = sumItemBase * (insurancePct / 100);
    const otherChrg = Number(dom.otherChrg.value) || 0;

    const rawTotal = sumRowAmounts + insuranceAmt + otherChrg;
    const totalVal = Math.round(rawTotal);
    const roundOff = Math.round((totalVal - rawTotal) * 100) / 100;

    dom.totalVal.value = fmt2(totalVal);

    if (dom.lblTaxable) dom.lblTaxable.textContent = fmt2(totalTaxable);
    if (dom.lblCgst) dom.lblCgst.textContent = fmt2(totalCgst);
    if (dom.lblSgst) dom.lblSgst.textContent = fmt2(totalSgst);
    if (dom.lblIgst) dom.lblIgst.textContent = fmt2(totalIgst);
    if (dom.lblRound) dom.lblRound.textContent = fmt2(roundOff);

    if (dom.lblSupply) {
      const vCode = Number(dom.vendor.value);
      const vObj = (meta.uninvoicedVendors || []).find(v => v.code === vCode) || (meta.allVendors || []).find(v => v.code === vCode);
      const vendorState = vObj ? (vObj.stateCode || "29") : "29";
      dom.lblSupply.textContent = (vendorState === factoryState) ? `Intra-State (State ${vendorState})` : `Inter-State (State ${vendorState})`;
    }
  }

  function renderTable() {
    const isEdit = (mode === "new" || mode === "modify");
    const disabledAttr = !isEdit ? "disabled" : "";

    if (dom.tableHead) {
      dom.tableHead.innerHTML = `
        <tr>
          <th style="width: 80px;">DcNo</th>
          <th style="width: 40px;">SlNo</th>
          <th style="width: 200px;">Particulars</th>
          <th style="width: 60px;">HSN</th>
          <th style="width: 50px;">Qty</th>
          <th style="width: 70px;">Rate</th>
          <th style="width: 55px;">Disc%</th>
          <th style="width: 75px;">Taxable</th>
          <th style="width: 55px;">CGST%</th>
          <th style="width: 55px;">SGST%</th>
          <th style="width: 55px;">IGST%</th>
          <th style="width: 85px;">Amount</th>
        </tr>
      `;
    }

    dom.tableBody.innerHTML = currentLines.map((l, index) => {
      const amt = recalcRow(l);
      return `
        <tr data-index="${index}">
          <td>${escapeHtml(l.dcNo)}</td>
          <td class="center">${l.slno}</td>
          <td>${escapeHtml(l.itemCode)} ${escapeHtml(l.itemName)}</td>
          <td><input type="text" class="col-hsn" data-idx="${index}" value="${escapeHtml(l.hsnCode || '8482')}" style="width: 100%; text-align: center;" ${disabledAttr} /></td>
          <td class="right">${l.accpQty !== undefined ? l.accpQty : l.qty}</td>
          <td><input type="number" step="0.01" min="0" class="col-rate" data-idx="${index}" value="${fmt2(l.rate)}" style="width: 100%; text-align: right;" ${disabledAttr} /></td>
          <td><input type="number" step="0.01" min="0" class="col-disc" data-idx="${index}" value="${fmt2(l.discount)}" style="width: 100%; text-align: right;" ${disabledAttr} /></td>
          <td class="right col-taxable" id="invpurch-taxable-${index}">${fmt2(l.taxableAmt)}</td>
          <td><input type="number" step="0.01" min="0" class="col-cgst-rate" data-idx="${index}" value="${fmt2(l.cgstRate)}" style="width: 100%; text-align: right;" ${disabledAttr} /></td>
          <td><input type="number" step="0.01" min="0" class="col-sgst-rate" data-idx="${index}" value="${fmt2(l.sgstRate)}" style="width: 100%; text-align: right;" ${disabledAttr} /></td>
          <td><input type="number" step="0.01" min="0" class="col-igst-rate" data-idx="${index}" value="${fmt2(l.igstRate)}" style="width: 100%; text-align: right;" ${disabledAttr} /></td>
          <td class="right col-amount" id="invpurch-amt-${index}"><b>${fmt2(amt)}</b></td>
        </tr>
      `;
    }).join("");

    // Wire table input events
    const rows = dom.tableBody.querySelectorAll("tr");
    rows.forEach((row) => {
      row.addEventListener("click", () => {
        const idx = Number(row.dataset.index);
        const l = currentLines[idx];
        if (l) {
          dom.guideItem.textContent = `ITEM: ${l.itemCode} - ${l.itemName}`;
          dom.guideUom.textContent = `UOM: ${l.uom || ""}`;
        }
      });
    });

    const bindCell = (cls, prop, isText = false) => {
      dom.tableBody.querySelectorAll(`.${cls}`).forEach((inp) => {
        inp.addEventListener("input", (e) => {
          const idx = Number(e.target.dataset.idx);
          if (isText) {
            currentLines[idx][prop] = e.target.value.trim();
          } else {
            const val = Number(e.target.value) || 0;
            currentLines[idx][prop] = val;
            if (prop === "cgstRate") {
              currentLines[idx].cgstAmt = Math.round(Number(currentLines[idx].taxableAmt || 0) * val) / 100;
            } else if (prop === "sgstRate") {
              currentLines[idx].sgstAmt = Math.round(Number(currentLines[idx].taxableAmt || 0) * val) / 100;
            } else if (prop === "igstRate") {
              currentLines[idx].igstAmt = Math.round(Number(currentLines[idx].taxableAmt || 0) * val) / 100;
            }
          }
          const amt = recalcRow(currentLines[idx]);
          const taxableCell = document.getElementById(`invpurch-taxable-${idx}`);
          if (taxableCell) taxableCell.textContent = fmt2(currentLines[idx].taxableAmt);
          const cell = document.getElementById(`invpurch-amt-${idx}`);
          if (cell) cell.innerHTML = `<b>${fmt2(amt)}</b>`;
          recalcTotals();
        });
      });
    };

    bindCell("col-rate", "rate");
    bindCell("col-disc", "discount");
    bindCell("col-hsn", "hsnCode", true);
    bindCell("col-cgst-rate", "cgstRate");
    bindCell("col-sgst-rate", "sgstRate");
    bindCell("col-igst-rate", "igstRate");
  }

  // The item rows are the truth (the total is built from them and Save stores their figures). When the saved
  // header GST differs from the row sums, say so instead of showing the header and silently rewriting it on Save.
  function showGstMismatch(note) {
    const sums = { cgst: 0, sgst: 0, igst: 0 };
    currentLines.forEach((l) => { sums.cgst += Number(l.cgstAmt || 0); sums.sgst += Number(l.sgstAmt || 0); sums.igst += Number(l.igstAmt || 0); });
    const saved = { cgst: Number(note.cgstAmt || 0), sgst: Number(note.sgstAmt || 0), igst: Number(note.igstAmt || 0) };
    if (!dom.gstSummary || ["cgst", "sgst", "igst"].every((k) => Math.abs(saved[k] - sums[k]) <= 1)) return;
    const msg = document.createElement("div");
    msg.id = "invpurch-gst-mismatch";
    msg.className = "invpurch-field-err";
    msg.setAttribute("role", "status");
    msg.textContent = `The saved GST (CGST ${fmt2(saved.cgst)} / SGST ${fmt2(saved.sgst)} / IGST ${fmt2(saved.igst)}) does not match the item rows; Save will store the row figures.`;
    dom.gstSummary.appendChild(msg);
  }

  function applyBundle(bundle) {
    if (!bundle) return;
    clearAllFlags(); // errors belong to the record that was being saved
    if (bundle.meta) meta = bundle.meta;
    if (bundle.factoryState) factoryState = bundle.factoryState;

    currentNote = bundle.note;
    currentLines = Array.isArray(bundle.lines) ? bundle.lines : [];
    availableDcs = Array.isArray(bundle.availableDcs) ? bundle.availableDcs : [];
    isLocked = !!bundle.isLocked;
    lockReason = bundle.lockReason || "";

    selectedDcSet.clear();

    document.getElementById("invpurch-gst-mismatch")?.remove();
    if (currentNote) {
      renderVendorOptions(currentNote.vendorCode);
      renderCurrencies(currentNote.currId);

      dom.invNo.value = currentNote.invNo || "";
      dom.invDate.value = currentNote.invDate || todayStr();
      dom.payTerm.value = currentNote.payTerm || "";
      dom.packForwd.value = fmt2(currentNote.packForwd);
      dom.insurance.value = fmt2(currentNote.insurance);
      dom.otherChrg.value = fmt2(currentNote.anyOtherChrg);

      if (dom.radioGst) dom.radioGst.checked = true;
      if (dom.gstSummary) dom.gstSummary.style.display = "block";

      dom.totalVal.value = fmt2(currentNote.totVal);
      dom.remarks.value = currentNote.remarks || "";

      if (Array.isArray(currentNote.selectedPurchIds)) {
        currentNote.selectedPurchIds.forEach((pid) => selectedDcSet.add(pid));
      }

      renderDcList();
      renderTable();
      recalcTotals();
      showGstMismatch(currentNote);
      setMode("view");
    } else {
      // Empty / New bundle
      renderVendorOptions(0);
      renderCurrencies(1);
      dom.invNo.value = "";
      dom.invDate.value = todayStr();
      dom.payTerm.value = "";
      dom.packForwd.value = "0.00";
      dom.insurance.value = "0.00";
      dom.otherChrg.value = "0.00";
      if (dom.radioGst) dom.radioGst.checked = true;
      if (dom.gstSummary) dom.gstSummary.style.display = "block";
      dom.totalVal.value = "0.00";
      dom.remarks.value = "";

      renderDcList();
      renderTable();
      recalcTotals(); // else the GST strip keeps the previous invoice figures
      setMode("view");
    }

    if (bundle.message) {
      alert(bundle.message);
    }
  }

  async function loadInitial() {
    const res = await apiGet("/api/invpurch?first=1");
    if (res && !res.error) {
      applyBundle(res);
    } else {
      const newRes = await apiGet("/api/invpurch?new=1");
      applyBundle(newRes);
    }
  }

  // --- Event Listeners ---

  // Vendor selection change
  dom.vendor.addEventListener("change", async () => {
    const vCode = Number(dom.vendor.value) || 0;
    if (!vCode) {
      availableDcs = [];
      selectedDcSet.clear();
      renderDcList();
      currentLines = [];
      renderTable();
      recalcTotals();
      return;
    }
    const res = await apiGet(`/api/invpurch?vendor=${vCode}`);
    if (res && res.availableDcs) {
      availableDcs = res.availableDcs;
      selectedDcSet.clear();
      renderDcList();
      currentLines = [];
      renderTable();
      recalcTotals();
    }
  });

  // Header charges recalculation
  dom.packForwd.addEventListener("input", () => {
    renderTable();
    recalcTotals();
  });
  dom.insurance.addEventListener("input", recalcTotals);
  dom.otherChrg.addEventListener("input", recalcTotals);

  // New button
  dom.btnNew.addEventListener("click", async () => {
    const res = await apiGet("/api/invpurch?new=1");
    applyBundle(res);
    setMode("new");
    renderVendorOptions(0); // applyBundle rendered it in view mode (all vendors); new needs the uninvoiced ones
  });

  // Modify button
  dom.btnModify.addEventListener("click", () => {
    if (isLocked) {
      alert(lockReason || "Modification not allowed  in this Context, Since some cash flow has been made!!!");
      return;
    }
    setMode("modify");
  });

  // Entry errors sit inside the field label (invpurch-layout.css), not in a pop-up.
  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    document.getElementById(`${el.id}-err`)?.remove();
  }

  function flagField(el, message) {
    clearFlag(el);
    const note = document.createElement("span");
    note.className = "invpurch-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    const host = dom.section.querySelector(`label[for="${el.id}"]`)
      || el.closest(".invpurch-form-row")?.querySelector("label")
      || el.parentElement.previousElementSibling
      || el.parentElement;
    host.appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
  }

  function clearAllFlags() {
    dom.section.querySelectorAll('[aria-invalid="true"]').forEach(clearFlag);
    dom.btnSave.removeAttribute("data-problems");
  }

  dom.section.addEventListener("input", (e) => clearFlag(e.target));
  dom.section.addEventListener("change", (e) => {
    clearFlag(e.target);
    if (e.target.closest("#invpurch-dc-list")) clearFlag(dom.dcList);
  });

  // Save button
  dom.btnSave.addEventListener("click", async () => {
    recalcTotals();
    clearAllFlags();

    const vendorCode = Number(dom.vendor.value) || 0;
    const invNo = dom.invNo.value.trim();
    const purchIds = Array.from(selectedDcSet);
    const currId = Number(dom.curr.value) || 1;
    const totVal = Number(dom.totalVal.value) || 0;

    const problems = [];
    if (!vendorCode) problems.push([dom.vendor, "Choose the vendor."]);
    if (!invNo) problems.push([dom.invNo, "Enter the vendor's invoice number."]);
    if (!purchIds.length) problems.push([dom.dcList, "Tick at least one DC."]);
    else if (!(totVal > 0)) problems.push([dom.totalVal, "Enter item rates: the invoice value is 0."]);
    if (problems.length) {
      problems.forEach(([el, msg]) => flagField(el, msg));
      dom.btnSave.setAttribute("data-problems", String(problems.length));
      problems[0][0].focus();
      return;
    }

    const isGST = dom.radioGst && dom.radioGst.checked;
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    currentLines.forEach(l => {
      totalTaxable += Number(l.taxableAmt || 0);
      totalCgst += Number(l.cgstAmt || 0);
      totalSgst += Number(l.sgstAmt || 0);
      totalIgst += Number(l.igstAmt || 0);
    });

    const payload = {
      vendorCode,
      altVendorCode: Number(dom.altVendor.value) || null,
      invNo,
      invDate: dom.invDate.value,
      purchIds,
      payTerm: dom.payTerm.value.trim(),
      packForwd: Number(dom.packForwd.value) || 0,
      insurance: Number(dom.insurance.value) || 0,
      anyOtherChrg: Number(dom.otherChrg.value) || 0,
      vatrCst: false,
      currId,
      totVal,
      remarks: dom.remarks.value.trim(),
      taxRegime: "GST",
      taxableAmt: totalTaxable,
      cgstAmt: totalCgst,
      sgstAmt: totalSgst,
      igstAmt: totalIgst,
      totalGst: (totalCgst + totalSgst + totalIgst),
      roundOff: Number(dom.lblRound ? dom.lblRound.textContent : 0) || 0,
      lines: currentLines.map((l) => ({
        purchId: l.purchId,
        slno: l.slno,
        rate: Number(l.rate) || 0,
        discount: Number(l.discount) || 0,
        excise: 0,
        cessOnED: 0,
        highCessOnED: 0,
        taxes: 0,
        amount: Number(l.amount) || 0,
        taxableAmt: Number(l.taxableAmt || 0),
        cgstRate: Number(l.cgstRate || 0),
        cgstAmt: Number(l.cgstAmt || 0),
        sgstRate: Number(l.sgstRate || 0),
        sgstAmt: Number(l.sgstAmt || 0),
        igstRate: Number(l.igstRate || 0),
        igstAmt: Number(l.igstAmt || 0),
        hsnCode: l.hsnCode || "8482"
      }))
    };

    const res = await apiPost("/api/invpurch/save", payload);
    if (res.error) {
      alert(res.error);
      return;
    }

    applyBundle(res);
    setMode("view");
  });

  // Delete button
  dom.btnDelete.addEventListener("click", async () => {
    if (!currentNote) return;
    if (isLocked) {
      alert(lockReason || "Deletion not allowed , since some Cash Flow has been made in this Regard!!!");
      return;
    }

    if (!confirm("Are You Sure To DELETE this INVOICE ? ")) return;

    const res = await apiPost("/api/invpurch/delete", {
      vendorCode: currentNote.vendorCode,
      invNo: currentNote.invNo
    });

    if (res.error) {
      alert(res.error);
      return;
    }

    applyBundle(res);
    setMode("view");
  });

  // Navigation buttons
  dom.btnFirst.addEventListener("click", async () => {
    const res = await apiGet("/api/invpurch?first=1");
    applyBundle(res);
  });

  dom.btnPrev.addEventListener("click", async () => {
    const invNo = currentNote ? currentNote.invNo : "";
    const vCode = currentNote ? currentNote.vendorCode : 0;
    const res = await apiGet(`/api/invpurch?prev=1&invNo=${encodeURIComponent(invNo)}&vendor=${vCode}`);
    applyBundle(res);
  });

  dom.btnNext.addEventListener("click", async () => {
    const invNo = currentNote ? currentNote.invNo : "";
    const vCode = currentNote ? currentNote.vendorCode : 0;
    const res = await apiGet(`/api/invpurch?next=1&invNo=${encodeURIComponent(invNo)}&vendor=${vCode}`);
    applyBundle(res);
  });

  dom.btnLast.addEventListener("click", async () => {
    const res = await apiGet("/api/invpurch?last=1");
    applyBundle(res);
  });

  // Search button
  dom.btnSearch.addEventListener("click", async () => {
    const query = dom.searchNo.value.trim();
    if (!query) {
      alert("Enter the Invoice Number to Search");
      dom.searchNo.focus();
      return;
    }
    const vCode = Number(dom.vendor.value) || 0;
    const res = await apiGet(`/api/invpurch?search=${encodeURIComponent(query)}&vendor=${vCode}`);
    applyBundle(res);
  });

  dom.searchNo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      dom.btnSearch.click();
    }
  });

  // EOU button
  dom.btnEou.addEventListener("click", () => {
    if (selectedDcSet.size > 1) {
      alert("Since More than one GRN involved in this Invoice, you cannot add EOU Details to this Invoice !!!");
      return;
    }
    alert("EOU Details: Under Construction (Single GRN required)");
  });

  // Credit Note button
  dom.btnCrNote.addEventListener("click", () => {
    alert("Debit / Credit Note: Available under Accounts module.");
  });

  // Correspondences button
  dom.btnCorres.addEventListener("click", () => {
    if (window.openCorres) {
      window.openCorres("InvoiceInward", dom.invNo.value || "Invoice");
    } else {
      alert("Correspondences module");
    }
  });

  async function printInvoice() {
    if (!currentNote || !currentNote.invNo) {
      alert("No Invoice record loaded to print.");
      return;
    }
    const PK = window.PrintKit;
    const note = currentNote;
    const vCode = Number(dom.vendor.value);
    const vendor = (meta.allVendors || []).find((v) => Number(v.code) === vCode) || {};
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);

    const rowsHtml = (currentLines || []).map((l, i) => {
      const amt = recalcRow(l);
      const qtyVal = l.accpQty !== undefined ? l.accpQty : l.qty;
      return `
        <tr>
          <td class="doc-center">${i + 1}</td>
          <td>${PK.esc(l.dcNo || "-")}</td>
          <td>
            <div class="doc-item-code">${PK.esc(l.itemCode || "")}</div>
            <div class="doc-item-desc">${PK.esc(l.itemName || "")}</div>
          </td>
          <td class="doc-center">${PK.esc(l.hsnCode || "-")}</td>
          <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
          <td class="doc-num"><strong>${PK.fmtNum(qtyVal, 2)}</strong></td>
          <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
          <td class="doc-num">${Number(l.discount || 0) ? PK.fmtNum(l.discount, 2) + "%" : "-"}</td>
          <td class="doc-num">${PK.fmtNum(l.taxableAmt, 2)}</td>
          <td class="doc-num">${Number(l.cgstAmt || 0) > 0 ? `${PK.fmtNum(l.cgstAmt, 2)}<div class="doc-item-meta">${l.cgstRate}%</div>` : "-"}</td>
          <td class="doc-num">${Number(l.sgstAmt || 0) > 0 ? `${PK.fmtNum(l.sgstAmt, 2)}<div class="doc-item-meta">${l.sgstRate}%</div>` : "-"}</td>
          <td class="doc-num">${Number(l.igstAmt || 0) > 0 ? `${PK.fmtNum(l.igstAmt, 2)}<div class="doc-item-meta">${l.igstRate}%</div>` : "-"}</td>
          <td class="doc-num"><strong>${PK.fmtNum(l.amount || amt, 2)}</strong></td>
        </tr>
      `;
    }).join("");

    const dcNosStr = Array.from(selectedDcSet).map((id) => {
      const dc = availableDcs.find((d) => d.purchId === id);
      return dc ? dc.dcNo : `DC-${id}`;
    }).join(", ") || "-";

    const totVal = Number(note.totVal || dom.totalVal.value || 0);
    const taxableVal = Number(String(dom.lblTaxable?.textContent || "0").replace(/,/g, "")) || 0;
    const cgstVal = Number(String(dom.lblCgst?.textContent || "0").replace(/,/g, "")) || 0;
    const sgstVal = Number(String(dom.lblSgst?.textContent || "0").replace(/,/g, "")) || 0;
    const igstVal = Number(String(dom.lblIgst?.textContent || "0").replace(/,/g, "")) || 0;
    const roundVal = Number(String(dom.lblRound?.textContent || "0").replace(/,/g, "")) || 0;

    const docHtml = `
      <div class="doc-sheet doc-sheet--compact">
        ${PK.masthead(comp, { kicker: "Inward GST Accounting", title: "PURCHASE INVOICE", subtitle: note.invNo, copyLabel: "ACCOUNTS COPY" })}
        <div class="doc-meta-grid">
          ${PK.partyCard("Supplier / Consignor", {
            name: vendor.name || dom.vendor.selectedOptions[0]?.textContent?.trim() || "-",
            address: vendor.address || "",
            gstin: vendor.gstin || ""
          })}
          ${PK.metaCard("Invoice & GRN Reference", [
            ["Supplier Inv No.", note.invNo, true],
            ["Invoice Date", PK.fmtDate(note.invDate)],
            ["Payment Terms", note.payTerm || "CASH"],
            ["Linked DC / GRN", dcNosStr]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:24px;">Sl</th>
              <th style="width:58px;">DC No</th>
              <th>Item Description</th>
              <th class="doc-center" style="width:46px;">HSN</th>
              <th class="doc-center" style="width:36px;">UOM</th>
              <th class="doc-num" style="width:48px;">Qty</th>
              <th class="doc-num" style="width:54px;">Rate</th>
              <th class="doc-num" style="width:40px;">Disc</th>
              <th class="doc-num" style="width:62px;">Taxable</th>
              <th class="doc-num" style="width:52px;">CGST</th>
              <th class="doc-num" style="width:52px;">SGST</th>
              <th class="doc-num" style="width:52px;">IGST</th>
              <th class="doc-num" style="width:68px;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="13" class="doc-center">No items recorded</td></tr>`}
          </tbody>
        </table>
        <div class="doc-summary-grid doc-avoid-break">
          <div>
            <div class="doc-words-bar">
              <strong>Invoice Total in Words</strong>
              ${PK.esc(PK.wordsINR(totVal))}
            </div>
            ${note.remarks ? `<div class="doc-card doc-card--tinted"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${PK.esc(note.remarks)}</div></div>` : ""}
          </div>
          <div class="doc-summary-box">
            <table class="doc-summary-table">
              <tr><td>Taxable Amount</td><td class="doc-num">${PK.fmtRs(taxableVal)}</td></tr>
              <tr><td>CGST</td><td class="doc-num">${PK.fmtRs(cgstVal)}</td></tr>
              <tr><td>SGST</td><td class="doc-num">${PK.fmtRs(sgstVal)}</td></tr>
              <tr><td>IGST</td><td class="doc-num">${PK.fmtRs(igstVal)}</td></tr>
              <tr><td>Round Off</td><td class="doc-num">${PK.fmtRs(roundVal)}</td></tr>
              <tr class="doc-grand-total"><td>Total Invoice Value</td><td class="doc-num">${PK.fmtRs(totVal)}</td></tr>
            </table>
          </div>
        </div>
        ${PK.signatures(comp, { leftLabel: "Store Verification", middleLabel: "Accounts / Audit", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Purchase Invoice - ${note.invNo}`,
      html: docHtml,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "ACCOUNTS COPY"
    });
  }

  // Print button
  if (dom.btnPrint) dom.btnPrint.addEventListener("click", printInvoice);

  // Close handlers
  dom.btnX.addEventListener("click", () => window.closeInvPurch());
  dom.btnClose.addEventListener("click", () => window.closeInvPurch());

  // Sequential Enter progression
  const focusOrder = [
    dom.invNo, dom.invDate, dom.payTerm, dom.packForwd, dom.insurance, dom.otherChrg, dom.remarks
  ];
  focusOrder.forEach((ctrl, idx) => {
    ctrl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (idx + 1 < focusOrder.length) {
          focusOrder[idx + 1].focus();
        }
      }
    });
  });

  // Uppercase auto-transform
  [dom.invNo, dom.payTerm].forEach((el) => {
    el.addEventListener("input", (e) => {
      e.target.value = e.target.value.toUpperCase();
    });
  });

  // Compact layout (invpurch-layout.css): Search Inv. No. joins the footer, the ITEM / UOM guide joins the items card.
  // Only with that stylesheet linked, so removing its <link> reverts the layout completely.
  function dockChrome() {
    if (!document.querySelector('link[href*="invpurch-layout.css"]')) return;
    const bottom = dom.section.querySelector(".invpurch-bottom-row");
    const toolbar = dom.section.querySelector(".invpurch-toolbar");
    const search = dom.section.querySelector(".invpurch-search-box");
    const guide = document.getElementById("invpurch-unit-guide");
    const wrapper = dom.section.querySelector(".invpurch-grid-wrapper");
    if (search && toolbar && search.parentElement !== toolbar) toolbar.prepend(search);
    if (guide && wrapper && guide.previousElementSibling !== wrapper) wrapper.after(guide);
    if (bottom && !bottom.querySelector("*")) bottom.hidden = true;
  }
  window.addEventListener("load", dockChrome);

  // Global window interface
  window.openInvPurch = async () => {
    dockChrome();
    dom.section.hidden = false;
    await loadInitial();
  };

  window.closeInvPurch = () => {
    dom.section.hidden = true;
    currentNote = null;
    currentLines = [];
    selectedDcSet.clear();
  };
})();
