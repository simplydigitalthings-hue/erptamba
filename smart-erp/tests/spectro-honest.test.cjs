// Spectro: no invented readings; PASSED only when every required reading is recorded and in limits.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { evaluateAnalysis, saveSpectroAnalysis, renderMtcPrintHtml } = require("../spectro-engine.js");

const full = {
  heat_no: "T-1", alloy_grade: "IS 319 Gr 1",
  cu_pct: 58, pb_pct: 2.5, fe_pct: 0.2, sn_pct: 0.1, ni_pct: 0.05, al_pct: 0.01, total_imp_pct: 0.4, zn_pct: 39,
  tensile_strength_mpa: 440, elongation_pct: 18, hardness_val: "125 BHN"
};

function mockPool() {
  const calls = [];
  return { calls, query: async (sql, params) => { calls.push(params); return { rows: [{ heat_no: params?.[2] }] }; } };
}

test("evaluateAnalysis marks blanks NOT TESTED and bad readings OUT OF LIMIT", () => {
  const r = evaluateAnalysis({ ...full, pb_pct: null, cu_pct: 60, tensile_strength_mpa: null });
  const cu = r.chem.find((c) => c.key === "cu");
  const pb = r.chem.find((c) => c.key === "pb");
  assert.equal(cu.state, "OUT OF LIMIT");
  assert.equal(pb.state, "NOT TESTED");
  assert.ok(r.missing.length >= 2, JSON.stringify(r.missing));
  assert.ok(r.out.length >= 1, JSON.stringify(r.out));
  assert.equal(evaluateAnalysis(full).missing.length, 0);
  assert.equal(evaluateAnalysis(full).out.length, 0);
});

test("save stores blanks as null and defaults to PENDING_REVIEW", async () => {
  const pool = mockPool();
  await saveSpectroAnalysis(pool, { factoryId: 1, yearLabel: "2025-26", data: { heat_no: "T-2", alloy_grade: "IS 319 Gr 1", cu_pct: 58 } });
  const params = pool.calls[0];
  assert.ok(params.includes("PENDING_REVIEW"), "status defaults to pending");
  assert.ok(!params.includes(2.3) && !params.includes(39.14) && !params.includes(440), "no preset typical values");
});

test("save refuses PASSED when a reading is missing or out of limit", async () => {
  await assert.rejects(
    saveSpectroAnalysis(mockPool(), { factoryId: 1, yearLabel: "2025-26", data: { ...full, pb_pct: null, qa_status: "PASSED" } }),
    (e) => e.status === 400 && /not tested/i.test(e.message));
  await assert.rejects(
    saveSpectroAnalysis(mockPool(), { factoryId: 1, yearLabel: "2025-26", data: { ...full, cu_pct: 61, qa_status: "PASSED" } }),
    (e) => e.status === 400 && /outside/i.test(e.message));
  await saveSpectroAnalysis(mockPool(), { factoryId: 1, yearLabel: "2025-26", data: { ...full, qa_status: "PASSED" } });
});

test("MTC shows real status and per-row result", async () => {
  const html = await renderMtcPrintHtml({ analysis: { ...full, pb_pct: null, cu_pct: 60, qa_status: "REJECTED", sample_date: "2025-11-21" } });
  assert.match(html, /NOT TESTED/);
  assert.match(html, /OUT OF LIMIT/);
  assert.match(html, /REJECTED/);
  assert.doesNotMatch(html, /\(CONFORMS\)/);
});

test("Spectro screen fills in no typical readings or random heats", () => {
  const src = fs.readFileSync(path.join(__dirname, "../public/spectro.js"), "utf8");
  assert.doesNotMatch(src, /\.default\b/);
  assert.doesNotMatch(src, /Math\.random/);
  assert.doesNotMatch(src, /\|\| 440|\|\| 18\.0|125 BHN'\)/);
});
