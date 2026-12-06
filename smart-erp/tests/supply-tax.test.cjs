const test = require("node:test");
const assert = require("node:assert");
const { erpSupplyTax: tax } = require("../public/supply-tax.js");

test("normal supply in own state splits 18% into CGST 9 + SGST 9", () => {
  const s = tax.gstSplit(100000, "N", "29", "29");
  assert.deepStrictEqual([s.cgstRate, s.sgstRate, s.igstRate], [9, 9, 0]);
  assert.deepStrictEqual([s.cgstAmt, s.sgstAmt, s.igstAmt], [9000, 9000, 0]);
  assert.strictEqual(s.intra, true);
});

test("normal supply to another state is IGST 18", () => {
  const s = tax.gstSplit(100000, "N", "27", "29");
  assert.deepStrictEqual([s.cgstAmt, s.sgstAmt, s.igstRate, s.igstAmt], [0, 0, 18, 18000]);
  assert.strictEqual(s.intra, false);
});

test("export under LUT is 0% whatever the state", () => {
  for (const pos of ["96", "29"]) {
    const s = tax.gstSplit(100000, "LUT", pos, "29");
    assert.deepStrictEqual([s.cgstRate, s.sgstRate, s.igstRate, s.cgstAmt + s.sgstAmt + s.igstAmt], [0, 0, 0, 0]);
  }
});

test("export with IGST paid is IGST 18 even for an SEZ unit in the own state", () => {
  const s = tax.gstSplit(100000, "IGST", "29", "29");
  assert.deepStrictEqual([s.cgstAmt, s.sgstAmt, s.igstRate, s.igstAmt], [0, 0, 18, 18000]);
});

test("amounts round to paise like the old code", () => {
  const s = tax.gstSplit(1234.57, "N", "29", "29");
  assert.strictEqual(s.cgstAmt, Math.round(1234.57 * 9) / 100);
});

test("unknown or missing supply type is treated as normal (old invoices)", () => {
  assert.strictEqual(tax.gstSplit(100, undefined, "29", "29").type, "N");
  assert.strictEqual(tax.gstSplit(100, "", "27", "29").igstAmt, 18);
});

test("customer abroad defaults to export under LUT, others to normal", () => {
  assert.strictEqual(tax.defaultSupplyType("96"), "LUT");
  assert.strictEqual(tax.defaultSupplyType("29"), "N");
  assert.strictEqual(tax.defaultSupplyType(""), "N");
});

test("print declaration per supply type", () => {
  assert.strictEqual(tax.declaration("LUT", "AD290424000123X"), "Supply meant for export under LUT No. AD290424000123X without payment of IGST");
  assert.strictEqual(tax.declaration("IGST"), "Supply meant for export on payment of IGST");
  assert.strictEqual(tax.declaration("N"), "");
});

test("server check: rates must match the supply type", () => {
  assert.strictEqual(tax.ratesProblem("LUT", { cgstRate: 0, sgstRate: 0, igstRate: 0 }), "");
  assert.match(tax.ratesProblem("LUT", { igstRate: 18 }), /0%/);
  assert.match(tax.ratesProblem("IGST", { cgstRate: 9, sgstRate: 9 }), /IGST/);
  assert.strictEqual(tax.ratesProblem("N", { cgstRate: 9, sgstRate: 9 }), "");
});

test("SEZ under LUT is 0% and SEZ with IGST paid is IGST 18, like the export types", () => {
  const lut = tax.gstSplit(100000, "SEZLUT", "27", "29");
  assert.deepStrictEqual([lut.cgstAmt, lut.sgstAmt, lut.igstAmt], [0, 0, 0]);
  const paid = tax.gstSplit(100000, "SEZIGST", "29", "29");
  assert.deepStrictEqual([paid.cgstAmt, paid.sgstAmt, paid.igstRate, paid.igstAmt], [0, 0, 18, 18000]);
  assert.strictEqual(tax.ratesProblem("SEZLUT", { igstRate: 18 }) !== "", true);
  assert.strictEqual(tax.ratesProblem("SEZIGST", { igstRate: 18 }), "");
});

test("SEZ print declarations", () => {
  assert.strictEqual(tax.declaration("SEZLUT", "AD1"), "Supply meant for SEZ unit / developer for authorised operations under LUT No. AD1 without payment of IGST");
  assert.strictEqual(tax.declaration("SEZIGST"), "Supply meant for SEZ unit / developer for authorised operations on payment of IGST");
});

test("which types need a LUT, and party checks for export and SEZ", () => {
  assert.deepStrictEqual(["N", "LUT", "IGST", "SEZLUT", "SEZIGST"].map(tax.needsLut), [false, true, false, true, false]);
  assert.match(tax.partyProblem("LUT", { posState: "29", gstin: "" }), /Other Countries/);
  assert.strictEqual(tax.partyProblem("IGST", { posState: "96", gstin: "" }), "");
  assert.match(tax.partyProblem("SEZIGST", { posState: "27", gstin: "" }), /GSTIN/);
  assert.strictEqual(tax.partyProblem("SEZLUT", { posState: "27", gstin: "27AAAAA0000A1Z5" }), "");
  assert.strictEqual(tax.partyProblem("N", { posState: "29", gstin: "" }), "");
});
