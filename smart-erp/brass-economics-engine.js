"use strict";

/**
 * Tamba Smart-ERP — Pillar 1: Jamnagar Brass Metal & Scrap Economics Engine
 * 1. 30-Second Drawing-to-Quote Brass Costing Engine (Round/Hex/Square/Hollow, Scrap Recovery Credit, Multi-Currency)
 * 2. Brass Metal & Scrap (Chhil) Reconciliation Ledger (Leakage & Pilferage Detection)
 * 3. Rod-Mill Barter / Conversion Accounting (Separate Metal KG Balance vs Conversion Rs Payable)
 * 4. Live Metal-Rate Margin Impact Radar (Alerts on Saved Costings when Brass Rod/Scrap Rates Shift)
 */

const crypto = require("node:crypto");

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

const MAX_PG_INT4 = 2147483647;

const num = (v) => {
  if (v === "" || v === null || v === undefined) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const isBlank = (v) => v === null || v === undefined || String(v).trim() === "";
const r2 = (v) => Math.round(num(v) * 100) / 100;
const r3 = (v) => Math.round(num(v) * 1000) / 1000;
const r4 = (v) => Math.round(num(v) * 10000) / 10000;

function safeParseJson(raw, fallback = {}) {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw !== "string") return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function parsePositiveIntId(val, label = "ID") {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0 || n > MAX_PG_INT4) {
    throw Object.assign(new Error(`Invalid ${label}.`), { status: 400 });
  }
  return n;
}

function validateIsoDate(val) {
  if (isBlank(val)) return new Date().toISOString().slice(0, 10);
  const s = String(val).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw Object.assign(new Error("Date must be in YYYY-MM-DD format."), { status: 400 });
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw Object.assign(new Error("Invalid calendar date."), { status: 400 });
  }
  return s;
}

