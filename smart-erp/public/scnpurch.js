(() => {
  let state = {
    mode: "view", // "view" | "new" | "modify"
    note: null,
    lines: [],
    meta: {
      pendingGrns: [],
      stores: [],
      destStores: [],
      costCenters: [],
      defaultDestStoreId: 0
    },
    nextId: 1,
    isLocked: false,
    lockReason: "",
    rowNotes: {} // line index -> message shown under the item name
  };
  let isSaving = false;

  const section = document.getElementById("scnpurch");
  if (!section) return;

  const txtId = document.getElementById("scnpurch-id");
  const dtpDate = document.getElementById("scnpurch-date");
  const cmbGrnId = document.getElementById("scnpurch-grn-id");
  const cardDetail = document.getElementById("scnpurch-grn-detail");
  const lineGrnDate = document.getElementById("scnpurch-detail-grndate");
  const lineVendor = document.getElementById("scnpurch-detail-vendor");
  const lineDcNo = document.getElementById("scnpurch-detail-dcno");
  const lineDcDate = document.getElementById("scnpurch-detail-dcdate");

  const cmbSourceStore = document.getElementById("scnpurch-source-store");
  const cmbDestStore = document.getElementById("scnpurch-dest-store");
  const cmbCostCntr = document.getElementById("scnpurch-cost-cntr");
  const txtPrepared = document.getElementById("scnpurch-prepared");
  const txtRemarks = document.getElementById("scnpurch-remarks");

  const itemsBody = document.getElementById("scnpurch-items-body");
  const txtSearchId = document.getElementById("scnpurch-search-id");
  const btnSearch = document.getElementById("scnpurch-btn-search");

  // Toolbar buttons
  const btnNew = document.getElementById("scnpurch-btn-new");
  const btnSave = document.getElementById("scnpurch-btn-save");
  const btnModify = document.getElementById("scnpurch-btn-modify");
  const btnDelete = document.getElementById("scnpurch-btn-delete");
  const btnFirst = document.getElementById("scnpurch-btn-first");
  const btnPrev = document.getElementById("scnpurch-btn-prev");
  const btnNext = document.getElementById("scnpurch-btn-next");
  const btnLast = document.getElementById("scnpurch-btn-last");
  const btnPrint = document.getElementById("scnpurch-btn-print");
  const btnClose = document.getElementById("scnpurch-btn-close");
  const btnX = document.getElementById("scnpurch-btn-x");

  function nowIsoDate() {
    const d = new Date(); // local date: toISOString gives yesterday before 05:30 IST
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatNum(n) {
    const v = Number(n);
    return isNaN(v) ? "0.00" : v.toFixed(2);
  }

  function isEditing() {
    return state.mode === "new" || state.mode === "modify";
  }

  // Entry errors sit beside the field or on the item row (scnpurch-layout.css), never as a pop-up.
  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    document.getElementById(`${el.id}-err`)?.remove();
  }

  function flagField(el, message) {
    clearFlag(el);
    const note = document.createElement("span");
    note.className = "scnpurch-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    (section.querySelector(`label[for="${el.id}"]`) || el.parentElement).appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
    if (!el.disabled) el.focus();
  }

  function setRowNote(idx, message) {
    if (message) state.rowNotes[idx] = message;
    else delete state.rowNotes[idx];
    const tr = itemsBody.querySelector(`tr[data-idx="${idx}"]`);
    if (!tr) return;
    tr.querySelector(".scnpurch-row-msg")?.remove();
    tr.classList.toggle("scnpurch-row-bad", Boolean(message));
    if (message) {
      const note = document.createElement("div");
      note.className = "scnpurch-row-msg";
      note.setAttribute("role", "alert");
      note.textContent = message;
      tr.children[2].appendChild(note);
    }
  }

  function inspLabel(line) {
    const r = line.insp;
    if (!r) return isEditing() ? "Inspect" : "Not inspected";
    const checked = r.passed + r.failed;
    if (r.failed) return `${r.failed} of ${checked} failed`;
    return checked ? `${r.passed}/${checked} OK` : "Inspected";
  }

  function updateCardText(grnDate, vendorName, dcNo, dcDate) {
    lineGrnDate.textContent = `GRN Date: ${grnDate || ""}`;
    lineVendor.textContent = `Vendor: ${vendorName || ""}`;
    lineDcNo.textContent = ` DC No.: ${dcNo || ""}`;
    lineDcDate.textContent = ` DC Date: ${dcDate || ""}`;
  }

  function updateControlsState() {
    const isEditing = state.mode === "new" || state.mode === "modify";
    const hasRecord = state.note && state.note.scnPurchId > 0;

    btnSave.disabled = !isEditing;
    btnNew.disabled = isEditing;
    btnModify.disabled = isEditing || !hasRecord || state.isLocked;
    btnDelete.disabled = isEditing || !hasRecord || state.isLocked;
    btnFirst.disabled = isEditing || !hasRecord;
    btnPrev.disabled = isEditing || !hasRecord;
    btnNext.disabled = isEditing || !hasRecord;
    btnLast.disabled = isEditing || !hasRecord;

    dtpDate.disabled = !isEditing;
    cmbGrnId.disabled = state.mode !== "new";
    cmbDestStore.disabled = !isEditing;
    cmbCostCntr.disabled = !isEditing;
    txtPrepared.disabled = !isEditing;
    txtRemarks.disabled = !isEditing;

    // Render table inputs readonly vs editable
    renderGrid();
  }

  function renderGrid() {
    itemsBody.innerHTML = "";
    const isEditing = state.mode === "new" || state.mode === "modify";

    state.lines.forEach((line, idx) => {
      const tr = document.createElement("tr");
      tr.dataset.idx = idx;

      tr.innerHTML = `
        <td style="text-align: center;">${idx + 1}</td>
        <td>${escapeHtml(line.itemCode)}</td>
        <td>${escapeHtml(line.itemName)}</td>
        <td style="text-align: right;">${formatNum(line.dnQty)}</td>
        <td style="text-align: right;">${formatNum(line.qtyRecd)}</td>
        <td>
          ${
            isEditing
              ? `<input type="number" step="0.01" class="scnpurch-cell-accp" data-idx="${idx}" value="${line.qtyAccp}" style="text-align: right;" />`
              : `<span style="display:block; text-align: right;">${formatNum(line.qtyAccp)}</span>`
          }
        </td>
        <td>
          ${
            isEditing
              ? `<input type="number" step="0.01" class="scnpurch-cell-rej" data-idx="${idx}" value="${line.qtyRej}" style="text-align: right;" />`
              : `<span style="display:block; text-align: right;">${formatNum(line.qtyRej)}</span>`
          }
        </td>
        <td>
          ${
            isEditing
              ? `<input type="text" class="scnpurch-cell-rem uppercase" data-idx="${idx}" value="${escapeHtml(line.remarks || "")}" maxlength="100" />`
              : `<span>${escapeHtml(line.remarks || "")}</span>`
          }
        </td>
        <td>
          ${
            line.insp || isEditing
              ? `<button type="button" class="scnpurch-insp-btn" data-insp="${idx}" data-state="${line.insp ? (line.insp.failed ? "bad" : "ok") : "none"}">${escapeHtml(inspLabel(line))}</button>`
              : `<span class="scnpurch-insp-none">Not inspected</span>`
          }
        </td>
        <td style="text-align: right;" id="scnpurch-tostock-${idx}"${line.uomFactor && line.uomFactor !== 1 && line.purchUom && line.stockUom ? ` title="1 ${line.purchUom} = ${line.uomFactor} ${line.stockUom}"` : ""}>${formatNum(line.qtyToStock)}${line.uomFactor && line.uomFactor !== 1 && line.stockUom ? ` ${line.stockUom}` : ""}</td>
        <td style="text-align: right;">${formatNum(line.currentStk)}</td>
      `;

      itemsBody.appendChild(tr);
      if (state.rowNotes[idx]) setRowNote(idx, state.rowNotes[idx]);
    });

    attachGridEvents();
  }

  function attachGridEvents() {
    itemsBody.querySelectorAll(".scnpurch-cell-accp").forEach((input) => {
      input.addEventListener("input", (e) => {
        const idx = Number(e.target.dataset.idx);
        const line = state.lines[idx];
        if (!line) return;
        let accp = parseFloat(e.target.value) || 0;
        if (accp < 0) accp = 0;
        if (accp > line.qtyRecd) {
          accp = line.qtyRecd;
          e.target.value = accp;
          setRowNote(idx, `Row ${idx + 1}: accepted can't be more than received (${formatNum(line.qtyRecd)}).`);
        } else setRowNote(idx, null);
        line.qtyAccp = accp;
        line.qtyRej = Math.max(0, +(line.qtyRecd - accp).toFixed(2));
        const f = Number(line.uomFactor) > 0 ? Number(line.uomFactor) : 1;
        line.qtyToStock = +(accp * f).toFixed(3);

        const rejInput = itemsBody.querySelector(`.scnpurch-cell-rej[data-idx="${idx}"]`);
        if (rejInput) rejInput.value = line.qtyRej;
        const toStockCell = document.getElementById(`scnpurch-tostock-${idx}`);
        if (toStockCell) toStockCell.textContent = `${formatNum(line.qtyToStock)}${f !== 1 && line.stockUom ? ` ${line.stockUom}` : ""}`;
      });

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const idx = Number(e.target.dataset.idx);
          const rejInput = itemsBody.querySelector(`.scnpurch-cell-rej[data-idx="${idx}"]`);
          if (rejInput) {
            rejInput.focus();
            rejInput.select();
          }
        }
      });
    });

    itemsBody.querySelectorAll(".scnpurch-cell-rej").forEach((input) => {
      input.addEventListener("input", (e) => {
        const idx = Number(e.target.dataset.idx);
        const line = state.lines[idx];
        if (!line) return;
        let rej = parseFloat(e.target.value) || 0;
        if (rej < 0) rej = 0;
        if (rej > line.qtyRecd) {
          rej = line.qtyRecd;
          e.target.value = rej;
          setRowNote(idx, `Row ${idx + 1}: rejected can't be more than received (${formatNum(line.qtyRecd)}).`);
        } else setRowNote(idx, null);
        line.qtyRej = rej;
        line.qtyAccp = Math.max(0, +(line.qtyRecd - rej).toFixed(2));
        const f = Number(line.uomFactor) > 0 ? Number(line.uomFactor) : 1;
        line.qtyToStock = +(line.qtyAccp * f).toFixed(3);

        const accpInput = itemsBody.querySelector(`.scnpurch-cell-accp[data-idx="${idx}"]`);
        if (accpInput) accpInput.value = line.qtyAccp;
        const toStockCell = document.getElementById(`scnpurch-tostock-${idx}`);
        if (toStockCell) toStockCell.textContent = `${formatNum(line.qtyToStock)}${f !== 1 && line.stockUom ? ` ${line.stockUom}` : ""}`;
      });

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const idx = Number(e.target.dataset.idx);
          const remInput = itemsBody.querySelector(`.scnpurch-cell-rem[data-idx="${idx}"]`);
          if (remInput) {
            remInput.focus();
            remInput.select();
          }
        }
      });
    });

    itemsBody.querySelectorAll(".scnpurch-cell-rem").forEach((input) => {
      input.addEventListener("input", (e) => {
        const idx = Number(e.target.dataset.idx);
        const line = state.lines[idx];
        if (line) line.remarks = e.target.value.toUpperCase();
      });

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const idx = Number(e.target.dataset.idx);
          const inspBtn = itemsBody.querySelector(`[data-insp="${idx}"]`);
          if (inspBtn) {
            inspBtn.focus();
          } else if (idx + 1 < state.lines.length) {
            const nextAccp = itemsBody.querySelector(`.scnpurch-cell-accp[data-idx="${idx + 1}"]`);
            if (nextAccp) {
              nextAccp.focus();
              nextAccp.select();
            }
          } else {
            btnSave.focus();
          }
        }
      });
    });
  }

  function applyBundle(data) {
    if (!data) return;
    state.rowNotes = {};
    section.querySelectorAll('.scnpurch-panels-grid [aria-invalid="true"]').forEach(clearFlag);
    if (data.meta) state.meta = data.meta;
    state.nextId = data.nextId || 1;
    state.isLocked = !!data.isLocked;
    state.lockReason = data.lockReason || "";

    // Populate combo options
    renderSelectOptions(cmbSourceStore, state.meta.stores || [], "id", "name", "(Select Source Store)");
    renderSelectOptions(cmbDestStore, state.meta.destStores || [], "id", "name", "(Select Destination Store)");
    renderSelectOptions(cmbCostCntr, state.meta.costCenters || [], "id", "name", "(None)");

    if (data.note) {
      state.mode = "view";
      state.note = data.note;
      state.lines = data.lines || [];

      txtId.value = data.note.scnPurchId || "";
      dtpDate.value = data.note.scnPurchDate || nowIsoDate();

      // For existing record, show current GRN in dropdown
      cmbGrnId.innerHTML = `<option value="${data.note.purchId}">${data.note.purchId}</option>`;
      cmbGrnId.value = String(data.note.purchId);

      updateCardText(data.note.grnDate, data.note.vendorName, data.note.dcNo, data.note.dcDate);

      cmbSourceStore.value = String(data.note.sourceStoreId || "");
      cmbDestStore.value = String(data.note.destStoreId || "");
      cmbCostCntr.value = String(data.note.costCntrId || "");
      txtPrepared.value = data.note.preparedBy || "";
      txtRemarks.value = data.note.remarks || "";
    } else {
      // Empty or New Mode
      txtId.value = state.nextId;
      dtpDate.value = nowIsoDate();

      renderSelectOptions(cmbGrnId, state.meta.pendingGrns || [], "purchId", "purchId", "(Select GRN No.)");

      updateCardText("", "", "", "");
      cmbSourceStore.value = "";
      cmbDestStore.value = String(state.meta.defaultDestStoreId || "");
      cmbCostCntr.value = "";
      txtPrepared.value = "";
      txtRemarks.value = "";
      state.lines = [];
    }

    updateControlsState();
  }

  async function loadInitial() {
    try {
      const res = await fetch("/api/scnpurch?last=1");
      const data = await res.json();
      if (data.message && data.message.includes("No Store Credit Note")) {
        startNew();
      } else {
        applyBundle(data);
      }
    } catch (err) {
      console.error("Failed to load initial SCN:", err);
    }
  }

  async function startNew() {
    try {
      const res = await fetch("/api/scnpurch?new=1");
      const data = await res.json();
      state.mode = "new";
      state.note = null;
      applyBundle(data);
      cmbGrnId.focus();
    } catch (err) {
      console.error("Failed to start new SCN:", err);
    }
  }

  async function onGrnSelected() {
    const purchId = Number(cmbGrnId.value);
    if (!purchId) {
      updateCardText("", "", "", "");
      cmbSourceStore.value = "";
      cmbCostCntr.value = "";
      state.lines = [];
      renderGrid();
      return;
    }

    try {
      const res = await fetch(`/api/scnpurch/grn-details?purchId=${purchId}`);
      const data = await res.json();
      if (data.error) {
        alert(data.error);
        return;
      }

      updateCardText(data.grnDate, data.vendorName, data.dcNo, data.dcDate);
      cmbSourceStore.value = String(data.sourceStoreId || "");
      if (data.costCntrId) cmbCostCntr.value = String(data.costCntrId);

      state.lines = data.lines || [];
      state.rowNotes = {};
      renderGrid();

      // Focus destination store
      cmbDestStore.focus();
    } catch (err) {
      console.error("Failed to load GRN details:", err);
    }
  }

  async function doSave() {
    if (isSaving) return;
    isSaving = true;
    try {
      // Same checks, same order as before; each problem is shown where it is fixed.
      const purchId = Number(cmbGrnId.value);
      if (!purchId) return flagField(cmbGrnId, "Choose the GRN.");

      const sourceStoreId = Number(cmbSourceStore.value);
      if (!sourceStoreId) return flagField(cmbGrnId, "This GRN has no receiving store, so stock can't be moved from it.");

      const destStoreId = Number(cmbDestStore.value);
      if (!destStoreId) return flagField(cmbDestStore, "Choose the store to add stock to.");

      if (sourceStoreId === destStoreId) return flagField(cmbDestStore, "Choose a store other than the source store.");

      if (!state.lines.length) return flagField(cmbGrnId, "This GRN has no items.");

      const focusAccp = (i) => itemsBody.querySelector(`.scnpurch-cell-accp[data-idx="${i}"]`)?.focus();
      for (let i = 0; i < state.lines.length; i++) {
        const l = state.lines[i];
        if (l.qtyAccp + l.qtyRej === 0 && l.qtyRecd > 0) {
          setRowNote(i, `Row ${i + 1}: enter the accepted or rejected quantity.`);
          return focusAccp(i);
        }
        if (Math.abs(l.qtyAccp + l.qtyRej - l.qtyRecd) > 0.0001) {
          setRowNote(i, `Row ${i + 1}: accepted + rejected must equal received (${formatNum(l.qtyRecd)}).`);
          return focusAccp(i);
        }
      }

      const okSave = typeof window.erpConfirm === "function"
        ? await window.erpConfirm({ title: "Save SCN", message: "Are You Sure To Save?", confirmLabel: "Save", focusConfirm: true })
        : window.confirm("Are You Sure To Save?");
      if (!okSave) return;

      const payload = {
        scnPurchId: Number(txtId.value) || 0,
        scnPurchDate: dtpDate.value || nowIsoDate(),
        purchId,
        sourceStoreId,
        destStoreId,
        costCntrId: Number(cmbCostCntr.value) || null,
        preparedBy: txtPrepared.value.trim().toUpperCase(),
        remarks: txtRemarks.value.trim(),
        lines: state.lines
      };

      const res = await fetch("/api/scnpurch/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.error) {
        alert(data.error);
        return;
      }
      alert(data.message || "Record Saved");
      state.mode = "view";
      applyBundle(data);
    } catch (err) {
      console.error("Save error:", err);
      alert("Failed to save Store Credit Note.");
    } finally {
      isSaving = false;
    }
  }

  async function doDelete() {
    if (!state.note || !state.note.scnPurchId) return;
    if (state.isLocked) {
      alert(state.lockReason || "Deletion not allowed on this record.");
      return;
    }

    const okDelete = typeof window.erpConfirm === "function"
      ? await window.erpConfirm({ title: "Delete SCN", message: "Are You Sure To Delete The Record?", confirmLabel: "Delete", tone: "danger" })
      : window.confirm("Are You Sure To Delete The Record?");
    if (!okDelete) return;

    try {
      const res = await fetch("/api/scnpurch/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: state.note.scnPurchId })
      });
      const data = await res.json();
      if (data.error) {
        alert(data.error);
        return;
      }
      alert(data.message || "Record Deleted .");
      applyBundle(data);
    } catch (err) {
      console.error("Delete error:", err);
      alert("Failed to delete Store Credit Note.");
    }
  }

  async function doSearch() {
    const term = txtSearchId.value.trim();
    if (!term) return;
    try {
      const res = await fetch(`/api/scnpurch?no=${encodeURIComponent(term)}`);
      const data = await res.json();
      if (data.message) {
        alert(data.message);
        return;
      }
      applyBundle(data);
    } catch (err) {
      console.error("Search error:", err);
    }
  }

  async function navigate(direction) {
    const current = state.note ? state.note.scnPurchId : 0;
    try {
      const res = await fetch(`/api/scnpurch?${direction}=1&current=${current}`);
      const data = await res.json();
      if (data && data.note) {
        applyBundle(data);
      }
    } catch (err) {
      console.error(`Nav ${direction} error:`, err);
    }
  }

  function startModify() {
    if (!state.note || !state.note.scnPurchId) return;
    if (state.isLocked) {
      alert(state.lockReason || "Modification not allowed on this record.");
      return;
    }
    state.mode = "modify";
    updateControlsState();
    cmbDestStore.focus();
  }

  // Keyboard navigation across form controls
  cmbGrnId.addEventListener("change", onGrnSelected);
  cmbGrnId.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      cmbDestStore.focus();
    }
  });

  cmbDestStore.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      cmbCostCntr.focus();
    }
  });

  cmbCostCntr.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      txtPrepared.focus();
    }
  });

  txtPrepared.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      txtRemarks.focus();
    }
  });

  txtRemarks.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const firstAccp = itemsBody.querySelector(".scnpurch-cell-accp");
      if (firstAccp) {
        firstAccp.focus();
        firstAccp.select();
      } else {
        btnSave.focus();
      }
    }
  });

  txtSearchId.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      doSearch();
    }
  });

  // Uppercase transformers
  document.querySelectorAll(".scnpurch-window input.uppercase").forEach((inp) => {
    inp.addEventListener("input", () => {
      inp.value = inp.value.toUpperCase();
    });
  });

  // Toolbar events
  btnNew.addEventListener("click", startNew);
  btnSave.addEventListener("click", doSave);
  btnModify.addEventListener("click", startModify);
  btnDelete.addEventListener("click", doDelete);
  btnSearch.addEventListener("click", doSearch);

  btnFirst.addEventListener("click", () => navigate("first"));
  btnPrev.addEventListener("click", () => navigate("prev"));
  btnNext.addEventListener("click", () => navigate("next"));
  btnLast.addEventListener("click", () => navigate("last"));

  async function printScnPurch() {
    if (!state.note || !state.note.scnPurchId) {
      alert("No Store Credit Note loaded to print.");
      return;
    }
    const PK = window.PrintKit;
    const note = state.note;
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);

    const rowsHtml = (state.lines || []).map((l, i) => `
      <tr>
        <td class="doc-center">${i + 1}</td>
        <td>
          <div class="doc-item-code">${PK.esc(l.itemCode || "")}</div>
          <div class="doc-item-desc">${PK.esc(l.itemName || "")}</div>
        </td>
        <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
        <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
        <td>${PK.esc(l.remarks || "")}</td>
      </tr>
    `).join("");

    const totalQty = (state.lines || []).reduce((acc, l) => acc + (Number(l.qty) || 0), 0);

    const docHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Stores Credit Voucher", title: "STORE CREDIT NOTE (PURCHASE)", subtitle: `SCN #${note.scnPurchId}` })}
        <div class="doc-meta-grid">
          ${PK.partyCard("Vendor / Consignor", {
            name: note.vendorName || (lineVendor && lineVendor.textContent ? lineVendor.textContent.replace(/^Vendor:\s*/i, "").trim() : "") || "-"
          })}
          ${PK.metaCard("Store Credit Metadata", [
            ["SCN No.", note.scnPurchId, true],
            ["SCN Date", PK.fmtDate(note.scnPurchDate || dtpDate.value)],
            ["GRN Ref", note.purchId ? `${note.purchId}${note.grnDate ? " Dt " + PK.fmtDate(note.grnDate) : ""}` : ""],
            ["Supplier DC / Inv", note.dcNo ? `${note.dcNo}${note.dcDate ? " Dt " + PK.fmtDate(note.dcDate) : ""}` : ""]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:32px;">Sl</th>
              <th>Item Code / Description</th>
              <th class="doc-center" style="width:52px;">UOM</th>
              <th class="doc-num" style="width:92px;">Accepted Qty</th>
              <th style="width:160px;">Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="5" class="doc-center">No items in SCN</td></tr>`}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3" class="doc-num">Total Quantity Credited to Store</td>
              <td class="doc-num">${PK.fmtNum(totalQty, 2)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        ${note.remarks ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${PK.esc(note.remarks)}</div></div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Store Keeper", middleLabel: "Received By", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `SCN Purchase - ${note.scnPurchId}`,
      html: docHtml,
      size: "a4",
      orientation: "portrait"
    });
  }

  btnPrint.addEventListener("click", () => {
    printScnPurch();
  });

  function closeWindow() {
    inspEl.hidden = true;
    section.hidden = true;
    state.mode = "view";
  }

  btnClose.addEventListener("click", closeWindow);
  btnX.addEventListener("click", closeWindow);

  // Keyboard shortcuts: End closes (not while typing in a field), Ctrl+S saves. The inspection panel has its own keys.
  section.addEventListener("keydown", (e) => {
    if (!inspEl.hidden) return;
    const t = e.target;
    const inEditable = t.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select, [contenteditable="true"]');
    if (e.key === "End" && !inEditable) {
      e.preventDefault();
      closeWindow();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (!btnSave.disabled) btnSave.click();
    }
  });

  // A header field's error clears as soon as the clerk changes that field.
  const clearHeaderFlag = (e) => { if (!itemsBody.contains(e.target) && !inspEl.contains(e.target)) clearFlag(e.target); };
  section.addEventListener("input", clearHeaderFlag);
  section.addEventListener("change", clearHeaderFlag);

  // ---- Incoming inspection panel (one GRN line; saved with the SCN) ----------
  const inspEl = document.getElementById("scnpurch-insp");
  const inspItem = document.getElementById("scnpurch-insp-item");
  const inspBy = document.getElementById("scnpurch-insp-by");
  const inspByList = document.getElementById("scnpurch-insp-by-list");
  const inspDate = document.getElementById("scnpurch-insp-date");
  const inspN = document.getElementById("scnpurch-insp-n");
  const inspRecd = document.getElementById("scnpurch-insp-recd");
  const inspHead = document.getElementById("scnpurch-insp-thead");
  const inspBody = document.getElementById("scnpurch-insp-body");
  const inspSummary = document.getElementById("scnpurch-insp-summary");
  const inspAdd = document.getElementById("scnpurch-insp-add");
  const inspDel = document.getElementById("scnpurch-insp-del");
  const inspCancel = document.getElementById("scnpurch-insp-cancel");
  const inspDone = document.getElementById("scnpurch-insp-done");
  const insp = { idx: -1, draft: null, editable: false, returnTo: null };
  let inspectors = null;
  let lastInsBy = "";

  function blankCheck(n) {
    return { desc: "", dimens: "", loTol: "", hiTol: "", readings: Array(n).fill("") };
  }

  async function loadInspectors() {
    if (inspectors) return;
    inspectors = [];
    try {
      const res = await fetch("/api/inspection-inde/meta");
      const data = await res.json();
      inspectors = Array.isArray(data.inspectors) ? data.inspectors : [];
    } catch (err) {
      console.error("Inspectors list:", err);
    }
    inspByList.innerHTML = inspectors.map((name) => `<option value="${escapeHtml(name)}"></option>`).join("");
  }

  function paintInsp() {
    const n = insp.draft.sampleCount;
    const ro = insp.editable ? "" : "readonly";
    inspHead.innerHTML = `<tr><th>#</th><th>Check</th><th>Dimension</th><th>Lo Tol</th><th>Hi Tol</th>${
      Array.from({ length: n }, (_, j) => `<th>${j + 1}</th>`).join("")}</tr>`;
    insp.draft.rows.forEach((row) => {
      row.readings = Array.from({ length: n }, (_, j) => (row.readings || [])[j] || "");
    });
    inspBody.innerHTML = insp.draft.rows.length
      ? insp.draft.rows.map((row, r) => `<tr>
          <td>${r + 1}</td>
          <td><input data-r="${r}" data-f="desc" value="${escapeHtml(row.desc)}" maxlength="100" aria-label="Check ${r + 1}" ${ro}></td>
          <td><input data-r="${r}" data-f="dimens" value="${escapeHtml(row.dimens)}" maxlength="30" aria-label="Dimension, check ${r + 1}" ${ro}></td>
          <td><input data-r="${r}" data-f="loTol" value="${escapeHtml(row.loTol)}" maxlength="20" aria-label="Lo Tol, check ${r + 1}" ${ro}></td>
          <td><input data-r="${r}" data-f="hiTol" value="${escapeHtml(row.hiTol)}" maxlength="20" aria-label="Hi Tol, check ${r + 1}" ${ro}></td>
          ${row.readings.map((v, j) => `<td><input data-r="${r}" data-f="s${j}" value="${escapeHtml(v)}" maxlength="20" aria-label="Sample ${j + 1}, check ${r + 1}" ${ro}></td>`).join("")}
        </tr>`).join("")
      : `<tr><td colspan="${5 + n}" class="scnpurch-insp-empty">No checks recorded.</td></tr>`;
    markInsp();
  }

  function markInsp() {
    inspBody.querySelectorAll('input[data-f^="s"]').forEach((input) => {
      const mark = window.InspCheck.readingStatus(insp.draft.rows[input.dataset.r], input.value);
      input.classList.toggle("is-pass", mark === "pass");
      input.classList.toggle("is-fail", mark === "fail");
      if (mark === "fail") input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    });
    const n = insp.draft.sampleCount;
    const sum = window.InspCheck.summarize(insp.draft.rows, n);
    const unchecked = n - sum.checked;
    let text = "No readings yet.";
    if (sum.failed) text = `${sum.failed} of ${n} samples failed`;
    else if (sum.checked) text = `${sum.passed} of ${n} samples within tolerance`;
    if (sum.checked && unchecked) text += `, ${unchecked} not checked`;
    inspSummary.textContent = text;
    inspSummary.dataset.state = sum.failed ? "bad" : (sum.checked ? "ok" : "none");
    return sum;
  }

  async function openInsp(idx) {
    const line = state.lines[idx];
    if (!line) return;
    insp.idx = idx;
    insp.editable = isEditing();
    insp.returnTo = itemsBody.querySelector(`[data-insp="${idx}"]`);
    const n = line.insp ? line.insp.sampleCount : Math.max(1, Math.min(10, Math.round(Number(line.qtyRecd)) || 1));
    insp.draft = line.insp
      ? JSON.parse(JSON.stringify(line.insp))
      : { insBy: lastInsBy, insDate: dtpDate.value || nowIsoDate(), sampleCount: n, rows: [] };
    if (!line.insp && insp.editable) {
      try {
        const res = await fetch(`/api/inspection/item-template?itemId=${Number(line.itemId) || 0}`);
        const data = await res.json();
        if (data && data.exists && Array.isArray(data.template)) {
          insp.draft.rows = data.template.map((t) => ({ ...blankCheck(n), desc: t.desc || "", dimens: t.dimens || "", loTol: t.loTol || "", hiTol: t.hiTol || "" }));
        }
      } catch (err) {
        console.error("Item checks:", err);
      }
      if (!insp.draft.rows.length) insp.draft.rows = [blankCheck(n), blankCheck(n), blankCheck(n)];
    }
    loadInspectors();
    inspItem.textContent = `Row ${idx + 1} · ${line.itemCode || ""} · ${line.itemName || ""}`;
    inspRecd.textContent = `Received ${formatNum(line.qtyRecd)}`;
    clearFlag(inspBy);
    inspBy.value = insp.draft.insBy || "";
    inspDate.value = insp.draft.insDate || "";
    inspN.value = String(insp.draft.sampleCount);
    [inspBy, inspDate, inspN].forEach((el) => { el.disabled = !insp.editable; });
    inspAdd.hidden = inspDel.hidden = inspCancel.hidden = !insp.editable;
    inspDone.textContent = insp.editable ? "Done" : "Close";
    paintInsp();
    inspEl.hidden = false;
    const firstReading = inspBody.querySelector('input[data-f="s0"]');
    (insp.editable ? (inspBy.value ? firstReading || inspBy : inspBy) : inspDone).focus();
  }

  function closeInsp() {
    inspEl.hidden = true;
    const back = itemsBody.querySelector(`[data-insp="${insp.idx}"]`) || insp.returnTo;
    if (back && back.isConnected) back.focus();
  }

  function finishInsp() {
    if (!insp.editable) return closeInsp();
    const idx = insp.idx;
    const line = state.lines[idx];
    const rows = insp.draft.rows.filter((r) => r.desc.trim() || r.dimens.trim() || r.readings.some((v) => String(v).trim()));
    const hasReadings = rows.some((r) => r.readings.some((v) => String(v).trim()));
    insp.draft.insBy = inspBy.value.trim();
    if (hasReadings && !insp.draft.insBy) return flagField(inspBy, "Enter who inspected this item.");
    const sum = window.InspCheck.summarize(rows, insp.draft.sampleCount);
    line.insp = rows.length ? { ...insp.draft, rows, passed: sum.passed, failed: sum.failed } : null;
    if (insp.draft.insBy) lastInsBy = insp.draft.insBy;
    if (line.insp && !sum.failed && sum.passed) {
      line.qtyAccp = line.qtyRecd;
      line.qtyRej = 0;
      const f = Number(line.uomFactor) > 0 ? Number(line.uomFactor) : 1;
      line.qtyToStock = +(line.qtyRecd * f).toFixed(3);
      setRowNote(idx, null);
    } else if (sum.failed) {
      setRowNote(idx, `${sum.failed} sample${sum.failed === 1 ? "" : "s"} failed. Enter the accepted and rejected quantity.`);
    }
    inspEl.hidden = true;
    renderGrid();
    const next = sum.failed
      ? itemsBody.querySelector(`.scnpurch-cell-accp[data-idx="${idx}"]`)
      : itemsBody.querySelector(`.scnpurch-cell-accp[data-idx="${idx + 1}"]`) || btnSave;
    if (next) {
      next.focus();
      if (next.select) next.select();
    }
  }

  itemsBody.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-insp]");
    if (btn) openInsp(Number(btn.dataset.insp));
  });

  inspBody.addEventListener("input", (e) => {
    const input = e.target;
    const row = insp.draft.rows[input.dataset.r];
    if (!row) return;
    const f = input.dataset.f;
    if (f[0] === "s" && f !== "s") row.readings[Number(f.slice(1))] = input.value;
    else row[f] = input.value;
    markInsp();
  });
  inspBy.addEventListener("input", () => { insp.draft.insBy = inspBy.value; clearFlag(inspBy); });
  inspDate.addEventListener("change", () => { insp.draft.insDate = inspDate.value; });
  inspN.addEventListener("change", () => {
    const n = Math.max(1, Math.min(10, Math.round(Number(inspN.value)) || 1));
    inspN.value = String(n);
    insp.draft.sampleCount = n;
    paintInsp();
  });
  inspAdd.addEventListener("click", () => {
    insp.draft.rows.push(blankCheck(insp.draft.sampleCount));
    paintInsp();
    inspBody.querySelector(`input[data-r="${insp.draft.rows.length - 1}"][data-f="desc"]`)?.focus();
  });
  inspDel.addEventListener("click", () => {
    if (insp.draft.rows.length > 1) insp.draft.rows.pop();
    paintInsp();
  });
  inspCancel.addEventListener("click", closeInsp);
  document.getElementById("scnpurch-insp-x").addEventListener("click", closeInsp);
  inspDone.addEventListener("click", finishInsp);

  // Panel keys: Esc closes it (not the window), Ctrl+Enter = Done, Enter moves to the next box, Tab stays inside.
  inspEl.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeInsp();
      return;
    }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      finishInsp();
      return;
    }
    const boxes = [...inspEl.querySelectorAll("input:not([disabled]):not([readonly])")];
    if (e.key === "Enter" && e.target.matches("input")) {
      e.preventDefault();
      e.stopPropagation();
      const at = boxes.indexOf(e.target);
      (boxes[at + 1] || inspDone).focus();
      return;
    }
    if (e.key === "Tab") {
      const all = [...inspEl.querySelectorAll("input:not([disabled]), button:not([hidden])")].filter((el) => el.offsetParent !== null);
      if (!all.length) return;
      if (e.shiftKey && document.activeElement === all[0]) { e.preventDefault(); all[all.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === all[all.length - 1]) { e.preventDefault(); all[0].focus(); }
    }
  });
  inspEl.addEventListener("mousedown", (e) => { if (e.target === inspEl) closeInsp(); });

  // Compact layout (scnpurch-layout.css): Search SCN joins the footer, the quantity note joins the items card.
  // Only with that stylesheet linked, so removing its <link> reverts the layout completely.
  function dockChrome() {
    if (!document.querySelector('link[href*="scnpurch-layout.css"]')) return;
    const bottom = section.querySelector(".scnpurch-bottom-row");
    const toolbar = section.querySelector(".scnpurch-toolbar");
    const search = section.querySelector(".scnpurch-search-box");
    const guide = document.getElementById("scnpurch-unit-guide");
    const wrapper = section.querySelector(".scnpurch-grid-wrapper");
    if (search && toolbar && search.parentElement !== toolbar) toolbar.prepend(search);
    if (guide && wrapper && guide.previousElementSibling !== wrapper) wrapper.after(guide);
    if (bottom && !bottom.querySelector("*")) bottom.hidden = true;
  }
  window.addEventListener("load", dockChrome);

  window.openScnPurchFromGrn = async function (ctx) {
    dockChrome();
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    section.classList.remove("erp-panel-parked");
    section.removeAttribute("aria-hidden");
    section.hidden = false;
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(section);
    if (typeof startNew === "function") await startNew();
    else await loadInitial();
    const grnSel = document.getElementById("scnpurch-grn-id");
    if (ctx && ctx.purchId && grnSel) {
      grnSel.value = String(ctx.purchId);
      grnSel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const dest = document.getElementById("scnpurch-dest-store");
    if (dest) dest.focus();
  };

  window.openScnPurch = function () {
    dockChrome();
    section.hidden = false;
    loadInitial();
  };

  window.closeScnPurch = function () {
    closeWindow();
  };
})();
