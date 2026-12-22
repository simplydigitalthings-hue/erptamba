const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const publicDir = path.join(__dirname, "../public");

test("Phase 3: precision-cockpit-theme.css unifies Dark/Light tokens, Cobalt accents, Domain Hubs, and Shop-Floor mode", () => {
  const css = fs.readFileSync(path.join(publicDir, "precision-cockpit-theme.css"), "utf8");
  assert.ok(css.includes("@layer legacy"), "Must live in @layer legacy to outrank modern-theme.css");
  assert.ok(css.includes(':root[data-theme="dark"]'), "Must define Dark Mode tokens");
  assert.ok(css.includes(':root[data-theme="light"]'), "Must define Light Mode tokens");
  assert.ok(css.includes("--sh-copper: var(--pc-cobalt) !important;"), "Must unify shell accent to Cobalt");
  assert.ok(css.includes("--sb-copper: var(--pc-cobalt) !important;"), "Must unify sidebar accent to Cobalt");
  assert.ok(css.includes(".erp-domain-hub-bar"), "Must style Domain Hub bar");
  assert.ok(css.includes(':root[data-floor-mode="on"]'), "Must define Shop-Floor Tablet Mode rules");
});

test("Phase 3: domain-hubs.js defines all 6 Domain Hubs and every tab panel exists in index.html", () => {
  const js = fs.readFileSync(path.join(publicDir, "domain-hubs.js"), "utf8");
  const html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");

  for (const hubId of ["sales", "purchasing", "production", "inventory", "quality", "finance"]) {
    assert.ok(js.includes(`id: "${hubId}"`), `Domain Hub "${hubId}" must be defined`);
  }

  const panelMatches = [...js.matchAll(/panel:\s*"([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.ok(panelMatches.length >= 30, "Should define at least 30 hub tabs across 6 domains");
  for (const pid of new Set(panelMatches)) {
    assert.ok(html.includes(`id="${pid}"`), `Hub tab target panel id="${pid}" must exist in index.html`);
  }
});

test("Phase 3: modern-theme.js & index.html wire Dark/Light and Shop-Floor mode toggles without breaking de-emoji", () => {
  const themeJs = fs.readFileSync(path.join(publicDir, "modern-theme.js"), "utf8");
  const html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");

  assert.ok(themeJs.includes("window.toggleThemeMode = toggleThemeMode;"), "Must expose toggleThemeMode");
  assert.ok(themeJs.includes("window.toggleFloorMode = toggleFloorMode;"), "Must expose toggleFloorMode");
  assert.ok(html.includes('id="topbar-btn-theme-mode"'), "Must include Appearance toggle in user menu");
  assert.ok(html.includes('id="topbar-btn-floor-mode"'), "Must include Shop-Floor Mode toggle in user menu");

  const sbIdx = html.indexOf("sidebar-layout.css");
  const pcIdx = html.indexOf("precision-cockpit-theme.css");
  assert.ok(sbIdx > 0 && pcIdx > sbIdx, "precision-cockpit-theme.css must load AFTER sidebar-layout.css");
  assert.ok(html.includes("/domain-hubs.js"), "index.html must load domain-hubs.js");
});

test("Phase 3: All 20 Foundry stylesheets have ZERO hardcoded dark/copper hex declarations and domain-hubs uses erpGetActivePanel", () => {
  const tokenizedFiles = [
    "cockpit-foundry.css", "dc-layout.css", "enq-layout.css", "family-po-layout.css",
    "foundry-generic.css", "foundry-inline.css", "grn-layout.css", "inspection-layout.css",
    "invoice-mfg-layout.css", "invpurch-layout.css", "login-dark.css", "mfgpo-layout.css",
    "palette-layout.css", "po-layout.css", "quote-layout.css", "scnpurch-insp.css",
    "scnpurch-layout.css", "shell-layout.css", "sidebar-layout.css", "window-foundry.css"
  ];
  const forbidden = /:\s*[^;{}]*#(101312|121614|161b19|1b221f|0f1312|232b27|1f2523|29302d|c8843a|e8a964|b07130)\b/i;
  for (const f of tokenizedFiles) {
    const css = fs.readFileSync(path.join(publicDir, f), "utf8");
    assert.ok(!forbidden.test(css), `Stylesheet ${f} still contains hardcoded Foundry dark/copper hex in declarations`);
  }

  const modernCss = fs.readFileSync(path.join(publicDir, "modern-erp-layout.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const forbiddenModern = /:\s*[^;{}]*#(0d1117|11161d|161b22|e6edf3|93c5fd|fde68a)\b/i;
  assert.ok(!forbiddenModern.test(modernCss), "modern-erp-layout.css must use var(--pc-*) tokens instead of hardcoded dark hexes");

  const hubJs = fs.readFileSync(path.join(publicDir, "domain-hubs.js"), "utf8");
  assert.ok(hubJs.includes("window.erpGetActivePanel"), "domain-hubs.js must use window.erpGetActivePanel() for active panel detection");
  assert.ok(!hubJs.includes("mo.observe(stage"), "domain-hubs.js must NOT observe the entire 8,989-node .stage subtree");

  const splitJs = fs.readFileSync(path.join(publicDir, "modern-master-split.js"), "utf8");
  assert.ok(splitJs.includes("requestAnimationFrame"), "modern-master-split.js must coalesce MutationObserver rail renders via requestAnimationFrame");

  const srvJs = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  assert.ok(srvJs.includes('require("zlib")') && srvJs.includes("gzipSync") && srvJs.includes("if-none-match"), "server.js must support gzip + ETag 304 for static assets");
});

test("Phase 3: All 21 unified transaction screens in modern-list-shell.js map to real index.html sections and DOC_REGISTER_QUERIES", () => {
  const listJs = fs.readFileSync(path.join(publicDir, "modern-list-shell.js"), "utf8");
  const html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  const srvJs = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");

  const sectionIds = [...listJs.matchAll(/sectionId:\s*"([a-z0-9-]+)"/g)].map((m) => m[1]);
  const docTypes = [...listJs.matchAll(/docType:\s*"([a-z0-9-]+)"/g)].map((m) => m[1]);

  assert.ok(sectionIds.length >= 21, `Expected at least 21 unified transaction screens, found ${sectionIds.length}`);
  for (const sid of sectionIds) {
    assert.ok(html.includes(`id="${sid}"`), `Unified screen section id="${sid}" must exist in index.html`);
  }
  for (const dt of docTypes) {
    const hasKey = srvJs.includes(`  ${dt}: {`) || srvJs.includes(`  "${dt}": {`);
    assert.ok(hasKey, `DOC_REGISTER_QUERIES in server.js must define "${dt}"`);
  }
});
