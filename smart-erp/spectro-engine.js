/**
 * SMART ERP - Spectrometer Chemical Composition & RoHS / REACH MTC 3.1 Engine
 * Generates EN 10204 Type 3.1 Mill Test Certificates (MTC) with Optical Emission Spectrometer (OES)
 * laboratory chemical analysis, alloy grade tolerance bounds, and statutory RoHS Exemption 6(c) statements.
 */

const { generateQrCodeSvg, generateCode128Svg } = require('./barcode-engine');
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
 * Standard Industry Brass Alloy Specifications & Chemical Limits
 */
const ALLOY_PRESETS = {
  'IS 319 Gr 1': {
    alloyName: 'Free Cutting Brass (IS 319:1989 Grade 1)',
    standardCode: 'IS 319:1989 Gr. 1',
    description: 'High-speed machining brass for precision turned components, screws, pins, and valve spindles.',
    rohsExemption: 'Exemption 6(c) - Copper alloy containing up to 4.0% lead by weight',
    elements: {
      cu: { min: 56.0, max: 59.0, default: 58.20, name: 'Copper (Cu)' },
      pb: { min: 2.0, max: 3.5, default: 2.30, name: 'Lead (Pb)' },
      fe: { min: 0.0, max: 0.35, default: 0.20, name: 'Iron (Fe)' },
      sn: { min: 0.0, max: 0.30, default: 0.10, name: 'Tin (Sn)' },
      ni: { min: 0.0, max: 0.30, default: 0.05, name: 'Nickel (Ni)' },
      al: { min: 0.0, max: 0.05, default: 0.01, name: 'Aluminium (Al)' },
      total_imp: { min: 0.0, max: 0.70, default: 0.40, name: 'Total Impurities' },
      zn: { min: 38.0, max: 42.0, default: 39.14, name: 'Zinc (Zn - Remainder)' }
    },
    mechanical: {
      tensile_mpa: { min: 370, default: 440 },
      elongation_pct: { min: 12, default: 18.0 },
      hardness: { min: 110, default: '125 BHN' }
    }
  },
  'IS 319 Gr 2': {
    alloyName: 'Forging / Bending Brass (IS 319 Grade 2)',
    standardCode: 'IS 319:1989 Gr. 2',
    description: 'Medium leaded brass with high ductility for cold heading, staking, and pipe fittings.',
    rohsExemption: 'Exemption 6(c) - Copper alloy containing up to 4.0% lead by weight',
    elements: {
      cu: { min: 60.0, max: 63.0, default: 61.40, name: 'Copper (Cu)' },
      pb: { min: 0.5, max: 1.5, default: 1.10, name: 'Lead (Pb)' },
      fe: { min: 0.0, max: 0.15, default: 0.08, name: 'Iron (Fe)' },
      sn: { min: 0.0, max: 0.20, default: 0.05, name: 'Tin (Sn)' },
      ni: { min: 0.0, max: 0.20, default: 0.05, name: 'Nickel (Ni)' },
      al: { min: 0.0, max: 0.05, default: 0.01, name: 'Aluminium (Al)' },
      total_imp: { min: 0.0, max: 0.50, default: 0.25, name: 'Total Impurities' },
      zn: { min: 35.0, max: 39.0, default: 37.06, name: 'Zinc (Zn - Remainder)' }
    },
    mechanical: {
      tensile_mpa: { min: 350, default: 410 },
      elongation_pct: { min: 15, default: 22.0 },
      hardness: { min: 95, default: '110 BHN' }
    }
  },
  'CW614N': {
    alloyName: 'European Free Machining Brass (CW614N / CuZn39Pb3)',
    standardCode: 'EN 12164 / CW614N',
    description: 'European standard free cutting brass for high-volume automated CNC lathe turning.',
    rohsExemption: 'Exemption 6(c) - Copper alloy containing up to 4.0% lead by weight',
    elements: {
      cu: { min: 57.0, max: 59.0, default: 58.10, name: 'Copper (Cu)' },
      pb: { min: 2.5, max: 3.5, default: 2.85, name: 'Lead (Pb)' },
      fe: { min: 0.0, max: 0.30, default: 0.18, name: 'Iron (Fe)' },
      sn: { min: 0.0, max: 0.30, default: 0.12, name: 'Tin (Sn)' },
      ni: { min: 0.0, max: 0.30, default: 0.08, name: 'Nickel (Ni)' },
      al: { min: 0.0, max: 0.05, default: 0.02, name: 'Aluminium (Al)' },
      total_imp: { min: 0.0, max: 0.20, default: 0.15, name: 'Total Impurities' },
      zn: { min: 37.0, max: 40.0, default: 38.50, name: 'Zinc (Zn - Remainder)' }
    },
    mechanical: {
      tensile_mpa: { min: 430, default: 475 },
      elongation_pct: { min: 10, default: 15.0 },
      hardness: { min: 110, default: '135 BHN' }
    }
  },
  'CW617N': {
    alloyName: 'Stamping & Valve Body Brass (CW617N / CuZn40Pb2)',
    standardCode: 'EN 12165 / CW617N',
    description: 'Special alloy for hot forging and machining of ball valves, gas regulators, and water meters.',
    rohsExemption: 'Exemption 6(c) - Copper alloy containing up to 4.0% lead by weight',
    elements: {
      cu: { min: 57.0, max: 59.0, default: 58.00, name: 'Copper (Cu)' },
      pb: { min: 1.6, max: 2.5, default: 1.95, name: 'Lead (Pb)' },
      fe: { min: 0.0, max: 0.30, default: 0.15, name: 'Iron (Fe)' },
      sn: { min: 0.0, max: 0.30, default: 0.10, name: 'Tin (Sn)' },
      ni: { min: 0.0, max: 0.30, default: 0.05, name: 'Nickel (Ni)' },
      al: { min: 0.0, max: 0.05, default: 0.02, name: 'Aluminium (Al)' },
      total_imp: { min: 0.0, max: 0.20, default: 0.12, name: 'Total Impurities' },
      zn: { min: 38.0, max: 41.0, default: 39.61, name: 'Zinc (Zn - Remainder)' }
    },
    mechanical: {
      tensile_mpa: { min: 410, default: 460 },
      elongation_pct: { min: 12, default: 19.0 },
      hardness: { min: 105, default: '128 BHN' }
    }
  },
  'CW602N / DZR': {
    alloyName: 'Dezincification Resistant Brass (DZR / CW602N / CuZn36Pb2As)',
    standardCode: 'EN 12164 / CW602N',
    description: 'Arsenical brass designed to resist selective zinc leaching in corrosive hot water circuits.',
    rohsExemption: 'Exemption 6(c) - Copper alloy containing up to 4.0% lead by weight',
    elements: {
      cu: { min: 61.0, max: 63.0, default: 62.10, name: 'Copper (Cu)' },
      pb: { min: 1.7, max: 2.8, default: 2.10, name: 'Lead (Pb)' },
      as: { min: 0.02, max: 0.15, default: 0.07, name: 'Arsenic (As)' },
      fe: { min: 0.0, max: 0.10, default: 0.05, name: 'Iron (Fe)' },
      sn: { min: 0.0, max: 0.10, default: 0.04, name: 'Tin (Sn)' },
      ni: { min: 0.0, max: 0.30, default: 0.05, name: 'Nickel (Ni)' },
      al: { min: 0.0, max: 0.05, default: 0.02, name: 'Aluminium (Al)' },
      total_imp: { min: 0.0, max: 0.20, default: 0.10, name: 'Total Impurities' },
      zn: { min: 34.0, max: 37.0, default: 35.47, name: 'Zinc (Zn - Remainder)' }
    },
    mechanical: {
      tensile_mpa: { min: 380, default: 425 },
      elongation_pct: { min: 15, default: 20.0 },
      hardness: { min: 95, default: '115 BHN' }
    }
  },
  'Lead-Free Brass': {
    alloyName: 'Lead-Free Eco Brass (US NSF/ANSI 61 Drinking Water)',
    standardCode: 'ASTM B927 / C69300',
    description: 'Ultra-low lead silicon brass meeting stringent US & EU drinking water regulations.',
    rohsExemption: '100% Lead-Free (Pb < 0.1%) - Fully compliant without RoHS exemptions',
    elements: {
      cu: { min: 60.0, max: 64.0, default: 62.20, name: 'Copper (Cu)' },
      pb: { min: 0.0, max: 0.09, default: 0.04, name: 'Lead (Pb)' },
      si: { min: 2.7, max: 3.4, default: 3.05, name: 'Silicon (Si)' },
      fe: { min: 0.0, max: 0.20, default: 0.08, name: 'Iron (Fe)' },
      sn: { min: 0.0, max: 0.20, default: 0.05, name: 'Tin (Sn)' },
      ni: { min: 0.0, max: 0.20, default: 0.05, name: 'Nickel (Ni)' },
      total_imp: { min: 0.0, max: 0.30, default: 0.15, name: 'Total Impurities' },
      zn: { min: 31.0, max: 36.0, default: 34.38, name: 'Zinc (Zn - Remainder)' }
    },
    mechanical: {
      tensile_mpa: { min: 460, default: 520 },
      elongation_pct: { min: 10, default: 14.0 },
      hardness: { min: 130, default: '155 BHN' }
    }
  },
  'Naval Brass': {
    alloyName: 'Naval Brass / Marine Grade (IS 291 / C46400)',
    standardCode: 'IS 291 / ASTM B21 C46400',
    description: 'Tin-alloyed brass providing superior resistance to saltwater impingement and marine corrosion.',
    rohsExemption: 'Exemption 6(c) - Copper alloy containing up to 4.0% lead by weight',
    elements: {
      cu: { min: 59.0, max: 62.0, default: 60.50, name: 'Copper (Cu)' },
      sn: { min: 0.5, max: 1.0, default: 0.75, name: 'Tin (Sn)' },
      pb: { min: 0.0, max: 0.20, default: 0.10, name: 'Lead (Pb)' },
      fe: { min: 0.0, max: 0.10, default: 0.05, name: 'Iron (Fe)' },
      total_imp: { min: 0.0, max: 0.25, default: 0.12, name: 'Total Impurities' },
      zn: { min: 36.0, max: 40.0, default: 38.48, name: 'Zinc (Zn - Remainder)' }
    },
    mechanical: {
      tensile_mpa: { min: 420, default: 470 },
      elongation_pct: { min: 18, default: 25.0 },
      hardness: { min: 100, default: '120 BHN' }
    }
  }
};

