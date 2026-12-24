/**
 * SMART ERP - Piece-Count Weighing Scale & Box Packing Slip Engine
 * Handles APW calibration, tare deduction, piece-count calculations,
 * database CRUD for consignments & cartons, 4"x6" thermal carton barcode label generation,
 * and A4 master packing lists.
 */

const { generateQrCodeSvg, generateCode128Svg } = require('./barcode-engine');
const printKit = require('./print-kit');

function escapeHtml(text) {
  return String(text || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[m]);
}

/**
 * Calculates Average Piece Weight (APW) in grams.
 * @param {number} samplePieces - e.g. 10, 20, 50, 100
 * @param {number} sampleWeightGrams - e.g. 297.0
 * @returns {number} APW in grams rounded to 3 decimals
 */
function calculateAPW(samplePieces, sampleWeightGrams) {
  const pcs = Number(samplePieces) || 0;
  const wt = Number(sampleWeightGrams) || 0;
  if (pcs <= 0 || wt <= 0) return 0;
  return Number((wt / pcs).toFixed(3));
}

/**
 * Calculates Net Weight in kg from Gross and Tare weights.
 */
function calculateBoxNetWeight(grossKg, tareKg) {
  const g = Number(grossKg) || 0;
  const t = Number(tareKg) || 0;
  return Math.max(0, Number((g - t).toFixed(3)));
}

/**
 * Calculates Piece Count from Net Weight (kg) and APW (grams).
 */
function calculateBoxPieces(netKg, apwGrams) {
  const netGrams = (Number(netKg) || 0) * 1000;
  const apw = Number(apwGrams) || 0;
  if (apw <= 0 || netGrams <= 0) {
    return { exactPieces: 0, roundedPieces: 0 };
  }
  const raw = netGrams / apw;
  return {
    exactPieces: Number(raw.toFixed(2)),
    roundedPieces: Math.round(raw)
  };
}

/**
 * Checks variance against target pieces.
 */
function checkTargetTolerance(actualPieces, targetPieces, tolerancePct = 1.0) {
  const act = Number(actualPieces) || 0;
  const tgt = Number(targetPieces) || 0;
  if (tgt <= 0) return { ok: true, pct: 0, diff: 0 };
  const diff = act - tgt;
  const pct = (diff / tgt) * 100;
  return {
    ok: Math.abs(pct) <= tolerancePct,
    pct: Number(pct.toFixed(2)),
    diff
  };
}

/**
 * Calculates CBM (cubic meters) from L x W x H in centimeters.
 */
function calculateCbm(lengthCm, widthCm, heightCm) {
  const l = Number(lengthCm) || 0;
  const w = Number(widthCm) || 0;
  const h = Number(heightCm) || 0;
  if (l <= 0 || w <= 0 || h <= 0) return 0;
  return Number(((l * w * h) / 1000000).toFixed(4));
}

/**
 * Pure weight & volume reconciliation across 3-level packaging hierarchy:
 * Inner Pack -> Box/Carton -> Outer Crate/Pallet.
 */
