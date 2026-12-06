(() => {
  let mode = "view"; // "view" | "new" | "modify"
  let currentNote = null;
  let lines = [];
  let meta = {
    customers: [],
    costCenters: [],
    currencies: [],
    items: [],
    ids: [],
    nextId: 1
  };

  const dom = {
    section: document.getElementById("mfgpo"),
    btnX: document.getElementById("mfgpo-btn-x"),
    btnClose: document.getElementById("mfgpo-btn-close"),
    btnCorres: document.getElementById("mfgpo-btn-corres"),

    chkOpen: document.getElementById("mfgpo-chk-open"),
    chkSch: document.getElementById("mfgpo-chk-sch"),

    cust: document.getElementById("mfgpo-cust"),
    cost: document.getElementById("mfgpo-cost"),
    rem: document.getElementById("mfgpo-rem"),

    no: document.getElementById("mfgpo-no"),
    date: document.getElementById("mfgpo-date"),
    validFrom: document.getElementById("mfgpo-valid-from"),
    validTo: document.getElementById("mfgpo-valid-to"),
    chkRetrk: document.getElementById("mfgpo-chk-retrk"),
    payTerm: document.getElementById("mfgpo-pay-term"),
    gstRate: document.getElementById("mfgpo-gst-rate"),
    vat: document.getElementById("mfgpo-vat"),
    cst: document.getElementById("mfgpo-cst"),
    val: document.getElementById("mfgpo-val"),
    curr: document.getElementById("mfgpo-curr"),

    grid: document.getElementById("mfgpo-grid"),
    gridBody: document.getElementById("mfgpo-grid-body"),

    searchNo: document.getElementById("mfgpo-search-no"),
    btnFind: document.getElementById("mfgpo-btn-find"),
    followupNo: document.getElementById("mfgpo-followup-no"),
    chkFollowup: document.getElementById("mfgpo-chk-followup"),

    btnNew: document.getElementById("mfgpo-btn-new"),
    btnSave: document.getElementById("mfgpo-btn-save"),
    btnModify: document.getElementById("mfgpo-btn-modify"),
    btnDelete: document.getElementById("mfgpo-btn-delete"),

    btnFirst: document.getElementById("mfgpo-btn-first"),
    btnPrev: document.getElementById("mfgpo-btn-prev"),
    btnNext: document.getElementById("mfgpo-btn-next"),
    btnLast: document.getElementById("mfgpo-btn-last"),
    btnPrint: document.getElementById("mfgpo-btn-print")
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

  function setMode(newMode) {
    mode = newMode;
    if (dom.section) {
      dom.section.dataset.docMode = mode;
      if (typeof dom.section._erpSyncStatus === "function") dom.section._erpSyncStatus();
    }
    const isEdit = (mode === "new" || mode === "modify");

    dom.chkOpen.disabled = !isEdit;
    dom.chkSch.disabled = !isEdit;
    dom.cust.disabled = !isEdit;
    dom.cost.disabled = !isEdit;
    dom.rem.readOnly = !isEdit;

    dom.no.readOnly = !isEdit;
    dom.date.disabled = !isEdit;
    dom.validFrom.disabled = !isEdit;
    dom.validTo.disabled = !isEdit;
    dom.chkRetrk.disabled = !isEdit;
    dom.payTerm.readOnly = !isEdit;
    if (dom.gstRate) dom.gstRate.readOnly = !isEdit;
    if (dom.vat) dom.vat.readOnly = !isEdit;
    if (dom.cst) dom.cst.readOnly = !isEdit;
    dom.val.readOnly = !isEdit;
    dom.curr.disabled = !isEdit;

    dom.btnNew.disabled = isEdit;
    dom.btnSave.disabled = !isEdit;
    dom.btnModify.disabled = isEdit || !currentNote;
    dom.btnDelete.disabled = isEdit || !currentNote;

    dom.btnFirst.disabled = isEdit || meta.ids.length === 0;
    dom.btnPrev.disabled = isEdit || meta.ids.length === 0;
    dom.btnNext.disabled = isEdit || meta.ids.length === 0;
    dom.btnLast.disabled = isEdit || meta.ids.length === 0;
    dom.btnFind.disabled = isEdit;
    dom.searchNo.disabled = isEdit;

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
    if (meta.costCenters.length > 0 && !dom.cost.value) {
      dom.cost.value = meta.costCenters[0].id;
    }

    // Currencies
    dom.curr.innerHTML = "";
    for (const cu of meta.currencies) {
      const opt = document.createElement("option");
      opt.value = cu.id;
      opt.textContent = cu.name;
      dom.curr.appendChild(opt);
    }
    // Default Rupees
    const rOpt = meta.currencies.find((c) => c.name.toUpperCase().includes("RUPEE"));
    if (rOpt) dom.curr.value = rOpt.id;
  }

  function calculateLineAmount(line) {
    const qty = Number(line.qty) || 0;
    const rate = Number(line.rate) || 0;
    const disc = Number(line.discount) || 0;
    return (qty * rate * (1 - disc / 100));
  }

  function calculateTotalValue() {
    let subtotal = 0;
    for (const l of lines) {
      subtotal += calculateLineAmount(l);
    }
    const gstP = dom.gstRate ? (Number(dom.gstRate.value) || 0) : ((Number(dom.vat?.value) || 0) + (Number(dom.cst?.value) || 0));
    const taxes = subtotal * (gstP / 100);
    const total = subtotal + taxes;
    dom.val.value = fmt2(total);
    if (dom.vat) dom.vat.value = fmt2(gstP);
    return total;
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
        uom: "",
        qty: "",
        rate: "",
        discount: "0",
        dueDate: dom.validTo.value || dom.date.value || todayStr(),
        amount: "0.00"
      });
    }

    lines.forEach((line, index) => {
      line.slno = index + 1;
      const tr = document.createElement("tr");

      // Col 1: Sl No
      const tdSl = document.createElement("td");
      tdSl.style.textAlign = "center";
      tdSl.style.whiteSpace = "nowrap";
      if (isEdit) {
        tdSl.innerHTML = `<span style="margin-right:4px;">${line.slno}</span><button type="button" class="mfgpo-row-del" title="Delete row" style="cursor:pointer;color:#c00;border:none;background:none;font-weight:bold;font-size:12px;">×</button>`;
        const delBtn = tdSl.querySelector(".mfgpo-row-del");
        delBtn.addEventListener("click", () => {
          if (lines.length <= 1) {
            lines[0] = { slno: 1, itemId: 0, code: "", name: "", uom: "", qty: "", rate: "", discount: "0", dueDate: todayStr(), amount: "0.00" };
          } else {
            lines.splice(index, 1);
          }
          calculateTotalValue();
          renderGrid();
        });
      } else {
        tdSl.textContent = line.slno;
      }
      tr.appendChild(tdSl);

      // Col 2: Item Code / Part No
      const tdCode = document.createElement("td");
      if (isEdit) {
        const inpCode = document.createElement("input");
        inpCode.type = "text";
        inpCode.className = "mfgpo-grid-input";
        inpCode.value = line.code || "";
        inpCode.setAttribute("list", "mfgpo-items-list");
        inpCode.dataset.field = "code";
        inpCode.dataset.index = index;

        inpCode.addEventListener("change", () => {
          const val = inpCode.value.trim().toUpperCase();
          inpCode.value = val;
          line.code = val;
          const matched = meta.items.find((it) => it.code.toUpperCase() === val);
          if (matched) {
            if (matched.id !== line.itemId) line.rate = ""; // a different item must not keep the old item's rate
            line.itemId = matched.id;
            line.name = matched.name;
            line.uom = matched.uom || "";
            if (!line.rate && matched.rate) line.rate = String(matched.rate);
            if (!line.qty) line.qty = dom.chkOpen.checked ? "0" : "1";
            if (!line.dueDate) line.dueDate = dom.validTo.value || dom.date.value || todayStr();
            line.amount = fmt2(calculateLineAmount(line));
            calculateTotalValue();
            renderGrid();
            const nextInp = tr.querySelector('[data-field="qty"]');
            if (nextInp) nextInp.focus();
          } else {
            line.itemId = 0;
            line.name = "";
            tdName.textContent = "";
          }
        });

        inpCode.addEventListener("keydown", (e) => {
          if (e.key === "F5") {
            e.preventDefault();
            if (window.openItem) window.openItem();
          } else if (e.key === "Enter") {
            e.preventDefault();
            const qtyInp = tr.querySelector('[data-field="qty"]');
            if (qtyInp) qtyInp.focus();
          }
        });
        tdCode.appendChild(inpCode);
      } else {
        tdCode.textContent = line.code || "";
      }
      tr.appendChild(tdCode);

      // Col 3: Item/Component Name
      const tdName = document.createElement("td");
      tdName.textContent = line.name || "";
      tr.appendChild(tdName);

      // Col 4: UOM
      const tdUom = document.createElement("td");
      if (isEdit) {
        const inpUom = document.createElement("input");
        inpUom.type = "text";
        inpUom.className = "mfgpo-grid-input";
        inpUom.value = line.uom || "";
        inpUom.dataset.field = "uom";
        inpUom.dataset.index = index;
        inpUom.addEventListener("input", () => {
          line.uom = inpUom.value.trim().toUpperCase();
        });
        inpUom.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const qtyInp = tr.querySelector('[data-field="qty"]');
            if (qtyInp) qtyInp.focus();
          }
        });
        tdUom.appendChild(inpUom);
      } else {
        tdUom.textContent = line.uom || "";
      }
      tr.appendChild(tdUom);

      // Col 5: Qty
      const tdQty = document.createElement("td");
      if (isEdit) {
        const inpQty = document.createElement("input");
        inpQty.type = "number";
        inpQty.step = "any";
        inpQty.className = "mfgpo-grid-input";
        inpQty.style.textAlign = "right";
        inpQty.value = line.qty || "";
        inpQty.dataset.field = "qty";
        inpQty.dataset.index = index;

        const updateQty = () => {
          line.qty = inpQty.value;
          line.amount = fmt2(calculateLineAmount(line));
          calculateTotalValue();
        };

        inpQty.addEventListener("input", updateQty);
        inpQty.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const rateInp = tr.querySelector('[data-field="rate"]');
            if (rateInp) rateInp.focus();
          }
        });
        tdQty.appendChild(inpQty);
      } else {
        tdQty.style.textAlign = "right";
        tdQty.textContent = line.qty || "";
      }
      tr.appendChild(tdQty);

      // Col 6: Rate
      const tdRate = document.createElement("td");
      if (isEdit) {
        const inpRate = document.createElement("input");
        inpRate.type = "number";
        inpRate.step = "any";
        inpRate.className = "mfgpo-grid-input";
        inpRate.style.textAlign = "right";
        inpRate.value = line.rate || "";
        inpRate.dataset.field = "rate";
        inpRate.dataset.index = index;

        const updateRate = () => {
          line.rate = inpRate.value;
          line.amount = fmt2(calculateLineAmount(line));
          calculateTotalValue();
        };

        inpRate.addEventListener("input", updateRate);
        inpRate.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const discInp = tr.querySelector('[data-field="discount"]');
            if (discInp) discInp.focus();
          }
        });
        tdRate.appendChild(inpRate);
      } else {
        tdRate.style.textAlign = "right";
        tdRate.textContent = line.rate || "";
      }
      tr.appendChild(tdRate);

      // Col 7: Disc%
      const tdDisc = document.createElement("td");
      if (isEdit) {
        const inpDisc = document.createElement("input");
        inpDisc.type = "number";
        inpDisc.step = "any";
        inpDisc.className = "mfgpo-grid-input";
        inpDisc.style.textAlign = "right";
        inpDisc.value = line.discount || "0";
        inpDisc.dataset.field = "discount";
        inpDisc.dataset.index = index;

        const updateDisc = () => {
          line.discount = inpDisc.value;
          line.amount = fmt2(calculateLineAmount(line));
          calculateTotalValue();
        };

        inpDisc.addEventListener("input", updateDisc);
        inpDisc.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const dateInp = tr.querySelector('[data-field="dueDate"]');
            if (dateInp) dateInp.focus();
          }
        });
        tdDisc.appendChild(inpDisc);
      } else {
        tdDisc.style.textAlign = "right";
        tdDisc.textContent = line.discount || "0";
      }
      tr.appendChild(tdDisc);

      // Col 8: Due Date
      const tdDue = document.createElement("td");
      if (isEdit) {
        const inpDue = document.createElement("input");
        inpDue.type = "date";
        inpDue.className = "mfgpo-grid-input";
        inpDue.value = line.dueDate || dom.validTo.value || todayStr();
        inpDue.dataset.field = "dueDate";
        inpDue.dataset.index = index;
        inpDue.addEventListener("change", () => {
          line.dueDate = inpDue.value;
        });
        inpDue.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (index === lines.length - 1) {
              lines.push({
                slno: lines.length + 1,
                itemId: 0,
                code: "",
                name: "",
                uom: "",
                qty: dom.chkOpen.checked ? "0" : "1",
                rate: "",
                discount: "0",
                dueDate: dom.validTo.value || todayStr(),
                amount: "0.00"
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
        tdDue.appendChild(inpDue);
      } else {
        tdDue.textContent = line.dueDate || "";
      }
      tr.appendChild(tdDue);

      dom.gridBody.appendChild(tr);
    });

    // Add datalist for items
    let itemsDatalist = document.getElementById("mfgpo-items-list");
    if (!itemsDatalist) {
      itemsDatalist = document.createElement("datalist");
      itemsDatalist.id = "mfgpo-items-list";
      document.body.appendChild(itemsDatalist);
    }
    itemsDatalist.innerHTML = "";
    for (const it of meta.items) {
      const opt = document.createElement("option");
      opt.value = it.code;
      opt.label = `${it.code} - ${it.name}`;
      itemsDatalist.appendChild(opt);
    }
  }

  function renderNote(note) {
    clearAllFlags();
    currentNote = note;
    if (!note) {
      dom.chkOpen.checked = false;
      dom.chkSch.checked = false;
      dom.cust.value = "";
      if (meta.costCenters.length > 0) dom.cost.value = meta.costCenters[0].id;
      dom.rem.value = "";
      dom.no.value = "";
      dom.date.value = todayStr();
      dom.validFrom.value = todayStr();
      dom.validTo.value = todayStr();
      dom.chkRetrk.checked = false;
      dom.payTerm.value = "";
      if (dom.gstRate) dom.gstRate.value = "18.00";
      if (dom.vat) dom.vat.value = "0.00";
      if (dom.cst) dom.cst.value = "0.00";
      dom.val.value = "0.00";
      const rOpt = meta.currencies.find((c) => c.name.toUpperCase().includes("RUPEE"));
      if (rOpt) dom.curr.value = rOpt.id;
      lines = [];
      setMode("view");
      updateCorresButton(0, 0);
      const badge = document.querySelector("#mfgpo-status-badge");
      if (badge) badge.style.display = "none";
      return;
    }

    dom.chkOpen.checked = note.isOpenPo === true;
    dom.chkSch.checked = note.isSchPo === true;
    dom.cust.value = note.custId || "";
    dom.cost.value = note.costCntrId || (meta.costCenters.length ? meta.costCenters[0].id : "");
    dom.rem.value = note.remark || "";
    dom.no.value = note.poNo || "";
    dom.date.value = note.poDate || todayStr();
    dom.validFrom.value = note.validFrom || todayStr();
    dom.validTo.value = note.validTo || todayStr();
    dom.chkRetrk.checked = note.reTrkRej === true;
    dom.payTerm.value = note.payTerm || "";
    if (dom.gstRate) dom.gstRate.value = fmt2(note.tinPerc ?? 18); // a saved 0% (e.g. export order) stays 0%
    if (dom.vat) dom.vat.value = fmt2(note.tinPerc ?? 0);
    if (dom.cst) dom.cst.value = fmt2(note.cstPerc || 0);
    dom.val.value = fmt2(note.purchVal || 0);
    dom.curr.value = note.currId || 1;
    dom.followupNo.value = note.mfgPoFollowupNo || "1";
    dom.chkFollowup.checked = !!note.followupDate;

    lines = (note.lines || []).map((l, idx) => ({
      slno: idx + 1,
      itemId: l.itemId || 0,
      code: l.code || "",
      name: l.name || "",
      uom: l.uom || "",
      qty: String(l.qty ?? ""),
      rate: String(l.rate ?? ""),
      discount: String(l.discount ?? "0"),
      dueDate: l.dueDate || "",
      amount: fmt2(calculateLineAmount(l))
    }));

    setMode("view");
    updateCorresCount(note.poNo);

    const badge = document.querySelector("#mfgpo-status-badge");
    if (badge) {
      badge.style.display = "inline-flex";
      const isFulfilled = note.potally === true;
      let totalQty = 0;
      let pendingQty = 0;
      for (const l of (note.lines || [])) {
        totalQty += Number(l.qty) || 0;
        pendingQty += Number(l.qtyToSend !== undefined ? l.qtyToSend : l.qty) || 0;
      }
      if (isFulfilled || (totalQty > 0 && pendingQty <= 0)) {
        badge.className = "order-status-pill status-closed";
        badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Fulfilled</span>';
      } else if (pendingQty < totalQty && totalQty > 0) {
        badge.className = "order-status-pill status-partial";
        badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Partially Dispatched</span>';
      } else {
        badge.className = "order-status-pill status-open";
        badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Open Order</span>';
      }
    }
  }

  async function updateCorresCount(poNo) {
    if (!poNo) {
      updateCorresButton(0, 0);
      return;
    }
    try {
      const data = await apiGet(`/api/corres/count?for=${encodeURIComponent("MfgPO")}&ref=${encodeURIComponent(poNo)}`);
      updateCorresButton(data.current || 0, data.total || 0);
    } catch {
      updateCorresButton(0, 0);
    }
  }

  function updateCorresButton(curr, tot) {
    dom.btnCorres.textContent = `Correspondences (${curr} / ${tot})`;
  }

  async function loadCustomerDefaults(custId) {
    if (!custId) return;
    try {
      const data = await apiGet(`/api/mfgpo/customer-info?custId=${custId}`);
      if (data) {
        if (data.currId) dom.curr.value = data.currId;
        if (data.tinPerc) {
          if (dom.gstRate) dom.gstRate.value = fmt2(data.tinPerc);
          if (dom.vat) dom.vat.value = fmt2(data.tinPerc);
        }
        if (data.cstPerc && dom.cst) dom.cst.value = fmt2(data.cstPerc);
        calculateTotalValue();
      }
    } catch (e) {
      console.error("loadCustomerDefaults error:", e);
    }
  }

  async function fetchBundle(targetId, isNew = false, poNoParam = "") {
    if (dom.section && isNew) dom.section.dataset.openingNew = "1";
    try {
      let url = "/api/mfgpo";
      if (isNew) {
        url += "?new=1";
      } else if (targetId) {
        url += `?id=${targetId}`;
      } else if (poNoParam) {
        url += `?poNo=${encodeURIComponent(poNoParam)}`;
      }

      const data = await apiGet(url);
      if (data.error) {
        alert(data.error);
        return null;
      }

      meta.customers = data.customers || [];
      meta.costCenters = data.costCenters || [];
      meta.currencies = data.currencies || [];
      meta.items = data.items || [];
      meta.ids = data.ids || [];
      meta.nextId = data.nextId;

      populateDropdowns();

      if (!isNew && !data.note && meta.ids.length === 0) {
        isNew = true;
      }

      if (isNew) {
        clearAllFlags();
        currentNote = null;
        dom.chkOpen.checked = false;
        dom.chkSch.checked = false;
        dom.cust.value = "";
        if (meta.costCenters.length > 0) dom.cost.value = meta.costCenters[0].id;
        dom.rem.value = "";
        dom.no.value = "";
        dom.date.value = todayStr();
        dom.validFrom.value = todayStr();
        dom.validTo.value = todayStr();
        dom.chkRetrk.checked = false;
        dom.payTerm.value = "";
        if (dom.gstRate) dom.gstRate.value = "18.00";
        if (dom.vat) dom.vat.value = "0.00";
        if (dom.cst) dom.cst.value = "0.00";
        dom.val.value = "0.00";
        const rOpt = meta.currencies.find((c) => c.name.toUpperCase().includes("RUPEE"));
        if (rOpt) dom.curr.value = rOpt.id;
        lines = [{
          slno: 1,
          itemId: 0,
          code: "",
          name: "",
          uom: "",
          qty: "",
          rate: "",
          discount: "0",
          dueDate: todayStr(),
          amount: "0.00"
        }];
        setMode("new");
        updateCorresButton(0, 0);
        const badge = document.querySelector("#mfgpo-status-badge"); // the last PO's status badge stayed up on a new PO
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
    loadCustomerDefaults(custId);
  });

  dom.val.addEventListener("dblclick", () => {
    calculateTotalValue();
  });

  if (dom.gstRate) dom.gstRate.addEventListener("input", calculateTotalValue);
  if (dom.vat) dom.vat.addEventListener("input", calculateTotalValue);
  if (dom.cst) dom.cst.addEventListener("input", calculateTotalValue);

  // Keyboard Navigation
  dom.cust.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.cost.focus();
    }
  });

  dom.cost.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.rem.focus();
    }
  });

  dom.rem.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.no.focus();
    }
  });

  dom.no.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.validFrom.focus();
    }
  });

  dom.validFrom.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.validTo.focus();
    }
  });

  dom.validTo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.payTerm.focus();
    }
  });

  dom.payTerm.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const firstCode = dom.gridBody.querySelector('[data-field="code"]');
      if (firstCode) firstCode.focus();
    }
  });

  dom.searchNo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.btnFind.click();
    }
  });

  // Toolbar Actions
  dom.btnNew.addEventListener("click", async () => {
    await fetchBundle(0, true);
  });

  // Entry errors: header ones inside the field label, item ones on the row (mfgpo-layout.css), never as a pop-up.
  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    const noteId = el.getAttribute("aria-describedby");
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    if (noteId) document.getElementById(noteId)?.remove();
    const row = el.closest("tr.mfgpo-row-bad");
    if (row && !row.querySelector('[aria-invalid="true"]')) row.classList.remove("mfgpo-row-bad");
  }

  function flagField(el, message) {
    clearFlag(el);
    const note = document.createElement("span");
    note.className = "mfgpo-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    (dom.section.querySelector(`label[for="${el.id}"]`) || el.closest(".mfgpo-form-row")?.querySelector("label") || el.parentElement).appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
    return el;
  }

  function flagRow(idx, field, message) {
    const row = dom.gridBody.rows[idx];
    if (!row) return null;
    const note = document.createElement("div");
    note.className = "mfgpo-row-msg";
    note.id = `mfgpo-row-${idx}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    row.classList.add("mfgpo-row-bad");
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
    dom.gridBody.querySelectorAll(".mfgpo-row-msg").forEach((n) => n.remove());
    dom.gridBody.querySelectorAll("tr.mfgpo-row-bad").forEach((tr) => tr.classList.remove("mfgpo-row-bad"));
    delete dom.btnSave.dataset.problems;
  }

  dom.section.addEventListener("input", (e) => clearFlag(e.target));
  dom.section.addEventListener("change", (e) => clearFlag(e.target));

  dom.btnSave.addEventListener("click", async () => {
    clearAllFlags();
    const custId = Number(dom.cust.value || 0);
    const poNo = dom.no.value.trim();
    const costCntrId = Number(dom.cost.value || 0);
    const currId = Number(dom.curr.value || 0);
    const filteredLines = lines.filter((l) => l.code.trim() !== "");
    const isOpenPo = dom.chkOpen.checked;

    const problems = []; // focus targets, in screen order
    if (!custId) problems.push(flagField(dom.cust, "Choose the customer."));
    if (!costCntrId) problems.push(flagField(dom.cost, "Choose the cost center."));
    if (!poNo) problems.push(flagField(dom.no, "Enter the customer's PO number."));
    if (!currId) problems.push(flagField(dom.curr, "Choose the currency."));
    if (filteredLines.length === 0) {
      problems.push(flagRow(0, "code", "Add at least one item: type its code or press F5 for the Item Master."));
    }
    lines.forEach((l, idx) => {
      if (!l.code.trim()) return;
      const sl = idx + 1;
      const matched = meta.items.find((it) => it.code.toUpperCase() === l.code.trim().toUpperCase());
      const qty = Number(l.qty || 0);
      const rate = Number(l.rate || 0);
      if (!matched || !l.name.trim()) problems.push(flagRow(idx, "code", `Row ${sl}: part no. ${l.code.trim()} is not in the Item Master (F5 to add it).`));
      else if (!l.uom.trim()) problems.push(flagRow(idx, "uom", `Row ${sl}: enter the unit, e.g. NOS or KG.`));
      else if (!isOpenPo && (!(qty > 0) || !Number.isFinite(qty))) problems.push(flagRow(idx, "qty", `Row ${sl}: enter the ordered quantity (or tick Open PO).`));
      else if (!(rate > 0) || !Number.isFinite(rate)) problems.push(flagRow(idx, "rate", `Row ${sl}: enter the rate.`));
    });
    if (problems.length) {
      dom.btnSave.dataset.problems = String(problems.length);
      problems.find(Boolean)?.focus();
      return;
    }

    const purchVal = calculateTotalValue();
    const confirmMsg = (mode === "new") ? "Are You Sure To Save ?" : "Are You Sure To Modify ?";
    if (!confirm(confirmMsg)) return;

    const payload = {
      isNew: (mode === "new"),
      poId: currentNote ? currentNote.id : 0,
      custId,
      isOpenPo,
      isSchPo: dom.chkSch.checked,
      poNo,
      poDate: dom.date.value,
      validFrom: dom.validFrom.value,
      validTo: dom.validTo.value,
      costCntrId,
      remark: dom.rem.value.trim(),
      payTerm: dom.payTerm.value.trim(),
      gstRate: dom.gstRate ? Number(dom.gstRate.value || 0) : Number(dom.vat?.value || 0),
      tinPerc: dom.gstRate ? Number(dom.gstRate.value || 0) : Number(dom.vat?.value || 0),
      cstPerc: 0,
      purchVal,
      currId,
      todayVal: 1.0,
      reTrkRej: dom.chkRetrk.checked,
      followupDate: dom.chkFollowup.checked ? todayStr() : null,
      mfgPoFollowupNo: dom.followupNo.value.trim(),
      lines: filteredLines
    };

    const res = await apiPost("/api/mfgpo/save", payload);
    if (res.error) {
      alert(res.error);
      return;
    }

    if (res.message) alert(res.message);
    meta.ids = res.ids || [];
    renderNote(res.note);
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

    const res = await apiPost("/api/mfgpo/delete", { poId: currentNote.id });
    if (res.error) {
      alert(res.error);
      return;
    }

    if (res.message) alert(res.message);
    meta.ids = res.ids || [];
    renderNote(res.note);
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
    const qNo = dom.searchNo.value.trim();
    if (!qNo) {
      alert("Enter the Purchase Order Number..... ");
      dom.searchNo.focus();
      return;
    }
    await fetchBundle(0, false, qNo);
  });

  // Correspondences & Print & Close
  dom.btnCorres.addEventListener("click", () => {
    if (window.openCorres) {
      window.openCorres("MfgPO", dom.no.value || "PO");
    } else {
      alert("Correspondences module");
    }
  });

  async function printMfgPo() {
    if (!currentNote || !currentNote.poNo) {
      alert("No Customer PO loaded to print.");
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

    const rowsHtml = (lines || []).filter(l => l.code || l.name).map((l, i) => {
      const amt = calculateLineAmount(l);
      return `
        <tr>
          <td class="doc-center">${i + 1}</td>
          <td>
            <div class="doc-item-code">${PK.esc(l.code || "")}</div>
            <div class="doc-item-desc">${PK.esc(l.name || "")}</div>
          </td>
          <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
          <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
          <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
          <td class="doc-num"><strong>${PK.fmtNum(amt, 2)}</strong></td>
          <td class="doc-center">${l.dueDate ? PK.esc(PK.fmtDate(l.dueDate)) : "-"}</td>
        </tr>
      `;
    }).join("");

    // Same figures as the screen's PO Value (calculateTotalValue): line amounts plus GST at the saved rate
    const subTotal = (lines || []).filter(l => l.code || l.name).reduce((acc, l) => acc + calculateLineAmount(l), 0);
    const gstPerc = Number(note.tinPerc || 0);
    const gstAmt = subTotal * gstPerc / 100;
    const totalVal = subTotal + gstAmt;

    const docHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Sales Order Confirmation", title: "CUSTOMER PURCHASE ORDER", subtitle: note.poNo })}
        <div class="doc-meta-grid">
          ${PK.partyCard("Customer / Client", {
            name: cust.name || dom.cust.selectedOptions[0]?.textContent?.trim() || "-",
            address: cust.addr || "",
            gstin: cust.gstin || "",
            attn: note.kindAttn || ""
          })}
          ${PK.metaCard("Order Details", [
            ["Customer PO No.", note.poNo, true],
            ["PO Date", PK.fmtDate(note.poDate)],
            ["Cost Center", note.costCenter || ""],
            ["Currency", "INR (Rs.)"]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:32px;">Sl</th>
              <th>Item Code / Specification</th>
              <th class="doc-center" style="width:48px;">UOM</th>
              <th class="doc-num" style="width:72px;">Ordered Qty</th>
              <th class="doc-num" style="width:76px;">Unit Rate</th>
              <th class="doc-num" style="width:88px;">Amount</th>
              <th class="doc-center" style="width:76px;">Due Date</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="7" class="doc-center">No items recorded in order</td></tr>`}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="5" class="doc-num">Sub Total</td>
              <td class="doc-num">${PK.fmtRs(subTotal)}</td>
              <td></td>
            </tr>
            <tr>
              <td colspan="5" class="doc-num">GST @ ${PK.fmtNum(gstPerc, 2)}%</td>
              <td class="doc-num">${PK.fmtRs(gstAmt)}</td>
              <td></td>
            </tr>
            <tr>
              <td colspan="5" class="doc-num">Total Order Value (incl. GST)</td>
              <td class="doc-num">${PK.fmtRs(totalVal)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Order Value in Words</strong>
          ${PK.esc(PK.wordsINR(totalVal))}
        </div>
        ${note.remark ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${PK.esc(note.remark)}</div></div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Accepted by Client", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Customer PO - ${note.poNo}`,
      html: docHtml,
      size: "a4",
      orientation: "portrait"
    });
  }

  dom.btnPrint.addEventListener("click", () => {
    printMfgPo();
  });

  dom.btnClose.addEventListener("click", () => {
    window.closeMfgPO();
  });

  dom.btnX.addEventListener("click", () => {
    window.closeMfgPO();
  });

  // Compact layout (mfgpo-layout.css): Search PO No. joins the button row; wizard-shell's "More Actions" menu
  // gives Find back and sits next to Save. Only with that stylesheet linked, so removing its <link> reverts it.
  function dockChrome() {
    if (!document.querySelector('link[href*="mfgpo-layout.css"]')) return;
    const search = dom.section.querySelector(".mfgpo-search-group");
    const buttons = dom.section.querySelector(".mfgpo-buttons-row");
    if (search && buttons && search.parentElement !== buttons) buttons.prepend(search);
    if (search && dom.btnFind.parentElement !== search) {
      dom.btnFind.classList.remove("erp-more-menu-item");
      dom.btnFind.removeAttribute("role");
      dom.searchNo.after(dom.btnFind);
    }
    const more = dom.section.querySelector(".mfgpo-bottom-bar > .erp-more-actions-wrap");
    if (more) dom.btnSave.after(more);
  }
  window.addEventListener("load", dockChrome);

  // Global methods
  window.getMfgPoContext = function () {
    return {
      poId: currentNote ? Number(currentNote.id || 0) : 0,
      custId: Number(currentNote?.custId || dom.cust?.value || 0),
      poNo: currentNote?.poNo || dom.no?.value?.trim() || "",
      poDate: currentNote?.poDate || dom.date?.value || "",
      costCntrId: Number(currentNote?.costCntrId || dom.cost?.value || 0),
      isOpenPo: Boolean(currentNote?.isOpenPo ?? dom.chkOpen?.checked)
    };
  };

  window.openMfgPO = async function (isNew = false) {
    dockChrome();
    dom.section.hidden = false;
    dom.section.classList.remove("erp-panel-parked");
    if (typeof window.erpActivatePanel === "function") {
      window.erpActivatePanel(dom.section);
    }
    await fetchBundle(0, Boolean(isNew));
    if (!isNew && !currentNote && mode !== "new") {
      await fetchBundle(0, true);
    }
  };

  window.openMfgPoFromQuote = async function (ctx) {
    dockChrome();
    dom.section.hidden = false;
    dom.section.classList.remove("erp-panel-parked");
    if (typeof window.erpActivatePanel === "function") {
      window.erpActivatePanel(dom.section);
    }
    await fetchBundle(0, true);
    if (!ctx) return;
    if (ctx.custId && dom.cust) {
      dom.cust.value = String(ctx.custId);
      dom.cust.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (ctx.quoteNo && dom.rem) {
      const existing = dom.rem.value.trim();
      const refTag = `Ref Quotation: ${ctx.quoteNo}`;
      dom.rem.value = existing ? `${existing} | ${refTag}` : refTag;
    }
    if (Array.isArray(ctx.lines) && ctx.lines.length > 0) {
      const due = (dom.validTo && dom.validTo.value) || (dom.date && dom.date.value) || todayStr();
      const mapped = ctx.lines.map((l, idx) => {
        const match = Array.isArray(meta.items)
          ? meta.items.find((it) => String(it.code || "").trim().toLowerCase() === String(l.code || "").trim().toLowerCase())
          : null;
        const qty = Number(l.moq || l.qty || 0);
        const rate = Number(l.rate || (match ? match.rate : 0) || 0);
        const amt = qty * rate;
        return {
          slno: idx + 1,
          itemId: match ? match.id : (Number(l.itemId) || 0),
          code: l.code || (match ? match.code : ""),
          name: l.name || (match ? match.name : ""),
          uom: l.uom || (match ? (match.uom || match.unit) : "NOS"),
          qty: qty ? String(qty) : "",
          rate: rate ? String(rate) : "",
          discount: "0",
          dueDate: due,
          amount: amt.toFixed(2)
        };
      });
      lines.length = 0;
      mapped.forEach((m) => lines.push(m));
      renderGrid();
      calculateTotalValue();
    }
    if (typeof window.showToast === "function" && ctx.quoteNo) {
      window.showToast(`Carried forward Quotation #${ctx.quoteNo} into Customer Order`, "success");
    }
  };

  window.closeMfgPO = function () {
    dom.section.hidden = true;
  };
})();
