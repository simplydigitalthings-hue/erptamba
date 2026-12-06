(() => {
  let mode = "view"; // "view" | "new" | "modify"
  let currentNote = null;
  let lines = [];
  let isSaving = false;
  let meta = {
    prefix: "",
    customers: [],
    items: [],
    ids: [],
    nextId: 1,
    nextNo: "1 /26-27"
  };

  const dom = {
    section: document.getElementById("quote"),
    btnX: document.getElementById("quote-btn-x"),
    btnClose: document.getElementById("quote-btn-close"),
    btnCorres: document.getElementById("quote-btn-corres"),

    cust: document.getElementById("quote-cust"),
    kindAttn: document.getElementById("quote-kind-attn"),
    kindAttnList: document.getElementById("quote-kind-attn-list"),
    rem: document.getElementById("quote-rem"),

    prefix: document.getElementById("quote-prefix"),
    quoteNo: document.getElementById("quote-no"),
    quoteDate: document.getElementById("quote-date"),
    refEnqNo: document.getElementById("quote-ref-enq-no"),
    refEnqDate: document.getElementById("quote-ref-enq-date"),
    optMfg: document.getElementById("quote-opt-mfg"),
    optLab: document.getElementById("quote-opt-lab"),
    totVal: document.getElementById("quote-tot-val"),

    grid: document.getElementById("quote-grid"),
    gridBody: document.getElementById("quote-grid-body"),
    terms: document.getElementById("quote-terms"),

    searchInput: document.getElementById("quote-search-input"),
    btnFind: document.getElementById("quote-btn-find"),

    btnNew: document.getElementById("quote-btn-new"),
    btnSave: document.getElementById("quote-btn-save"),
    btnModify: document.getElementById("quote-btn-modify"),
    btnDelete: document.getElementById("quote-btn-delete"),

    btnFirst: document.getElementById("quote-btn-first"),
    btnPrev: document.getElementById("quote-btn-prev"),
    btnNext: document.getElementById("quote-btn-next"),
    btnLast: document.getElementById("quote-btn-last"),
    btnPrint: document.getElementById("quote-btn-print")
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

    dom.cust.disabled = !isEdit;
    dom.kindAttn.readOnly = !isEdit;
    dom.rem.readOnly = !isEdit;
    dom.quoteNo.readOnly = !isEdit;
    dom.quoteDate.disabled = !isEdit;
    dom.refEnqNo.readOnly = !isEdit;
    dom.refEnqDate.disabled = !isEdit;
    dom.optMfg.disabled = !isEdit;
    dom.optLab.disabled = !isEdit;
    dom.terms.readOnly = !isEdit;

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
    const addLineBtn = document.getElementById("quote-btn-add-line");
    if (addLineBtn) addLineBtn.disabled = !isEdit;

    renderGrid();
  }

  function populateCustomerSelect() {
    dom.cust.innerHTML = '<option value="">-- Select Customer --</option>';
    for (const c of meta.customers) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      dom.cust.appendChild(opt);
    }
  }

  function renderGrid() {
    dom.gridBody.innerHTML = "";
    const isEdit = (mode === "new" || mode === "modify");

    if (lines.length === 0 && isEdit) {
      lines.push({
        sl: 1,
        itemId: 0,
        code: "",
        name: "",
        uom: "",
        moq: "",
        rate: "",
        amount: "0.00"
      });
    }

    lines.forEach((line, index) => {
      line.sl = index + 1;
      const tr = document.createElement("tr");

      // Col 1: Sl No
      const tdSl = document.createElement("td");
      tdSl.style.textAlign = "center";
      tdSl.style.whiteSpace = "nowrap";
      tdSl.textContent = line.sl;
      tr.appendChild(tdSl);

      // Col 2: Item Code / Part No
      const tdCode = document.createElement("td");
      if (isEdit) {
        const inpCode = document.createElement("input");
        inpCode.type = "text";
        inpCode.className = "quote-grid-input";
        inpCode.value = line.code || "";
        inpCode.setAttribute("list", "quote-items-list");
        inpCode.dataset.field = "code";
        inpCode.dataset.index = index;

        inpCode.addEventListener("change", async () => {
          const val = inpCode.value.trim().toUpperCase();
          inpCode.value = val;
          line.code = val;
          const matched = meta.items.find((it) => it.code.toUpperCase() === val);
          if (matched) {
            if (matched.id !== line.itemId) { line.rate = ""; line.moq = ""; } // a different item must not keep the old item's rate
            line.itemId = matched.id;
            line.name = matched.name;
            line.uom = matched.uom || "";
            const custId = Number(dom.cust.value || 0);
            if (custId && matched.id) {
              try {
                const sug = await apiGet(`/api/quote/item-rate?custId=${custId}&itemId=${matched.id}`);
                if (sug) {
                  if (sug.moq) line.moq = String(sug.moq);
                  if (sug.rate) line.rate = String(sug.rate);
                }
              } catch (e) {
                console.error("item-rate suggest error:", e);
              }
            }
            if (!line.rate && matched.rate) {
              line.rate = String(matched.rate);
            }
            if (!line.moq) line.moq = "1";
            line.amount = fmt2((Number(line.moq) || 0) * (Number(line.rate) || 0));
            recalculateTotal();
            renderGrid();
            // Focus MOQ input
            const nextInp = tr.querySelector('[data-field="moq"]');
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
            const moqInp = tr.querySelector('[data-field="moq"]');
            if (moqInp) moqInp.focus();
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
        inpUom.className = "quote-grid-input";
        inpUom.value = line.uom || "";
        inpUom.dataset.field = "uom";
        inpUom.dataset.index = index;
        inpUom.addEventListener("input", () => {
          line.uom = inpUom.value.trim().toUpperCase();
        });
        inpUom.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const moqInp = tr.querySelector('[data-field="moq"]');
            if (moqInp) moqInp.focus();
          }
        });
        tdUom.appendChild(inpUom);
      } else {
        tdUom.textContent = line.uom || "";
      }
      tr.appendChild(tdUom);

      // Col 5: MOQ
      const tdMoq = document.createElement("td");
      if (isEdit) {
        const inpMoq = document.createElement("input");
        inpMoq.type = "number";
        inpMoq.step = "any";
        inpMoq.className = "quote-grid-input";
        inpMoq.style.textAlign = "right";
        inpMoq.value = line.moq || "";
        inpMoq.dataset.field = "moq";
        inpMoq.dataset.index = index;

        const updateMoq = () => {
          line.moq = inpMoq.value;
          line.amount = fmt2((Number(line.moq) || 0) * (Number(line.rate) || 0));
          const amtTd = tr.querySelector('[data-field="amount"]');
          if (amtTd) amtTd.textContent = line.amount;
          recalculateTotal();
        };

        inpMoq.addEventListener("input", updateMoq);
        inpMoq.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            const rateInp = tr.querySelector('[data-field="rate"]');
            if (rateInp) rateInp.focus();
          }
        });
        tdMoq.appendChild(inpMoq);
      } else {
        tdMoq.style.textAlign = "right";
        tdMoq.textContent = line.moq || "";
      }
      tr.appendChild(tdMoq);

      // Col 6: Rate
      const tdRate = document.createElement("td");
      if (isEdit) {
        const inpRate = document.createElement("input");
        inpRate.type = "number";
        inpRate.step = "any";
        inpRate.className = "quote-grid-input";
        inpRate.style.textAlign = "right";
        inpRate.value = line.rate || "";
        inpRate.dataset.field = "rate";
        inpRate.dataset.index = index;

        const updateRate = () => {
          line.rate = inpRate.value;
          line.amount = fmt2((Number(line.moq) || 0) * (Number(line.rate) || 0));
          const amtTd = tr.querySelector('[data-field="amount"]');
          if (amtTd) amtTd.textContent = line.amount;
          recalculateTotal();
        };

        inpRate.addEventListener("input", updateRate);
        inpRate.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            updateRate();
            if (index === lines.length - 1) {
              lines.push({
                sl: lines.length + 1,
                itemId: 0,
                code: "",
                name: "",
                uom: "",
                moq: "",
                rate: "",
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
        tdRate.appendChild(inpRate);
      } else {
        tdRate.style.textAlign = "right";
        tdRate.textContent = line.rate || "";
      }
      tr.appendChild(tdRate);

      // Col 7: Amount
      const tdAmt = document.createElement("td");
      tdAmt.style.textAlign = "right";
      tdAmt.dataset.field = "amount";
      tdAmt.textContent = line.amount || fmt2((Number(line.moq) || 0) * (Number(line.rate) || 0));
      tr.appendChild(tdAmt);

      // Col 8: Row Delete Action
      const tdAct = document.createElement("td");
      tdAct.style.textAlign = "center";
      if (isEdit) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "quote-row-del erp-row-del";
        delBtn.title = "Delete row";
        delBtn.textContent = "×";
        delBtn.addEventListener("click", () => {
          if (lines.length <= 1) {
            lines[0] = { sl: 1, itemId: 0, code: "", name: "", uom: "", moq: "", rate: "", amount: "0.00" };
          } else {
            lines.splice(index, 1);
          }
          recalculateTotal();
          renderGrid();
        });
        tdAct.appendChild(delBtn);
      }
      tr.appendChild(tdAct);

      dom.gridBody.appendChild(tr);
    });

    // Add datalist for items if not present
    let itemsDatalist = document.getElementById("quote-items-list");
    if (!itemsDatalist) {
      itemsDatalist = document.createElement("datalist");
      itemsDatalist.id = "quote-items-list";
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

  function recalculateTotal() {
    let sum = 0;
    for (const l of lines) {
      const amt = (Number(l.moq) || 0) * (Number(l.rate) || 0);
      sum += amt;
    }
    dom.totVal.value = fmt2(sum);
    return sum;
  }

  function renderNote(note) {
    clearAllFlags();
    currentNote = note;
    if (!note) {
      dom.cust.value = "";
      dom.kindAttn.value = "";
      dom.kindAttnList.innerHTML = "";
      dom.rem.value = "";
      dom.prefix.value = meta.prefix || "";
      dom.quoteNo.value = "";
      dom.quoteDate.value = todayStr();
      dom.refEnqNo.value = "";
      dom.refEnqDate.value = todayStr();
      dom.optMfg.checked = true;
      dom.totVal.value = "0.00";
      dom.terms.value = "";
      lines = [];
      setMode("view");
      updateCorresButton(0, 0);
      return;
    }

    dom.prefix.value = meta.prefix || "";
    dom.cust.value = note.custId || "";
    dom.kindAttn.value = note.attn || "";
    dom.rem.value = note.remark || "";
    dom.quoteNo.value = note.no || "";
    dom.quoteDate.value = note.date || todayStr();
    dom.refEnqNo.value = note.refEnqNo || "";
    dom.refEnqDate.value = note.refEnqDate || todayStr();
    if (note.mfgOrLab !== false) {
      dom.optMfg.checked = true;
    } else {
      dom.optLab.checked = true;
    }
    dom.terms.value = note.body || "";
    dom.totVal.value = fmt2(note.totVal || 0);

    lines = (note.lines || []).map((l, idx) => ({
      sl: idx + 1,
      itemId: l.itemId || 0,
      code: l.code || "",
      name: l.name || "",
      uom: l.uom || "",
      moq: String(l.moq ?? ""),
      rate: String(l.rate ?? ""),
      amount: fmt2((Number(l.moq) || 0) * (Number(l.rate) || 0))
    }));

    setMode("view");
    updateCorresCount(note.no);
  }

  async function updateCorresCount(quoteNo) {
    if (!quoteNo) {
      updateCorresButton(0, 0);
      return;
    }
    try {
      const data = await apiGet(`/api/corres/count?for=${encodeURIComponent("Quote")}&ref=${encodeURIComponent(quoteNo)}`);
      updateCorresButton(data.current || 0, data.total || 0);
    } catch {
      updateCorresButton(0, 0);
    }
  }

  function updateCorresButton(curr, tot) {
    dom.btnCorres.textContent = `Correspondences (${curr} / ${tot})`;
  }

  async function loadCustomerAttentionsAndTerms(custId) {
    if (!custId) {
      dom.kindAttnList.innerHTML = "";
      return;
    }
    try {
      const data = await apiGet(`/api/quote/customer-info?custId=${custId}`);
      dom.kindAttnList.innerHTML = "";
      if (Array.isArray(data.attentions)) {
        for (const a of data.attentions) {
          const opt = document.createElement("option");
          opt.value = a;
          dom.kindAttnList.appendChild(opt);
        }
      }
      if (mode === "new") {
        if (data.attentions && data.attentions.length > 0) {
          dom.kindAttn.value = data.attentions[0];
        }
        if (data.lastTerms) {
          dom.terms.value = data.lastTerms;
        }
      }
    } catch (e) {
      console.error("loadCustomerAttentions error:", e);
    }
  }

  async function fetchBundle(targetId, isNew = false, quoteNoParam = "") {
    if (dom.section && isNew) dom.section.dataset.openingNew = "1";
    try {
      let url = "/api/quote";
      if (isNew) {
        url += "?new=1";
      } else if (targetId) {
        url += `?id=${targetId}`;
      } else if (quoteNoParam) {
        url += `?quoteNo=${encodeURIComponent(quoteNoParam)}`;
      }

      const data = await apiGet(url);
      if (data.error) {
        alert(data.error);
        return null;
      }

      meta.prefix = data.prefix || "";
      meta.customers = data.customers || [];
      meta.items = data.items || [];
      meta.ids = data.ids || [];
      meta.nextId = data.nextId;
      meta.nextNo = data.nextNo;

      populateCustomerSelect();

      if (!isNew && !data.note && meta.ids.length === 0) {
        isNew = true;
      }

      if (isNew) {
        clearAllFlags();
        currentNote = null;
        dom.prefix.value = meta.prefix;
        dom.cust.value = "";
        dom.kindAttn.value = "";
        dom.kindAttnList.innerHTML = "";
        dom.rem.value = "";
        dom.quoteNo.value = meta.nextNo || "1 /26-27";
        dom.quoteDate.value = todayStr();
        dom.refEnqNo.value = "";
        dom.refEnqDate.value = todayStr();
        dom.optMfg.checked = true;
        dom.totVal.value = "0.00";
        dom.terms.value = "";
        lines = [{
          sl: 1,
          itemId: 0,
          code: "",
          name: "",
          uom: "",
          moq: "",
          rate: "",
          amount: "0.00"
        }];
        setMode("new");
        updateCorresButton(0, 0);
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
    loadCustomerAttentionsAndTerms(custId);
  });

  dom.totVal.addEventListener("dblclick", () => {
    recalculateTotal();
  });

  // Sequential Enter Progression
  dom.cust.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.kindAttn.focus();
    }
  });

  dom.kindAttn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.rem.focus();
    }
  });

  dom.rem.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.quoteNo.focus();
    }
  });

  dom.quoteNo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.refEnqNo.focus();
    }
  });

  dom.refEnqNo.addEventListener("keydown", (e) => {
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

  // Entry errors: header ones inside the field label, item ones on the row (quote-layout.css), never as a pop-up.
  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    const noteId = el.getAttribute("aria-describedby");
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    if (noteId) document.getElementById(noteId)?.remove();
    const row = el.closest("tr.quote-row-bad");
    if (row && !row.querySelector('[aria-invalid="true"]')) row.classList.remove("quote-row-bad");
  }

  function flagField(el, message) {
    clearFlag(el);
    const note = document.createElement("span");
    note.className = "quote-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    (dom.section.querySelector(`label[for="${el.id}"]`) || el.closest(".quote-form-row")?.querySelector("label") || el.parentElement).appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
    return el;
  }

  function flagRow(idx, field, message) {
    const row = dom.gridBody.rows[idx];
    if (!row) return null;
    const note = document.createElement("div");
    note.className = "quote-row-msg";
    note.id = `quote-row-${idx}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    row.classList.add("quote-row-bad");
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
    dom.gridBody.querySelectorAll(".quote-row-msg").forEach((n) => n.remove());
    dom.gridBody.querySelectorAll("tr.quote-row-bad").forEach((tr) => tr.classList.remove("quote-row-bad"));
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
    const quoteNo = dom.quoteNo.value.trim();
    const filteredLines = lines.filter((l) => l.code.trim() !== "");

    const problems = []; // focus targets, in screen order
    if (!custId) problems.push(flagField(dom.cust, "Choose the customer."));
    if (!quoteNo) problems.push(flagField(dom.quoteNo, "Enter the quotation number."));
    if (filteredLines.length === 0) {
      problems.push(flagRow(0, "code", "Add at least one item: type its code or press F5 for the Item Master."));
    }
    lines.forEach((l, idx) => {
      if (!l.code.trim()) return;
      const sl = idx + 1;
      const matched = meta.items.find((it) => it.code.toUpperCase() === l.code.trim().toUpperCase());
      const moq = Number(l.moq || 0);
      const rate = Number(l.rate || 0);
      if (!matched || !l.name.trim()) problems.push(flagRow(idx, "code", `Row ${sl}: item ${l.code.trim()} is not in the Item Master (F5 to add it).`));
      else if (!l.uom.trim()) problems.push(flagRow(idx, "uom", `Row ${sl}: enter the unit, e.g. NOS or KG.`));
      else if (!(moq > 0) || !Number.isFinite(moq)) problems.push(flagRow(idx, "moq", `Row ${sl}: enter the minimum order quantity.`));
      else if (!(rate > 0) || !Number.isFinite(rate)) problems.push(flagRow(idx, "rate", `Row ${sl}: enter the rate.`));
    });
    if (problems.length) {
      dom.btnSave.dataset.problems = String(problems.length);
      problems.find(Boolean)?.focus();
      return;
    }

    const totVal = recalculateTotal();

    const confirmMsg = (mode === "new") ? "Are You Sure To Save ?" : "Are You Sure To Modify ?";
    const okSave = typeof window.erpConfirm === "function"
      ? await window.erpConfirm({ title: "Save Quotation", message: confirmMsg, confirmLabel: "Save" })
      : confirm(confirmMsg);
    if (!okSave) return;

    const payload = {
      isNew: (mode === "new"),
      quoteId: currentNote ? currentNote.id : 0,
      custId,
      kindAttn: dom.kindAttn.value.trim(),
      remark: dom.rem.value.trim(),
      quoteNo,
      quoteDate: dom.quoteDate.value,
      refEnqNo: dom.refEnqNo.value.trim(),
      refEnqDate: dom.refEnqDate.value,
      mfgOrLab: dom.optMfg.checked,
      body: dom.terms.value.trim(),
      totVal,
      lines: filteredLines
    };

    const res = await apiPost("/api/quote/save", payload);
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

    const res = await apiPost("/api/quote/delete", { quoteId: currentNote.id });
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
    const qNo = dom.searchInput.value.trim();
    if (!qNo) {
      alert("Enter the Quotation Number..... ");
      dom.searchInput.focus();
      return;
    }
    await fetchBundle(0, false, qNo);
  });

  document.getElementById("quote-btn-add-line")?.addEventListener("click", () => {
    if (mode !== "new" && mode !== "modify") return;
    lines.push({
      sl: lines.length + 1,
      itemId: 0,
      code: "",
      name: "",
      uom: "",
      moq: "",
      rate: "",
      amount: "0.00"
    });
    renderGrid();
    const newRow = dom.gridBody.rows[lines.length - 1];
    const nextCode = newRow && newRow.querySelector('[data-field="code"]');
    if (nextCode) nextCode.focus();
  });

  // Correspondences & Print & Close
  dom.btnCorres.addEventListener("click", () => {
    if (window.openCorres) {
      window.openCorres("Quote", dom.quoteNo.value || "Quote");
    } else {
      alert("Correspondences module");
    }
  });

  async function printQuote() {
    const qNo = currentNote ? (currentNote.no || currentNote.quoteNo || dom.quoteNo?.value || "") : "";
    if (!currentNote || !qNo) {
      if (typeof window.showToast === "function") window.showToast("No Quotation record loaded to print.", "warning");
      else alert("No Quotation record loaded to print.");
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
    const quoteFullNo = `${(dom.prefix?.value || "")} ${qNo}`.trim();

    const rowsHtml = (note.lines || lines || []).map((l, i) => {
      const amt = Number(l.amount || (Number(l.moq || 0) * Number(l.rate || 0)));
      return `
        <tr>
          <td class="doc-center">${i + 1}</td>
          <td>
            <div class="doc-item-code">${PK.esc(l.code || l.itemCode || "")}</div>
            <div class="doc-item-desc">${PK.esc(l.name || l.itemName || "")}</div>
          </td>
          <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
          <td class="doc-num"><strong>${l.moq ? PK.fmtNum(l.moq, 2) : "-"}</strong></td>
          <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
          <td class="doc-num"><strong>${PK.fmtNum(amt, 2)}</strong></td>
        </tr>
      `;
    }).join("");

    const totalVal = Number(note.totVal || (note.lines || lines || []).reduce((sum, l) => sum + Number(l.amount || (Number(l.moq || 0) * Number(l.rate || 0))), 0));

    const termsPairs = [
      ["Payment Terms", note.payment],
      ["Delivery Schedule", note.delivery],
      ["Packing & Forwarding", note.packing],
      ["Freight / Dispatch", note.freight],
      ["Terms & Conditions", note.body || ""] // note.remark is internal-only, so it is not printed
    ];

    const docHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Commercial Proposal", title: "QUOTATION", subtitle: quoteFullNo })}
        <div class="doc-meta-grid">
          ${PK.partyCard("Customer / Party", {
            name: cust.name || dom.cust?.selectedOptions?.[0]?.textContent?.trim() || "-",
            address: cust.address || cust.addr || "",
            gstin: cust.gstin || "",
            attn: note.attn || note.kindAttn || ""
          })}
          ${PK.metaCard("Quotation Metadata", [
            ["Quotation No.", quoteFullNo, true],
            ["Quotation Date", PK.fmtDate(note.date || note.quoteDate)],
            ["Customer Enquiry", (note.refEnqNo || note.enqRef) ? `${note.refEnqNo || note.enqRef}${(note.refEnqDate || note.enqDate) ? " Dt " + PK.fmtDate(note.refEnqDate || note.enqDate) : ""}` : ""],
            ["Offer Validity", note.validity || ""]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:32px;">Sl</th>
              <th>Item Code / Specification</th>
              <th class="doc-center" style="width:52px;">UOM</th>
              <th class="doc-num" style="width:72px;">MOQ / Qty</th>
              <th class="doc-num" style="width:82px;">Rate (Rs.)</th>
              <th class="doc-num" style="width:94px;">Amount (Rs.)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="6" class="doc-center">No items quoted</td></tr>`}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="5" class="doc-num">Total Quotation Value (Excl. Taxes Unless Stated)</td>
              <td class="doc-num">${PK.fmtRs(totalVal)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Quoted Value in Words</strong>
          ${PK.esc(PK.wordsINR(totalVal))}
        </div>
        <div class="doc-bank-terms-grid">
          <div class="doc-card">
            <div class="doc-card-label">Commercial Terms &amp; Conditions</div>
            <table class="doc-kv-table">${PK.kvRows(termsPairs)}</table>
          </div>
          ${PK.bankBox(comp)}
        </div>
        ${PK.signatures(comp, { leftLabel: "Customer Confirmation & Acceptance", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Quotation - ${quoteFullNo}`,
      html: docHtml,
      size: "a4",
      orientation: "portrait"
    });
  }

  dom.btnPrint.addEventListener("click", () => {
    printQuote();
  });

  dom.btnClose.addEventListener("click", () => {
    window.closeQuote();
  });

  dom.btnX.addEventListener("click", () => {
    window.closeQuote();
  });

  // Compact layout (quote-layout.css): Search Quote No. joins the button row.
  // Only with that stylesheet linked, so removing its <link> reverts the layout completely.
  function dockChrome() {
    if (!document.querySelector('link[href*="quote-layout.css"]')) return;
    const search = dom.section.querySelector(".quote-search-group");
    const buttons = dom.section.querySelector(".quote-buttons-row");
    if (search && buttons && search.parentElement !== buttons) buttons.prepend(search);
    // wizard-shell's "More Actions" menu swallows Find (it is not in its keep-visible list): give it back to the search box
    if (search && dom.btnFind.parentElement !== search) {
      dom.btnFind.classList.remove("erp-more-menu-item");
      dom.btnFind.removeAttribute("role");
      search.appendChild(dom.btnFind);
    }
    // ...and the menu button lands on its own row above the footer: put it next to Save instead
    const more = dom.section.querySelector(".quote-bottom-bar > .erp-more-actions-wrap");
    if (more) dom.btnSave.after(more);
  }
  window.addEventListener("load", dockChrome);

  // Global methods
  window.openQuote = async function (isNew = false) {
    dockChrome();
    dom.section.hidden = false;
    await fetchBundle(0, Boolean(isNew));
    if (!isNew && !currentNote && mode !== "new") {
      await fetchBundle(0, true);
    }
  };

  window.getQuoteContext = function () {
    return {
      custId: Number(dom.cust?.value || 0),
      quoteNo: currentNote ? (currentNote.no || currentNote.quoteNo || dom.quoteNo?.value || "") : (dom.quoteNo?.value || ""),
      quoteDate: dom.quoteDate?.value || "",
      rem: dom.rem?.value || "",
      lines: (currentNote?.lines || lines || []).map((l) => ({ ...l }))
    };
  };

  window.closeQuote = function () {
    dom.section.hidden = true;
  };
})();