function normalizeMillKey(name) {
  return String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Computes Jamnagar brass part costing from bar geometry, finished weight, cycle time, plating, and metal rates.
 */
function calculateBrassPartCost(input = {}) {
  const shape = String(input.shape || "round").toLowerCase();
  const alloy = String(input.alloy || "IS-319").toUpperCase();
  const density = num(input.density) > 0 ? num(input.density) : (ALLOY_DENSITIES[alloy] || 8.47);
  const warnings = [];

  const dimA = Math.max(0, num(input.dimA)); // OD for round/hollow, AF for hex, width for square/flat (mm)
  const dimB = Math.max(0, num(input.dimB)); // ID for hollow, thickness for flat (mm)
  const cutLengthMm = Math.max(0, num(input.cutLengthMm));
  const partingMm = Math.max(0, num(input.partingMm));
  const totalLengthMm = cutLengthMm + partingMm;

  let areaMm2 = 0;
  if (shape === "hex") {
    areaMm2 = 0.8660254 * dimA * dimA;
  } else if (shape === "square") {
    areaMm2 = dimA * (dimB > 0 ? dimB : dimA);
  } else if (shape === "hollow") {
    const outerR = dimA / 2;
    const innerR = Math.min(outerR, dimB / 2);
    areaMm2 = Math.PI * (outerR * outerR - innerR * innerR);
  } else {
    const r = dimA / 2;
    areaMm2 = Math.PI * r * r;
  }

  const volumeCm3 = (areaMm2 * totalLengthMm) / 1000;
  const grossWeightGrams = r3(volumeCm3 * density);
  const grossWeightKg = r4(grossWeightGrams / 1000);

  const rawFinG = Math.max(0, num(input.finishedWeightGrams));
  if (grossWeightGrams > 0 && rawFinG > grossWeightGrams + 0.001) {
    warnings.push(`Finished weight (${rawFinG} g) exceeds gross bar weight (${grossWeightGrams} g). Check bar size or cut length.`);
  } else if (grossWeightGrams === 0 && rawFinG > 0) {
    warnings.push("Bar dimensions are empty; gross metal cost is Rs. 0 until OD/AF and cut length are entered.");
  }

  const finishedWeightGrams = rawFinG > 0
    ? (grossWeightGrams > 0 ? Math.min(grossWeightGrams, rawFinG) : rawFinG)
    : grossWeightGrams;
  const finishedWeightKg = r4(finishedWeightGrams / 1000);

  // Blank burning loss defaults to 2% (standard Jamnagar melting/swarf oil loss) so operators never accidentally underquote at 0%
  const burningLossPct = isBlank(input.burningLossPct)
    ? 2
    : Math.max(0, Math.min(25, num(input.burningLossPct)));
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
  let fxRate = 1;
  if (currency !== "INR") {
    const providedFx = num(input.fxRate);
    if (providedFx <= 0) {
      throw Object.assign(new Error(`Enter a valid exchange rate (Rs. per ${currency}) for ${currency} quotes.`), { status: 400 });
    }
    fxRate = providedFx;
  }
  const unitPriceFx = currency === "INR" ? unitPriceRs : r4(unitPriceRs / fxRate);
  const pricePer1000Fx = currency === "INR" ? pricePer1000Rs : r2(unitPriceFx * 1000);

  return {
    shape,
    alloy,
    density,
    burningLossPct,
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
    pricePer1000Fx,
    warnings
  };
}

/**
 * Reconciles a shop-floor brass batch: Rod Issued -> Finished Parts + Scrap (Chhil) Returned + Process Loss.
 */
function reconcileScrapBatch(input = {}) {
  const rodIssuedKg = Math.max(0, num(input.rodIssuedKg));
  const finishedWtKg = Math.max(0, num(input.finishedWtKg));
  const scrapReturnedKg = Math.max(0, num(input.scrapReturnedKg));
  const allowedLossPct = isBlank(input.allowedLossPct)
    ? 2.0
    : Math.max(0, Math.min(25, num(input.allowedLossPct)));
  const scrapRatePerKg = Math.max(0, num(input.scrapRatePerKg));

  if (rodIssuedKg > 0 && finishedWtKg + scrapReturnedKg > rodIssuedKg + 0.001) {
    throw Object.assign(
      new Error(`Parts Wt (${finishedWtKg} kg) + Scrap Returned (${scrapReturnedKg} kg) cannot exceed Rod Issued (${rodIssuedKg} kg). Check units (kg vs grams).`),
      { status: 400 }
    );
  }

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
 * Case- & whitespace-insensitive mill grouping.
 */
function computeMillBarterBalances(rows = []) {
  const map = new Map();
  let grandMetalKg = 0;
  let grandMoneyRs = 0;

  for (const tx of Array.isArray(rows) ? rows : []) {
    const rawName = String(tx.mill_name || "Unnamed Mill").trim().replace(/\s+/g, " ");
    const key = normalizeMillKey(rawName);
    if (!map.has(key)) {
      map.set(key, {
        millName: rawName,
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
    const m = map.get(key);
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
 * Uses consistent markup-on-cost % (profit / totalCost * 100) matching calculateBrassPartCost.
 */
function analyzeRateImpact(savedCostings = [], liveRates = {}) {
  const newRodRate = num(liveRates.rodRatePerKg);
  const newScrapRate = num(liveRates.scrapRatePerKg);

  return (Array.isArray(savedCostings) ? savedCostings : []).map((row) => {
    const inputs = safeParseJson(row.inputs_json, {});
    const oldRodRate = num(row.rod_rate_rs) || num(inputs.rodRatePerKg);
    const oldScrapRate = num(row.scrap_rate_rs) || num(inputs.scrapRatePerKg);
    const safeInputs = { ...inputs, currency: "INR", fxRate: 1 };

    const oldCalc = calculateBrassPartCost({ ...safeInputs, rodRatePerKg: oldRodRate, scrapRatePerKg: oldScrapRate });
    const newCalc = calculateBrassPartCost({ ...safeInputs, rodRatePerKg: newRodRate || oldRodRate, scrapRatePerKg: newScrapRate || oldScrapRate });
    const quotedPrice = num(row.unit_price_rs) || oldCalc.unitPriceRs;
    const newProfitRs = r2(quotedPrice - newCalc.totalCostRs);
    // Markup % on new cost (matches marginPct definition in calculateBrassPartCost)
    const newMarginPct = newCalc.totalCostRs > 0 ? r2((newProfitRs / newCalc.totalCostRs) * 100) : 0;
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

async function listCostingSheets(pool, factoryId, { limit = 200 } = {}) {
  const sql = limit
    ? `SELECT * FROM brass_costing_sheets WHERE factory_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`
    : `SELECT * FROM brass_costing_sheets WHERE factory_id = $1 ORDER BY created_at DESC, id DESC`;
  const params = limit ? [factoryId, limit] : [factoryId];
  const q = await pool.query(sql, params);
  return q.rows;
}

async function saveCostingSheet(pool, factoryId, body) {
  const inputs = body.inputs || body;
  const calc = calculateBrassPartCost(inputs);
  const customerName = String(body.customer_name || "").trim();
  const partCode = String(body.part_code || "").trim();
  const partName = String(body.part_name || "").trim();
  if (!partCode) throw Object.assign(new Error("Part Code is required to save a costing sheet."), { status: 400 });

  if (body.id && !body.as_new) {
    const id = parsePositiveIntId(body.id, "costing sheet ID");
    const upd = await pool.query(
      `UPDATE brass_costing_sheets
       SET customer_name = $3, part_code = $4, part_name = $5, alloy_grade = $6, shape = $7,
           inputs_json = $8, results_json = $9, rod_rate_rs = $10, scrap_rate_rs = $11,
           unit_price_rs = $12, currency = $13, unit_price_fx = $14
       WHERE factory_id = $1 AND id = $2
       RETURNING *`,
      [
        factoryId, id, customerName, partCode, partName,
        calc.alloy, calc.shape, JSON.stringify(inputs), JSON.stringify(calc),
        num(inputs.rodRatePerKg), num(inputs.scrapRatePerKg),
        calc.unitPriceRs, calc.currency, calc.unitPriceFx
      ]
    );
    if (!upd.rows.length) throw Object.assign(new Error("Costing sheet not found."), { status: 404 });
    return upd.rows[0];
  }

  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  const quoteRef = String(body.quote_ref || "").trim() || `BC-${new Date().getFullYear()}-${suffix}`;
  const q = await pool.query(
    `INSERT INTO brass_costing_sheets
      (factory_id, quote_ref, customer_name, part_code, part_name, alloy_grade, shape, inputs_json, results_json, rod_rate_rs, scrap_rate_rs, unit_price_rs, currency, unit_price_fx)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING *`,
    [
      factoryId, quoteRef, customerName, partCode, partName,
      calc.alloy, calc.shape, JSON.stringify(inputs), JSON.stringify(calc),
      num(inputs.rodRatePerKg), num(inputs.scrapRatePerKg),
      calc.unitPriceRs, calc.currency, calc.unitPriceFx
    ]
  );
  return q.rows[0];
}

async function deleteCostingSheet(pool, factoryId, id) {
  const cleanId = parsePositiveIntId(id, "costing sheet ID");
  const q = await pool.query(`DELETE FROM brass_costing_sheets WHERE factory_id = $1 AND id = $2`, [factoryId, cleanId]);
  return q.rowCount > 0;
}

async function listScrapReconciliations(pool, factoryId, yearLabel) {
  const [rowsQ, totalsQ] = await Promise.all([
    pool.query(
      `SELECT * FROM brass_scrap_reconciliations
       WHERE factory_id = $1 AND ($2::text IS NULL OR year_label = $2)
       ORDER BY entry_date DESC, id DESC LIMIT 200`,
      [factoryId, yearLabel || null]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total_batches,
              COALESCE(SUM(rod_issued_kg), 0) AS total_rod_kg,
              COALESCE(SUM(scrap_returned_kg), 0) AS total_chhil_kg,
              COALESCE(SUM(unaccounted_loss_kg), 0) AS total_loss_kg,
              COALESCE(SUM(financial_leakage_rs), 0) AS total_leakage_rs,
              COUNT(*) FILTER (WHERE status = 'LEAKAGE_ALERT')::int AS alert_count
       FROM brass_scrap_reconciliations
       WHERE factory_id = $1 AND ($2::text IS NULL OR year_label = $2)`,
      [factoryId, yearLabel || null]
    )
  ]);
  const t = totalsQ.rows[0] || {};
  return {
    rows: rowsQ.rows,
    totals: {
      totalBatches: Number(t.total_batches) || 0,
      totalRodKg: r3(t.total_rod_kg),
      totalChhilKg: r3(t.total_chhil_kg),
      totalLossKg: r3(t.total_loss_kg),
      totalLeakageRs: r2(t.total_leakage_rs),
      alertCount: Number(t.alert_count) || 0
    }
  };
}

async function saveScrapReconciliation(pool, factoryId, yearLabel, body, liveScrapRate = 0) {
  const rodIssuedKg = num(body.rod_issued_kg ?? body.rodIssuedKg);
  if (rodIssuedKg <= 0) throw Object.assign(new Error("Rod Issued (KG) must be greater than 0."), { status: 400 });
  const entryDate = validateIsoDate(body.entry_date);

  const rawRate = num(body.scrap_rate_per_kg ?? body.scrapRatePerKg) || num(liveScrapRate);
  const rec = reconcileScrapBatch({
    rodIssuedKg,
    finishedWtKg: num(body.finished_wt_kg ?? body.finishedWtKg),
    scrapReturnedKg: num(body.scrap_returned_kg ?? body.scrapReturnedKg),
    allowedLossPct: isBlank(body.allowed_loss_pct) ? 2.0 : num(body.allowed_loss_pct),
    scrapRatePerKg: rawRate
  });

  const q = await pool.query(
    `INSERT INTO brass_scrap_reconciliations
      (factory_id, year_label, entry_date, job_ref, part_code, part_name, machine_name, operator_name, alloy_grade,
       rod_issued_kg, finished_qty_pcs, finished_wt_kg, scrap_returned_kg, allowed_loss_pct,
       unaccounted_loss_kg, loss_pct, financial_leakage_rs, status, remarks)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     RETURNING *`,
    [
      factoryId, yearLabel || "", entryDate,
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
  const cleanId = parsePositiveIntId(id, "scrap reconciliation ID");
  const q = await pool.query(`DELETE FROM brass_scrap_reconciliations WHERE factory_id = $1 AND id = $2`, [factoryId, cleanId]);
  return q.rowCount > 0;
}

/**
 * Computes exact running Metal KG & Money Rs balances across ALL rows in SQL (never truncated by LIMIT),
 * while returning the most recent 300 transactions for display.
 */
async function listMillBarterLedger(pool, factoryId, yearLabel) {
  const [rowsQ, aggQ] = await Promise.all([
    pool.query(
      `SELECT * FROM brass_mill_barter_ledger
       WHERE factory_id = $1 AND ($2::text IS NULL OR year_label = $2)
       ORDER BY entry_date DESC, id DESC LIMIT 300`,
      [factoryId, yearLabel || null]
    ),
    pool.query(
      `SELECT LOWER(REGEXP_REPLACE(TRIM(mill_name), '\\s+', ' ', 'g')) AS mill_key,
              MIN(TRIM(mill_name)) AS mill_name,
              COUNT(*)::int AS tx_count,
              COALESCE(SUM(CASE WHEN tx_type = 'SCRAP_SENT' THEN scrap_kg ELSE 0 END), 0) AS total_scrap_sent_kg,
              COALESCE(SUM(CASE WHEN tx_type = 'ROD_RECEIVED' THEN rod_kg ELSE 0 END), 0) AS total_rod_received_kg,
              COALESCE(SUM(CASE WHEN tx_type = 'ALLOY_ADJUST' THEN scrap_kg - rod_kg ELSE 0 END), 0) AS metal_adjust_kg,
              COALESCE(SUM(CASE WHEN tx_type IN ('ROD_RECEIVED', 'ALLOY_ADJUST') THEN conversion_amount_rs ELSE 0 END), 0) AS conversion_billed_rs,
              COALESCE(SUM(CASE WHEN tx_type = 'CONVERSION_PAID' THEN amount_paid_rs ELSE 0 END), 0) AS conversion_paid_rs
       FROM brass_mill_barter_ledger
       WHERE factory_id = $1 AND ($2::text IS NULL OR year_label = $2)
       GROUP BY 1`,
      [factoryId, yearLabel || null]
    )
  ]);

  let grandMetalKg = 0;
  let grandMoneyRs = 0;
  const mills = aggQ.rows.map((r) => {
    const sent = r3(r.total_scrap_sent_kg);
    const recd = r3(r.total_rod_received_kg);
    const adj = r3(r.metal_adjust_kg);
    const metalBalanceKg = r3(sent - recd + adj);
    const billed = r2(r.conversion_billed_rs);
    const paid = r2(r.conversion_paid_rs);
    const moneyBalanceRs = r2(billed - paid);
    grandMetalKg = r3(grandMetalKg + metalBalanceKg);
    grandMoneyRs = r2(grandMoneyRs + moneyBalanceRs);
    return {
      millName: r.mill_name,
      totalScrapSentKg: sent,
      totalRodReceivedKg: recd,
      metalAdjustKg: adj,
      metalBalanceKg,
      conversionBilledRs: billed,
      conversionPaidRs: paid,
      moneyBalanceRs,
      txCount: Number(r.tx_count) || 0
    };
  }).sort((a, b) => Math.abs(b.metalBalanceKg) - Math.abs(a.metalBalanceKg));

  return {
    rows: rowsQ.rows,
    summary: {
      mills,
      totals: {
        millCount: mills.length,
        netMetalBalanceKg: grandMetalKg,
        netMoneyPayableRs: grandMoneyRs
      }
    }
  };
}

async function saveMillBarterTx(pool, factoryId, yearLabel, body) {
  const millName = String(body.mill_name || "").trim().replace(/\s+/g, " ");
  const txType = String(body.tx_type || "SCRAP_SENT").toUpperCase();
  if (!millName) throw Object.assign(new Error("Extrusion Mill Name is required."), { status: 400 });
  if (!["SCRAP_SENT", "ROD_RECEIVED", "ALLOY_ADJUST", "CONVERSION_PAID"].includes(txType)) {
    throw Object.assign(new Error("Invalid mill barter transaction type."), { status: 400 });
  }
  const entryDate = validateIsoDate(body.entry_date);

  let scrapKg = 0;
  let rodKg = 0;
  let convRate = 0;
  let convAmt = 0;
  let amtPaid = 0;

  if (txType === "SCRAP_SENT") {
    scrapKg = r3(Math.max(0, num(body.scrap_kg)));
    if (scrapKg <= 0) throw Object.assign(new Error("Enter Scrap Sent (KG) greater than 0."), { status: 400 });
  } else if (txType === "ROD_RECEIVED") {
    rodKg = r3(Math.max(0, num(body.rod_kg)));
    convRate = r2(Math.max(0, num(body.conversion_rate_per_kg)));
    convAmt = num(body.conversion_amount_rs) > 0 ? r2(body.conversion_amount_rs) : r2(rodKg * convRate);
    if (rodKg <= 0) throw Object.assign(new Error("Enter Fresh Rod Received (KG) greater than 0."), { status: 400 });
  } else if (txType === "CONVERSION_PAID") {
    amtPaid = r2(Math.max(0, num(body.amount_paid_rs)));
    if (amtPaid <= 0) throw Object.assign(new Error("Enter Conversion Amount Paid (Rs.) greater than 0."), { status: 400 });
  } else if (txType === "ALLOY_ADJUST") {
    scrapKg = r3(Math.max(0, num(body.scrap_kg)));
    rodKg = r3(Math.max(0, num(body.rod_kg)));
    convAmt = r2(Math.max(0, num(body.conversion_amount_rs)));
    if (scrapKg <= 0 && rodKg <= 0 && convAmt <= 0) {
      throw Object.assign(new Error("Enter an adjustment weight (KG) or conversion charge (Rs.)."), { status: 400 });
    }
  }

  const q = await pool.query(
    `INSERT INTO brass_mill_barter_ledger
      (factory_id, year_label, entry_date, mill_name, tx_type, alloy_grade, doc_ref,
       scrap_kg, rod_kg, conversion_rate_per_kg, conversion_amount_rs, amount_paid_rs, remarks)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING *`,
    [
      factoryId, yearLabel || "", entryDate,
      millName, txType, String(body.alloy_grade || "IS-319").trim(), String(body.doc_ref || "").trim(),
      scrapKg, rodKg, convRate, convAmt, amtPaid, String(body.remarks || "").trim()
    ]
  );
  return q.rows[0];
}

async function deleteMillBarterTx(pool, factoryId, id) {
  const cleanId = parsePositiveIntId(id, "mill barter transaction ID");
  const q = await pool.query(`DELETE FROM brass_mill_barter_ledger WHERE factory_id = $1 AND id = $2`, [factoryId, cleanId]);
  return q.rowCount > 0;
}

module.exports = {
  ALLOY_DENSITIES,
  parsePositiveIntId,
  validateIsoDate,
  safeParseJson,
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
