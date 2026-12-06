const test = require("node:test");
const assert = require("node:assert");
const { computeStreaks, heatLevel, pctChange, busiestWeekday } = require("../public/analytics-helpers.js");

test("computeStreaks: longest run and current run ending today or yesterday", () => {
  assert.deepStrictEqual(computeStreaks([]), { current: 0, longest: 0 });
  assert.deepStrictEqual(computeStreaks([1, 1, 0, 1, 1, 1]), { current: 3, longest: 3 });
  assert.deepStrictEqual(computeStreaks([1, 1, 1, 0, 2, 0]), { current: 1, longest: 3 });
  assert.deepStrictEqual(computeStreaks([1, 0, 0]), { current: 0, longest: 1 });
});

test("heatLevel: 0 for no activity, 1..5 relative to max", () => {
  assert.strictEqual(heatLevel(0, 10), 0);
  assert.strictEqual(heatLevel(5, 0), 0);
  assert.strictEqual(heatLevel(0.1, 10), 1);
  assert.strictEqual(heatLevel(6, 10), 3);
  assert.strictEqual(heatLevel(10, 10), 5);
});

test("pctChange: null without a previous value", () => {
  assert.strictEqual(pctChange(10, null), null);
  assert.strictEqual(pctChange(10, 0), null);
  assert.strictEqual(pctChange(15, 10), 50);
  assert.strictEqual(pctChange(5, 10), -50);
});

test("busiestWeekday: highest total weekday with its average", () => {
  assert.strictEqual(busiestWeekday([{ day: "2026-12-03", v: 0 }]), null);
  // 2026-12-03 and 2026-12-10 are Thursdays.
  const r = busiestWeekday([{ day: "2026-12-03", v: 4 }, { day: "2026-12-10", v: 2 }, { day: "2026-12-04", v: 5 }]);
  assert.deepStrictEqual(r, { weekday: 4, avg: 3 });
});
