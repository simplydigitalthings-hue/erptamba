(() => {
  let state = {
    mode: "view", // "view" | "new" | "modify"
    note: null,
    lines: [],
    meta: {
      vendors: [],
      costCenters: [],
      stores: [],
      grnTypes: [],
      defaultStoreId: 0,
      openPOs: []
    },
    availableItems: [], // items for dropdown picker
    nextId: 1,
    isLocked: false,
    lockReason: ""
  };

  const section = document.getElementById("grn");
  if (!section) return;
  let isSaving = false;

  const txtPurchId = document.getElementById("grn-purch-id");
  const txtDateTime = document.getElementById("grn-date-time");
  const cmbVendor = document.getElementById("grn-vendor");
  const cmbCostCntr = document.getElementById("grn-cost-cntr");
  const txtTransport = document.getElementById("grn-transport");
  const txtVehicle = document.getElementById("grn-vehicle");
  const txtTransFrom = document.getElementById("grn-trans-from");
  const txtTransTo = document.getElementById("grn-trans-to");
  const txtDcNo = document.getElementById("grn-dc-no");
  const dtpDcDate = document.getElementById("grn-dc-date");
  const cmbPoNo = document.getElementById("grn-po-no");
  const dtpPoDate = document.getElementById("grn-po-date");
  const openPoBanner = document.getElementById("grn-open-po-banner");
  const txtGrnType = document.getElementById("grn-type");
  const grnTypesList = document.getElementById("grn-types-list");
  const txtRemarks = document.getElementById("grn-remarks");
  const cmbStore = document.getElementById("grn-store");
  const itemsBody = document.getElementById("grn-items-body");
  const btnAddLine = document.getElementById("grn-btn-add-line");
  const txtSearchId = document.getElementById("grn-search-id");
  const btnSearch = document.getElementById("grn-btn-search");

  // Toolbar buttons
  const btnNew = document.getElementById("grn-btn-new");
  const btnSave = document.getElementById("grn-btn-save");
  const btnModify = document.getElementById("grn-btn-modify");
  const btnDelete = document.getElementById("grn-btn-delete");
  const btnFirst = document.getElementById("grn-btn-first");
  const btnPrev = document.getElementById("grn-btn-prev");
  const btnNext = document.getElementById("grn-btn-next");
  const btnLast = document.getElementById("grn-btn-last");
  const btnPrint = document.getElementById("grn-btn-print");
  const btnClose = document.getElementById("grn-btn-close");
  const btnX = document.getElementById("grn-btn-x");

  function nowIsoDate() {
    return window.erpToday();
  }

  function nowIsoDateTime() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }

  function renderSelectOptions(selectElem, items, valueField, textField, emptyLabel) {
    let html = emptyLabel ? `<option value="">${emptyLabel}</option>` : "";
    items.forEach((it) => {
      const val = it[valueField];
      const txt = it[textField];
      html += `<option value="${val}">${escapeHtml(String(txt))}</option>`;
    });
    selectElem.innerHTML = html;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function loadBundle(url) {
    const isNewReq = String(url || "").includes("new=1");
    if (section && isNewReq) section.dataset.openingNew = "1";
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (data.message && !data.note) {
        alert(data.message);
        return;
      }
      applyBundle(data);
    } catch (err) {
      console.error("loadBundle error:", err);
      alert("Failed to load GRN data: " + err.message);
    } finally {
      if (section) delete section.dataset.openingNew;
    }
  }

  function applyBundle(data) {
    section.querySelectorAll('.grn-panels-grid [aria-invalid="true"]').forEach(clearFlag);
    state.meta = data.meta || state.meta;
    state.note = data.note || null;
    state.lines = Array.isArray(data.lines) ? data.lines : [];
    state.nextId = data.nextId || 1;
    state.isLocked = !!data.isLocked;
    state.lockReason = data.lockReason || "";

    // Populate Datalist for GRN types
    if (grnTypesList && state.meta.grnTypes) {
      grnTypesList.innerHTML = state.meta.grnTypes.map((t) => `<option value="${escapeHtml(t)}"></option>`).join("");
    }

    // Populate dropdowns
    renderSelectOptions(cmbVendor, state.meta.vendors, "code", "name", "-- Select Vendor --");
    renderSelectOptions(cmbCostCntr, state.meta.costCenters, "id", "name", "(None)");
    renderSelectOptions(cmbStore, state.meta.stores, "id", "name", "-- Select Store --");

    if (state.note) {
      state.mode = "view";
      populateForm(state.note);
    } else {
      state.mode = "new";
      resetNewForm();
    }
    updateUiMode();
    renderGrid();
    if (window.erpModernShell && typeof window.erpModernShell.syncHeader === "function") {
      window.erpModernShell.syncHeader("grn");
    }
  }

  function populateForm(note) {
    txtPurchId.value = note.purchId || "";
    txtDateTime.value = note.grnDateTime ? note.grnDateTime.slice(0, 16) : nowIsoDateTime();
    cmbVendor.value = note.vendorCode || "";
    cmbCostCntr.value = note.costCntrId || "";
    txtTransport.value = note.transport || "";
    txtVehicle.value = note.vehicleNo || "";
    txtTransFrom.value = note.transFrom || "";
    txtTransTo.value = note.transTo || "";
    txtDcNo.value = note.dcNo || "";
    dtpDcDate.value = note.dcDate || nowIsoDate();
    txtRemarks.value = note.remark || "";
    txtGrnType.value = note.grnType || "";
    cmbStore.value = note.storeId || state.meta.defaultStoreId || "";

    // Open PO banner
    openPoBanner.style.display = note.isOpenPo ? "block" : "none";

    // Populate POs
    if (state.meta.openPOs && state.meta.openPOs.length) {
      renderSelectOptions(cmbPoNo, state.meta.openPOs, "poNo", "poNo", "(None)");
      if (note.poNo && !Array.from(cmbPoNo.options).some((o) => o.value === note.poNo)) {
        const extraOpt = document.createElement("option");
        extraOpt.value = note.poNo;
        extraOpt.textContent = note.poNo;
        cmbPoNo.appendChild(extraOpt);
      }
      cmbPoNo.value = note.poNo || "";
    } else if (note.poNo) {
      cmbPoNo.innerHTML = `<option value="${escapeHtml(note.poNo)}">${escapeHtml(note.poNo)}</option>`;
      cmbPoNo.value = note.poNo;
    } else {
      cmbPoNo.innerHTML = '<option value="">(None)</option>';
    }
    dtpPoDate.value = note.poDate || note.poDateT || "";
  }

  function resetNewForm() {
    txtPurchId.value = state.nextId || "";
    txtDateTime.value = nowIsoDateTime();
    cmbVendor.value = "";
    cmbCostCntr.value = "";
    txtTransport.value = "";
    txtVehicle.value = "";
    txtTransFrom.value = "";
    txtTransTo.value = "";
    txtDcNo.value = "";
    dtpDcDate.value = nowIsoDate();
    cmbPoNo.innerHTML = '<option value="">(None)</option>';
    cmbPoNo.value = "";
    dtpPoDate.value = "";
    openPoBanner.style.display = "none";
    txtGrnType.value = "";
    txtRemarks.value = "";
    cmbStore.value = state.meta.defaultStoreId || "";
    state.lines = [];
    state.availableItems = [];
    state.isLocked = false;
    state.lockReason = "";
    loadOpenPosForVendor(0);
    if (window.erpModernShell && typeof window.erpModernShell.syncHeader === "function") {
      window.erpModernShell.syncHeader("grn");
    }
  }

  async function loadOpenPosForVendor(vendorCode) {
    try {
      const res = await fetch(`/api/grn/pos?vendor=${Number(vendorCode) || 0}`);
      if (!res.ok) return;
      const data = await res.json();
      const pos = data.pos || [];
      state.meta.openPOs = pos;
      const showVendor = !(Number(vendorCode) > 0);
      const labeled = pos.map((p) => ({
        ...p,
        displayLabel: showVendor && p.vendorName ? `${p.poNo} — ${p.vendorName}` : p.poNo
      }));
      renderSelectOptions(cmbPoNo, labeled, "poNo", "displayLabel", "(None)");
    } catch (err) {
      console.error("Error loading open POs:", err);
    }
  }

  function updateUiMode() {
    if (section) {
      section.dataset.docMode = state.mode;
    }
    const isEditing = state.mode === "new" || state.mode === "modify";
    const inputs = [
      cmbVendor, cmbCostCntr, txtTransport, txtVehicle, txtTransFrom, txtTransTo,
      txtDcNo, dtpDcDate, cmbPoNo, txtGrnType, txtRemarks, cmbStore
    ];
    inputs.forEach((ctrl) => {
      if (ctrl) ctrl.disabled = !isEditing;
    });

    if (btnAddLine) btnAddLine.disabled = !isEditing;
    if (btnSave) btnSave.disabled = !isEditing;
    if (btnModify) btnModify.disabled = isEditing || !state.note || state.isLocked;
    if (btnDelete) btnDelete.disabled = isEditing || !state.note || state.isLocked;
    if (btnNew) btnNew.disabled = isEditing && state.mode === "new";

    const lockBanner = document.getElementById("grn-lock-banner");
    if (lockBanner) {
      lockBanner.hidden = !state.isLocked;
      lockBanner.textContent = state.isLocked
        ? `Locked: ${state.lockReason || "This GRN cannot be edited or deleted because downstream SCN/Invoice exists."}`
        : "";
    }

    // Navigation buttons disabled during editing
    [btnFirst, btnPrev, btnNext, btnLast, btnSearch].forEach((b) => {
      if (b) b.disabled = isEditing;
    });
    if (section && typeof section._erpSyncStatus === "function") section._erpSyncStatus();
  }

  async function onVendorChanged() {
    const vendorCode = Number(cmbVendor.value) || 0;
    state.lines = [];
    state.availableItems = [];
    cmbPoNo.innerHTML = '<option value="">(None)</option>';
    dtpPoDate.value = "";
    openPoBanner.style.display = "none";

    if (!vendorCode) {
      await loadOpenPosForVendor(0);
      renderGrid();
      return;
    }

    try {
      // Load POs for vendor
      await loadOpenPosForVendor(vendorCode);

      // Load vendor items (for when no PO is used)
      const vItemsRes = await fetch(`/api/grn/vendor-items?vendor=${vendorCode}`);
      if (vItemsRes.ok) {
        const vData = await vItemsRes.json();
        state.availableItems = vData.items || [];
      }
    } catch (err) {
      console.error("Error loading vendor POs/items:", err);
    }

    renderGrid();
  }

  async function onPoChanged() {
    const poNo = String(cmbPoNo.value || "").trim();
    let vendorCode = Number(cmbVendor.value) || 0;
    dtpPoDate.value = "";
    openPoBanner.style.display = "none";
    state.lines = [];

    if (!poNo) {
      // Revert to vendor master items
      renderGrid();
      return;
    }

    const selectedPo = (state.meta.openPOs || []).find((p) => p.poNo === poNo);
    if (selectedPo) {
      if (selectedPo.vendorCode && vendorCode !== selectedPo.vendorCode) {
        cmbVendor.value = String(selectedPo.vendorCode);
        vendorCode = selectedPo.vendorCode;
      }
      dtpPoDate.value = selectedPo.poDate || "";
      openPoBanner.style.display = selectedPo.isOpenPo ? "block" : "none";
      if (selectedPo.costCntrId) {
        cmbCostCntr.value = selectedPo.costCntrId;
      }
    }

    try {
      const res = await fetch(`/api/grn/po-items?pono=${encodeURIComponent(poNo)}&vendor=${vendorCode}`);
      if (res.ok) {
        const data = await res.json();
        const poItems = data.items || [];
        state.availableItems = poItems;

        // Auto-populate grid with PO items
        state.lines = poItems.map((item, idx) => ({
          slno: idx + 1,
          itemId: item.itemId,
          itemCode: item.itemCode,
          itemName: item.itemName,
          catCode: item.catCode || 0,
          dnQty: item.balQty || item.poQty || 0,
          qty: item.balQty || item.poQty || 0,
          rejQty: 0,
          purchUom: item.purchUom || "",
          stockUom: item.stockUom || "",
          uomFactor: Number(item.uomFactor) > 0 ? Number(item.uomFactor) : 1,
          toStock: Number(((item.balQty || item.poQty || 0) * (Number(item.uomFactor) > 0 ? Number(item.uomFactor) : 1)).toFixed(3)),
          poBalQty: item.balQty || 0
        }));
      }
    } catch (err) {
      console.error("Error loading PO items:", err);
    }

    renderGrid();
  }

  function renderGrid() {
    if (!itemsBody) return;
    itemsBody.innerHTML = "";
    const isEditing = state.mode === "new" || state.mode === "modify";

    state.lines.forEach((line, idx) => {
      const row = document.createElement("tr");
      row.dataset.index = idx;

      // Sl.No
      const tdSl = document.createElement("td");
      tdSl.style.textAlign = "center";
      tdSl.textContent = idx + 1;
      row.appendChild(tdSl);

      // Item Code / Part No
      const tdCode = document.createElement("td");
      if (isEditing) {
        const select = document.createElement("select");
        select.className = "grn-ctrl";
        let opts = `<option value="">-- Select Item --</option>`;
        state.availableItems.forEach((it) => {
          const selected = Number(it.itemId) === Number(line.itemId) ? "selected" : "";
          opts += `<option value="${it.itemId}" ${selected}>${escapeHtml(it.itemCode)}</option>`;
        });
        select.innerHTML = opts;
        select.addEventListener("change", (e) => {
          const selId = Number(e.target.value);
          const found = state.availableItems.find((it) => Number(it.itemId) === selId);
          if (found) {
            line.itemId = found.itemId;
            line.itemCode = found.itemCode;
            line.itemName = found.itemName;
            line.catCode = found.catCode || 0;
            line.poBalQty = found.balQty || 0;
            line.purchUom = found.purchUom || "";
            line.stockUom = found.stockUom || "";
            line.uomFactor = Number(found.uomFactor) > 0 ? Number(found.uomFactor) : 1;
            line.toStock = Number((Math.max(0, (line.qty || 0) - (line.rejQty || 0)) * line.uomFactor).toFixed(3));
          } else {
            line.itemId = 0;
            line.itemCode = "";
            line.itemName = "";
            line.catCode = 0;
            line.poBalQty = 0;
            line.purchUom = "";
            line.stockUom = "";
            line.uomFactor = 1;
            line.toStock = 0;
          }
          // Update this row in place: a full redraw would rebuild the dropdown, drop focus and break
          // type-to-search (each typed letter fires change). Enter or Tab then moves on to Qty D.N.
          row.children[2].textContent = line.itemName || "";
          row.children[5].textContent = line.uomFactor !== 1 && line.stockUom ? `${Number(line.toStock).toFixed(2)} ${line.stockUom}` : Number(line.toStock).toFixed(2);
          row.children[6].textContent = Number(line.poBalQty || 0).toFixed(2);
          paintRowWarnings(false);
        });
        select.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" || !select.value) return;
          e.preventDefault();
          row.children[3]?.querySelector("input")?.focus();
        });
        tdCode.appendChild(select);
      } else {
        tdCode.textContent = line.itemCode || "";
      }
      row.appendChild(tdCode);

      // Item Name
      const tdName = document.createElement("td");
      tdName.textContent = line.itemName || "";
      row.appendChild(tdName);

      // Qty D.N
      const tdDn = document.createElement("td");
      if (isEditing) {
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.value = line.dnQty != null ? line.dnQty : 0;
        input.addEventListener("input", (e) => {
          line.dnQty = Number(e.target.value) || 0;
        });
        input.addEventListener("keydown", (e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          row.children[4]?.querySelector("input")?.focus();
        });
        tdDn.appendChild(input);
      } else {
        tdDn.style.textAlign = "right";
        tdDn.textContent = Number(line.dnQty || 0).toFixed(2);
      }
      row.appendChild(tdDn);

      // Qty Recd.
      const tdRecd = document.createElement("td");
      if (isEditing) {
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.value = line.qty != null ? line.qty : 0;
        input.addEventListener("input", (e) => {
          line.qty = Number(e.target.value) || 0;
          const factor = Number(line.uomFactor) > 0 ? Number(line.uomFactor) : 1;
          line.toStock = Number((Math.max(0, line.qty - (line.rejQty || 0)) * factor).toFixed(3));
          const stockTd = row.children[5];
          if (stockTd) stockTd.textContent = factor !== 1 && line.stockUom ? `${Number(line.toStock).toFixed(2)} ${line.stockUom}` : Number(line.toStock).toFixed(2);
        });
        input.addEventListener("change", () => {
          touchedLines.add(line);
          paintRowWarnings(false);
        });
        input.addEventListener("keydown", (e) => {
          if (e.key !== "Enter") return;
          // Enter on Qty Recd. moves to the next row's item, adding a row at the end.
          e.preventDefault();
          touchedLines.add(line);
          if (idx === state.lines.length - 1) addEmptyLine();
          else paintRowWarnings(false);
          itemsBody.rows[idx + 1]?.children[1]?.querySelector("select")?.focus();
        });
        tdRecd.appendChild(input);
      } else {
        tdRecd.style.textAlign = "right";
        tdRecd.textContent = Number(line.qty || 0).toFixed(2);
      }
      row.appendChild(tdRecd);

      // Qty. ToStock (Computed: (Qty Recd - Qty Rej) * uomFactor)
      const tdStock = document.createElement("td");
      tdStock.style.textAlign = "right";
      tdStock.style.fontWeight = "bold";
      const f = Number(line.uomFactor) > 0 ? Number(line.uomFactor) : 1;
      const computedStock = line.toStock != null ? Number(line.toStock) : Math.max(0, (line.qty || 0) - (line.rejQty || 0)) * f;
      tdStock.textContent = f !== 1 && line.stockUom ? `${computedStock.toFixed(2)} ${line.stockUom}` : computedStock.toFixed(2);
      if (f !== 1 && line.purchUom && line.stockUom) tdStock.title = `1 ${line.purchUom} = ${f} ${line.stockUom}`;
      row.appendChild(tdStock);

      // PO Bal.Qty
      const tdBal = document.createElement("td");
      tdBal.style.textAlign = "right";
      tdBal.textContent = Number(line.poBalQty || 0).toFixed(2);
      row.appendChild(tdBal);

      // Row Action (Delete row)
      const tdAct = document.createElement("td");
      tdAct.style.textAlign = "center";
      if (isEditing) {
        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.textContent = "×";
        btnDel.title = "Remove item";
        btnDel.tabIndex = -1;
        btnDel.style.cursor = "pointer";
        btnDel.style.border = "none";
        btnDel.style.background = "transparent";
        btnDel.style.color = "#d00000";
        btnDel.style.fontWeight = "bold";
        btnDel.addEventListener("click", () => {
          state.lines.splice(idx, 1);
          renderGrid();
        });
        tdAct.appendChild(btnDel);
      }
      row.appendChild(tdAct);

      itemsBody.appendChild(row);
    });
    paintRowWarnings(false);
  }

  // Rows with an item but no received quantity are left out at save (validLines below). Say so on the row,
  // once the clerk has left its Qty Recd. box or tried to save, rather than dropping it silently.
  const touchedLines = new WeakSet();
  function paintRowWarnings(atSave, extra) {
    itemsBody.querySelectorAll(".grn-row-msg").forEach((node) => node.remove());
    itemsBody.querySelectorAll("tr.grn-row-bad").forEach((tr) => tr.classList.remove("grn-row-bad"));
    itemsBody.querySelectorAll('[aria-invalid="true"]').forEach((node) => {
      node.removeAttribute("aria-invalid");
      node.removeAttribute("aria-describedby");
    });
    const isEditing = state.mode === "new" || state.mode === "modify";
    const problems = !isEditing ? [] : state.lines.flatMap((line, idx) =>
      Number(line.itemId) > 0 && !(Number(line.qty) > 0) && (atSave || touchedLines.has(line))
        ? [{ idx, cell: 4, msg: `Row ${idx + 1}: received quantity is 0, so this row will not be saved.` }]
        : []);
    if (extra) problems.push(extra);
    problems.forEach((problem) => {
      const row = itemsBody.rows[problem.idx];
      if (!row) return;
      const note = document.createElement("div");
      note.className = "grn-row-msg";
      note.id = `grn-row-${problem.idx}-err`;
      note.textContent = problem.msg;
      row.classList.add("grn-row-bad");
      row.children[2].appendChild(note);
      const input = row.children[problem.cell]?.querySelector("input, select");
      if (input) {
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", note.id);
      }
    });
    const count = problems.length;
    if (count) {
      btnSave.dataset.problems = String(count);
      btnSave.setAttribute("aria-label", `Save (${count} item ${count === 1 ? "problem" : "problems"} to fix)`);
    } else {
      delete btnSave.dataset.problems;
      btnSave.removeAttribute("aria-label");
    }
    return problems;
  }

  // Header errors go inside the field's own <label> (GRN labels are grid siblings, so no extra grid child).
  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    document.getElementById(`${el.id}-err`)?.remove();
  }

  function flagField(el, message) {
    clearFlag(el);
    const note = document.createElement("span");
    note.className = "grn-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    (section.querySelector(`label[for="${el.id}"]`) || el.parentElement).appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
    el.focus();
  }

  function focusFirstItem() {
    if (btnAddLine.disabled) return;
    let select = [...itemsBody.querySelectorAll("tr > td:nth-child(2) select")].find((s) => !s.value);
    if (!select) {
      addEmptyLine();
      select = itemsBody.rows[itemsBody.rows.length - 1]?.querySelector("select");
    }
    if (select) select.focus();
  }

  function addEmptyLine() {
    state.lines.push({
      slno: state.lines.length + 1,
      itemId: 0,
      itemCode: "",
      itemName: "",
      catCode: 0,
      dnQty: 0,
      qty: 0,
      rejQty: 0,
      toStock: 0,
      poBalQty: 0
    });
    renderGrid();
  }

  async function handleSave() {
    if (isSaving) return;
    isSaving = true;
    try {
    const vendorCode = Number(cmbVendor.value);
    if (!vendorCode) {
      flagField(cmbVendor, "Choose a vendor.");
      return;
    }

    const dcNo = String(txtDcNo.value || "").trim();
    if (!dcNo) {
      flagField(txtDcNo, "Enter the delivery challan (DC) number.");
      return;
    }

    const storeId = Number(cmbStore.value);
    if (!storeId) {
      flagField(cmbStore, "Choose the store to receive into.");
      return;
    }

    // Check if PO is required
    const poNo = String(cmbPoNo.value || "").trim();
    if (!poNo && state.meta.openPOs && state.meta.openPOs.length > 0) {
      flagField(cmbPoNo, "Choose the purchase order this delivery is for.");
      return;
    }

    const validLines = state.lines.filter((l) => Number(l.itemId) > 0 && Number(l.qty) > 0);
    if (!validLines.length) {
      if (!state.lines.length) addEmptyLine();
      const shown = paintRowWarnings(true);
      const first = shown[0] || paintRowWarnings(true, { idx: 0, cell: 1, msg: "Pick an item and enter its received quantity." })[0];
      itemsBody.rows[first.idx]?.children[first.cell]?.querySelector("input, select")?.focus();
      return;
    }

    const okSave = typeof window.erpConfirm === "function"
      ? await window.erpConfirm({ title: "Save GRN", message: "Are You Sure To Save?", confirmLabel: "Save", focusConfirm: true })
      : confirm("Are You Sure To Save?");
    if (!okSave) {
      return;
    }

    const payload = {
      purchId: state.mode === "modify" && state.note ? state.note.purchId : 0,
      vendorCode,
      costCntrId: Number(cmbCostCntr.value) || 0,
      transport: String(txtTransport.value || "").trim(),
      vehicleNo: String(txtVehicle.value || "").trim(),
      transFrom: String(txtTransFrom.value || "").trim(),
      transTo: String(txtTransTo.value || "").trim(),
      dcNo,
      dcDate: dtpDcDate.value || nowIsoDate(),
      poNo,
      poDate: dtpPoDate.value || "",
      grnType: String(txtGrnType.value || "").trim(),
      remark: String(txtRemarks.value || "").trim(),
      storeId,
      lines: validLines
    };

      const res = await fetch("/api/grn/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        alert(data.error || "Failed to save record.");
        return;
      }
      applyBundle(data);
      if (!window._erpSuppressSaveAlert) {
        if (typeof window.showToast === "function") window.showToast(data.message || "GRN Saved", "success");
        else alert(data.message || "Record Saved .");
      }
    } catch (err) {
      console.error("Save error:", err);
      alert("Network error while saving: " + err.message);
    } finally {
      isSaving = false;
    }
  }

  async function handleDelete() {
    if (!state.note || !state.note.purchId) {
      alert("No record selected for deletion.");
      return;
    }

    if (state.isLocked) {
      alert(state.lockReason ? `Deletion not allowed , since ${state.lockReason}!!!` : "Deletion not allowed for this record.");
      return;
    }

    if (!confirm("Are You Sure To Delete ?")) {
      return;
    }

    try {
      const res = await fetch("/api/grn/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: state.note.purchId })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        alert(data.error || "Failed to delete record.");
        return;
      }
      alert(data.message || "Record Deleted .");
      applyBundle(data);
    } catch (err) {
      console.error("Delete error:", err);
      alert("Network error while deleting: " + err.message);
    }
  }

  function handleModify() {
    if (!state.note) return;
    if (state.isLocked) {
      alert(state.lockReason ? `Modification not allowed , since ${state.lockReason}!!!` : "Modification not allowed for this record.");
      return;
    }
    state.mode = "modify";
    updateUiMode();
    renderGrid();
    txtDcNo.focus();
  }

  function handleSearch() {
    const val = String(txtSearchId.value || "").trim();
    if (!val) return;
    loadBundle(`/api/grn?no=${encodeURIComponent(val)}`);
    txtSearchId.value = "";
  }

  // Sequential Enter focus traversal
  function setupEnterTraversal() {
    const fields = [
      cmbVendor, cmbCostCntr, txtTransport, txtVehicle, txtTransFrom, txtTransTo,
      txtDcNo, dtpDcDate, cmbPoNo, txtGrnType, txtRemarks, cmbStore
    ];
    fields.forEach((f, idx) => {
      if (!f) return;
      f.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const next = fields[idx + 1];
          if (next && !next.disabled) next.focus();
          else {
            // Last header field (Store): straight into the items; stop wizard-shell's Enter-as-Tab on the section.
            e.stopPropagation();
            focusFirstItem();
          }
        }
      });
    });
  }

  // Keyboard shortcuts (F5 -> Item Master, F11 -> PO Details, End -> Close)
  function onKeyDown(e) {
    if (section.hidden) return;

    const target = e.target instanceof Element ? e.target : null;
    const inEditable = target && target.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select, [contenteditable="true"]');
    if (e.key === "End" && !inEditable) {
      e.preventDefault();
      window.closeGrn();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (!btnSave.disabled) btnSave.click();
      return;
    }

    if (e.key === "F5") {
      e.preventDefault();
      if (window.openItemMaster) {
        window.openItemMaster();
      } else if (window.openItem) {
        window.openItem();
      }
      return;
    }

    if (e.key === "F11") {
      e.preventDefault();
      if (window.openPo) {
        window.openPo();
      }
      return;
    }
  }

  // Event wiring
  // Read-only boxes are skipped by Tab; they still show their values.
  txtPurchId.tabIndex = -1;
  dtpPoDate.tabIndex = -1;
  // A header field's error clears as soon as the clerk changes that field.
  const clearHeaderFlag = (e) => { if (!itemsBody.contains(e.target)) clearFlag(e.target); };
  section.addEventListener("input", clearHeaderFlag);
  section.addEventListener("change", clearHeaderFlag);

  cmbVendor.addEventListener("change", onVendorChanged);
  cmbPoNo.addEventListener("change", onPoChanged);
  btnAddLine.addEventListener("click", addEmptyLine);

  btnNew.addEventListener("click", () => {
    state.mode = "new";
    resetNewForm();
    updateUiMode();
    renderGrid();
    cmbVendor.focus();
  });

  btnSave.addEventListener("click", handleSave);
  btnModify.addEventListener("click", handleModify);
  btnDelete.addEventListener("click", handleDelete);

  btnFirst.addEventListener("click", () => loadBundle("/api/grn?first=1"));
  btnPrev.addEventListener("click", () => {
    const curId = state.note ? state.note.purchId : 0;
    loadBundle(`/api/grn?prev=1&current=${curId}`);
  });
  btnNext.addEventListener("click", () => {
    const curId = state.note ? state.note.purchId : 0;
    loadBundle(`/api/grn?next=1&current=${curId}`);
  });
  btnLast.addEventListener("click", () => loadBundle("/api/grn?last=1"));

  btnSearch.addEventListener("click", handleSearch);
  txtSearchId.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSearch();
    }
  });

  async function printGrn() {
    if (!state.note || !state.note.purchId) {
      alert("No GRN record loaded to print.");
      return;
    }
    const PK = window.PrintKit;
    const note = state.note;
    const vendor = (state.meta.vendors || []).find((v) => String(v.code) === String(note.vendorCode)) || {};
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);

    // dnQty = DC qty, qty = received; accpQty and rejQty come from the Store Credit Note inspection
    // (toStock is the temporary stock booked at receipt). Before inspection Accepted shows "-".
    const accepted = (l) => Number(l.accpQty) || 0;
    const inspected = (l) => accepted(l) + (Number(l.rejQty) || 0) > 0;
    const printLines = (state.lines || []).filter(l => l.itemCode || l.itemName);
    const rowsHtml = printLines.map((l, i) => `
      <tr>
        <td class="doc-center">${i + 1}</td>
        <td>
          <div class="doc-item-code">${PK.esc(l.itemCode || "")}</div>
          <div class="doc-item-desc">${PK.esc(l.itemName || "")}</div>
        </td>
        <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
        <td class="doc-num">${PK.fmtNum(l.dnQty, 2)}</td>
        <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
        <td class="doc-num">${inspected(l) ? `<span class="doc-pill doc-pill--pass">${PK.fmtNum(accepted(l), 2)}</span>` : "-"}</td>
        <td class="doc-num">${Number(l.rejQty) > 0 ? `<span class="doc-pill doc-pill--fail">${PK.fmtNum(l.rejQty, 2)}</span>` : "0.00"}</td>
        <td>${PK.esc(l.remarks || "")}</td>
      </tr>
    `).join("");

    const totalReci = printLines.reduce((acc, l) => acc + (Number(l.qty) || 0), 0);
    const totalAccp = printLines.reduce((acc, l) => acc + accepted(l), 0);
    const totalRej = printLines.reduce((acc, l) => acc + (Number(l.rejQty) || 0), 0);

    const docHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Inward Receiving & QC", title: "GOODS RECEIPT NOTE", subtitle: `GRN #${note.purchId}`, copyLabel: "STORE COPY" })}
        <div class="doc-meta-grid">
          ${PK.partyCard("Supplier / Vendor", {
            name: vendor.name || cmbVendor.selectedOptions[0]?.textContent?.trim() || "-",
            address: vendor.address || "",
            gstin: vendor.gstin || ""
          })}
          ${PK.metaCard("Receipt & Gate Details", [
            ["GRN No.", note.purchId, true],
            ["Date & Time", note.grnDateTime ? `${PK.fmtDate(note.grnDateTime.slice(0, 10))} ${note.grnDateTime.slice(11, 16)}` : ""],
            ["Supplier DC / Inv", note.dcNo ? `${note.dcNo}${note.dcDate ? " Dt " + PK.fmtDate(note.dcDate) : ""}` : ""],
            ["PO Reference", note.poNo ? `${note.poNo}${note.poDate ? " Dt " + PK.fmtDate(note.poDate) : ""}` : ""],
            ["Transport / Vehicle", note.transport ? `${note.transport}${note.vehicleNo ? " (" + note.vehicleNo + ")" : ""}` : ""]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:30px;">Sl</th>
              <th>Item Code / Description</th>
              <th class="doc-center" style="width:45px;">UOM</th>
              <th class="doc-num" style="width:62px;">DC Qty</th>
              <th class="doc-num" style="width:66px;">Received</th>
              <th class="doc-num" style="width:66px;">Accepted</th>
              <th class="doc-num" style="width:62px;">Rejected</th>
              <th style="width:105px;">Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="8" class="doc-center">No items recorded</td></tr>`}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="4" class="doc-num">Total Quantities</td>
              <td class="doc-num">${PK.fmtNum(totalReci, 2)}</td>
              <td class="doc-num">${printLines.some(inspected) ? PK.fmtNum(totalAccp, 2) : "-"}</td>
              <td class="doc-num">${PK.fmtNum(totalRej, 2)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        ${note.remark ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Inspection / Receiving Remarks</div><div class="doc-terms-list">${PK.esc(note.remark)}</div></div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Store Incharge", middleLabel: "Quality Inspector", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `GRN - ${note.purchId}`,
      html: docHtml,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "STORE COPY"
    });
  }

  btnPrint.addEventListener("click", () => {
    printGrn();
  });

  btnClose.addEventListener("click", () => window.closeGrn());
  btnX.addEventListener("click", () => window.closeGrn());

  document.addEventListener("keydown", onKeyDown);
  setupEnterTraversal();

  // Public module API
  window.getGrnContext = function () {
    return {
      purchId: state.note ? Number(state.note.purchId) : Number(txtPurchId?.value || 0),
      vendorCode: Number(cmbVendor?.value || 0),
      dcNo: String(txtDcNo?.value || "").trim()
    };
  };

  // Compact layout (grn-layout.css): wizard bar joins the title bar, Search GRN joins the footer toolbar.
  // Only with that stylesheet linked, so removing its <link> reverts the layout completely.
  function dockChrome() {
    if (!document.querySelector('link[href*="grn-layout.css"]')) return;
    const title = section.querySelector(":scope > .grn-titlebar");
    const bar = section.querySelector(":scope > .erp-wizard-bar");
    if (title && bar) title.insertBefore(bar, title.lastElementChild);
    const search = section.querySelector(".grn-body > .grn-search-row");
    const toolbar = section.querySelector(".grn-body > .grn-toolbar");
    if (search && toolbar) toolbar.prepend(search);
  }
  window.addEventListener("load", dockChrome); // after wizard-shell's DOMContentLoaded build, for any opener

  window.openGrnFromPo = async function (ctx) {
    dockChrome();
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    section.classList.remove("erp-panel-parked");
    section.removeAttribute("aria-hidden");
    section.hidden = false;
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(section);
    await loadBundle("/api/grn?new=1");
    if (ctx && ctx.vendorCode && cmbVendor) {
      cmbVendor.value = String(ctx.vendorCode);
      await onVendorChanged();
    }
    if (ctx && ctx.poNo && cmbPoNo) {
      const match = Array.from(cmbPoNo.options).find((o) => o.value === ctx.poNo || o.textContent.includes(ctx.poNo));
      if (match) {
        cmbPoNo.value = match.value;
        await onPoChanged();
      }
    }
    if (txtDcNo) txtDcNo.focus();
  };

  window.openGrn = function (purchId) {
    dockChrome();
    section.hidden = false;
    if (purchId && typeof purchId !== "boolean") {
      loadBundle(`/api/grn?id=${purchId}`);
    } else {
      loadBundle("/api/grn?new=1");
    }
  };

  window.closeGrn = function () {
    section.hidden = true;
    state.mode = "view";
  };
})();
