#!/usr/bin/env node
// WCAG AA self-check for the Foundry Control Room tokens (references/tokens.md).
// Run: node .claude/skills/tamba-design/scripts/contrast-check.cjs   (exits 1 on any failure)
// Keep these values in sync with tokens.md whenever a token changes.

const DARK = {
  canvas: "#121614", surface: "#161b19", raised: "#1b221f", inset: "#0f1312",
  line: "#29302d", controlBorder: "#6a7772",
  text: "#e4e8e6", secondary: "#b8c2be", muted: "#8e9b96", faint: "#84918c",
  copper: "#c8843a", onCopper: "#121614",
  success: "#34d399", warning: "#f59e42", danger: "#e07a77", info: "#6f9aa8",
  mfg: "#7c6cf0", lab: "#34d399", pur: "#f59e42", pink: "#ec4899", cyan: "#22d3ee",
};
const LIGHT = {
  canvas: "#eef1ee", surface: "#ffffff", raised: "#f7f9f7", inset: "#f3f5f3",
  line: "#dfe4e0", controlBorder: "#7b8681",
  text: "#18201d", secondary: "#3e4a45", muted: "#56625d", faint: "#606b66",
  copper: "#9a5518", onCopper: "#ffffff",
  success: "#0f7a55", warning: "#9a5306", danger: "#b3352f", info: "#2f6b7a",
  mfg: "#5b4bd6", lab: "#0b8a60", pur: "#c2620a", pink: "#d63384", cyan: "#0e8aa8",
};

function lum(hex) {
  const c = hex.replace("#", "").match(/../g).map((h) => parseInt(h, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

// [foreground, background, minimum ratio, why]
function pairs(t) {
  const text = ["text", "secondary", "muted", "faint", "success", "warning", "danger", "info"];
  const out = [];
  for (const bg of ["canvas", "surface", "raised", "inset"]) {
    for (const fg of text) out.push([fg, bg, 4.5, "text"]);
    for (const s of ["mfg", "lab", "pur", "pink", "cyan", "copper"]) out.push([s, bg, 3, "chart line / UI mark"]);
    out.push(["controlBorder", bg, 3, "form-control border (WCAG 1.4.11)"]);
  }
  out.push(["onCopper", "copper", 4.5, "primary button label"]);
  out.push(["copper", "surface", 3, "copper accent on card"]);
  return out;
}

let failed = 0;
for (const [name, t] of [["dark", DARK], ["light", LIGHT]]) {
  for (const [fg, bg, min, why] of pairs(t)) {
    const r = ratio(t[fg], t[bg]);
    if (r < min) {
      failed += 1;
      console.log(`FAIL ${name}: ${fg} ${t[fg]} on ${bg} ${t[bg]} = ${r.toFixed(2)} (needs ${min}, ${why})`);
    }
  }
}
if (failed) {
  console.log(`${failed} pair(s) below WCAG AA`);
  process.exit(1);
}
console.log("All token pairs pass WCAG AA (dark + light).");
