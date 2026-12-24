"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  ALLOY_DENSITIES,
  calculateBrassPartCost,
  reconcileScrapBatch,
  computeMillBarterBalances,
  analyzeRateImpact
} = require("../brass-economics-engine");

test("calculateBrassPartCost computes round/hex/square/hollow gross wt, scrap credit, and multi-currency price", () => {
  // Round brass rod: 20mm dia, 25mm cut length + 3mm parting = 28mm total length
  // Vol = pi * 10^2 * 28 = 8796.459 mm^3 = 8.7965 cm^3 * 8.47 g/cm^3 = 74.506 g gross
  // Finished part = 42 g => gross scrap = 32.506 g; 2% burning loss => recoverable = 31.856 g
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
  assert.ok(res.grossWeightGrams > 74 && res.grossWeightGrams < 75, `got ${res.grossWeightGrams}`);
  assert.ok(res.recoverableScrapGrams > 31 && res.recoverableScrapGrams < 32.5);
  assert.ok(res.grossMetalCostRs > res.netMetalCostRs, "scrap credit must reduce net metal cost");
  assert.equal(res.machiningCostRs, 2); // (18/3600)*400 = 2.00
  assert.ok(res.unitPriceRs > res.totalCostRs, "margin must lift unit price above cost");
  assert.equal(res.pricePer1000Rs, Number((res.unitPriceRs * 1000).toFixed(2)));
  assert.ok(res.unitPriceFx > 0 && res.unitPriceFx < res.unitPriceRs);

  // Hex bar 19mm AF, 30mm length: area = 0.8660254 * 19^2 = 312.635 mm^2 => vol = 9.379 cm^3 => ~79.44 g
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
  assert.ok(hexRes.grossWeightGrams > 78 && hexRes.grossWeightGrams < 81, `got ${hexRes.grossWeightGrams}`);
});

test("reconcileScrapBatch flags unexplained chhil leakage accurately", () => {
  // Issued 100 kg rod, finished parts 55 kg => expected scrap 45 kg
  // Returned only 38 kg => 7 kg unaccounted loss (7% > 2% allowed => 5 kg excess loss * 446.5 = Rs 2232.50)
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

  // Clean batch within 2% burning loss tolerance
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
});

test("computeMillBarterBalances separates metal KG balance from conversion Rs payable", () => {
  const summary = computeMillBarterBalances([
    { mill_name: "Shreeji Extrusion", tx_type: "SCRAP_SENT", scrap_kg: 1000, rod_kg: 0, conversion_rate_per_kg: 0, conversion_amount_rs: 0, amount_paid_rs: 0 },
    { mill_name: "Shreeji Extrusion", tx_type: "ROD_RECEIVED", scrap_kg: 0, rod_kg: 750, conversion_rate_per_kg: 38, conversion_amount_rs: 28500, amount_paid_rs: 0 },
    { mill_name: "Shreeji Extrusion", tx_type: "CONVERSION_PAID", scrap_kg: 0, rod_kg: 0, conversion_rate_per_kg: 0, conversion_amount_rs: 0, amount_paid_rs: 15000 }
  ]);

  assert.equal(summary.mills.length, 1);
  const m = summary.mills[0];
  assert.equal(m.millName, "Shreeji Extrusion");
  assert.equal(m.totalScrapSentKg, 1000);
  assert.equal(m.totalRodReceivedKg, 750);
  assert.equal(m.metalBalanceKg, 250); // mill still owes us 250 kg fresh rod
  assert.equal(m.conversionBilledRs, 28500);
  assert.equal(m.conversionPaidRs, 15000);
  assert.equal(m.moneyBalanceRs, 13500); // we owe mill Rs 13,500 conversion charge
});

test("analyzeRateImpact flags saved quotes whose margin turns negative or thin after a brass rate jump", () => {
  const base = calculateBrassPartCost({
    shape: "round", alloy: "IS-319", dimA: 20, cutLengthMm: 25, partingMm: 3,
    finishedWeightGrams: 42, rodRatePerKg: 500, scrapRatePerKg: 430,
    cycleTimeSec: 15, machineRatePerHr: 360, overheadPct: 5, marginPct: 6
  });

  const rows = analyzeRateImpact([
    {
      id: 1, quote_ref: "QT-001", customer_name: "EuroFit GmbH", part_code: "BR-20",
      inputs_json: { shape: "round", alloy: "IS-319", dimA: 20, cutLengthMm: 25, partingMm: 3, finishedWeightGrams: 42, cycleTimeSec: 15, machineRatePerHr: 360, overheadPct: 5, marginPct: 6 },
      rod_rate_rs: 500, scrap_rate_rs: 430, unit_price_rs: base.unitPriceRs
    }
  ], { rodRatePerKg: 580, scrapRatePerKg: 470 });

  assert.equal(rows.length, 1);
  assert.ok(rows[0].newCostRs > rows[0].oldCostRs);
  assert.ok(rows[0].newMarginPct < 6);
  assert.ok(["LOSS", "THIN_MARGIN"].includes(rows[0].alertStatus));
});
