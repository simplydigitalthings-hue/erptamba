/* Pure helpers for the Owner / Plant Manager analytics cockpit (dashboard.js).
 * Loaded as a browser global (window.ErpAnalytics) and require()-able from tests.
 */
(function (root) {
  // values: daily numbers, oldest first. The current streak may end yesterday,
  // because today is usually still in progress.
  function computeStreaks(values) {
    let longest = 0, run = 0;
    for (const v of values) {
      run = v > 0 ? run + 1 : 0;
      if (run > longest) longest = run;
    }
    let i = values.length - 1;
    if (i >= 0 && !(values[i] > 0)) i -= 1;
    let current = 0;
    while (i >= 0 && values[i] > 0) { current += 1; i -= 1; }
    return { current, longest };
  }

  // 0 = no activity, 1..5 = intensity relative to the busiest day.
  function heatLevel(v, max) {
    if (!(v > 0) || !(max > 0)) return 0;
    return Math.min(5, Math.max(1, Math.ceil((v / max) * 5)));
  }

  // Percent change vs previous period; null when there is nothing to compare against.
  function pctChange(value, prev) {
    if (prev == null || !(prev > 0)) return null;
    return ((value - prev) / prev) * 100;
  }

  // days: [{ day: "YYYY-MM-DD", v }]. Returns the weekday (0 = Sunday) with the highest
  // total and its average per occurrence, or null when there is no activity.
  function busiestWeekday(days) {
    const tot = [0, 0, 0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0, 0, 0];
    for (const d of days) {
      const w = new Date(d.day + "T00:00:00Z").getUTCDay();
      tot[w] += d.v; cnt[w] += 1;
    }
    let best = -1;
    for (let w = 0; w < 7; w++) if (tot[w] > 0 && (best < 0 || tot[w] > tot[best])) best = w;
    return best < 0 ? null : { weekday: best, avg: tot[best] / cnt[best] };
  }

  const api = { computeStreaks, heatLevel, pctChange, busiestWeekday };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ErpAnalytics = api;
})(typeof window !== "undefined" ? window : globalThis);
