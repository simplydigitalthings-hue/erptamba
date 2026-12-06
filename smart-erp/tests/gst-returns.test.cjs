// Export GST returns (BUGS_FOUND.md, 2026-12-06): GSTR-1 portal tables and e-invoice supply types.
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildGstr1Json, generateEInvoiceJson } = require("../tax-engine.js");

const inv = (o) => ({
  invno: "S1", idt: "06-12-2026", supply_type: "N", pos_state: "29", customer_gstin: "",
  taxable_amt: 1000, cgst_rate: 9, sgst_rate: 9, igst_rate: 0, cgst_amt: 90, sgst_amt: 90, igst_amt: 0, total_inv_val: 1180,
  ...o
});
const igst = { cgst_rate: 0, sgst_rate: 0, igst_rate: 18, cgst_amt: 0, sgst_amt: 0, igst_amt: 180 };
const zero = { cgst_rate: 0, sgst_rate: 0, igst_rate: 0, cgst_amt: 0, sgst_amt: 0, igst_amt: 0, total_inv_val: 1000 };

test("GSTR-1: header from the company and period", () => {
  const j = buildGstr1Json({ invoices: [] }, { gstin: "29ABCDE1234F1Z5", fp: "122026" });
  assert.deepEqual(j, { gstin: "29ABCDE1234F1Z5", fp: "122026" });
});

test("GSTR-1: each kind of sale lands in its table", () => {
  const j = buildGstr1Json({ invoices: [
    inv({ invno: "B1", customer_gstin: "29AAAAA0000A1Z5" }),
    inv({ invno: "B2", customer_gstin: "29AAAAA0000A1Z5" }),
    inv({ invno: "SZ1", supply_type: "SEZIGST", customer_gstin: "27BBBBB0000B1Z5", pos_state: "27", ...igst }),
    inv({ invno: "SZ2", supply_type: "SEZLUT", customer_gstin: "27BBBBB0000B1Z5", pos_state: "27", ...zero }),
    inv({ invno: "CL1", pos_state: "27", ...igst, taxable_amt: 100000, igst_amt: 18000, total_inv_val: 118000 }),
    inv({ invno: "CS1" }), inv({ invno: "CS2" }),
    inv({ invno: "E1", supply_type: "IGST", pos_state: "96", ...igst, ship_bill_no: "1234567", sbdt: "07-12-2026", port_code: "INNSA1" }),
    inv({ invno: "E2", supply_type: "LUT", pos_state: "96", ...zero })
  ] }, { gstin: "29ABCDE1234F1Z5", fp: "122026" });

  const reg = j.b2b.find((g) => g.ctin === "29AAAAA0000A1Z5");
  assert.deepEqual(reg.inv.map((i) => [i.inum, i.inv_typ, i.idt]), [["B1", "R", "06-12-2026"], ["B2", "R", "06-12-2026"]]);
  const sez = j.b2b.find((g) => g.ctin === "27BBBBB0000B1Z5");
  assert.deepEqual(sez.inv.map((i) => [i.inv_typ, i.itms[0].itm_det.rt, i.itms[0].itm_det.iamt]), [["SEWP", 18, 180], ["SEWOP", 0, 0]]);

  assert.deepEqual(j.b2cl, [{ pos: "27", inv: [{ inum: "CL1", idt: "06-12-2026", val: 118000, itms: [{ num: 1, itm_det: { txval: 100000, rt: 18, iamt: 18000, csamt: 0 } }] }] }]);
  assert.deepEqual(j.b2cs, [{ sply_ty: "INTRA", pos: "29", typ: "OE", rt: 18, txval: 2000, iamt: 0, camt: 180, samt: 180, csamt: 0 }]);

  const wpay = j.exp.find((g) => g.exp_typ === "WPAY").inv[0];
  assert.deepEqual([wpay.inum, wpay.sbnum, wpay.sbdt, wpay.sbpcode, wpay.itms[0].iamt], ["E1", "1234567", "07-12-2026", "INNSA1", 180]);
  const wopay = j.exp.find((g) => g.exp_typ === "WOPAY").inv[0];
  assert.deepEqual([wopay.inum, wopay.itms[0].rt, wopay.itms[0].iamt, "sbnum" in wopay], ["E2", 0, 0, false]);
});

test("GSTR-1: an unregistered inter-state sale up to Rs 1,00,000 goes to b2cs as INTER", () => {
  const j = buildGstr1Json({ invoices: [inv({ pos_state: "27", ...igst })] }, { gstin: "29ABCDE1234F1Z5", fp: "122026" });
  assert.equal(j.b2cl, undefined);
  assert.deepEqual([j.b2cs[0].sply_ty, j.b2cs[0].pos, j.b2cs[0].iamt], ["INTER", "27", 180]);
});

const einv = (o) => generateEInvoiceJson({
  docNo: "S1", docDate: "2026-12-06",
  supplier: { gstin: "29ABCDE1234F1Z5", stateCode: "29" },
  buyer: { gstin: "", name: "Buyer", stateCode: "96", posState: "96", pincode: 560001 },
  items: [{ name: "Valve", qty: 10, rate: 100, taxableAmt: 1000, gstRate: 0 }],
  totals: { taxableAmt: 1000, totalVal: 1000 },
  ...o
})[0];

