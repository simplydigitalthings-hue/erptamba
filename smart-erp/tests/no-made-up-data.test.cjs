// Heat / batch / MTC numbers and trace reports must come from recorded rows, never from made-up fallbacks
// (BUGS_FOUND.md, 2026-12-06).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
const FAKES = /HT-BRASS-70\d|HT-GEN-01|BT-2026-0\d+|BT-2026-421|MTC-EN10204-982|29AABC[BCSVK]\d{4}[A-Z]1Z\d|WO-2026-092|445 MPa|Cu: 58\.4/;

test("no made-up heat / batch / MTC / GSTIN values in labels, packing, trace and travellers", () => {
  for (const f of ["traceability-engine.js", "barcode-engine.js", "packing-engine.js", "traveler-engine.js",
    "public/traceability.js", "public/barcode.js", "public/packing.js", "public/export-center.js", "public/dashboard.js"]) {
    const src = read(f).split("\n").filter((l) => !/placeholder=/.test(l)).join("\n");
    const m = src.match(FAKES);
    assert.equal(m, null, `${f} still contains made-up value ${m && m[0]}`);
  }
  const pdf = read("pdf-engine.js");
  const trace = pdf.slice(pdf.indexOf("async function generateTraceabilityPdf"), pdf.indexOf("module.exports"));
  assert.equal(trace.match(FAKES), null, "traceability PDF must not contain made-up values");
  assert.ok(!/VERIFIED PASS|Accepted \(EN 10204 3\.1\)|100% QC Inspected/.test(read("public/traceability.js") + trace),
    "no invented QA dispositions");
});

test("trace engine matches by the recorded heat and joins masters on the year", () => {
  const src = read("traceability-engine.js");
  assert.ok(src.includes("LOWER(TRIM(ps.heat_no)) = LOWER(TRIM($3))"), "inward lines are matched by heat");
  assert.ok(!/COALESCE\(\s*(ps|s)\.(heat_no|batch_no|mtc_no),\s*'[^']/.test(src), "no COALESCE to a made-up value");
  for (const m of src.matchAll(/LEFT JOIN (customer|vendor|item) (\w+) ON ([^\n]+)/g)) {
    assert.ok(m[3].includes(`${m[2]}.year_label`), `${m[1]} join must include year_label: ${m[3]}`);
  }
});
