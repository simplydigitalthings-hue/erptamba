(() => {
  let mode = "view"; // "view" | "new" | "edit"
  let currentNote = null;
  let lines = [];
  let meta = {
    customers: [],
    stores: [],
    costCenters: [],
    items: [],
    nextId: 1,
    activeId: 0,
    nav: {}
  };
  let isLocked = false;

  const dom = {
    section: document.getElementById("labour-dc-in"),
    btnX: document.getElementById("dcin-btn-x"),
    btnClose: document.getElementById("dcin-btn-close"),
    btnCorres: document.getElementById("dcin-btn-corres"),

    cust: document.getElementById("dcin-cust"),
    store: document.getElementById("dcin-store"),
    costcntr: document.getElementById("dcin-costcntr"),
    transport: document.getElementById("dcin-transport"),
    vehicleno: document.getElementById("dcin-vehicleno"),
    transfrom: document.getElementById("dcin-transfrom"),
    transto: document.getElementById("dcin-transto"),

    dcno: document.getElementById("dcin-dcno"),
    dcdate: document.getElementById("dcin-dcdate"),
    pono: document.getElementById("dcin-pono"),
    podate: document.getElementById("dcin-podate"),
    lblOpenPO: document.getElementById("dcin-lbl-openpo"),
    lblPOCancl: document.getElementById("dcin-lbl-pcancl"),
    rem: document.getElementById("dcin-rem"),

    lineItemIn: document.getElementById("dcin-line-item-in"),
    lineQtyIn: document.getElementById("dcin-line-qtyin"),
    lineItemOut: document.getElementById("dcin-line-item-out"),
    lineQtyOut: document.getElementById("dcin-line-qtyout"),
    lineRem: document.getElementById("dcin-line-rem"),
    btnAddLine: document.getElementById("dcin-btn-add-line"),
    btnClearLine: document.getElementById("dcin-btn-clear-line"),

    tbody: document.getElementById("dcin-tbody"),
    lblItemGuide: document.getElementById("dcin-lbl-item-guide"),
    statusBadge: document.getElementById("dcin-status-badge"),

    searchNo: document.getElementById("dcin-search-no"),
    btnFind: document.getElementById("dcin-btn-find"),

    btnNew: document.getElementById("dcin-btn-new"),
    btnSave: document.getElementById("dcin-btn-save"),
    btnModify: document.getElementById("dcin-btn-modify"),
    btnDelete: document.getElementById("dcin-btn-delete"),
    btnFirst: document.getElementById("dcin-btn-first"),
    btnPrev: document.getElementById("dcin-btn-prev"),
    btnNext: document.getElementById("dcin-btn-next"),
    btnLast: document.getElementById("dcin-btn-last"),
    btnPrint: document.getElementById("dcin-btn-print")
  };
  const flags = window.erpFlags(dom.section, dom.btnSave); // inline Save errors (window-kit.js)

  function fmt2(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(2) : "0.00";
  }

  function todayStr() {
    return window.erpToday();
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

  function setMode(m) {
    mode = m;
    const isEdit = (mode === "new" || mode === "edit");

    dom.cust.disabled = !isEdit;
    dom.store.disabled = !isEdit;
    dom.costcntr.disabled = !isEdit;
    dom.transport.readOnly = !isEdit;
    dom.vehicleno.readOnly = !isEdit;
    dom.transfrom.readOnly = !isEdit;
    dom.transto.readOnly = !isEdit;

    dom.dcno.readOnly = !isEdit;
    dom.dcdate.readOnly = !isEdit;
    dom.pono.disabled = !isEdit;
    dom.podate.readOnly = !isEdit;
    dom.rem.readOnly = !isEdit;

    dom.lineItemIn.disabled = !isEdit;
    dom.lineQtyIn.readOnly = !isEdit;
    dom.lineItemOut.disabled = !isEdit;
    dom.lineQtyOut.readOnly = !isEdit;
    dom.lineRem.readOnly = !isEdit;
    dom.btnAddLine.disabled = !isEdit;
    dom.btnClearLine.disabled = !isEdit;

    dom.btnSave.disabled = !isEdit;
    dom.btnModify.disabled = isEdit || !currentNote || isLocked;
    dom.btnDelete.disabled = isEdit || !currentNote || isLocked;
    dom.btnNew.disabled = (mode === "new");

    dom.statusBadge.textContent = isLocked ? "LOCKED (Items Returned / Processed)" : (isEdit ? `[${mode.toUpperCase()}]` : "");
    dom.statusBadge.style.color = isLocked ? "#b00" : "#2b547e";
  }

  function populateSelect(selectEl, items, valKey, labelKey, placeholder) {
    selectEl.innerHTML = "";
    if (placeholder) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = placeholder;
      selectEl.appendChild(opt);
    }
    for (const it of items) {
      const opt = document.createElement("option");
      opt.value = it[valKey];
      opt.textContent = it[labelKey];
      selectEl.appendChild(opt);
    }
  }

  function updateItemGuide(itemId) {
    const id = Number(itemId || 0);
    if (!id) {
      dom.lblItemGuide.textContent = "ITEM:      UOM:      DETAILS: ";
      return;
    }
    const it = meta.items.find((x) => Number(x.item_id) === id);
    if (it) {
      dom.lblItemGuide.textContent = `ITEM: ${it.item_code}    UOM: ${it.measure_unit || "-"}    DETAILS: ${it.item_name || "-"}`;
    }
  }

  async function loadCustomerPOs(custId, selectedPoNo) {
    dom.pono.innerHTML = '<option value="">-- Select Work Order --</option>';
    if (!custId) return;
    try {
      const data = await apiGet(`/api/labour-dc-in/customer-pos?custId=${encodeURIComponent(custId)}`);
      const pos = Array.isArray(data.pos) ? data.pos : [];
      for (const p of pos) {
        const opt = document.createElement("option");
        opt.value = p.pono;
        opt.textContent = p.pono;
        opt.dataset.podate = p.podate ? String(p.podate).slice(0, 10) : "";
        opt.dataset.isopenpo = p.isopenpo ? "1" : "0";
        opt.dataset.costcntrid = p.costcntrid || "";
        dom.pono.appendChild(opt);
      }
      if (selectedPoNo) {
        dom.pono.value = selectedPoNo;
        onPoSelected();
      }
    } catch (err) {
      console.error("loadCustomerPOs error:", err);
    }
  }

  function onPoSelected() {
    const selOpt = dom.pono.selectedOptions[0];
    if (!selOpt || !selOpt.value) {
      dom.lblOpenPO.textContent = "";
      return;
    }
    if (selOpt.dataset.podate) {
      dom.podate.value = selOpt.dataset.podate;
    }
    if (selOpt.dataset.isopenpo === "1") {
      dom.lblOpenPO.textContent = "This is an Open PO.";
    } else {
      dom.lblOpenPO.textContent = "";
    }
    if (selOpt.dataset.costcntrid) {
      dom.costcntr.value = selOpt.dataset.costcntrid;
    }
  }

  function renderGrid() {
    dom.tbody.innerHTML = "";
    if (!lines || lines.length === 0) {
      dom.tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #777; padding: 12px;">No items entered yet.</td></tr>';
      return;
    }

    lines.forEach((line, idx) => {
      const tr = document.createElement("tr");
      tr.style.cursor = "pointer";
      tr.innerHTML = `
        <td style="text-align: center; border: 1px solid #bcc9d8; padding: 4px;">${idx + 1}</td>
        <td style="border: 1px solid #bcc9d8; padding: 4px;">${escapeHtml(line.itemcode_in || "-")}</td>
        <td style="text-align: right; border: 1px solid #bcc9d8; padding: 4px;">${fmt2(line.qtyin)}</td>
        <td style="border: 1px solid #bcc9d8; padding: 4px;">${escapeHtml(line.itemcode_out || "-")}</td>
        <td style="text-align: right; border: 1px solid #bcc9d8; padding: 4px;">${fmt2(line.qty)}</td>
        <td style="border: 1px solid #bcc9d8; padding: 4px;">${escapeHtml(line.dcrowrem || "")}</td>
        <td style="text-align: right; border: 1px solid #bcc9d8; padding: 4px;">${fmt2(line.balqty !== undefined ? line.balqty : line.qty)}</td>
        <td style="text-align: center; border: 1px solid #bcc9d8; padding: 4px;">
          ${mode !== "view" ? `<button type="button" class="dcin-del-row-btn" data-index="${idx}" style="color: red; cursor: pointer; border: none; background: transparent; font-weight: bold;">×</button>` : ""}
        </td>
      `;

      tr.addEventListener("click", (e) => {
        if (e.target.classList.contains("dcin-del-row-btn")) return;
        if (line.itemidin) updateItemGuide(line.itemidin);
        else if (line.itemid) updateItemGuide(line.itemid);
      });

      dom.tbody.appendChild(tr);
    });

    dom.tbody.querySelectorAll(".dcin-del-row-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const index = Number(btn.dataset.index);
        lines.splice(index, 1);
        renderGrid();
      });
    });
  }

  function populateBundle(data) {
    if (!data) return;
    meta.customers = data.customers || [];
    meta.stores = data.stores || [];
    meta.costCenters = data.costCenters || [];
    meta.items = data.items || [];
    meta.nextId = data.nextId || 1;
    meta.activeId = data.activeId || 0;
    meta.nav = data.nav || {};
    isLocked = data.isLocked === true;

    populateSelect(dom.cust, meta.customers, "cust_id", "cust_name", "-- Select Customer --");
    populateSelect(dom.store, meta.stores, "store_id", "store_name", "-- Select Store --");
    populateSelect(dom.costcntr, meta.costCenters, "id", "cost_cntr", "-- Select Cost Center --");

    // Populate Item selectors
    populateSelect(dom.lineItemIn, meta.items, "item_id", "item_code", "-- IN Item --");
    populateSelect(dom.lineItemOut, meta.items, "item_id", "item_code", "-- OUT Item --");

    currentNote = data.dcRecord || null;
    lines = Array.isArray(data.lines) ? data.lines : [];

    if (currentNote) {
      dom.cust.value = currentNote.custid || "";
      dom.store.value = currentNote.storeid || "";
      dom.costcntr.value = currentNote.costcntrid || "";
      dom.transport.value = currentNote.transport || "";
      dom.vehicleno.value = currentNote.vehicleno || "";
      dom.transfrom.value = currentNote.transfrom || currentNote.origin || "";
      dom.transto.value = currentNote.transto || "";

      dom.dcno.value = currentNote.dcno || "";
      dom.dcdate.value = currentNote.dcdate ? String(currentNote.dcdate).slice(0, 10) : todayStr();
      dom.podate.value = currentNote.podate ? String(currentNote.podate).slice(0, 10) : "";
      dom.rem.value = currentNote.dcrem || "";

      loadCustomerPOs(currentNote.custid, currentNote.pono);
      setMode("view");
    } else {
      resetForm();
      setMode("new");
    }

    renderGrid();
    updateNavButtons();
  }

  function resetForm() {
    currentNote = null;
    lines = [];
    isLocked = false;
    dom.cust.value = "";
    dom.store.value = "";
    dom.costcntr.value = "";
    dom.transport.value = "";
    dom.vehicleno.value = "";
    dom.transfrom.value = "";
    dom.transto.value = "";

    dom.dcno.value = "";
    dom.dcdate.value = todayStr();
    dom.pono.innerHTML = '<option value="">-- Select Work Order --</option>';
    dom.podate.value = todayStr();
    dom.lblOpenPO.textContent = "";
    dom.lblPOCancl.textContent = "";
    dom.rem.value = "";

    dom.lineItemIn.value = "";
    dom.lineQtyIn.value = "0";
    dom.lineItemOut.value = "";
    dom.lineQtyOut.value = "0";
    dom.lineRem.value = "";

    renderGrid();
  }

  function updateNavButtons() {
    const nav = meta.nav || {};
    dom.btnFirst.disabled = (mode !== "view") || !nav.firstId || nav.firstId === meta.activeId;
    dom.btnPrev.disabled = (mode !== "view") || !nav.prevId;
    dom.btnNext.disabled = (mode !== "view") || !nav.nextId;
    dom.btnLast.disabled = (mode !== "view") || !nav.lastId || nav.lastId === meta.activeId;
  }

  // --- Handlers ---
  dom.cust.addEventListener("change", () => {
    const custId = Number(dom.cust.value || 0);
    loadCustomerPOs(custId, "");
  });

  dom.pono.addEventListener("change", () => {
    onPoSelected();
  });

  dom.lineItemIn.addEventListener("change", () => {
    updateItemGuide(dom.lineItemIn.value);
    if (dom.lineItemIn.value && !dom.lineItemOut.value) {
      dom.lineItemOut.value = dom.lineItemIn.value;
      updateItemGuide(dom.lineItemOut.value);
    }
  });

  dom.lineQtyIn.addEventListener("input", () => {
    if (Number(dom.lineQtyIn.value || 0) > 0 && !Number(dom.lineQtyOut.value || 0)) {
      dom.lineQtyOut.value = dom.lineQtyIn.value;
    }
  });

  dom.lineItemOut.addEventListener("change", () => {
    updateItemGuide(dom.lineItemOut.value);
  });

  dom.btnAddLine.addEventListener("click", () => {
    let inId = Number(dom.lineItemIn.value || 0);
    let inQty = Number(dom.lineQtyIn.value || 0);
    let outId = Number(dom.lineItemOut.value || 0);
    let outQty = Number(dom.lineQtyOut.value || 0);
    const rem = String(dom.lineRem.value || "").trim();

    if (!inId && !outId) {
      return flags.stop(dom.lineItemIn, "Pick the item coming in (or going out).");
    }
    if (!(inQty > 0) && !(outQty > 0)) {
      return flags.stop(dom.lineQtyIn, "Enter the quantity (more than 0)."); // it added zero-quantity lines
    }

    if (inId && !outId) {
      outId = inId;
      outQty = (outQty > 0 ? outQty : inQty);
    } else if (outId && !inId) {
      inId = outId;
      inQty = (inQty > 0 ? inQty : outQty);
    }

    const itIn = meta.items.find((x) => Number(x.item_id || x.id) === inId);
    const itOut = meta.items.find((x) => Number(x.item_id || x.id) === outId);

    lines.push({
      slno: lines.length + 1,
      itemidin: inId,
      itemcode_in: itIn ? itIn.item_code : "",
      itemname_in: itIn ? itIn.item_name : "",
      uom_in: itIn ? itIn.measure_unit : "",
      qtyin: inQty,
      itemid: outId,
      itemcode_out: itOut ? itOut.item_code : "",
      itemname_out: itOut ? itOut.item_name : "",
      uom_out: itOut ? itOut.measure_unit : "",
      qty: outQty,
      balqty: outQty,
      dcrowrem: rem
    });

    // Clear line inputs
    dom.lineItemIn.value = "";
    dom.lineQtyIn.value = "0";
    dom.lineItemOut.value = "";
    dom.lineQtyOut.value = "0";
    dom.lineRem.value = "";

    renderGrid();
  });

  dom.btnClearLine.addEventListener("click", () => {
    dom.lineItemIn.value = "";
    dom.lineQtyIn.value = "0";
    dom.lineItemOut.value = "";
    dom.lineQtyOut.value = "0";
    dom.lineRem.value = "";
  });

  dom.btnNew.addEventListener("click", () => {
    resetForm();
    setMode("new");
    dom.cust.focus();
  });

  dom.btnModify.addEventListener("click", () => {
    if (!currentNote) return;
    if (isLocked) {
      alert("You cannot modify this DC , since some Finished items has been returned back to the customer.");
      return;
    }
    setMode("edit");
    dom.dcno.focus();
  });

  dom.btnSave.addEventListener("click", async () => {
    const custId = Number(dom.cust.value || 0);
    if (!custId) {
      return flags.stop(dom.cust, "Choose the customer.");
    }

    const storeId = Number(dom.store.value || 0);
    if (!storeId) {
      return flags.stop(dom.store, "Choose the store the goods go into.");
    }

    const dcNo = String(dom.dcno.value || "").trim();
    if (!dcNo) {
      return flags.stop(dom.dcno, "Enter the customer's DC number.");
    }

    if (!lines || lines.length === 0) {
      return flags.stop(dom.lineItemIn, "Add at least one line: pick the item coming in and press Add Line.");
    }

    if (!confirm("Are You Sure To Save?")) {
      return;
    }

    const payload = {
      isNew: (mode === "new"),
      dcId: currentNote ? currentNote.dcid : 0,
      custId,
      storeId,
      costCntrId: Number(dom.costcntr.value || 0),
      dcNo,
      dcDate: dom.dcdate.value,
      poNo: dom.pono.value,
      poDate: dom.podate.value,
      transport: dom.transport.value,
      vehicleNo: dom.vehicleno.value,
      transFrom: dom.transfrom.value,
      transTo: dom.transto.value,
      remarks: dom.rem.value,
      lines
    };

    try {
      const resp = await apiPost("/api/labour-dc-in/save", payload);
      if (resp.error) {
        alert(resp.error);
        return;
      }
      populateBundle(resp);
      if (typeof window.showToast === "function") window.showToast(resp.message || "DC saved.", "success");
      else alert(resp.message || "Record Saved .");
    } catch (err) {
      console.error("Save DC Inwards error:", err);
      alert("Failed to save DC Inwards: " + err.message);
    }
  });

  dom.btnDelete.addEventListener("click", async () => {
    if (!currentNote || !currentNote.dcid) return;
    if (isLocked) {
      alert("You cannot delete this DC , since some Finished items has been returned back to the customer.");
      return;
    }
    if (!confirm("Are You Sure to Delete?")) return;

    try {
      const resp = await apiPost("/api/labour-dc-in/delete", { dcId: currentNote.dcid });
      if (resp.error) {
        alert(resp.error);
        return;
      }
      populateBundle(resp);
      alert(resp.message || "Record Deleted.");
    } catch (err) {
      console.error("Delete DC Inwards error:", err);
      alert("Failed to delete DC Inwards: " + err.message);
    }
  });

  dom.btnFind.addEventListener("click", async () => {
    const dcNo = String(dom.searchNo.value || "").trim();
    if (!dcNo) return;
    try {
      const data = await apiGet(`/api/labour-dc-in?dcNo=${encodeURIComponent(dcNo)}`);
      if (data.dcRecord) {
        populateBundle(data);
      } else {
        alert("Record not found for DC No: " + dcNo);
      }
    } catch (err) {
      console.error("Find error:", err);
    }
  });

  dom.searchNo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.btnFind.click();
    }
  });

  dom.btnFirst.addEventListener("click", async () => {
    if (meta.nav?.firstId) populateBundle(await apiGet(`/api/labour-dc-in?id=${meta.nav.firstId}`));
  });

  dom.btnPrev.addEventListener("click", async () => {
    if (meta.nav?.prevId) populateBundle(await apiGet(`/api/labour-dc-in?id=${meta.nav.prevId}`));
  });

  dom.btnNext.addEventListener("click", async () => {
    if (meta.nav?.nextId) populateBundle(await apiGet(`/api/labour-dc-in?id=${meta.nav.nextId}`));
  });

  dom.btnLast.addEventListener("click", async () => {
    if (meta.nav?.lastId) populateBundle(await apiGet(`/api/labour-dc-in?id=${meta.nav.lastId}`));
  });

  // --- Print Preview ---
  dom.btnPrint.addEventListener("click", async () => {
    if (!currentNote) {
      alert("No Delivery Challan to print.");
      return;
    }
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
    const custObj = meta.customers.find((c) => Number(c.cust_id) === Number(currentNote.custid));
    const storeObj = meta.stores.find((s) => Number(s.store_id) === Number(currentNote.storeid));

    const rowsHtml = lines.map((l, i) => `
      <tr>
        <td class="doc-center">${i + 1}</td>
        <td><div class="doc-item-code">${PK.esc(l.itemcode_in || "-")}</div><div class="doc-item-desc">${PK.esc(l.itemname_in || "")}</div></td>
        <td class="doc-num"><strong>${PK.fmtNum(l.qtyin, 2)}</strong> ${PK.esc(l.uom_in || "")}</td>
        <td><div class="doc-item-code">${PK.esc(l.itemcode_out || "-")}</div><div class="doc-item-desc">${PK.esc(l.itemname_out || "")}</div></td>
        <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong> ${PK.esc(l.uom_out || "")}</td>
        <td>${PK.esc(l.dcrowrem || "")}</td>
      </tr>
    `).join("");

    const printHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Job Work Material Receipt", title: "DELIVERY CHALLAN - INWARDS", subtitle: currentNote.dcno })}
        <div class="doc-meta-grid">
          ${PK.partyCard("From Customer", {
            name: custObj?.cust_name || "-",
            address: custObj?.cust_addr || "",
            phone: custObj?.contact || ""
          })}
          ${PK.metaCard("Receipt & Store Details", [
            ["Customer DC No.", currentNote.dcno || "-", true],
            ["DC Date", PK.fmtDate(currentNote.dcdate)],
            ["Add To Store", storeObj?.store_name || "-"],
            ["Customer PO", currentNote.pono ? `${currentNote.pono}${currentNote.podate ? " Dt " + PK.fmtDate(currentNote.podate) : ""}` : ""],
            ["Transport / Veh", `${currentNote.transport || "-"}${currentNote.vehicleno ? " (" + currentNote.vehicleno + ")" : ""}`]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:32px;">Sl</th>
              <th>Raw Material / Part (IN)</th>
              <th class="doc-num" style="width:82px;">Qty (IN)</th>
              <th>Processed Part (OUT)</th>
              <th class="doc-num" style="width:82px;">Qty (OUT)</th>
              <th style="width:120px;">Remarks</th>
            </tr>
          </thead>
          <tbody>${rowsHtml || `<tr><td colspan="6" class="doc-center">No items recorded</td></tr>`}</tbody>
        </table>
        ${currentNote.dcrem ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${PK.esc(currentNote.dcrem)}</div></div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Receiver's Signature", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Delivery Challan Inwards - ${currentNote.dcno || ""}`,
      html: printHtml,
      size: "a4",
      orientation: "portrait"
    });
  });

  function closeWindow() {
    dom.section.hidden = true;
  }

  dom.btnX.addEventListener("click", closeWindow);
  dom.btnClose.addEventListener("click", closeWindow);

  window.openLabourDCIn = async function() {
    // Hide all windows
    document.querySelectorAll(".mfgpo-window, .content-section, #invoice-mfg, #labour-po").forEach((el) => {
      el.hidden = true;
    });
    dom.section.hidden = false;
    try {
      const data = await apiGet("/api/labour-dc-in");
      populateBundle(data);
    } catch (err) {
      console.error("openLabourDCIn error:", err);
    }
  };
})();
