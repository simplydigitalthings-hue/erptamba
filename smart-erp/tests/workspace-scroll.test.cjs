const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Workspace Scroll: modern-theme.css does not force overflow: hidden !important on workspace sections", () => {
  const modernCss = read("public/modern-theme.css");
  const layoutCss = read("public/workspace-layout.css");

  const sectionBlockIdx = modernCss.indexOf(".item,\r\n.bom,") >= 0
    ? modernCss.indexOf(".item,\r\n.bom,")
    : modernCss.indexOf(".item,\n.bom,");
  assert.ok(sectionBlockIdx > 0, "Expected workspace section rule block in modern-theme.css");
  const sectionBlock = modernCss.slice(sectionBlockIdx, sectionBlockIdx + 1200);
  const closeIdx = sectionBlock.indexOf("}");
  const ruleBody = sectionBlock.slice(0, closeIdx);

  assert.ok(
    !/overflow\s*:\s*hidden\s*!important/i.test(ruleBody),
    "Workspace section block in @layer components must NOT declare overflow: hidden !important (it overrides @layer layout overflow-y: auto !important)"
  );
  assert.ok(
    ruleBody.includes("overflow-y: auto;"),
    "Workspace section block should default to overflow-y: auto"
  );
  assert.ok(
    layoutCss.includes("overflow-y: auto !important;"),
    "workspace-layout.css must preserve overflow-y: auto !important on .erp-workspace-window"
  );
});