/**
 * List analyzed heats
 */
async function getSpectroList(pool, { factoryId, yearLabel, q = '', limit = 50, offset = 0 }) {
  const params = [factoryId, yearLabel];
  let sql = `
    SELECT s.*
    FROM spectro_heat_analysis s
    WHERE s.factory_id = $1 AND s.year_label = $2
  `;

  if (q && q.trim()) {
    params.push(`%${q.trim()}%`);
    const pIdx = params.length;
    sql += ` AND (
      s.heat_no ILIKE $${pIdx}
      OR s.batch_no ILIKE $${pIdx}
      OR s.alloy_grade ILIKE $${pIdx}
      OR s.tested_by ILIKE $${pIdx}
    )`;
  }

  sql += ` ORDER BY s.analysis_id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Math.min(100, Math.max(1, Number(limit) || 50)));
  params.push(Math.max(0, Number(offset) || 0));

  const res = await pool.query(sql, params);
  return res.rows;
}

/**
 * Fetch a single Heat Spectro Analysis
 * If not in table, checks if heat exists in purchases/dispatches and returns a preset draft
 */
async function getSpectroByHeatNo(pool, { factoryId, yearLabel, heatNo, analysisId }) {
  const cleanHeat = String(heatNo || '').trim();
  const aId = Number(analysisId || 0);
  if (!cleanHeat && !aId) return null;

  let res;
  if (aId > 0) {
    res = await pool.query(
      `SELECT * FROM spectro_heat_analysis
       WHERE factory_id = $1 AND year_label = $2 AND analysis_id = $3
       LIMIT 1`,
      [factoryId, yearLabel, aId]
    );
  } else {
    res = await pool.query(
      `SELECT * FROM spectro_heat_analysis
       WHERE factory_id = $1 AND year_label = $2 AND LOWER(heat_no) = LOWER($3)
       LIMIT 1`,
      [factoryId, yearLabel, cleanHeat]
    );
  }

  if (res.rowCount > 0) {
    return res.rows[0];
  }

  // Not yet recorded: an empty draft for the form (no readings are filled in; it can't be printed)
  return {
    heat_no: cleanHeat,
    alloy_grade: 'IS 319 Gr 1',
    qa_status: 'PENDING_REVIEW',
    rohs_compliant: false,
    reach_compliant: false,
    is_draft: true
  };
}

const READING_COLUMNS = { cu: 'cu_pct', pb: 'pb_pct', fe: 'fe_pct', sn: 'sn_pct', ni: 'ni_pct', al: 'al_pct', mn: 'mn_pct',
  as: 'as_pct', si: 'si_pct', total_imp: 'total_imp_pct', zn: 'zn_pct' };
const QA_STATUSES = ['PASSED', 'REJECTED', 'PENDING_REVIEW'];

function readingValue(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = parseFloat(String(v)); // hardness is text like "125 BHN"
  return Number.isFinite(n) ? n : null;
}

/**
 * Compare recorded readings with the alloy grade's limits. Nothing is assumed: a blank reading is NOT TESTED.
 * Required for PASSED: every element with limits for the grade, plus tensile, elongation and hardness.
 */
function evaluateAnalysis(a) {
  const preset = ALLOY_PRESETS[a.alloy_grade];
  if (!preset) return { preset: null, chem: [], mech: [], missing: [], out: [] };
  const state = (v, min, max) => (v === null ? 'NOT TESTED'
    : ((min !== undefined && v < min) || (max !== undefined && v > max)) ? 'OUT OF LIMIT' : 'CONFORMS');
  const chem = Object.entries(preset.elements).map(([key, lim]) => {
    const value = readingValue(a[READING_COLUMNS[key]]);
    return { key, name: lim.name, sym: lim.name.match(/\(([^)]+)\)/)?.[1]?.split(' ')[0] || (key === 'total_imp' ? 'Total Imp.' : key), value, min: lim.min, max: lim.max, state: state(value, lim.min, lim.max) };
  });
  const m = preset.mechanical;
  const mech = [
    { key: 'tensile', name: 'Tensile Strength (Rm)', unit: 'MPa', value: readingValue(a.tensile_strength_mpa), shown: a.tensile_strength_mpa, min: m.tensile_mpa.min },
    { key: 'elongation', name: 'Elongation (A50mm)', unit: '%', value: readingValue(a.elongation_pct), shown: a.elongation_pct, min: m.elongation_pct.min },
    { key: 'hardness', name: 'Hardness (Brinell / Rockwell)', unit: 'BHN', value: readingValue(a.hardness_val), shown: a.hardness_val, min: m.hardness.min }
  ].map((r) => ({ ...r, state: state(r.value, r.min, undefined) }));
  const all = [...chem, ...mech];
  return {
    preset, chem, mech,
    missing: all.filter((r) => r.state === 'NOT TESTED').map((r) => r.name),
    out: all.filter((r) => r.state === 'OUT OF LIMIT').map((r) => r.name)
  };
}

function badInput(message) {
  const e = new Error(message);
  e.status = 400;
  return e;
}

/**
 * Save or Update Spectrometer Chemical Analysis
 */
async function saveSpectroAnalysis(pool, { factoryId, yearLabel, data }) {
  const heatNo = String(data.heat_no || '').trim().toUpperCase();
  if (!heatNo) throw badInput('Heat Number is required.');

  const grade = String(data.alloy_grade || '').trim();
  if (!ALLOY_PRESETS[grade]) throw badInput('Choose the alloy grade.');

  // Only what the lab entered: a blank reading stays blank (NULL), never a typical value.
  const r = {};
  for (const col of Object.values(READING_COLUMNS)) {
    const raw = data[col];
    if (raw === null || raw === undefined || String(raw).trim() === '') { r[col] = null; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw badInput(`${col.replace('_pct', '').toUpperCase()} must be a percentage between 0 and 100.`);
    r[col] = n;
  }
  const tensile = readingValue(data.tensile_strength_mpa);
  const elongation = readingValue(data.elongation_pct);
  const hardness = String(data.hardness_val || '').trim() || null;
  const qaStatus = QA_STATUSES.includes(data.qa_status) ? data.qa_status : 'PENDING_REVIEW';
  if (qaStatus === 'PASSED') {
    const ev = evaluateAnalysis({ ...data, ...r, alloy_grade: grade, tensile_strength_mpa: tensile, elongation_pct: elongation, hardness_val: hardness });
    const problems = [
      ev.missing.length ? `not tested: ${ev.missing.join(', ')}` : '',
      ev.out.length ? `outside the ${grade} limits: ${ev.out.join(', ')}` : ''
    ].filter(Boolean);
    if (problems.length) throw badInput(`Can't mark PASSED - ${problems.join('; ')}.`);
  }
  const { cu_pct: cu, zn_pct: zn, pb_pct: pb, fe_pct: fe, sn_pct: sn, ni_pct: ni, al_pct: al, mn_pct: mn, as_pct: asVal, si_pct: siVal, total_imp_pct: totalImp } = r;

  const res = await pool.query(
    `INSERT INTO spectro_heat_analysis (
       factory_id, year_label, heat_no, batch_no, alloy_grade, sample_date,
       tested_by, lab_equipment, cu_pct, zn_pct, pb_pct, fe_pct, sn_pct,
       ni_pct, al_pct, mn_pct, as_pct, si_pct, total_imp_pct,
       tensile_strength_mpa, elongation_pct, hardness_val,
       rohs_compliant, rohs_exemption, reach_compliant, qa_status, remarks,
       updated_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
       $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, NOW()
     )
     ON CONFLICT (factory_id, year_label, heat_no) DO UPDATE SET
       batch_no = EXCLUDED.batch_no,
       alloy_grade = EXCLUDED.alloy_grade,
       sample_date = EXCLUDED.sample_date,
       tested_by = EXCLUDED.tested_by,
       lab_equipment = EXCLUDED.lab_equipment,
       cu_pct = EXCLUDED.cu_pct,
       zn_pct = EXCLUDED.zn_pct,
       pb_pct = EXCLUDED.pb_pct,
       fe_pct = EXCLUDED.fe_pct,
       sn_pct = EXCLUDED.sn_pct,
       ni_pct = EXCLUDED.ni_pct,
       al_pct = EXCLUDED.al_pct,
       mn_pct = EXCLUDED.mn_pct,
       as_pct = EXCLUDED.as_pct,
       si_pct = EXCLUDED.si_pct,
       total_imp_pct = EXCLUDED.total_imp_pct,
       tensile_strength_mpa = EXCLUDED.tensile_strength_mpa,
       elongation_pct = EXCLUDED.elongation_pct,
       hardness_val = EXCLUDED.hardness_val,
       rohs_compliant = EXCLUDED.rohs_compliant,
       rohs_exemption = EXCLUDED.rohs_exemption,
       reach_compliant = EXCLUDED.reach_compliant,
       qa_status = EXCLUDED.qa_status,
       remarks = EXCLUDED.remarks,
       updated_at = NOW()
     RETURNING *`,
    [
      factoryId, yearLabel, heatNo, data.batch_no || null, grade,
      data.sample_date || new Date(), String(data.tested_by || '').trim() || null, String(data.lab_equipment || '').trim() || null,
      cu, zn, pb, fe, sn, ni, al, mn, asVal, siVal, totalImp,
      tensile, elongation, hardness,
      data.rohs_compliant === true, String(data.rohs_exemption || '').trim() || null,
      data.reach_compliant === true, qaStatus, data.remarks || null
    ]
  );

  return res.rows[0];
}

