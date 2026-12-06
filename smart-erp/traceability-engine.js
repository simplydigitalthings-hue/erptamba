/**
 * SMART ERP - Heat / Batch Number Traceability
 * Built only from recorded rows: purchase lines (heat, batch, MTC no.), Sales / Labour dispatch lines (heat, batch)
 * and the Spectro heat analysis. Nothing is filled in: a value that was never recorded comes back empty.
 * Backward: Invoice / DC No. -> the heat(s) on its lines -> the purchase lines with that heat.
 * Forward:  Heat or Batch No. -> its purchase lines -> every dispatch line carrying that heat.
 * Work orders, machines and store stock are not linked to a heat in this system, so they are not reported.
 */

const DISPATCH_SQL = `
  SELECT 'Sales' AS kind, d.invno, to_char(d.invdate, 'YYYY-MM-DD') AS inv_date, d.dcno, to_char(d.dcdate, 'YYYY-MM-DD') AS dc_date,
         c.cust_name, c.gstin AS cust_gstin, s.code AS item_code, s.name AS item_name, s.qty, s.heat_no, s.batch_no
  FROM dcinv d
  JOIN dcinvsub s ON s.factory_id = d.factory_id AND s.year_label = d.year_label AND s.dcinvid = d.dcinvid
  LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.year_label = d.year_label AND c.cust_id = d.custid
  WHERE d.factory_id = $1 AND d.year_label = $2 AND (%WHERE%)
  UNION ALL
  SELECT 'Labour' AS kind, d.invno, to_char(d.invdate, 'YYYY-MM-DD'), d.dcno, to_char(d.dcdate, 'YYYY-MM-DD'),
         c.cust_name, c.gstin, s.code, s.name, s.qty, s.heat_no, s.batch_no
  FROM dcoutgoinginv d
  JOIN dcoutgoingsubinv s ON s.factory_id = d.factory_id AND s.year_label = d.year_label AND s.dcid = d.id
  LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.year_label = d.year_label AND c.cust_id = d.custid
  WHERE d.factory_id = $1 AND d.year_label = $2 AND (%WHERE%)
  ORDER BY 3 NULLS LAST, 2`;

function dispatchSql(where) {
  return DISPATCH_SQL.split("%WHERE%").join(where);
}

const mapDispatch = (r) => ({
  kind: r.kind,
  invNo: r.invno || "",
  invDate: r.inv_date || "",
  dcNo: r.dcno || "",
  dcDate: r.dc_date || "",
  customerName: r.cust_name || "",
  customerGstin: r.cust_gstin || "",
  itemCode: r.item_code || "",
  itemName: r.item_name || "",
  qty: Number(r.qty || 0),
  heatNo: r.heat_no || "",
  batchNo: r.batch_no || ""
});

async function inwardFor(pool, factoryId, yearLabel, heatNo) {
  const r = await pool.query(
    `SELECT p.purchid, to_char(p.grndate, 'YYYY-MM-DD') AS grn_date, p.dcno, p.pono, p.invno,
            v.vendor_name, v.gstin AS vendor_gstin, i.item_code, i.item_name, i.measure_unit,
            ps.qty, ps.heat_no, ps.batch_no, ps.mtc_no
     FROM purchase_sub ps
     JOIN purchase p ON p.factory_id = ps.factory_id AND p.year_label = ps.year_label AND p.purchid = ps.purchid
     LEFT JOIN vendor v ON v.factory_id = p.factory_id AND v.year_label = p.year_label AND v.vendor_code = p.vendorcode
     LEFT JOIN item i ON i.factory_id = ps.factory_id AND i.year_label = ps.year_label AND i.item_id = ps.itemid
     WHERE p.factory_id = $1 AND p.year_label = $2 AND LOWER(TRIM(ps.heat_no)) = LOWER(TRIM($3))
     ORDER BY p.grndate, p.purchid`,
    [factoryId, yearLabel, heatNo]
  );
  return r.rows.map((x) => ({
    grnNo: String(x.purchid),
    grnDate: x.grn_date || "",
    supplierName: x.vendor_name || "",
    supplierGstin: x.vendor_gstin || "",
    supplierDcNo: x.dcno || "",
    supplierInvNo: x.invno || "",
    poNo: x.pono || "",
    itemCode: x.item_code || "",
    itemName: x.item_name || "",
    qty: Number(x.qty || 0),
    uom: x.measure_unit || "",
    batchNo: x.batch_no || "",
    mtcNo: x.mtc_no || ""
  }));
}

