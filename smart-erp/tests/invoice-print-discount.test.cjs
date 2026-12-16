// Design review 2026-12-16: the register's tax invoice print shows line discount, so Amount reconciles with Qty x Rate
const test = require("node:test");
const assert = require("node:assert/strict");
const { renderTaxInvoiceMfg } = require("../print-templates");

test("server tax invoice print shows Disc% for a discounted line", () => {
  const html = renderTaxInvoiceMfg({ name: "Co" }, { note: { invNo: "1", totVal: 300, lines: [{ code: "A", qty: 1, rate: 600, discount: 50, amount: 300 }] } });
  assert.match(html, /Disc%/);
  assert.match(html, /50\.00%/);
});