/**
 * Render Laboratory-Grade EN 10204 Type 3.1 Mill Test Certificate (MTC)
 */
async function renderMtcPrintHtml({ analysis, companyInfo = {}, dispatchInfo = {}, origin = '' }) {
  const comp = companyInfo && companyInfo.name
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

  const grade = analysis.alloy_grade || '';
  const ev = evaluateAnalysis(analysis);
  const preset = ev.preset || { alloyName: grade || '-', standardCode: '-' };
  const status = analysis.qa_status || 'PENDING_REVIEW';
  const statusColor = status === 'PASSED' ? '#166534' : status === 'REJECTED' ? '#b91c1c' : '#b45309';
  const pill = (st) => `<span class="${st === 'CONFORMS' ? 'mtc-ok-pill' : st === 'OUT OF LIMIT' ? 'mtc-bad-pill' : 'mtc-na-pill'}">${st}</span>`;
  const limitText = (min, max, unit) => (max === undefined ? `Min ${min} ${unit}` : min ? `${min}${unit} - ${max}${unit}` : `Max ${max}${unit}`);

  const qrPayload = JSON.stringify({
    cert: 'EN10204-3.1',
    heat: analysis.heat_no,
    grade: analysis.alloy_grade,
    status,
    url: `${origin}/api/print?type=mtc&heat_no=${encodeURIComponent(analysis.heat_no)}`
  });
  const qrSvg = await generateQrCodeSvg(qrPayload, { width: 84, margin: 1 });

  const certId = `MTC-${analysis.heat_no}`;
  const barcodeSvg = generateCode128Svg(certId, { height: 30, moduleWidth: 1.3, fontSize: 9 });

  const chemHtml = ev.chem.map((r) => `
    <tr>
      <td style="font-weight:600;">${escapeHtml(r.name)}</td>
      <td style="text-align:center;font-weight:700;font-family:Consolas,monospace;">${escapeHtml(r.sym)}</td>
      <td style="text-align:center;color:#475569;">${escapeHtml(limitText(r.min, r.max, '%'))}</td>
      <td class="doc-num" style="font-weight:700;color:#0f4f42;">${r.value === null ? '-' : r.value.toFixed(2) + '%'}</td>
      <td style="text-align:center;font-size:9.5px;color:#475569;">OES (ASTM E478)</td>
      <td style="text-align:center;">${pill(r.state)}</td>
    </tr>
  `).join('');
  const mechHtml = ev.mech.map((r) => `
    <tr>
      <td style="font-weight:600;">${escapeHtml(r.name)}</td>
      <td style="text-align:center;">${escapeHtml(limitText(r.min, undefined, r.unit))}</td>
      <td class="doc-num" style="font-weight:700;color:#0f4f42;">${r.value === null ? '-' : escapeHtml(r.key === 'hardness' ? r.shown : `${r.value} ${r.unit}`)}</td>
      <td style="text-align:center;font-size:9.5px;">${r.key === 'hardness' ? 'ASTM E10 / IS 1500' : 'ASTM E8 / IS 1608'}</td>
      <td style="text-align:center;">${pill(r.state)}</td>
    </tr>
  `).join('');
  const declarations = [
    analysis.rohs_compliant ? `<div><strong>RoHS 3:</strong> Complies with Directive 2011/65/EU and amendment (EU) 2015/863.${analysis.rohs_exemption ? ' ' + escapeHtml(analysis.rohs_exemption) + '.' : ''}</div>` : '',
    analysis.reach_compliant ? '<div style="margin-top:2px;"><strong>REACH (EC 1907/2006):</strong> None of the 240 Substances of Very High Concern (SVHC) exceed 0.1% w/w.</div>' : ''
  ].filter(Boolean).join('');

  const extraCss = `
    .mtc-verify-bar {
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
    .mtc-sec-head {
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #0f4f42;
      margin: 10px 0 4px;
    }
    .mtc-ok-pill {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 8.5px;
      font-weight: 700;
      background: #dcfce7;
      color: #166534;
    }
    .mtc-bad-pill { display: inline-block; padding: 1px 6px; border-radius: 999px; font-size: 8.5px; font-weight: 700; background: #fee2e2; color: #b91c1c; }
    .mtc-na-pill { display: inline-block; padding: 1px 6px; border-radius: 999px; font-size: 8.5px; font-weight: 700; background: #f1f5f9; color: #475569; }
    .mtc-compliance {
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-left: 3px solid #0f4f42;
      border-radius: 4px;
      padding: 8px 10px;
      margin-top: 10px;
      font-size: 9.5px;
      color: #166534;
    }
  `;

  const bodyHtml = `
    <div class="doc-sheet">
      ${printKit.renderMasthead(comp, {
        kicker: 'EN 10204 TYPE 3.1 INSPECTION CERTIFICATE',
        title: 'MILL TEST CERTIFICATE',
        subtitle: `MTC-${analysis.heat_no} · ${formatDate(analysis.sample_date)}`
      })}

      <div class="mtc-verify-bar doc-avoid-break">
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="background:#fff;border:1px solid #e2e8f0;padding:3px;border-radius:4px;">${qrSvg}</div>
          <div>
            <div style="font-size:9px;font-weight:700;text-transform:uppercase;color:#64748b;">Heat Verification &amp; QA Status</div>
            <div style="font-size:13px;font-weight:800;color:#0f4f42;font-family:Consolas,monospace;">HEAT #${escapeHtml(analysis.heat_no)}</div>
            <div style="font-size:9.5px;color:${statusColor};font-weight:700;">
              QA STATUS: ${escapeHtml(status.replace('_', ' '))}
            </div>
          </div>
        </div>
        <div style="text-align:right;">
          ${barcodeSvg}
          <div style="font-size:9px;color:#475569;margin-top:2px;">CERT ID: MTC-${escapeHtml(analysis.heat_no)}</div>
        </div>
      </div>

      <div class="doc-meta-grid">
        <div class="doc-card doc-card--tinted">
          <div class="doc-card-label">Alloy &amp; Melt Reference</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Material / Alloy Grade', preset.alloyName, true],
              ['Standard Specification', preset.standardCode],
              ['Production Batch / Lot', analysis.batch_no || '-'],
              ['Testing Equipment', analysis.lab_equipment || '-']
            ])}
          </table>
        </div>
        <div class="doc-card">
          <div class="doc-card-label">Customer &amp; Dispatch Traceability</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Customer / Buyer', dispatchInfo.custName || '-'],
              ['PO Reference', dispatchInfo.poNo || '-'],
              ['Dispatch DC / Invoice', dispatchInfo.invNo || dispatchInfo.dcNo || '-', true],
              ['Sample / Test Date', formatDate(analysis.sample_date)]
            ])}
          </table>
        </div>
      </div>

      <div class="mtc-sec-head">1. Chemical Composition Analysis (Optical Emission Spectrometry - OES)</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th>Element Name</th>
            <th style="width:68px;text-align:center;">Symbol</th>
            <th style="width:135px;text-align:center;">Specified Limit</th>
            <th class="doc-num" style="width:95px;">Actual (%)</th>
            <th style="width:105px;text-align:center;">Test Method</th>
            <th style="width:82px;text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>${chemHtml}</tbody>
      </table>

      <div class="mtc-sec-head">2. Mechanical &amp; Physical Test Properties</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th>Test Parameter</th>
            <th style="width:135px;text-align:center;">Specified Min</th>
            <th class="doc-num" style="width:115px;">Observed Value</th>
            <th style="width:115px;text-align:center;">Test Method</th>
            <th style="width:82px;text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>${mechHtml}</tbody>
      </table>

      ${declarations ? `<div class="mtc-compliance doc-avoid-break">
        <div style="font-weight:800;margin-bottom:2px;">RoHS &amp; REACH Declaration</div>
        ${declarations}
      </div>` : ''}

      ${printKit.renderSignatures(comp, {
        leftLabel: analysis.tested_by ? `Tested By (${analysis.tested_by})` : 'Tested By',
        middleLabel: 'Verified By (QA / QC Dept.)',
        rightLabel: 'Quality Assurance Authorised Signatory',
        footerNote: `EN 10204 Type 3.1 Certificate — Heat #${analysis.heat_no}`
      })}
    </div>
  `;

  return printKit.wrapStandaloneHtml({
    title: `MTC 3.1 - Heat ${analysis.heat_no} - ${grade}`,
    bodyHtml,
    size: 'A4',
    orientation: 'portrait',
    margin: '9mm 10mm',
    extraCss
  });
}

module.exports = {
  ALLOY_PRESETS,
  evaluateAnalysis,
  getSpectroList,
  getSpectroByHeatNo,
  saveSpectroAnalysis,
  renderMtcPrintHtml
};
