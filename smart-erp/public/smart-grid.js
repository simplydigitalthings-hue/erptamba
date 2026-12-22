/* Tamba Smart-ERP — Phase 2 Keyboard-First Line-Item Grid (#8)
 * Progressive keyboard navigation across the 6 core transaction grids (#enq, #po, #grn, #quote, #dc, #invoice-mfg):
 *   - ArrowDown / ArrowUp: jump cleanly between rows in the same column (outside <select>/<textarea>)
 *   - Ctrl+Enter: trigger the screen's "+ Add Item" button and focus the new row's first editable input
 *   - Smooth scrollIntoView on row focus */
(function () {
  const ADD_BTN_BY_SECTION = {
    enq: "#enq-add",
    po: "#po-add",
    grn: "#grn-btn-add, .grn-add-row",
    quote: "#quote-btn-add, #quote-add-row",
    dc: "#dc-btn-add, #dc-add-row",
    "invoice-mfg": "#invmfg-btn-add, #invmfg-add-row"
  };

  function rowInputs(tr) {
    return Array.from(tr.querySelectorAll("input:not([type='hidden']):not([disabled]):not([readonly]), select:not([disabled])"));
  }

  document.addEventListener("keydown", (e) => {
    const target = e.target;
    if (!target || !target.closest) return;
    const sec = target.closest("#enq, #po, #grn, #quote, #dc, #invoice-mfg");
    if (!sec) return;
    const tr = target.closest("tbody tr");
    if (!tr) return;

    // Ctrl+Enter -> Add new row and focus first editable cell
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      const sel = ADD_BTN_BY_SECTION[sec.id];
      const addBtn = sel ? sec.querySelector(sel) : null;
      if (addBtn && !addBtn.disabled) {
        e.preventDefault();
        const tbody = tr.parentElement;
        addBtn.click();
        setTimeout(() => {
          const lastRow = tbody && tbody.lastElementChild;
          const cells = lastRow ? rowInputs(lastRow) : [];
          if (cells.length) {
            cells[0].focus();
            if (typeof cells[0].select === "function") cells[0].select();
          }
        }, 60);
      }
      return;
    }

    // ArrowDown / ArrowUp -> jump to same column in adjacent row (skip <select> & <textarea>)
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && target.tagName === "INPUT" && target.type !== "number") {
      const cells = rowInputs(tr);
      const colIdx = cells.indexOf(target);
      if (colIdx < 0) return;
      const nextRow = e.key === "ArrowDown" ? tr.nextElementSibling : tr.previousElementSibling;
      if (!nextRow) return;
      const nextCells = rowInputs(nextRow);
      const dest = nextCells[Math.min(colIdx, nextCells.length - 1)];
      if (dest) {
        e.preventDefault();
        dest.focus();
        dest.scrollIntoView({ block: "nearest" });
      }
    }
  });
})();
