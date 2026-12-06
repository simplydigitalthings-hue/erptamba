const test = require("node:test");
const assert = require("node:assert");
const { readingStatus, summarize } = require("../public/insp-check.js");

const bore = { dimens: "25", loTol: "-0.05", hiTol: "+0.05" };

test("numeric reading inside / outside the tolerance band", () => {
  assert.strictEqual(readingStatus(bore, "25.05"), "pass");
  assert.strictEqual(readingStatus(bore, "24.95"), "pass");
  assert.strictEqual(readingStatus(bore, "25.06"), "fail");
  assert.strictEqual(readingStatus(bore, "24.9"), "fail");
  assert.strictEqual(readingStatus({ dimens: "10", loTol: "0.1", hiTol: "0.2" }, "9.9"), "pass"); // unsigned tolerances
});

test("OK / NG words, blanks and unjudgeable readings", () => {
  const thread = { dimens: "M8", loTol: "", hiTol: "" };
  assert.strictEqual(readingStatus(thread, "ok"), "pass");
  assert.strictEqual(readingStatus(thread, "NG"), "fail");
  assert.strictEqual(readingStatus(thread, "not  ok"), "fail");
  assert.strictEqual(readingStatus(thread, "8.01"), null);
  assert.strictEqual(readingStatus(bore, ""), null);
  assert.strictEqual(readingStatus(bore, "abc"), null);
});

test("a sample fails if any of its readings fails", () => {
  const rows = [
    { ...bore, readings: ["25.01", "25.2", ""] },
    { dimens: "M8", readings: ["OK", "OK", ""] }
  ];
  assert.deepStrictEqual(summarize(rows, 3), { passed: 1, failed: 1, checked: 2 });
});
