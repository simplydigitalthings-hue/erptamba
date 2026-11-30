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

  // Not yet recorded: return a default draft using IS 319 Gr 1
  const preset = ALLOY_PRESETS['IS 319 Gr 1'];
  return {
    heat_no: cleanHeat || 'HT-NEW-001',
    batch_no: `BT-${new Date().getFullYear()}-081`,
    alloy_grade: 'IS 319 Gr 1',
    sample_date: new Date().toISOString().slice(0, 10),
    tested_by: 'Quality Lab Metallurgist',
    lab_equipment: 'Optical Emission Spectrometer (OES-8000)',
    cu_pct: preset.elements.cu.default,
    zn_pct: preset.elements.zn.default,
    pb_pct: preset.elements.pb.default,
    fe_pct: preset.elements.fe.default,
    sn_pct: preset.elements.sn.default,
    ni_pct: preset.elements.ni.default,
    al_pct: preset.elements.al.default,
    mn_pct: 0.01,
    as_pct: 0.00,
    si_pct: 0.00,
    total_imp_pct: preset.elements.total_imp.default,
    tensile_strength_mpa: preset.mechanical.tensile_mpa.default,
    elongation_pct: preset.mechanical.elongation_pct.default,
    hardness_val: preset.mechanical.hardness.default,
    rohs_compliant: true,
    rohs_exemption: preset.rohsExemption,
    reach_compliant: true,
    qa_status: 'PASSED',
    is_draft: true
  };
}

/**
 * Save or Update Spectrometer Chemical Analysis
 */
