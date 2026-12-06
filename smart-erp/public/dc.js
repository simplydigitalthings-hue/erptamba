(() => {
  let mode = "view"; // "view" | "new" | "modify"
  let currentNote = null;
  let lines = [];
  let isSaving = false;
  let meta = {
    customers: [],
    stores: [],
    costCenters: [],
    items: [],
    ids: [],
    nextId: 1,
    nextNo: "1"
  };

  const dom = {
    section: document.getElementById("dc"),
    btnX: document.getElementById("dc-btn-x"),
    btnClose: document.getElementById("dc-btn-close"),
    btnCorres: document.getElementById("dc-btn-corres"),

    // Left Panel
    cust: document.getElementById("dc-cust"),
    cost: document.getElementById("dc-cost"),
    store: document.getElementById("dc-store"),
    transport: document.getElementById("dc-transport"),
    vehicle: document.getElementById("dc-vehicle"),
    from: document.getElementById("dc-from"),
    to: document.getElementById("dc-to"),

    // Right Panel
    no: document.getElementById("dc-no"),
    date: document.getElementById("dc-date"),
    poNo: document.getElementById("dc-po-no"),
    poDate: document.getElementById("dc-po-date"),
    girNo: document.getElementById("dc-gir-no"),
    signed: document.getElementById("dc-signed"),
    rem: document.getElementById("dc-rem"),
    lblOpenPo: document.getElementById("dc-lbl-open-po"),
    btnVat515: document.getElementById("dc-btn-vat515"),
    btnRejections: document.getElementById("dc-btn-rejections"),

    // Grid
    grid: document.getElementById("dc-grid"),
    gridBody: document.getElementById("dc-grid-body"),

    // Footer
    searchInput: document.getElementById("dc-search-input"),
    btnFind: document.getElementById("dc-btn-find"),
    preformat: document.getElementById("dc-preformat"),

    btnNew: document.getElementById("dc-btn-new"),
    btnSave: document.getElementById("dc-btn-save"),
    btnModify: document.getElementById("dc-btn-modify"),
    btnDelete: document.getElementById("dc-btn-delete"),

    btnFirst: document.getElementById("dc-btn-first"),
    btnPrev: document.getElementById("dc-btn-prev"),
    btnNext: document.getElementById("dc-btn-next"),
    btnLast: document.getElementById("dc-btn-last"),
    btnPrint: document.getElementById("dc-btn-print"),
    btnEway: document.getElementById("dc-btn-eway"),
    btnMtc: document.getElementById("dc-btn-mtc"),
    btnPacking: document.getElementById("dc-btn-packing")
  };

  function fmt2(n) {
    const num = Number(n);
    return isNaN(num) ? "0.00" : num.toFixed(2);
  }

  function todayStr() {
    const d = new Date(); // local date: toISOString gives yesterday before 05:30 IST
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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

  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
  }

  function renderStep3Summary() {
    const panel = dom.section ? dom.section.querySelector(".erp-dc-step3-panel") : null;
    if (!panel) return;
    const validLines = (lines || []).filter((l) => String(l.code || "").trim() || String(l.name || "").trim());
    const custLabel = dom.cust?.selectedOptions?.[0]?.textContent?.trim() || "(Not Selected)";
    const storeLabel = dom.store?.selectedOptions?.[0]?.textContent?.trim() || "(Not Selected)";
    const poLabel = dom.poNo?.value ? (dom.poNo.selectedOptions?.[0]?.textContent?.trim() || dom.poNo.value) : "Direct DC (No PO)";
    const totalQty = validLines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
    const rowsHtml = validLines.length
      ? validLines.map((l, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td class="mono">${esc(l.code || "-")}</td>
            <td>${esc(l.name || "-")}</td>
            <td style="text-align:right;" class="mono">${fmt2(l.qty || 0)}</td>
            <td style="text-align:right;" class="mono">${esc(l.stkQty || "0.00")}</td>
            <td style="text-align:right;" class="mono">${esc(l.poBalQty || "0.00")}</td>
          </tr>
        `).join("")
      : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);">No dispatch lines entered yet.</td></tr>`;

    panel.innerHTML = `
      <div class="erp-step3-panel-title">Dispatch Review, Line &amp; Stock Summary</div>
      <div class="erp-dc-step3-meta" style="display:flex;flex-wrap:wrap;gap:14px;font-size:12px;margin:6px 0 8px;">
        <span><strong>Customer:</strong> ${esc(custLabel)}</span>
        <span><strong>Store:</strong> ${esc(storeLabel)}</span>
        <span><strong>PO Ref:</strong> ${esc(poLabel)}</span>
        <span><strong>Total Qty:</strong> <span class="mono">${fmt2(totalQty)}</span></span>
      </div>
      <div style="overflow-x:auto;">
        <table class="erp-dc-step3-table" style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr>
              <th style="text-align:left;padding:4px 6px;">Sl</th>
              <th style="text-align:left;padding:4px 6px;">Item Code</th>
              <th style="text-align:left;padding:4px 6px;">Particulars</th>
              <th style="text-align:right;padding:4px 6px;">Dispatch Qty</th>
              <th style="text-align:right;padding:4px 6px;">Stk.Qty</th>
              <th style="text-align:right;padding:4px 6px;">PO Bal.Qty</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <p class="erp-step3-panel-desc" style="margin-top:8px;">Verify consignee, stock balances, and dispatch quantities above. Use <strong>Save</strong> to record the challan, or open <strong>More Actions</strong> for PDF, E-Way Bill, MTC 3.1, and Packing Slip.</p>
    `;
  }

  function setMode(newMode) {
    mode = newMode;
    if (dom.section) {
      dom.section.dataset.docMode = mode;
      if (typeof dom.section._erpSyncStatus === "function") dom.section._erpSyncStatus();
    }
    const isEdit = (mode === "new" || mode === "modify");

    dom.cust.disabled = !isEdit;
    dom.cost.disabled = !isEdit;
    dom.store.disabled = !isEdit;
    dom.transport.readOnly = !isEdit;
    dom.vehicle.readOnly = !isEdit;
    dom.from.readOnly = !isEdit;
    dom.to.readOnly = !isEdit;

    dom.no.readOnly = !isEdit;
    dom.date.disabled = !isEdit;
    dom.poNo.disabled = !isEdit;
    dom.poDate.disabled = !isEdit;
    dom.girNo.readOnly = !isEdit;
    dom.signed.disabled = !isEdit;
    dom.rem.readOnly = !isEdit;

    dom.btnNew.disabled = isEdit;
    dom.btnSave.disabled = !isEdit;
    dom.btnModify.disabled = isEdit || !currentNote;
    dom.btnDelete.disabled = isEdit || !currentNote;

    dom.btnFirst.disabled = isEdit || meta.ids.length === 0;
    dom.btnPrev.disabled = isEdit || meta.ids.length === 0;
    dom.btnNext.disabled = isEdit || meta.ids.length === 0;
    dom.btnLast.disabled = isEdit || meta.ids.length === 0;
    dom.btnFind.disabled = isEdit;
    dom.searchInput.disabled = isEdit;
    const addLineBtn = document.getElementById("dc-btn-add-line");
    if (addLineBtn) addLineBtn.disabled = !isEdit;

    renderGrid();
  }

  function populateDropdowns() {
    // Customers
    dom.cust.innerHTML = '<option value="">-- Select Customer --</option>';
    for (const c of meta.customers) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      dom.cust.appendChild(opt);
    }

    // Cost Centers
    dom.cost.innerHTML = '<option value="">-- Select Cost Center --</option>';
    for (const cc of meta.costCenters) {
      const opt = document.createElement("option");
      opt.value = cc.id;
      opt.textContent = cc.name;
      dom.cost.appendChild(opt);
    }

    // Stores
    dom.store.innerHTML = '<option value="">-- Select Store --</option>';
    for (const s of meta.stores) {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.name;
      dom.store.appendChild(opt);
    }
  }

  async function loadCustomerPOs(custId) {
    dom.poNo.innerHTML = '<option value="">-- Select Customer PO --</option>';
    dom.lblOpenPo.textContent = "";
    if (!custId) return;

    try {
      const data = await apiGet(`/api/dc/customer-pos?custId=${custId}`);
      if (data.addr && mode === "new") {
        dom.to.value = data.addr;
      }
      if (Array.isArray(data.pos)) {
        for (const p of data.pos) {
          const opt = document.createElement("option");
          opt.value = p.poNo;
          opt.textContent = `${p.poNo} (${p.poDate || "-"})`;
          opt.dataset.poDate = p.poDate || "";
          opt.dataset.costCntrId = p.costCntrId || "";
          opt.dataset.isOpenPo = p.isOpenPo ? "1" : "0";
          dom.poNo.appendChild(opt);
        }
      }
    } catch (e) {
      console.error("loadCustomerPOs error:", e);
    }
  }

  async function loadPOItems(poNo) {
    const custId = Number(dom.cust.value || 0);
    const storeId = Number(dom.store.value || 0);
    if (!custId || !poNo) return;

    try {
      const data = await apiGet(`/api/dc/po-items?custId=${custId}&poNo=${encodeURIComponent(poNo)}&storeId=${storeId}`);
      if (Array.isArray(data.items) && data.items.length > 0) {
        lines = data.items.map((it, idx) => ({
          slno: idx + 1,
          itemId: it.itemId,
          code: it.code,
          name: it.name,
          qty: it.qty,
          remarks: "",
          stkQty: it.stkQty || "0.00",
          poBalQty: it.poBalQty || "0.00"
        }));
        renderGrid();
      }
    } catch (e) {
      console.error("loadPOItems error:", e);
    }
  }

  function renderGrid() {
    dom.gridBody.innerHTML = "";
    const isEdit = (mode === "new" || mode === "modify");

    if (lines.length === 0 && isEdit) {
      lines.push({
        slno: 1,
        itemId: 0,
        code: "",
        name: "",
        qty: "",
        remarks: "",
        stkQty: "0.00",
        poBalQty: "0.00"
      });
    }

    lines.forEach((line, index) => {
      line.slno = index + 1;
      const tr = document.createElement("tr");

      // Col 1: SlNo
      const tdSl = document.createElement("td");
      tdSl.style.textAlign = "center";
      tdSl.style.whiteSpace = "nowrap";
      if (isEdit) {
        tdSl.innerHTML = `<span style="margin-right:4px;">${line.slno}</span><button type="button" class="dc-row-del" title="Delete row" style="cursor:pointer;color:#c00;border:none;background:none;font-weight:bold;font-size:12px;">×</button>`;
        const delBtn = tdSl.querySelector(".dc-row-del");
        delBtn.addEventListener("click", () => {
          if (lines.length <= 1) {
            lines[0] = { slno: 1, itemId: 0, code: "", name: "", qty: "", remarks: "", stkQty: "0.00", poBalQty: "0.00" };
          } else {
            lines.splice(index, 1);
          }
          renderGrid();
        });
      } else {
        tdSl.textContent = line.slno;
      }
      tr.appendChild(tdSl);

      // Col 2: Item Code / Part No.
      const tdCode = document.createElement("td");
      if (isEdit) {
        const inpCode = document.createElement("input");
        inpCode.type = "text";
        inpCode.value = line.code || "";
        inpCode.setAttribute("list", "dc-items-list");
        inpCode.dataset.field = "code";

        const updateItem = async () => {
          const val = inpCode.value.trim();
          line.code = val;
          const matched = meta.items.find((it) => it.code.toUpperCase() === val.toUpperCase());
          if (matched) {
            line.itemId = matched.id;
            line.name = matched.name;
            const nameTd = tr.querySelector('[data-field="name"]');
            if (nameTd) nameTd.textContent = line.name;

            // Query stock & po bal
            const storeId = Number(dom.store.value || 0);
            const custId = Number(dom.cust.value || 0);
            const poNo = dom.poNo.value.trim();
            try {
              const st = await apiGet(`/api/dc/item-stock?itemId=${matched.id}&storeId=${storeId}&poNo=${encodeURIComponent(poNo)}&custId=${custId}`);
              line.stkQty = st.stkQty || "0.00";
              line.poBalQty = st.poBalQty || "0.00";
              const stkTd = tr.querySelector('[data-field="stkQty"]');
              const poBalTd = tr.querySelector('[data-field="poBalQty"]');
              if (stkTd) stkTd.textContent = line.stkQty;
              if (poBalTd) poBalTd.textContent = line.poBalQty;
            } catch (e) {
              console.error("item-stock error:", e);
            }
          } else {
            line.itemId = 0;
            line.name = "";
            line.stkQty = "0.00";
            line.poBalQty = "0.00";
            tr.querySelector('[data-field="name"]').textContent = "";
            tr.querySelector('[data-field="stkQty"]').textContent = "0.00";
            tr.querySelector('[data-field="poBalQty"]').textContent = "0.00";
          }
        };

        inpCode.addEventListener("change", updateItem);
        inpCode.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            updateItem().then(() => {
              const inpQty = tr.querySelector('[data-field="qty"]');
              if (inpQty) inpQty.focus();
            });
          } else if (e.key === "F5") {
            e.preventDefault();
            if (window.openItem) window.openItem();
          } else if (e.key === "F11") {
            e.preventDefault();
            if (window.openMfgPO) window.openMfgPO();
          }
        });
        tdCode.appendChild(inpCode);
      } else {
        tdCode.textContent = line.code || "";
      }
      tr.appendChild(tdCode);

      // Col 3: Particulars
      const tdName = document.createElement("td");
      tdName.dataset.field = "name";
      tdName.textContent = line.name || "";
      tr.appendChild(tdName);

      // Col 4: Qty
      const tdQty = document.createElement("td");
      if (isEdit) {
        const inpQty = document.createElement("input");
        inpQty.type = "text";
        inpQty.value = line.qty || "";
        inpQty.style.textAlign = "right";
        inpQty.dataset.field = "qty";
        inpQty.addEventListener("input", () => {
          line.qty = inpQty.value;
          renderStep3Summary();
        });
        inpQty.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const inpRem = tr.querySelector('[data-field="remarks"]');
            if (inpRem) inpRem.focus();
          }
        });
        tdQty.appendChild(inpQty);
      } else {
        tdQty.style.textAlign = "right";
        tdQty.textContent = line.qty || "";
      }
      tr.appendChild(tdQty);

      // Col 5: Remarks
      const tdRem = document.createElement("td");
      if (isEdit) {
        const inpRem = document.createElement("input");
        inpRem.type = "text";
        inpRem.value = line.remarks || "";
        inpRem.dataset.field = "remarks";
        inpRem.addEventListener("input", () => {
          line.remarks = inpRem.value;
        });
        inpRem.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (index === lines.length - 1) {
              lines.push({
                slno: lines.length + 1,
                itemId: 0,
                code: "",
                name: "",
                qty: "",
                remarks: "",
                stkQty: "0.00",
                poBalQty: "0.00"
              });
              renderGrid();
              const newRow = dom.gridBody.rows[index + 1];
              if (newRow) {
                const nextCode = newRow.querySelector('[data-field="code"]');
                if (nextCode) nextCode.focus();
              }
            } else {
              const nextRow = dom.gridBody.rows[index + 1];
              if (nextRow) {
                const nextCode = nextRow.querySelector('[data-field="code"]');
                if (nextCode) nextCode.focus();
              }
            }
          }
        });
        tdRem.appendChild(inpRem);
      } else {
        tdRem.textContent = line.remarks || "";
      }
      tr.appendChild(tdRem);

      // Col 6: Stk.Qty
      const tdStk = document.createElement("td");
      tdStk.style.textAlign = "right";
      tdStk.dataset.field = "stkQty";
      tdStk.textContent = line.stkQty || "0.00";
      tr.appendChild(tdStk);

      // Col 7: PO Bal.Qty
      const tdPoBal = document.createElement("td");
      tdPoBal.style.textAlign = "right";
      tdPoBal.dataset.field = "poBalQty";
      tdPoBal.textContent = line.poBalQty || "0.00";
      tr.appendChild(tdPoBal);

      dom.gridBody.appendChild(tr);
    });

    // Add datalist for items
    let itemsDatalist = document.getElementById("dc-items-list");
    if (!itemsDatalist) {
      itemsDatalist = document.createElement("datalist");
      itemsDatalist.id = "dc-items-list";
      document.body.appendChild(itemsDatalist);
    }
    itemsDatalist.innerHTML = "";
    for (const it of meta.items) {
      const opt = document.createElement("option");
      opt.value = it.code;
      opt.label = `${it.code} - ${it.name}`;
      itemsDatalist.appendChild(opt);
    }
    renderStep3Summary();
  }

  function renderNote(note) {
    clearAllFlags();
    currentNote = note;
    if (!note) {
      dom.cust.value = "";
      dom.cost.value = "";
      dom.store.value = "";
      dom.transport.value = "";
      dom.vehicle.value = "";
      dom.from.value = "";
      dom.to.value = "";

      dom.no.value = "";
      dom.date.value = todayStr();
      dom.poNo.innerHTML = '<option value="">-- Select Customer PO --</option>';
      dom.poDate.value = todayStr();
      dom.girNo.value = "";
      dom.signed.checked = false;
      dom.rem.value = "";
      dom.lblOpenPo.textContent = "";

      lines = [];
      setMode("view");
      updateCorresButton(0, 0);
      const badge = document.querySelector("#dc-status-badge");
      if (badge) badge.style.display = "none";
      return;
    }

    dom.cust.value = note.custId || "";
    dom.cost.value = note.costCntrId || "";
    dom.store.value = note.storeId || "";
    dom.transport.value = note.transport || "";
    dom.vehicle.value = note.vehicleNo || "";
    dom.from.value = note.transFrom || "";
    dom.to.value = note.transTo || "";

    dom.no.value = note.dcNo || "";
    dom.date.value = note.dcDate || todayStr();

    // Populate POs
    loadCustomerPOs(note.custId).then(() => {
      if (note.poNo && ![...dom.poNo.options].some((o) => o.value === note.poNo)) {
        const opt = new Option(`${note.poNo} (${note.poDate || "-"})`, note.poNo);
        opt.dataset.poDate = note.poDate || "";
        dom.poNo.appendChild(opt);
      }
      dom.poNo.value = note.poNo || "";
    });

    dom.poDate.value = note.poDate || todayStr();
    dom.girNo.value = note.girNo || "";
    dom.signed.checked = note.dcSigned === true;
    dom.rem.value = note.remark || "";

    lines = (note.lines || []).map((l, idx) => ({
      slno: idx + 1,
      itemId: l.itemId || 0,
      code: l.code || "",
      name: l.name || "",
      qty: String(l.qty ?? ""),
      remarks: l.remarks || "",
      stkQty: String(l.stkQty ?? "0.00"),
      poBalQty: String(l.poBalQty ?? "0.00")
    }));

    setMode("view");
    updateCorresCount(note.dcNo);

    const badge = document.querySelector("#dc-status-badge");
    if (badge) {
      badge.style.display = "inline-flex";
      const isInvoiced = note.statusc === true || (note.invNo && note.invNo !== "0" && note.invNo !== "");
      if (isInvoiced) {
        badge.className = "order-status-pill status-closed";
        badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Invoiced' + (note.invNo ? ' (' + note.invNo + ')' : '') + '</span>';
      } else {
        badge.className = "order-status-pill status-open";
        badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Pending Invoicing</span>';
      }
    }
  }

  async function updateCorresCount(dcNo) {
    if (!dcNo) {
      updateCorresButton(0, 0);
      return;
    }
    try {
      const data = await apiGet(`/api/corres/count?for=${encodeURIComponent("DC")}&ref=${encodeURIComponent(dcNo)}`);
      updateCorresButton(data.current || 0, data.total || 0);
    } catch {
      updateCorresButton(0, 0);
    }
  }

  function updateCorresButton(curr, tot) {
    dom.btnCorres.textContent = `Correspondences (${curr} / ${tot})`;
  }

  async function fetchBundle(targetId, isNew = false, dcNoParam = "") {
    if (dom.section && isNew) dom.section.dataset.openingNew = "1";
    try {
      let url = "/api/dc";
      if (isNew) {
        url += "?new=1";
      } else if (targetId) {
        url += `?id=${targetId}`;
      } else if (dcNoParam) {
        url += `?dcNo=${encodeURIComponent(dcNoParam)}`;
      }

      const data = await apiGet(url);
      if (data.error) {
        alert(data.error);
        return null;
      }

      meta.customers = data.customers || [];
      meta.stores = data.stores || [];
      meta.costCenters = data.costCenters || [];
      meta.items = data.items || [];
      meta.ids = data.ids || [];
      meta.nextId = data.nextId;
      meta.nextNo = data.nextNo;

      populateDropdowns();

      if (!isNew && !data.note && meta.ids.length === 0) {
        isNew = true;
      }

      if (isNew) {
        clearAllFlags();
        currentNote = null;
        dom.cust.value = "";
        if (meta.costCenters.length > 0) dom.cost.value = meta.costCenters[0].id;
        if (meta.stores.length > 0) dom.store.value = meta.stores[0].id;
        dom.transport.value = "";
        dom.vehicle.value = "";
        dom.from.value = "";
        dom.to.value = "";

        dom.no.value = meta.nextNo || "1";
        dom.date.value = todayStr();
        dom.poNo.innerHTML = '<option value="">-- Select Customer PO --</option>';
        dom.poDate.value = todayStr();
        dom.girNo.value = "";
        dom.signed.checked = false;
        dom.rem.value = "";
        dom.lblOpenPo.textContent = "";

        lines = [{
          slno: 1,
          itemId: 0,
          code: "",
          name: "",
          qty: "",
          remarks: "",
          stkQty: "0.00",
          poBalQty: "0.00"
        }];

        setMode("new");
        updateCorresButton(0, 0);
        const badge = document.querySelector("#dc-status-badge"); // the last DC's "Invoiced" badge stayed up on a new DC
        if (badge) badge.style.display = "none";
        dom.cust.focus();
      } else {
        renderNote(data.note);
      }

      return data;
    } finally {
      if (dom.section) delete dom.section.dataset.openingNew;
    }
  }

  // Event Listeners
  dom.cust.addEventListener("change", () => {
    const custId = Number(dom.cust.value || 0);
    loadCustomerPOs(custId);
  });

  dom.poNo.addEventListener("change", () => {
    const selectedOpt = dom.poNo.selectedOptions[0];
    if (selectedOpt && selectedOpt.value) {
      if (selectedOpt.dataset.poDate) dom.poDate.value = selectedOpt.dataset.poDate;
      if (selectedOpt.dataset.costCntrId) dom.cost.value = selectedOpt.dataset.costCntrId;
      if (selectedOpt.dataset.isOpenPo === "1") {
        dom.lblOpenPo.textContent = "This is an Open PO.";
      } else {
        dom.lblOpenPo.textContent = "";
      }
      loadPOItems(selectedOpt.value);
    } else {
      dom.lblOpenPo.textContent = "";
    }
  });

  // Enter progression
  dom.cust.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.cost.focus();
    }
  });

  dom.cost.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.store.focus();
    }
  });

  dom.store.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.transport.focus();
    }
  });

  dom.transport.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.vehicle.focus();
    }
  });

  dom.vehicle.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.from.focus();
    }
  });

  dom.from.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.to.focus();
    }
  });

  dom.to.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.no.focus();
    }
  });

  dom.no.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.poNo.focus();
    }
  });

  dom.poNo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.girNo.focus();
    }
  });

  dom.girNo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.rem.focus();
    }
  });

  dom.rem.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const firstRowInput = dom.gridBody.querySelector('[data-field="code"]');
      if (firstRowInput) firstRowInput.focus();
    }
  });

  dom.searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.btnFind.click();
    }
  });

  // Toolbar Actions
  dom.btnNew.addEventListener("click", async () => {
    await fetchBundle(0, true);
  });

  // Entry errors: header ones inside the field label, item ones on the row (dc-layout.css), never as a pop-up.
  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    const noteId = el.getAttribute("aria-describedby");
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    if (noteId) document.getElementById(noteId)?.remove();
    const row = el.closest("tr.dc-row-bad");
    if (row && !row.querySelector('[aria-invalid="true"]')) row.classList.remove("dc-row-bad");
  }

  function flagField(el, message) {
    clearFlag(el);
    const note = document.createElement("span");
    note.className = "dc-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    (dom.section.querySelector(`label[for="${el.id}"]`) || el.parentElement).appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
    return el;
  }

  function flagRow(idx, field, message) {
    const row = dom.gridBody.rows[idx];
    if (!row) return null;
    const note = document.createElement("div");
    note.className = "dc-row-msg";
    note.id = `dc-row-${idx}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    row.classList.add("dc-row-bad");
    row.children[2].appendChild(note);
    const input = row.querySelector(`[data-field="${field}"]`);
    if (input) {
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", note.id);
    }
    return input;
  }

  function clearAllFlags() {
    dom.section.querySelectorAll('[aria-invalid="true"]').forEach(clearFlag);
    dom.gridBody.querySelectorAll(".dc-row-msg").forEach((n) => n.remove());
    dom.gridBody.querySelectorAll("tr.dc-row-bad").forEach((tr) => tr.classList.remove("dc-row-bad"));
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
    const storeId = Number(dom.store.value || 0);
    const dcNo = dom.no.value.trim();
    const costCntrId = Number(dom.cost.value || 0);
    const filteredLines = lines.filter((l) => l.code.trim() !== "");
    const isOpen = dom.lblOpenPo.textContent.includes("Open PO");

    const problems = []; // focus targets, in screen order
    if (!custId) problems.push(flagField(dom.cust, "Choose the customer."));
    if (!costCntrId) problems.push(flagField(dom.cost, "Choose the cost center."));
    if (!storeId) problems.push(flagField(dom.store, "Choose the store the goods leave from."));
    if (!dcNo) problems.push(flagField(dom.no, "Enter the DC number."));
    if (dom.poNo.options.length > 1 && !dom.poNo.value) problems.push(flagField(dom.poNo, "Choose the customer PO."));
    if (filteredLines.length === 0) {
      problems.push(flagRow(0, "code", "Add at least one item: type its code or pick a customer PO."));
    }
    lines.forEach((l, idx) => {
      if (!l.code.trim()) return;
      const sl = idx + 1;
      const qty = Number(l.qty || 0);
      const poBal = Number(l.poBalQty || 0);
      if (!l.itemId && !meta.items.some((it) => it.code.toUpperCase() === l.code.trim().toUpperCase())) {
        problems.push(flagRow(idx, "code", `Row ${sl}: part no. ${l.code.trim()} is not in the Item Master (F5 to add it).`));
      } else if (!(qty > 0) || !Number.isFinite(qty)) {
        problems.push(flagRow(idx, "qty", `Row ${sl}: enter the quantity sent (more than 0).`));
      } else if (dom.poNo.value && !isOpen && poBal > 0 && qty > poBal) {
        problems.push(flagRow(idx, "qty", `Row ${sl}: quantity is more than the PO balance of ${poBal}.`));
      }
    });
    if (problems.length) {
      dom.btnSave.dataset.problems = String(problems.length);
      problems.find(Boolean)?.focus();
      return;
    }

    const confirmMsg = (mode === "new") ? "Are You Sure To Save ?" : "Are You Sure To Modify ?";
    const okSave = typeof window.erpConfirm === "function"
      ? await window.erpConfirm({ title: "Save Delivery Challan", message: confirmMsg, confirmLabel: "Save" })
      : confirm(confirmMsg);
    if (!okSave) return;

    const payload = {
      isNew: (mode === "new"),
      dcInvId: currentNote ? currentNote.id : 0,
      custId,
      storeId,
      costCntrId,
      dcNo,
      dcDate: dom.date.value,
      poNo: dom.poNo.value.trim(),
      poDate: dom.poDate.value,
      girNo: dom.girNo.value.trim(),
      transport: dom.transport.value.trim(),
      vehicleNo: dom.vehicle.value.trim(),
      transFrom: dom.from.value.trim(),
      transTo: dom.to.value.trim(),
      dcSigned: dom.signed.checked,
      remark: dom.rem.value.trim(),
      lines: filteredLines
    };

    const res = await apiPost("/api/dc/save", payload);
    if (res.error) {
      alert(res.error);
      return;
    }

    meta.ids = res.ids || [];
    renderNote(res.note);
    if (res.message && !window._erpSuppressSaveAlert) {
      if (typeof window.showToast === "function") window.showToast(res.message, "success");
      else alert(res.message);
    }
    } finally {
      isSaving = false;
    }
  });

  dom.btnModify.addEventListener("click", () => {
    if (!currentNote) {
      alert("No record to modify.");
      return;
    }
    setMode("modify");
    dom.rem.focus();
  });

  dom.btnDelete.addEventListener("click", async () => {
    if (!currentNote) return;
    if (!confirm("Are You Sure To Delete")) return;

    const res = await apiPost("/api/dc/delete", { dcInvId: currentNote.id });
    if (res.error) {
      alert(res.error);
      return;
    }

    meta.ids = res.ids || [];
    renderNote(res.note);
    if (res.message && !window._erpSuppressSaveAlert) {
      if (typeof window.showToast === "function") window.showToast(res.message, "success");
      else alert(res.message);
    }
  });

  // Navigation
  function getCurrentIndex() {
    if (!currentNote) return -1;
    return meta.ids.indexOf(currentNote.id);
  }

  dom.btnFirst.addEventListener("click", async () => {
    if (meta.ids.length === 0) return;
    await fetchBundle(meta.ids[0]);
  });

  dom.btnPrev.addEventListener("click", async () => {
    const idx = getCurrentIndex();
    if (idx > 0) {
      await fetchBundle(meta.ids[idx - 1]);
    } else if (meta.ids.length > 0) {
      await fetchBundle(meta.ids[0]);
    }
  });

  dom.btnNext.addEventListener("click", async () => {
    const idx = getCurrentIndex();
    if (idx >= 0 && idx < meta.ids.length - 1) {
      await fetchBundle(meta.ids[idx + 1]);
    } else if (meta.ids.length > 0) {
      await fetchBundle(meta.ids[meta.ids.length - 1]);
    }
  });

  dom.btnLast.addEventListener("click", async () => {
    if (meta.ids.length === 0) return;
    await fetchBundle(meta.ids[meta.ids.length - 1]);
  });

  // Find
  dom.btnFind.addEventListener("click", async () => {
    const dcNo = dom.searchInput.value.trim();
    if (!dcNo) {
      alert("Please enter a DC Number to find.");
      return;
    }
    await fetchBundle(0, false, dcNo);
  });

  document.getElementById("dc-btn-add-line")?.addEventListener("click", () => {
    if (mode !== "new" && mode !== "modify") return;
    lines.push({
      slno: lines.length + 1,
      itemId: 0,
      code: "",
      name: "",
      qty: "",
      remarks: "",
      stkQty: "0.00",
      poBalQty: "0.00"
    });
    renderGrid();
    const newRow = dom.gridBody.rows[lines.length - 1];
    const nextCode = newRow && newRow.querySelector('[data-field="code"]');
    if (nextCode) nextCode.focus();
  });

  // Correspondences & Print & Close
  dom.btnCorres.addEventListener("click", () => {
    if (window.openCorres) {
      window.openCorres("DC", dom.no.value || "DC");
    } else {
      alert("Correspondences module");
    }
  });

  async function printDc() {
    if (!currentNote || !currentNote.dcNo) {
      alert("No Delivery Challan loaded to print.");
      return;
    }
    const PK = window.PrintKit;
    const note = currentNote;
    const cust = (meta.customers || []).find((c) => Number(c.id) === Number(note.custId)) || {};
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);
    const dcFullNo = `${(dom.prefix?.value || "")} ${note.dcNo}`.trim();

    const rowsHtml = (lines || []).filter(l => l.code || l.name).map((l, i) => `
      <tr>
        <td class="doc-center">${i + 1}</td>
        <td>
          <div class="doc-item-code">${PK.esc(l.code || "")}</div>
          <div class="doc-item-desc">${PK.esc(l.name || "")}</div>
        </td>
        <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
        <td>${PK.esc(l.remarks || "")}</td>
      </tr>
    `).join("");

    const totalQty = (lines || []).reduce((acc, l) => acc + (Number(l.qty) || 0), 0);

    const docHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Rule 55 GST Dispatch Challan", title: "DELIVERY CHALLAN", subtitle: dcFullNo, copyLabel: "ORIGINAL FOR RECIPIENT" })}
        <div class="doc-meta-grid">
          ${PK.partyCard("Consignee / Customer", {
            name: cust.name || dom.cust?.selectedOptions?.[0]?.textContent?.trim() || "-",
            address: cust.address || cust.addr || "",
            gstin: cust.gstin || ""
          })}
          ${PK.metaCard("Dispatch & Transport", [
            ["D.C. No.", dcFullNo, true],
            ["D.C. Date", PK.fmtDate(note.dcDate)],
            ["Customer PO", note.poNo ? `${note.poNo}${note.poDate ? " Dt " + PK.fmtDate(note.poDate) : ""}` : ""],
            ["Mode / Carrier", note.transport || note.carrier || ""],
            ["Vehicle No.", note.vehicleNo || note.vehNo || ""],
            ["Challan Type", note.dcType || ""]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:36px;">Sl</th>
              <th>Item Code / Specification</th>
              <th class="doc-num" style="width:96px;">Dispatch Qty</th>
              <th style="width:170px;">Remarks / Heat / Batch</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="4" class="doc-center">No items in delivery challan</td></tr>`}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="2" class="doc-num">Total Quantity Dispatched</td>
              <td class="doc-num">${PK.fmtNum(totalQty, 2)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        ${(note.remark || note.remarks) ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Dispatch Remarks</div><div class="doc-terms-list">${PK.esc(note.remark || note.remarks)}</div></div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Prepared By", middleLabel: "Receiver's Signature", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Delivery Challan - ${dcFullNo}`,
      html: docHtml,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "ORIGINAL FOR RECIPIENT"
    });
  }

  dom.btnPrint.addEventListener("click", () => {
    printDc();
  });

  if (dom.btnEway) {
    dom.btnEway.addEventListener("click", () => {
      if (!currentNote || !currentNote.dcNo) {
        alert("Please select or save a Delivery Challan first.");
        return;
      }
      if (window.openGstPortalModal) {
        window.openGstPortalModal({
          docType: "dc",
          docNo: currentNote.dcNo,
          docDate: currentNote.dcDate,
          custName: currentNote.custName,
          custGstin: currentNote.custGstin,
          posState: currentNote.custState,
          taxableAmt: currentNote.totVal,
          totVal: currentNote.totVal,
          vehicleNo: currentNote.vehicleNo,
          transporter: currentNote.transport
        });
      }
    });
  }

  if (dom.btnMtc) {
    dom.btnMtc.addEventListener("click", () => {
      if (!currentNote || !currentNote.dcNo) {
        alert("Please select or save a Delivery Challan first.");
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
      if (!currentNote || !currentNote.dcNo) {
        alert("Please select or save a Delivery Challan first.");
        return;
      }
      const firstLine = lines && lines.length > 0 ? lines[0] : {};
      const custName = currentNote.custName || dom.cust?.selectedOptions?.[0]?.textContent?.trim() || "";
      const prefill = {
        refDocType: "DC",
        refDocNo: currentNote.dcNo,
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

  window.getDcContext = function () {
    return {
      custId: Number(dom.cust?.value || 0),
      dcInvId: currentNote ? Number(currentNote.id) : 0,
      dcNo: currentNote ? (currentNote.dcNo || dom.no?.value || "") : (dom.no?.value || ""),
      dcDate: dom.date?.value || ""
    };
  };

  dom.btnClose.addEventListener("click", () => {
    window.closeDC();
  });

  dom.btnX.addEventListener("click", () => {
    window.closeDC();
  });

  window.openDcFromMfgPo = async function (ctx) {
    dockChrome();
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    dom.section.classList.remove("erp-panel-parked");
    dom.section.removeAttribute("aria-hidden");
    dom.section.hidden = false;
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(dom.section);
    await fetchBundle(0, true);
    if (!ctx) return;
    if (ctx.custId && dom.cust) {
      dom.cust.value = String(ctx.custId);
      await loadCustomerPOs(ctx.custId);
    }
    if (ctx.costCntrId && dom.cost) {
      dom.cost.value = String(ctx.costCntrId);
    }
    if (ctx.poNo && dom.poNo) {
      const opt = Array.from(dom.poNo.options).find(
        (o) => o.value === ctx.poNo || o.textContent.includes(ctx.poNo)
      );
      if (opt) {
        dom.poNo.value = opt.value;
        if (opt.dataset.poDate) dom.poDate.value = opt.dataset.poDate;
        if (opt.dataset.costCntrId) dom.cost.value = opt.dataset.costCntrId;
        dom.lblOpenPo.textContent = opt.dataset.isOpenPo === "1" ? "This is an Open PO." : "";
        await loadPOItems(opt.value);
      }
    }
    renderStep3Summary();
  };

  // Compact layout (dc-layout.css): wizard-shell's "More Actions" menu gives Find back to the search box and sits
  // next to Save instead of at the far left. Only with that stylesheet linked, so removing its <link> reverts it.
  function dockChrome() {
    if (!document.querySelector('link[href*="dc-layout.css"]')) return;
    const title = dom.section.querySelector(".dc-titlebar");
    const bar = dom.section.querySelector(".dc-card > .erp-wizard-bar");
    if (title && bar) title.insertBefore(bar, title.lastElementChild);
    if (dom.btnFind.parentElement !== dom.searchInput.parentElement) {
      dom.btnFind.classList.remove("erp-more-menu-item");
      dom.btnFind.removeAttribute("role");
      dom.searchInput.after(dom.btnFind);
    }
    const more = dom.section.querySelector(".dc-footer > .erp-more-actions-wrap");
    if (more) dom.btnSave.after(more);
  }
  window.addEventListener("load", dockChrome);

  // Global methods
  window.openDC = async function (isNew = false) {
    dockChrome();
    dom.section.hidden = false;
    await fetchBundle(0, Boolean(isNew));
    if (!isNew && !currentNote && mode !== "new") {
      await fetchBundle(0, true);
    }
  };

  window.closeDC = function () {
    dom.section.hidden = true;
  };
})();
