// GRN print (2026-12-16): quantities come from the same line fields the grid uses, and the date is a short date-time
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("GRN print reads the grid's line fields, not names the server never sends", () => {
  const grn = read("public/grn.js");
  const print = grn.slice(grn.indexOf("async function printGrn()"), grn.indexOf("window.openPrintPreview", grn.indexOf("async function printGrn()")));
  assert.doesNotMatch(print, /qtyReci|qtyAccp|qtyDc|qtyRej/);
  for (const f of ["l.dnQty", "l.qty", "l.rejQty", "l.accpQty"]) assert.ok(print.includes(f), f);
});

test("GRN date-time is sent as YYYY-MM-DDTHH:MM, not the long Date string", () => {
  const server = read("server.js");
  assert.doesNotMatch(server, /grnDateTime: row\.recdate \? String\(row\.recdate\) : ""/);
  assert.match(server, /grnDateTime: row\.recdate \? String\(row\.recdate\)\.slice\(0, 16\) : ""/, "the pool returns recdate as text (docs/adr/0001), so the first 16 characters are YYYY-MM-DDTHH:MM");
});

test("server GRN print puts DC qty, received, accepted and rejected under the right headings", () => {
  const { renderGrn } = require("../print-templates");
  const html = renderGrn({ name: "Co" }, {
    note: { purchId: 9, grnDateTime: "2026-11-15T07:50", dcNo: "DC-1" },
    vendor: { name: "V" },
    lines: [{ itemCode: "A", dnQty: 100, qty: 98, rejQty: 3, accpQty: 95, toStock: 98 }, { itemCode: "B", dnQty: 10, qty: 10, rejQty: 0, accpQty: 0, toStock: 10 }]
  });
  const heads = [...html.matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map((m) => m[1]);
  assert.deepEqual(heads.slice(3), ["DC Qty", "Received", "Accepted", "Rejected"]);
  const cells = (code) => {
    const row = html.split("<tr>").find((r) => r.includes(`doc-item-code">${code}<`));
    return [...row.matchAll(/class="doc-num">(?:<[^>]+>)*([\d.]+|-)/g)].map((m) => m[1]);
  };
  assert.deepEqual(cells("A"), ["100.00", "98.00", "95.00", "3.00"], "accepted is the inspected qty, not the temporary stock");
  assert.deepEqual(cells("B"), ["10.00", "10.00", "-", "0.00"], "before inspection accepted is not claimed");
});
