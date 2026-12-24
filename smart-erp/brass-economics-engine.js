"use strict";

/**
 * Tamba Smart-ERP — Pillar 1: Jamnagar Brass Metal & Scrap Economics Engine
 * 1. 30-Second Drawing-to-Quote Brass Costing Engine (Round/Hex/Square/Hollow, Scrap Recovery Credit, Multi-Currency)
 * 2. Brass Metal & Scrap (Chhil) Reconciliation Ledger (Leakage & Pilferage Detection)
 * 3. Rod-Mill Barter / Conversion Accounting (Separate Metal KG Balance vs Conversion Rs Payable)
 * 4. Live Metal-Rate Margin Impact Radar (Alerts on Saved Costings when Brass Rod/Scrap Rates Shift)
 */

const ALLOY_DENSITIES = {
  "IS-319": 8.47,          // Free Cutting Brass (Jamnagar standard)
  "CW614N": 8.47,          // European CuZn39Pb3
  "C36000": 8.50,          // US Free Cutting Brass
  "CW511L": 8.41,          // Lead-Free Brass (EU/US Drinking Water)
  "NAVAL_BRASS": 8.41,     // C46400 Marine / High-Corrosion
  "COPPER": 8.96,          // Electrolytic Tough Pitch Copper
  "ALUMINIUM": 2.70,
  "MS_STEEL": 7.85,
  "SS_304": 7.93
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (v) => Math.round(num(v) * 100) / 100;
const r3 = (v) => Math.round(num(v) * 1000) / 1000;
const r4 = (v) => Math.round(num(v) * 10000) / 10000;

/**
 * Computes Jamnagar brass part costing from bar geometry, finished weight, cycle time, plating, and metal rates.
 */
function calculateBrassPartCost(input = {}) {
  const shape = String(input.shape || "round").toLowerCase();
  const alloy = String(input.alloy || "IS-319").toUpperCase();
  const density = num(input.density) > 0 ? num(input.density) : (ALLOY_DENSITIES[alloy] || 8.47);

  const dimA = Math.max(0, num(input.dimA)); // OD for round/hollow, AF for hex, width for square/flat (mm)
  const dimB = Math.max(0, num(input.dimB)); // ID for hollow, thickness for flat (mm)
  const cutLengthMm = Math.max(0, num(input.cutLengthMm));
  const partingMm = Math.max(0, num(input.partingMm));
  const totalLengthMm = cutLengthMm + partingMm;

  let areaMm2 = 0;
  if (shape === "hex") {
    // Area of regular hexagon across flats (AF): (sqrt(3)/2) * AF^2 = 0.8660254 * AF^2
    areaMm2 = 0.8660254 * dimA * dimA;
  } else if (shape === "square") {
    areaMm2 = dimA * (dimB > 0 ? dimB : dimA);
  } else if (shape === "hollow") {
    const outerR = dimA / 2;
    const innerR = Math.min(outerR, dimB / 2);
    areaMm2 = Math.PI * (outerR * outerR - innerR * innerR);
  } else {
    // round rod
    const r = dimA / 2;
    areaMm2 = Math.PI * r * r;
  }

  const volumeCm3 = (areaMm2 * totalLengthMm) / 1000;
  const grossWeightGrams = r3(volumeCm3 * density);
  const grossWeightKg = r4(grossWeightGrams / 1000);

  const finishedWeightGrams = num(input.finishedWeightGrams) > 0
    ? Math.min(grossWeightGrams > 0 ? grossWeightGrams : num(input.finishedWeightGrams), num(input.finishedWeightGrams))
    : grossWeightGrams;
  const finishedWeightKg = r4(finishedWeightGrams / 1000);

  const burningLossPct = Math.max(0, Math.min(25, input.burningLossPct == null ? 2 : num(input.burningLossPct)));
  const rawScrapGrams = Math.max(0, grossWeightGrams - finishedWeightGrams);
  const burningLossGrams = r3(rawScrapGrams * (burningLossPct / 100));
  const recoverableScrapGrams = r3(Math.max(0, rawScrapGrams - burningLossGrams));
  const recoverableScrapKg = r4(recoverableScrapGrams / 1000);
  const scrapPct = grossWeightGrams > 0 ? r2((rawScrapGrams / grossWeightGrams) * 100) : 0;

  const rodRatePerKg = Math.max(0, num(input.rodRatePerKg));
  const scrapRatePerKg = Math.max(0, num(input.scrapRatePerKg));

  const grossMetalCostRs = r4(grossWeightKg * rodRatePerKg);
  const scrapRecoveryCreditRs = r4(recoverableScrapKg * scrapRatePerKg);
  const netMetalCostRs = r4(Math.max(0, grossMetalCostRs - scrapRecoveryCreditRs));

  const cycleTimeSec = Math.max(0, num(input.cycleTimeSec));
  const machineRatePerHr = Math.max(0, num(input.machineRatePerHr));
  const machiningCostRs = r4((cycleTimeSec / 3600) * machineRatePerHr);

  const platingRatePerKg = Math.max(0, num(input.platingRatePerKg));
  const platingCostRs = r4(finishedWeightKg * platingRatePerKg);
  const subconPerPc = Math.max(0, num(input.subconPerPc));
  const packingPerPc = Math.max(0, num(input.packingPerPc));

  const directCostRs = r4(netMetalCostRs + machiningCostRs + platingCostRs + subconPerPc + packingPerPc);
  const overheadPct = Math.max(0, num(input.overheadPct));
  const overheadRs = r4(directCostRs * (overheadPct / 100));
  const totalCostRs = r4(directCostRs + overheadRs);

  const marginPct = Math.max(0, num(input.marginPct));
  const profitRs = r4(totalCostRs * (marginPct / 100));
  const unitPriceRs = r2(totalCostRs + profitRs);
  const pricePer1000Rs = r2(unitPriceRs * 1000);

  const currency = String(input.currency || "INR").toUpperCase();
  const fxRate = currency === "INR" ? 1 : (num(input.fxRate) > 0 ? num(input.fxRate) : 1);
  const unitPriceFx = currency === "INR" ? unitPriceRs : r4(unitPriceRs / fxRate);
  const pricePer1000Fx = currency === "INR" ? pricePer1000Rs : r2(unitPriceFx * 1000);

  return {
    shape,
    alloy,
    density,
    totalLengthMm: r2(totalLengthMm),
    grossWeightGrams,
    grossWeightKg,
    finishedWeightGrams: r3(finishedWeightGrams),
    finishedWeightKg,
    rawScrapGrams: r3(rawScrapGrams),
    burningLossGrams,
    recoverableScrapGrams,
    recoverableScrapKg,
    scrapPct,
    grossMetalCostRs: r2(grossMetalCostRs),
    scrapRecoveryCreditRs: r2(scrapRecoveryCreditRs),
    netMetalCostRs: r2(netMetalCostRs),
    machiningCostRs: r2(machiningCostRs),
    platingCostRs: r2(platingCostRs),
    subconPerPc: r2(subconPerPc),
    packingPerPc: r2(packingPerPc),
    overheadRs: r2(overheadRs),
    totalCostRs: r2(totalCostRs),
    profitRs: r2(profitRs),
    unitPriceRs,
    pricePer1000Rs,
    currency,
    fxRate,
    unitPriceFx,
    pricePer1000Fx
  };
}

/**
 * Reconciles a shop-floor brass batch: Rod Issued -> Finished Parts + Scrap (Chhil) Returned + Process Loss.
 */
function reconcileScrapBatch(input = {}) {
  const rodIssuedKg = Math.max(0, num(input.rodIssuedKg));
  const finishedWtKg = Math.max(0, num(input.finishedWtKg));
  const scrapReturnedKg = Math.max(0, num(input.scrapReturnedKg));
  const allowedLossPct = Math.max(0, input.allowedLossPct == null ? 2.0 : num(input.allowedLossPct));
  const scrapRatePerKg = Math.max(0, num(input.scrapRatePerKg));

  const expectedScrapKg = r3(Math.max(0, rodIssuedKg - finishedWtKg));
  const unaccountedLossKg = r3(expectedScrapKg - scrapReturnedKg);
  const lossPct = rodIssuedKg > 0 ? r2((unaccountedLossKg / rodIssuedKg) * 100) : 0;
  const allowedLossKg = r3(rodIssuedKg * (allowedLossPct / 100));
  const excessLossKg = r3(Math.max(0, unaccountedLossKg - allowedLossKg));
  const financialLeakageRs = r2(excessLossKg * scrapRatePerKg);

  let status = "OK";
  if (excessLossKg > 0.001) {
    status = lossPct >= allowedLossPct * 1.5 || excessLossKg >= 1 ? "LEAKAGE_ALERT" : "WATCH";
  }

  return {
    rodIssuedKg: r3(rodIssuedKg),
    finishedWtKg: r3(finishedWtKg),
    scrapReturnedKg: r3(scrapReturnedKg),
    expectedScrapKg,
    allowedLossPct: r2(allowedLossPct),
    allowedLossKg,
    unaccountedLossKg,
    lossPct,
    excessLossKg,
    financialLeakageRs,
    status
  };
}

/**
 * Computes per-extrusion-mill Metal Balance (KG) separately from Conversion Money Balance (Rs).
 * +metalBalanceKg = mill owes us fresh brass rod; -metalBalanceKg = we owe mill scrap.
 * +moneyBalanceRs = we owe mill conversion charges; -moneyBalanceRs = advance paid to mill.
 */
function computeMillBarterBalances(rows = []) {
  const map = new Map();
  let grandMetalKg = 0;
  let grandMoneyRs = 0;

  for (const tx of Array.isArray(rows) ? rows : []) {
    const millName = String(tx.mill_name || "Unnamed Mill").trim();
    if (!map.has(millName)) {
      map.set(millName, {
        millName,
        totalScrapSentKg: 0,
        totalRodReceivedKg: 0,
        metalAdjustKg: 0,
        metalBalanceKg: 0,
        conversionBilledRs: 0,
        conversionPaidRs: 0,
        moneyBalanceRs: 0,
        txCount: 0
      });
    }
    const m = map.get(millName);
    const type = String(tx.tx_type || "").toUpperCase();
    const scrapKg = num(tx.scrap_kg);
    const rodKg = num(tx.rod_kg);
    const convAmt = num(tx.conversion_amount_rs) || r2(rodKg * num(tx.conversion_rate_per_kg));
    const paidAmt = num(tx.amount_paid_rs);

    m.txCount += 1;
    if (type === "SCRAP_SENT") {
      m.totalScrapSentKg = r3(m.totalScrapSentKg + scrapKg);
    } else if (type === "ROD_RECEIVED") {
      m.totalRodReceivedKg = r3(m.totalRodReceivedKg + rodKg);
      m.conversionBilledRs = r2(m.conversionBilledRs + convAmt);
    } else if (type === "ALLOY_ADJUST") {
      m.metalAdjustKg = r3(m.metalAdjustKg + scrapKg - rodKg);
      m.conversionBilledRs = r2(m.conversionBilledRs + convAmt);
    } else if (type === "CONVERSION_PAID") {
      m.conversionPaidRs = r2(m.conversionPaidRs + paidAmt);
    }
  }

  const mills = [...map.values()].map((m) => {
    m.metalBalanceKg = r3(m.totalScrapSentKg - m.totalRodReceivedKg + m.metalAdjustKg);
    m.moneyBalanceRs = r2(m.conversionBilledRs - m.conversionPaidRs);
    grandMetalKg = r3(grandMetalKg + m.metalBalanceKg);
    grandMoneyRs = r2(grandMoneyRs + m.moneyBalanceRs);
    return m;
  }).sort((a, b) => Math.abs(b.metalBalanceKg) - Math.abs(a.metalBalanceKg));

  return {
    mills,
    totals: {
      millCount: mills.length,
      netMetalBalanceKg: grandMetalKg,
      netMoneyPayableRs: grandMoneyRs
    }
  };
}

/**
 * Evaluates how live/simulated brass rod & scrap rates affect saved part costings / quotes.
 */
function analyzeRateImpact(savedCostings = [], liveRates = {}) {
  const newRodRate = num(liveRates.rodRatePerKg);
  const newScrapRate = num(liveRates.scrapRatePerKg);

  return (Array.isArray(savedCostings) ? savedCostings : []).map((row) => {
    const inputs = typeof row.inputs_json === "string" ? JSON.parse(row.inputs_json || "{}") : (row.inputs_json || {});
    const oldRodRate = num(row.rod_rate_rs) || num(inputs.rodRatePerKg);
    const oldScrapRate = num(row.scrap_rate_rs) || num(inputs.scrapRatePerKg);

    const oldCalc = calculateBrassPartCost({ ...inputs, rodRatePerKg: oldRodRate, scrapRatePerKg: oldScrapRate });
    const newCalc = calculateBrassPartCost({ ...inputs, rodRatePerKg: newRodRate || oldRodRate, scrapRatePerKg: newScrapRate || oldScrapRate });
    const quotedPrice = num(row.unit_price_rs) || oldCalc.unitPriceRs;
    const newProfitRs = r2(quotedPrice - newCalc.totalCostRs);
    const newMarginPct = quotedPrice > 0 ? r2((newProfitRs / quotedPrice) * 100) : 0;
    const costDeltaRs = r2(newCalc.totalCostRs - oldCalc.totalCostRs);

    let alertStatus = "HEALTHY";
    if (newProfitRs < 0) alertStatus = "LOSS";
    else if (newMarginPct < 5) alertStatus = "THIN_MARGIN";

    return {
      id: row.id,
      quoteRef: row.quote_ref || `EST-${row.id}`,
      customerName: row.customer_name || "-",
      partCode: row.part_code || "-",
      partName: row.part_name || "",
      alloy: row.alloy_grade || inputs.alloy || "IS-319",
      oldRodRate: r2(oldRodRate),
      newRodRate: r2(newRodRate || oldRodRate),
      quotedPriceRs: r2(quotedPrice),
      oldCostRs: oldCalc.totalCostRs,
      newCostRs: newCalc.totalCostRs,
      costDeltaRs,
      newProfitRs,
      newMarginPct,
      suggestedNewPriceRs: newCalc.unitPriceRs,
      alertStatus
    };
  }).sort((a, b) => a.newMarginPct - b.newMarginPct);
}

// ---- Database Persistence Helpers --------------------------------------------------------------------

async function listCostingSheets(pool, factoryId) {
  const q = await pool.query(
    `SELECT * FROM brass_costing_sheets WHERE factory_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`,
    [factoryId]
  );
  return q.rows;
}

async function saveCostingSheet(pool, factoryId, body) {
  const calc = calculateBrassPartCost(body.inputs || body);
  const quoteRef = String(body.quote_ref || "").trim() || `BC-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
  const customerName = String(body.customer_name || "").trim();
  const partCode = String(body.part_code || "").trim();
  const partName = String(body.part_name || "").trim();
  if (!partCode) throw Object.assign(new Error("Part Code is required to save a costing sheet."), { status: 400 });

  const q = await pool.query(
    `INSERT INTO brass_costing_sheets
      (factory_id, quote_ref, customer_name, part_code, part_name, alloy_grade, shape, inputs_json, results_json, rod_rate_rs, scrap_rate_rs, unit_price_rs, currency, unit_price_fx)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING *`,
    [
      factoryId, quoteRef, customerName, partCode, partName,
      calc.alloy, calc.shape, JSON.stringify(body.inputs || body), JSON.stringify(calc),
      num((body.inputs || body).rodRatePerKg), num((body.inputs || body).scrapRatePerKg),
      calc.unitPriceRs, calc.currency, calc.unitPriceFx
    ]
  );
  return q.rows[0];
}

async function deleteCostingSheet(pool, factoryId, id) {
  const q = await pool.query(`DELETE FROM brass_costing_sheets WHERE factory_id = $1 AND id = $2`, [factoryId, Number(id)]);
  return q.rowCount > 0;
}

async function listScrapReconciliations(pool, factoryId, yearLabel) {
  const q = await pool.query(
    `SELECT * FROM brass_scrap_reconciliations
     WHERE factory_id = $1 AND ($2::text IS NULL OR year_label = $2)
     ORDER BY entry_date DESC, id DESC LIMIT 200`,
    [factoryId, yearLabel || null]
  );
  return q.rows;
}

async function saveScrapReconciliation(pool, factoryId, yearLabel, body) {
  const rodIssuedKg = num(body.rod_issued_kg ?? body.rodIssuedKg);
  if (rodIssuedKg <= 0) throw Object.assign(new Error("Rod Issued (KG) must be greater than 0."), { status: 400 });

  const rec = reconcileScrapBatch({
    rodIssuedKg,
    finishedWtKg: num(body.finished_wt_kg ?? body.finishedWtKg),
    scrapReturnedKg: num(body.scrap_returned_kg ?? body.scrapReturnedKg),
    allowedLossPct: body.allowed_loss_pct != null ? num(body.allowed_loss_pct) : 2.0,
    scrapRatePerKg: num(body.scrap_rate_per_kg ?? body.scrapRatePerKg) || 446.5
  });

  const q = await pool.query(
    `INSERT INTO brass_scrap_reconciliations
      (factory_id, year_label, entry_date, job_ref, part_code, part_name, machine_name, operator_name, alloy_grade,
       rod_issued_kg, finished_qty_pcs, finished_wt_kg, scrap_returned_kg, allowed_loss_pct,
       unaccounted_loss_kg, loss_pct, financial_leakage_rs, status, remarks)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING *`,
    [
      factoryId, yearLabel || "", body.entry_date || new Date().toISOString().slice(0, 10),
      String(body.job_ref || "").trim(), String(body.part_code || "").trim(), String(body.part_name || "").trim(),
      String(body.machine_name || "").trim(), String(body.operator_name || "").trim(),
      String(body.alloy_grade || "IS-319").trim(),
      rec.rodIssuedKg, Math.max(0, Math.round(num(body.finished_qty_pcs))),
      rec.finishedWtKg, rec.scrapReturnedKg, rec.allowedLossPct,
      rec.unaccountedLossKg, rec.lossPct, rec.financialLeakageRs, rec.status,
      String(body.remarks || "").trim()
    ]
  );
  return q.rows[0];
}

async function deleteScrapReconciliation(pool, factoryId, id) {
  const q = await pool.query(`DELETE FROM brass_scrap_reconciliations WHERE factory_id = $1 AND id = $2`, [factoryId, Number(id)]);
  return q.rowCount > 0;
}

async function listMillBarterLedger(pool, factoryId, yearLabel) {
  const q = await pool.query(
    `SELECT * FROM brass_mill_barter_ledger
     WHERE factory_id = $1 AND ($2::text IS NULL OR year_label = $2)
     ORDER BY entry_date DESC, id DESC LIMIT 300`,
    [factoryId, yearLabel || null]
  );
  return {
    rows: q.rows,
    summary: computeMillBarterBalances(q.rows)
  };
}

async function saveMillBarterTx(pool, factoryId, yearLabel, body) {
  const millName = String(body.mill_name || "").trim();
  const txType = String(body.tx_type || "SCRAP_SENT").toUpperCase();
  if (!millName) throw Object.assign(new Error("Extrusion Mill Name is required."), { status: 400 });
  if (!["SCRAP_SENT", "ROD_RECEIVED", "ALLOY_ADJUST", "CONVERSION_PAID"].includes(txType)) {
    throw Object.assign(new Error("Invalid mill barter transaction type."), { status: 400 });
  }

  const scrapKg = r3(Math.max(0, num(body.scrap_kg)));
  const rodKg = r3(Math.max(0, num(body.rod_kg)));
  const convRate = r2(Math.max(0, num(body.conversion_rate_per_kg)));
  const convAmt = num(body.conversion_amount_rs) > 0 ? r2(body.conversion_amount_rs) : r2(rodKg * convRate);
  const amtPaid = r2(Math.max(0, num(body.amount_paid_rs)));

  const q = await pool.query(
    `INSERT INTO brass_mill_barter_ledger
      (factory_id, year_label, entry_date, mill_name, tx_type, alloy_grade, doc_ref,
       scrap_kg, rod_kg, conversion_rate_per_kg, conversion_amount_rs, amount_paid_rs, remarks)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING *`,
    [
      factoryId, yearLabel || "", body.entry_date || new Date().toISOString().slice(0, 10),
      millName, txType, String(body.alloy_grade || "IS-319").trim(), String(body.doc_ref || "").trim(),
      scrapKg, rodKg, convRate, convAmt, amtPaid, String(body.remarks || "").trim()
    ]
  );
  return q.rows[0];
}

async function deleteMillBarterTx(pool, factoryId, id) {
  const q = await pool.query(`DELETE FROM brass_mill_barter_ledger WHERE factory_id = $1 AND id = $2`, [factoryId, Number(id)]);
  return q.rowCount > 0;
}

module.exports = {
  ALLOY_DENSITIES,
  calculateBrassPartCost,
  reconcileScrapBatch,
  computeMillBarterBalances,
  analyzeRateImpact,
  listCostingSheets,
  saveCostingSheet,
  deleteCostingSheet,
  listScrapReconciliations,
  saveScrapReconciliation,
  deleteScrapReconciliation,
  listMillBarterLedger,
  saveMillBarterTx,
  deleteMillBarterTx
};
