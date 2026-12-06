(() => {
  let mode = "view"; // "view" | "new" | "edit"
  let currentNote = null;
  let lines = [];
  let meta = {
    customers: [],
    costCenters: [],
    items: [],
    ids: [],
    nextId: 1
  };

  const dom = {
    section: document.getElementById("labour-po"),
    btnX: document.getElementById("labpo-btn-x"),
    btnClose: document.getElementById("labpo-btn-close"),
    btnCorres: document.getElementById("labpo-btn-corres"),

    chkOpen: document.getElementById("labpo-chk-open"),
    chkSch: document.getElementById("labpo-chk-sch"),

    cust: document.getElementById("labpo-cust"),
    cost: document.getElementById("labpo-cost"),
    payterm: document.getElementById("labpo-payterm"),
    rem: document.getElementById("labpo-rem"),

    no: document.getElementById("labpo-no"),
    date: document.getElementById("labpo-date"),
    validFrom: document.getElementById("labpo-valid-from"),
    validTo: document.getElementById("labpo-valid-to"),
    val: document.getElementById("labpo-val"),

    gridBody: document.getElementById("labpo-grid-body"),

    lineForm: document.getElementById("labpo-line-form"),
    lineItem: document.getElementById("labpo-line-item"),
    lineUom: document.getElementById("labpo-line-uom"),
    lineQty: document.getElementById("labpo-line-qty"),
    lineRate: document.getElementById("labpo-line-rate"),
    lineDisc: document.getElementById("labpo-line-disc"),
    lineDue: document.getElementById("labpo-line-due"),
    btnAddLine: document.getElementById("labpo-btn-add-line"),

    searchNo: document.getElementById("labpo-search-no"),
    btnFind: document.getElementById("labpo-btn-find"),
    followupNo: document.getElementById("labpo-followup-no"),
    chkFollowup: document.getElementById("labpo-chk-followup"),

    btnNew: document.getElementById("labpo-btn-new"),
    btnSave: document.getElementById("labpo-btn-save"),
    btnModify: document.getElementById("labpo-btn-modify"),
    btnDelete: document.getElementById("labpo-btn-delete"),
    btnFirst: document.getElementById("labpo-btn-first"),
    btnPrev: document.getElementById("labpo-btn-prev"),
    btnNext: document.getElementById("labpo-btn-next"),
    btnLast: document.getElementById("labpo-btn-last"),
    btnPrint: document.getElementById("labpo-btn-print")
  };
  const flags = window.erpFlags(dom.section, dom.btnSave); // inline Save errors (window-kit.js)

  function fmt2(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(2) : "0.00";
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

    dom.chkOpen.disabled = !isEdit;
    dom.chkSch.disabled = !isEdit;

    dom.cust.disabled = !isEdit;
    dom.cost.disabled = !isEdit;
    dom.payterm.readOnly = !isEdit;
    dom.rem.readOnly = !isEdit;

    dom.no.readOnly = !isEdit;
    dom.date.readOnly = !isEdit;
    dom.validFrom.readOnly = !isEdit;
    dom.validTo.readOnly = !isEdit;
    dom.val.readOnly = !isEdit;

    dom.chkFollowup.disabled = !isEdit;
    dom.followupNo.readOnly = !isEdit;

    if (dom.lineForm) {
      dom.lineForm.style.display = isEdit ? "flex" : "none";
    }

    dom.btnSave.disabled = !isEdit;
    dom.btnModify.disabled = isEdit || !currentNote;
    dom.btnDelete.disabled = isEdit || !currentNote;
    dom.btnNew.disabled = (mode === "new");

    renderLines();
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

    // Items
    dom.lineItem.innerHTML = '<option value="">-- Select Item --</option>';
    for (const it of meta.items) {
      const opt = document.createElement("option");
      opt.value = it.id;
      opt.textContent = `${it.code} - ${it.name}`;
      opt.dataset.code = it.code;
      opt.dataset.name = it.name;
      opt.dataset.uom = it.uom;
      opt.dataset.rate = it.rate;
      dom.lineItem.appendChild(opt);
    }
  }

  function renderLines() {
    dom.gridBody.innerHTML = "";
    if (lines.length === 0) {
      dom.gridBody.innerHTML = `<tr><td colspan="9" style="text-align:center; color:#777; font-style:italic; padding:12px;">No items in Work Order.</td></tr>`;
      return;
    }

    lines.forEach((l, idx) => {
      const tr = document.createElement("tr");
      const isEdit = (mode === "new" || mode === "edit");

      tr.innerHTML = `
        <td style="text-align: center;">${idx + 1}</td>
        <td><b>${escapeHtml(l.code || "")}</b></td>
        <td>${escapeHtml(l.name || "")}</td>
        <td style="text-align: center;">${escapeHtml(l.uom || "")}</td>
        <td style="text-align: right;">${fmt2(l.qty)}</td>
        <td style="text-align: right;">${fmt2(l.rate)}</td>
        <td style="text-align: right;">${fmt2(l.discount)}</td>
        <td style="text-align: center;">${escapeHtml(l.dueDate || "")}</td>
        <td style="text-align: center;">
          ${isEdit ? `<button type="button" class="btn labpo-row-del" data-idx="${idx}" style="color:red; font-weight:bold; padding:0 4px; font-size:10px;">×</button>` : "-"}
        </td>
      `;

      dom.gridBody.appendChild(tr);
    });

    if (mode === "new" || mode === "edit") {
      dom.gridBody.querySelectorAll(".labpo-row-del").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const i = Number(btn.dataset.idx);
          lines.splice(i, 1);
          renderLines();
          recalcVal();
        });
      });
    }
  }

  function recalcVal() {
    let sum = 0;
    for (const l of lines) {
      const q = Number(l.qty || 0);
      const r = Number(l.rate || 0);
      const d = Number(l.discount || 0);
      sum += (q * r) * (1 - d / 100);
    }
    dom.val.value = fmt2(sum);
  }

  function renderNote(note) {
    currentNote = note;
    if (!note) {
      dom.chkOpen.checked = false;
      dom.chkSch.checked = false;
      dom.cust.value = "";
      dom.cost.value = "";
      dom.payterm.value = "";
      dom.rem.value = "";
      dom.no.value = "";
      const today = window.erpToday();
      dom.date.value = today;
      dom.validFrom.value = today;
      dom.validTo.value = today;
      dom.val.value = "0.00";
      dom.chkFollowup.checked = false;
      dom.followupNo.value = "1";
      lines = [];
      renderLines();
      setMode("view");
      updateCorresButton(0, 0);
      return;
    }

    dom.chkOpen.checked = note.isOpenPo === true;
    dom.chkSch.checked = note.isSchPo === true;
    dom.cust.value = note.custId || "";
    dom.cost.value = note.costCntrId || "";
    dom.payterm.value = note.payTerm || "";
    dom.rem.value = note.remark || "";
    dom.no.value = note.poNo || "";
    dom.date.value = note.poDate || "";
    dom.validFrom.value = note.validFrom || "";
    dom.validTo.value = note.validTo || "";
    dom.val.value = fmt2(note.purchVal || 0);
    dom.chkFollowup.checked = Boolean(note.mfgPoFollowupNo);
    dom.followupNo.value = note.mfgPoFollowupNo || "1";

    lines = (note.lines || []).map((l) => ({ ...l }));
    renderLines();
    setMode("view");
    refreshCorresCount(note.poNo);
  }

  async function refreshCorresCount(ref) {
    if (!ref) {
      updateCorresButton(0, 0);
      return;
    }
    try {
      const data = await apiGet(`/api/corres/count?for=${encodeURIComponent("LabourPO")}&ref=${encodeURIComponent(ref)}`);
      updateCorresButton(data.current || 0, data.total || 0);
    } catch {
      updateCorresButton(0, 0);
    }
  }

  function updateCorresButton(curr, tot) {
    if (dom.btnCorres) dom.btnCorres.textContent = `Correspondences (${curr}/${tot})`;
  }

  async function fetchBundle(id, isNew, poNo) {
    let q = "";
    if (isNew) q = "?new=1";
    else if (id) q = `?id=${encodeURIComponent(id)}`;
    else if (poNo) q = `?poNo=${encodeURIComponent(poNo)}`;

    const data = await apiGet(`/api/labour-po${q}`);
    if (data.error) {
      alert(data.error);
      return false;
    }

    meta.customers = data.customers || [];
    meta.costCenters = data.costCenters || [];
    meta.items = data.items || [];
    meta.ids = data.ids || [];
    meta.nextId = data.nextId || 1;

    populateDropdowns();

    if (isNew) {
      currentNote = null;
      dom.chkOpen.checked = false;
      dom.chkSch.checked = false;
      dom.cust.value = "";
      if (meta.costCenters.length > 0) dom.cost.value = meta.costCenters[0].id;
      dom.payterm.value = "30 Days Net";
      dom.rem.value = "";
      dom.no.value = "";
      const today = window.erpToday();
      dom.date.value = today;
      dom.validFrom.value = today;
      dom.validTo.value = today;
      dom.val.value = "0.00";
      dom.chkFollowup.checked = false;
      dom.followupNo.value = "1";
      lines = [];
      renderLines();
      setMode("new");
      updateCorresButton(0, 0);
      return true;
    }

    if (data.note) {
      renderNote(data.note);
    } else if (meta.ids.length > 0) {
      await fetchBundle(meta.ids[meta.ids.length - 1], false);
    } else {
      renderNote(null);
    }
    return true;
  }

  // Double click value field to calculate sum of items (txtVal_DblClick)
  dom.val.addEventListener("dblclick", () => {
    recalcVal();
  });

  // Line item change updates UOM, Rate, Due Date
  dom.lineItem.addEventListener("change", () => {
    const chosen = dom.lineItem.selectedOptions[0];
    if (!chosen || !chosen.value) {
      dom.lineUom.value = "";
      dom.lineRate.value = "";
      return;
    }
    dom.lineUom.value = chosen.dataset.uom || "";
    dom.lineRate.value = chosen.dataset.rate || "0.00";
    if (dom.validTo.value) dom.lineDue.value = dom.validTo.value;
  });

  // Add Item to grid
  dom.btnAddLine.addEventListener("click", () => {
    const chosen = dom.lineItem.selectedOptions[0];
    if (!chosen || !chosen.value) {
      alert("Select an Item first.");
      return;
    }
    const qty = Number(dom.lineQty.value || 0);
    if (qty <= 0) {
      alert("Enter a valid Quantity.");
      dom.lineQty.focus();
      return;
    }
    const rate = Number(dom.lineRate.value || 0);
    const disc = Number(dom.lineDisc.value || 0);
    const amt = (qty * rate * (1 - disc / 100)).toFixed(2);

    lines.push({
      itemId: Number(chosen.value),
      code: chosen.dataset.code || "",
      name: chosen.dataset.name || "",
      uom: dom.lineUom.value || "",
      qty,
      rate,
      discount: disc,
      amount: amt,
      dueDate: dom.lineDue.value || dom.validTo.value || ""
    });

    dom.lineItem.value = "";
    dom.lineUom.value = "";
    dom.lineQty.value = "";
    dom.lineRate.value = "";
    dom.lineDisc.value = "0";

    renderLines();
    recalcVal();
  });

  // Toolbar Actions
  dom.btnNew.addEventListener("click", async () => {
    await fetchBundle(null, true);
  });

  dom.btnModify.addEventListener("click", () => {
    if (!currentNote) return;
    setMode("edit");
  });

  dom.btnSave.addEventListener("click", async () => {
    const custId = Number(dom.cust.value || 0);
    if (!custId) {
      return flags.stop(dom.cust, "Choose the customer.");
    }

    const poNo = dom.no.value.trim();
    if (!poNo) {
      return flags.stop(dom.no, "Enter the work order number.");
    }

    const costCntrId = Number(dom.cost.value || 0);
    if (!costCntrId) {
      return flags.stop(dom.cost, "Choose the cost center.");
    }

    const isOpenPo = dom.chkOpen.checked;
    const isSchPo = dom.chkSch.checked;
    const purchVal = Number(dom.val.value || 0);

    if (!isOpenPo && purchVal <= 0) {
      return flags.stop(dom.val, "Enter the work order value (double-click the box to total the items).");
    }

    if (!lines.length) {
      return flags.stop(dom.lineItem, "Add at least one item before saving."); // it saved work orders with no items
    }

    if (!confirm("Are You Sure To Save ?")) return;

    const payload = {
      isNew: (mode === "new"),
      poId: currentNote ? currentNote.id : 0,
      custId,
      isOpenPo,
      isSchPo,
      poNo,
      poDate: dom.date.value || null,
      validFrom: dom.validFrom.value || null,
      validTo: dom.validTo.value || null,
      costCntrId,
      remark: dom.rem.value.trim(),
      payTerm: dom.payterm.value.trim(),
      purchVal,
      followupDate: dom.chkFollowup.checked ? (dom.date.value || null) : null,
      mfgPoFollowupNo: dom.chkFollowup.checked ? dom.followupNo.value.trim() : "",
      lines: lines.map((l, idx) => ({
        slno: idx + 1,
        itemId: l.itemId,
        uom: l.uom,
        qty: Number(l.qty || 0),
        rate: Number(l.rate || 0),
        discount: Number(l.discount || 0),
        dueDate: l.dueDate || null
      }))
    };

    const res = await apiPost("/api/labour-po/save", payload);
    if (res.error) {
      alert(res.error);
      return;
    }

    if (typeof window.showToast === "function") window.showToast(res.message || "Work order saved.", "success");
    else alert(res.message || "Record Saved .");
    await fetchBundle(res.note ? res.note.id : null, false, poNo);
  });

  dom.btnDelete.addEventListener("click", async () => {
    if (!currentNote) return;
    if (!confirm("Are you sure you want to DELETE this Work Order?")) return;

    const res = await apiPost("/api/labour-po/delete", { poId: currentNote.id });
    if (res.error) {
      alert(res.error);
      return;
    }

    alert(res.message || "Record Deleted.");
    await fetchBundle(null, false);
  });

  // Navigation
  function getCurrentIndex() {
    if (!currentNote) return -1;
    return meta.ids.indexOf(currentNote.id);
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
      alert("Enter the Work Order Number to search.");
      return;
    }
    await fetchBundle(0, false, query);
  });

  // Print Preview
  dom.btnPrint.addEventListener("click", async () => {
    if (!currentNote) {
      alert("No data to Print...");
      return;
    }
    const rawComp = await apiGet("/api/print-head");
    if (rawComp.error) {
      alert(rawComp.error);
      return;
    }

    const PK = window.PrintKit;
    const comp = PK.companyContext(rawComp);
    const html = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Job Work Order", title: "LABOUR WORK ORDER (INWARDS)", subtitle: currentNote.poNo, copyLabel: "WORK ORDER COPY" })}
        <div class="doc-meta-grid">
          ${PK.partyCard("Customer Details", {
            name: currentNote.custName || "-",
            address: currentNote.custAddr || "",
            phone: currentNote.custContact || ""
          })}
          ${PK.metaCard("Work Order Reference", [
            ["Work Order No.", currentNote.poNo, true],
            ["Work Order Date", PK.fmtDate(currentNote.poDate)],
            ["Valid Period", `${PK.fmtDate(currentNote.validFrom)} to ${PK.fmtDate(currentNote.validTo)}`],
            ["PO Type", currentNote.isOpenPo ? "Open PO" : (currentNote.isSchPo ? "Scheduled PO" : "Regular PO")],
            ["Payment Terms", currentNote.payTerm || ""]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:32px;">Sl</th>
              <th>Part No. / Component Name</th>
              <th class="doc-center" style="width:48px;">UOM</th>
              <th class="doc-num" style="width:66px;">Qty</th>
              <th class="doc-num" style="width:74px;">Rate (Rs.)</th>
              <th class="doc-num" style="width:54px;">Disc %</th>
              <th class="doc-num" style="width:88px;">Amount (Rs.)</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map((l, i) => `
              <tr>
                <td class="doc-center">${i + 1}</td>
                <td><div class="doc-item-code">${PK.esc(l.code || "")}</div><div class="doc-item-desc">${PK.esc(l.name || "")}</div></td>
                <td class="doc-center">${PK.esc(l.uom || "")}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
                <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
                <td class="doc-num">${Number(l.discount || 0) ? PK.fmtNum(l.discount, 2) + "%" : "-"}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.amount, 2)}</strong></td>
              </tr>
            `).join("")}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="6" class="doc-num">Total Work Order Value</td>
              <td class="doc-num">${PK.fmtRs(currentNote.purchVal)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Work Order Value in Words</strong>
          ${PK.esc(PK.wordsINR(currentNote.purchVal))}
        </div>
        ${currentNote.remark ? `<div class="doc-card doc-card--tinted" style="margin-bottom:8px;"><div class="doc-card-label">Remarks</div><div class="doc-terms-list">${PK.esc(currentNote.remark)}</div></div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Customer Seal & Signature", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Labour Work Order - ${currentNote.poNo}`,
      html,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "WORK ORDER COPY"
    });
  });

  dom.btnX.addEventListener("click", () => window.closeLabourPO());
  dom.btnClose.addEventListener("click", () => window.closeLabourPO());

  // Window openers
  window.openLabourPO = async function () {
    if (window.closeCompany) window.closeCompany();
    if (window.closeProdn) window.closeProdn();
    if (window.closeScn) window.closeScn();
    if (window.closeAssm) window.closeAssm();
    if (window.closeMat) window.closeMat();
    if (window.closeQuote) window.closeQuote();
    if (window.closeMfgPO) window.closeMfgPO();
    if (window.closeDC) window.closeDC();
    if (window.closeInvoiceMfg) window.closeInvoiceMfg();

    dom.section.hidden = false;
    await fetchBundle(null, false);
    if (!currentNote && meta.ids.length === 0) {
      await fetchBundle(null, true);
    }
  };

  window.closeLabourPO = function () {
    dom.section.hidden = true;
  };
})();
