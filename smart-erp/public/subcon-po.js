(() => {
  let mode = "view"; // "view" | "new" | "edit"
  let currentNote = null;
  let lines = [];
  let meta = {
    suppliers: [],
    costCenters: [],
    items: [],
    ids: [],
    nextId: 1,
    prefixWO: ""
  };

  const dom = {
    section: document.getElementById("subcon-po"),
    btnX: document.getElementById("subconpo-btn-x"),
    btnClose: document.getElementById("subconpo-btn-close"),
    btnCorres: document.getElementById("subconpo-btn-corres"),

    chkOpen: document.getElementById("subconpo-chk-open"),
    chkSch: document.getElementById("subconpo-chk-sch"),
    stampCancelled: document.getElementById("subconpo-stamp-cancelled"),

    // Supplier details
    supp: document.getElementById("subconpo-supp"),
    kindAttn: document.getElementById("subconpo-kindattn"),
    addr: document.getElementById("subconpo-addr"),
    kst: document.getElementById("subconpo-kst"),
    cst: document.getElementById("subconpo-cst"),

    // Work Order details
    prefix: document.getElementById("subconpo-prefix"),
    no: document.getElementById("subconpo-no"),
    date: document.getElementById("subconpo-date"),
    refNo: document.getElementById("subconpo-ref-no"),
    refDate: document.getElementById("subconpo-ref-date"),
    validFrom: document.getElementById("subconpo-valid-from"),
    validTo: document.getElementById("subconpo-valid-to"),
    cost: document.getElementById("subconpo-cost"),
    rem: document.getElementById("subconpo-rem"),

    // Grid
    gridBody: document.getElementById("subconpo-grid-body"),

    // Terms & Value
    terms: document.getElementById("subconpo-terms"),
    val: document.getElementById("subconpo-val"),

    // Navigation & Toolbar
    searchNo: document.getElementById("subconpo-search-no"),
    btnFind: document.getElementById("subconpo-btn-find"),

    btnFirst: document.getElementById("subconpo-btn-first"),
    btnPrev: document.getElementById("subconpo-btn-prev"),
    btnNext: document.getElementById("subconpo-btn-next"),
    btnLast: document.getElementById("subconpo-btn-last"),

    btnNew: document.getElementById("subconpo-btn-new"),
    btnSave: document.getElementById("subconpo-btn-save"),
    btnModify: document.getElementById("subconpo-btn-modify"),
    btnDelete: document.getElementById("subconpo-btn-delete"),
    btnPrint: document.getElementById("subconpo-btn-print")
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

    dom.supp.disabled = !isEdit;
    dom.kindAttn.readOnly = !isEdit;

    dom.no.readOnly = !isEdit;
    dom.date.readOnly = !isEdit;
    dom.refNo.readOnly = !isEdit;
    dom.refDate.readOnly = !isEdit;
    dom.validFrom.readOnly = !isEdit;
    dom.validTo.readOnly = !isEdit;
    dom.cost.disabled = !isEdit;
    dom.rem.readOnly = !isEdit;

    dom.terms.readOnly = !isEdit;
    dom.val.readOnly = !isEdit;

    dom.btnSave.disabled = !isEdit;
    dom.btnModify.disabled = isEdit || !currentNote;
    dom.btnDelete.disabled = isEdit || !currentNote;
    dom.btnNew.disabled = (mode === "new");

    renderLines();
  }

  function populateDropdowns() {
    // Suppliers
    dom.supp.innerHTML = '<option value="">-- Select Supplier --</option>';
    for (const s of meta.suppliers) {
      const opt = document.createElement("option");
      opt.value = s.suppId;
      opt.textContent = s.suppName;
      dom.supp.appendChild(opt);
    }

    // Cost Centers
    dom.cost.innerHTML = '<option value="">-- Select Cost Center --</option>';
    for (const cc of meta.costCenters) {
      const opt = document.createElement("option");
      opt.value = cc.id;
      opt.textContent = cc.costCntr;
      dom.cost.appendChild(opt);
    }
  }

  // Supplier on change: auto populate address, KST, CST
  dom.supp.addEventListener("change", () => {
    const sId = Number(dom.supp.value);
    const s = meta.suppliers.find(x => x.suppId === sId);
    if (s) {
      dom.addr.value = s.suppAddr || "";
      dom.kst.value = s.kstNo || "";
      dom.cst.value = s.cstNo || "";
    } else {
      dom.addr.value = "";
      dom.kst.value = "";
      dom.cst.value = "";
    }
  });

  function renderLines() {
    dom.gridBody.innerHTML = "";
    const isEdit = (mode === "new" || mode === "edit");

    if (lines.length === 0 && !isEdit) {
      dom.gridBody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#777; font-style:italic; padding:12px;">No items in Work Order.</td></tr>`;
      return;
    }

    lines.forEach((l, idx) => {
      const tr = document.createElement("tr");

      if (isEdit) {
        tr.innerHTML = `
          <td style="text-align: center;">${idx + 1}</td>
          <td>
            <select class="mfgpo-ctrl subconpo-row-item" data-idx="${idx}" style="width:100%; font-size:11px;">
              <option value="">-- Item --</option>
              ${meta.items.map(it => `<option value="${it.itemId}" ${Number(l.itemId) === it.itemId ? "selected" : ""}>${escapeHtml(it.itemCode)}</option>`).join("")}
            </select>
          </td>
          <td><input type="text" class="mfgpo-ctrl subconpo-row-name" data-idx="${idx}" value="${escapeHtml(l.itemName || "")}" readonly style="width:100%; background:#f4f2ee;"></td>
          <td style="text-align: center;"><input type="text" class="mfgpo-ctrl subconpo-row-uom" data-idx="${idx}" value="${escapeHtml(l.uom || "")}" readonly style="width:50px; text-align:center; background:#f4f2ee;"></td>
          <td><input type="date" class="mfgpo-ctrl subconpo-row-due" data-idx="${idx}" value="${l.dueDate || ""}" style="width:100%;"></td>
          <td><input type="number" class="mfgpo-ctrl subconpo-row-qty" data-idx="${idx}" step="0.0001" min="0" value="${l.qty || 0}" style="width:100%; text-align:right;"></td>
          <td><input type="number" class="mfgpo-ctrl subconpo-row-rate" data-idx="${idx}" step="0.01" min="0" value="${l.rate || 0}" style="width:100%; text-align:right;"></td>
          <td><input type="number" class="mfgpo-ctrl subconpo-row-disc" data-idx="${idx}" step="0.01" min="0" value="${l.discount || 0}" style="width:100%; text-align:right;"></td>
          <td><input type="text" class="mfgpo-ctrl subconpo-row-amt" data-idx="${idx}" value="${fmt2(l.amount)}" readonly style="width:100%; text-align:right; font-weight:bold; background:#e8e8e8;"></td>
          <td><input type="text" class="mfgpo-ctrl subconpo-row-rem" data-idx="${idx}" value="${escapeHtml(l.dcRowRem || "")}" style="width:100%;"></td>
          <td style="text-align: center;">
            <button type="button" class="btn subconpo-row-del" data-idx="${idx}" style="color:red; font-weight:bold; padding:0 4px; font-size:10px;" title="Remove row">×</button>
          </td>
        `;
      } else {
        tr.innerHTML = `
          <td style="text-align: center;">${idx + 1}</td>
          <td><b>${escapeHtml(l.itemCode || "")}</b></td>
          <td>${escapeHtml(l.itemName || "")}</td>
          <td style="text-align: center;">${escapeHtml(l.uom || "")}</td>
          <td style="text-align: center;">${escapeHtml(l.dueDate || "")}</td>
          <td style="text-align: right;">${fmt2(l.qty)}</td>
          <td style="text-align: right;">${fmt2(l.rate)}</td>
          <td style="text-align: right;">${fmt2(l.discount)}</td>
          <td style="text-align: right; font-weight:bold;">${fmt2(l.amount)}</td>
          <td>${escapeHtml(l.dcRowRem || "")}</td>
          <td style="text-align: center;">-</td>
        `;
      }

      dom.gridBody.appendChild(tr);
    });

    if (isEdit) {
      // Add "Add Row" button at bottom of grid
      const addTr = document.createElement("tr");
      addTr.innerHTML = `
        <td colspan="11" style="text-align: left; padding: 4px;">
          <button type="button" class="btn" id="subconpo-btn-add-row" style="font-size:11px; font-weight:bold;">+ Add Item Row</button>
        </td>
      `;
      dom.gridBody.appendChild(addTr);

      document.getElementById("subconpo-btn-add-row").addEventListener("click", () => {
        lines.push({
          slNo: lines.length + 1,
          itemId: 0,
          itemCode: "",
          itemName: "",
          uom: "",
          dueDate: dom.date.value || window.erpToday(),
          qty: 1,
          rate: 0,
          discount: 0,
          amount: 0,
          dcRowRem: ""
        });
        renderLines();
        recalcVal();
      });

      // Item selector change
      dom.gridBody.querySelectorAll(".subconpo-row-item").forEach(sel => {
        sel.addEventListener("change", (e) => {
          const idx = Number(sel.dataset.idx);
          const itId = Number(sel.value);
          const item = meta.items.find(x => x.itemId === itId);
          if (item) {
            lines[idx].itemId = item.itemId;
            lines[idx].itemCode = item.itemCode;
            lines[idx].itemName = item.itemName;
            lines[idx].uom = item.uom;
          } else {
            lines[idx].itemId = 0;
            lines[idx].itemCode = "";
            lines[idx].itemName = "";
            lines[idx].uom = "";
          }
          renderLines();
          recalcVal();
        });
      });

      // Qty, Rate, Disc change
      const updateRowCalc = (idx) => {
        const row = lines[idx];
        const q = Number(row.qty || 0);
        const r = Number(row.rate || 0);
        const d = Number(row.discount || 0);
        row.amount = Number(((q * r) * (1 - d / 100)).toFixed(2));
        const amtInput = dom.gridBody.querySelector(`.subconpo-row-amt[data-idx="${idx}"]`);
        if (amtInput) amtInput.value = fmt2(row.amount);
        recalcVal();
      };

      dom.gridBody.querySelectorAll(".subconpo-row-qty").forEach(inp => {
        inp.addEventListener("input", () => {
          const idx = Number(inp.dataset.idx);
          lines[idx].qty = Number(inp.value || 0);
          updateRowCalc(idx);
        });
      });

      dom.gridBody.querySelectorAll(".subconpo-row-rate").forEach(inp => {
        inp.addEventListener("input", () => {
          const idx = Number(inp.dataset.idx);
          lines[idx].rate = Number(inp.value || 0);
          updateRowCalc(idx);
        });
      });

      dom.gridBody.querySelectorAll(".subconpo-row-disc").forEach(inp => {
        inp.addEventListener("input", () => {
          const idx = Number(inp.dataset.idx);
          lines[idx].discount = Number(inp.value || 0);
          updateRowCalc(idx);
        });
      });

      dom.gridBody.querySelectorAll(".subconpo-row-due").forEach(inp => {
        inp.addEventListener("change", () => {
          const idx = Number(inp.dataset.idx);
          lines[idx].dueDate = inp.value;
        });
      });

      dom.gridBody.querySelectorAll(".subconpo-row-rem").forEach(inp => {
        inp.addEventListener("input", () => {
          const idx = Number(inp.dataset.idx);
          lines[idx].dcRowRem = inp.value;
        });
      });

      // Delete row
      dom.gridBody.querySelectorAll(".subconpo-row-del").forEach(btn => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.idx);
          lines.splice(idx, 1);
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

  dom.val.addEventListener("dblclick", recalcVal);

  function displayRecord(note) {
    currentNote = note;
    if (!note) {
      lines = [];
      dom.supp.value = "";
      dom.kindAttn.value = "";
      dom.addr.value = "";
      dom.kst.value = "";
      dom.cst.value = "";
      dom.prefix.value = meta.prefixWO || "";
      dom.no.value = "";
      dom.date.value = "";
      dom.refNo.value = "";
      dom.refDate.value = "";
      dom.validFrom.value = "";
      dom.validTo.value = "";
      dom.cost.value = "";
      dom.rem.value = "";
      dom.terms.value = "";
      dom.val.value = "0.00";
      dom.chkOpen.checked = false;
      dom.chkSch.checked = false;
      dom.stampCancelled.style.display = "none";
      dom.btnCorres.textContent = "Correspondences (0 / 0)";
      setMode("view");
      return;
    }

    lines = (note.lines || []).map(l => ({ ...l }));
    dom.supp.value = note.suppId || "";
    dom.kindAttn.value = note.kindAttn || "";
    dom.addr.value = note.suppAddr || "";
    dom.kst.value = note.kstNo || "";
    dom.cst.value = note.cstNo || "";
    dom.prefix.value = meta.prefixWO || "";
    dom.no.value = note.poNo || "";
    dom.date.value = note.poDate || "";
    dom.refNo.value = note.refQuoteNo || "";
    dom.refDate.value = note.refQuoteDate || "";
    dom.validFrom.value = note.validFrom || "";
    dom.validTo.value = note.validTo || "";
    dom.cost.value = note.costCntrId || "";
    dom.rem.value = note.remark || "";
    dom.terms.value = note.body || "";
    dom.val.value = fmt2(note.totVal);
    dom.chkOpen.checked = Boolean(note.isOpenPO);
    dom.chkSch.checked = Boolean(note.isSchPO);
    dom.stampCancelled.style.display = note.cancl ? "block" : "none";

    setMode("view");
  }

  async function fetchBundle(targetId = null, isNew = false, targetPoNo = null) {
    let url = "/api/subcon-po";
    if (isNew) {
      url += "?new=1";
    } else if (targetId) {
      url += `?id=${targetId}`;
    } else if (targetPoNo) {
      url += `?poNo=${encodeURIComponent(targetPoNo)}`;
    }

    const data = await apiGet(url);
    if (data.error) {
      alert(data.error);
      return;
    }

    meta.suppliers = data.suppliers || [];
    meta.costCenters = data.costCenters || [];
    meta.items = data.items || [];
    meta.ids = data.ids || [];
    meta.nextId = data.nextId || 1;
    meta.prefixWO = data.prefixWO || "";

    populateDropdowns();

    if (isNew) {
      currentNote = null;
      lines = [];
      dom.supp.value = "";
      dom.kindAttn.value = "";
      dom.addr.value = "";
      dom.kst.value = "";
      dom.cst.value = "";
      dom.prefix.value = meta.prefixWO || "";
      dom.no.value = String(meta.nextId);
      dom.date.value = window.erpToday();
      dom.refNo.value = "";
      dom.refDate.value = "";
      dom.validFrom.value = "";
      dom.validTo.value = "";
      dom.cost.value = meta.costCenters.length > 0 ? meta.costCenters[0].id : "";
      dom.rem.value = "";
      dom.terms.value = "";
      dom.val.value = "0.00";
      dom.chkOpen.checked = false;
      dom.chkSch.checked = false;
      dom.stampCancelled.style.display = "none";
      dom.btnCorres.textContent = "Correspondences (0 / 0)";

      // Default row
      if (meta.items.length > 0) {
        const first = meta.items[0];
        lines.push({
          slNo: 1,
          itemId: first.itemId,
          itemCode: first.itemCode,
          itemName: first.itemName,
          uom: first.uom,
          dueDate: dom.date.value,
          qty: 1,
          rate: 0,
          discount: 0,
          amount: 0,
          dcRowRem: ""
        });
      }

      setMode("new");
    } else {
      displayRecord(data.note || null);
    }
  }

  // Navigation handlers
  function getCurrentIndex() {
    if (!currentNote) return -1;
    return meta.ids.indexOf(currentNote.poId);
  }

  dom.btnFirst.addEventListener("click", () => {
    if (meta.ids.length > 0) fetchBundle(meta.ids[0]);
  });

  dom.btnPrev.addEventListener("click", () => {
    const idx = getCurrentIndex();
    if (idx > 0) fetchBundle(meta.ids[idx - 1]);
  });

  dom.btnNext.addEventListener("click", () => {
    const idx = getCurrentIndex();
    if (idx >= 0 && idx < meta.ids.length - 1) fetchBundle(meta.ids[idx + 1]);
  });

  dom.btnLast.addEventListener("click", () => {
    if (meta.ids.length > 0) fetchBundle(meta.ids[meta.ids.length - 1]);
  });

  dom.btnFind.addEventListener("click", () => {
    const poNo = dom.searchNo.value.trim();
    if (!poNo) {
      alert("Enter Work Order No to search.");
      return;
    }
    fetchBundle(null, false, poNo);
  });

  // Action buttons
  dom.btnNew.addEventListener("click", () => {
    fetchBundle(null, true);
  });

  dom.btnModify.addEventListener("click", () => {
    if (!currentNote) return;
    setMode("edit");
  });

  dom.btnSave.addEventListener("click", async () => {
    const suppId = Number(dom.supp.value);
    if (!suppId) {
      return flags.stop(dom.supp, "Choose the sub-contractor.");
    }

    const poNo = dom.no.value.trim();
    if (!poNo) {
      return flags.stop(dom.no, "Enter the work order number.");
    }

    const costCntrId = Number(dom.cost.value);
    if (!costCntrId) {
      return flags.stop(dom.cost, "Choose a cost centre from the list.");
    }

    if (lines.length === 0) {
      return flags.stop(null, "Add at least one item before saving.");
    }

    for (const [i, l] of lines.entries()) {
      if (!l.itemId) {
        return flags.stop(null, `Row ${i + 1} has no valid item. Pick a part number from the list.`);
      }
    }

    recalcVal();
    const totVal = parseFloat(dom.val.value) || 0;
    if (!dom.chkOpen.checked && totVal <= 0) {
      return flags.stop(dom.val, "Enter the order value. Double-click the box to total it from the items.");
    }

    if (!confirm("Are You Sure To Save ?")) return;

    const payload = {
      isNew: (mode === "new"),
      poId: currentNote ? currentNote.poId : null,
      suppId,
      poNo,
      poDate: dom.date.value || window.erpToday(),
      costCntrId,
      kindAttn: dom.kindAttn.value.trim(),
      refQuoteNo: dom.refNo.value.trim(),
      refQuoteDate: dom.refDate.value || null,
      validFrom: dom.validFrom.value || null,
      validTo: dom.validTo.value || null,
      isOpenPO: dom.chkOpen.checked,
      isSchPO: dom.chkSch.checked,
      totVal,
      remark: dom.rem.value.trim(),
      body: dom.terms.value.trim(),
      lines: lines.map(l => ({
        itemId: l.itemId,
        qty: Number(l.qty || 0),
        rate: Number(l.rate || 0),
        discount: Number(l.discount || 0),
        amount: Number(l.amount || 0),
        dueDate: l.dueDate || null,
        dcRowRem: l.dcRowRem || ""
      }))
    };

    const res = await apiPost("/api/subcon-po/save", payload);
    if (res.error) {
      alert(res.error);
      return;
    }

    if (typeof window.showToast === "function") window.showToast(res.message || "Work order saved.", "success");
    else alert(res.message || "Record Saved.");
    await fetchBundle(res.poId || null, false, res.poNo);
  });

  dom.btnDelete.addEventListener("click", async () => {
    if (!currentNote) return;
    if (!confirm("Are You Sure To Delete?")) return;

    const res = await apiPost("/api/subcon-po/delete", { poId: currentNote.poId, poNo: currentNote.poNo });
    if (res.error) {
      alert(res.error);
      return;
    }

    alert(res.message || "Record Deleted.");
    await fetchBundle(null, false);
  });

  // Correspondences button
  dom.btnCorres.addEventListener("click", () => {
    if (!currentNote || !currentNote.poNo) {
      alert("Save Work Order record first to manage Correspondences.");
      return;
    }
    if (window.openCorres) {
      window.openCorres("SubConPO", currentNote.poNo, currentNote.suppName || "");
    }
  });

  // Print Preview
  dom.btnPrint.addEventListener("click", async () => {
    if (mode === "new" || mode === "edit") {
      return flags.stop(null, "Save the work order before printing."); // was an OK-only alert asking a question
    }
    if (!currentNote || !lines.length) {
      alert("No data to Print...");
      return;
    }
    const PK = window.PrintKit;
    const headRes = await apiGet("/api/print-head");
    const comp = PK.companyContext(headRes || {});

    const html = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Sub-Contract Processing Order", title: "WORK ORDER - OUTWARDS", subtitle: currentNote.poNo, copyLabel: "ORIGINAL FOR SUB-CONTRACTOR" })}
        <div class="doc-meta-grid">
          ${PK.partyCard("To Sub-Contractor / Supplier", {
            name: currentNote.suppName || "-",
            address: currentNote.suppAddr || "",
            gstin: currentNote.gstin || currentNote.kstNo || "",
            attn: currentNote.kindAttn || ""
          })}
          ${PK.metaCard("Work Order Details", [
            ["Work Order No.", currentNote.poNo, true],
            ["Order Date", PK.fmtDate(currentNote.poDate)],
            ["Cost Center", currentNote.costCntr || "-"],
            ["Ref. Quote", currentNote.refQuoteNo ? `${currentNote.refQuoteNo} (${PK.fmtDate(currentNote.refQuoteDate)})` : ""],
            ["Valid Period", currentNote.validFrom ? `${PK.fmtDate(currentNote.validFrom)} to ${PK.fmtDate(currentNote.validTo)}` : ""],
            ["Remarks", currentNote.remark || ""]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:28px;">Sl</th>
              <th>Part No. / Description</th>
              <th class="doc-center" style="width:46px;">UOM</th>
              <th class="doc-center" style="width:72px;">Delivery</th>
              <th class="doc-num" style="width:58px;">Qty</th>
              <th class="doc-num" style="width:66px;">Rate</th>
              <th class="doc-num" style="width:48px;">Disc%</th>
              <th class="doc-num" style="width:82px;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map((l, i) => `
              <tr>
                <td class="doc-center">${i + 1}</td>
                <td><div class="doc-item-code">${PK.esc(l.itemCode)}</div><div class="doc-item-desc">${PK.esc(l.itemName)}</div></td>
                <td class="doc-center">${PK.esc(l.uom)}</td>
                <td class="doc-center">${PK.esc(PK.fmtDate(l.dueDate))}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
                <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
                <td class="doc-num">${Number(l.discount || 0) ? PK.fmtNum(l.discount, 2) + "%" : "-"}</td>
                <td class="doc-num"><strong>${PK.fmtNum(l.amount, 2)}</strong></td>
              </tr>
            `).join("")}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="7" class="doc-num">Total Work Order Value</td>
              <td class="doc-num">${PK.fmtRs(currentNote.totVal)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Work Order Value in Words</strong>
          ${PK.esc(PK.wordsINR(currentNote.totVal))}
        </div>
        ${currentNote.body ? `<div class="doc-card" style="margin-bottom:8px;"><div class="doc-card-label">Terms &amp; Conditions</div><div class="doc-terms-list">${PK.esc(currentNote.body)}</div></div>` : ""}
        ${PK.signatures(comp, { leftLabel: "Prepared By", middleLabel: "Verified By", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Work Order Outwards - ${currentNote.poNo}`,
      html,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "ORIGINAL FOR SUB-CONTRACTOR"
    });
  });

  // Window openers & closers
  function closeWindow() {
    dom.section.hidden = true;
  }
  dom.btnClose.addEventListener("click", closeWindow);
  dom.btnX.addEventListener("click", closeWindow);

  window.openSubconPO = async function () {
    dom.section.hidden = false;
    await fetchBundle();
  };

  window.closeSubconPO = closeWindow;
})();
