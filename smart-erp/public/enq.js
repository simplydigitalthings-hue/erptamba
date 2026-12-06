(() => {
  const panel = document.querySelector("#enq");
  const grid = document.querySelector("#enq-grid");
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

  function itemLabel(code) {
    const item = itemByCode(code);
    return item ? `${item.code}  ${item.name}` : (code || "");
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
    const below = host.bottom - rect.bottom;
    if (menu.offsetHeight > below && rect.top - host.top > below) {
      menu.style.top = `${rect.top - host.top - panel.clientTop + panel.scrollTop - menu.offsetHeight}px`;
    }
  }

  async function fillPrice(index) {
    const line = lines[index];
    const item = itemByCode(line.code);
    if (!item) return;
    const vendor = Number(document.querySelector("#enq-vendor").value) || 0;
    const response = await fetch(`/api/enquiry/rate?vendor=${vendor}&item=${item.id}`);
    if (!response.ok) return;
    const price = await response.json();
    readLines();
    const picked = line.picked || {};
    if (line.rate === picked.rate) line.rate = price.rate || "";
    if (line.moq === picked.moq) line.moq = price.moq || "";
    line.amount = money((Number(line.moq) || 0) * (Number(line.rate) || 0));
    paint();
    total();
  }

  function choose(code) {
    const index = Number(menu.dataset.index);
    const item = itemByCode(code);
    menu.hidden = true;
    if (!item || !Number.isFinite(index)) return;
    readLines();
    lines[index].code = item.code;
    lines[index].name = item.name;
    lines[index].uom = item.unit || "";
    lines[index].picked = { moq: lines[index].moq, rate: lines[index].rate };
    paint(`[data-moq="${index}"]`);
    fillPrice(index);
  }

  function total() {
    const sum = lines.reduce((amount, line) => amount + (Number(line.moq) || 0) * (Number(line.rate) || 0), 0);
    document.querySelector("#enq-total").value = money(sum);
  }

  function emptyLine() {
    return { code: "", name: "", uom: "", moq: "", rate: "", amount: "0.00" };
  }

  let painting = false;
  // focusSel: box to focus afterwards; by default the box that had focus keeps it (same data-* key).
  function paint(focusSel) {
    menu.hidden = true;
    const had = grid.contains(document.activeElement) ? document.activeElement : null;
    const key = had && [...had.attributes].find((a) => /^data-(code|name|uom|moq|rate)$/.test(a.name));
    // Replacing the focused input fires "change" on the old box mid-repaint; the change handler ignores that.
    painting = true;
    grid.innerHTML = `<table><thead><tr>
      <th>Sl.No</th><th>Item Code / Part No.</th><th>Item/Component Name</th><th>UOM</th><th>MOQ</th><th>Rate</th><th>Amount</th><th style="width:36px"></th>
    </tr></thead><tbody>${lines.map((line, index) => `<tr>
      <td>${index + 1}</td>
      <td><div class="item-pick"><input data-code="${index}" value="${esc(line.code)}" autocomplete="off" placeholder="Pick item..."><button type="button" class="item-open" data-open="${index}" tabindex="-1" title="Choose item">&#9662;</button></div></td>
      <td><input data-name="${index}" value="${esc(line.name)}"></td>
      <td><input data-uom="${index}" value="${esc(line.uom)}"></td>
      <td><input data-moq="${index}" value="${esc(line.moq)}" placeholder="0"></td>
      <td><input data-rate="${index}" value="${esc(line.rate)}" placeholder="0.00"></td>
      <td><input data-amt="${index}" class="calc" value="${esc(line.amount || "0.00")}" readonly></td>
      <td style="text-align:center"><button type="button" class="erp-row-del" data-del="${index}" title="Remove row" tabindex="-1">&times;</button></td>
    </tr>`).join("")}</tbody></table>
    <div class="erp-grid-add-bar">
      <button type="button" id="enq-btn-add-line" class="btn erp-btn-add-line">+ Add Item</button>
      <span class="erp-grid-hint">Type an item code and press Enter, or click the arrow to pick. Enter moves along the row; Enter on Rate goes to the next line. [F5] Item Master. Ctrl+S saves.</span>
    </div>`;
    painting = false;
    const sel = focusSel || (key ? `[${key.name}="${key.value}"]` : "");
    const target = sel && grid.querySelector(sel);
    if (target) target.focus();
    paintWarnings(false);
  }

  function rowInput(problem) {
    return grid.querySelector(`[data-${problem.field}="${problem.index}"]`);
  }

  // Same rules and order as the save check, on the rows that would be saved.
  // While typing (full = false) only unknown codes are flagged; the rest wait for Save.
  function rowProblems(full) {
    const out = [];
    lines.forEach((line, index) => {
      const sl = index + 1;
      const code = String(line.code || "").trim();
      const name = String(line.name || "").trim();
      if (!code && !name && !(Number(line.moq) > 0)) return;
      const add = (field, msg) => out.push({ index, field, msg: `Row ${sl}: ${msg}` });
      if (!code) { if (full) add("code", "enter an item code."); return; }
      if (!itemByCode(code)) { add("code", `no item has the code "${code}". Pick one from the list, or press F5 to add it.`); return; }
      if (!full) return;
      if (!name) return add("name", "enter the item name.");
      if (!String(line.uom || "").trim()) return add("uom", "enter the unit, for example Kg or Nos.");
      const moq = Number(line.moq);
      if (!Number.isFinite(moq) || moq === 0) add("moq", "minimum order quantity must be more than 0.");
    });
    return out;
  }

  function paintWarnings(full) {
    grid.querySelectorAll(".enq-row-msg").forEach((node) => node.remove());
    grid.querySelectorAll("tr.enq-row-bad").forEach((tr) => tr.classList.remove("enq-row-bad"));
    grid.querySelectorAll('[aria-invalid="true"]').forEach((node) => {
      node.removeAttribute("aria-invalid");
      node.removeAttribute("aria-describedby");
    });
    const problems = rowProblems(full);
    problems.forEach((problem) => {
      const input = rowInput(problem);
      if (!input) return;
      const row = input.closest("tr");
      const note = document.createElement("div");
      note.className = "enq-row-msg";
      note.id = `enq-row-${problem.index}-err`;
      note.textContent = problem.msg;
      row.classList.add("enq-row-bad");
      row.children[2].appendChild(note);
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", note.id);
    });
    const saveBtn = document.querySelector("#enq-save");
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
    const note = document.createElement("span");
    note.className = "enq-field-err";
    note.id = `${el.id}-err`;
    note.setAttribute("role", "alert");
    note.textContent = message;
    el.closest("label").appendChild(note);
    el.setAttribute("aria-invalid", "true");
    el.setAttribute("aria-describedby", note.id);
  }

  function focusFirstItem() {
    const codes = [...grid.querySelectorAll("[data-code]")];
    const target = codes.find((input) => !input.value.trim()) || codes[0];
    if (target) target.focus();
  }

  function addLineAndFocus() {
    readLines();
    lines.push(emptyLine());
    paint(`[data-code="${lines.length - 1}"]`);
    total();
  }

  function readLines() {
    lines.forEach((line, index) => {
      const code = grid.querySelector(`[data-code="${index}"]`);
      const name = grid.querySelector(`[data-name="${index}"]`);
      const uom = grid.querySelector(`[data-uom="${index}"]`);
      const moq = grid.querySelector(`[data-moq="${index}"]`);
      const rate = grid.querySelector(`[data-rate="${index}"]`);
      if (code) {
        const item = findTyped(code.value);
        line.code = item ? item.code : code.value.trim();
      }
      if (name) line.name = name.value;
      if (uom) line.uom = uom.value;
      if (moq) line.moq = moq.value;
      if (rate) line.rate = rate.value;
      line.amount = money((Number(line.moq) || 0) * (Number(line.rate) || 0));
    });
  }

  function attentions() {
    const vendor = Number(document.querySelector("#enq-vendor").value) || 0;
    const names = (data.attentions || []).filter((row) => row.vendorCode === vendor).map((row) => row.name);
    const contact = ((data.vendors || []).find((row) => row.code === vendor) || {}).contact || "";
    if (contact) names.push(contact);
    document.querySelector("#enq-attn-list").innerHTML = [...new Set(names.filter(Boolean))].map((name) => `<option value="${esc(name)}"></option>`).join("");
  }

  function fillLists() {
    document.querySelector("#enq-vendor").innerHTML = `<option value=""></option>${(data.vendors || []).map((row) => `<option value="${row.code}" data-addr="${esc(row.addr || "").replace(/\r\n|\n|\r/g, "&#10;")}" data-cust="${esc(row.cust || "")}">${esc(row.name)}</option>`).join("")}`;
    document.querySelector("#enq-prefix").value = data.prefix || "";
  }

  function apply(next, blank) {
    panel.querySelectorAll('.enq-head [aria-invalid="true"]').forEach(clearFlag);
    data = next;
    saved = Boolean(next.note) && !blank;
    fillLists();
    const note = blank ? null : next.note;
    document.querySelector("#enq-no").value = note ? note.no : (blank ? next.nextNo : "");
    document.querySelector("#enq-date").value = note && note.date ? note.date : today();
    document.querySelector("#enq-vendor").value = note ? String(note.vendorCode || "") : "";
    document.querySelector("#enq-attn").value = note ? note.attn : "";
    document.querySelector("#enq-remark").value = note ? note.remark : "";
    document.querySelector("#enq-cert").checked = note ? note.cert : false;
    const idHidden = document.querySelector("#enq-id");
    if (idHidden) idHidden.value = note && note.id ? String(note.id) : "";
    lines = note ? note.lines.map((line) => ({ ...line })) : [];
    if (blank && lines.length === 0) lines.push(emptyLine());
    document.querySelector("#enq-new").disabled = !saved && blank;
    document.querySelector("#enq-modify").disabled = !saved;
    document.querySelector("#enq-delete").disabled = !saved;
    document.querySelector("#enq-to-po").disabled = !saved;
    document.querySelector("#enq-save").disabled = saved && !blank;
    if (panel) {
      panel.dataset.docMode = (blank || !saved) ? "new" : "view";
      if (typeof panel._erpSyncStatus === "function") panel._erpSyncStatus();
    }
    const corres = document.querySelector("#enq .corres");
    corres.hidden = !saved;
    if (saved && note && window.corresCaption) window.corresCaption("Enquiry", note.id).then((text) => { corres.textContent = text; });
    attentions();
    paint();
    total();
    if (note) document.querySelector("#enq-total").value = note.total || document.querySelector("#enq-total").value;
  }

  async function load(query) {
    const response = await fetch(`/api/enquiry${query || ""}`);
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
    const cleanLines = lines.filter((l) => String(l.code || "").trim() || String(l.name || "").trim() || Number(l.moq) > 0);
    return {
      id: saved && data.note ? data.note.id : 0,
      no: document.querySelector("#enq-no").value,
      date: document.querySelector("#enq-date").value,
      vendorCode: Number(document.querySelector("#enq-vendor").value),
      attn: document.querySelector("#enq-attn").value,
      remark: document.querySelector("#enq-remark").value,
      cert: document.querySelector("#enq-cert").checked,
      lines: cleanLines
    };
  }

  // Returns the first problem as { msg, el, row } or null. Same checks, same order as before.
  function check(body) {
    const field = (id) => document.getElementById(id);
    if (!body.vendorCode) return { msg: "Choose a vendor.", el: field("enq-vendor") };
    if (!String(body.no || "").trim()) return { msg: "Enter the enquiry number.", el: field("enq-no") };
    if (!body.lines.length) return { msg: "Add at least one item.", el: grid.querySelector('[data-code="0"]'), row: true };
    const first = rowProblems(true)[0];
    if (first) return { msg: first.msg, el: rowInput(first), row: true };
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
        if (problem.row) {
          if (!paintWarnings(true).length) {
            const row = problem.el.closest("tr");
            const note = document.createElement("div");
            note.className = "enq-row-msg";
            note.setAttribute("role", "alert");
            note.textContent = problem.msg;
            row.classList.add("enq-row-bad");
            row.children[2].appendChild(note);
          }
        } else flagField(problem.el, problem.msg);
        problem.el.focus();
        return;
      }
      if (!(await askYes(modify ? "Are You Sure To Modify ?" : "Are You Sure To Save ?"))) return;
      const response = await fetch("/api/enquiry/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (result.error) return showInfo(result.error);
      apply(result, false);
      if (!window._erpSuppressSaveAlert) await showInfo(modify ? "Record Modified." : "Record Saved .");
    } finally {
      isSaving = false;
    }
  }

  function digitsOnly(event) {
    const box = event.target;
    if (!box.matches("[data-moq], [data-rate], #enq-total")) return;
    if (event.key === "Enter" && box.id === "enq-total") {
      event.preventDefault();
      document.querySelector("#enq-remark").focus();
      return;
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
    const digit = event.key >= "0" && event.key <= "9";
    const dot = event.key === "." && !box.value.includes(".");
    if (!digit && !dot) event.preventDefault();
  }

  grid.addEventListener("click", (event) => {
    if (event.target.closest("#enq-btn-add-line")) {
      addLineAndFocus();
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
    const open = event.target.closest("[data-open]");
    if (open) {
      const input = grid.querySelector(`[data-code="${open.dataset.open}"]`);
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
    if (input.matches("[data-moq], [data-rate]")) {
      readLines();
      const index = input.dataset.moq || input.dataset.rate;
      const amount = grid.querySelector(`[data-amt="${index}"]`);
      if (amount) amount.value = lines[index].amount;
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
      }
      return;
    }
    if (event.key === "Enter" && input.matches("[data-name], [data-uom], [data-moq]")) {
      event.preventDefault();
      const index = input.dataset.name || input.dataset.uom || input.dataset.moq;
      const next = input.matches("[data-moq]") ? "rate" : (input.matches("[data-name]") ? "uom" : "moq");
      grid.querySelector(`[data-${next}="${index}"]`)?.focus();
      return;
    }
    if (event.key === "Enter" && input.matches("[data-rate]")) {
      event.preventDefault();
      const index = Number(input.dataset.rate);
      readLines();
      paintWarnings(false);
      if (index === lines.length - 1) addLineAndFocus();
      else grid.querySelector(`[data-code="${index + 1}"]`)?.focus();
      return;
    }
    if (event.key === "ArrowDown" && input.matches("[data-name], [data-uom], [data-moq], [data-rate]")) {
      const index = Number(input.dataset.name || input.dataset.uom || input.dataset.moq || input.dataset.rate);
      if (index === lines.length - 1) addLineAndFocus();
    }
  });

  grid.addEventListener("change", (event) => {
    if (painting) return;
    const input = event.target;
    if (!input.matches("[data-code], [data-name], [data-uom], [data-moq]")) return;
    const item = input.matches("[data-code]") && findTyped(input.value);
    if (item) {
      menu.dataset.index = input.dataset.code;
      choose(item.code);
      return;
    }
    readLines();
    paintWarnings(false);
  });

  menu.addEventListener("mousedown", (event) => {
    const button = event.target.closest("[data-pick]");
    if (!button) return;
    event.preventDefault();
    choose(button.dataset.pick);
  });

  // Read-only boxes are skipped by Tab; they still show their values.
  document.querySelector("#enq-prefix").tabIndex = -1;
  document.querySelector("#enq-total").tabIndex = -1;

  panel.addEventListener("keydown", (event) => {
    const target = event.target;
    const inEditable = target.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select, [contenteditable="true"]');
    if (event.key === "End" && !inEditable) {
      event.preventDefault();
      window.closeEnq();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      menu.hidden = true;
      const saveBtn = document.querySelector("#enq-save");
      if (!saveBtn.disabled) saveBtn.click();
      return;
    }
    if (event.key === "Enter" && target.id === "enq-cert") {
      // Last header field. Stop wizard-shell's Enter-as-Tab (same element, registered later) moving focus on again.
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

  document.querySelector("#enq-vendor").addEventListener("change", attentions);
  document.querySelector("#enq-total").addEventListener("keydown", digitsOnly);
  document.querySelector("#enq-total").addEventListener("dblclick", () => { readLines(); total(); });
  document.querySelector("#enq-new").addEventListener("click", () => open("?new=1"));
  document.querySelector("#enq-save").addEventListener("click", () => save(saved));
  document.querySelector("#enq-modify").addEventListener("click", () => {
    const saveBtn = document.querySelector("#enq-save");
    if (saveBtn && saveBtn.disabled) {
      saveBtn.disabled = false;
      document.querySelector("#enq-modify").disabled = true;
      if (panel) {
        panel.dataset.docMode = "modify";
        if (typeof panel._erpSyncStatus === "function") panel._erpSyncStatus();
      }
      return;
    }
    save(true);
  });
  document.querySelector("#enq-print")?.addEventListener("click", () => {
    const enqId = data && data.note ? Number(data.note.id) : Number(document.querySelector("#enq-id")?.value || 0);
    if (enqId > 0 && typeof window.openServerPrintPreview === "function") {
      window.openServerPrintPreview(`/api/print?type=enq&id=${encodeURIComponent(enqId)}`, {
        title: `Enquiry - ${document.querySelector("#enq-no")?.value || enqId}`,
        size: "a4",
        orientation: "portrait"
      });
    } else if (typeof window.smartPrint === "function") {
      window.smartPrint(panel);
    }
  });
  document.querySelector("#enq-delete").addEventListener("click", async () => {
    if (!saved || !data.note) return;
    if (!(await askYes("Are You Sure To Delete"))) return;
    const response = await fetch("/api/enquiry/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: data.note.id }) });
    const result = await response.json();
    if (result.error) return showInfo(result.error);
    apply(result, false);
    await showInfo("Record Deleted Successfully.");
  });
  document.querySelector("#enq-find").addEventListener("keydown", (event) => {
    if (event.key === "Enter") open(`?no=${encodeURIComponent(event.target.value.trim())}`);
  });
  document.querySelector(".enq .issue-search").addEventListener("click", (event) => {
    if (event.target.id === "enq-find") return;
    open(`?no=${encodeURIComponent(document.querySelector("#enq-find").value.trim())}`);
  });
  document.querySelector("#enq-first").addEventListener("click", () => data && data.ids[0] && open(`?id=${data.ids[0]}`));
  document.querySelector("#enq-last").addEventListener("click", () => data && data.ids.length && open(`?id=${data.ids[data.ids.length - 1]}`));
  document.querySelector("#enq-prev").addEventListener("click", () => {
    if (!data || !data.note) return;
    const place = data.ids.indexOf(data.note.id);
    if (place > 0) open(`?id=${data.ids[place - 1]}`);
  });
  document.querySelector("#enq-next").addEventListener("click", () => {
    if (!data || !data.note) return;
    const place = data.ids.indexOf(data.note.id);
    if (place >= 0 && place < data.ids.length - 1) open(`?id=${data.ids[place + 1]}`);
  });
  document.querySelector("#enq-close").addEventListener("click", () => window.closeEnq());
  document.querySelector("#enq .corres").addEventListener("click", () => {
    if (!saved || !data.note || !window.openCorres) return;
    window.openCorres({
      cat: "Enquiry",
      key: String(data.note.id),
      onChange: () => window.corresCaption("Enquiry", data.note.id).then((text) => {
        document.querySelector("#enq .corres").textContent = text;
      })
    });
  });

  // Compact layout (enq-layout.css): wizard bar and close button join the title row, Search joins the footer.
  // Only with that stylesheet linked, so removing its <link> reverts the layout completely.
  function dockChrome() {
    if (!document.querySelector('link[href*="enq-layout.css"]')) return;
    const title = panel.querySelector(":scope > .enq-title");
    const bar = panel.querySelector(":scope > .erp-wizard-bar");
    if (title && bar) title.insertBefore(bar, title.querySelector(".corres"));
    const closeX = document.querySelector("#enq-btn-close-top");
    if (title && closeX) title.append(closeX);
    const search = panel.querySelector(":scope > .issue-search-row");
    const footer = panel.querySelector(":scope > .actions");
    if (search && footer) footer.prepend(search);
  }
  window.addEventListener("load", dockChrome); // after wizard-shell's DOMContentLoaded build, for any opener

  window.openEnq = function openEnq(isNew) {
    dockChrome();
    panel.hidden = false;
    open(isNew ? "?new=1" : "");
  };

  document.querySelector("#enq-to-po").addEventListener("click", () => {
    if (!data || !data.note || !data.note.id) return;
    const enqId = data.note.id;
    if (window.closeEnq) window.closeEnq();
    if (window.openPoFromEnquiry) window.openPoFromEnquiry(enqId);
  });
  window.getEnqContext = function getEnqContext() {
    return {
      enqId: data && data.note ? Number(data.note.id) : Number(document.querySelector("#enq-id")?.value || 0),
      vendorCode: Number(document.querySelector("#enq-vendor")?.value || 0),
      no: document.querySelector("#enq-no")?.value || ""
    };
  };

  window.closeEnq = function closeEnq() {
    menu.hidden = true;
    panel.hidden = true;
    if (window.closeCorres) window.closeCorres();
  };
})();
