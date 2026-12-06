// Cash flow hub redesign: no hard-coded company on the voucher preview, bank balances reach the overview, ids kept.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

function hubSlice(html) {
  const s = html.indexOf('<section id="cashflow-hub"');
  return html.slice(s, html.indexOf("</section>", html.indexOf('cf-parties-datalist"></datalist>')));
}

test("voucher preview takes the company from My Company Details", () => {
  const hub = hubSlice(read("public/index.html"));
  assert.doesNotMatch(hub, /BHARANI|Foundry, Extrusion|ABC Metals|16-11-2026/);
  assert.match(hub, /<h3 id="cf-pv-company"><\/h3>/);
  const js = read("public/cashflow.js");
  assert.match(js, /el\("cf-pv-company"\)\.textContent = String\(d\?\.head \|\| ""\)/);
});

test("overview and forecast count bank balances, not raw bank rows", () => {
  const src = read("server.js");
  assert.doesNotMatch(src, /\(balances\.banks \|\| \[\]\)\.reduce/);
  assert.equal((src.match(/\(balances\.bankBalances \|\| \[\]\)\.reduce/g) || []).length, 2);
  assert.match(src, /cashBalance: balances\.cashBalance,\s*banks: balances\.bankBalances,\s*totalLiquid,/);
});

test("a zero forecast stays zero instead of showing liquid funds", () => {
  assert.match(read("public/cashflow.js"), /fc\?\.projectedNet \?\? ov\.totalLiquid/);
});

test("hub keeps the ids the script binds to", () => {
  const hub = hubSlice(read("public/index.html"));
  for (const id of ["cf-total-liquid-val", "cf-btn-refresh", "cf-btn-close", "cf-kpi-liquid", "cf-bank-cards-container",
    "cf-monthly-chart-container", "cf-forecast-buckets-container", "cf-book-tbody", "cf-batch-tbody", "cf-sv-btn-save",
    "cf-voucher-preview-card", "cf-aa-btn-commit", "cf-aa-status", "cf-parties-datalist"]) {
    assert.ok(hub.includes(`id="${id}"`), id);
  }
  assert.match(read("public/index.html"), /cashflow-layout\.css\?v=[^"]+"><!-- Cash flow hub redesign \(Hallmark\); remove this line to revert -->/);
});

test("bank opening balance follows the Banks master: Credit [+], Debit [-], everywhere it is read", () => {
  const src = read("server.js");
  assert.match(src, /const BANK_OPENING_SIGNED = "\(CASE WHEN is_debit IS TRUE THEN -1 ELSE 1 END\) \* COALESCE\(bank_op_bal, 0\)";/);
  assert.equal((src.match(/\$\{BANK_OPENING_SIGNED\}/g) || []).length, 5);
  assert.doesNotMatch(src, /COALESCE\(bank_op_bal, 0\) AS|SUM\(b\.bank_op_bal\)|is_debit \? Number|is_debit === false/);
  assert.match(read("public/index.html"), /id="bank-credit" type="radio" value="credit" checked> Credit \[\+\]/);
});
