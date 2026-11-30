const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const serverJs = fs.readFileSync(path.join(root, "server.js"), "utf8");
const appJs = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
const winMgrJs = fs.readFileSync(path.join(root, "public", "window-manager.js"), "utf8");
const navShellJs = fs.readFileSync(path.join(root, "public", "nav-shell.js"), "utf8");
const wizardShellJs = fs.readFileSync(path.join(root, "public", "wizard-shell.js"), "utf8");
const labelClarityJs = fs.readFileSync(path.join(root, "public", "label-clarity.js"), "utf8");
const modernCss = fs.readFileSync(path.join(root, "public", "modern-theme.css"), "utf8");

test("UX Redesign Shell: Header, Open Tab Strip, Command Palette & Script Tags in index.html", () => {
  assert.ok(indexHtml.includes('id="btn-cmd-palette"'), "Header must include Ctrl+K quick search trigger");
  assert.ok(indexHtml.includes('id="topbar-user-pill"'), "Header must include user identity pill");
  assert.ok(indexHtml.includes('class="workspace-main"'), "Workspace must wrap tab strip and stage");
  assert.ok(indexHtml.includes('id="erp-tab-strip"'), "Workspace must include #erp-tab-strip");
  assert.ok(indexHtml.includes('id="cmd-palette-modal"'), "DOM must include #cmd-palette-modal");
  assert.ok(indexHtml.includes('/nav-shell.js?v=20261130'), "Must load nav-shell.js");
  assert.ok(indexHtml.includes('/wizard-shell.js?v=2026'), "Must load wizard-shell.js");
  assert.ok(indexHtml.includes('/label-clarity.js?v=20261130'), "Must load label-clarity.js");
});

test("UX Redesign Backend: /api/doc-register supports all 29 document workflows with tenant isolation & FY filter", () => {
  assert.ok(serverJs.includes('url.pathname === "/api/doc-register"'), "Router must expose /api/doc-register");
  assert.ok(serverJs.includes("async function handleDocRegister(req, res, url)"), "Must define handleDocRegister");

  const expectedTypes = [
    "enq", "po", "grn", "quote", "dc", "invmfg",
    "scnpurch", "invpurch", "mfgpo", "labour-po", "labour-dc-in", "labour-dc-out",
    "labour-invoice", "subcon-po", "subcon-dc-out", "subcon-dc-in", "subcon-scn",
    "subcon-invoice", "payments", "receipts", "iwo", "issue", "scngen", "ist",
    "esti", "inspection-random", "inspection-inde", "inspection-sc", "inspection-in"
  ];
  for (const key of expectedTypes) {
    assert.ok(serverJs.includes(`${key}:`) || serverJs.includes(`"${key}":`), `DOC_REGISTER_QUERIES must configure ${key}`);
  }

  const blockStart = serverJs.indexOf("const DOC_REGISTER_QUERIES");
  const blockEnd = serverJs.indexOf("async function handleDocRegister");
  const sqlBlock = serverJs.slice(blockStart, blockEnd);
  const tenantMatches = sqlBlock.match(/factory_id = \$1 AND \(\$2 = 'ALL' OR [a-z_.]+year_label = \$2\)/g) || [];
  assert.ok(tenantMatches.length >= 29, `All 29 register queries must filter by factory_id and year_label (found ${tenantMatches.length})`);
  const limitMatches = sqlBlock.match(/LIMIT 200/g) || [];
  assert.ok(limitMatches.length >= 29, "All 29 register queries must use LIMIT 200");
  assert.ok(!sqlBlock.includes("p.is_closed"), "purch_po uses p.cancl, not p.is_closed");
});

test("UX Redesign Navigation: app.js and window-manager.js expose non-destructive tab hooks", () => {
  assert.ok(appJs.includes("function dispatchMenuItem(item)"), "app.js must expose menu dispatcher");
  assert.ok(appJs.includes("if (!window.ERP_MULTI_TAB)"), "app.js must skip force-closing sibling screens when multi-tab is enabled");
  assert.ok(appJs.includes("window.ERP_NAV = { MENUS, FORM_RIGHTS, menuOff, dispatchMenuItem }"), "app.js must export window.ERP_NAV");
  assert.ok(appJs.includes(".stage > section:not([hidden])"), "Escape handler must detect active sections inside .stage");

  assert.ok(winMgrJs.includes("erp:panels-changed"), "window-manager.js must emit erp:panels-changed");
  assert.ok(winMgrJs.includes("window.erpActivatePanel = activate"), "window-manager.js must export erpActivatePanel");
  assert.ok(winMgrJs.includes("window.erpGetOpenPanels"), "window-manager.js must export erpGetOpenPanels");
});

