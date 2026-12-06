// Item Master units: factor must be positive when the units differ; Add Units list shows names; panel is themed.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

test("item save refuses a zero or negative factor when the units differ", () => {
  assert.match(read("server.js"), /if \(typedConvert <= 0 && measure\.toUpperCase\(\) !== purchase\.toUpperCase\(\)\) \{/);
});

test("Add Units list shows code and name", () => {
  const src = read("public/item.js");
  assert.doesNotMatch(src, /fillSelect\(measureNames, measures, "code", "code"\)/);
  assert.match(src, /`\$\{row\.code\} - \$\{row\.name\}`/);
});

test("Add Units panel is themed in modern-theme.css", () => {
  const css = read("public/modern-theme.css");
  assert.match(css, /\.measure \{\s*background: var\(--bg-panel\) !important;/);
  assert.match(css, /\.measure label \{[^}]*color: var\(--text-secondary\) !important;/);
});
