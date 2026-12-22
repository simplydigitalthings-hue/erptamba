(() => {
  const panel = document.querySelector("#po");
  const grid = document.querySelector("#po-grid");
  const info = document.querySelector("#info");
  const infoTitle = document.querySelector("#info-title");
  const infoText = document.querySelector("#info-text");
  const ask = document.querySelector("#ask");
  const askTitle = document.querySelector("#ask-title");
  const askText = document.querySelector("#ask-text");

  const menu = document.createElement("div");
  menu.className = "item-menu";
  menu.hidden = true;
  panel.appendChild(menu);

  let data = null;
  let lines = [];
  let saved = false;
  let isSaving = false;

  function showInfo(message) {
    return new Promise((resolve) => {
      infoTitle.textContent = document.title || "Tamba ERP";
      infoText.textContent = message;
      info.hidden = false;
      const ok = document.querySelector("#info-ok");
      function done() {
        ok.removeEventListener("click", done);
        info.hidden = true;
        resolve();
      }
      ok.addEventListener("click", done);
      ok.focus();
    });
  }

  function askYes(message) {
    return new Promise((resolve) => {
      askTitle.textContent = document.title || "Tamba ERP";
      askText.textContent = message;
      ask.hidden = false;
      const yes = document.querySelector("#ask-yes");
      const no = document.querySelector("#ask-no");
      function finish(value) {
        yes.removeEventListener("click", onYes);
        no.removeEventListener("click", onNo);
        ask.hidden = true;
        resolve(value);
      }
      function onYes() { finish(true); }
      function onNo() { finish(false); }
      yes.addEventListener("click", onYes);
      no.addEventListener("click", onNo);
      yes.focus();
    });
  }

  function today() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  }

  function money(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(2) : "0.00";
  }

  function itemByCode(code) {
    return (data && data.items ? data.items : []).find((row) => row.code === code) || null;
  }

  function findTyped(text) {
    const typed = String(text || "").trim();
    if (!typed) return null;
    return (data && data.items ? data.items : []).find((row) => row.code === typed || `${row.code}  ${row.name}` === typed) || null;
  }

  function showMenu(input, query) {
    const q = String(query || "").trim().toLowerCase();
    const rows = (data && data.items ? data.items : []).filter((row) => !q || row.code.toLowerCase().includes(q) || String(row.name || "").toLowerCase().includes(q));
    menu.dataset.index = input.dataset.code;
    menu.dataset.active = "0";
    menu.innerHTML = rows.length
      ? rows.map((row, index) => `<button type="button" data-pick="${esc(row.code)}" class="${index === 0 ? "on" : ""}">${esc(row.code)}  ${esc(row.name)}</button>`).join("")
      : `<div class="none">No match</div>`;
    const rect = input.getBoundingClientRect();
    const host = panel.getBoundingClientRect();
    menu.style.left = `${rect.left - host.left - panel.clientLeft + panel.scrollLeft}px`;
    menu.style.top = `${rect.bottom - host.top - panel.clientTop + panel.scrollTop}px`;
    menu.style.width = `${Math.max(rect.width + 18, 260)}px`;
    menu.hidden = false;
    // The window no longer scrolls as a whole, so open upward when the list would run past its bottom.
    const below = host.bottom - rect.bottom;
    if (menu.offsetHeight > below && rect.top - host.top > below) {
      menu.style.top = `${rect.top - host.top - panel.clientTop + panel.scrollTop - menu.offsetHeight}px`;
    }
  }

  function choose(code) {
    const index = Number(menu.dataset.index);
    const item = itemByCode(code);
    menu.hidden = true;
    if (!item || !Number.isFinite(index)) return;
    readLines();
    lines[index].code = item.code;
    lines[index].name = item.name;
    lines[index].uom = item.purchaseUnit || item.uom || item.stockUnit || (data.measurements && data.measurements[0]) || "NOS";
    if (!lines[index].rate && item.rate) lines[index].rate = item.rate;
    lines[index].currentStock = Number(item.currentStock) || 0;
    paint();
    total();
    calcCurrency();
    grid.querySelector(`[data-qty="${index}"]`)?.focus(); // next box to fill after picking an item
  }

  function total() {
    const sum = lines.reduce((amount, line) => {
      const gross = (Number(line.qty) || 0) * (Number(line.rate) || 0);
      const net = gross - (gross * (Number(line.discount) || 0) / 100);
      return amount + net;
    }, 0);
    document.querySelector("#po-total").value = money(sum);
    calcCurrency();
  }

  function calcCurrency() {
    const currSelect = document.querySelector("#po-curr");
    const currId = Number(currSelect.value) || 0;
    const currObj = (data && data.currencies ? data.currencies : []).find((c) => c.id === currId);
    const todayLabel = document.querySelector("#po-today-val");
    const rupeesLabel = document.querySelector("#po-rupees-label");
    const totalVal = Number(document.querySelector("#po-total").value) || 0;

    if (!currObj || String(currObj.name || "").trim().toUpperCase() === "RUPEES" || String(currObj.name || "").trim().toUpperCase() === "RS") {
      todayLabel.textContent = "";
      todayLabel.hidden = true;
      rupeesLabel.textContent = "(In Rs)";
    } else {
      const rate = Number(currObj.rateToday) || 1.0;
      todayLabel.textContent = `Rs. ${rate.toFixed(2)}`;
      todayLabel.hidden = false;
      const converted = totalVal * rate;
      rupeesLabel.textContent = `(In Rs. ${converted.toFixed(2)})`;
    }
  }

  function emptyLine() {
    return {
      code: "",
      name: "",
      uom: (data && data.measurements && data.measurements[0]) || "NOS",
      qty: "",
      rate: "",
      discount: "0",
      dueDate: today(),
      currentStock: 0
    };
  }

  let painting = false;
  function paint() {
    menu.hidden = true;
    const uoms = (data && data.measurements) ? data.measurements : ["NOS", "KGS", "MTR", "SET"];
    // Replacing the focused input fires "change" on the old box mid-repaint; the change handler ignores that.
    painting = true;
    grid.innerHTML = `<table><thead><tr>
      <th style="width:45px">Sl.No</th>
      <th style="width:140px">Item Code / Part No.</th>
      <th style="width:180px">Item / Part Name</th>
      <th style="width:70px">UOM</th>
      <th style="width:75px">Qty</th>
      <th style="width:75px">Rate</th>
      <th style="width:60px">Disc %</th>
      <th style="width:105px">Due Date</th>
      <th style="width:80px">Current Stk.Qty</th>
      <th style="width:36px"></th>
    </tr></thead><tbody>${lines.map((line, index) => {
      const matched = line.code ? itemByCode(line.code) : null;
      const rowUoms = matched
        ? [...new Set([matched.purchaseUnit, matched.stockUnit, line.uom].filter(Boolean))]
        : uoms;
      const convTip = matched && matched.unitConvert && matched.unitConvert !== 1 && matched.purchaseUnit && matched.stockUnit && matched.purchaseUnit !== matched.stockUnit
        ? `1 ${matched.purchaseUnit} = ${matched.unitConvert} ${matched.stockUnit}`
        : "";
      return `<tr>
      <td style="text-align:center">${index + 1}</td>
      <td><div class="item-pick"><input data-code="${index}" value="${esc(line.code)}" autocomplete="off" placeholder="Pick item..."><button type="button" class="item-open" data-open="${index}" tabindex="-1" title="Choose item">&#9662;</button></div></td>
      <td><input data-name="${index}" value="${esc(line.name)}" readonly tabindex="-1"></td>
      <td>
        <select data-uom="${index}"${convTip ? ` title="${esc(convTip)}"` : ""}>
          ${rowUoms.map((u) => `<option value="${esc(u)}" ${u === line.uom ? "selected" : ""}>${esc(u)}</option>`).join("")}
        </select>
      </td>
      <td><input data-qty="${index}" value="${esc(line.qty)}" style="text-align:right" placeholder="0"></td>
      <td><input data-rate="${index}" value="${esc(line.rate)}" style="text-align:right" placeholder="0.00"></td>
      <td><input data-disc="${index}" value="${esc(line.discount)}" style="text-align:right"></td>
      <td><input data-due="${index}" type="date" value="${esc(line.dueDate || "")}"></td>
      <td><input data-stk="${index}" class="calc" value="${esc(line.currentStock ?? "")}" readonly tabindex="-1" style="text-align:right"></td>
      <td style="text-align:center"><button type="button" class="erp-row-del" data-del="${index}" title="Remove row" tabindex="-1">&times;</button></td>
    </tr>`;
    }).join("")}</tbody></table>
    <div class="erp-grid-add-bar">
      <button type="button" id="po-btn-add-line" class="btn erp-btn-add-line">+ Add Item</button>
      <span class="erp-grid-hint">Type an item code and press Enter, or click the arrow to pick. Enter moves along the row; Enter on Due Date goes to the next line. [F5] Item Master. Ctrl+S saves.</span>
    </div>`;
    painting = false;
    paintWarnings(false);
  }

  function rowInput(problem) {
    return grid.querySelector(`[data-${problem.field}="${problem.index}"]`);
  }

  // Same rules and order as the save check: blank codes are skipped. Qty is only judged at save time,
  // so a freshly picked item is not flagged before the clerk has reached its Qty box.
  function rowProblems(withQty) {
    const out = [];
    const seen = new Map();
    lines.forEach((line, index) => {
      const sl = index + 1;
      const code = String(line.code || "").trim();
      if (!code) return;
      if (seen.has(code)) {
        out.push({ index, field: "code", msg: `Row ${sl}: same part as row ${seen.get(code)}. Remove one row or change the code.` });
        return;
      }
      seen.set(code, sl);
      if (!itemByCode(code)) {
        out.push({ index, field: "code", msg: `Row ${sl}: no item has the code "${code}". Pick one from the list, or press F5 to add it.` });
        return;
      }
      const qty = Number(line.qty);
      if (withQty && (!Number.isFinite(qty) || qty <= 0)) out.push({ index, field: "qty", msg: `Row ${sl}: quantity must be more than 0.` });
    });
    return out;
  }

  function paintWarnings(withQty) {
    grid.querySelectorAll(".po-row-msg, .po-field-err").forEach((node) => node.remove());
    grid.querySelectorAll("tr.po-row-bad").forEach((tr) => tr.classList.remove("po-row-bad"));
    grid.querySelectorAll('[aria-invalid="true"]').forEach((node) => {
      node.removeAttribute("aria-invalid");
      node.removeAttribute("aria-describedby");
    });
    const problems = document.querySelector("#po-sch").checked ? [] : rowProblems(withQty);
    problems.forEach((problem) => {
      const input = rowInput(problem);
      if (!input) return;
      const row = input.closest("tr");
      const note = document.createElement("div");
      note.className = "po-row-msg";
      note.id = `po-row-${problem.index}-err`;
      note.textContent = problem.msg;
      row.classList.add("po-row-bad");
      row.children[2].appendChild(note);
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", note.id);
    });
    const saveBtn = document.querySelector("#po-save");
    if (problems.length) {
      saveBtn.dataset.problems = String(problems.length);
      saveBtn.setAttribute("aria-label", `Save (${problems.length} item ${problems.length === 1 ? "problem" : "problems"} to fix)`);
    } else {
      delete saveBtn.dataset.problems;
      saveBtn.removeAttribute("aria-label");
    }
    return problems;
  }

  function clearFlag(el) {
    if (!el || el.getAttribute("aria-invalid") !== "true") return;
    el.removeAttribute("aria-invalid");
    el.removeAttribute("aria-describedby");
    document.getElementById(`${el.id}-err`)?.remove();
  }

  function flagField(el, message) {
    clearFlag(el);
    if (!el.id) el.id = `po-flag-${Date.now()}`;
    const note = document.createElement("span");
    note.className = "po-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    (el.closest("label") || el.closest("td") || el.parentElement).appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
  }

  function focusFirstItem() {
    const codes = [...grid.querySelectorAll("[data-code]")];
    const target = codes.find((input) => !input.value.trim()) || codes[0];
    if (target) target.focus();
  }

  function readLines() {
    lines.forEach((line, index) => {
      const code = grid.querySelector(`[data-code="${index}"]`);
      const name = grid.querySelector(`[data-name="${index}"]`);
      const uom = grid.querySelector(`[data-uom="${index}"]`);
      const qty = grid.querySelector(`[data-qty="${index}"]`);
      const rate = grid.querySelector(`[data-rate="${index}"]`);
      const disc = grid.querySelector(`[data-disc="${index}"]`);
      const due = grid.querySelector(`[data-due="${index}"]`);
      if (code) {
        const item = findTyped(code.value);
        line.code = item ? item.code : code.value.trim();
        if (item) line.name = item.name;
      }
      if (name && line.name === undefined) line.name = name.value;
      if (uom) line.uom = uom.value;
      if (qty) line.qty = qty.value;
      if (rate) line.rate = rate.value;
      if (disc) line.discount = disc.value;
      if (due) line.dueDate = due.value;
    });
  }

  function attentions() {
    const names = (data.attentions || []).filter(Boolean);
    document.querySelector("#po-attn-list").innerHTML = [...new Set(names)].map((name) => `<option value="${esc(name)}"></option>`).join("");
  }

  function fillEnquiryList(selectedId = "") {
    const el = document.querySelector("#po-enquiry");
    if (!el) return;
    const rows = data.enquiries || [];
    el.innerHTML = `<option value="">-- Select Enquiry (Optional) --</option>${rows.map((e) => {
      const badge = e.hasPo ? " (PO Created)" : "";
      const dateStr = e.date ? ` (${e.date})` : "";
      const vendorStr = e.vendorName ? ` - ${e.vendorName}` : "";
      const itemsStr = ` [${e.noOfItems || 0} items]`;
      return `<option value="${e.id}">${esc(`${e.no}${dateStr}${vendorStr}${itemsStr}${badge}`)}</option>`;
    }).join("")}`;
    if (selectedId && rows.some((e) => String(e.id) === String(selectedId))) {
      el.value = String(selectedId);
    }
  }

  async function onVendorChange() {
    const vendorCode = Number(document.querySelector("#po-vendor").value) || 0;
    const enqSel = document.querySelector("#po-enquiry");
    const prevEnq = enqSel ? enqSel.value : "";
    const resp = await fetch(`/api/po/vendor-items?vendor=${vendorCode}`);
    if (resp.ok) {
      const res = await resp.json();
      if (vendorCode || (res.items && res.items.length)) data.items = res.items || [];
      if (Array.isArray(res.enquiries)) data.enquiries = res.enquiries;
      fillEnquiryList(prevEnq);
    }
  }

  async function applyEnquiry(enqId) {
    const id = Number(enqId) || 0;
    if (!id) return;
    const resp = await fetch(`/api/po/enquiry?id=${id}`);
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      if (typeof window.showToast === "function") window.showToast(err.error || "Could not load enquiry details.", "error");
      else await showInfo(err.error || "Could not load enquiry details.");
      return;
    }
    const res = await resp.json();
    const enq = res.enquiry;
    if (!enq) return;

    const hasExistingLines = lines.some((l) => l && (l.code || l.name || Number(l.qty) > 0));
    if (hasExistingLines) {
      const ok = typeof window.erpConfirm === "function"
        ? await window.erpConfirm({ title: "Replace PO Items", message: `Replace current PO items with items from Enquiry ${enq.no}?`, confirmLabel: "Replace" })
        : await askYes(`Replace current PO items with items from Enquiry ${enq.no}?`);
      if (!ok) {
        const el = document.querySelector("#po-enquiry");
        if (el) el.value = "";
        return;
      }
    }

    if (enq.vendorCode) {
      document.querySelector("#po-vendor").value = String(enq.vendorCode);
      await onVendorChange();
    }

    document.querySelector("#po-quote-no").value = enq.no || "";
    document.querySelector("#po-quote-date").value = enq.date || "";
    if (!document.querySelector("#po-attn").value.trim() && enq.attn) {
      document.querySelector("#po-attn").value = enq.attn;
    }
    document.querySelector("#po-cert").checked = Boolean(enq.cert);

    const existingCodes = new Set((data.items || []).map((i) => i.code));
    for (const line of enq.lines || []) {
      if (line.code && !existingCodes.has(line.code)) {
        existingCodes.add(line.code);
        data.items.push({
          id: line.id || 0,
          code: line.code,
          name: line.name || "",
          uom: line.uom || "",
          rate: Number(line.rate) || 0,
          catCode: Number(line.catCode) || 0,
          currentStock: Number(line.currentStock) || 0
        });
      }
    }

    lines = (enq.lines || []).map((line) => ({
      code: line.code || "",
      name: line.name || "",
      uom: line.uom || "",
      qty: line.qty ? String(line.qty) : "",
      rate: line.rate !== undefined && line.rate !== null ? String(line.rate) : "",
      discount: "0",
      dueDate: today(),
      currentStock: Number(line.currentStock) || 0
    }));

    fillEnquiryList(String(enq.id));
    paint();
    total();
    calcCurrency();
    attentions();
  }

  function fillLists() {
    document.querySelector("#po-vendor").innerHTML = `<option value=""></option>${(data.vendors || []).map((row) => `<option value="${row.code}">${esc(row.name)}</option>`).join("")}`;
    document.querySelector("#po-cost-center").innerHTML = `<option value=""></option>${(data.costCenters || []).map((row) => `<option value="${row.id}">${esc(row.name)}</option>`).join("")}`;
    document.querySelector("#po-curr").innerHTML = `${(data.currencies || []).map((row) => `<option value="${row.id}">${esc(row.name)}</option>`).join("")}`;
    document.querySelector("#po-prefix").value = data.prefix || "";
    fillEnquiryList();
  }

  function apply(next, blank) {
    data = next;
    saved = Boolean(next.note) && !blank;
    panel.querySelectorAll('.po-head [aria-invalid="true"]').forEach(clearFlag);
    fillLists();
    const note = blank ? null : next.note;

    document.querySelector("#po-no").value = note ? note.no : (blank && next.next ? next.next.no : "");
    document.querySelector("#po-date").value = note && note.date ? note.date : today();
    document.querySelector("#po-vendor").value = note ? String(note.vendorCode || "") : "";
    document.querySelector("#po-attn").value = note ? note.kindAttn : "";
    document.querySelector("#po-open").checked = note ? note.isOpenPo : false;
    document.querySelector("#po-sch").checked = note ? note.isSchPo : false;
    document.querySelector("#po-remark").value = note ? note.remark : "";
    document.querySelector("#po-terms").value = note ? note.body : "";
    document.querySelector("#po-pr-no").value = note ? note.prNo : "";
    document.querySelector("#po-pr-date").value = note ? note.prDate : "";
    document.querySelector("#po-quote-no").value = note ? note.refQuoteNo : "";
    document.querySelector("#po-quote-date").value = note ? note.refQuoteDate : "";
    document.querySelector("#po-valid-from").value = note ? note.validFrom : today();
    document.querySelector("#po-valid-to").value = note ? note.validTo : today();
    document.querySelector("#po-cost-center").value = note && note.costCntrId ? String(note.costCntrId) : (data.costCenters[0] ? String(data.costCenters[0].id) : "");
    document.querySelector("#po-curr").value = note && note.currId ? String(note.currId) : (data.currencies[0] ? String(data.currencies[0].id) : "");
    document.querySelector("#po-cert").checked = note ? note.isTestCert : false;
    document.querySelector("#po-retrk").checked = note ? note.retrkRej : (data.defaultRetrkRej ?? false);

    lines = note ? note.lines.map((line) => ({ ...line })) : [];
    if (blank && lines.length === 0) lines.push(emptyLine());

    document.querySelector("#po-new").disabled = !saved && blank;
    document.querySelector("#po-modify").disabled = !saved;
    document.querySelector("#po-delete").disabled = !saved;
    document.querySelector("#po-save").disabled = saved && !blank;
    if (panel) {
      panel.dataset.docMode = (blank || !saved) ? "new" : "view";
      if (typeof panel._erpSyncStatus === "function") panel._erpSyncStatus();
    }

    const corres = document.querySelector("#po .corres");
    corres.hidden = !saved;
    if (saved && note && window.corresCaption) {
      window.corresCaption("PurchasePO", note.id).then((text) => { corres.textContent = text; });
    }

    attentions();
    paint();
    total();
    calcCurrency();

    const badge = document.querySelector("#po-status-badge");
    if (badge) {
      if (blank || !note) {
        badge.style.display = "none";
      } else {
        badge.style.display = "inline-flex";
        const isClosed = note.potally === true || note.isClosed === true;
        let totalQty = 0;
        let pendingQty = 0;
        for (const l of lines) {
          totalQty += Number(l.qty) || 0;
          pendingQty += Number(l.qtyToReci) || 0;
        }
        if (isClosed || (totalQty > 0 && pendingQty <= 0)) {
          badge.className = "order-status-pill status-closed";
          badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Fulfilled</span>';
        } else if (pendingQty < totalQty && totalQty > 0) {
          badge.className = "order-status-pill status-partial";
          badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Partially Received</span>';
        } else {
          badge.className = "order-status-pill status-open";
          badge.innerHTML = '<span class="status-dot"></span><span class="status-label">Open PO</span>';
        }
      }
    }

    if (note && note.purchVal) {
      document.querySelector("#po-total").value = money(note.purchVal);
    }
  }

  async function load(query) {
    const response = await fetch(`/api/po${query || ""}`);
    if (!response.ok) return null;
    return response.json();
  }

  async function open(query) {
    if (panel && query === "?new=1") panel.dataset.openingNew = "1";
    try {
      const next = await load(query);
      if (!next) return;
      if (next.message) {
        await showInfo(next.message);
        return;
      }
      apply(next, query === "?new=1");
    } finally {
      if (panel) delete panel.dataset.openingNew;
    }
  }

  function payload() {
    readLines();
    total();
    return {
      id: saved && data.note ? data.note.id : 0,
      vendorCode: Number(document.querySelector("#po-vendor").value) || 0,
      isOpenPo: document.querySelector("#po-open").checked,
      isSchPo: document.querySelector("#po-sch").checked,
      kindAttn: document.querySelector("#po-attn").value,
      no: document.querySelector("#po-no").value,
      date: document.querySelector("#po-date").value,
      prNo: document.querySelector("#po-pr-no").value,
      prDate: document.querySelector("#po-pr-date").value || null,
      refQuoteNo: document.querySelector("#po-quote-no").value,
      refQuoteDate: document.querySelector("#po-quote-date").value || null,
      validFrom: document.querySelector("#po-valid-from").value || null,
      validTo: document.querySelector("#po-valid-to").value || null,
      costCntrId: Number(document.querySelector("#po-cost-center").value) || 0,
      currId: Number(document.querySelector("#po-curr").value) || 0,
      isTestCert: document.querySelector("#po-cert").checked,
      retrkRej: document.querySelector("#po-retrk").checked,
      remark: document.querySelector("#po-remark").value,
      body: document.querySelector("#po-terms").value,
      lines
    };
  }

  // Returns the first problem as { msg, el, row } or null. Same checks, same order as before.
  function check(body) {
    const field = (id) => document.getElementById(id);
    if (!body.vendorCode) return { msg: "Choose a vendor.", el: field("po-vendor") };
    if (!String(body.no || "").trim()) return { msg: "Enter the PO number.", el: field("po-no") };
    if (!body.costCntrId) return { msg: "Choose a cost center.", el: field("po-cost-center") };
    if (!body.currId) return { msg: "Choose a currency.", el: field("po-curr") };
    if (body.isSchPo) return null;
    const first = rowProblems(true)[0];
    if (first) return { msg: first.msg, el: rowInput(first), row: true };
    if (!body.lines.some((line) => String(line.code || "").trim())) {
      return { msg: "Add at least one item.", el: grid.querySelector('[data-code="0"]') };
    }
    return null;
  }

  async function save(modify) {
    if (isSaving) return;
    isSaving = true;
    try {
      const body = payload();
      const problem = check(body);
      if (problem) {
        if (!problem.el) return showInfo(problem.msg);
        if (problem.row) paintWarnings(true);
        else flagField(problem.el, problem.msg);
        problem.el.focus();
        return;
      }
      if (!(await askYes(modify ? "Are You Sure To Modify ?" : "Are You Sure To Save ?"))) return;

      const response = await fetch("/api/po/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = await response.json();
      if (result.error) return showInfo(result.error);
      apply(result, false);
      if (!window._erpSuppressSaveAlert) await showInfo(modify ? "Record Modified ." : "Record Saved .");
    } finally {
      isSaving = false;
    }
  }

  function digitsOnly(event) {
    const box = event.target;
    if (!box.matches("[data-qty], [data-rate], [data-disc]")) return;
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
    const digit = event.key >= "0" && event.key <= "9";
    const dot = event.key === "." && !box.value.includes(".");
    if (!digit && !dot) event.preventDefault();
  }

  grid.addEventListener("click", (event) => {
    if (event.target.closest("#po-btn-add-line")) {
      readLines();
      lines.push(emptyLine());
      paint();
      total();
      const input = grid.querySelector(`[data-code="${lines.length - 1}"]`);
      if (input) input.focus();
      return;
    }
    const delBtn = event.target.closest("[data-del]");
    if (delBtn) {
      readLines();
      const idx = Number(delBtn.dataset.del);
      if (lines.length <= 1) lines = [emptyLine()];
      else lines.splice(idx, 1);
      paint();
      total();
      return;
    }
    const openBtn = event.target.closest("[data-open]");
    if (openBtn) {
      const input = grid.querySelector(`[data-code="${openBtn.dataset.open}"]`);
      if (input) showMenu(input, "");
      return;
    }
    const codeInput = event.target.closest("[data-code]");
    if (codeInput) {
      showMenu(codeInput, codeInput.value);
      return;
    }
    if (event.target.tagName === "TH" && !lines.length) {
      lines.push(emptyLine());
      paint();
      const input = grid.querySelector('[data-code="0"]');
      if (input) input.focus();
    }
  });

  grid.addEventListener("input", (event) => {
    const input = event.target;
    if (input.matches("[data-code]")) showMenu(input, input.value);
    if (input.matches("[data-qty], [data-rate], [data-disc]")) {
      readLines();
      total();
    }
  });

  grid.addEventListener("keydown", (event) => {
    digitsOnly(event);
    const input = event.target;
    if (event.key === "Escape" && !menu.hidden) {
      // Close the pick list only; app.js would otherwise treat Escape as "close the window".
      event.preventDefault();
      event.stopPropagation();
      menu.hidden = true;
      return;
    }
    if (input.matches("[data-code]") && !menu.hidden) {
      const buttons = [...menu.querySelectorAll("[data-pick]")];
      let active = Number(menu.dataset.active || 0);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        active = event.key === "ArrowDown" ? Math.min(buttons.length - 1, active + 1) : Math.max(0, active - 1);
        menu.dataset.active = String(active);
        buttons.forEach((button, index) => button.classList.toggle("on", index === active));
        return;
      }
      if (event.key === "Enter" && buttons[active]) {
        event.preventDefault();
        choose(buttons[active].dataset.pick);
        return;
      }
    }
    if (event.key === "Enter" && input.matches("[data-code]")) {
      const item = findTyped(input.value);
      if (item) {
        event.preventDefault();
        menu.dataset.index = input.dataset.code;
        choose(item.code);
        return;
      }
    }
    // Enter walks the row (UOM, Qty, Rate, Disc %, Due Date); Enter on Due Date goes to the next line.
    const order = ["uom", "qty", "rate", "disc", "due"];
    const field = order.find((name) => input.matches(`[data-${name}]`));
    if (event.key === "Enter" && field && field !== "due") {
      event.preventDefault();
      grid.querySelector(`[data-${order[order.indexOf(field) + 1]}="${input.dataset[field]}"]`)?.focus();
      return;
    }
    const lastBox = event.key === "Enter" && field === "due";
    if (lastBox && Number(input.dataset.due) < lines.length - 1) {
      event.preventDefault();
      readLines();
      paintWarnings(false);
      grid.querySelector(`[data-code="${Number(input.dataset.due) + 1}"]`)?.focus();
      return;
    }
    if (lastBox || (event.key === "ArrowDown" && input.matches("[data-qty], [data-rate], [data-disc], [data-due]"))) {
      const index = Number(input.dataset.qty || input.dataset.rate || input.dataset.disc || input.dataset.due);
      if (lastBox) event.preventDefault();
      if (index === lines.length - 1) {
        readLines();
        lines.push({ code: "", name: "", uom: (data.measurements && data.measurements[0]) || "NOS", qty: "", rate: "", discount: "0", dueDate: today(), currentStock: 0 });
        paint();
        total();
        const nextInput = grid.querySelector(`[data-code="${index + 1}"]`);
        if (nextInput) nextInput.focus();
      }
    }
  });

  grid.addEventListener("change", (event) => {
    if (painting) return;
    const input = event.target;
    if (input.matches("[data-code]")) {
      const item = findTyped(input.value);
      if (item) {
        menu.dataset.index = input.dataset.code;
        choose(item.code);
      }
    }
    if (input.matches("[data-uom]")) {
      readLines();
    }
    if (input.matches("[data-code], [data-qty]")) {
      readLines();
      paintWarnings(false);
    }
  });

  menu.addEventListener("mousedown", (event) => {
    const button = event.target.closest("[data-pick]");
    if (!button) return;
    event.preventDefault();
    choose(button.dataset.pick);
  });

  // Read-only boxes are skipped by Tab; they still show their values.
  document.querySelector("#po-prefix").tabIndex = -1;
  document.querySelector("#po-total").tabIndex = -1;

  panel.addEventListener("keydown", (event) => {
    const target = event.target;
    const inEditable = target.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select, [contenteditable="true"]');
    if (event.key === "End" && !inEditable) {
      event.preventDefault();
      window.closePo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      menu.hidden = true;
      const saveBtn = document.querySelector("#po-save");
      if (!saveBtn.disabled) saveBtn.click();
      return;
    }
    if (event.key === "Enter" && (target.id === "po-curr" || target.id === "po-cert")) {
      // Stop wizard-shell's Enter-as-Tab (same element, registered later) from moving focus on again.
      event.preventDefault();
      event.stopImmediatePropagation();
      focusFirstItem();
      return;
    }
    if (event.key === "F5") {
      event.preventDefault();
      if (window.openItem) window.openItem();
    }
  });

  // A header field's error clears as soon as the clerk changes that field.
  const clearHeaderFlag = (event) => { if (!grid.contains(event.target)) clearFlag(event.target); };
  panel.addEventListener("input", clearHeaderFlag);
  panel.addEventListener("change", clearHeaderFlag);
  document.querySelector("#po-sch").addEventListener("change", () => paintWarnings(false));

  document.querySelector("#po-vendor").addEventListener("change", () => {
    onVendorChange().then(() => {
      attentions();
    });
  });

  document.querySelector("#po-enquiry").addEventListener("change", (event) => {
    const val = event.target.value;
    if (val) applyEnquiry(val);
  });

  document.querySelector("#po-curr").addEventListener("change", calcCurrency);

  document.querySelector("#po-new").addEventListener("click", () => open("?new=1"));
  document.querySelector("#po-save").addEventListener("click", () => save(saved));
  document.querySelector("#po-modify").addEventListener("click", () => {
    const saveBtn = document.querySelector("#po-save");
    if (saveBtn && saveBtn.disabled) {
      saveBtn.disabled = false;
      document.querySelector("#po-modify").disabled = true;
      if (panel) {
        panel.dataset.docMode = "modify";
        if (typeof panel._erpSyncStatus === "function") panel._erpSyncStatus();
      }
      return;
    }
    save(true);
  });
  document.querySelector("#po-delete").addEventListener("click", async () => {
    if (!saved || !data.note) return;
    if (!(await askYes("Are You Sure To Delete ?"))) return;
    const response = await fetch("/api/po/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: data.note.id })
    });
    const result = await response.json();
    if (result.error) return showInfo(result.error);
    apply(result, false);
    await showInfo("Record Deleted Successfully.");
  });

  document.querySelector("#po-find").addEventListener("keydown", (event) => {
    if (event.key === "Enter") open(`?no=${encodeURIComponent(event.target.value.trim())}`);
  });
  document.querySelector(".po .issue-search").addEventListener("click", (event) => {
    if (event.target.id === "po-find") return;
    open(`?no=${encodeURIComponent(document.querySelector("#po-find").value.trim())}`);
  });

  document.querySelector("#po-first").addEventListener("click", () => data && data.ids[0] && open(`?id=${data.ids[0]}`));
  document.querySelector("#po-last").addEventListener("click", () => data && data.ids.length && open(`?id=${data.ids[data.ids.length - 1]}`));
  document.querySelector("#po-prev").addEventListener("click", () => {
    if (!data || !data.note) return;
    const place = data.ids.indexOf(data.note.id);
    if (place > 0) open(`?id=${data.ids[place - 1]}`);
  });
  document.querySelector("#po-next").addEventListener("click", () => {
    if (!data || !data.note) return;
    const place = data.ids.indexOf(data.note.id);
    if (place >= 0 && place < data.ids.length - 1) open(`?id=${data.ids[place + 1]}`);
  });

  async function printPo() {
    if (!saved || !data || !data.note) {
      await showInfo("No data to Print...");
      return;
    }
    const PK = window.PrintKit;
    const note = data.note;
    const vendor = (data.vendors || []).find((v) => String(v.code) === String(note.vendorCode)) || {};
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);
    const poFullNo = `${document.querySelector("#po-prefix")?.value || ""} ${note.no}`.trim();

    const rowsHtml = (note.lines || []).map((l, i) => {
      const amt = Number(l.amount || (Number(l.qty || 0) * Number(l.rate || 0) * (1 - (Number(l.discount || 0) / 100))));
      return `
        <tr>
          <td class="doc-center">${i + 1}</td>
          <td>
            <div class="doc-item-code">${PK.esc(l.code)}</div>
            <div class="doc-item-desc">${PK.esc(l.name)}</div>
          </td>
          <td class="doc-center">${PK.esc(l.uom || "NOS")}</td>
          <td class="doc-num"><strong>${PK.fmtNum(l.qty, 2)}</strong></td>
          <td class="doc-num">${PK.fmtNum(l.rate, 2)}</td>
          <td class="doc-num">${l.discount ? PK.fmtNum(l.discount, 2) + "%" : "-"}</td>
          <td class="doc-num"><strong>${PK.fmtNum(amt, 2)}</strong></td>
          <td class="doc-center">${l.dueDate ? PK.esc(PK.fmtDate(l.dueDate)) : "-"}</td>
        </tr>
      `;
    }).join("");

    const totalVal = Number(note.purchVal || (note.lines || []).reduce((sum, l) => sum + Number(l.amount || (Number(l.qty || 0) * Number(l.rate || 0) * (1 - (Number(l.discount || 0) / 100)))), 0));

    const docHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Procurement Order", title: "PURCHASE ORDER", subtitle: poFullNo, copyLabel: "ORIGINAL FOR SUPPLIER" })}
        <div class="doc-meta-grid doc-meta-grid--3">
          ${PK.partyCard("Supplier / Vendor", {
            name: vendor.name || document.querySelector("#po-vendor option:checked")?.textContent?.trim() || "-",
            address: vendor.address || "",
            gstin: vendor.gstin || "",
            phone: vendor.phone || "",
            attn: note.kindAttn || ""
          })}
          ${PK.partyCard("Deliver / Bill To", {
            name: comp.name,
            address: comp.addressLines.join("\n"),
            gstin: comp.gstin,
            state: comp.stateName ? `${comp.stateName}${comp.stateCode ? ` (${comp.stateCode})` : ""}` : ""
          })}
          ${PK.metaCard("Order Reference", [
            ["PO No.", poFullNo, true],
            ["PO Date", PK.fmtDate(note.date)],
            ["Ref. Quote", note.refQuoteNo ? `${note.refQuoteNo}${note.refQuoteDate ? " Dt " + PK.fmtDate(note.refQuoteDate) : ""}` : ""],
            ["PR Ref", note.prNo ? `${note.prNo}${note.prDate ? " Dt " + PK.fmtDate(note.prDate) : ""}` : ""],
            ["Validity", note.validFrom ? `${PK.fmtDate(note.validFrom)} to ${PK.fmtDate(note.validTo)}` : ""],
            ["Cost Center", note.costCenterName || ""]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:32px;">Sl</th>
              <th>Item Code / Specification</th>
              <th class="doc-center" style="width:48px;">UOM</th>
              <th class="doc-num" style="width:66px;">Qty</th>
              <th class="doc-num" style="width:72px;">Rate</th>
              <th class="doc-num" style="width:52px;">Disc %</th>
              <th class="doc-num" style="width:86px;">Amount</th>
              <th class="doc-center" style="width:76px;">Due Date</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="8" class="doc-center">No items in purchase order</td></tr>`}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="6" class="doc-num">Total Purchase Order Value</td>
              <td class="doc-num">${PK.fmtRs(totalVal)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Total Order Value in Words</strong>
          ${PK.esc(PK.wordsINR(totalVal))}
        </div>
        ${note.isTestCert ? `<div class="doc-note-alert">Mandatory Requirement: Enclose Test Certificate / Warranty Card with material dispatch.</div>` : ""}
        ${(note.body || note.remark) ? `
          <div class="doc-bank-terms-grid">
            ${note.body ? `<div class="doc-card"><div class="doc-card-label">Terms &amp; Conditions</div><div class="doc-terms-list">${PK.esc(note.body)}</div></div>` : ""}
            ${note.remark ? `<div class="doc-card doc-card--tinted"><div class="doc-card-label">Internal Remarks</div><div class="doc-terms-list">${PK.esc(note.remark)}</div></div>` : ""}
          </div>
        ` : ""}
        ${PK.signatures(comp, { leftLabel: "Supplier's Acceptance Signature", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Purchase Order - ${poFullNo}`,
      html: docHtml,
      size: "a4",
      orientation: "portrait",
      supportsCopySelector: true,
      defaultCopy: "ORIGINAL FOR SUPPLIER"
    });
  }

  document.querySelector("#po-print")?.addEventListener("click", printPo);
  document.querySelector("#po-close").addEventListener("click", () => window.closePo());
  document.querySelector("#po-btn-close-x")?.addEventListener("click", () => window.closePo());

  document.querySelector("#po-corres").addEventListener("click", () => {
    if (!saved || !data.note || !window.openCorres) return;
    window.openCorres({
      cat: "PurchasePO",
      key: String(data.note.id),
      onChange: () => window.corresCaption("PurchasePO", data.note.id).then((text) => {
        document.querySelector("#po-corres").textContent = text;
      })
    });
  });

  // Compact layout (po-layout.css): wizard bar joins the title row, Search PO joins the footer.
  // Only with that stylesheet linked, so removing its <link> reverts the layout completely.
  function dockChrome() {
    if (!document.querySelector('link[href*="po-layout.css"]')) return;
    const title = panel.querySelector(":scope > .po-title");
    const bar = panel.querySelector(":scope > .erp-wizard-bar");
    if (title && bar) title.insertBefore(bar, title.lastElementChild);
    const search = panel.querySelector(":scope > .issue-search-row");
    const footer = panel.querySelector(":scope > .actions");
    if (search && footer) footer.prepend(search);
  }
  window.addEventListener("load", dockChrome); // after wizard-shell's DOMContentLoaded build, for any opener

  window.openPo = function openPo(isNew) {
    dockChrome();
    panel.hidden = false;
    open(isNew ? "?new=1" : "");
  };

  window.getPoContext = function getPoContext() {
    return {
      poid: data && data.note ? Number(data.note.id) : 0,
      vendorCode: Number(document.querySelector("#po-vendor")?.value || 0),
      poNo: document.querySelector("#po-no")?.value || "",
      poDate: document.querySelector("#po-date")?.value || "",
      costCntrId: Number(document.querySelector("#po-cost-center")?.value || 0)
    };
  };

  window.openPoFromEnquiry = async function openPoFromEnquiry(enqId) {
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    dockChrome();
    panel.classList.remove("erp-panel-parked");
    panel.removeAttribute("aria-hidden");
    await open("?new=1");
    await applyEnquiry(enqId);
    panel.hidden = false;
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(panel);
  };
  window.openPO = window.openPo;

  window.closePo = function closePo() {
    menu.hidden = true;
    panel.hidden = true;
    if (window.closeCorres) window.closeCorres();
  };
  window.closePO = window.closePo;
})();