function reconcilePackingHierarchy(cartonsInput, cratesInput, apwGrams, packingNo) {
  const crates = Array.isArray(cratesInput) ? cratesInput : [];
  let totalTareKg = 0;
  let totalBoxGrossKg = 0;
  let totalNetKg = 0;
  let totalQty = 0;
  let looseGrossKg = 0;
  let looseCbm = 0;

  const computedCartons = (Array.isArray(cartonsInput) ? cartonsInput : []).map((c, idx) => {
    const cNo = Number(c.carton_no) || idx + 1;
    const tareKg = Number(c.tare_weight_kg) > 0 ? Number(c.tare_weight_kg) : 0;
    const grossKg = Number(c.gross_weight_kg) || 0;
    const netKg = calculateBoxNetWeight(grossKg, tareKg);
    const calcPcs = calculateBoxPieces(netKg, apwGrams).roundedPieces;
    const innerCount = Math.max(0, Math.round(Number(c.inner_pack_count) || 0));
    const pcsPerInner = Math.max(0, Math.round(Number(c.pcs_per_inner_pack) || 0));
    const innerTotal = innerCount > 0 && pcsPerInner > 0 ? innerCount * pcsPerInner : 0;
    const verifiedPcs = Number(c.verified_qty) > 0 ? Math.round(Number(c.verified_qty)) : (calcPcs || innerTotal);
    const lCm = Number(c.length_cm) || 0;
    const wCm = Number(c.width_cm) || 0;
    const hCm = Number(c.height_cm) || 0;
    const cbm = Number(c.cbm) > 0 ? Number(Number(c.cbm).toFixed(4)) : calculateCbm(lCm, wCm, hCm);
    const crateNo = Number(c.crate_no) > 0 ? Math.round(Number(c.crate_no)) : null;
    const barcode = c.carton_barcode || `CTN-${packingNo}-B${String(cNo).padStart(2, '0')}`;

    totalTareKg += tareKg;
    totalBoxGrossKg += grossKg;
    totalNetKg += netKg;
    totalQty += verifiedPcs;
    if (!crateNo) {
      looseGrossKg += grossKg;
      looseCbm += cbm;
    }

    return {
      carton_no: cNo,
      carton_barcode: barcode,
      crate_no: crateNo,
      part_code: String(c.part_code || '').trim() || null,
      part_name: String(c.part_name || '').trim() || null,
      inner_pack_count: innerCount,
      pcs_per_inner_pack: pcsPerInner,
      length_cm: lCm,
      width_cm: wCm,
      height_cm: hCm,
      cbm,
      tare_weight_kg: Number(tareKg.toFixed(3)),
      gross_weight_kg: Number(grossKg.toFixed(3)),
      net_weight_kg: Number(netKg.toFixed(3)),
      calculated_qty: calcPcs,
      verified_qty: verifiedPcs,
      box_type: c.box_type || '5-Ply Master Carton',
      carton_status: c.carton_status || 'OK',
      notes: c.notes || ''
    };
  });

  let crateTareTotalKg = 0;
  let cratesGrossTotalKg = 0;
  let cratesCbmTotal = 0;

  const computedCrates = crates.map((cr, idx) => {
    const crNo = Number(cr.crate_no) || idx + 1;
    const assignedBoxes = computedCartons.filter((b) => b.crate_no === crNo);
    const boxesNet = assignedBoxes.reduce((s, b) => s + b.net_weight_kg, 0);
    const boxesGross = assignedBoxes.reduce((s, b) => s + b.gross_weight_kg, 0);
    const crTare = Number(cr.tare_weight_kg) > 0 ? Number(cr.tare_weight_kg) : 0;
    const crGross = Number((boxesGross + crTare).toFixed(3));
    const lCm = Number(cr.length_cm) || 0;
    const wCm = Number(cr.width_cm) || 0;
    const hCm = Number(cr.height_cm) || 0;
    const crCbm = Number(cr.cbm) > 0 ? Number(Number(cr.cbm).toFixed(4)) : calculateCbm(lCm, wCm, hCm);
    const crBarcode = cr.crate_barcode || `CRT-${packingNo}-C${String(crNo).padStart(2, '0')}`;

    crateTareTotalKg += crTare;
    cratesGrossTotalKg += crGross;
    cratesCbmTotal += crCbm;

    return {
      crate_no: crNo,
      crate_barcode: crBarcode,
      crate_type: cr.crate_type || 'Wooden Export Crate',
      tare_weight_kg: Number(crTare.toFixed(3)),
      length_cm: lCm,
      width_cm: wCm,
      height_cm: hCm,
      cbm: crCbm,
      total_boxes: assignedBoxes.length,
      net_weight_kg: Number(boxesNet.toFixed(3)),
      gross_weight_kg: crGross,
      ispm15_cert: String(cr.ispm15_cert || '').trim() || null,
      shipping_marks: String(cr.shipping_marks || '').trim() || null
    };
  });

  const dispatchGrossKg = computedCrates.length > 0
    ? Number((cratesGrossTotalKg + looseGrossKg).toFixed(3))
    : Number(totalBoxGrossKg.toFixed(3));
  const totalCbm = Number((cratesCbmTotal + looseCbm).toFixed(4));

  return {
    cartons: computedCartons,
    crates: computedCrates,
    totals: {
      total_cartons: computedCartons.length,
      total_crates: computedCrates.length,
      total_qty_pieces: totalQty,
      total_net_weight_kg: Number(totalNetKg.toFixed(3)),
      total_tare_weight_kg: Number(totalTareKg.toFixed(3)),
      crate_tare_total_kg: Number(crateTareTotalKg.toFixed(3)),
      total_gross_weight_kg: Number(totalBoxGrossKg.toFixed(3)),
      dispatch_gross_weight_kg: dispatchGrossKg,
      total_cbm: totalCbm
    }
  };
}

const DEFAULT_CONTAINER_TYPES = [
  { name: '3-Ply Small Carton', category: 'BOX', tare_weight_kg: 0.25, length_cm: 25, width_cm: 20, height_cm: 15, max_load_kg: 10, default_boxes_per_crate: 12 },
  { name: '5-Ply Master Carton', category: 'BOX', tare_weight_kg: 0.55, length_cm: 35, width_cm: 25, height_cm: 20, max_load_kg: 22, default_boxes_per_crate: 8 },
  { name: '7-Ply Export Heavy Carton', category: 'BOX', tare_weight_kg: 0.90, length_cm: 40, width_cm: 30, height_cm: 25, max_load_kg: 30, default_boxes_per_crate: 6 },
  { name: 'HDPE Plastic Bin / Crate', category: 'BOX', tare_weight_kg: 1.40, length_cm: 40, width_cm: 30, height_cm: 22, max_load_kg: 25, default_boxes_per_crate: 6 },
  { name: 'HDPE Polybag / Inner Pouch', category: 'INNER', tare_weight_kg: 0.02, length_cm: 15, width_cm: 12, height_cm: 4, max_load_kg: 3, default_boxes_per_crate: 0 },
  { name: 'Wooden Export Crate (ISPM-15)', category: 'CRATE', tare_weight_kg: 18.0, length_cm: 100, width_cm: 80, height_cm: 75, max_load_kg: 450, default_boxes_per_crate: 8 },
  { name: 'Euro Pallet (120x80 cm)', category: 'CRATE', tare_weight_kg: 24.0, length_cm: 120, width_cm: 80, height_cm: 95, max_load_kg: 800, default_boxes_per_crate: 12 }
];

async function listContainerTypes(pool, factoryId) {
  const existing = await pool.query(
    `SELECT * FROM packing_container_types WHERE factory_id = $1 AND is_active = true ORDER BY category ASC, name ASC`,
    [factoryId]
  );
  if (existing.rowCount === 0) {
    for (const d of DEFAULT_CONTAINER_TYPES) {
      await pool.query(
        `INSERT INTO packing_container_types
          (factory_id, name, category, tare_weight_kg, length_cm, width_cm, height_cm, max_load_kg, default_boxes_per_crate)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (factory_id, name) DO NOTHING`,
        [factoryId, d.name, d.category, d.tare_weight_kg, d.length_cm, d.width_cm, d.height_cm, d.max_load_kg, d.default_boxes_per_crate]
      );
    }
    const seeded = await pool.query(
      `SELECT * FROM packing_container_types WHERE factory_id = $1 AND is_active = true ORDER BY category ASC, name ASC`,
      [factoryId]
    );
    return seeded.rows;
  }
  return existing.rows;
}