// Latest Spectro analysis recorded for the heat (any year: the melt does not change with the books).
async function analysisFor(pool, factoryId, heatNo) {
  const r = await pool.query(
    `SELECT *, to_char(sample_date, 'YYYY-MM-DD') AS sample_date_text FROM spectro_heat_analysis
     WHERE factory_id = $1 AND LOWER(TRIM(heat_no)) = LOWER(TRIM($2))
     ORDER BY sample_date DESC NULLS LAST, analysis_id DESC LIMIT 1`,
    [factoryId, heatNo]
  );
  const a = r.rows[0];
  if (!a) return null;
  const chem = [["Cu", a.cu_pct], ["Zn", a.zn_pct], ["Pb", a.pb_pct], ["Fe", a.fe_pct], ["Sn", a.sn_pct], ["Ni", a.ni_pct],
    ["Al", a.al_pct], ["Mn", a.mn_pct], ["As", a.as_pct], ["Si", a.si_pct]]
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k}: ${Number(v)}%`).join(" | ");
  return {
    alloyGrade: a.alloy_grade || "",
    sampleDate: a.sample_date_text || "",
    testedBy: a.tested_by || "",
    chemistry: chem,
    tensileMpa: a.tensile_strength_mpa ?? null,
    elongationPct: a.elongation_pct ?? null,
    hardness: a.hardness_val ?? null,
    qaStatus: a.qa_status || ""
  };
}

async function heatReport(pool, factoryId, yearLabel, heatNo) {
  const inward = await inwardFor(pool, factoryId, yearLabel, heatNo);
  const analysis = await analysisFor(pool, factoryId, heatNo);
  const batches = [...new Set(inward.map((x) => x.batchNo).filter(Boolean))];
  const mtcs = [...new Set(inward.map((x) => x.mtcNo).filter(Boolean))];
  return { heatNo, batchNo: batches.join(", "), mtcNo: mtcs.join(", "), inward, analysis };
}

async function traceBackward(pool, { factoryId, yearLabel, query }) {
  const q = String(query || "").trim();
  if (!q) return { found: false, error: "Enter an Invoice No. or DC No. to trace." };

  const docQ = await pool.query(
    dispatchSql("LOWER(TRIM(COALESCE(d.invno, ''))) = LOWER($3) OR LOWER(TRIM(COALESCE(d.dcno, ''))) = LOWER($3)"),
    [factoryId, yearLabel, q]
  );
  if (!docQ.rows.length) {
    // a heat / batch number typed into the backward search: show that heat
    const fwd = await traceForward(pool, { factoryId, yearLabel, query: q });
    return fwd.found ? fwd : { found: false, error: `No invoice or DC "${q}" found.` };
  }
  const dispatches = docQ.rows.map(mapDispatch);
  const heats = [...new Set(dispatches.map((x) => x.heatNo.trim()).filter(Boolean))];
  if (!heats.length) {
    return { found: false, error: `"${q}" is found, but no heat number is recorded on its lines, so it cannot be traced.` };
  }
  const report = await heatReport(pool, factoryId, yearLabel, heats[0]);
  return {
    found: true,
    direction: "backward",
    searchedTerm: q,
    ...report,
    otherHeats: heats.slice(1),
    dispatches: dispatches.filter((x) => x.heatNo.trim().toLowerCase() === heats[0].toLowerCase())
  };
}

async function traceForward(pool, { factoryId, yearLabel, query }) {
  const q = String(query || "").trim();
  if (!q) return { found: false, error: "Enter a Heat No. or Batch No. to trace." };

  // the query may be a batch number: find the heat it belongs to
  const hq = await pool.query(
    `SELECT heat_no FROM (
       SELECT ps.heat_no, ps.batch_no FROM purchase_sub ps WHERE ps.factory_id = $1 AND ps.year_label = $2
       UNION ALL SELECT s.heat_no, s.batch_no FROM dcinvsub s WHERE s.factory_id = $1 AND s.year_label = $2
       UNION ALL SELECT s.heat_no, s.batch_no FROM dcoutgoingsubinv s WHERE s.factory_id = $1 AND s.year_label = $2
     ) x
     WHERE COALESCE(TRIM(heat_no), '') <> '' AND (LOWER(TRIM(heat_no)) = LOWER($3) OR LOWER(TRIM(COALESCE(batch_no, ''))) = LOWER($3))
     LIMIT 1`,
    [factoryId, yearLabel, q]
  );
  if (!hq.rows.length) {
    return { found: false, error: `No purchase or dispatch line records heat / batch "${q}".` };
  }
  const heatNo = hq.rows[0].heat_no.trim();
  const report = await heatReport(pool, factoryId, yearLabel, heatNo);
  const outQ = await pool.query(dispatchSql("LOWER(TRIM(COALESCE(s.heat_no, ''))) = LOWER($3)"), [factoryId, yearLabel, heatNo]);
  return {
    found: true,
    direction: "forward",
    searchedTerm: q,
    ...report,
    otherHeats: [],
    dispatches: outQ.rows.map(mapDispatch)
  };
}

module.exports = {
  traceBackward,
  traceForward
};