test("UX Redesign nav-shell.js: Accordion Sidebar, Ctrl+K Palette & Tab Strip", () => {
  assert.ok(navShellJs.includes("window.ERP_MULTI_TAB = true"), "nav-shell.js must enable ERP_MULTI_TAB");
  assert.ok(navShellJs.includes("id=\"sidebar-filter\""), "Sidebar must provide live menu filter input");
  assert.ok(navShellJs.includes("id=\"sidebar-favorites\""), "Sidebar must render Quick Pins favorites");
  assert.ok(navShellJs.includes("e.ctrlKey || e.metaKey") && navShellJs.includes('"k"'), "Must bind Ctrl+K / Cmd+K");
  assert.ok(navShellJs.includes("dirtyPanels"), "Open tabs must track unsaved edits");
});

test("UX Redesign wizard-shell.js: 3-Step Wizard, All-Steps Toggle & Browse Records Drawer for Top 6 Flows", () => {
  for (const flow of ["enq:", "po:", "grn:", "quote:", '"invoice-mfg":']) {
    assert.ok(wizardShellJs.includes(flow), `WIZARD_SPECS must cover ${flow}`);
  }
  assert.ok(wizardShellJs.includes("/api/doc-register?type="), "Register drawer must query /api/doc-register");
  assert.ok(wizardShellJs.includes("All Steps View"), "Wizard bar must offer All Steps View toggle");
  assert.ok(wizardShellJs.includes("Browse Records"), "Wizard bar must offer Browse Records drawer trigger");
  assert.ok(wizardShellJs.includes("[F5] Item Master"), "Wizard bar must offer clickable Item Master shortcut");
  assert.ok(wizardShellJs.includes("Document Summary"), "Step 3 must render live Document Summary review card");
  assert.ok(wizardShellJs.includes("const BROWSE_ONLY_SPECS ="), "wizard-shell.js must define BROWSE_ONLY_SPECS");
  assert.ok(wizardShellJs.includes("function enhanceBrowseHeader("), "wizard-shell.js must define enhanceBrowseHeader");
  assert.ok(wizardShellJs.includes('id="erp-reg-year"'), "Register drawer must include Financial Year filter dropdown");
  assert.ok(wizardShellJs.includes("erp-reg-print-btn"), "Register drawer must include quick Print action");
  assert.ok(appJs.includes("erp:form-opened"), "app.js must emit erp:form-opened on dispatchMenuItem");
  assert.ok(wizardShellJs.includes("const FIRST_SELECTION_MAP ="), "wizard-shell.js must define FIRST_SELECTION_MAP");
  assert.ok(wizardShellJs.includes("function startFormFresh(") && wizardShellJs.includes("function focusFirstSelection(") && wizardShellJs.includes("function enableEnterNextField("), "wizard-shell.js must provide startFormFresh, focusFirstSelection, and enableEnterNextField");
  assert.ok(wizardShellJs.includes("function validateStep(") && wizardShellJs.includes("function tryGoToStep(") && wizardShellJs.includes('nextBtn.style.setProperty("display", "none", "important")'), "wizard-shell.js must enforce step validation and hide Next Step on last step");
  assert.ok(wizardShellJs.includes("const NEXT_FLOW_MAP =") && wizardShellJs.includes("function ensurePostSaveModal(") && wizardShellJs.includes("function openPostSaveModal(") && wizardShellJs.includes("function attachSaveObserver(") && wizardShellJs.includes("function installSaveFetchHook("), "wizard-shell.js must implement 3-option Post-Save Workflow Modal and /api/*/save fetch hook");
  assert.ok(wizardShellJs.includes("section.hidden = true;") && wizardShellJs.includes("window.erpActivatePanel(section)"), "wizard-shell.js must close completed screen and bring next-step screen to front");
  assert.ok(modernCss.includes(".erp-start-pulse") && modernCss.includes(".erp-wiz-next[hidden]") && modernCss.includes(".erp-wiz-error") && modernCss.includes(".erp-post-save-panel"), "modern-theme.css must style .erp-start-pulse, .erp-wiz-next[hidden], .erp-wiz-error, and .erp-post-save-panel");
});

test("UX Redesign label-clarity.js & modern-theme.css: Required vs Optional & Complete Styling", () => {
  assert.ok(labelClarityJs.includes("optBadge.textContent = \"(Optional)\""), "label-clarity.js must convert legacy * prefixes into (Optional)");
  assert.ok(labelClarityJs.includes("req-star"), "label-clarity.js must attach red required stars");
  assert.ok(labelClarityJs.includes("Required field"), "label-clarity.js must normalize Optional Fields legends");

  for (const cls of [".cmd-palette-trigger", ".erp-tab-strip", ".erp-wizard-bar", ".erp-register-panel", ".wiz-step-hidden", ".opt-tag", ".req-star", ".erp-wiz-items-bridge", ".erp-grid-add-bar", ".erp-btn-add-line", ".erp-row-del", ".erp-lbl-wrap"]) {
    assert.ok(modernCss.includes(cls), `modern-theme.css must define ${cls}`);
  }
});

