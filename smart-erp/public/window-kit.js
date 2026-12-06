/* Shared helpers for the redesigned business windows (Labour, SubCon, Inspection and later screens).
 * - erpToday(d): local YYYY-MM-DD. toISOString() is UTC, so before 05:30 IST it gives yesterday.
 * - erpFlags(section, saveBtn): inline entry errors instead of alert() pop-ups. `return flags.stop(field, "message")`
 *   shows the message in the field's label (or by Save when there is no field), marks the field invalid and focuses
 *   it; it clears when the field is edited or another button in the window is used. Styled by .erp-field-err.
 * - Chrome docking for windows whose layout CSS is linked: wizard-shell's "More Actions" menu swallows Find and
 *   sits on its own footer row; this gives Find back to its search box, puts the menu next to Save, and moves the
 *   wizard bar into the title bar.
 */
(() => {
  window.erpToday = function (d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  window.erpFlags = function (section, saveBtn) {
    function clear(el) {
      if (!el || el.getAttribute("aria-invalid") !== "true") return;
      const noteId = el.getAttribute("aria-describedby");
      el.removeAttribute("aria-invalid");
      el.removeAttribute("aria-describedby");
      if (noteId) document.getElementById(noteId)?.remove();
    }

    function clearAll() {
      section.querySelectorAll('[aria-invalid="true"]').forEach(clear);
      section.querySelectorAll(".erp-field-err").forEach((n) => n.remove());
    }

    let raisedAt = null; // the click that raised a message must not clear it while bubbling up

    function stop(el, message) {
      clearAll();
      raisedAt = window.event || null;
      const note = document.createElement("span");
      note.className = "erp-field-err";
      note.id = `${section.id}-${el?.id || "save"}-err`;
      note.setAttribute("role", "alert");
      note.textContent = String(message).replace(/[\s.!]*$/, ".").replace(/\s+/g, " ").trim();
      if (el) {
        const label = el.id ? section.querySelector(`label[for="${el.id}"]`) : null;
        (label || el.closest("label") || el.parentElement).appendChild(note);
        el.setAttribute("aria-invalid", "true");
        el.setAttribute("aria-describedby", note.id);
        el.focus();
      } else {
        saveBtn.before(note);
      }
      return false;
    }

    section.addEventListener("input", (e) => clear(e.target));
    section.addEventListener("change", (e) => clear(e.target));
    section.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (btn && btn !== saveBtn && e !== raisedAt) clearAll();
    });
    return { stop, clearAll };
  };

  // section id -> layout stylesheet that owns its docking (removing that <link> reverts the window)
  const DOCKED = {
    "labour-po": "family-po-layout.css",
    "labour-dc-in": "family-po-layout.css",
    "labour-dc-out": "family-po-layout.css",
    "subcon-po": "family-po-layout.css",
    "subcon-dc-out": "family-po-layout.css",
    "subcon-dc-in": "family-po-layout.css",
    "labour-invoice": "invoice-mfg-layout.css",
    "subcon-scn": "scnpurch-layout.css",
    "subcon-invoice": "invoice-mfg-layout.css"
  };
  window.erpDockedWindows = DOCKED;

  function dock(section) {
    const title = section.querySelector(":scope > [class$='-titlebar'], :scope > * > [class$='-titlebar']");
    const bar = section.querySelector(":scope > .erp-wizard-bar, :scope > * > .erp-wizard-bar");
    if (title && bar && bar.parentElement !== title) title.insertBefore(bar, title.lastElementChild);
    const find = section.querySelector("[id$='-btn-find']");
    const search = find && section.querySelector("[class*='search-group'], [class*='footer-left']");
    if (find && search && !search.contains(find)) {
      find.classList.remove("erp-more-menu-item");
      find.removeAttribute("role");
      const input = search.querySelector("input[type='text'], input:not([type])");
      if (input) input.after(find);
      else search.appendChild(find);
    }
    const save = section.querySelector("[id$='-btn-save']");
    const more = section.querySelector(".erp-more-actions-wrap");
    if (save && more && more.previousElementSibling !== save) save.after(more);
    // SCN-style windows (same as scnpurch.js dockChrome): search into the footer toolbar, unit note under the grid
    const toolbar = section.querySelector(".scnpurch-toolbar");
    const searchBox = section.querySelector(".scnpurch-search-box");
    if (toolbar && searchBox && searchBox.parentElement !== toolbar) toolbar.prepend(searchBox);
    const guide = section.querySelector("[id$='-unit-guide']");
    const wrapper = section.querySelector(".scnpurch-grid-wrapper");
    if (guide && wrapper && guide.previousElementSibling !== wrapper) wrapper.after(guide);
    const bottom = section.querySelector(".scnpurch-bottom-row");
    if (bottom && !bottom.querySelector("*")) bottom.hidden = true;
  }

  window.addEventListener("load", () => {
    for (const [id, css] of Object.entries(DOCKED)) {
      const section = document.getElementById(id);
      if (section && document.querySelector(`link[href*="${css}"]`)) dock(section);
    }
  });

  // Windows that keep their legacy Save code (Stores, Production, Masters, Finance, HR, Maintenance): a validation
  // alert() raised synchronously by a Save / Update click becomes an inline note (at the field the code then
  // focuses, else by Save); "saved" messages become a toast. Server errors after an await have no click event and
  // still use the pop-up. Remove foundry-generic.css's link (or this block) to get the old pop-ups back.
  const INLINE_SAVE = new Set(["company", "users", "staff", "shift", "headings", "machine", "customer", "supplier", "vendor", "category", "item", "bom", "stores", "process", "expense", "income", "banks", "currency", "curr-today", "cost", "prod-setup", "pt-details", "print-info", "prodn", "iwo", "iwo-return", "scn", "assm", "mat", "plan", "capa", "schd", "esti", "stock", "traceability-window", "traveler-hub", "spectro-hub", "gauge-hub", "recipe-hub", "issue", "tool", "scngen", "ist", "cashflow-hub", "payments", "receipts", "bank-trans", "adv-adjust", "attendance", "staff-loan", "salary", "maintain-sch", "maintain-pro", "breakdown", "calibrate", "convert", "rights", "audit-window"]);
  const SAVE_BTN = /(^|[-_\s])(save|update|modify|store)([-_\s]|$)/i;
  const DONE_MSG = /\b(saved|success|successfully|stored|updated|deleted|modified)\b/i;
  const nativeAlert = window.alert.bind(window);
  window.alert = function (message) {
    const ev = window.event;
    const btn = ev && ev.type === "click" && ev.target && ev.target.closest ? ev.target.closest("button") : null;
    const section = btn ? btn.closest("section[id]") : null;
    if (!section || !INLINE_SAVE.has(section.id) || !document.querySelector('link[href*="foundry-generic.css"]') ||
        !SAVE_BTN.test(`${btn.id} ${btn.textContent.trim()}`)) return nativeAlert(message);
    if (DONE_MSG.test(String(message))) {
      if (typeof window.showToast === "function") return window.showToast(String(message), "success");
      return nativeAlert(message);
    }
    const flags = section.__erpSaveFlags || (section.__erpSaveFlags = window.erpFlags(section, btn));
    flags.stop(null, message);
    setTimeout(() => { // legacy code calls field.focus() right after alert(); move the note to that field
      const f = document.activeElement;
      if (f && f !== btn && section.contains(f) && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)) flags.stop(f, message);
    }, 0);
  };

  // Most Masters / Production windows validate on the server and show the answer in the shared #info dialog
  // (each file's showInfo()). Within a few seconds of a Save click in those windows, that dialog becomes the same
  // inline note by Save, or a toast when it reports success.
  let lastSave = null;
  document.addEventListener("click", (e) => {
    const btn = e.target.closest ? e.target.closest("button") : null;
    const section = btn ? btn.closest("section[id]") : null;
    if (section && INLINE_SAVE.has(section.id) && SAVE_BTN.test(`${btn.id} ${btn.textContent.trim()}`)) lastSave = { section, btn, at: Date.now() };
  }, true);
  window.addEventListener("load", () => {
    const info = document.getElementById("info");
    const text = document.getElementById("info-text");
    if (!info || !text) return;
    new MutationObserver(() => {
      if (info.hidden || !lastSave || Date.now() - lastSave.at > 15000 || !document.querySelector('link[href*="foundry-generic.css"]')) return;
      const { section, btn } = lastSave;
      if (section.hidden || !btn.offsetParent) return;
      const message = text.textContent.trim();
      if (!message) return;
      info.hidden = true;
      if (DONE_MSG.test(message) && typeof window.showToast === "function") { lastSave = null; window.showToast(message, "success"); return; }
      if (DONE_MSG.test(message)) { info.hidden = false; return; }
      const flags = section.__erpSaveFlags || (section.__erpSaveFlags = window.erpFlags(section, btn));
      flags.stop(null, message);
      btn.focus();
    }).observe(info, { attributes: true, attributeFilter: ["hidden"] });
  });
})();
