// Wrong-number fixes of 2026-12-22 (BUGS_FOUND.md): outward shortfalls refused, a 0% GST rate stays 0%,
// the server works out the sales invoice GST split, GSTR-1 HSN summary (table 12) and documents issued (table 13).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { buildGstr1Json, gstr1HsnProblems, generateEWayBillJson } = require("../tax-engine.js");

const server = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
const slice = (from, to) => {
  const a = server.indexOf(from), b = server.indexOf(to, a);
  assert.ok(a > 0 && b > a, `${from} must exist in server.js`);
  return server.slice(a, b);
};
const ctx = {};
vm.runInNewContext(
  slice("function shortfallError(", "function readBody(") +
  slice("function purchaseLineSplit(", "async function invpurchBundle(") +
  slice("async function issueFromStore(", "async function issueFromItem("),
  ctx
);

test("shortfall: a store issue for more than is there is refused and writes no issue row", async () => {
  const writes = [];
  const client = {
    async query(sql) {
      if (/^\s*SELECT/.test(sql)) return { rows: [{ id: 1, bal_qty: 40, trak: "" }, { id: 2, bal_qty: 20, trak: "" }] };
      writes.push(sql);
      return { rows: [] };
    }
  };
  await assert.rejects(ctx.issueFromStore(client, { factory_id: 1, year_label: "Y" }, 9, 1, 5, 100, 2), (err) => {
    assert.equal(err.status, 409);
    assert.match(err.message, /SlNo\. 2: not enough stock in the store: only 60 available, 100 asked/);
    return true;
  });
  assert.equal(writes.some((w) => /INSERT INTO store_iss_sub/.test(w)), false);
});