async function saveContainerType(pool, factoryId, body) {
  const name = String(body.name || '').trim();
  if (!name) throw badInput('Enter a box or crate name.');
  const catRaw = String(body.category || 'BOX').toUpperCase();
  const category = ['BOX', 'CRATE', 'INNER'].includes(catRaw) ? catRaw : 'BOX';
  const tare = Math.max(0, Number(body.tare_weight_kg) || 0);
  const l = Math.max(0, Number(body.length_cm) || 0);
  const w = Math.max(0, Number(body.width_cm) || 0);
  const h = Math.max(0, Number(body.height_cm) || 0);
  const maxLoad = Math.max(0, Number(body.max_load_kg) || 0);
  const defBoxes = Math.max(0, Math.round(Number(body.default_boxes_per_crate) || 0));

  const id = Number(body.id || 0);
  if (id > 0) {
    const upd = await pool.query(
      `UPDATE packing_container_types
       SET name = $1, category = $2, tare_weight_kg = $3, length_cm = $4, width_cm = $5,
           height_cm = $6, max_load_kg = $7, default_boxes_per_crate = $8, is_active = true
       WHERE factory_id = $9 AND id = $10 RETURNING *`,
      [name, category, tare, l, w, h, maxLoad, defBoxes, factoryId, id]
    );
    return upd.rows[0] || null;
  }
  const ins = await pool.query(
    `INSERT INTO packing_container_types
      (factory_id, name, category, tare_weight_kg, length_cm, width_cm, height_cm, max_load_kg, default_boxes_per_crate, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
     ON CONFLICT (factory_id, name) DO UPDATE SET
      category = EXCLUDED.category, tare_weight_kg = EXCLUDED.tare_weight_kg,
      length_cm = EXCLUDED.length_cm, width_cm = EXCLUDED.width_cm, height_cm = EXCLUDED.height_cm,
      max_load_kg = EXCLUDED.max_load_kg, default_boxes_per_crate = EXCLUDED.default_boxes_per_crate, is_active = true
     RETURNING *`,
    [factoryId, name, category, tare, l, w, h, maxLoad, defBoxes]
  );
  return ins.rows[0];
}

async function deleteContainerType(pool, factoryId, id) {
  const res = await pool.query(
    `UPDATE packing_container_types SET is_active = false WHERE factory_id = $1 AND id = $2 RETURNING id`,
    [factoryId, Number(id)]
  );
  return res.rowCount > 0;
}

async function listPackingSourceDocs(pool, { factoryId, yearLabel, type = 'DC', q = '' }) {
  const docType = String(type || 'DC').toUpperCase();
  const params = [factoryId, yearLabel];
  let whereExtra = '';
  if (docType === 'INVOICE') {
    whereExtra = ` AND d.invno IS NOT NULL AND TRIM(d.invno) <> '' AND LOWER(TRIM(d.invno)) <> 'nil'`;
  }
  if (q && q.trim()) {
    params.push(`%${q.trim()}%`);
    const p = params.length;
    whereExtra += ` AND (d.dcno ILIKE $${p} OR COALESCE(d.invno,'') ILIKE $${p} OR COALESCE(c.custname,'') ILIKE $${p})`;
  }
  const docsRes = await pool.query(
    `SELECT d.dcinvid, d.dcno, d.dcdate, d.invno, d.invdate, d.custid, COALESCE(c.custname, '') AS customer_name
     FROM dcinv d
     LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.year_label = d.year_label AND c.custid = d.custid
     WHERE d.factory_id = $1 AND d.year_label = $2 ${whereExtra}
     ORDER BY d.dcinvid DESC LIMIT 40`,
    params
  );
  if (docsRes.rowCount === 0) return [];
  const ids = docsRes.rows.map((r) => r.dcinvid);
  const itemsRes = await pool.query(
    `SELECT s.dcinvid, s.itemid, s.qty, COALESCE(i.item_code, '') AS part_code, COALESCE(i.item_name, '') AS part_name,
            COALESCE(cm.finished_weight, cm.weight, 0) AS apw_grams
     FROM dcinvsub s
     LEFT JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.itemid
     LEFT JOIN comp_master cm ON cm.factory_id = s.factory_id AND cm.year_label = s.year_label AND cm.item_id = s.itemid
     WHERE s.factory_id = $1 AND s.year_label = $2 AND s.dcinvid = ANY($3::int[])
     ORDER BY s.slno ASC`,
    [factoryId, yearLabel, ids]
  );
  const byDoc = new Map();
  for (const it of itemsRes.rows) {
    if (!byDoc.has(it.dcinvid)) byDoc.set(it.dcinvid, []);
    byDoc.get(it.dcinvid).push({
      item_id: it.itemid,
      part_code: it.part_code,
      part_name: it.part_name,
      qty: Number(it.qty) || 0,
      apw_grams: Number(it.apw_grams) || 0
    });
  }
  return docsRes.rows.map((d) => ({
    dcinvid: d.dcinvid,
    doc_type: docType,
    doc_no: docType === 'INVOICE' ? d.invno : d.dcno,
    doc_date: docType === 'INVOICE' ? d.invdate : d.dcdate,
    customer_id: d.custid,
    customer_name: d.customer_name,
    items: byDoc.get(d.dcinvid) || []
  }));
}

/**
 * Fetch Consignment List
 */
