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
  for (const f of ["l.dnQty", "l.qty", "l.rejQty", "l.toStock"]) assert.ok(print.includes(f), f);
});

test("GRN date-time is sent as YYYY-MM-DDTHH:MM, not the long Date string", () => {
  const server = read("server.js");
  assert.doesNotMatch(server, /grnDateTime: row\.recdate \? String\(row\.recdate\) : ""/);
  assert.match(server, /grnDateTime: row\.recdate \? String\(row\.recdate\)\.slice\(0, 16\) : ""/, "the pool returns recdate as text (docs/adr/0001), so the first 16 characters are YYYY-MM-DDTHH:MM");
});