test("UX Redesign Add Item & Step 1 Bridge: PO, Enquiry, Quote, DC & Wizard Shell", () => {
  const poJs = fs.readFileSync(path.join(root, "public", "po.js"), "utf8");
  const enqJs = fs.readFileSync(path.join(root, "public", "enq.js"), "utf8");
  const quoteJs = fs.readFileSync(path.join(root, "public", "quote.js"), "utf8");
  const dcJs = fs.readFileSync(path.join(root, "public", "dc.js"), "utf8");

  assert.ok(poJs.includes("id=\"po-btn-add-line\"") && poJs.includes("if (blank && lines.length === 0) lines.push(emptyLine())"), "po.js must render + Add Item button and seed Row 1 on New");
  assert.ok(enqJs.includes("id=\"enq-btn-add-line\"") && enqJs.includes("if (blank && lines.length === 0) lines.push(emptyLine())"), "enq.js must render + Add Item button and seed Row 1 on New");
  assert.ok(poJs.includes("data-del=\"") && enqJs.includes("data-del=\""), "PO and Enquiry grids must provide per-row delete buttons");
  assert.ok(indexHtml.includes('id="quote-btn-add-line"') && quoteJs.includes("quote-btn-add-line"), "Quotation must provide + Add Item button");
  assert.ok(indexHtml.includes('id="dc-btn-add-line"') && dcJs.includes("dc-btn-add-line"), "Delivery Challan must provide + Add Item button");
  assert.ok(wizardShellJs.includes("erp-wiz-items-bridge") && wizardShellJs.includes("+ Add Items (Step 2) ->"), "wizard-shell.js must render Step 1 items summary and jump button");
  assert.ok(wizardShellJs.includes("erp-wiz-review-box") && !wizardShellJs.includes("erp-wiz-review-card"), "wizard-shell.js must use .erp-wiz-review-box (never -card) so workspace-layout.js does not expand hidden steps");
  assert.ok(wizardShellJs.includes("const bridgeJumpBtn = itemsBridge.querySelector") && !wizardShellJs.includes("itemsBridge.innerHTML = `\n        <div class=\"erp-wiz-bridge-info\">"), "wizard-shell.js must keep a persistent jump button across updates so blur/change never drops clicks");
  assert.ok(poJs.includes('event.target.closest("[data-code]")') && enqJs.includes('event.target.closest("[data-code]")'), "po.js and enq.js must open item picker on Item Code click");
  assert.ok(labelClarityJs.includes("erp-lbl-wrap") && labelClarityJs.includes('document.addEventListener("erp:panels-changed", run)') && labelClarityJs.includes('document.querySelectorAll("label")'), "label-clarity.js must normalize labels across document, wrap inline, and re-run on panel changes");
});

test("UX Redesign HTML Structure: All core sections sit cleanly inside #main-window and .stage with balanced tags", () => {
  const lines = indexHtml.split(/\r?\n/);
  const stack = [];
  const voidTags = new Set(["meta","link","input","br","hr","img","source","wbr","col","param","area","base","embed","track"]);
  const tracked = {};
  for (let i = 0; i < lines.length; i++) {
    const re = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g;
    let m;
    while ((m = re.exec(lines[i]))) {
      const isClose = m[1] === "/";
      const tag = m[2].toLowerCase();
      if (voidTags.has(tag) || m[3].endsWith("/")) continue;
      if (!isClose) {
        const idM = m[3].match(/id=["']([^"']+)["']/i);
        const entry = { tag, id: idM ? idM[1] : "" };
        if (entry.id && ["enq","po","grn","quote","dc","invoice-mfg"].includes(entry.id)) {
          tracked[entry.id] = stack.map((s) => s.id || s.tag);
        }
        stack.push(entry);
      } else {
        const idx = stack.map((x) => x.tag).lastIndexOf(tag);
        assert.notStrictEqual(idx, -1, `Unexpected closing </${tag}> at line ${i + 1}`);
        const popped = stack.splice(idx);
        assert.strictEqual(popped.length, 1, `Mismatched closing </${tag}> at line ${i + 1}`);
      }
    }
  }
  assert.strictEqual(stack.length, 0, "index.html must have zero unclosed tags");
  for (const id of ["enq","po","grn","quote","dc","invoice-mfg"]) {
    assert.ok(tracked[id] && tracked[id].includes("main-window"), `#${id} must remain nested inside #main-window`);
  }
});