test("e-invoice: export under LUT is EXPWOP at 0% with a URP buyer abroad and ExpDtls", () => {
  const j = einv({ supplyType: "LUT", exportDetails: { shipBillNo: "1234567", shipBillDate: "2026-12-07", portCode: "INNSA1" } });
  assert.equal(j.TranDtls.SupTyp, "EXPWOP");
  assert.deepEqual([j.BuyerDtls.Gstin, j.BuyerDtls.Pos, j.BuyerDtls.Stcd, j.BuyerDtls.Pin], ["URP", "96", "96", 999999]);
  assert.deepEqual([j.ItemList[0].GstRt, j.ItemList[0].IgstAmt, j.ItemList[0].CgstAmt], [0, 0, 0]);
  assert.deepEqual(j.ExpDtls, { ShipBNo: "1234567", ShipBDt: "07/12/2026", Port: "INNSA1", RefClm: "N" });
  assert.equal(j.DocDtls.Dt, "06/12/2026");
});

test("e-invoice: export with IGST paid is EXPWP at IGST 18, no ExpDtls when not filled", () => {
  const j = einv({ supplyType: "IGST", items: [{ name: "Valve", qty: 10, rate: 100, taxableAmt: 1000, gstRate: 18 }] });
  assert.equal(j.TranDtls.SupTyp, "EXPWP");
  assert.deepEqual([j.ItemList[0].GstRt, j.ItemList[0].IgstAmt], [18, 180]);
  assert.equal(j.ExpDtls, undefined);
});

test("e-invoice: SEZ types keep the buyer GSTIN; an IGST-paid SEZ unit in the own state is IGST on intra", () => {
  const sez = { gstin: "29BBBBB0000B1Z5", name: "SEZ", stateCode: "29", posState: "29", pincode: 560100 };
  const paid = einv({ supplyType: "SEZIGST", buyer: sez, items: [{ name: "V", qty: 1, rate: 1000, taxableAmt: 1000, gstRate: 18 }] });
  assert.deepEqual([paid.TranDtls.SupTyp, paid.TranDtls.IgstOnIntra, paid.BuyerDtls.Gstin], ["SEZWP", "Y", "29BBBBB0000B1Z5"]);
  assert.deepEqual([paid.ItemList[0].IgstAmt, paid.ItemList[0].CgstAmt], [180, 0]);
  const lut = einv({ supplyType: "SEZLUT", buyer: { ...sez, stateCode: "27", posState: "27" } });
  assert.deepEqual([lut.TranDtls.SupTyp, lut.TranDtls.IgstOnIntra, lut.ItemList[0].GstRt], ["SEZWOP", "N", 0]);
});

test("e-invoice: a normal sale follows the invoice's own intra / inter split", () => {
  const b = { gstin: "29CCCCC0000C1Z5", name: "B", stateCode: "29", posState: "29" };
  const j = einv({ buyer: b, intra: true, items: [{ name: "V", qty: 1, rate: 1000, taxableAmt: 1000, gstRate: 18 }] });
  assert.deepEqual([j.TranDtls.SupTyp, j.ItemList[0].CgstAmt, j.ItemList[0].SgstAmt, j.ItemList[0].IgstAmt], ["B2B", 90, 90, 0]);
});

test("GSTR-1: a foreign-currency invoice is converted to rupees at its exchange rate", () => {
  const j = buildGstr1Json({ invoices: [inv({ invno: "U1", supply_type: "IGST", pos_state: "96", ...igst, todayval: 85,
    taxable_amt: 100, igst_amt: 18, total_inv_val: 118 })] }, { gstin: "24ABCDE1234F1Z5", fp: "122026" });
  const row = j.exp[0].inv[0];
  assert.deepEqual([row.val, row.itms[0].txval, row.itms[0].iamt], [10030, 8500, 1530]);
});

test("e-invoice: ForCur from a 3-letter currency name, not for Rupees", () => {
  assert.equal(einv({ supplyType: "LUT", exportDetails: { currency: "usd" } }).ExpDtls.ForCur, "USD");
  assert.equal(einv({ supplyType: "LUT", exportDetails: { currency: "Rupees" } }).ExpDtls, undefined);
});

test("no made-up GSTINs / heat numbers at start-up, and GST files need a real company GSTIN", () => {
  const fs = require("node:fs"), path = require("node:path");
  const db = fs.readFileSync(path.join(__dirname, "../db.js"), "utf8");
  const seed = db.slice(db.indexOf("async function seedGSTDefaults"), db.indexOf("module.exports"));
  assert.ok(!/COALESCE\(\s*(gstin|heat_no|batch_no|mtc_no|hsn_code)/.test(seed), "seedGSTDefaults must not fill made-up values");
  assert.ok(seed.includes("SET gstin = NULL WHERE gstin = '29AABCC5678A1Z2'"), "existing fake customer GSTINs are cleared");
  const server = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  assert.ok(!server.includes('|| "29AABCB1234F1Z5"'), "no fake company GSTIN fallback");
  assert.equal((server.match(/companyGstinProblem\(/g) || []).length >= 4, true, "helper + company save + GSTR-1 + e-invoice");
  assert.ok(!/JOIN customer c ON c\.factory_id = [a-z]+\.factory_id AND c\.cust_id/.test(server), "every customer join carries the year");
});
