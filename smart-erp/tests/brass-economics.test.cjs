"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { pool } = require("../db");
const {
  ALLOY_DENSITIES,
  parsePositiveIntId,
  validateIsoDate,
  calculateBrassPartCost,
  reconcileScrapBatch,
  computeMillBarterBalances,
  analyzeRateImpact,
  listMillBarterLedger,
  listScrapReconciliations
} = require("../brass-economics-engine");

test("calculateBrassPartCost computes round/hex/square/hollow gross wt, scrap credit, and multi-currency price", () => {
  const res = calculateBrassPartCost({
    shape: "round",
    alloy: "IS-319",
    dimA: 20,
    cutLengthMm: 25,
    partingMm: 3,
    finishedWeightGrams: 42,
    burningLossPct: 2,
    rodRatePerKg: 524,
    scrapRatePerKg: 446.5,
    cycleTimeSec: 18,
    machineRatePerHr: 400,
    platingRatePerKg: 65,
    subconPerPc: 0.5,
    packingPerPc: 0.35,
    overheadPct: 5,
    marginPct: 12,
    currency: "USD",
    fxRate: 84.32
  });

  assert.ok(ALLOY_DENSITIES["IS-319"] > 8.4);
  assert.ok(res.grossWeightGrams > 74 && res.grossWeightGrams < 75);
  assert.ok(res.recoverableScrapGrams > 31 && res.recoverableScrapGrams < 32.5);
  assert.ok(res.grossMetalCostRs > res.netMetalCostRs);
  assert.equal(res.machiningCostRs, 2);
  assert.ok(res.unitPriceRs > res.totalCostRs);
  assert.equal(res.pricePer1000Rs, Number((res.unitPriceRs * 1000).toFixed(2)));
  assert.ok(res.unitPriceFx > 0 && res.unitPriceFx < res.unitPriceRs);

  const hexRes = calculateBrassPartCost({
    shape: "hex",
    alloy: "CW614N",
    dimA: 19,
    cutLengthMm: 27,
    partingMm: 3,
    finishedWeightGrams: 50,
    rodRatePerKg: 524,
    scrapRatePerKg: 446.5
  });
  assert.ok(hexRes.grossWeightGrams > 78 && hexRes.grossWeightGrams < 81);
});

test("blank burningLossPct stays 0% (no hidden preset) and non-INR without fxRate throws 400", () => {
  const blankBurn = calculateBrassPartCost({
    shape: "round", alloy: "IS-319", dimA: 20, cutLengthMm: 25, partingMm: 3,
    finishedWeightGrams: 42, burningLossPct: "", rodRatePerKg: 524, scrapRatePerKg: 446.5
  });
  assert.equal(blankBurn.burningLossPct, 0);
  assert.equal(blankBurn.burningLossGrams, 0);

  assert.throws(
    () => calculateBrassPartCost({ shape: "round", dimA: 20, cutLengthMm: 20, currency: "USD", fxRate: 0 }),
    (err) => err.status === 400
  );
});

test("reconcileScrapBatch flags chhil leakage and rejects impossible weights > rodIssuedKg", () => {
  const bad = reconcileScrapBatch({
    rodIssuedKg: 100,
    finishedWtKg: 55,
    scrapReturnedKg: 38,
    allowedLossPct: 2,
    scrapRatePerKg: 446.5
  });
  assert.equal(bad.expectedScrapKg, 45);
  assert.equal(bad.unaccountedLossKg, 7);
  assert.equal(bad.lossPct, 7);
  assert.equal(bad.excessLossKg, 5);
  assert.equal(bad.financialLeakageRs, 2232.5);
  assert.equal(bad.status, "LEAKAGE_ALERT");

  const ok = reconcileScrapBatch({
    rodIssuedKg: 100,
    finishedWtKg: 55,
    scrapReturnedKg: 43.5,
    allowedLossPct: 2,
    scrapRatePerKg: 446.5
  });
  assert.equal(ok.unaccountedLossKg, 1.5);
  assert.equal(ok.excessLossKg, 0);
  assert.equal(ok.financialLeakageRs, 0);
  assert.equal(ok.status, "OK");

  assert.throws(
    () => reconcileScrapBatch({ rodIssuedKg: 100, finishedWtKg: 60, scrapReturnedKg: 50 }),
    (err) => err.status === 400
  );
});

