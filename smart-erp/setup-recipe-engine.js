/**
 * SMART ERP - CNC & Traub Machine Setup & Tooling Recipe Engine
 * Repeat Order Tooling & Machine Setup Master for Jamnagar Precision Brass
 */

const QRCode = require('qrcode');
const { deleteDrawingIfUnreferenced } = require('./drawing-engine');
const printKit = require('./print-kit');

function escapeHtml(text) {
  return String(text || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[m]);
}

function optNum(val) {
  if (val === null || val === undefined || String(val).trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function optText(val) {
  return String(val || '').trim();
}

function computeCapacityMetrics(cycleTimeSeconds, shiftHours = 8, oee = 0.90) {
  const ct = Math.max(0.1, Number(cycleTimeSeconds) || 10);
  const grossPerHour = Math.round(3600 / ct);
  const shiftTarget = Math.floor((shiftHours * 3600 / ct) * oee);
  const dailyTarget = shiftTarget * 3;
  return {
    cycleTimeSeconds: ct,
    grossPerHour,
    shiftTarget,
    dailyTarget,
    oeePct: Math.round(oee * 100),
    shiftHours
  };
}

const TOOLING_PRESETS = [
  {
    presetId: 'CNC_BRASS_TURNING_6TOOL',
    name: 'CNC 6-Station Brass Turning & Threading (Standard)',
    machineCategory: 'CNC_TURNING',
    colletSpec: 'Hex 19mm (Collet 173E)',
    controllerType: 'Fanuc 0i-TF',
    coolantType: 'SOLUBLE_OIL_5PCT',
    partingBladeWidthMm: 2.0,
    cycleTimeSeconds: 14.5,
    stations: [
      { station: 'T01', operation: 'Facing & OD Roughing', holder: 'PCLNR 2020K12', insert_spec: 'CNMG 120404-SM', grade: 'Uncoated Polished Carbide (Brass)', notes: 'DOC 1.2mm, CSS 240 m/min' },
      { station: 'T02', operation: 'OD Profiling & 45° Chamfer', holder: 'SVJCR 2020K16', insert_spec: 'VCMT 160404-NN', grade: 'PCD Diamond / K10 Polished', notes: 'Ra 0.8 finish, DOC 0.25mm' },
      { station: 'T03', operation: 'Center & Core Drilling Ø12.5mm', holder: 'ER32-MT3 Collet Chuck', insert_spec: 'Solid Carbide Drill Ø12.5mm', grade: 'TiAlN Coated Micrograin', notes: 'Peck 3.0mm, RPM 1800' },
      { station: 'T04', operation: 'ID Boring & Step Seat Finish', holder: 'S16R-SCLCR09', insert_spec: 'CCMT 09T304-SM', grade: 'Polished Carbide K10', notes: 'Internal bore Ø14.8 +/- 0.02mm' },
      { station: 'T05', operation: 'External Threading M16x1.5', holder: 'SER 2020K16', insert_spec: '16ER 1.5 ISO', grade: 'K20 Uncoated Carbide', notes: 'Verify with Thread Ring Gauge TG-M16-004' },
      { station: 'T06', operation: 'Cut-off / Parting', holder: 'Q-Cut 2020 Blade', insert_spec: '2.0mm Neutral Parting Insert', grade: 'Micrograin Carbide', notes: 'Kerf loss 2.0mm, reduce feed to 0.04 near center' }
    ]
  },
  {
    presetId: 'TRAUB_AUTOMAT_3SLIDE',
    name: 'Traub Automat A-25 Cam Setup (Cam & Chaser)',
    machineCategory: 'TRAUB_AUTOMAT',
    colletSpec: 'Hex 24mm (Traub A-25 Collet)',
    controllerType: 'Mechanical Cam',
    coolantType: 'NEAT_CUTTING_OIL',
    partingBladeWidthMm: 1.8,
    cycleTimeSeconds: 9.5,
    traubCamProfile: 'Turning Cam 38mm / 120°, Parting Cam 16mm / 90°',
    traubGearRatio: 'Spindle 32T / Cycle 48T',
    stations: [
      { station: 'Slide 1 (Front)', operation: 'Front Slide Form Turning & Step', holder: 'Dovetail Form Tool Holder', insert_spec: 'High Speed Steel Form Tool (Cobalt 8%)', grade: 'HSS-Co M42 Ground', notes: 'Forms outer step and 45° chamfer' },
      { station: 'Slide 2 (Vertical)', operation: 'Internal Threading G 1/2" BSPP', holder: 'Diehead Chaser Head 1/2"', insert_spec: 'Coventry Chaser 14 TPI BSPP', grade: 'HSS Coventry Set', notes: 'Verify with Thread Ring Gauge RG-G12-002' },
      { station: 'Slide 3 (Rear)', operation: 'Rear Slide Parting Off', holder: 'Traub Parting Tool Post', insert_spec: 'HSS Parting Blade 1.8mm', grade: 'HSS-Co Ground Blade', notes: 'Deburr corner before parting' }
    ]
  },
  {
    presetId: 'FORGING_PRESS_BILLET',
    name: 'Hot Brass Forging Press & Trimming Die',
    machineCategory: 'FORGING_PRESS',
    colletSpec: 'Split Gripper Jaw (Pneumatic)',
    controllerType: 'PLC Control',
    coolantType: 'AIR_BLAST',
    partingBladeWidthMm: 0,
    cycleTimeSeconds: 6.0,
    stations: [
      { station: 'Stage 1 (Heat)', operation: 'Induction Billet Heating 720°C', holder: 'Induction Coil Ø22mm', insert_spec: 'Infrared Pyrometer Sensor', grade: 'N/A', notes: 'Target temperature 700-740°C' },
      { station: 'Stage 2 (Forge)', operation: 'Closed Die Hot Forging', holder: 'Upper & Lower Die Bolster', insert_spec: 'H13 Hot Work Die Steel Tool', grade: 'H13 Nitrided 52 HRC', notes: 'Graphite water-based die lube' },
      { station: 'Stage 3 (Trim)', operation: 'Flash Trimming & Piercing', holder: 'Trimming Press Die Set', insert_spec: 'Punch & Die Set', grade: 'D2 Tool Steel 60 HRC', notes: 'Trim flash cleanly into scrap bin' }
    ]
  }
];

async function getRecipeList(pool, { factoryId, yearLabel, q = '', category = '', limit = 50, offset = 0 }) {
  const fid = Number(factoryId) || 1;
  const yl = yearLabel || '2026-27';
  const lim = Math.max(1, Math.min(100, Number(limit) || 50));
  const off = Math.max(0, Number(offset) || 0);

  const conditions = ['r.factory_id = $1'];
  const params = [fid];
  let pIdx = 2;

  if (category && category !== 'ALL') {
    conditions.push(`r.machine_category = $${pIdx++}`);
    params.push(category);
  }

  if (q && q.trim()) {
    conditions.push(`(r.recipe_code ILIKE $${pIdx} OR r.item_code ILIKE $${pIdx} OR r.item_name ILIKE $${pIdx} OR r.mach_name ILIKE $${pIdx} OR r.collet_spec ILIKE $${pIdx})`);
    params.push(`%${q.trim()}%`);
    pIdx++;
  }

  const whereSql = conditions.join(' AND ');
  const sql = `
    SELECT r.recipe_id, r.factory_id, r.year_label, r.recipe_code, r.item_code, r.item_name, r.drg_no,
           r.machine_category, r.mach_name, r.controller_type, r.collet_spec, r.bar_feeder_stop_mm,
           r.raw_material_grade, r.raw_bar_shape, r.raw_bar_size, r.cnc_program_no,
           r.cycle_time_seconds, r.setup_time_mins, r.spindle_rpm, r.cutting_feed, r.coolant_type,
           r.parting_blade_width_mm, r.traub_cam_profile, r.traub_gear_ratio,
           r.tooling_layout, r.qc_critical_dimensions, r.approved_by_setter,
           r.drawing_file_id, d.file_name AS drawing_file_name, d.mime_type AS drawing_mime_type, d.file_size AS drawing_file_size,
           r.created_at, r.updated_at
    FROM machine_setup_recipes r
    LEFT JOIN engineering_drawings d ON d.factory_id = r.factory_id AND d.drawing_id = r.drawing_file_id
    WHERE ${whereSql}
    ORDER BY r.recipe_id DESC
    LIMIT $${pIdx++} OFFSET $${pIdx++};
  `;
  params.push(lim, off);

  const res = await pool.query(sql, params);
  const rows = res.rows.map(r => {
    const metrics = computeCapacityMetrics(r.cycle_time_seconds);
    return {
      ...r,
      metrics
    };
  });

  return rows;
}

async function getRecipeById(pool, { factoryId, recipeId }) {
  const fid = Number(factoryId) || 1;
  const rid = Number(recipeId) || 0;

  const sql = `
    SELECT r.*,
           d.file_name AS drawing_file_name,
           d.mime_type AS drawing_mime_type,
           d.file_size AS drawing_file_size
    FROM machine_setup_recipes r
    LEFT JOIN engineering_drawings d ON d.factory_id = r.factory_id AND d.drawing_id = r.drawing_file_id
    WHERE r.factory_id = $1 AND r.recipe_id = $2
    LIMIT 1;
  `;
  const res = await pool.query(sql, [fid, rid]);
  if (res.rows.length === 0) return null;

  const row = res.rows[0];
  row.metrics = computeCapacityMetrics(row.cycle_time_seconds);
  return row;
}

async function resolveDrawingFileId(pool, factoryId, rawDrawingFileId) {
  const did = Number(rawDrawingFileId) || 0;
  if (!did) return null;
  const chk = await pool.query(
    'SELECT drawing_id FROM engineering_drawings WHERE factory_id = $1 AND drawing_id = $2 LIMIT 1',
    [factoryId, did]
  );
  if (!chk.rowCount) throw new Error('Attached drawing file not found for this factory.');
  return did;
}

async function saveRecipe(pool, { factoryId, yearLabel, recipeData }) {
  const fid = Number(factoryId) || 1;
  const yl = yearLabel || '2026-27';

  const recipeCode = optText(recipeData.recipe_code);
  const itemCode = optText(recipeData.item_code);
  const itemName = optText(recipeData.item_name);
  const machineCategory = optText(recipeData.machine_category) || 'CNC_TURNING';
  const machName = optText(recipeData.mach_name);
  const colletSpec = optText(recipeData.collet_spec);
  const cycleTimeRaw = optNum(recipeData.cycle_time_seconds);

  if (!recipeCode) throw new Error('Recipe Code is required');
  if (!itemCode) throw new Error('Item Code is required');
  if (!itemName) throw new Error('Component Name is required');
  if (!machName) throw new Error('Machine Name / ID is required');
  if (!colletSpec) throw new Error('Collet / Holding Spec is required');
  if (!cycleTimeRaw || cycleTimeRaw <= 0) throw new Error('Cycle Time (Seconds) must be greater than zero');
  const cycleTimeSeconds = Math.max(0.1, cycleTimeRaw);

  const drawingFileId = await resolveDrawingFileId(pool, fid, recipeData.drawing_file_id);

  const rawStations = Array.isArray(recipeData.tooling_layout)
    ? recipeData.tooling_layout
    : (typeof recipeData.tooling_layout === 'string' ? JSON.parse(recipeData.tooling_layout || '[]') : []);
  const toolingLayout = rawStations.filter(
    (s) => s && (optText(s.operation) || optText(s.holder) || optText(s.insert_spec) || optText(s.grade) || optText(s.notes))
  );

  const values = [
    recipeCode,
    itemCode,
    itemName,
    optText(recipeData.drg_no),
    machineCategory,
    machName,
    optText(recipeData.controller_type),
    colletSpec,
    optNum(recipeData.bar_feeder_stop_mm),
    optText(recipeData.raw_material_grade),
    optText(recipeData.raw_bar_shape),
    optText(recipeData.raw_bar_size),
    optText(recipeData.cnc_program_no),
    cycleTimeSeconds,
    optNum(recipeData.setup_time_mins),
    optNum(recipeData.spindle_rpm),
    optNum(recipeData.cutting_feed),
    optText(recipeData.coolant_type),
    optNum(recipeData.parting_blade_width_mm),
    optText(recipeData.traub_cam_profile),
    optText(recipeData.traub_gear_ratio),
    JSON.stringify(toolingLayout),
    optText(recipeData.qc_critical_dimensions),
    optText(recipeData.approved_by_setter),
    drawingFileId
  ];

  if (recipeData.recipe_id) {
    const rid = Number(recipeData.recipe_id);
    const prevQ = await pool.query(
      'SELECT drawing_file_id FROM machine_setup_recipes WHERE factory_id = $1 AND recipe_id = $2 LIMIT 1',
      [fid, rid]
    );
    const prevDrawingId = prevQ.rows[0]?.drawing_file_id || null;

    const sql = `
      UPDATE machine_setup_recipes
      SET recipe_code = $1, item_code = $2, item_name = $3, drg_no = $4,
          machine_category = $5, mach_name = $6, controller_type = $7,
          collet_spec = $8, bar_feeder_stop_mm = $9, raw_material_grade = $10,
          raw_bar_shape = $11, raw_bar_size = $12, cnc_program_no = $13,
          cycle_time_seconds = $14, setup_time_mins = $15, spindle_rpm = $16,
          cutting_feed = $17, coolant_type = $18, parting_blade_width_mm = $19,
          traub_cam_profile = $20, traub_gear_ratio = $21, tooling_layout = $22,
          qc_critical_dimensions = $23, approved_by_setter = $24, drawing_file_id = $25,
          updated_at = CURRENT_TIMESTAMP
      WHERE factory_id = $26 AND recipe_id = $27
      RETURNING *;
    `;
    const res = await pool.query(sql, [...values, fid, rid]);
    if (!res.rowCount) throw new Error('Recipe not found.');
    if (prevDrawingId && prevDrawingId !== drawingFileId) {
      await deleteDrawingIfUnreferenced(pool, { factoryId: fid, drawingId: prevDrawingId });
    }
    return await getRecipeById(pool, { factoryId: fid, recipeId: res.rows[0].recipe_id });
  } else {
    const sql = `
      INSERT INTO machine_setup_recipes (
        factory_id, year_label, recipe_code, item_code, item_name, drg_no,
        machine_category, mach_name, controller_type, collet_spec, bar_feeder_stop_mm,
        raw_material_grade, raw_bar_shape, raw_bar_size, cnc_program_no,
        cycle_time_seconds, setup_time_mins, spindle_rpm, cutting_feed, coolant_type,
        parting_blade_width_mm, traub_cam_profile, traub_gear_ratio, tooling_layout,
        qc_critical_dimensions, approved_by_setter, drawing_file_id
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
        $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27
      )
      RETURNING *;
    `;
    const res = await pool.query(sql, [fid, yl, ...values]);
    return await getRecipeById(pool, { factoryId: fid, recipeId: res.rows[0].recipe_id });
  }
}

async function deleteRecipe(pool, { factoryId, recipeId }) {
  const fid = Number(factoryId) || 1;
  const rid = Number(recipeId) || 0;
  const prevQ = await pool.query(
    'SELECT drawing_file_id FROM machine_setup_recipes WHERE factory_id = $1 AND recipe_id = $2 LIMIT 1',
    [fid, rid]
  );
  const prevDrawingId = prevQ.rows[0]?.drawing_file_id || null;
  await pool.query('DELETE FROM machine_setup_recipes WHERE factory_id = $1 AND recipe_id = $2', [fid, rid]);
  if (prevDrawingId) {
    await deleteDrawingIfUnreferenced(pool, { factoryId: fid, drawingId: prevDrawingId });
  }
  return { success: true };
}

async function generateSetupSheetHtml(recipe, company, drawing = null) {
  const comp = (company && company.name)
    ? company
    : {
        name: (company && (company.comp_name || company.name)) || 'Tamba ERP Operating Unit',
        addressLines: printKit.parsePrintHead((company && (company.address || company.addr)) || '').addressLines
      };
  const metrics = computeCapacityMetrics(recipe.cycle_time_seconds);

  const qrDataUrl = await QRCode.toDataURL(
    `TAMBA-SETUP:${recipe.recipe_code || ''}|PART:${recipe.item_code || ''}|REV:${recipe.drg_no || '-'}|MACH:${recipe.mach_name || ''}`,
    { width: 92, margin: 1 }
  );

  const stations = Array.isArray(recipe.tooling_layout)
    ? recipe.tooling_layout
    : (typeof recipe.tooling_layout === 'string' ? JSON.parse(recipe.tooling_layout || '[]') : []);

  const stationRows = stations.length > 0 ? stations.map((st, idx) => `
    <tr>
      <td style="font-weight:800;font-family:Consolas,monospace;color:#0f172a;text-align:center;background:#f8fafc;">${escapeHtml(st.station || `T0${idx + 1}`)}</td>
      <td style="font-weight:700;color:#0f172a;">${escapeHtml(st.operation || '-')}</td>
      <td style="font-family:Consolas,monospace;">${escapeHtml(st.holder || '-')}</td>
      <td style="font-family:Consolas,monospace;font-weight:700;color:#0f4f42;">${escapeHtml(st.insert_spec || '-')}</td>
      <td style="font-size:9.5px;color:#475569;">${escapeHtml(st.grade || '-')}</td>
      <td style="font-size:9.5px;color:#64748b;">${escapeHtml(st.notes || '-')}</td>
    </tr>
  `).join('') : `<tr><td colspan="6" style="padding:10px;text-align:center;color:#64748b;">No tooling stations specified</td></tr>`;

  const barSpec = [recipe.raw_bar_shape, recipe.raw_bar_size].filter(Boolean).join(' · ') || '-';
  const coolantLabel = recipe.coolant_type ? String(recipe.coolant_type).replace(/_/g, ' ') : '-';
  const catLabel = recipe.machine_category ? String(recipe.machine_category).replace(/_/g, ' ') : 'CNC TURNING';

  let drawingSectionHtml = '';
  if (drawing && drawing.file_data && String(drawing.mime_type || '').startsWith('image/')) {
    const imgSrc = `data:${drawing.mime_type};base64,${Buffer.from(drawing.file_data).toString('base64')}`;
    drawingSectionHtml = `
      <div class="doc-card doc-avoid-break" style="text-align:center;margin-bottom:10px;">
        <div class="doc-card-label" style="text-align:left;">Engineering Drawing Reference (${escapeHtml(drawing.file_name || '')})</div>
        <img src="${imgSrc}" alt="Engineering Drawing" style="max-width:100%;max-height:260px;object-fit:contain;display:block;margin:6px auto 0;">
      </div>
    `;
  } else if (recipe.drawing_file_name) {
    drawingSectionHtml = `
      <div class="doc-card doc-card--tinted" style="font-size:10px;margin-bottom:10px;">
        <strong>Attached Engineering Drawing:</strong> ${escapeHtml(recipe.drawing_file_name)} (${escapeHtml(recipe.drawing_mime_type || 'PDF')})
      </div>
    `;
  }

  const extraCss = `
    .setup-bench-bar {
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-left: 3px solid #0f4f42;
      border-radius: 6px;
      padding: 8px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
      gap: 10px;
    }
    .setup-sec-head {
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #0f4f42;
      margin: 10px 0 4px;
    }
  `;

  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(comp, {
        kicker: 'REPEAT ORDER MASTER',
        title: 'MACHINE SETUP RECIPE',
        subtitle: `${recipe.recipe_code} · ${catLabel}`
      })}

      <div class="doc-meta-grid">
        <div class="doc-card doc-card--tinted">
          <div class="doc-card-label">Component &amp; Raw Material Spec</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Recipe Code', recipe.recipe_code, true],
              ['Component', `${recipe.item_code || ''} - ${recipe.item_name || ''}`, true],
              ['Drawing Rev #', recipe.drg_no || '-'],
              ['Material Grade', recipe.raw_material_grade || '-'],
              ['Bar Profile & Size', barSpec]
            ])}
          </table>
        </div>
        <div class="doc-card">
          <div class="doc-card-label">Machine &amp; Controller Parameters</div>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
            <table class="doc-kv-table" style="flex:1;">
              ${printKit.renderKvRows([
                ['Machine ID / Model', recipe.mach_name || '-', true],
                ['CNC Controller', recipe.controller_type || '-'],
                ['CNC Program #', recipe.cnc_program_no || '-', true],
                ['Collet / Holding', recipe.collet_spec || '-'],
                ['Coolant / Kerf', `${coolantLabel}${recipe.parting_blade_width_mm != null ? ` · Kerf ${recipe.parting_blade_width_mm} mm` : ''}`],
                ['Bar Stopper', recipe.bar_feeder_stop_mm != null ? `${recipe.bar_feeder_stop_mm} mm` : ''],
                ['Traub Cam / Gear', recipe.machine_category === 'TRAUB_AUTOMAT' ? `${recipe.traub_cam_profile || '-'} (${recipe.traub_gear_ratio || '-'})` : '']
              ])}
            </table>
            <img src="${qrDataUrl}" alt="Recipe QR" style="width:76px;height:76px;border:1px solid #cbd5e1;border-radius:4px;padding:2px;background:#fff;">
          </div>
        </div>
      </div>

      <div class="setup-bench-bar doc-avoid-break">
        <span style="font-weight:800;font-size:10px;color:#0f4f42;text-transform:uppercase;">Production Benchmark (90% OEE)</span>
        <span style="font-family:Consolas,monospace;font-size:10.5px;font-weight:800;color:#166534;">
          Cycle: ${escapeHtml(recipe.cycle_time_seconds)}s · Gross: ${metrics.grossPerHour} pcs/hr · Shift (8h): ${metrics.shiftTarget.toLocaleString()} pcs · Daily (24h): ${metrics.dailyTarget.toLocaleString()} pcs
        </span>
      </div>

      ${drawingSectionHtml}

      <div class="setup-sec-head">Tooling Station &amp; Insert Specifications Layout</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th style="width:10%;text-align:center;">Station</th>
            <th style="width:20%;">Operation Description</th>
            <th style="width:18%;">Tool Holder / Bar</th>
            <th style="width:20%;">Insert / Tool Spec</th>
            <th style="width:16%;">Carbide Grade</th>
            <th style="width:16%;">Cutting Notes</th>
          </tr>
        </thead>
        <tbody>${stationRows}</tbody>
      </table>

      <div class="doc-card doc-card--tinted doc-avoid-break" style="margin-top:8px;">
        <div class="doc-card-label">Quality &amp; Critical Metrology Checkpoints (First-Piece Approval)</div>
        <div style="font-size:10px;color:#334155;">
          ${escapeHtml(recipe.qc_critical_dimensions || 'All critical dimensions per drawing revision. Verify threads with calibrated Go/No-Go plug and ring gauges.')}
        </div>
      </div>

      ${printKit.renderSignatures(comp, {
        leftLabel: `Tool Room Setter Approval (${recipe.approved_by_setter || 'Master Setter'})`,
        middleLabel: 'Machine Operator / Machinist',
        rightLabel: 'QA Inspector First-Piece Signoff',
        footerNote: `Setup Recipe ${recipe.recipe_code} — Repeat Order Standard`
      })}
    </div>
  `;

  return printKit.wrapStandaloneHtml({
    title: `Machine Setup Recipe Sheet - ${recipe.recipe_code}`,
    bodyHtml,
    size: 'A4',
    orientation: 'portrait',
    margin: '10mm 11mm',
    extraCss
  });
}

module.exports = {
  computeCapacityMetrics,
  TOOLING_PRESETS,
  getRecipeList,
  getRecipeById,
  saveRecipe,
  deleteRecipe,
  generateSetupSheetHtml
};
