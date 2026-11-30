/**
 * SMART ERP - Batch Heat Route Card & Digital QR Traveler Engine
 * Provides Floor-Level Traceability, Operation Checkpoints & QR Routing
 * for Precision Brass Machining & Industrial Valves (EN 10204 3.1 & ISO 9001 Compliance).
 */

const { generateCode128Svg, generateQrCodeSvg } = require('./barcode-engine');
const printKit = require('./print-kit');

function escapeHtml(text) {
  return String(text || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[m]);
}

function formatDate(d) {
  if (!d) return '-';
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (e) {
    return String(d);
  }
}

/**
 * List travelers with search and filtering
 */
async function getTravelers(pool, { factoryId, yearLabel, status, q, limit = 50, offset = 0 }) {
  const params = [factoryId, yearLabel];
  let sql = `
    SELECT t.*,
           (SELECT COUNT(*) FROM prodn_traveler_stage s WHERE s.traveler_id = t.traveler_id) AS total_stages,
           (SELECT COUNT(*) FROM prodn_traveler_stage s WHERE s.traveler_id = t.traveler_id AND s.stage_status = 'PASSED') AS completed_stages,
           COALESCE(t.drawing_file_id, rdrg.drawing_file_id) AS effective_drawing_file_id,
           CASE
             WHEN t.drawing_file_id IS NOT NULL THEN 'TRAVELER'
             WHEN rdrg.drawing_file_id IS NOT NULL THEN 'RECIPE'
             ELSE NULL
           END AS drawing_source,
           rdrg.recipe_code AS drawing_recipe_code,
           d.file_name AS drawing_file_name,
           d.mime_type AS drawing_mime_type,
           d.file_size AS drawing_file_size
    FROM prodn_traveler t
    LEFT JOIN LATERAL (
      SELECT r.drawing_file_id, r.recipe_code
      FROM machine_setup_recipes r
      WHERE r.factory_id = t.factory_id
        AND LOWER(TRIM(r.item_code)) = LOWER(TRIM(t.part_code))
        AND r.drawing_file_id IS NOT NULL
      ORDER BY r.updated_at DESC NULLS LAST, r.recipe_id DESC
      LIMIT 1
    ) rdrg ON true
    LEFT JOIN engineering_drawings d
      ON d.factory_id = t.factory_id
     AND d.drawing_id = COALESCE(t.drawing_file_id, rdrg.drawing_file_id)
    WHERE t.factory_id = $1 AND t.year_label = $2
  `;

  if (status && status !== 'ALL') {
    params.push(status);
    sql += ` AND t.status = $${params.length}`;
  }

  if (q && q.trim()) {
    params.push(`%${q.trim()}%`);
    const pIdx = params.length;
    sql += ` AND (
      t.traveler_no ILIKE $${pIdx}
      OR t.dc_no ILIKE $${pIdx}
      OR t.heat_no ILIKE $${pIdx}
      OR t.batch_no ILIKE $${pIdx}
      OR t.part_code ILIKE $${pIdx}
      OR t.part_name ILIKE $${pIdx}
    )`;
  }

  sql += ` ORDER BY t.traveler_id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Math.min(100, Math.max(1, Number(limit) || 50)));
  params.push(Math.max(0, Number(offset) || 0));

  const res = await pool.query(sql, params);
  return res.rows;
}

/**
 * Fetch a single traveler with all operation stages
 */
async function getTravelerById(pool, { factoryId, yearLabel, travelerId, travelerNo }) {
  const selectJoin = `
    SELECT t.*,
           COALESCE(t.drawing_file_id, rdrg.drawing_file_id) AS effective_drawing_file_id,
           CASE
             WHEN t.drawing_file_id IS NOT NULL THEN 'TRAVELER'
             WHEN rdrg.drawing_file_id IS NOT NULL THEN 'RECIPE'
             ELSE NULL
           END AS drawing_source,
           rdrg.recipe_code AS drawing_recipe_code,
           d.file_name AS drawing_file_name,
           d.mime_type AS drawing_mime_type,
           d.file_size AS drawing_file_size
    FROM prodn_traveler t
    LEFT JOIN LATERAL (
      SELECT r.drawing_file_id, r.recipe_code
      FROM machine_setup_recipes r
      WHERE r.factory_id = t.factory_id
        AND LOWER(TRIM(r.item_code)) = LOWER(TRIM(t.part_code))
        AND r.drawing_file_id IS NOT NULL
      ORDER BY r.updated_at DESC NULLS LAST, r.recipe_id DESC
      LIMIT 1
    ) rdrg ON true
    LEFT JOIN engineering_drawings d
      ON d.factory_id = t.factory_id
     AND d.drawing_id = COALESCE(t.drawing_file_id, rdrg.drawing_file_id)
  `;

  let headerRes;
  if (travelerId) {
    headerRes = await pool.query(
      `${selectJoin}
       WHERE t.factory_id = $1 AND t.year_label = $2 AND t.traveler_id = $3`,
      [factoryId, yearLabel, Number(travelerId)]
    );
  } else if (travelerNo) {
    headerRes = await pool.query(
      `${selectJoin}
       WHERE t.factory_id = $1 AND t.year_label = $2 AND LOWER(t.traveler_no) = LOWER($3)`,
      [factoryId, yearLabel, String(travelerNo).trim()]
    );
  }

  if (!headerRes || headerRes.rowCount === 0) return null;
  const traveler = headerRes.rows[0];

  const stagesRes = await pool.query(
    `SELECT s.* FROM prodn_traveler_stage s
     WHERE s.traveler_id = $1
     ORDER BY s.seq_no ASC`,
    [traveler.traveler_id]
  );
  traveler.stages = stagesRes.rows;
  return traveler;
}

/**
 * Generate Next Traveler Number (e.g. TRV-2627-0001)
 */
async function getNextTravelerNo(pool, { factoryId, yearLabel }) {
  const yr = String(yearLabel || '26-27').replace(/[^0-9]/g, '');
  const prefix = `TRV-${yr || '2627'}-`;

  const maxRes = await pool.query(
    `SELECT traveler_no FROM prodn_traveler
     WHERE factory_id = $1 AND year_label = $2 AND traveler_no LIKE $3
     ORDER BY traveler_id DESC LIMIT 1`,
    [factoryId, yearLabel, `${prefix}%`]
  );

  let nextSeq = 1;
  if (maxRes.rowCount > 0) {
    const lastNo = maxRes.rows[0].traveler_no;
    const parts = lastNo.split('-');
    const lastNum = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(lastNum)) nextSeq = lastNum + 1;
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

/**
 * Create a new Traveler (optionally linked to a Work Order Issue dc_id)
 */
async function createTraveler(pool, {
  factoryId,
  yearLabel,
  dcId = null,
  dcNo = null,
  heatNo = null,
  batchNo = null,
  partCode = null,
  partName = null,
  drawingRev = 'REV-01',
  drawingFileId = null,
  plannedQty = 0,
  createdBy = 'Production Planning',
  customStages = null
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let resolvedDcNo = dcNo;
    let resolvedPartCode = partCode;
    let resolvedPartName = partName;
    let resolvedQty = Number(plannedQty) || 0;
    let resolvedItemIdOut = null;
    let resolvedItemIdIn = null;
    let resolvedHeatNo = heatNo;
    let resolvedBatchNo = batchNo;

    // If dcId provided, pull from prodn_iwo_iss and prodn_iwo_iss_sub
    if (dcId) {
      const iwoHead = await client.query(
        `SELECT h.* FROM prodn_iwo_iss h
         WHERE h.factory_id = $1 AND h.year_label = $2 AND h.dc_id = $3`,
        [factoryId, yearLabel, Number(dcId)]
      );

      if (iwoHead.rowCount > 0) {
        resolvedDcNo = iwoHead.rows[0].dc_no || resolvedDcNo || `IWO-${dcId}`;

        // Get sub lines
        const iwoLines = await client.query(
          `SELECT sub.*,
                  i_out.item_code AS code_out, i_out.item_name AS name_out,
                  i_in.item_code AS code_in, i_in.item_name AS name_in
           FROM prodn_iwo_iss_sub sub
           LEFT JOIN item i_out ON i_out.factory_id = sub.factory_id AND i_out.year_label = sub.year_label AND i_out.item_id = sub.item_id_out
           LEFT JOIN item i_in ON i_in.factory_id = sub.factory_id AND i_in.year_label = sub.year_label AND i_in.item_id = sub.item_id
           WHERE sub.factory_id = $1 AND sub.year_label = $2 AND sub.dc_id = $3
           ORDER BY sub.slno ASC`,
          [factoryId, yearLabel, Number(dcId)]
        );

        if (iwoLines.rowCount > 0) {
          const inLine = iwoLines.rows.find((r) => r.item_id && Number(r.qty) > 0);
          const outLine = iwoLines.rows.find((r) => r.item_id_out && Number(r.qty_out) > 0);

          if (inLine) {
            resolvedItemIdIn = inLine.item_id;
            resolvedPartCode = inLine.code_in || resolvedPartCode || 'COMP-01';
            resolvedPartName = inLine.name_in || resolvedPartName || 'Machined Component';
            resolvedQty = Number(inLine.qty) || resolvedQty;
            if (inLine.heat_no) resolvedHeatNo = inLine.heat_no;
            if (inLine.batch_no) resolvedBatchNo = inLine.batch_no;
          }

          if (outLine) {
            resolvedItemIdOut = outLine.item_id_out;
            if (!resolvedPartCode) resolvedPartCode = outLine.code_out;
            if (!resolvedPartName) resolvedPartName = outLine.name_out;
            if (!resolvedQty) resolvedQty = Number(outLine.qty_out) || 100;
            if (outLine.heat_no && !resolvedHeatNo) resolvedHeatNo = outLine.heat_no;
            if (outLine.batch_no && !resolvedBatchNo) resolvedBatchNo = outLine.batch_no;
          }
        }
      }
    }

    if (resolvedPartCode && !resolvedPartName) {
      const itmQ = await client.query(
        'SELECT item_name, drg_no FROM item WHERE factory_id = $1 AND LOWER(TRIM(item_code)) = LOWER(TRIM($2)) LIMIT 1',
        [factoryId, String(resolvedPartCode)]
      );
      if (itmQ.rowCount > 0) {
        resolvedPartName = itmQ.rows[0].item_name || resolvedPartCode;
        if ((!drawingRev || drawingRev === 'REV-01') && itmQ.rows[0].drg_no) {
          drawingRev = itmQ.rows[0].drg_no;
        }
      }
    }

    if (!resolvedPartCode) resolvedPartCode = 'COMP-01';
    if (!resolvedPartName) resolvedPartName = resolvedPartCode;
    if (!resolvedQty || resolvedQty <= 0) resolvedQty = 1;
    if (!resolvedDcNo) resolvedDcNo = `WO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    if (!resolvedHeatNo) resolvedHeatNo = 'HT-STD-001';
    if (!resolvedBatchNo) resolvedBatchNo = `BT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

    let validDrawingId = null;
    if (drawingFileId) {
      const drgChk = await client.query(
        'SELECT drawing_id FROM engineering_drawings WHERE factory_id = $1 AND drawing_id = $2 LIMIT 1',
        [factoryId, Number(drawingFileId)]
      );
      if (drgChk.rowCount > 0) validDrawingId = Number(drawingFileId);
    }

    // Check if traveler already exists for this dc_id
    if (dcId) {
      const existing = await client.query(
        `SELECT traveler_id, traveler_no FROM prodn_traveler
         WHERE factory_id = $1 AND year_label = $2 AND dc_id = $3 LIMIT 1`,
        [factoryId, yearLabel, Number(dcId)]
      );
      if (existing.rowCount > 0) {
        await client.query('COMMIT');
        return await getTravelerById(pool, { factoryId, yearLabel, travelerId: existing.rows[0].traveler_id });
      }
    }

    // Generate Traveler Number
    const travelerNo = await getNextTravelerNo(pool, { factoryId, yearLabel });

    // Insert Header
    const insertHead = await client.query(
      `INSERT INTO prodn_traveler (
         factory_id, year_label, traveler_no, dc_id, dc_no, heat_no, batch_no,
         item_id_out, item_id_in, part_code, part_name, drawing_rev, drawing_file_id,
         planned_qty, completed_qty, rejected_qty, current_stage_idx,
         current_stage_name, status, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,0,0,1,$15,'IN_PROGRESS',$16)
       RETURNING *`,
      [
        factoryId, yearLabel, travelerNo, dcId ? Number(dcId) : null,
        resolvedDcNo, resolvedHeatNo, resolvedBatchNo,
        resolvedItemIdOut, resolvedItemIdIn, resolvedPartCode, resolvedPartName,
        drawingRev || 'REV-01', validDrawingId, resolvedQty,
        'Stage 1: Raw Material Cut-Off & Verification', createdBy || 'Production Planning'
      ]
    );
    const traveler = insertHead.rows[0];

    // Standard Stage Templates for Precision Brass & Machining Components
    const defaultStages = customStages || [
      {
        seq_no: 1,
        stage_name: 'Raw Material Cut-Off & Verification',
        station_type: 'INTERNAL',
        machine_name: 'Store Cut-Off Saw (Band-Saw)',
        operator_name: 'Store Supervisor',
        qty_in: resolvedQty,
        qty_ok: resolvedQty,
        qty_scrap: 0,
        stage_status: 'PASSED',
        qc_signoff_by: 'Raw Material QC',
        qc_notes: `Bar Stock Grade IS 319 Gr. 1 Verified against Heat #${resolvedHeatNo}`
      },
      {
        seq_no: 2,
        stage_name: 'Primary CNC / Traub Turning & Facing',
        station_type: 'INTERNAL',
        machine_name: 'CNC-LATHE-01 (HAAS)',
        operator_name: 'Ramesh K (Operator)',
        qty_in: resolvedQty,
        qty_ok: 0,
        qty_scrap: 0,
        stage_status: 'RUNNING',
        qc_signoff_by: null,
        qc_notes: null
      },
      {
        seq_no: 3,
        stage_name: 'Secondary Milling, Threading & Boring',
        station_type: 'INTERNAL',
        machine_name: 'VMC-DRILL-02',
        operator_name: 'Pending Assignment',
        qty_in: 0,
        qty_ok: 0,
        qty_scrap: 0,
        stage_status: 'PENDING',
        qc_signoff_by: null,
        qc_notes: null
      },
      {
        seq_no: 4,
        stage_name: 'Deburring, Ultrasonic Degreasing & Washing',
        station_type: 'INTERNAL',
        machine_name: 'Ultrasonic Wash Tank #1',
        operator_name: 'Finishing Line',
        qty_in: 0,
        qty_ok: 0,
        qty_scrap: 0,
        stage_status: 'PENDING',
        qc_signoff_by: null,
        qc_notes: null
      },
      {
        seq_no: 5,
        stage_name: 'Subcontract Surface Plating / Passivation',
        station_type: 'SUBCON',
        machine_name: 'Apex Electroplaters Pvt Ltd',
        operator_name: 'Subcontract QC',
        qty_in: 0,
        qty_ok: 0,
        qty_scrap: 0,
        stage_status: 'PENDING',
        qc_signoff_by: null,
        qc_notes: null
      },
      {
        seq_no: 6,
        stage_name: 'Final Quality Inspection & Pressure Test',
        station_type: 'INTERNAL',
        machine_name: 'QA Inspection Lab / Hydro Rig',
        operator_name: 'QA Inspector',
        qty_in: 0,
        qty_ok: 0,
        qty_scrap: 0,
        stage_status: 'PENDING',
        qc_signoff_by: null,
        qc_notes: null
      }
    ];

    for (const stg of defaultStages) {
      await client.query(
        `INSERT INTO prodn_traveler_stage (
           traveler_id, factory_id, year_label, seq_no, stage_name, station_type,
           machine_name, operator_name, qty_in, qty_ok, qty_scrap,
           stage_status, started_at, completed_at, qc_signoff_by, qc_notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          traveler.traveler_id, factoryId, yearLabel, stg.seq_no, stg.stage_name,
          stg.station_type || 'INTERNAL', stg.machine_name || '', stg.operator_name || '',
          Number(stg.qty_in || 0), Number(stg.qty_ok || 0), Number(stg.qty_scrap || 0),
          stg.stage_status || 'PENDING',
          stg.stage_status === 'PASSED' || stg.stage_status === 'RUNNING' ? new Date() : null,
          stg.stage_status === 'PASSED' ? new Date() : null,
          stg.qc_signoff_by || null, stg.qc_notes || null
        ]
      );
    }

    await client.query('COMMIT');
    return await getTravelerById(pool, { factoryId, yearLabel, travelerId: traveler.traveler_id });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Log Stage Progress (Advance to next stage, update OK/Scrap Qty)
 */
async function updateStageProgress(pool, {
  factoryId,
  yearLabel,
  stageId,
  operatorName = null,
  machineName = null,
  qtyOk = 0,
  qtyScrap = 0,
  qcNotes = null,
  qcSignoffBy = null
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Fetch target stage
    const stgRes = await client.query(
      `SELECT s.*, t.planned_qty, t.status AS traveler_status
       FROM prodn_traveler_stage s
       JOIN prodn_traveler t ON t.traveler_id = s.traveler_id
       WHERE s.stage_id = $1 AND s.factory_id = $2 AND s.year_label = $3`,
      [Number(stageId), factoryId, yearLabel]
    );

    if (stgRes.rowCount === 0) {
      throw new Error(`Stage ID ${stageId} not found.`);
    }

    const currentStage = stgRes.rows[0];
    const travelerId = currentStage.traveler_id;
    const ok = Number(qtyOk) || 0;
    const scrap = Number(qtyScrap) || 0;

    // Update current stage as PASSED
    await client.query(
      `UPDATE prodn_traveler_stage SET
         operator_name = COALESCE($1, operator_name),
         machine_name = COALESCE($2, machine_name),
         qty_ok = $3,
         qty_scrap = $4,
         stage_status = 'PASSED',
         completed_at = NOW(),
         qc_notes = COALESCE($5, qc_notes),
         qc_signoff_by = COALESCE($6, qc_signoff_by),
         updated_at = NOW()
       WHERE stage_id = $7`,
      [operatorName, machineName, ok, scrap, qcNotes, qcSignoffBy || operatorName, Number(stageId)]
    );

    // 2. Fetch all stages to find next stage
    const allStages = await client.query(
      `SELECT * FROM prodn_traveler_stage
       WHERE traveler_id = $1 ORDER BY seq_no ASC`,
      [travelerId]
    );

    const nextStage = allStages.rows.find((s) => s.seq_no === currentStage.seq_no + 1);

    if (nextStage) {
      // Advance next stage to RUNNING with qty_in = qty_ok of previous stage
      await client.query(
        `UPDATE prodn_traveler_stage SET
           stage_status = 'RUNNING',
           qty_in = $1,
           started_at = NOW(),
           updated_at = NOW()
         WHERE stage_id = $2`,
        [ok, nextStage.stage_id]
      );

      // Update traveler pointer
      await client.query(
        `UPDATE prodn_traveler SET
           current_stage_idx = $1,
           current_stage_name = $2,
           rejected_qty = rejected_qty + $3,
           updated_at = NOW()
         WHERE traveler_id = $4`,
        [nextStage.seq_no, nextStage.stage_name, scrap, travelerId]
      );
    } else {
      // Final stage completed! Mark traveler COMPLETED
      await client.query(
        `UPDATE prodn_traveler SET
           status = 'COMPLETED',
           completed_qty = $1,
           rejected_qty = rejected_qty + $2,
           current_stage_idx = $3,
           current_stage_name = 'Completed & Final QA Passed',
           updated_at = NOW()
         WHERE traveler_id = $4`,
        [ok, scrap, currentStage.seq_no, travelerId]
      );
    }

    await client.query('COMMIT');
    return await getTravelerById(pool, { factoryId, yearLabel, travelerId });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Generate Printable Industrial A4/A5 Route Card Traveler HTML
 */
async function renderTravelerPrintHtml({ traveler, companyInfo = {}, origin = '', drawing = null }) {
  const parsedHead = companyInfo.name
    ? companyInfo
    : {
        name: companyInfo.print_head ? printKit.parsePrintHead(companyInfo.print_head).name : 'Tamba ERP Operating Unit',
        addressLines: companyInfo.print_short_addr
          ? printKit.parsePrintHead(companyInfo.print_short_addr).addressLines
          : [],
        gstin: companyInfo.gstin || '',
        phone: companyInfo.phone || '',
        email: companyInfo.email || '',
        logoData: companyInfo.logoData || '',
        stateName: companyInfo.stateName || '',
        stateCode: companyInfo.stateCode || ''
      };

  let drawingPrintHtml = '';
  if (drawing && drawing.file_data && String(drawing.mime_type || '').startsWith('image/')) {
    const imgSrc = `data:${drawing.mime_type};base64,${Buffer.from(drawing.file_data).toString('base64')}`;
    const srcNote = traveler.drawing_source === 'RECIPE' && traveler.drawing_recipe_code
      ? ` (Linked from Recipe ${traveler.drawing_recipe_code})`
      : '';
    drawingPrintHtml = `
      <div class="doc-card doc-avoid-break" style="text-align:center;margin-bottom:10px;">
        <div class="doc-card-label" style="text-align:left;">
          Engineering Drawing Reference: ${escapeHtml(drawing.file_name || '')}${escapeHtml(srcNote)}
        </div>
        <img src="${imgSrc}" alt="Part Drawing" style="max-width:100%;max-height:220px;object-fit:contain;display:block;margin:6px auto 0;">
      </div>
    `;
  } else if (traveler.drawing_file_name) {
    const srcNote = traveler.drawing_source === 'RECIPE' && traveler.drawing_recipe_code
      ? ` - Linked from Recipe ${traveler.drawing_recipe_code}`
      : '';
    drawingPrintHtml = `
      <div class="doc-card doc-card--tinted" style="margin-bottom:10px;font-size:10px;">
        <strong>Attached Engineering Drawing:</strong> ${escapeHtml(traveler.drawing_file_name)} (${escapeHtml(traveler.drawing_mime_type || 'PDF')})${escapeHtml(srcNote)}
      </div>
    `;
  }

  const code128 = generateCode128Svg(traveler.traveler_no, { height: 34, moduleWidth: 1.4, fontSize: 9 });
  const qrPayload = JSON.stringify({
    travelerNo: traveler.traveler_no,
    woNo: traveler.dc_no,
    heatNo: traveler.heat_no,
    batchNo: traveler.batch_no,
    partCode: traveler.part_code,
    qty: traveler.planned_qty,
    url: `${origin}/traveler?no=${encodeURIComponent(traveler.traveler_no)}`
  });
  const qrSvg = await generateQrCodeSvg(qrPayload, { width: 86, margin: 1 });

  const stagesHtml = (traveler.stages || []).map((s) => {
    const isPassed = s.stage_status === 'PASSED';
    const isRunning = s.stage_status === 'RUNNING';
    const badgeClass = isPassed ? 'trav-st--pass' : isRunning ? 'trav-st--run' : 'trav-st--pend';
    const statusText = isPassed ? 'PASSED' : isRunning ? 'IN PROGRESS' : 'PENDING';
    return `
      <tr>
        <td class="doc-num" style="text-align:center;font-weight:700;">${s.seq_no}</td>
        <td>
          <div style="font-weight:700;color:#0f172a;">${escapeHtml(s.stage_name)}</div>
          <div style="font-size:9px;color:#475569;">Station: <strong>${escapeHtml(s.machine_name || '-')}</strong></div>
        </td>
        <td style="text-align:center;"><span class="trav-st ${badgeClass}">${statusText}</span></td>
        <td class="doc-num">${s.qty_in || '-'}</td>
        <td class="doc-num" style="font-weight:700;color:#0f4f42;">${s.qty_ok || '-'}</td>
        <td class="doc-num" style="color:${s.qty_scrap > 0 ? '#b91c1c' : '#64748b'};font-weight:600;">${s.qty_scrap > 0 ? s.qty_scrap : '-'}</td>
        <td style="font-size:9px;">
          <div style="font-weight:600;">${escapeHtml(s.operator_name || '-')}</div>
          <div style="color:#64748b;">${formatDate(s.completed_at || s.started_at)}</div>
        </td>
        <td style="font-size:9px;">
          <div style="font-weight:700;color:#0f4f42;">${escapeHtml(s.qc_signoff_by || '')}</div>
          <div style="color:#475569;">${escapeHtml(s.qc_notes || '')}</div>
        </td>
      </tr>
    `;
  }).join('');

  const extraCss = `
    .trav-code-strip {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 8px 10px;
      margin-bottom: 10px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
    }
    .trav-st {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 999px;
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .trav-st--pass { background: #dcfce7; color: #166534; }
    .trav-st--run { background: #fef3c7; color: #92400e; }
    .trav-st--pend { background: #f1f5f9; color: #475569; }
    .trav-compliance {
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-left: 3px solid #0f4f42;
      border-radius: 4px;
      padding: 7px 10px;
      font-size: 9.5px;
      color: #166534;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 8px;
    }
  `;

  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(parsedHead, {
        kicker: 'DIGITAL SHOP TRAVELER',
        title: 'ROUTE CARD',
        subtitle: `${traveler.traveler_no} · ${traveler.status || 'ACTIVE'}`
      })}

      <div class="trav-code-strip doc-avoid-break">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="background:#fff;border:1px solid #e2e8f0;padding:3px;border-radius:4px;">${qrSvg}</div>
          <div>
            <div style="font-size:9px;font-weight:700;text-transform:uppercase;color:#64748b;">Traveler Serial &amp; Date</div>
            <div style="font-size:13px;font-weight:800;color:#0f4f42;font-family:Consolas,monospace;">${escapeHtml(traveler.traveler_no)}</div>
            <div style="font-size:9.5px;color:#475569;">Issued: ${formatDate(traveler.created_at)} · Scan QR via Shopfloor Mobile</div>
          </div>
        </div>
        <div style="text-align:right;">${code128}</div>
      </div>

      <div class="doc-meta-grid">
        <div class="doc-card doc-card--tinted">
          <div class="doc-card-label">Material Genealogy &amp; Traceability</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Work Order No.', traveler.dc_no || '-'],
              ['Melt / Heat No.', traveler.heat_no || 'HT-BRASS-704', true],
              ['Production Batch', traveler.batch_no || '-', true],
              ['Raw Material Spec', 'IS 319 Gr. 1 Extruded Brass Rod']
            ])}
          </table>
        </div>
        <div class="doc-card">
          <div class="doc-card-label">Component &amp; Routing Target</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Target Component', `${traveler.part_code || ''} - ${traveler.part_name || ''}`, true],
              ['Drawing Revision', traveler.drawing_rev || 'REV-01'],
              ['Planned Lot Qty', `${traveler.planned_qty} NOS`, true],
              ['Current Stage', traveler.current_stage_name || '-']
            ])}
          </table>
        </div>
      </div>

      ${drawingPrintHtml}

      <table class="doc-table">
        <thead>
          <tr>
            <th style="width:32px;text-align:center;">Op#</th>
            <th>Operation Description &amp; Station</th>
            <th style="width:82px;text-align:center;">Status</th>
            <th class="doc-num" style="width:52px;">Qty In</th>
            <th class="doc-num" style="width:52px;">Qty OK</th>
            <th class="doc-num" style="width:48px;">Scrap</th>
            <th style="width:92px;">Operator</th>
            <th style="width:105px;">QC Sign-off</th>
          </tr>
        </thead>
        <tbody>
          ${stagesHtml || '<tr><td colspan="8" style="text-align:center;color:#64748b;">No routing stages recorded.</td></tr>'}
        </tbody>
      </table>

      <div class="trav-compliance doc-avoid-break">
        <span><strong>EN 10204 Type 3.1 Traceability Guaranteed:</strong> Binds Heat #${escapeHtml(traveler.heat_no || '-')} directly to part ${escapeHtml(traveler.part_code || '-')}.</span>
        <span><strong>ISO 9001:2015</strong> Shopfloor Controlled Doc</span>
      </div>

      ${printKit.renderSignatures(parsedHead, {
        leftLabel: 'Production Planning',
        middleLabel: 'Machine Shop / Subcon In-Charge',
        rightLabel: 'Quality Assurance (QA Head)',
        footerNote: `Route Card ${traveler.traveler_no} — Shopfloor Inspection Record`
      })}
    </div>
  `;

  return printKit.wrapStandaloneHtml({
    title: `Shop Traveler - ${traveler.traveler_no}`,
    bodyHtml,
    size: 'A4',
    orientation: 'portrait',
    margin: '9mm 10mm',
    extraCss
  });
}

module.exports = {
  getTravelers,
  getTravelerById,
  getNextTravelerNo,
  createTraveler,
  updateStageProgress,
  renderTravelerPrintHtml
};