test("computeMillBarterBalances merges case/whitespace variants and separates KG from Rs", () => {
  const summary = computeMillBarterBalances([
    { mill_name: "Shreeji Extrusion", tx_type: "SCRAP_SENT", scrap_kg: 1000, rod_kg: 0, conversion_rate_per_kg: 0, conversion_amount_rs: 0, amount_paid_rs: 0 },
    { mill_name: "  shreeji   extrusion ", tx_type: "ROD_RECEIVED", scrap_kg: 0, rod_kg: 750, conversion_rate_per_kg: 38, conversion_amount_rs: 28500, amount_paid_rs: 0 },
    { mill_name: "SHREEJI EXTRUSION", tx_type: "CONVERSION_PAID", scrap_kg: 0, rod_kg: 0, conversion_rate_per_kg: 0, conversion_amount_rs: 0, amount_paid_rs: 15000 }
  ]);

  assert.equal(summary.mills.length, 1);
  const m = summary.mills[0];
  assert.equal(m.totalScrapSentKg, 1000);
  assert.equal(m.totalRodReceivedKg, 750);
  assert.equal(m.metalBalanceKg, 250);
  assert.equal(m.conversionBilledRs, 28500);
  assert.equal(m.conversionPaidRs, 15000);
  assert.equal(m.moneyBalanceRs, 13500);
});

test("analyzeRateImpact uses consistent markup-on-cost % (no false THIN_MARGIN at unchanged 5% markup)", () => {
  const inputs = {
    shape: "round", alloy: "IS-319", dimA: 20, cutLengthMm: 25, partingMm: 3,
    finishedWeightGrams: 42, rodRatePerKg: 500, scrapRatePerKg: 430,
    cycleTimeSec: 15, machineRatePerHr: 360, overheadPct: 5, marginPct: 5
  };
  const base = calculateBrassPartCost(inputs);

  // Unchanged rates: 5% markup must stay HEALTHY
  const unchanged = analyzeRateImpact([
    { id: 1, quote_ref: "QT-001", customer_name: "EuroFit GmbH", part_code: "BR-20", inputs_json: inputs, rod_rate_rs: 500, scrap_rate_rs: 430, unit_price_rs: base.unitPriceRs }
  ], { rodRatePerKg: 500, scrapRatePerKg: 430 });
  assert.equal(unchanged[0].alertStatus, "HEALTHY");
  assert.ok(unchanged[0].newMarginPct >= 4.99);

  // Rate jump +80 Rs/kg: must flag LOSS or THIN_MARGIN
  const jumped = analyzeRateImpact([
    { id: 1, quote_ref: "QT-001", customer_name: "EuroFit GmbH", part_code: "BR-20", inputs_json: inputs, rod_rate_rs: 500, scrap_rate_rs: 430, unit_price_rs: base.unitPriceRs }
  ], { rodRatePerKg: 580, scrapRatePerKg: 470 });
  assert.ok(["LOSS", "THIN_MARGIN"].includes(jumped[0].alertStatus));
});

test("parsePositiveIntId and validateIsoDate enforce strict 400 validation", () => {
  assert.equal(parsePositiveIntId("42"), 42);
  assert.throws(() => parsePositiveIntId("abc"), (e) => e.status === 400);
  assert.throws(() => parsePositiveIntId(0), (e) => e.status === 400);
  assert.throws(() => parsePositiveIntId(99999999999), (e) => e.status === 400);

  assert.equal(validateIsoDate("2026-12-24"), "2026-12-24");
  assert.throws(() => validateIsoDate("2026-02-31"), (e) => e.status === 400);
  assert.throws(() => validateIsoDate("not-a-date"), (e) => e.status === 400);
});

test("live DB integration: Customer/Item SQL, SQL-aggregated mill/scrap ledgers, RBAC & reports last_fy", async () => {
  const custQ = await pool.query("SELECT cust_id, cust_name FROM customer LIMIT 5");
  assert.ok(Array.isArray(custQ.rows));
  const itemQ = await pool.query("SELECT item_id, item_code, item_name FROM item LIMIT 5");
  assert.ok(Array.isArray(itemQ.rows));

  const millData = await listMillBarterLedger(pool, 1, null);
  assert.ok(millData.summary && Array.isArray(millData.summary.mills));
  const scrapData = await listScrapReconciliations(pool, 1, null);
  assert.ok(scrapData.totals && typeof scrapData.totals.totalRodKg === "number");

  const serverSrc = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  assert.match(serverSrc, /BRASS_FINANCE_ROLES/);
  assert.match(serverSrc, /BRASS_DELETE_ROLES/);
  assert.match(serverSrc, /module:\s*"BRASS_ECONOMICS"/);
  assert.ok(!serverSrc.includes("SELECT custid, custname FROM customer"), "Customer query must use cust_id, cust_name");

  const reportsJs = fs.readFileSync(path.join(__dirname, "../public/reports.js"), "utf8");
  assert.match(reportsJs, /QUICK_PERIODS.*"last_fy"/);
});

test.after(async () => {
  await pool.end();
});