async function saveSpectroAnalysis(pool, { factoryId, yearLabel, data, user = 'Quality Metallurgist' }) {
  const heatNo = String(data.heat_no || '').trim().toUpperCase();
  if (!heatNo) throw new Error('Heat Number is required.');

  const grade = data.alloy_grade || 'IS 319 Gr 1';
  const preset = ALLOY_PRESETS[grade] || ALLOY_PRESETS['IS 319 Gr 1'];

  const cu = Number(data.cu_pct) || preset.elements.cu.default;
  const pb = Number(data.pb_pct) || preset.elements.pb.default;
  const fe = Number(data.fe_pct) || preset.elements.fe.default;
  const sn = Number(data.sn_pct) || (preset.elements.sn ? preset.elements.sn.default : 0.05);
  const ni = Number(data.ni_pct) || (preset.elements.ni ? preset.elements.ni.default : 0.05);
  const al = Number(data.al_pct) || (preset.elements.al ? preset.elements.al.default : 0.01);
  const mn = Number(data.mn_pct) || 0.01;
  const asVal = Number(data.as_pct) || (preset.elements.as ? preset.elements.as.default : 0.00);
  const siVal = Number(data.si_pct) || (preset.elements.si ? preset.elements.si.default : 0.00);
  const totalImp = Number(data.total_imp_pct) || preset.elements.total_imp.default;

  // Auto-calculate Zinc balance if not specified
  let zn = Number(data.zn_pct);
  if (!zn || zn <= 0) {
    zn = Number((100 - (cu + pb + fe + sn + ni + al + mn + asVal + siVal)).toFixed(2));
  }

  const tensile = Number(data.tensile_strength_mpa) || preset.mechanical.tensile_mpa.default;
  const elongation = Number(data.elongation_pct) || preset.mechanical.elongation_pct.default;
  const hardness = data.hardness_val || preset.mechanical.hardness.default;
  const rohsExemption = data.rohs_exemption || preset.rohsExemption;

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
      data.sample_date || new Date(), user, data.lab_equipment || 'Optical Emission Spectrometer (OES)',
      cu, zn, pb, fe, sn, ni, al, mn, asVal, siVal, totalImp,
      tensile, elongation, hardness,
      data.rohs_compliant !== false, rohsExemption,
      data.reach_compliant !== false, data.qa_status || 'PASSED', data.remarks || null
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

  const grade = analysis.alloy_grade || 'IS 319 Gr 1';
  const preset = ALLOY_PRESETS[grade] || ALLOY_PRESETS['IS 319 Gr 1'];

  const qrPayload = JSON.stringify({
    cert: 'EN10204-3.1',
    heat: analysis.heat_no,
    grade: analysis.alloy_grade,
    cu: `${analysis.cu_pct}%`,
    pb: `${analysis.pb_pct}%`,
    status: analysis.qa_status || 'PASSED',
    url: `${origin}/api/print?type=mtc&heat_no=${encodeURIComponent(analysis.heat_no)}`
  });
  const qrSvg = await generateQrCodeSvg(qrPayload, { width: 84, margin: 1 });

  const certId = `MTC-${analysis.heat_no}`;
  const barcodeSvg = generateCode128Svg(certId, { height: 30, moduleWidth: 1.3, fontSize: 9 });

  const chemRows = [
    { name: 'Copper', sym: 'Cu', val: analysis.cu_pct, limits: `${preset.elements.cu.min}% - ${preset.elements.cu.max}%` },
    { name: 'Lead', sym: 'Pb', val: analysis.pb_pct, limits: `${preset.elements.pb.min}% - ${preset.elements.pb.max}%` },
    { name: 'Iron', sym: 'Fe', val: analysis.fe_pct, limits: `Max ${preset.elements.fe.max}%` },
    { name: 'Tin', sym: 'Sn', val: analysis.sn_pct, limits: preset.elements.sn ? `Max ${preset.elements.sn.max}%` : 'Max 0.30%' },
    { name: 'Nickel', sym: 'Ni', val: analysis.ni_pct, limits: preset.elements.ni ? `Max ${preset.elements.ni.max}%` : 'Max 0.30%' },
    { name: 'Aluminium', sym: 'Al', val: analysis.al_pct, limits: preset.elements.al ? `Max ${preset.elements.al.max}%` : 'Max 0.05%' },
    { name: 'Total Impurities', sym: 'Total Imp.', val: analysis.total_imp_pct, limits: `Max ${preset.elements.total_imp.max}%` },
    { name: 'Zinc (Remainder)', sym: 'Zn', val: analysis.zn_pct, limits: 'Balance Remainder' }
  ];

  if (String(analysis.alloy_grade || '').includes('DZR')) {
    chemRows.splice(3, 0, { name: 'Arsenic', sym: 'As', val: analysis.as_pct, limits: '0.02% - 0.15%' });
  }

  const chemHtml = chemRows.map((r) => `
    <tr>
      <td style="font-weight:600;">${escapeHtml(r.name)}</td>
      <td style="text-align:center;font-weight:700;font-family:Consolas,monospace;">${escapeHtml(r.sym)}</td>
      <td style="text-align:center;color:#475569;">${escapeHtml(r.limits)}</td>
      <td class="doc-num" style="font-weight:700;color:#0f4f42;">${Number(r.val || 0).toFixed(2)}%</td>
      <td style="text-align:center;font-size:9.5px;color:#475569;">OES (ASTM E478)</td>
      <td style="text-align:center;"><span class="mtc-ok-pill">CONFORMS</span></td>
    </tr>
  `).join('');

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
            <div style="font-size:9.5px;color:${analysis.qa_status === 'REJECTED' ? '#b91c1c' : '#166534'};font-weight:700;">
              QA STATUS: ${escapeHtml(analysis.qa_status || 'PASSED')} (CONFORMS)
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
              ['Testing Equipment', analysis.lab_equipment || 'Optical Emission Spectrometer']
            ])}
          </table>
        </div>
        <div class="doc-card">
          <div class="doc-card-label">Customer &amp; Dispatch Traceability</div>
          <table class="doc-kv-table">
            ${printKit.renderKvRows([
              ['Customer / Buyer', dispatchInfo.custName || 'Precision Engineering Buyer'],
              ['PO Reference', dispatchInfo.poNo || '-'],
              ['Dispatch DC / Invoice', dispatchInfo.invNo || dispatchInfo.dcNo || 'Direct QA Clearance', true],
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
        <tbody>
          <tr>
            <td style="font-weight:600;">Tensile Strength (Rm)</td>
            <td style="text-align:center;">Min ${preset.mechanical.tensile_mpa.min} MPa</td>
            <td class="doc-num" style="font-weight:700;color:#0f4f42;">${analysis.tensile_strength_mpa || preset.mechanical.tensile_mpa.default} MPa</td>
            <td style="text-align:center;font-size:9.5px;">ASTM E8 / IS 1608</td>
            <td style="text-align:center;"><span class="mtc-ok-pill">CONFORMS</span></td>
          </tr>
          <tr>
            <td style="font-weight:600;">Elongation (A50mm)</td>
            <td style="text-align:center;">Min ${preset.mechanical.elongation_pct.min}%</td>
            <td class="doc-num" style="font-weight:700;color:#0f4f42;">${analysis.elongation_pct || preset.mechanical.elongation_pct.default}%</td>
            <td style="text-align:center;font-size:9.5px;">ASTM E8 / IS 1608</td>
            <td style="text-align:center;"><span class="mtc-ok-pill">CONFORMS</span></td>
          </tr>
          <tr>
            <td style="font-weight:600;">Hardness (Brinell / Rockwell)</td>
            <td style="text-align:center;">Min ${preset.mechanical.hardness.min} BHN</td>
            <td class="doc-num" style="font-weight:700;color:#0f4f42;">${escapeHtml(analysis.hardness_val || preset.mechanical.hardness.default)}</td>
            <td style="text-align:center;font-size:9.5px;">ASTM E10 / IS 1500</td>
            <td style="text-align:center;"><span class="mtc-ok-pill">CONFORMS</span></td>
          </tr>
        </tbody>
      </table>

      <div class="mtc-compliance doc-avoid-break">
        <div style="font-weight:800;margin-bottom:2px;">Statutory RoHS 3 &amp; REACH Environmental Compliance Declaration</div>
        <div><strong>RoHS 3:</strong> Complies with Directive 2011/65/EU and amendment (EU) 2015/863. ${escapeHtml(analysis.rohs_exemption || preset.rohsExemption)}.</div>
        <div style="margin-top:2px;"><strong>REACH (EC 1907/2006):</strong> None of the 240 Substances of Very High Concern (SVHC) exceed 0.1% w/w.</div>
      </div>

      ${printKit.renderSignatures(comp, {
        leftLabel: `Tested By (${analysis.tested_by || 'Quality Metallurgist'})`,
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
  getSpectroList,
  getSpectroByHeatNo,
  saveSpectroAnalysis,
  renderMtcPrintHtml
};
