// Money / tax fixes of 2026-12-06 (BUGS_FOUND.md): Purchase Invoice GST rates across a state switch,
// Customer PO 0% GST, P&F % and Rs both filled, Quotation total read-only.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

function loadRecalcRow() {
  const src = read("public/invpurch.js");
  const start = src.indexOf("function recalcRow(l) {");
  const end = src.indexOf("function recalcTotals()", start);
  assert.ok(start > 0 && end > start, "recalcRow must exist in invpurch.js");
  const ctx = {
    factoryState: "24",
    dom: { packForwd: { value: "0" }, vendor: { value: "1" } },
    meta: { allVendors: [{ code: 1, stateCode: "24" }] }
  };
  vm.runInNewContext(src.slice(start, end), ctx);
  return { ctx, recalcRow: ctx.recalcRow, setVendorState: (s) => { ctx.meta.allVendors[0].stateCode = s; } };
}

const line = (extra) => ({ accpQty: 10, rate: 100, discount: 0, gstRate: 18, ...extra });

test("Purchase Invoice: a new line gets the item rate, and keeps it when the vendor's state flips", () => {
  const { recalcRow, setVendorState } = loadRecalcRow();
  const l = line();
  recalcRow(l);
  assert.deepEqual([l.cgstRate, l.sgstRate, l.igstRate], [9, 9, 0]);
  setVendorState("27");
  recalcRow(l);
  assert.deepEqual([l.cgstRate, l.sgstRate, l.igstRate, l.igstAmt], [0, 0, 18, 180]);
  setVendorState("24");
  recalcRow(l);
  assert.deepEqual([l.cgstRate, l.sgstRate, l.igstRate, l.cgstAmt], [9, 9, 0, 90]);
});

test("Purchase Invoice: a saved IGST line keeps its total rate when switched to the own state", () => {
  const { recalcRow } = loadRecalcRow();
  const l = line({ cgstRate: 0, sgstRate: 0, igstRate: 12 });
  recalcRow(l);
  assert.deepEqual([l.cgstRate, l.sgstRate, l.igstRate], [6, 6, 0]);
});

test("Purchase Invoice: a deliberate 0% line stays 0% on both sides", () => {
  const { recalcRow, setVendorState } = loadRecalcRow();
  const l = line({ cgstRate: 0, sgstRate: 0, igstRate: 0 });
  recalcRow(l);
  assert.equal(l.cgstRate + l.sgstRate + l.igstRate, 0);
  setVendorState("27");
  recalcRow(l);
  assert.equal(l.cgstRate + l.sgstRate + l.igstRate, 0);
  assert.equal(l.amount, 1000);
});

test("Customer PO: a saved 0% GST reloads as 0%, not 18%", () => {
  const src = read("public/mfgpo.js");
  assert.ok(src.includes("fmt2(note.tinPerc ?? 18)"), "renderNote must keep a saved 0%");
  assert.ok(!src.includes("note.tinPerc || 18"), "the old 0 -> 18 fallback must be gone");
  assert.ok(src.includes("Total Order Value (incl. GST)"), "the PO print must show the total with GST");
});

test("P&F % and Rs both filled is refused on screen and on the server", () => {
  const server = read("server.js");
  assert.equal((server.match(/Fill P&F % or P&F Rs, not both\./g) || []).length, 2, "Sales and Labour save handlers");
  assert.ok(read("public/invoice-mfg.js").includes('flagField(dom.pfRs, "Fill P&F % or P&F Rs, not both.")'));
  assert.ok(read("public/labour-invoice.js").includes('flags.stop(dom.pfRs, "Fill P&F % or P&F Rs, not both.")'));
});

test("Quotation total can't be typed in", () => {
  assert.match(read("public/index.html"), /<input[^>]*id="quote-tot-val"[^>]*readonly/);
});