test("shortfall: every outward movement is guarded, and the server answers the reason instead of a 500", () => {
  assert.equal((server.match(/> 1e-6\) throw shortfallError\(/g) || []).length, 7);
  assert.match(server, /if \(err\.status >= 400 && err\.status < 500\) return sendJson\(res, err\.status/);
  assert.match(server, /more than the customer's job-work balance/);
});

test("purchase line: an IGST line keeps CGST / SGST at 0, and the amounts are worked out", () => {
  assert.deepEqual({ ...ctx.purchaseLineSplit(1000, { cgstRate: 0, sgstRate: 0, igstRate: 18, cgstAmt: 90 }) },
    { gstRate: 18, cgstRate: 0, cgstAmt: 0, sgstRate: 0, sgstAmt: 0, igstRate: 18, igstAmt: 180 });
  assert.deepEqual({ ...ctx.purchaseLineSplit(1000, { gstRate: 12 }) },
    { gstRate: 12, cgstRate: 6, cgstAmt: 60, sgstRate: 6, sgstAmt: 60, igstRate: 0, igstAmt: 0 });
  assert.equal(ctx.purchaseLineSplit(1000, { gstRate: 0, cgstRate: 0, sgstRate: 0, igstRate: 0 }).gstRate, 0);
});

test("purchase invoice: the line's saved rate and HSN are not overwritten by the item master", () => {
  assert.match(server, /i\.hsn_code AS item_hsn_code, i\.gst_rate AS item_gst_rate/);
  assert.doesNotMatch(server, /Number\(r\.gst_rate\) \|\| Number\(r\.taxes\) \|\| 18/);
  assert.doesNotMatch(server, /Number\(r\.gst_rate\) \|\| 18/);
});

test("sales invoice: the server works out the split; a total more than Rs 1 off is refused", () => {
  const t = ctx.invoiceGstSplit({ taxable: 1000, cgstRate: 9, sgstRate: 9, other: 50, roundOff: 0.4 });
  assert.deepEqual({ ...t }, { cgstAmt: 90, sgstAmt: 90, igstAmt: 0, totalGst: 180, total: 1230.4 });
  assert.equal(ctx.invoiceTotalProblem(t.total, 1231), "");
  assert.match(ctx.invoiceTotalProblem(t.total, 1240.4), /worked out Rs 1230\.40 .* sent Rs 1240\.40/);
  assert.doesNotMatch(server, /\/ 1\.18\)/); // no made-up 18% back-calculation
});

test("e-way bill: a 0% line stays 0%, it is not turned into 18%", () => {
  const bill = generateEWayBillJson({
    docNo: "D1", docDate: "2026-12-22", supplier: { gstin: "29ABCDE1234F1Z5", stateCode: "29" },
    buyer: { stateCode: "29" }, items: [{ name: "Valve", qty: 1, taxableAmt: 100, gstRate: 0 }], totals: { taxableAmt: 100 }
  }).billLists[0];
  assert.deepEqual([bill.itemList[0].cgstRate, bill.itemList[0].sgstRate, bill.itemList[0].igstRate], [0, 0, 0]);
  assert.doesNotMatch(server, /gstRate: 18,\n\s*isService: false/); // DC e-way bill no longer fixed at 18%
});

const inv = (o) => ({
  invno: "INV/1", idt: "06-12-2026", supply_type: "N", pos_state: "29", customer_gstin: "29AAAAA0000A1Z5", inv_type: "MFG",
  taxable_amt: 1000, cgst_rate: 9, sgst_rate: 9, igst_rate: 0, cgst_amt: 90, sgst_amt: 90, igst_amt: 0, total_inv_val: 1180,
  lines: [{ hsn: "8481", uom: "NOS", descr: "Ball valve 1/2\"", qty: 3, amount: 300 }, { hsn: "8481", uom: "NOS", descr: "Valve", qty: 7, amount: 700 }],
  ...o
});

test("GSTR-1 hsn: lines share the invoice's value and tax; b2b and b2c lists from 05-2025", () => {
  const j = buildGstr1Json({ invoices: [
    inv(),
    inv({ invno: "INV/2", customer_gstin: "", taxable_amt: 100, cgst_amt: 9, sgst_amt: 9, total_inv_val: 118,
      lines: [{ hsn: "8482", uom: "KG", descr: "Bush", qty: 2.5, amount: 100 }] }),
    inv({ invno: "L7", inv_type: "LABOUR", sac_code: "998898", lines: [{ uom: "NOS", descr: "Plating", qty: 50, amount: 1000 }] })
  ] }, { gstin: "29ABCDE1234F1Z5", fp: "122026" });
  assert.deepEqual(j.hsn.hsn_b2b, [
    { num: 1, hsn_sc: "8481", desc: "Ball valve 1 2", uqc: "NOS", qty: 10, rt: 18, txval: 1000, iamt: 0, camt: 90, samt: 90, csamt: 0 },
    { num: 2, hsn_sc: "998898", desc: "Plating", uqc: "NA", qty: 0, rt: 18, txval: 1000, iamt: 0, camt: 90, samt: 90, csamt: 0 }
  ]);
  assert.deepEqual(j.hsn.hsn_b2c, [{ num: 1, hsn_sc: "8482", desc: "Bush", uqc: "KGS", qty: 2.5, rt: 18, txval: 100, iamt: 0, camt: 9, samt: 9, csamt: 0 }]);
  assert.deepEqual(j.doc_issue.doc_det[0].docs, [
    { num: 1, from: "INV/1", to: "INV/2", totnum: 2, cancel: 0, net_issue: 2 },
    { num: 2, from: "L7", to: "L7", totnum: 1, cancel: 0, net_issue: 1 }
  ]);
});

test("GSTR-1 hsn: one hsn.data list before 05-2025, and an uneven split still adds up", () => {
  const j = buildGstr1Json({ invoices: [inv({ taxable_amt: 100, cgst_amt: 9, sgst_amt: 9,
    lines: [1, 2, 3].map((n) => ({ hsn: "8481", uom: "NOS", descr: "V", qty: 1, amount: 1 })) })] }, { gstin: "29ABCDE1234F1Z5", fp: "042025" });
  assert.equal(j.hsn.hsn_b2b, undefined);
  assert.deepEqual([j.hsn.data.length, j.hsn.data[0].txval, j.hsn.data[0].camt, j.hsn.data[0].qty], [1, 100, 9, 3]);
});

test("GSTR-1 hsn: invoices with no lines or no HSN are named", () => {
  assert.deepEqual(gstr1HsnProblems({ invoices: [inv(), inv({ invno: "X1", lines: [] }), inv({ invno: "X2", lines: [{ hsn: "", amount: 1 }] })] }),
    ["X1 has no item lines", "X2 has an item with no HSN code"]);
});