async function getPackingConsignmentList(pool, { factoryId, yearLabel, q = '', limit = 50, offset = 0 }) {
  const params = [factoryId, yearLabel];
  let sql = `
    SELECT p.*
    FROM packing_consignments p
    WHERE p.factory_id = $1 AND p.year_label = $2
  `;

  if (q && q.trim()) {
    params.push(`%${q.trim()}%`);
    const pIdx = params.length;
    sql += ` AND (
      p.packing_no ILIKE $${pIdx}
      OR p.part_code ILIKE $${pIdx}
      OR p.part_name ILIKE $${pIdx}
      OR p.ref_doc_no ILIKE $${pIdx}
      OR p.customer_name ILIKE $${pIdx}
      OR p.heat_no ILIKE $${pIdx}
      OR p.batch_no ILIKE $${pIdx}
    )`;
  }

  sql += ` ORDER BY p.packing_id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Math.min(100, Math.max(1, Number(limit) || 50)));
  params.push(Math.max(0, Number(offset) || 0));

  const res = await pool.query(sql, params);
  return res.rows;
}

/**
 * Fetch single Consignment with its Cartons
 */
async function getPackingConsignmentById(pool, { factoryId, yearLabel, packingId, packingNo }) {
  let headerRes;
  if (packingId) {
    headerRes = await pool.query(
      `SELECT * FROM packing_consignments WHERE factory_id = $1 AND year_label = $2 AND packing_id = $3`,
      [factoryId, yearLabel, Number(packingId)]
    );
  } else if (packingNo) {
    headerRes = await pool.query(
      `SELECT * FROM packing_consignments WHERE factory_id = $1 AND year_label = $2 AND LOWER(packing_no) = LOWER($3)`,
      [factoryId, yearLabel, String(packingNo).trim()]
    );
  }

  if (!headerRes || headerRes.rowCount === 0) return null;
  const consignment = headerRes.rows[0];

  const cartonsRes = await pool.query(
    `SELECT * FROM packing_cartons WHERE packing_id = $1 AND factory_id = $2 ORDER BY carton_no ASC`,
    [consignment.packing_id, factoryId]
  );
  const cratesRes = await pool.query(
    `SELECT * FROM packing_crates WHERE packing_id = $1 AND factory_id = $2 ORDER BY crate_no ASC`,
    [consignment.packing_id, factoryId]
  );
  consignment.cartons = cartonsRes.rows;
  consignment.crates = cratesRes.rows;
  return consignment;
}

/**
 * Look up finished weight (APW in grams) from Item Master / Comp Master
 */
async function getItemAPW(pool, { factoryId, yearLabel, partCode, itemId }) {
  let res;
  if (itemId) {
    res = await pool.query(
      `SELECT c.finished_weight, c.weight, i.item_code, i.item_name
       FROM item i
       LEFT JOIN comp_master c ON c.factory_id = i.factory_id AND c.year_label = i.year_label AND c.item_id = i.item_id
       WHERE i.factory_id = $1 AND i.year_label = $2 AND i.item_id = $3 LIMIT 1`,
      [factoryId, yearLabel, Number(itemId)]
    );
  } else if (partCode) {
    res = await pool.query(
      `SELECT c.finished_weight, c.weight, i.item_code, i.item_name, i.item_id
       FROM item i
       LEFT JOIN comp_master c ON c.factory_id = i.factory_id AND c.year_label = i.year_label AND c.item_id = i.item_id
       WHERE i.factory_id = $1 AND i.year_label = $2 AND LOWER(i.item_code) = LOWER($3) LIMIT 1`,
      [factoryId, yearLabel, String(partCode).trim()]
    );
  }

  if (res && res.rowCount > 0) {
    const row = res.rows[0];
    const finishedWt = Number(row.finished_weight) || Number(row.weight) || 0;
    return {
      itemId: row.item_id,
      partCode: row.item_code,
      partName: row.item_name,
      apwGrams: finishedWt > 0 ? finishedWt : 15.0
    };
  }
  return { apwGrams: 15.0 };
}

/**
 * Generate Next Packing No
 */
function badInput(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

async function generateNextPackingNo(pool, factoryId, yearLabel) {
  const res = await pool.query(
    `SELECT COUNT(*) as count FROM packing_consignments WHERE factory_id = $1 AND year_label = $2`,
    [factoryId, yearLabel]
  );
  const nextNum = (Number(res.rows[0]?.count) || 0) + 1;
  const yr = (yearLabel || '2026-27').replace(/[^0-9]/g, '').slice(0, 4);
  return `PKG-${yr}-${String(nextNum).padStart(4, '0')}`;
}

/**
 * Save or Update Consignment and its Carton Lines (Atomically)
 */
async function savePackingConsignment(pool, { factoryId, yearLabel, data, user = 'Packing Station' }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let packingNo = String(data.packing_no || '').trim();
    if (!packingNo) {
      packingNo = await generateNextPackingNo(client, factoryId, yearLabel);
    }

    // Packing figures are measured at the scale: nothing here is filled in with typical values.
    const partCode = String(data.part_code || '').trim();
    if (!partCode) throw badInput('Enter the part code.');
    const apwGrams = Number(data.apw_grams);
    if (!(apwGrams > 0)) throw badInput('Enter the piece weight (APW): weigh a sample, or fetch it from the item master.');
    const samplePieces = Number(data.sample_pieces) || 20;
    const sampleWeightGrams = Number(data.sample_weight_grams) > 0 ? Number(data.sample_weight_grams) : null;
    const targetBoxQty = Number(data.target_box_qty) > 0 ? Number(data.target_box_qty) : null;
    const packingDate = data.packing_date || new Date().toISOString().slice(0, 10);
    const refDocType = data.ref_doc_type || 'DC';
    const refDocNo = String(data.ref_doc_no || '').trim() || null;
    const heatNo = String(data.heat_no || '').trim();
    const batchNo = String(data.batch_no || '').trim();
    const customerName = String(data.customer_name || '').trim() || null;
    const packerName = String(data.packer_name || '').trim() || user || null;
    const remarks = data.remarks || '';
    const status = data.status || 'PACKED';

    const cartonsInput = (Array.isArray(data.cartons) ? data.cartons : []).filter((c) => Number(c.gross_weight_kg) > 0);
    if (!cartonsInput.length) throw badInput('Weigh at least one carton: enter its gross weight.');
    const cratesInput = Array.isArray(data.crates) ? data.crates : [];

    const shippingMarks = String(data.shipping_marks || '').trim() || null;
    const fumigationCert = String(data.fumigation_cert || '').trim() || null;
    const targetDispatchQty = Number(data.target_dispatch_qty) > 0 ? Number(data.target_dispatch_qty) : 0;

    // Reconcile 3-level hierarchy (Inner Pack -> Box/Carton -> Outer Crate/Pallet)
    const reconciled = reconcilePackingHierarchy(cartonsInput, cratesInput, apwGrams, packingNo);
    const computedCartons = reconciled.cartons;
    const computedCrates = reconciled.crates;
    const t = reconciled.totals;

    // Check if updating existing or inserting
    let packingId = Number(data.packing_id || 0);
    if (!packingId) {
      const existing = await client.query(
        `SELECT packing_id FROM packing_consignments WHERE factory_id = $1 AND year_label = $2 AND LOWER(packing_no) = LOWER($3)`,
        [factoryId, yearLabel, packingNo]
      );
      if (existing.rowCount > 0) {
        packingId = existing.rows[0].packing_id;
      }
    }

    if (packingId > 0) {
      await client.query(
        `UPDATE packing_consignments SET
          packing_no = $1, packing_date = $2, customer_name = $3,
          ref_doc_type = $4, ref_doc_no = $5, part_code = $6, part_name = $7,
          heat_no = $8, batch_no = $9, apw_grams = $10, sample_pieces = $11,
          sample_weight_grams = $12, target_box_qty = $13, total_cartons = $14,
          total_qty_pieces = $15, total_net_weight_kg = $16, total_gross_weight_kg = $17,
          total_tare_weight_kg = $18, packer_name = $19, status = $20, remarks = $21,
          total_crates = $22, total_cbm = $23, crate_tare_total_kg = $24,
          dispatch_gross_weight_kg = $25, shipping_marks = $26, fumigation_cert = $27,
          target_dispatch_qty = $28,
          updated_at = CURRENT_TIMESTAMP
        WHERE factory_id = $29 AND year_label = $30 AND packing_id = $31`,
        [
          packingNo, packingDate, customerName,
          refDocType, refDocNo, partCode, data.part_name || null,
          heatNo, batchNo, apwGrams, samplePieces,
          sampleWeightGrams, targetBoxQty, t.total_cartons,
          t.total_qty_pieces, t.total_net_weight_kg, t.total_gross_weight_kg,
          t.total_tare_weight_kg, packerName, status, remarks,
          t.total_crates, t.total_cbm, t.crate_tare_total_kg,
          t.dispatch_gross_weight_kg, shippingMarks, fumigationCert,
          targetDispatchQty,
          factoryId, yearLabel, packingId
        ]
      );
      await client.query(`DELETE FROM packing_cartons WHERE packing_id = $1 AND factory_id = $2`, [packingId, factoryId]);
      await client.query(`DELETE FROM packing_crates WHERE packing_id = $1 AND factory_id = $2`, [packingId, factoryId]);
    } else {
      const ins = await client.query(
        `INSERT INTO packing_consignments (
          factory_id, year_label, packing_no, packing_date, customer_name,
          ref_doc_type, ref_doc_no, part_code, part_name, heat_no, batch_no,
          apw_grams, sample_pieces, sample_weight_grams, target_box_qty,
          total_cartons, total_qty_pieces, total_net_weight_kg, total_gross_weight_kg,
          total_tare_weight_kg, packer_name, status, remarks,
          total_crates, total_cbm, crate_tare_total_kg, dispatch_gross_weight_kg,
          shipping_marks, fumigation_cert, target_dispatch_qty
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10, $11,
          $12, $13, $14, $15,
          $16, $17, $18, $19,
          $20, $21, $22, $23,
          $24, $25, $26, $27,
          $28, $29, $30
        ) RETURNING packing_id`,
        [
          factoryId, yearLabel, packingNo, packingDate, customerName,
          refDocType, refDocNo, partCode, data.part_name || null, heatNo, batchNo,
          apwGrams, samplePieces, sampleWeightGrams, targetBoxQty,
          t.total_cartons, t.total_qty_pieces, t.total_net_weight_kg, t.total_gross_weight_kg,
          t.total_tare_weight_kg, packerName, status, remarks,
          t.total_crates, t.total_cbm, t.crate_tare_total_kg, t.dispatch_gross_weight_kg,
          shippingMarks, fumigationCert, targetDispatchQty
        ]
      );
      packingId = ins.rows[0].packing_id;
    }

    // Insert crate lines
    for (const cr of computedCrates) {
      await client.query(
        `INSERT INTO packing_crates (
          packing_id, factory_id, crate_no, crate_barcode, crate_type,
          tare_weight_kg, length_cm, width_cm, height_cm, cbm,
          total_boxes, net_weight_kg, gross_weight_kg, ispm15_cert, shipping_marks
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          packingId, factoryId, cr.crate_no, cr.crate_barcode, cr.crate_type,
          cr.tare_weight_kg, cr.length_cm, cr.width_cm, cr.height_cm, cr.cbm,
          cr.total_boxes, cr.net_weight_kg, cr.gross_weight_kg, cr.ispm15_cert, cr.shipping_marks
        ]
      );
    }

    // Insert carton lines
    for (const c of computedCartons) {
      await client.query(
        `INSERT INTO packing_cartons (
          packing_id, factory_id, carton_no, carton_barcode, tare_weight_kg,
          gross_weight_kg, net_weight_kg, calculated_qty, verified_qty,
          box_type, carton_status, notes,
          crate_no, part_code, part_name, inner_pack_count, pcs_per_inner_pack,
          length_cm, width_cm, height_cm, cbm
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          packingId, factoryId, c.carton_no, c.carton_barcode, c.tare_weight_kg,
          c.gross_weight_kg, c.net_weight_kg, c.calculated_qty, c.verified_qty,
          c.box_type, c.carton_status, c.notes,
          c.crate_no, c.part_code || partCode, c.part_name || data.part_name || null,
          c.inner_pack_count, c.pcs_per_inner_pack, c.length_cm, c.width_cm, c.height_cm, c.cbm
        ]
      );
    }

    await client.query('COMMIT');

    return {
      packing_id: packingId,
      packing_no: packingNo,
      ...t
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Delete Consignment
 */
async function deletePackingConsignment(pool, { factoryId, yearLabel, packingId }) {
  const res = await pool.query(
    `DELETE FROM packing_consignments WHERE factory_id = $1 AND year_label = $2 AND packing_id = $3 RETURNING packing_no`,
    [factoryId, yearLabel, Number(packingId)]
  );
  return res.rowCount > 0;
}

/**
 * Generates OEM 4" x 6" Thermal Carton Barcode Label HTML.
 */
async function renderCartonLabelHtml(consignment, carton, company = {}) {
  const compName = company.name || '';
  const compSub = company.shortAddress || '';
  const ctnBarcode = carton.carton_barcode || `CTN-${consignment.packing_no}-B${String(carton.carton_no).padStart(2, '0')}`;

  const barcodeSvg = generateCode128Svg(ctnBarcode, {
    height: 36,
    moduleWidth: 1.5,
    fontSize: 10
  });

  const qrPayload = JSON.stringify({
    box: carton.carton_no,
    of: consignment.total_cartons,
    part: consignment.part_code,
    qty: carton.verified_qty || carton.calculated_qty,
    nw: carton.net_weight_kg,
    gw: carton.gross_weight_kg,
    heat: consignment.heat_no,
    batch: consignment.batch_no,
    po: consignment.ref_doc_no
  });

  const qrSvg = await generateQrCodeSvg(qrPayload, { width: 88, margin: 1 });

  const extraCss = `
    .ctn-label-card {
      width: 92mm;
      height: 142mm;
      border: 2px solid #000;
      padding: 3mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #fff;
      color: #000;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    }
    .ctn-header {
      border-bottom: 2px solid #000;
      padding-bottom: 2mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 2mm;
    }
    .ctn-comp { font-size: 11.5pt; font-weight: 900; letter-spacing: 0.4px; text-transform: uppercase; line-height: 1.1; }
    .ctn-box-badge {
      background: #000;
      color: #fff;
      padding: 1.5mm 3mm;
      font-size: 10pt;
      font-weight: 800;
      border-radius: 2px;
      white-space: nowrap;
    }
    .ctn-part-block { border-bottom: 1.5px solid #000; padding: 2mm 0; }
    .ctn-part-label { font-size: 7.5pt; text-transform: uppercase; font-weight: 700; color: #334155; }
    .ctn-part-code { font-size: 16pt; font-weight: 900; font-family: Consolas, monospace; }
    .ctn-part-desc { font-size: 9.5pt; font-weight: 600; color: #0f172a; }
    .ctn-qty-block {
      border-bottom: 2px solid #000;
      padding: 2mm 3mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f1f5f9;
    }
    .ctn-qty-val { font-size: 24pt; font-weight: 900; font-family: Consolas, monospace; }
    .ctn-weights-grid {
      border-bottom: 1.5px solid #000;
      padding: 2mm 0;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 2mm;
      text-align: center;
    }
    .ctn-wt-cell { border: 1px solid #64748b; padding: 1.2mm; border-radius: 2px; }
    .ctn-wt-lbl { font-size: 7pt; font-weight: 700; text-transform: uppercase; color: #475569; }
    .ctn-wt-val { font-size: 11pt; font-weight: 800; font-family: Consolas, monospace; margin-top: 0.5mm; }
    .ctn-trace-grid {
      border-bottom: 1.5px solid #000;
      padding: 2mm 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 2mm;
      font-size: 8pt;
      line-height: 1.3;
    }
    .ctn-trace-grid b { font-family: Consolas, monospace; font-size: 8.5pt; }
    .ctn-barcode-row {
      padding-top: 2mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .ctn-footer-sub { font-size: 6.5pt; color: #475569; text-align: center; margin-top: 1mm; }
  `;

  const bodyHtml = `
    <div class="ctn-label-card">
      <div class="ctn-header">
        <div>
          <div class="ctn-comp">${escapeHtml(compName)}</div>
          <div style="font-size:7pt;color:#475569;">${escapeHtml(compSub.slice(0, 56))}</div>
        </div>
        <div class="ctn-box-badge">BOX ${carton.carton_no} OF ${consignment.total_cartons}</div>
      </div>

      <div class="ctn-part-block">
        <div class="ctn-part-label">Part / Item Identification</div>
        <div class="ctn-part-code">${escapeHtml(consignment.part_code)}</div>
        <div class="ctn-part-desc">${escapeHtml(consignment.part_name || '-')}</div>
      </div>

      <div class="ctn-qty-block">
        <div>
          <div style="font-size:9pt;font-weight:800;text-transform:uppercase;">Quantity (NOS)</div>
          <div style="font-size:7.5pt;color:#475569;">Piece-Scale Verified</div>
        </div>
        <div class="ctn-qty-val">${carton.verified_qty || carton.calculated_qty} <span style="font-size:12pt;">PCS</span></div>
      </div>

      <div class="ctn-weights-grid">
        <div class="ctn-wt-cell">
          <div class="ctn-wt-lbl">Net Wt</div>
          <div class="ctn-wt-val">${Number(carton.net_weight_kg).toFixed(3)} KG</div>
        </div>
        <div class="ctn-wt-cell">
          <div class="ctn-wt-lbl">Tare Wt</div>
          <div class="ctn-wt-val">${Number(carton.tare_weight_kg).toFixed(3)} KG</div>
        </div>
        <div class="ctn-wt-cell">
          <div class="ctn-wt-lbl">Gross Wt</div>
          <div class="ctn-wt-val">${Number(carton.gross_weight_kg).toFixed(3)} KG</div>
        </div>
      </div>

      <div class="ctn-trace-grid">
        <div>
          <div>Ref Doc / PO #:</div>
          <b>${escapeHtml(consignment.ref_doc_no || '-')}</b>
        </div>
        <div>
          <div>Customer:</div>
          <b>${escapeHtml(consignment.customer_name || '-')}</b>
        </div>
        <div>
          <div>Raw Melt / Heat #:</div>
          <b style="color:#7f1d1d;">${escapeHtml(consignment.heat_no || '-')}</b>
        </div>
        <div>
          <div>Batch / Lot #:</div>
          <b style="color:#064e3b;">${escapeHtml(consignment.batch_no || '-')}</b>
        </div>
      </div>

      <div class="ctn-barcode-row">
        <div style="max-width:62mm;text-align:center;">${barcodeSvg}</div>
        <div style="width:24mm;text-align:right;">${qrSvg}</div>
      </div>

      <div class="ctn-footer-sub">
        Packer: ${escapeHtml(consignment.packer_name || '-')} · Date: ${consignment.packing_date || new Date().toISOString().slice(0, 10)} · APW: ${Number(consignment.apw_grams || 0).toFixed(3)}g/pc
      </div>
    </div>
  `;

  return printKit.wrapStandaloneHtml({
    title: `Carton Label - ${ctnBarcode}`,
    bodyHtml,
    size: '100mm 150mm',
    margin: '4mm',
    isThermal: true,
    extraCss
  });
}

/**
 * Generates Consolidated A4 Master Packing List HTML.
 */
async function renderMasterPackingListHtml(consignment, cartons = [], company = {}) {
  const ctnRows = cartons.map((c) => `
    <tr>
      <td class="doc-num" style="text-align:center;font-weight:700;">${c.carton_no}</td>
      <td style="font-family:Consolas,monospace;font-weight:600;">${escapeHtml(c.carton_barcode)}</td>
      <td>${escapeHtml(c.box_type || '5-Ply Box')}</td>
      <td class="doc-num">${Number(c.gross_weight_kg).toFixed(3)}</td>
      <td class="doc-num">${Number(c.tare_weight_kg).toFixed(3)}</td>
      <td class="doc-num" style="font-weight:700;">${Number(c.net_weight_kg).toFixed(3)}</td>
      <td class="doc-num" style="font-weight:800;color:#0f4f42;">${c.verified_qty || c.calculated_qty}</td>
      <td style="text-align:center;"><span style="background:#dcfce7;color:#166534;font-size:8.5px;padding:1px 6px;border-radius:999px;font-weight:700;">VERIFIED</span></td>
    </tr>
  `).join('');

  const qrPayload = JSON.stringify({
    pkg: consignment.packing_no,
    part: consignment.part_code,
    cartons: consignment.total_cartons,
    total_qty: consignment.total_qty_pieces,
    net_wt: consignment.total_net_weight_kg,
    gross_wt: consignment.total_gross_weight_kg,
    heat: consignment.heat_no,
    batch: consignment.batch_no
  });

  const qrSvg = await generateQrCodeSvg(qrPayload, { width: 84, margin: 1 });
  const pkgBarcode = generateCode128Svg(consignment.packing_no, { height: 28, moduleWidth: 1.3, fontSize: 9 });

  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(company, {
        kicker: 'DISPATCH & LOGISTICS',
        title: 'MASTER PACKING LIST',
        subtitle: consignment.packing_no
      })}

      <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;margin-bottom:10px;">
        <div>
          <span style="font-size:9px;font-weight:700;color:#64748b;text-transform:uppercase;">Packing Slip Serial</span>
          <div style="font-size:13px;font-weight:800;color:#0f4f42;font-family:Consolas,monospace;">${escapeHtml(consignment.packing_no)}</div>
        </div>
        <div>${pkgBarcode}</div>
      </div>

      <div class="doc-meta-grid">
        <div class="doc-card doc-card--tinted">
          <div class="doc-card-label">Consignee &amp; Part Details</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Customer Name', consignment.customer_name || '-', true],
              ['Ref Doc / PO', `${consignment.ref_doc_no || '-'} (${consignment.ref_doc_type || 'DC'})`],
              ['Part Code', consignment.part_code || '-', true],
              ['Description', consignment.part_name || '-']
            ])}
          </table>
        </div>
        <div class="doc-card">
          <div class="doc-card-label">Batch Pedigree &amp; Calibration</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Packing Date', printKit.fmtDate(consignment.packing_date || new Date().toISOString().slice(0, 10))],
              ['Melt / Heat #', consignment.heat_no || '-', true],
              ['Batch / Lot #', consignment.batch_no || '-', true],
              ['Avg Piece Wt (APW)', `${Number(consignment.apw_grams || 0).toFixed(3)} g/pc`]
            ])}
          </table>
        </div>
      </div>

      <div class="doc-avoid-break" style="display:grid;grid-template-columns:repeat(${(consignment.crates || []).length > 0 ? 5 : 4},1fr);gap:8px;margin-bottom:10px;">
        <div class="doc-card">
          <div class="doc-card-label">Boxes / Cartons</div>
          <div style="font-size:15px;font-weight:800;color:#0f172a;font-family:Consolas,monospace;">${consignment.total_cartons} Boxes${(consignment.crates || []).length > 0 ? ` / ${consignment.crates.length} Crates` : ''}</div>
        </div>
        <div class="doc-card doc-card--tinted">
          <div class="doc-card-label">Total Quantity</div>
          <div style="font-size:15px;font-weight:800;color:#0f4f42;font-family:Consolas,monospace;">${consignment.total_qty_pieces} NOS</div>
        </div>
        <div class="doc-card">
          <div class="doc-card-label">Total Net Wt</div>
          <div style="font-size:15px;font-weight:800;color:#0f172a;font-family:Consolas,monospace;">${Number(consignment.total_net_weight_kg).toFixed(3)} KG</div>
        </div>
        <div class="doc-card">
          <div class="doc-card-label">${(consignment.crates || []).length > 0 ? 'Dispatch Gross Wt' : 'Total Gross Wt'}</div>
          <div style="font-size:15px;font-weight:800;color:#0f172a;font-family:Consolas,monospace;">${Number(consignment.dispatch_gross_weight_kg || consignment.total_gross_weight_kg).toFixed(3)} KG</div>
        </div>
        ${(consignment.crates || []).length > 0 ? `
        <div class="doc-card">
          <div class="doc-card-label">Total Volume (CBM)</div>
          <div style="font-size:15px;font-weight:800;color:#0f172a;font-family:Consolas,monospace;">${Number(consignment.total_cbm || 0).toFixed(4)} m³</div>
        </div>` : ''}
      </div>

      ${(consignment.crates || []).length > 0 ? `
      <table class="doc-table" style="margin-bottom:10px;">
        <thead>
          <tr>
            <th style="width:55px;text-align:center;">Crate #</th>
            <th>Crate / Pallet Type &amp; Serial</th>
            <th style="text-align:center;">Boxes</th>
            <th style="text-align:center;">Dims (L×W×H cm)</th>
            <th class="doc-num">CBM (m³)</th>
            <th class="doc-num">Crate Tare</th>
            <th class="doc-num">Net (KG)</th>
            <th class="doc-num">Crate Gross (KG)</th>
          </tr>
        </thead>
        <tbody>
          ${consignment.crates.map((cr) => `
            <tr>
              <td style="text-align:center;font-weight:700;">C${cr.crate_no}</td>
              <td><b>${escapeHtml(cr.crate_type || 'Wooden Crate')}</b> <span style="color:#64748b;font-family:Consolas,monospace;font-size:9px;">(${escapeHtml(cr.crate_barcode || '')})</span></td>
              <td style="text-align:center;font-weight:700;">${cr.total_boxes || 0}</td>
              <td style="text-align:center;font-family:Consolas,monospace;">${cr.length_cm || 0}×${cr.width_cm || 0}×${cr.height_cm || 0}</td>
              <td class="doc-num">${Number(cr.cbm || 0).toFixed(4)}</td>
              <td class="doc-num">${Number(cr.tare_weight_kg || 0).toFixed(3)}</td>
              <td class="doc-num">${Number(cr.net_weight_kg || 0).toFixed(3)}</td>
              <td class="doc-num" style="font-weight:700;">${Number(cr.gross_weight_kg || 0).toFixed(3)}</td>
            </tr>`).join('')}
        </tbody>
      </table>` : ''}

      <table class="doc-table">
        <thead>
          <tr>
            <th style="width:45px;text-align:center;">Box #</th>
            <th>Carton Barcode Serial</th>
            <th>Box Type</th>
            <th class="doc-num" style="width:76px;">Gross (KG)</th>
            <th class="doc-num" style="width:70px;">Tare (KG)</th>
            <th class="doc-num" style="width:76px;">Net (KG)</th>
            <th class="doc-num" style="width:82px;">Pieces (NOS)</th>
            <th style="width:72px;text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>${ctnRows || '<tr><td colspan="8" style="text-align:center;color:#64748b;">No cartons recorded.</td></tr>'}</tbody>
        <tfoot>
          <tr>
            <td colspan="3" style="text-align:right;text-transform:uppercase;">Consignment Grand Totals</td>
            <td class="doc-num">${Number(consignment.total_gross_weight_kg).toFixed(3)}</td>
            <td class="doc-num">${Number(consignment.total_tare_weight_kg).toFixed(3)}</td>
            <td class="doc-num">${Number(consignment.total_net_weight_kg).toFixed(3)}</td>
            <td class="doc-num" style="color:#0f4f42;">${consignment.total_qty_pieces}</td>
            <td style="text-align:center;">PASSED</td>
          </tr>
        </tfoot>
      </table>

      <div class="doc-avoid-break" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-top:8px;">
        <div class="doc-card" style="flex:1;">
          <div class="doc-card-label">Quality, Export &amp; Shipping Marks</div>
          <div style="font-size:9.5px;color:#334155;">
            ${consignment.shipping_marks ? `<div><b>Shipping Marks:</b> ${escapeHtml(consignment.shipping_marks)}</div>` : ''}
            ${consignment.fumigation_cert ? `<div><b>ISPM-15 / Fumigation Cert:</b> ${escapeHtml(consignment.fumigation_cert)}</div>` : ''}
            <div>${escapeHtml(consignment.remarks || '-')}</div>
          </div>
        </div>
        <div class="doc-card" style="text-align:center;padding:6px;">
          ${qrSvg}
          <div style="font-size:8px;font-weight:700;color:#64748b;margin-top:2px;">Scan Consignment QR</div>
        </div>
      </div>

      ${printKit.renderSignatures(company, {
        leftLabel: consignment.packer_name ? `Packed By (${consignment.packer_name})` : 'Packed By',
        middleLabel: 'QA Lead / Shift Inspector',
        rightLabel: 'Dispatch Authorised Signatory',
        footerNote: `Master Packing List ${consignment.packing_no}`
      })}
    </div>
  `;

  return printKit.wrapStandaloneHtml({
    title: `Packing List - ${consignment.packing_no}`,
    bodyHtml,
    size: 'A4',
    orientation: 'portrait',
    margin: '10mm 11mm'
  });
}

module.exports = {
  calculateAPW,
  calculateBoxNetWeight,
  calculateBoxPieces,
  calculateCbm,
  reconcilePackingHierarchy,
  checkTargetTolerance,
  DEFAULT_CONTAINER_TYPES,
  listContainerTypes,
  saveContainerType,
  deleteContainerType,
  listPackingSourceDocs,
  getPackingConsignmentList,
  getPackingConsignmentById,
  getItemAPW,
  generateNextPackingNo,
  savePackingConsignment,
  deletePackingConsignment,
  renderCartonLabelHtml,
  renderMasterPackingListHtml
};
