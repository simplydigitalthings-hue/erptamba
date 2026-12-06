// Pass / fail rules for inspection readings (Material Inspection & Acceptance panel, scnpurch.js).
// Numeric dimension D with tolerances: allowed range is D - |Lo Tol| .. D + |Hi Tol|.
// Any dimension: a reading of OK passes, NG / NOT OK fails. Anything else (blank, unjudgeable) is ignored.
(function (root) {
  const NUM = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

  function readingStatus(row, value) {
    const v = String(value ?? "").trim();
    if (!v) return null;
    const word = v.toUpperCase().replace(/\s+/g, " ");
    if (word === "OK") return "pass";
    if (word === "NG" || word === "NOT OK") return "fail";
    const dim = String(row && row.dimens || "").trim();
    if (!NUM.test(v) || !NUM.test(dim)) return null;
    const d = Number(dim);
    const lo = Math.abs(Number(String(row.loTol || "").trim()) || 0);
    const hi = Math.abs(Number(String(row.hiTol || "").trim()) || 0);
    const x = Number(v);
    const eps = 1e-9;
    return x >= d - lo - eps && x <= d + hi + eps ? "pass" : "fail";
  }

  // A sample (one reading column) fails if any of its readings fails, passes if it has a passing reading.
  function summarize(rows, sampleCount) {
    let passed = 0;
    let failed = 0;
    for (let s = 0; s < sampleCount; s += 1) {
      const marks = (rows || []).map((row) => readingStatus(row, (row.readings || [])[s]));
      if (marks.includes("fail")) failed += 1;
      else if (marks.includes("pass")) passed += 1;
    }
    return { passed, failed, checked: passed + failed };
  }

  const api = { readingStatus, summarize };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.InspCheck = api;
})(this);
