// Packing, traveller and label screens: nothing is filled in with made-up values.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

// A pool whose client records queries and returns empty rows.
function mockPool(rowsFor = () => []) {
  const calls = [];
  const client = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: rowsFor(sql), rowCount: rowsFor(sql).length }; }, release() {} };
  return { calls, connect: async () => client, query: client.query };
}

test("packing save refuses without part, piece weight or a weighed carton", async () => {
  const { savePackingConsignment } = require("../packing-engine.js");
  const base = { part_code: "P1", apw_grams: 12.5, cartons: [{ gross_weight_kg: 12.7, tare_weight_kg: 0.2 }] };
  const save = (data) => savePackingConsignment(mockPool(), { factoryId: 1, yearLabel: "2025-26", data });
  await assert.rejects(save({ ...base, part_code: "" }), (e) => e.status === 400 && /part code/i.test(e.message));
  await assert.rejects(save({ ...base, apw_grams: 0 }), (e) => e.status === 400 && /piece weight/i.test(e.message));
  await assert.rejects(save({ ...base, cartons: [] }), (e) => e.status === 400 && /carton/i.test(e.message));
  await assert.rejects(save({ ...base, cartons: [{ gross_weight_kg: 0 }] }), (e) => e.status === 400 && /carton/i.test(e.message));
});

test("packing save stores only what was entered", async () => {
  const { savePackingConsignment } = require("../packing-engine.js");
  const pool = mockPool((sql) => (/RETURNING/i.test(sql) ? [{ packing_id: 7 }] : []));
  try {
    await savePackingConsignment(pool, { factoryId: 1, yearLabel: "2025-26", data: { packing_no: "PKG-T", part_code: "P1", apw_grams: 12.5, cartons: [{ gross_weight_kg: 12.5 }] } });
  } catch (_) { /* the mock may not satisfy later reads; the insert is what we check */ }
  const ins = pool.calls.find((c) => /INSERT INTO packing_consignments/i.test(c.sql));
  assert.ok(ins, "consignment inserted");
  const p = ins.params;
  assert.ok(!p.includes("Schneider Electric India") && !p.includes("WO-2026-310") && !p.includes("Precision Brass Part"));
  assert.ok(!p.includes(15) && !p.includes(300), "no typical piece or sample weight");
  const carton = pool.calls.find((c) => /INSERT INTO packing_cartons/i.test(c.sql));
  assert.ok(carton && carton.params.includes(1000) && !carton.params.includes(0.2), "1000 pcs from 12.5 kg at 12.5 g, tare 0");
});

test("traveller refuses without part or quantity and makes up no heat or QC", async () => {
  const { createTraveler } = require("../traveler-engine.js");
  await assert.rejects(createTraveler(mockPool(), { factoryId: 1, yearLabel: "2025-26", plannedQty: 10 }), (e) => e.status === 400 && /part code/i.test(e.message));
  await assert.rejects(createTraveler(mockPool(), { factoryId: 1, yearLabel: "2025-26", partCode: "P1" }), (e) => e.status === 400 && /quantity/i.test(e.message));
  const src = read("traveler-engine.js");
  assert.doesNotMatch(src, /HT-STD-001|Ramesh K|IS 319 Gr\. 1|Math\.random|'REV-01'|stage_status: 'PASSED'/);
});

test("labels: unknown item refused, no made-up item or company", async () => {
  const { getLabelItemData } = require("../barcode-engine.js");
  await assert.rejects(getLabelItemData(mockPool(), { factoryId: 1, yearLabel: "2025-26", itemCode: "NOPE" }), (e) => e.status === 404 && /Item not found/.test(e.message));
  assert.equal(await getLabelItemData(mockPool(), { factoryId: 1, yearLabel: "2025-26" }), null);
  for (const f of ["barcode-engine.js", "public/barcode.js"]) {
    assert.doesNotMatch(read(f), /PART-001|SS-304|GREY INDUSTRIES LTD|BRASS BALL VALVE|\|\| "B1"|'100'/, f);
  }
});

test("screens start blank", () => {
  const html = read("public/index.html");
  assert.match(html, /id="barcode-meta-code" value=""/);
  assert.match(html, /id="barcode-meta-qty" value=""/);
  assert.match(html, /id="exp-input-pono" value=""/);
  const pk = read("public/packing.js") + read("packing-engine.js");
  assert.doesNotMatch(pk, /Schneider|WO-2026-310|B1-VALVE-BODY|BHARANI|VCI|15\.000|0\.200/);
});

test("gauges: no calibration date means NOT CALIBRATED, not calibrated today", () => {
  const { calculateCalibrationDue } = require("../gauge-engine.js");
  const c = calculateCalibrationDue(null, 6);
  assert.equal(c.calibStatus, "NOT_CALIBRATED");
  assert.equal(c.nextCalibDueDate, null);
});

test("calibration log: result and calibrated-by required, PASS checked against nominal limits", async () => {
  const { logCalibration } = require("../gauge-engine.js");
  const gaugeRow = { pitch_dia_go_nominal: 15.026, pitch_dia_nogo_nominal: 15.216 };
  const pool = { query: async (sql) => ({ rows: /FROM thread_gauges/.test(sql) && !/UPDATE/.test(sql) ? [gaugeRow] : [] }) };
  const base = { gauge_id: 1, next_due_date: "2027-06-01", calibrated_by: "Lab A", overall_result: "PASS" };
  const log = (d) => logCalibration(pool, { factoryId: 1, logData: { ...base, ...d } });
  await assert.rejects(log({ overall_result: "" }), (e) => e.status === 400 && /Pick the calibration result/.test(e.message));
  await assert.rejects(log({ calibrated_by: "" }), (e) => e.status === 400 && /who calibrated/.test(e.message));
  await assert.rejects(log({ go_pitch_dia_measured: 15.010 }), (e) => e.status === 400 && /GO 15.01/.test(e.message));
  await log({ overall_result: "FAIL_SCRAP", go_pitch_dia_measured: 15.010 }); // FAIL with a worn reading is allowed
});

test("gauge and recipe screens fill in nothing made up", () => {
  const g = read("public/gauge.js");
  assert.doesNotMatch(g, /Baker Gauges'|'6H'|TG-M16-001|15\.026,|'Quality Metrology Lab'|value = 'PASS'|badge: 'CALIBRATED'/);
  assert.doesNotMatch(read("gauge-engine.js"), /'Baker Gauges'|\|\| '6H'|'Quality Metrology Lab'|\|\| 'PASS'|TG-M16-004'|\|\| 'M16 x 1\.5'/);
  assert.doesNotMatch(read("setup-recipe-engine.js"), /Master Setter|Verify threads with calibrated/);
});
