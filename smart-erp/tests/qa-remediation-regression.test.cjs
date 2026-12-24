"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("B1: DOC_REGISTER_QUERIES.enq safely casts text tot_val and po uses Fulfilled status", async () => {
  const serverSrc = read("server.js");
  assert.ok(serverSrc.includes("DOC_REGISTER_QUERIES = {"), "DOC_REGISTER_QUERIES must exist");
  assert.ok(
    !/COALESCE\(e\.tot_val,\s*0\)/.test(serverSrc),
    "enq register query must not run COALESCE(text, integer)"
  );
  assert.ok(
    serverSrc.includes("REPLACE(TRIM(COALESCE(e.tot_val, '')), ',', '') ~ '^-?[0-9]+(\\.[0-9]+)?$'"),
    "enq register query must guard numeric cast with regex"
  );
  assert.ok(
    serverSrc.includes("WHEN p.potally IS TRUE THEN 'Fulfilled'"),
    "po register query must emit Fulfilled for tallied POs"
  );

  // Verify the actual SQL expression against isolated Docker Postgres 16 (5434) if reachable
  const pgUrl = process.env.DATABASE_URL || "postgres://smart:smart@127.0.0.1:5434/smart";
  const pool = new Pool({ connectionString: pgUrl, connectionTimeoutMillis: 2000 });
  try {
    const res = await pool.query(
      `SELECT CASE WHEN REPLACE(TRIM(COALESCE(v, '')), ',', '') ~ '^-?[0-9]+(\\.[0-9]+)?$'
                   THEN REPLACE(TRIM(COALESCE(v, '')), ',', '')::numeric ELSE 0::numeric END AS total
       FROM (VALUES ('1,250.50'), (''), (NULL), ('N/A'), ('-42')) AS t(v)`
    );
    assert.deepEqual(
      res.rows.map((r) => Number(r.total)),
      [1250.5, 0, 0, 0, -42]
    );
  } catch (err) {
    if (err && /ECONNREFUSED|timeout/i.test(err.message)) {
      return;
    }
    throw err;
  } finally {
    await pool.end().catch(() => {});
  }
});

test("B2, B3, B6, B8, C4: wizard-shell.js removes blind 1200ms reset, false save modal, leaks, and enforces 1-CTA + Editing pill", () => {
  const wiz = read("public/wizard-shell.js");

  const startFnIdx = wiz.indexOf("function startFormFresh(");
  const startFnEnd = wiz.indexOf("const FORM_TO_SECTION_MAP", startFnIdx);
  assert.ok(startFnIdx !== -1 && startFnEnd > startFnIdx, "startFormFresh must exist");
  const startFnBody = wiz.slice(startFnIdx, startFnEnd);
  assert.ok(!startFnBody.includes("1200"), "blind 1200ms timeout must be removed from startFormFresh");
  assert.ok(startFnBody.includes("erp:browse-select"), "startFormFresh must abort if browse record is selected");
  assert.ok(startFnBody.includes('openingNew === "1"'), "startFormFresh must honor async opener readiness");

  assert.ok(wiz.includes("verifiedSaveAt"), "attachSaveObserver must track verified save timestamps");
  assert.ok(wiz.includes("erp:save-aborted"), "attachSaveObserver must abort pending modal on cancelled save");
  assert.ok(wiz.includes("#ask-no"), "cancel button click must clear pending save state");

  assert.ok(wiz.includes("mfgpo: { nextForm: \"frmDC\""), "NEXT_FLOW_MAP must define mfgpo -> frmDC");
  assert.ok(wiz.includes("getMfgPoContext"), "mfgpo customNext must call getMfgPoContext");
  assert.ok(wiz.includes("openDcFromMfgPo"), "mfgpo customNext must call openDcFromMfgPo");

  assert.ok(/finally\s*\{[\s\S]*?window\._erpCarryForwardActive\s*=\s*false;/.test(wiz), "_erpCarryForwardActive must reset in finally");

  assert.ok(wiz.includes('label = "Editing";'), "syncStatusPill must use Editing label");
  assert.ok(!wiz.includes('"Draft / Edit"'), "legacy Draft / Edit label must be removed");
  assert.ok(wiz.includes('saveBtn.classList.toggle("erp-btn-primary"'), "setStep must enforce 1 primary CTA");
  assert.ok(wiz.includes("fulfilled"), "matchesStatus must include fulfilled");
});

test("B4: window-manager.js resolves string IDs and cashflow/mfgpo/receipts pass DOM elements", () => {
  const wm = read("public/window-manager.js");
  assert.ok(/if\s*\(\s*typeof panel\s*===\s*["']string["']\s*\)\s*panel\s*=\s*document\.getElementById\(panel\)/.test(wm));

  const cf = read("public/cashflow.js");
  assert.ok(cf.includes("window.erpActivatePanel(hub)"));
  assert.ok(!cf.includes('window.erpActivatePanel("cashflow-hub")'));

  const mfg = read("public/mfgpo.js");
  assert.ok(mfg.includes("window.erpActivatePanel(dom.section)"));
  assert.ok(!mfg.includes('window.erpActivatePanel("mfgpo")'));

  const recp = read("public/receipts.js");
  assert.ok(recp.includes("window.erpActivatePanel(sec)"));
  assert.ok(!recp.includes('window.erpActivatePanel("receipts")'));
});

test("B5, B6, B7, B9, C4: Invoice/Cashflow/DC/MfgPO/Quote carry-forward, multi-tab guards, async awaits, isSaving guards", () => {
  const inv = read("public/invoice-mfg.js");
  assert.ok(inv.includes('partyType: "Customer"'), "getInvoiceMfgContext must emit partyType");
  assert.ok(inv.includes("partyName:"), "getInvoiceMfgContext must emit partyName");
  assert.ok(inv.includes("amount:"), "getInvoiceMfgContext must emit amount");
  assert.ok(inv.includes("refNo:"), "getInvoiceMfgContext must emit refNo");
  assert.ok(inv.includes("if (!window.ERP_MULTI_TAB)"), "openInvoiceMfg must guard legacy close*() calls on !window.ERP_MULTI_TAB");
  assert.ok(!/openInvoiceMfgFromDc[\s\S]{0,600}350/.test(inv), "openInvoiceMfgFromDc must not rely on 350ms setTimeout race");
  assert.ok(inv.includes("await loadCustomerDcs("), "openInvoiceMfgFromDc must await loadCustomerDcs");
  assert.ok(inv.includes("await loadDcLines("), "openInvoiceMfgFromDc must await loadDcLines");

  const cf = read("public/cashflow.js");
  assert.ok(cf.includes("syncSingleVoucherPreview("), "cashflow.js must call syncSingleVoucherPreview");
  assert.ok(!/\bupdatePreview\(/.test(cf), "cashflow.js must not call nonexistent updatePreview()");

  const mfg = read("public/mfgpo.js");
  assert.ok(mfg.includes("window.getMfgPoContext ="), "mfgpo.js must export window.getMfgPoContext");

  const dc = read("public/dc.js");
  assert.ok(dc.includes("window.openDcFromMfgPo ="), "dc.js must export window.openDcFromMfgPo");
  assert.ok(dc.includes("function renderStep3Summary("), "dc.js must define renderStep3Summary");
  assert.ok(dc.includes(".erp-dc-step3-panel"), "dc.js must populate .erp-dc-step3-panel");

  for (const mod of ["public/enq.js", "public/po.js", "public/grn.js", "public/quote.js", "public/dc.js", "public/invoice-mfg.js"]) {
    const src = read(mod);
    assert.ok(/\blet\s+isSaving\s*=\s*false;/.test(src), `${mod} must declare isSaving guard`);
    assert.ok(/if\s*\(\s*isSaving\s*\)\s*return;/.test(src), `${mod} save handler must short-circuit while isSaving`);
  }

  const quote = read("public/quote.js");
  assert.ok(quote.includes('quote-row-del erp-row-del'), "quote-row-del must include erp-row-del class");
  assert.ok(quote.indexOf("quote-row-amt") < quote.indexOf("quote-row-del"), "Delete button must sit in trailing column after Amount");
});

test("B10, B11, C4: packing-hub Escape/[hidden], username input uppercasing, theme menu keep-open, nav-shell Ctrl+K & tab strip", () => {
  const html = read("public/index.html");
  const packingTag = html.match(/<section\s+id="packing-hub"[^>]*>/);
  assert.ok(packingTag, "#packing-hub section must exist");
  assert.ok(!/display:\s*flex/i.test(packingTag[0]), "#packing-hub must not hardcode inline display:flex");
  assert.ok(!/z-index:\s*1070/i.test(packingTag[0]), "#packing-hub must not hardcode inline z-index:1070");

  const packingJs = read("public/packing.js");
  assert.ok(packingJs.includes('removeAttribute("hidden")'));
  assert.ok(packingJs.includes('setAttribute("hidden", "true")'));

  const appJs = read("public/app.js");
  assert.ok(appJs.includes("window.closePackingHub"));
  assert.ok(!/allowedUserChar|upperLetter/.test(appJs), "username box keeps what is typed, so email usernames work");
  assert.ok(appJs.includes("#btn-toggle-theme"));

  const navShell = read("public/nav-shell.js");
  assert.ok(navShell.includes("lastTabSnapshot"));
  assert.ok(navShell.includes("Sales Invoice"));
});

test("C1, C2, C3, C4, C5: CSS cascade fix, #receipts containment, optional groups, GRN label, stray variation selector cleanup", () => {
  const wsCss = read("public/workspace-layout.css");
  const layerStart = wsCss.indexOf("@layer layout {");
  const legacyMediaIdx = wsCss.indexOf("@layer legacy {\r\n@media screen and (max-width: 1024px)") !== -1
    ? wsCss.indexOf("@layer legacy {\r\n@media screen and (max-width: 1024px)")
    : wsCss.indexOf("@layer legacy {\n@media screen and (max-width: 1024px)");
  assert.ok(layerStart !== -1 && legacyMediaIdx > layerStart, "responsive overrides must sit in @layer legacy after @layer layout so !important outranks @layer components");

  const themeCss = read("public/modern-theme.css");
  assert.ok(themeCss.includes("#packing-hub[hidden]") && themeCss.includes("display: none !important;"));
  assert.ok(themeCss.includes("#recp-bills-container") && themeCss.includes("overflow-x: auto !important;"));

  const html = read("public/index.html");
  assert.ok(/<label\s+for="grn-date-time"/.test(html), "#grn-date-time must have an associated label");
  assert.ok(!html.includes("For Total Quote Value, Double Click the above box"), "legacy quote hint must be removed");
  assert.ok(!/\ufe0f/.test(html), "No stray variation selector-16 characters should remain in index.html");

  for (const secId of ["po", "grn", "invoice-mfg"]) {
    const start = html.indexOf(`<section id="${secId}"`);
    const end = html.indexOf("</section>", start);
    assert.ok(start !== -1 && end !== -1, `Section #${secId} must exist`);
    const slice = html.slice(start, end);
    assert.ok(/<details\s+class="erp-optional-group"/.test(slice), `#${secId} must include .erp-optional-group`);
  }
});

test("R2-1: server.js contains zero purchase.vendor_code / inv_no / vendor_name queries and live SQL queries succeed", async () => {
  const serverSrc = read("server.js");
  assert.ok(
    !serverSrc.includes('["purchase", "vendor_code"'),
    "vendorUsed must reference purchase.vendorcode, not vendor_code"
  );
  // Inspect every SQL template literal querying `purchase` directly
  const sqlLiterals = [];
  for (const m of serverSrc.matchAll(/`([^`]*)`/g)) {
    const body = m[1];
    if (/\bFROM\s+purchase\b/i.test(body)) sqlLiterals.push(body);
  }
  assert.ok(sqlLiterals.length > 0, "Expected SQL queries on purchase in server.js");
  for (const sql of sqlLiterals) {
    const cleaned = sql
      .replace(/\bAS\s+inv_no\b/gi, "")
      .replace(/\b[a-z]+\.(vendor_code|vendor_name)\b/gi, (full) => {
        const prefix = full.split(".")[0].toLowerCase();
        return prefix === "p" ? full : "";
      })
      .replace(/SELECT\s+vendor_code\s+FROM\s+vendor[\s\S]*?\)/gi, "");
    assert.ok(
      !/\b(vendor_code|inv_no|vendor_name)\b/i.test(cleaned),
      `Unqualified/invalid purchase column reference in SQL: ${sql.slice(0, 160)}`
    );
  }

  const pgUrl = process.env.DATABASE_URL || "postgres://smart:smart@127.0.0.1:5434/smart";
  const pool = new Pool({ connectionString: pgUrl, connectionTimeoutMillis: 2000 });
  try {
    await pool.query(
      `SELECT purchid AS id, invno AS inv_no, to_char(invdate, 'YYYY-MM-DD') AS inv_date, vendorcode AS party_id, balance AS pending
       FROM purchase WHERE factory_id = 1 AND year_label = '2026-27' AND balance > 0 AND invno IS NOT NULL AND invno <> '' AND invno <> 'Nil' LIMIT 1`
    );
    await pool.query(
      `SELECT p.purchid AS "billId", p.invno AS "billNo", to_char(p.invdate, 'YYYY-MM-DD') AS "billDate", p.totval AS "billAmount", p.balance AS "pendingBalance"
       FROM purchase p LEFT JOIN vendor v ON v.factory_id = p.factory_id AND v.year_label = p.year_label AND v.vendor_code = p.vendorcode
       WHERE p.factory_id = 1 AND p.year_label = '2026-27' AND (p.vendorcode = 1 OR v.vendor_name = '') AND p.balance > 0 LIMIT 1`
    );
    await pool.query(
      `SELECT COALESCE(SUM(balance), 0) AS bal FROM purchase WHERE factory_id = 1 AND year_label = '2026-27' AND vendorcode = 1`
    );
  } catch (err) {
    if (err && /ECONNREFUSED|timeout/i.test(err.message)) return;
    throw err;
  } finally {
    await pool.end().catch(() => {});
  }
});

test("R2-2: wizard-shell.js suppresses #info synchronously on verified save and clears #info save alerts when Post-Save opens", () => {
  const wiz = read("public/wizard-shell.js");
  assert.ok(wiz.includes("function setSuppressSaveAlert("), "wizard-shell.js must define setSuppressSaveAlert");
  const hookStart = wiz.indexOf("function installSaveFetchHook(");
  const hookEnd = wiz.indexOf("function init(", hookStart);
  const hookBody = wiz.slice(hookStart, hookEnd);
  const syncSuppressIdx = hookBody.indexOf("setSuppressSaveAlert(true");
  const cloneJsonIdx = hookBody.indexOf("cloned.json()");
  assert.ok(
    syncSuppressIdx !== -1 && cloneJsonIdx !== -1 && syncSuppressIdx < cloneJsonIdx,
    "installSaveFetchHook must set _erpSuppressSaveAlert synchronously before cloned.json().then()"
  );
  const openPsStart = wiz.indexOf("function openPostSaveModal(");
  const openPsEnd = wiz.indexOf("const verifiedSaveAt", openPsStart);
  const openPsBody = wiz.slice(openPsStart, openPsEnd);
  assert.ok(
    openPsBody.includes('document.getElementById("info")') && openPsBody.includes("info-ok"),
    "openPostSaveModal must dismiss any visible save-confirmation #info alert"
  );
});

test("R2-3 & R2-4: invoice-mfg.js resets GST summary in renderNote(), and cashflow.js populates banks/parties on direct carry-forward", () => {
  const inv = read("public/invoice-mfg.js");
  assert.ok(inv.includes("function renderGstSummaryFromNote("), "invoice-mfg.js must define renderGstSummaryFromNote");
  const renderNoteIdx = inv.indexOf("function renderNote(");
  const refreshIdx = inv.indexOf("async function refreshCorresCount(", renderNoteIdx);
  const renderNoteBody = inv.slice(renderNoteIdx, refreshIdx);
  assert.ok(
    renderNoteBody.includes("renderGstSummaryFromNote(null)") && renderNoteBody.includes("renderGstSummaryFromNote(note)"),
    "renderNote must update GST summary fields for both null and loaded notes"
  );

  const cf = read("public/cashflow.js");
  assert.ok(cf.includes("async function ensurePartiesLoaded("), "cashflow.js must define ensurePartiesLoaded");
  const openHubIdx = cf.indexOf("window.openCashflowHub =");
  const closeHubIdx = cf.indexOf("window.closeCashflowHub =", openHubIdx);
  const openHubBody = cf.slice(openHubIdx, closeHubIdx);
  assert.ok(openHubBody.includes("ensurePartiesLoaded()"), "openCashflowHub must load parties and banks");
  const saveSingleIdx = cf.indexOf("async function saveSingleVoucher(");
  const saveSingleBody = cf.slice(saveSingleIdx, saveSingleIdx + 1200);
  assert.ok(saveSingleBody.includes("await ensurePartiesLoaded()"), "saveSingleVoucher must await ensurePartiesLoaded before partyId lookup");
});

test("R2-5 & R2-6: modal Escape/focus/z-index fixes and scnpurch.js cardVendor + isSaving guard", () => {
  const html = read("public/index.html");
  const packingTag = html.match(/<section\s+id="packing-hub"[^>]*>/);
  // Packing Slip is a workspace screen (a Sales & Dispatch hub tab), not a pop-up: it gets a tab and is parked when another screen opens.
  assert.ok(packingTag && !/erp-workspace-modal|role="dialog"/.test(packingTag[0]), "#packing-hub must be a normal workspace panel, not a dialog");

  const wm = read("public/window-manager.js");
  assert.ok(!wm.includes('"packing-hub"'), "window-manager.js must stack and park packing-hub like other screens");

  const packingJs = read("public/packing.js");
  assert.ok(packingJs.includes("window.erpActivatePanel(modal)"), "openPackingHub must bring #packing-hub to the front through the window manager");

  const expJs = read("public/export-center.js");
  assert.ok(expJs.includes("erpTrapFocus(modal, restoreEl)"), "openExportCenter must trap and move focus into #export-center-modal");

  const wiz = read("public/wizard-shell.js");
  assert.ok(wiz.includes('if (e.key === "Escape" && !moreMenuEl.hidden)'), "moreMenuEl must only stopPropagation on Escape when visible");

  const scn = read("public/scnpurch.js");
  assert.ok(!/\bcardVendor\b/.test(scn), "scnpurch.js must not reference undeclared cardVendor");
  assert.ok(/\blet\s+isSaving\s*=\s*false;/.test(scn) && /if\s*\(\s*isSaving\s*\)\s*return;/.test(scn), "scnpurch.js must guard doSave with isSaving");
});

test("R3-1: wizard-shell.js ignores unmapped erp:form-opened forms so open wizards are not reset or focus-stolen", () => {
  const wiz = read("public/wizard-shell.js");
  const idx = wiz.indexOf('document.addEventListener("erp:form-opened", (e) =>');
  assert.ok(idx !== -1, "erp:form-opened listener must exist in wizard-shell.js");
  const listenerSlice = wiz.slice(idx, idx + 500);
  assert.ok(
    /if\s*\(\s*formName\s*&&\s*!mappedId\s*\)\s*return;/.test(listenerSlice),
    "erp:form-opened must return immediately when formName is non-empty and unmapped in FORM_TO_SECTION_MAP"
  );
  assert.ok(!wiz.includes('frmPackingSlip:'), "frmPackingSlip must remain an unmapped overlay");
});

test("R3-2: server.js dcinv queries in handleAdvAdjustBills & handleAdvAdjustSave use dcinvid/custid and pass live Postgres check", async () => {
  const serverSrc = read("server.js");
  const billsStart = serverSrc.indexOf("async function handleAdvAdjustBills(");
  const billsEnd = serverSrc.indexOf("async function handleAdvAdjustGet(", billsStart);
  const billsBody = serverSrc.slice(billsStart, billsEnd);
  assert.ok(billsBody.includes("d.dcinvid"), "handleAdvAdjustBills must select/order by d.dcinvid");
  assert.ok(!/\binvid\b/i.test(billsBody), "handleAdvAdjustBills must not reference invalid dcinv.invid");
  assert.ok(!/\bcustname\b/i.test(billsBody), "handleAdvAdjustBills must not reference invalid dcinv.custname");

  const saveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const saveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", saveStart);
  const saveBody = serverSrc.slice(saveStart, saveEnd);
  assert.ok(saveBody.includes("dcinvid"), "handleAdvAdjustSave must reference dcinvid");
  assert.ok(!/\binvid\b/i.test(saveBody), "handleAdvAdjustSave must not reference invalid dcinv.invid");
  assert.ok(!/\bcustname\b/i.test(saveBody), "handleAdvAdjustSave must not reference invalid dcinv.custname");

  // Scan every SQL template literal querying dcinv across server.js
  for (const m of serverSrc.matchAll(/`([^`]*)`/g)) {
    const sql = m[1];
    if (/\b(FROM|UPDATE)\s+dcinv\b/i.test(sql)) {
      assert.ok(!/\binvid\b/i.test(sql), `Invalid dcinv.invid reference in SQL: ${sql.slice(0, 140)}`);
      assert.ok(!/\bcustname\b/i.test(sql), `Invalid dcinv.custname reference in SQL: ${sql.slice(0, 140)}`);
    }
  }

  const pgUrl = process.env.DATABASE_URL || "postgres://smart:smart@127.0.0.1:5434/smart";
  const pool = new Pool({ connectionString: pgUrl, connectionTimeoutMillis: 2000 });
  try {
    const res = await pool.query(
      `SELECT d.dcinvid AS "billId",
              COALESCE(NULLIF(d.invno, ''), d.dcno) AS "billNo",
              to_char(COALESCE(d.invdate, d.dcdate), 'YYYY-MM-DD') AS "billDate",
              d.totval AS "billAmount",
              d.balance AS "pendingBalance"
       FROM dcinv d
       LEFT JOIN customer c ON c.factory_id = d.factory_id AND c.year_label = d.year_label AND c.cust_id = d.custid
       WHERE d.factory_id = 1 AND d.year_label = '2026-27'
         AND (d.custid = 1 OR c.cust_name = 'Jaineel Bharani') AND d.balance > 0
       ORDER BY d.dcinvid ASC`
    );
    assert.ok(res.rows.some((r) => r.billNo === "DC-TEST-2653"), "Live dcinv query must return DC-TEST-2653 for custid=1");
  } catch (err) {
    if (err && /ECONNREFUSED|timeout/i.test(err.message)) return;
    throw err;
  } finally {
    await pool.end().catch(() => {});
  }
});

test("R3-3: cashflow.js openBillMatcher and Tab 5 advance load use valid API query parameters", () => {
  const cf = read("public/cashflow.js");
  assert.ok(!cf.includes("vendorCode="), "cashflow.js must not send invalid ?vendorCode= to /api/payments/bills");
  assert.ok(!cf.includes("custId="), "cashflow.js must not send invalid ?custId= to /api/receipts/bills");
  assert.ok(cf.includes("/api/payments/bills?type=Purchase&payeeId="), "Vendor bill matcher must query ?type=Purchase&payeeId=");
  assert.ok(cf.includes("/api/receipts/bills?type=Sales&payerId="), "Customer bill matcher must query ?type=Sales&payerId=");
  assert.ok(cf.includes("/api/adv-adjust/bills?isExpense="), "Tab 5 Advance Adjustments must pass isExpense/type/partyId/partyName");
  assert.ok(cf.includes("partyId="), "Tab 5 Advance Adjustments must pass partyId");
});

test("R3-4: #cf-bill-matcher-drawer sits at body root outside #cashflow-hub stacking context", () => {
  const html = read("public/index.html");
  const hubStart = html.indexOf('<section id="cashflow-hub"');
  const hubEnd = html.indexOf("</section>", hubStart);
  assert.ok(hubStart !== -1 && hubEnd !== -1, "#cashflow-hub section must exist");
  const hubSlice = html.slice(hubStart, hubEnd);
  assert.ok(!hubSlice.includes('id="cf-bill-matcher-drawer"'), "#cf-bill-matcher-drawer must NOT be nested inside #cashflow-hub");

  const mainEnd = html.indexOf('<div id="ask"');
  const drawerIdx = html.indexOf('id="cf-bill-matcher-drawer"');
  assert.ok(drawerIdx > mainEnd, "#cf-bill-matcher-drawer must sit outside #main-window directly under body");

  const css = read("public/modern-theme.css");
  assert.ok(css.includes(".cf-drawer-overlay[hidden]") && css.includes(".cf-drawer-close-btn"), "modern-theme.css must style hidden drawer overlay and close button");
});

test("R4-1: server.js dcsubconincoming queries join supplier for supp_name (never dcsubconincoming.suppname) and handleAdvAdjustSave supports SubContract", async () => {
  const serverSrc = read("server.js");
  const billsStart = serverSrc.indexOf("async function handleAdvAdjustBills(");
  const billsEnd = serverSrc.indexOf("async function handleAdvAdjustGet(", billsStart);
  const billsBody = serverSrc.slice(billsStart, billsEnd);
  assert.ok(billsBody.includes("LEFT JOIN supplier s"), "handleAdvAdjustBills SubContract must LEFT JOIN supplier s");
  assert.ok(billsBody.includes("s.supp_name"), "handleAdvAdjustBills SubContract must filter on s.supp_name");
  assert.ok(!/\bsuppname\b/i.test(billsBody), "handleAdvAdjustBills must not reference invalid dcsubconincoming.suppname");

  const saveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const saveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", saveStart);
  const saveBody = serverSrc.slice(saveStart, saveEnd);
  assert.ok(
    saveBody.includes('else if (type === "SubContract")') && saveBody.includes("UPDATE dcsubconincoming"),
    "handleAdvAdjustSave must support SubContract in both Auto Bill and Manual Bill"
  );
  assert.ok(!/\bsuppname\b/i.test(saveBody), "handleAdvAdjustSave must not reference invalid dcsubconincoming.suppname");

  for (const m of serverSrc.matchAll(/`([^`]*)`/g)) {
    const sql = m[1];
    if (/\b(FROM|UPDATE)\s+dcsubconincoming\b/i.test(sql)) {
      const strippedAlias = sql.replace(/\bs\.supp_name\s+as\s+suppname\b/gi, "");
      assert.ok(!/\bsuppname\b/i.test(strippedAlias), `Invalid dcsubconincoming.suppname reference in SQL: ${sql.slice(0, 140)}`);
    }
  }

  const pgUrl = process.env.DATABASE_URL || "postgres://smart:smart@127.0.0.1:5434/smart";
  const pool = new Pool({ connectionString: pgUrl, connectionTimeoutMillis: 2000 });
  try {
    const res = await pool.query(
      `SELECT d.dcid AS "billId", d.invno AS "billNo",
              to_char(d.invdate, 'YYYY-MM-DD') AS "billDate",
              d.totval AS "billAmount", d.balance AS "pendingBalance"
       FROM dcsubconincoming d
       LEFT JOIN supplier s ON s.factory_id = d.factory_id AND s.year_label = d.year_label AND s.supp_id = d.suppid
       WHERE d.factory_id = 1 AND d.year_label = '2026-27'
         AND (d.suppid = 2 OR s.supp_name = 'Deep Enterprise') AND d.balance > 0
         AND d.invno IS NOT NULL AND d.invno <> '' AND d.invno <> 'Nil'
       ORDER BY d.dcid ASC`
    );
    assert.ok(res.rows.some((r) => r.billNo === "INV-SC-1793955535285"), "Live SubContract query must return INV-SC-1793955535285 for Deep Enterprise");
  } catch (err) {
    if (err && /ECONNREFUSED|timeout/i.test(err.message)) return;
    throw err;
  } finally {
    await pool.end().catch(() => {});
  }
});

test("R4-2: public/cashflow.js wires #cf-aa-btn-commit to POST /api/adv-adjust/save and surfaces Tab 5 API errors", () => {
  const cf = read("public/cashflow.js");
  assert.ok(cf.includes('el("cf-aa-btn-commit")?.addEventListener("click"'), "cashflow.js must bind #cf-aa-btn-commit click handler");
  assert.ok(cf.includes('fetch("/api/adv-adjust/save"'), "cashflow.js must submit Tab 5 settlement to POST /api/adv-adjust/save");
  assert.ok(cf.includes("selectedBills"), "cashflow.js must pass selectedBills array to /api/adv-adjust/save");
  assert.ok(cf.includes("adjustAmount"), "cashflow.js selectedBills items must use adjustAmount field");
  assert.ok(cf.includes("if (!advRes.ok)") && cf.includes("if (!billRes.ok)"), "Tab 5 loader must surface !advRes.ok and !billRes.ok errors instead of swallowing them");

  const html = read("public/index.html");
  assert.ok(html.includes('id="cf-aa-btn-commit"') && html.includes('id="cf-aa-status"'), "index.html must include #cf-aa-btn-commit and #cf-aa-status");
  assert.ok(!html.includes('/cashflow.js?v=20261203_r3"'), "index.html must bump cashflow.js cache-buster past _r3");
});

test("R4-3: public/cashflow.js wires #cf-drawer-chk-all to toggle matcher checkboxes and update drawer total", () => {
  const cf = read("public/cashflow.js");
  assert.ok(cf.includes('el("cf-drawer-chk-all")?.addEventListener("change"'), "cashflow.js must bind #cf-drawer-chk-all change listener");
  assert.ok(cf.includes("function updateDrawerAllocationSummary("), "cashflow.js must define updateDrawerAllocationSummary");
  assert.ok(cf.includes(".cf-drawer-bill-chk"), "cashflow.js must toggle .cf-drawer-bill-chk checkboxes");
  assert.ok(cf.includes("cf-drawer-alloc-amt"), "updateDrawerAllocationSummary must update #cf-drawer-alloc-amt");
});

test("R5-1: handleAdvAdjustSave enforces finite positive amounts, Manual Bill sum/bounds validation, and tenant scoping", () => {
  const serverSrc = read("server.js");
  const saveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const saveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", saveStart);
  assert.ok(saveStart !== -1 && saveEnd !== -1, "handleAdvAdjustSave must exist in server.js");
  const saveBody = serverSrc.slice(saveStart, saveEnd);

  assert.ok(saveBody.includes("!Number.isFinite(amount) || amount <= 0"), "handleAdvAdjustSave must reject non-finite or non-positive amount");
  assert.ok(saveBody.includes("Math.abs(sumAdjust - amount) > 0.01"), "handleAdvAdjustSave must reject Manual Bill sum mismatches");
  assert.ok(saveBody.includes("bAlloc > pendingBalance + 0.01"), "handleAdvAdjustSave must reject Manual Bill allocations exceeding pending balance");
  assert.ok(saveBody.includes("FOR UPDATE"), "handleAdvAdjustSave must lock Manual Bill rows FOR UPDATE");
  assert.ok(
    saveBody.includes("UPDATE dcinv SET balance = GREATEST(0, balance - $1) WHERE factory_id = $2 AND year_label = $3 AND dcinvid = $4"),
    "handleAdvAdjustSave must scope UPDATE dcinv by factory_id and year_label"
  );
  assert.ok(
    saveBody.includes("UPDATE purchase SET balance = GREATEST(0, balance - $1) WHERE factory_id = $2 AND year_label = $3 AND purchid = $4"),
    "handleAdvAdjustSave must scope UPDATE purchase by factory_id and year_label"
  );
});

test("R5-2: handleCashflowBatchSave settles explicit e.allocations from Bill Matcher and public/cashflow.js + index.html align", () => {
  const serverSrc = read("server.js");
  const batchStart = serverSrc.indexOf("async function handleCashflowBatchSave(");
  const batchEnd = serverSrc.indexOf("async function inspectionBundle(", batchStart);
  assert.ok(batchStart !== -1 && batchEnd !== -1, "handleCashflowBatchSave must exist in server.js");
  const batchBody = serverSrc.slice(batchStart, batchEnd);

  assert.ok(batchBody.includes("!Number.isFinite(rawAmount) || rawAmount <= 0"), "handleCashflowBatchSave must validate finite positive entry amount");
  assert.ok(batchBody.includes("!e.autoAllocate && Array.isArray(e.allocations) && e.allocations.length > 0"), "handleCashflowBatchSave must process explicit e.allocations when !e.autoAllocate");
  assert.ok(batchBody.includes("totalAllocated > amount + 0.01"), "handleCashflowBatchSave must reject allocations exceeding voucher amount");
  assert.ok(batchBody.includes("item.allocAmt > pending + 0.01"), "handleCashflowBatchSave must reject allocations exceeding bill pending balance");
  assert.ok(batchBody.includes('p_r_a_type = trackBills.length > 0 ? "Bill" : "Advance"'), "handleCashflowBatchSave must mark allocated vouchers as Bill");

  const cf = read("public/cashflow.js");
  assert.ok(cf.includes("Math.round(rawVal * 100) / 100"), "applyBillMatcher must round allocations to 2 decimals");
  assert.ok(cf.includes("row.autoAllocate = true"), "applyBillMatcher must reset autoAllocate when allocations are cleared");
  const html = read("public/index.html");
  const cfKey = html.match(/\/cashflow\.js\?v=(\d{8})_/); // later fixes bump the key again; it must not go below r5
  assert.ok(cfKey && cfKey[1] >= "20261203", "index.html must bump cashflow.js cache-buster to ?v=20261203_r5 or later");
});

test("R5-3: AdvAdjust and Bills query endpoints safely coerce non-numeric IDs via parseNonNegIntParam", () => {
  const serverSrc = read("server.js");
  assert.ok(serverSrc.includes("function parseNonNegIntParam("), "server.js must define parseNonNegIntParam");
  for (const fnName of ["handlePaymentsBills", "handleReceiptsBills", "handleAdvAdjustPartyAdvances", "handleAdvAdjustBills"]) {
    const idx = serverSrc.indexOf(`async function ${fnName}(`);
    assert.ok(idx !== -1, `${fnName} must exist`);
    const slice = serverSrc.slice(idx, idx + 600);
    assert.ok(slice.includes("parseNonNegIntParam("), `${fnName} must parse integer query params via parseNonNegIntParam`);
  }
});

test("R6-1: handleAdvAdjustSave enforces party ownership on Manual Bill and Auto Bill across Customer, Vendor, and Sub-Contractor", async () => {
  const serverSrc = read("server.js");
  const saveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const saveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", saveStart);
  assert.ok(saveStart !== -1 && saveEnd !== -1, "handleAdvAdjustSave must exist");
  const saveBody = serverSrc.slice(saveStart, saveEnd);

  assert.ok(saveBody.includes("resolveScopedBillPartyId("), "handleAdvAdjustSave must resolve authoritative party ID inside transaction");
  assert.ok(saveBody.includes("custid AS party_ref"), "Manual Bill Customer query must select custid AS party_ref");
  assert.ok(saveBody.includes("vendorcode AS party_ref"), "Manual Bill Vendor query must select vendorcode AS party_ref");
  assert.ok(saveBody.includes("suppid AS party_ref"), "Manual Bill SubContract query must select suppid AS party_ref");
  assert.ok(
    saveBody.includes("resolvedPartyId <= 0 || Number(billRow.party_ref || 0) !== resolvedPartyId"),
    "Manual Bill must reject bills not owned by resolvedPartyId"
  );

  // Execute extracted resolveScopedBillPartyId against mock client
  const vm = require("node:vm");
  const helperStart = serverSrc.indexOf("function resolveScopedBillPartyTable(");
  const helperEnd = serverSrc.indexOf("async function handlePaymentsBills(", helperStart);
  assert.ok(helperStart !== -1 && helperEnd !== -1, "resolveScopedBillPartyId helper block must exist");
  const ctx = {};
  vm.runInNewContext(serverSrc.slice(helperStart, helperEnd), ctx);

  const mockClient = {
    async query(sql, params) {
      if (sql.includes("FROM customer") && sql.includes("cust_id = $3")) {
        return params[2] === 9501 ? { rowCount: 1, rows: [{ id: 9501, name: "Cust A" }] } : { rowCount: 0, rows: [] };
      }
      if (sql.includes("FROM vendor") && sql.includes("LOWER(TRIM(vendor_name))")) {
        return params[2] === "vend a" ? { rowCount: 1, rows: [{ id: 8801 }] } : { rowCount: 0, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    }
  };

  assert.equal(await ctx.resolveScopedBillPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: false, type: "Sales", partyId: 9501, partyName: "Cust A" }), 9501);
  assert.equal(await ctx.resolveScopedBillPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: false, type: "Sales", partyId: 9501, partyName: "Cust B" }), -1);
  assert.equal(await ctx.resolveScopedBillPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "Purchase", partyId: 0, partyName: "Vend A" }), 8801);
  assert.equal(await ctx.resolveScopedBillPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "SubContract", partyId: 0, partyName: "Missing" }), 0);
});

test("R6-2: handleCashflowBatchSave resolves partyId=0 via partyName and rejects cross-party explicit allocations", () => {
  const serverSrc = read("server.js");
  const batchStart = serverSrc.indexOf("async function handleCashflowBatchSave(");
  const batchEnd = serverSrc.indexOf("async function inspectionBundle(", batchStart);
  assert.ok(batchStart !== -1 && batchEnd !== -1, "handleCashflowBatchSave must exist");
  const batchBody = serverSrc.slice(batchStart, batchEnd);

  assert.ok(batchBody.includes("resolveScopedBillPartyId("), "handleCashflowBatchSave must resolve authoritative party ID inside transaction");
  assert.ok(!batchBody.includes("if (partyId > 0 && Number(row.party_ref || 0) !== partyId)"), "handleCashflowBatchSave must NOT skip ownership check when partyId === 0");
  assert.ok(
    batchBody.includes("resolvedPartyId <= 0 || Number(row.party_ref || 0) !== resolvedPartyId"),
    "handleCashflowBatchSave must require resolvedPartyId > 0 and matching party_ref"
  );
  assert.ok(
    batchBody.includes("Matched bill does not belong to selected party."),
    "handleCashflowBatchSave must return clear 400 ownership error"
  );
});

test("R6-3: parseNonNegIntParam enforces INT4 ceiling (2147483647) and strict calendar date validation rejects overflow dates", () => {
  const serverSrc = read("server.js");
  const vm = require("node:vm");
  const startIdx = serverSrc.indexOf("const MAX_PG_INT4 =");
  const endIdx = serverSrc.indexOf("function resolveScopedBillPartyTable(", startIdx);
  assert.ok(startIdx !== -1 && endIdx !== -1, "MAX_PG_INT4, parseNonNegIntParam, and strict date helpers must exist");
  const ctx = {};
  vm.runInNewContext(serverSrc.slice(startIdx, endIdx) + "\nglobalThis.__MAX_PG_INT4 = MAX_PG_INT4;", ctx);

  assert.equal(ctx.__MAX_PG_INT4, 2147483647);
  assert.equal(ctx.parseNonNegIntParam("2147483647"), 2147483647);
  assert.equal(ctx.parseNonNegIntParam("2147483648"), 0);
  assert.equal(ctx.parseNonNegIntParam("9999999999"), 0);
  assert.equal(ctx.parseNonNegIntParam("abc"), 0);
  assert.equal(ctx.parseNonNegIntParam("-5"), 0);
  assert.equal(ctx.parseNonNegIntParam("42"), 42);

  assert.equal(ctx.isValidStrictDateStr("2026-02-31"), false);
  assert.equal(ctx.isValidStrictDateStr("2026-02-29"), false);
  assert.equal(ctx.isValidStrictDateStr("2024-02-29"), true);
  assert.equal(ctx.isValidStrictDateStr("2026-12-03"), true);
  assert.equal(ctx.isValidStrictDateStr("2026-12-03T10:15:00Z"), true);
  assert.equal(ctx.isValidStrictDateStr("2026-02-31T10:15:00Z"), false);
  assert.equal(ctx.isValidStrictDateStr("not-a-date"), false);

  const saveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const saveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", saveStart);
  const saveBody = serverSrc.slice(saveStart, saveEnd);
  assert.ok(saveBody.includes("MAX_PG_INT4"), "handleAdvAdjustSave must enforce MAX_PG_INT4");
  assert.ok(saveBody.includes("isValidStrictDateStr"), "handleAdvAdjustSave must validate dates with isValidStrictDateStr");

  const batchStart = serverSrc.indexOf("async function handleCashflowBatchSave(");
  const batchEnd = serverSrc.indexOf("async function inspectionBundle(", batchStart);
  const batchBody = serverSrc.slice(batchStart, batchEnd);
  assert.ok(batchBody.includes("MAX_PG_INT4"), "handleCashflowBatchSave must enforce MAX_PG_INT4");
  assert.ok(batchBody.includes("isValidStrictDateStr"), "handleCashflowBatchSave must validate dates with isValidStrictDateStr");
});

test("R7-1: Advance Adjustment hardens method/type matrix, unconditional party verification, authoritative bill_no, and scoped restoration", async () => {
  const serverSrc = read("server.js");
  const vm = require("node:vm");

  const billHelperStart = serverSrc.indexOf("function resolveScopedBillPartyTable(");
  const billHelperEnd = serverSrc.indexOf("async function handlePaymentsBills(", billHelperStart);
  const advHelperStart = serverSrc.indexOf("function advCodeAliases(");
  const advHelperEnd = serverSrc.indexOf("async function handleAdvAdjustPartyAdvances(", advHelperStart);
  assert.ok(billHelperStart !== -1 && billHelperEnd !== -1, "resolveScopedBillPartyTable block must exist");
  assert.ok(advHelperStart !== -1 && advHelperEnd !== -1, "advCodeAliases/resolveAdvAdjustPartyId block must exist");

  const ctx = {};
  vm.runInNewContext(
    serverSrc.slice(billHelperStart, billHelperEnd) + "\n" + serverSrc.slice(advHelperStart, advHelperEnd),
    ctx
  );

  assert.equal(ctx.advCodeAliases(""), null, "Empty type keeps legacy null wildcard when expIncId=0");
  assert.deepEqual(Array.from(ctx.advCodeAliases("Income")), ["Income"], "Income must not return null wildcard");
  assert.deepEqual(Array.from(ctx.advCodeAliases("Expense")), ["Expense", "General Expense"], "Expense must return isolated aliases");
  assert.deepEqual(Array.from(ctx.advCodeAliases("Other")), ["Other"], "Other must not return null wildcard");
  assert.deepEqual(Array.from(ctx.advCodeAliases("Purchase")), ["Purchase", "Vendor"]);
  assert.deepEqual(Array.from(ctx.advCodeAliases("SubContract")), ["SubContract", "Sub-Contractor"]);
  assert.deepEqual(Array.from(ctx.advCodeAliases("Sales")), ["Sales", "Customer"]);

  const mockClient = {
    async query(sql, params) {
      if (sql.includes("FROM income") && sql.includes("income_code = $3")) {
        return params[2] === 9101 ? { rowCount: 1, rows: [{ id: 9101, name: "Scrap Sale" }] } : { rowCount: 0, rows: [] };
      }
      if (sql.includes("FROM expense") && sql.includes("expense_code = $3")) {
        return params[2] === 9201 ? { rowCount: 1, rows: [{ id: 9201, name: "Office Rent" }] } : { rowCount: 0, rows: [] };
      }
      if (sql.includes("FROM expense") && sql.includes("LOWER(TRIM(expense_name))")) {
        return params[2] === "office rent" ? { rowCount: 1, rows: [{ id: 9201 }] } : { rowCount: 0, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    }
  };

  assert.equal(await ctx.resolveAdvAdjustPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: false, type: "Income", partyId: 9101, partyName: "Scrap Sale", isBillBearingType: false }), 9101);
  assert.equal(await ctx.resolveAdvAdjustPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: false, type: "Income", partyId: 9101, partyName: "Wrong Customer", isBillBearingType: false }), -1);
  assert.equal(await ctx.resolveAdvAdjustPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: false, type: "Income", partyId: 9999, partyName: "Missing", isBillBearingType: false }), 0);
  assert.equal(await ctx.resolveAdvAdjustPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "Expense", partyId: 0, partyName: "Office Rent", isBillBearingType: false }), 9201);

  const saveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const saveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", saveStart);
  const saveBody = serverSrc.slice(saveStart, saveEnd);
  assert.ok(saveBody.includes('["Cash", "Bank", "Auto Bill", "Manual Bill"].includes(method)'), "handleAdvAdjustSave must allowlist method");
  assert.ok(saveBody.includes("Selected bills cannot be provided for Cash or Bank adjustments."), "handleAdvAdjustSave must reject Cash/Bank with selectedBills");
  assert.ok(saveBody.includes("Selected party type does not support bill adjustment."), "handleAdvAdjustSave must reject Auto/Manual Bill on non-bill-bearing types");
  assert.ok(saveBody.includes('(!isExpense && (type === "Sales" || type === "Customer"))'), "Auto/Manual Bill must guard !isExpense with Sales/Customer");
  assert.ok(saveBody.includes("resolveAdvAdjustPartyId("), "handleAdvAdjustSave must verify non-bill party IDs too");
  assert.ok(saveBody.includes("const authoritativeBillNo = String(billRow.bill_no || \"\").trim() || String(bId);"), "Manual Bill must store authoritative DB bill_no");
  assert.ok(!saveBody.includes("sb.billNo || billQ.rows[0].bill_no"), "Manual Bill must never prioritize client sb.billNo");

  const restoreStart = serverSrc.indexOf("async function restoreAdvanceBillBalances(");
  const restoreEnd = serverSrc.indexOf("async function handleAdvAdjustSave(", restoreStart);
  const restoreBody = serverSrc.slice(restoreStart, restoreEnd);
  assert.ok(restoreBody.includes("tok.lastIndexOf(\":\")"), "restoreAdvanceBillBalances must parse tokens via lastIndexOf(':')");
  assert.ok(restoreBody.includes("AND custid = $3") && restoreBody.includes("AND vendorcode = $3") && restoreBody.includes("AND suppid = $3"), "restoreAdvanceBillBalances must scope by party ID");

  const delStart = serverSrc.indexOf("async function handleAdvAdjustDelete(");
  const delEnd = serverSrc.indexOf("async function handleCashflowOverview(", delStart);
  const delBody = serverSrc.slice(delStart, delEnd);
  assert.ok(delBody.includes("FOR UPDATE"), "handleAdvAdjustDelete must lock fund_trans FOR UPDATE");
  assert.ok(delBody.includes("expIncId: row.exp_inc_id"), "handleAdvAdjustDelete must pass expIncId to restoreAdvanceBillBalances");

  const cf = read("public/cashflow.js");
  assert.ok(!cf.includes("state.parties.find(p => p.name.toLowerCase() === lowerParty)"), "cashflow.js Tab 5 must not fall back across party types");
});

test("R7-2: Legacy Payments/Receipts replace broken fallback SQL, enforce party/bill ownership, and fix receipts.js carry-forward billId", async () => {
  const serverSrc = read("server.js");
  const vm = require("node:vm");

  const helperStart = serverSrc.indexOf("function resolveLegacyVoucherPartyTable(");
  const helperEnd = serverSrc.indexOf("async function handlePaymentsPartyBalance(", helperStart);
  assert.ok(helperStart !== -1 && helperEnd !== -1, "resolveLegacyVoucherPartyTable helper block must exist");
  const ctx = {};
  vm.runInNewContext(serverSrc.slice(helperStart, helperEnd), ctx);

  const mockClient = {
    async query(sql, params) {
      if (sql.includes("FROM vendor") && sql.includes("vendor_code = $3")) {
        return params[2] === 701 ? { rowCount: 1, rows: [{ id: 701, name: "Brass Vendor" }] } : { rowCount: 0, rows: [] };
      }
      if (sql.includes("FROM staff") && sql.includes("LOWER(TRIM(staff_name))")) {
        return params[2] === "ramesh kumar" ? { rowCount: 1, rows: [{ id: 801 }] } : { rowCount: 0, rows: [] };
      }
      if (sql.includes("FROM expense") && sql.includes("LOWER(TRIM(expense_name))")) {
        return params[2] === "power bill" ? { rowCount: 1, rows: [{ id: 901 }] } : { rowCount: 0, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    }
  };

  assert.equal(await ctx.resolveLegacyVoucherPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "Purchase", partyId: 701, partyName: "Brass Vendor" }), 701);
  assert.equal(await ctx.resolveLegacyVoucherPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "Purchase", partyId: 701, partyName: "Other Vendor" }), -1);
  assert.equal(await ctx.resolveLegacyVoucherPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "Purchase", partyId: 999, partyName: "Missing" }), -1);
  assert.equal(await ctx.resolveLegacyVoucherPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "Salary", partyId: 0, partyName: "Ramesh Kumar" }), 801);
  assert.equal(await ctx.resolveLegacyVoucherPartyId(mockClient, { factoryId: 1, yearLabel: "2026-27", isExpense: true, type: "General Expense", partyId: 0, partyName: "Power Bill" }), 901);

  const paySaveStart = serverSrc.indexOf("async function handlePaymentsSave(");
  const paySaveEnd = serverSrc.indexOf("async function handlePaymentsDelete(", paySaveStart);
  const paySaveBody = serverSrc.slice(paySaveStart, paySaveEnd);
  assert.ok(!paySaveBody.includes("vendor_id") && !paySaveBody.includes("emp_id") && !paySaveBody.includes("FROM accounts"), "handlePaymentsSave must not reference non-existent vendor_id/emp_id/accounts");
  assert.ok(!paySaveBody.includes("expIncId = 1;"), "handlePaymentsSave must not silently fall back to expIncId = 1");
  assert.ok(paySaveBody.includes("vendorcode AS party_ref") && paySaveBody.includes("suppid AS party_ref"), "handlePaymentsSave must enforce vendorcode/suppid ownership");
  assert.ok(paySaveBody.includes("const authoritativeBillNo = String(billRow.bill_no || \"\").trim() || String(billId);"), "handlePaymentsSave must store authoritative bill_no");

  const recSaveStart = serverSrc.indexOf("async function handleReceiptsSave(");
  const recSaveEnd = serverSrc.indexOf("async function handleReceiptsDelete(", recSaveStart);
  const recSaveBody = serverSrc.slice(recSaveStart, recSaveEnd);
  assert.ok(recSaveBody.includes("custid AS party_ref"), "handleReceiptsSave must enforce custid ownership");
  assert.ok(recSaveBody.includes("const authoritativeBillNo = String(billRow.bill_no || \"\").trim() || String(billId);"), "handleReceiptsSave must store authoritative bill_no");

  const restorePayStart = serverSrc.indexOf("async function restorePaymentBillBalances(");
  const restorePayEnd = serverSrc.indexOf("async function restoreReceiptBillBalances(", restorePayStart);
  const restorePayBody = serverSrc.slice(restorePayStart, restorePayEnd);
  assert.ok(restorePayBody.includes("AND vendorcode = $3") && restorePayBody.includes("AND suppid = $3"), "restorePaymentBillBalances must scope by vendorcode/suppid");

  const restoreRecStart = serverSrc.indexOf("async function restoreReceiptBillBalances(");
  const restoreRecEnd = serverSrc.indexOf("async function handlePaymentsSave(", restoreRecStart);
  const restoreRecBody = serverSrc.slice(restoreRecStart, restoreRecEnd);
  assert.ok(restoreRecBody.includes("WHERE factory_id = $2 AND year_label = $3 AND (dcno = $4 OR invno = $4)"), "restoreReceiptBillBalances must preserve phase1-critical-fixes substring");
  assert.ok(restoreRecBody.includes("custid = $5"), "restoreReceiptBillBalances must scope by custid");

  const recpJs = read("public/receipts.js");
  const cfIdx = recpJs.indexOf("window.openReceiptsFromInvoice =");
  const cfEnd = recpJs.indexOf("window.closeReceipts =", cfIdx);
  const cfBody = recpJs.slice(cfIdx, cfEnd);
  assert.ok(cfBody.includes("billId: b.billId"), "openReceiptsFromInvoice must include billId in state.selectedBills");
});

test("R7-3: Legacy Payments and Receipts scope bank_trans deletion by fund_trans_id and lock vouchers FOR UPDATE", () => {
  const serverSrc = read("server.js");
  for (const [startFn, endFn] of [
    ["async function handlePaymentsSave(", "async function handlePaymentsDelete("],
    ["async function handlePaymentsDelete(", "function generatePaymentVoucherPrintHtml("],
    ["async function handleReceiptsSave(", "async function handleReceiptsDelete("],
    ["async function handleReceiptsDelete(", "function generateReceiptVoucherPrintHtml("]
  ]) {
    const s = serverSrc.indexOf(startFn);
    const e = serverSrc.indexOf(endFn, s);
    assert.ok(s !== -1 && e !== -1, `${startFn} must exist`);
    const body = serverSrc.slice(s, e);
    assert.ok(body.includes("FOR UPDATE"), `${startFn} must lock fund_trans rows FOR UPDATE`);
    assert.ok(body.includes("fund_trans_id = ANY($4::int[])"), `${startFn} must scope bank_trans deletion by fund_trans_id`);
  }
});

test("R7-4: Legacy Payments/Receipts/BankTrans/CashflowBook/Print enforce MAX_PG_INT4, finite amounts, and strict calendar dates", () => {
  const serverSrc = read("server.js");
  for (const fnName of ["handlePaymentsGet", "handleReceiptsGet", "handleBankTransGet"]) {
    const idx = serverSrc.indexOf(`async function ${fnName}(`);
    assert.ok(idx !== -1, `${fnName} must exist`);
    const slice = serverSrc.slice(idx, idx + 1200);
    assert.ok(slice.includes("parseNonNegIntParam("), `${fnName} must parse integer query params via parseNonNegIntParam`);
  }

  for (const [startFn, endFn] of [
    ["async function handlePaymentsSave(", "async function handlePaymentsDelete("],
    ["async function handlePaymentsDelete(", "function generatePaymentVoucherPrintHtml("],
    ["async function handleReceiptsSave(", "async function handleReceiptsDelete("],
    ["async function handleReceiptsDelete(", "function generateReceiptVoucherPrintHtml("],
    ["async function handleBankTransSave(", "async function handleBankTransDelete("],
    ["async function handleBankTransDelete(", "async function advAdjustBundle("]
  ]) {
    const s = serverSrc.indexOf(startFn);
    const e = serverSrc.indexOf(endFn, s);
    assert.ok(s !== -1 && e !== -1, `${startFn} must exist`);
    const body = serverSrc.slice(s, e);
    assert.ok(body.includes("MAX_PG_INT4"), `${startFn} must enforce MAX_PG_INT4`);
    if (startFn.includes("Save")) {
      assert.ok(body.includes("Number.isFinite("), `${startFn} must enforce finite numeric bounds`);
      assert.ok(body.includes("normalizeStrictDateStr("), `${startFn} must validate calendar dates via normalizeStrictDateStr`);
    }
  }

  const bookStart = serverSrc.indexOf("async function handleCashflowBook(");
  const bookEnd = serverSrc.indexOf("async function handleCashflowForecast(", bookStart);
  const bookBody = serverSrc.slice(bookStart, bookEnd);
  assert.ok(bookBody.includes("normalizeStrictDateStr("), "handleCashflowBook must validate from/to dates via normalizeStrictDateStr");
  assert.ok(bookBody.includes("parseNonNegIntParam("), "handleCashflowBook must validate numeric account via parseNonNegIntParam");

  const printIdx = serverSrc.indexOf('if (type === "payment-voucher" || type === "payments")');
  const printSlice = serverSrc.slice(printIdx, printIdx + 1400);
  assert.ok(printSlice.includes('if (!no) return replyHtml("<h3>Payment Voucher Number is required.</h3>", 400);'), "cheque-leaf/payment-voucher must guard !no");
  assert.equal((printSlice.match(/parseNonNegIntParam\(/g) || []).length >= 3, true, "payment-voucher, cheque-leaf, and receipt-voucher must use parseNonNegIntParam");
});

test("R8-1: handleCashflowBook binds $3 (not $4) in single-bank bankOpQ", () => {
  const serverSrc = read("server.js");
  const bookStart = serverSrc.indexOf("async function handleCashflowBook(");
  const bookEnd = serverSrc.indexOf("async function handleCashflowForecast(", bookStart);
  assert.ok(bookStart !== -1 && bookEnd !== -1, "handleCashflowBook must exist");
  const bookBody = serverSrc.slice(bookStart, bookEnd);

  assert.ok(bookBody.includes('bankFilter = "AND b.bank_id = $3";'), "handleCashflowBook must bind $3 in bankOpQ bankFilter");
  assert.ok(!bookBody.includes('bankFilter = "AND b.bank_id = $4";'), "handleCashflowBook must not reference unbound $4 in bankOpQ");
});

test("R8-2: AdvAdjust (p_r_a=4) and BankTrans (p_r_a=3) enforce mutual SQL isolation from Payments/Receipts", () => {
  const serverSrc = read("server.js");

  // 1. AdvAdjust p_r_a = 4 fund_trans queries/deletes
  const advBundleStart = serverSrc.indexOf("async function advAdjustBundle(");
  const advBundleEnd = serverSrc.indexOf("async function handleAdvAdjustParties(", advBundleStart);
  const advBundleBody = serverSrc.slice(advBundleStart, advBundleEnd);
  assert.equal((advBundleBody.match(/p_r_a = 4 AND p_r_a_type = 'Advance Adjustment'/g) || []).length, 3, "advAdjustBundle must scope all 3 fund_trans queries by p_r_a_type = 'Advance Adjustment'");

  const advGetStart = serverSrc.indexOf("async function handleAdvAdjustGet(");
  const advGetEnd = serverSrc.indexOf("async function restoreAdvanceBalances(", advGetStart);
  const advGetBody = serverSrc.slice(advGetStart, advGetEnd);
  assert.equal((advGetBody.match(/p_r_a = 4 AND p_r_a_type = 'Advance Adjustment'/g) || []).length, 4, "handleAdvAdjustGet must scope all 4 fund_trans queries by p_r_a_type = 'Advance Adjustment'");

  const advSaveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const advSaveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", advSaveStart);
  const advSaveBody = serverSrc.slice(advSaveStart, advSaveEnd);
  assert.equal((advSaveBody.match(/p_r_a = 4 AND p_r_a_type = 'Advance Adjustment'/g) || []).length, 3, "handleAdvAdjustSave must scope all 3 fund_trans queries/deletes by p_r_a_type = 'Advance Adjustment'");
  assert.ok(advSaveBody.includes("p_r_a, is_hidden_trans, status_c"), "handleAdvAdjustSave must insert is_hidden_trans for bank_trans");
  assert.ok(advSaveBody.includes("4, 4, true"), "handleAdvAdjustSave must set is_hidden_trans = 4");
  assert.ok(advSaveBody.includes("COALESCE(is_hidden_trans, 0) = 4"), "handleAdvAdjustSave must isolate bank_trans delete via is_hidden_trans = 4");
  assert.ok(advSaveBody.includes("AND (fund_trans_id = $3 OR fund_trans_id IS NULL)"), "handleAdvAdjustSave must scope bank_trans delete by fund_trans_id");

  const advDelStart = serverSrc.indexOf("async function handleAdvAdjustDelete(");
  const advDelEnd = serverSrc.indexOf("async function handleCashflowOverview(", advDelStart);
  const advDelBody = serverSrc.slice(advDelStart, advDelEnd);
  assert.equal((advDelBody.match(/p_r_a = 4 AND p_r_a_type = 'Advance Adjustment'/g) || []).length, 3, "handleAdvAdjustDelete must scope all 3 fund_trans queries/deletes by p_r_a_type = 'Advance Adjustment'");
  assert.ok(advDelBody.includes("COALESCE(is_hidden_trans, 0) = 4"), "handleAdvAdjustDelete must isolate bank_trans delete via is_hidden_trans = 4");
  assert.ok(advDelBody.includes("AND (fund_trans_id = $3 OR fund_trans_id IS NULL)"), "handleAdvAdjustDelete must scope bank_trans delete by fund_trans_id");

  // Payments & Receipts bank_trans delete isolation
  for (const [startFn, endFn] of [
    ["async function handlePaymentsSave(", "async function handlePaymentsDelete("],
    ["async function handlePaymentsDelete(", "function generatePaymentVoucherPrintHtml("],
    ["async function handleReceiptsSave(", "async function handleReceiptsDelete("],
    ["async function handleReceiptsDelete(", "function generateReceiptVoucherPrintHtml("]
  ]) {
    const s = serverSrc.indexOf(startFn);
    const e = serverSrc.indexOf(endFn, s);
    const body = serverSrc.slice(s, e);
    assert.ok(body.includes("AND COALESCE(is_hidden_trans, 0) = 0"), `${startFn} must restrict bank_trans delete to COALESCE(is_hidden_trans, 0) = 0`);
  }

  // 2. BankTrans p_r_a = 3 isolation
  const btBundleStart = serverSrc.indexOf("async function bankTransBundle(");
  const btBundleEnd = serverSrc.indexOf("async function handleBankTransGet(", btBundleStart);
  const btBundleBody = serverSrc.slice(btBundleStart, btBundleEnd);
  assert.equal((btBundleBody.match(/p_r_a = 3 AND fund_trans_id IS NULL/g) || []).length, 2, "bankTransBundle maxQ/countQ must filter fund_trans_id IS NULL");
  assert.ok(btBundleBody.includes("bt.p_r_a = 3 AND bt.fund_trans_id IS NULL AND bt.trans_id = $3"), "bankTransBundle rowsQ must filter bt.fund_trans_id IS NULL");

  const btGetStart = serverSrc.indexOf("async function handleBankTransGet(");
  const btGetEnd = serverSrc.indexOf("async function handleBankTransSave(", btGetStart);
  const btGetBody = serverSrc.slice(btGetStart, btGetEnd);
  assert.equal((btGetBody.match(/p_r_a = 3 AND fund_trans_id IS NULL/g) || []).length, 4, "handleBankTransGet must filter all 4 queries by fund_trans_id IS NULL");

  const btSaveStart = serverSrc.indexOf("async function handleBankTransSave(");
  const btSaveEnd = serverSrc.indexOf("async function handleBankTransDelete(", btSaveStart);
  const btSaveBody = serverSrc.slice(btSaveStart, btSaveEnd);
  assert.equal((btSaveBody.match(/p_r_a = 3 AND fund_trans_id IS NULL/g) || []).length, 2, "handleBankTransSave must filter maxQ and bank_trans DELETE by fund_trans_id IS NULL");
  assert.ok(btSaveBody.includes("AND code IN ('Deposit', 'WithDraw') AND (p_r_a_type IS NULL OR p_r_a_type = '')"), "handleBankTransSave must isolate fund_trans DELETE");

  const btDelStart = serverSrc.indexOf("async function handleBankTransDelete(");
  const btDelEnd = serverSrc.indexOf("async function advAdjustBundle(", btDelStart);
  const btDelBody = serverSrc.slice(btDelStart, btDelEnd);
  assert.equal((btDelBody.match(/p_r_a = 3 AND fund_trans_id IS NULL/g) || []).length, 2, "handleBankTransDelete must filter bank_trans DELETE and lastRow by fund_trans_id IS NULL");
  assert.ok(btDelBody.includes("AND code IN ('Deposit', 'WithDraw') AND (p_r_a_type IS NULL OR p_r_a_type = '')"), "handleBankTransDelete must isolate fund_trans DELETE");

  // 3. Batch voucher numbering & DOC_REGISTRY_QUERIES isolation
  const batchStart = serverSrc.indexOf("async function handleCashflowBatchSave(");
  const batchEnd = serverSrc.indexOf("async function inspectionBundle(", batchStart);
  const batchBody = serverSrc.slice(batchStart, batchEnd);
  assert.ok(batchBody.includes("p_r_a_type IN ('Against Bill', 'On Account', 'Advance', 'Bill')"), "handleCashflowBatchSave next_pra must exclude BankTrans/AdvAdjust p_r_a");

  const docRegStart = serverSrc.indexOf("payments: {");
  const docRegEnd = serverSrc.indexOf("iwo: {", docRegStart);
  const docRegSlice = serverSrc.slice(docRegStart, docRegEnd);
  assert.equal((docRegSlice.match(/f\.p_r_a_type IN \('Against Bill', 'On Account', 'Advance', 'Bill'\)/g) || []).length, 2, "DOC_REGISTRY_QUERIES.payments and .receipts must filter f.p_r_a_type");
});

test("R8-3: restoreReceiptBillBalances caps restoration across duplicate dcno/invno rows on Sales and Labour", async () => {
  const serverSrc = read("server.js");
  const vm = require("node:vm");
  const restoreRecStart = serverSrc.indexOf("async function restoreReceiptBillBalances(");
  const restoreRecEnd = serverSrc.indexOf("async function handlePaymentsSave(", restoreRecStart);
  assert.ok(restoreRecStart !== -1 && restoreRecEnd !== -1, "restoreReceiptBillBalances must exist");
  const restoreRecBody = serverSrc.slice(restoreRecStart, restoreRecEnd);

  assert.ok(restoreRecBody.includes("WHERE factory_id = $2 AND year_label = $3 AND (dcno = $4 OR invno = $4)"), "must preserve phase1 substring");
  assert.ok(restoreRecBody.includes("custid = $5"), "must preserve custid = $5");
  assert.ok(restoreRecBody.includes("ORDER BY dcinvid ASC FOR UPDATE"), "Sales branch must lock dcinv rows FOR UPDATE");
  assert.ok(restoreRecBody.includes("ORDER BY id ASC FOR UPDATE"), "Labour branch must lock dcoutgoinginv rows FOR UPDATE");

  const ctx = {};
  vm.runInNewContext(restoreRecBody, ctx);

  for (const [code, table] of [["Sales", "dcinv"], ["Labour", "dcoutgoinginv"]]) {
    const updates = [];
    const mockClient = {
      async query(sql, params) {
        if (sql.includes(`FROM ${table}`)) {
          return {
            rows: [
              { bill_id: 101, totval: 100, balance: 60 },
              { bill_id: 102, totval: 200, balance: 100 },
              { bill_id: 103, totval: 300, balance: 300 }
            ]
          };
        }
        if (sql.includes(`UPDATE ${table}`)) {
          updates.push({ addBack: params[0], billId: params[4] });
          return { rowCount: 1 };
        }
        return { rowCount: 0, rows: [] };
      }
    };

    await ctx.restoreReceiptBillBalances(
      mockClient,
      { factory_id: 1, year_label: "2026-27" },
      { code, exp_inc_id: 77, track_bill: "DUP-101:50", amount: 50 }
    );

    assert.deepEqual(updates, [
      { addBack: 40, billId: 101 },
      { addBack: 10, billId: 102 }
    ], `${code} duplicate dcno/invno restore must cap addBack to total alloc (50) and skip full sibling rows`);
  }
});

test("R8-4: Save endpoints reject sub-cent (< 0.01) amounts and zero-advance AdvAdjust while keeping <= 0 checks", () => {
  const serverSrc = read("server.js");

  const advSaveStart = serverSrc.indexOf("async function handleAdvAdjustSave(");
  const advSaveEnd = serverSrc.indexOf("async function handleAdvAdjustDelete(", advSaveStart);
  const advSaveBody = serverSrc.slice(advSaveStart, advSaveEnd);
  assert.ok(advSaveBody.includes("!Number.isFinite(amount) || amount <= 0"), "handleAdvAdjustSave must keep <= 0 check");
  assert.ok(advSaveBody.includes("if (amount < 0.01)"), "handleAdvAdjustSave must reject amount < 0.01");
  assert.ok(advSaveBody.includes("if (bAlloc < 0.01)"), "handleAdvAdjustSave must reject Manual Bill bAlloc < 0.01");
  assert.ok(advSaveBody.includes("if (remToDeduct > 0.0001)"), "handleAdvAdjustSave must enforce remToDeduct > 0.0001");

  for (const [startFn, endFn] of [
    ["async function handlePaymentsSave(", "async function handlePaymentsDelete("],
    ["async function handleReceiptsSave(", "async function handleReceiptsDelete("]
  ]) {
    const s = serverSrc.indexOf(startFn);
    const e = serverSrc.indexOf(endFn, s);
    const body = serverSrc.slice(s, e);
    assert.ok(body.includes("if (amount < 0.01)"), `${startFn} must reject amount < 0.01`);
    assert.ok(body.includes("if (alloc < 0.01)"), `${startFn} must reject bill alloc < 0.01`);
  }

  const btSaveStart = serverSrc.indexOf("async function handleBankTransSave(");
  const btSaveEnd = serverSrc.indexOf("async function handleBankTransDelete(", btSaveStart);
  const btSaveBody = serverSrc.slice(btSaveStart, btSaveEnd);
  assert.equal((btSaveBody.match(/if \(amount < 0\.01\)/g) || []).length, 2, "handleBankTransSave must reject amount < 0.01 in both deposit/withdraw and bank-transfer branches");

  const batchStart = serverSrc.indexOf("async function handleCashflowBatchSave(");
  const batchEnd = serverSrc.indexOf("async function inspectionBundle(", batchStart);
  const batchBody = serverSrc.slice(batchStart, batchEnd);
  assert.ok(batchBody.includes("!Number.isFinite(rawAmount) || rawAmount <= 0"), "handleCashflowBatchSave must keep <= 0 check");
  assert.ok(batchBody.includes("if (rawAmount < 0.01)"), "handleCashflowBatchSave must reject rawAmount < 0.01 before rounding");
  assert.ok(batchBody.includes("if (allocRaw < 0.01)"), "handleCashflowBatchSave must reject allocRaw < 0.01 before rounding");
});

test("R9-1: Sales DC sets balance=0, Invoice-MFG allocates totals to primary DC only, Debit Note locks primary DC, and Delete resets totval/balance/GST", () => {
  const serverSrc = read("server.js");

  const dcSaveStart = serverSrc.indexOf("async function handleDcSave(");
  const dcSaveEnd = serverSrc.indexOf("async function handleDcDelete(", dcSaveStart);
  const dcSaveBody = serverSrc.slice(dcSaveStart, dcSaveEnd);
  assert.ok(dcSaveBody.includes("totval, balance") && dcSaveBody.includes("$18, $19, 0)"), "handleDcSave INSERT must set balance = 0");
  assert.ok(dcSaveBody.includes("totqty = $18, totval = $19, balance = 0"), "handleDcSave UPDATE must set balance = 0");
  assert.ok(dcSaveBody.includes("Modification not allowed with this DC, since it has already been invoiced!"), "handleDcSave must block editing invoiced DCs");

  const invSaveStart = serverSrc.indexOf("async function handleInvoiceMfgSave(");
  const invSaveEnd = serverSrc.indexOf("async function handleInvoiceMfgDelete(", invSaveStart);
  const invSaveBody = serverSrc.slice(invSaveStart, invSaveEnd);
  assert.ok(invSaveBody.includes("const sortedDcIds = [...new Set(dcIds)].sort((a, b) => a - b);"), "handleInvoiceMfgSave must deduplicate & sort dcIds ascending");
  assert.ok(invSaveBody.includes("const primaryDcId = sortedDcIds[0];"), "handleInvoiceMfgSave must assign primaryDcId = MIN(dcinvid)");
  assert.ok(invSaveBody.includes("isPrimary ? totVal : 0"), "handleInvoiceMfgSave must allocate totval/balance only to primaryDcId");
  assert.ok(invSaveBody.includes("ORDER BY dcinvid ASC FOR UPDATE"), "handleInvoiceMfgSave must lock target dcinv rows FOR UPDATE");

  const invDelStart = serverSrc.indexOf("async function handleInvoiceMfgDelete(");
  const invDelEnd = serverSrc.indexOf("async function handleInvoiceMfgEouSave(", invDelStart);
  const invDelBody = serverSrc.slice(invDelStart, invDelEnd);
  assert.ok(invDelBody.includes("ORDER BY dcinvid ASC FOR UPDATE"), "handleInvoiceMfgDelete must check cashflow inside transaction FOR UPDATE");
  assert.ok(invDelBody.includes("totval = 0,") && invDelBody.includes("balance = 0,") && invDelBody.includes("total_gst = 0,"), "handleInvoiceMfgDelete must reset totval, balance, and GST columns");

  const dbStart = serverSrc.indexOf("async function handleInvoiceMfgDebitNote(");
  const dbEnd = serverSrc.indexOf("async function labourInvoiceBundle(", dbStart);
  const dbBody = serverSrc.slice(dbStart, dbEnd);
  assert.ok(dbBody.includes("ORDER BY dcinvid ASC FOR UPDATE"), "handleInvoiceMfgDebitNote must lock primary DC row FOR UPDATE");
  assert.ok(dbBody.includes("WHERE factory_id = $6 AND year_label = $7 AND dcinvid = $8"), "handleInvoiceMfgDebitNote must update only primary row.dcinvid");
});

test("R9-2: Receivable/Payable/GSTR-1/Dashboard queries enforce strict invno filtering and primary-row deduplication", () => {
  const serverSrc = read("server.js");

  for (const fnName of [
    "handlePaymentsPartyBalance",
    "handlePaymentsSave",
    "handleReceiptsBills",
    "handleReceiptsPartyBalance",
    "handleReceiptsSave",
    "handleAdvAdjustBills",
    "handleAdvAdjustSave",
    "handleCashflowForecast",
    "handleCashflowBatchSave"
  ]) {
    const start = serverSrc.indexOf(`async function ${fnName}(`);
    const nextAsync = serverSrc.indexOf("\nasync function ", start + 10);
    const body = serverSrc.slice(start, nextAsync === -1 ? start + 8000 : nextAsync);
    assert.ok(body.includes("LOWER(TRIM(invno)) <> 'nil'") || body.includes("LOWER(TRIM(d.invno)) <> 'nil'"), `${fnName} must filter out un-invoiced / Nil invno rows`);
  }

  const recBundleStart = serverSrc.indexOf("async function receiptsBundle(");
  const recBundleEnd = serverSrc.indexOf("async function handleReceiptsGet(", recBundleStart);
  const recBundleBody = serverSrc.slice(recBundleStart, recBundleEnd);
  assert.ok(recBundleBody.includes("AND (totval > 0 OR balance > 0)"), "receiptsBundle must filter to primary non-zero rows");

  const taxSrc = read("tax-engine.js");
  assert.ok(taxSrc.includes("LOWER(TRIM(inv.invno)) <> 'nil'") && taxSrc.includes("COALESCE(inv.total_inv_val, 0) > 0"), "generateGSTR1Summary must ignore zero-value secondary rows");
});

test("R9-3: Labour and Subcontract enforce balance=0 on DC/GRN, primary-DC allocation on Invoice, and safe scoped Subcon Delete", () => {
  const serverSrc = read("server.js");

  const labDcStart = serverSrc.indexOf("async function handleLabourDcOutSave(");
  const labDcEnd = serverSrc.indexOf("async function handleLabourDcOutDelete(", labDcStart);
  const labDcBody = serverSrc.slice(labDcStart, labDcEnd);
  assert.ok(!labDcBody.includes("totVal,\n          totVal"), "handleLabourDcOutSave must not set balance = totVal");

  const labInvStart = serverSrc.indexOf("async function handleLabourInvoiceSave(");
  const labInvEnd = serverSrc.indexOf("async function handleLabourInvoiceDelete(", labInvStart);
  const labInvBody = serverSrc.slice(labInvStart, labInvEnd);
  assert.ok(labInvBody.includes("const sortedDcIds = [...new Set(dcIds)].sort((a, b) => a - b);") && labInvBody.includes("isPrimary ? totVal : 0"), "handleLabourInvoiceSave must allocate totval/balance to primaryDcId only");

  const labDelStart = serverSrc.indexOf("async function handleLabourInvoiceDelete(");
  const labDelEnd = serverSrc.indexOf("async function handleLabourInvoiceEouSave(", labDelStart);
  const labDelBody = serverSrc.slice(labDelStart, labDelEnd);
  assert.ok(labDelBody.includes("debitamt = 0,") && labDelBody.includes("total_gst = 0,"), "handleLabourInvoiceDelete must reset debit and GST columns");

  const labDbStart = serverSrc.indexOf("async function handleLabourInvoiceDebitNote(");
  const labDbEnd = serverSrc.indexOf("async function subconPoBundle(", labDbStart);
  const labDbBody = serverSrc.slice(labDbStart, labDbEnd);
  assert.ok(labDbBody.includes("ORDER BY dcid ASC FOR UPDATE") && labDbBody.includes("AND dcid = $8"), "handleLabourInvoiceDebitNote must lock and update primary dcid only");

  const subDcStart = serverSrc.indexOf("async function handleSubconDcInSave(");
  const subDcEnd = serverSrc.indexOf("async function handleSubconDcInDelete(", subDcStart);
  const subDcBody = serverSrc.slice(subDcStart, subDcEnd);
  assert.ok(subDcBody.includes("totalVal, 0, 0"), "handleSubconDcInSave must set totval = 0, balance = 0 while keeping goodsval = totalVal");

  const subInvStart = serverSrc.indexOf("async function handleSubconInvoiceSave(");
  const subInvEnd = serverSrc.indexOf("async function handleSubconInvoiceDelete(", subInvStart);
  const subInvBody = serverSrc.slice(subInvStart, subInvEnd);
  assert.ok(subInvBody.includes("const sortedDcIds = [...new Set(dcIds)].sort((a, b) => a - b);") && subInvBody.includes("isPrimary ? totVal : 0"), "handleSubconInvoiceSave must allocate totval/balance to primaryDcId only");

  const subDelStart = serverSrc.indexOf("async function handleSubconInvoiceDelete(");
  const subDelEnd = serverSrc.indexOf("function numToWords(", subDelStart);
  const subDelBody = serverSrc.slice(subDelStart, subDelEnd);
  assert.ok(subDelBody.includes("const targetDcIds = targetQ.rows.map(r => Number(r.dcid));"), "handleSubconInvoiceDelete must capture targetDcIds BEFORE clearing invno");
  assert.ok(subDelBody.includes("dcid = ANY($3::int[])") && !subDelBody.includes("SELECT dcid FROM dcsubconincoming\n           WHERE factory_id = $1 AND year_label = $2\n             AND suppid = $3"), "handleSubconInvoiceDelete must scope dcsubconincomingsub update strictly to targetDcIds");
});

test("R9-4: Cashflow batch-save and cashflow.js enforce voucher/party parity, valid bankId, remove Contra, and guard double-submit", () => {
  const serverSrc = read("server.js");
  const batchStart = serverSrc.indexOf("async function handleCashflowBatchSave(");
  const batchEnd = serverSrc.indexOf("async function inspectionBundle(", batchStart);
  const batchBody = serverSrc.slice(batchStart, batchEnd);

  assert.ok(batchBody.includes('if (type !== "Payment" && type !== "Receipt")'), "handleCashflowBatchSave must allowlist type to Payment/Receipt");
  assert.ok(batchBody.includes("if (!allowedPartyTypes.has(partyType))"), "handleCashflowBatchSave must enforce (type, partyType) parity");
  assert.ok(batchBody.includes("rawBankId <= 0 || rawBankId > MAX_PG_INT4"), "handleCashflowBatchSave must require positive bankId when Bank");
  assert.ok(batchBody.includes("if (bQ.rowCount === 0)"), "handleCashflowBatchSave must verify bank exists in tenant/year");

  const cf = read("public/cashflow.js");
  assert.ok(!cf.includes('value="Contra"'), "cashflow.js must remove Contra option from Batch Grid");
  assert.ok(cf.includes("PARTY_TYPES_BY_VOUCHER_TYPE") && cf.includes("function allowedPartyTypesFor("), "cashflow.js must enforce voucher-direction party parity");
  assert.ok(cf.includes("let isSingleVoucherSaving = false;") && cf.includes("let isBatchSaving = false;"), "cashflow.js must guard both saveSingleVoucher and saveBatch against double-submit");
});

test("R9-5: nav-shell.js clears dirtyPanels only on verified save fetch, and app.js erpConfirm guards against double-click backdrop cancel", () => {
  const navShell = read("public/nav-shell.js");
  assert.ok(navShell.includes("function installDirtyClearFetchHook("), "nav-shell.js must install fetch hook for verified dirty clear");
  const bindIdx = navShell.indexOf("function bindGlobalEvents(");
  const clickIdx = navShell.indexOf("document.addEventListener(\"click\"", bindIdx);
  const clickSlice = navShell.slice(clickIdx, clickIdx + 700);
  assert.ok(!clickSlice.includes("dirtyPanels.delete("), "nav-shell.js raw click listener must NOT delete dirtyPanels before fetch confirmation");

  const appJs = read("public/app.js");
  const confirmStart = appJs.indexOf("window.erpConfirm = function erpConfirm(");
  const confirmEnd = appJs.indexOf("function showLogin(", confirmStart);
  const confirmBody = appJs.slice(confirmStart, confirmEnd);
  assert.ok(confirmBody.includes("ev.detail >= 2 || Date.now() - openedAt < 250"), "erpConfirm must ignore immediate double-click backdrop events");
  assert.ok(confirmBody.includes("removeEventListener(\"pointerdown\", onPointerDown)"), "erpConfirm finish() must clean up pointerdown listener");
});

test("R10-1: Invoice-MFG, Labour-Invoice, and Subcon-Invoice allow DC/GRN removal on edit while preserving customer/invoice integrity", () => {
  const serverSrc = read("server.js");

  const mfgStart = serverSrc.indexOf("async function handleInvoiceMfgSave(");
  const mfgEnd = serverSrc.indexOf("async function handleInvoiceMfgDelete(", mfgStart);
  const mfgBody = serverSrc.slice(mfgStart, mfgEnd);
  assert.ok(mfgBody.includes("AND custid <> $4"), "handleInvoiceMfgSave !isNew dupMfg check must scope to custid <> $4 so removed DCs reach staleIds");
  assert.ok(!mfgBody.includes("AND NOT (dcinvid = ANY($4::int[]))"), "handleInvoiceMfgSave dupMfg must not reject removed DCs on edit");
  assert.ok(/AND LOWER\(TRIM\(invno\)\) = LOWER\(TRIM\(\$3\)\) AND custid = \$4\s+FOR UPDATE/.test(mfgBody), "handleInvoiceMfgSave existingInvQ must scope to custid = $4 FOR UPDATE");

  const labStart = serverSrc.indexOf("async function handleLabourInvoiceSave(");
  const labEnd = serverSrc.indexOf("async function handleLabourInvoiceDelete(", labStart);
  const labBody = serverSrc.slice(labStart, labEnd);
  assert.ok(labBody.includes("AND custid <> $4"), "handleLabourInvoiceSave !isNew dupLabour check must scope to custid <> $4");
  assert.ok(!labBody.includes("AND NOT (dcid = ANY($4::int[]))"), "handleLabourInvoiceSave dupLabour must not reject removed DCs on edit");
  assert.ok(/AND LOWER\(TRIM\(invno\)\) = LOWER\(TRIM\(\$3\)\) AND custid = \$4\s+FOR UPDATE/.test(labBody), "handleLabourInvoiceSave existingInvQ must scope to custid = $4 FOR UPDATE");

  const subStart = serverSrc.indexOf("async function handleSubconInvoiceSave(");
  const subEnd = serverSrc.indexOf("async function handleSubconInvoiceDelete(", subStart);
  const subBody = serverSrc.slice(subStart, subEnd);
  assert.ok(/if \(!isModify\)\s*\{\s*const dupChk = await pool\.query\(/.test(subBody), "handleSubconInvoiceSave must run dupChk only when !isModify so staleQ can unlink removed GRNs");
  assert.ok(subBody.includes("const staleQ = await client.query("), "handleSubconInvoiceSave must retain transactional staleQ unlinking");
});

test("R10-2: handleDcDelete locks row FOR UPDATE and blocks invoiced or cashflow-encumbered DCs with HTTP 400", () => {
  const serverSrc = read("server.js");
  const dcDelStart = serverSrc.indexOf("async function handleDcDelete(");
  const dcDelEnd = serverSrc.indexOf("async function invoiceMfgBundle(", dcDelStart);
  assert.ok(dcDelStart !== -1 && dcDelEnd !== -1, "handleDcDelete must exist");
  const dcDelBody = serverSrc.slice(dcDelStart, dcDelEnd);

  assert.ok(
    dcDelBody.includes("SELECT custid, pono, storeid, invno, totval, balance FROM dcinv WHERE factory_id = $1 AND year_label = $2 AND dcinvid = $3 FOR UPDATE"),
    "handleDcDelete must lock target dcinv row FOR UPDATE with invno, totval, balance"
  );
  assert.ok(
    dcDelBody.includes('existingInv !== "" && existingInv.toLowerCase() !== "nil"') &&
    dcDelBody.includes('return sendJson(res, 400, { error: "Deletion not allowed with this DC, since it has already been invoiced!" })'),
    "handleDcDelete must reject invoiced DCs with HTTP 400"
  );
  assert.ok(
    dcDelBody.includes("rowBal > 0 && Math.abs(rowTotVal - rowBal) > 0.005"),
    "handleDcDelete must reject cashflow-encumbered DCs without blocking un-invoiced balance=0 DCs"
  );
});

test("R10-3: handleLabourInvoiceSave persists all 11 GST columns on primary DC and labourInvoiceBundle exposes them", () => {
  const serverSrc = read("server.js");

  const labBundleStart = serverSrc.indexOf("async function labourInvoiceBundle(");
  const labBundleEnd = serverSrc.indexOf("async function handleLabourInvoiceGet(", labBundleStart);
  const labBundleBody = serverSrc.slice(labBundleStart, labBundleEnd);
  for (const field of ["taxRegime:", "posState:", "taxableAmt:", "cgstRate:", "cgstAmt:", "sgstRate:", "sgstAmt:", "igstRate:", "igstAmt:", "totalGst:", "roundOff:"]) {
    assert.ok(labBundleBody.includes(field), `labourInvoiceBundle note must expose ${field}`);
  }

  const labSaveStart = serverSrc.indexOf("async function handleLabourInvoiceSave(");
  const labSaveEnd = serverSrc.indexOf("async function handleLabourInvoiceDelete(", labSaveStart);
  const labSaveBody = serverSrc.slice(labSaveStart, labSaveEnd);
  for (const col of ["tax_regime = $23", "pos_state = $24", "taxable_amt = $25", "cgst_rate = $26", "cgst_amt = $27", "sgst_rate = $28", "sgst_amt = $29", "igst_rate = $30", "igst_amt = $31", "total_gst = $32", "round_off = $33"]) {
    assert.ok(labSaveBody.includes(col), `handleLabourInvoiceSave UPDATE must persist ${col}`);
  }
  assert.ok(labSaveBody.includes("isPrimary ? taxableAmt : 0") && labSaveBody.includes("isPrimary ? totalGst : 0"), "handleLabourInvoiceSave must store GST totals on primary DC only");
});

test("R10-4: handleSubconInvoiceSave persists GST columns, subconInvoiceBundle exposes them, and supplier-dcs normalizes Nil", () => {
  const serverSrc = read("server.js");

  const subBundleStart = serverSrc.indexOf("async function subconInvoiceBundle(");
  const subBundleEnd = serverSrc.indexOf("async function handleSubconInvoiceSuppliers(", subBundleStart);
  const subBundleBody = serverSrc.slice(subBundleStart, subBundleEnd);
  for (const field of ["taxRegime:", "posState:", "taxableAmt:", "cgstAmt:", "sgstAmt:", "igstAmt:", "totalGst:", "roundOff:", "gstRate:"]) {
    assert.ok(subBundleBody.includes(field), `subconInvoiceBundle record must expose ${field}`);
  }

  const supDcsStart = serverSrc.indexOf("async function handleSubconInvoiceSupplierDcs(");
  const supDcsEnd = serverSrc.indexOf("async function handleSubconInvoiceDcLines(", supDcsStart);
  const supDcsBody = serverSrc.slice(supDcsStart, supDcsEnd);
  assert.ok(
    supDcsBody.includes("d.invno IS NULL OR TRIM(d.invno) = '' OR LOWER(TRIM(d.invno)) = 'nil'"),
    "handleSubconInvoiceSupplierDcs must treat Nil/whitespace invno as un-invoiced"
  );

  const subSaveStart = serverSrc.indexOf("async function handleSubconInvoiceSave(");
  const subSaveEnd = serverSrc.indexOf("async function handleSubconInvoiceDelete(", subSaveStart);
  const subSaveBody = serverSrc.slice(subSaveStart, subSaveEnd);
  for (const col of ["tax_regime = $14", "pos_state = $15", "taxable_amt = $16", "cgst_amt = $17", "sgst_amt = $18", "igst_amt = $19", "total_gst = $20", "round_off = $21"]) {
    assert.ok(subSaveBody.includes(col), `handleSubconInvoiceSave UPDATE must persist ${col}`);
  }
  assert.ok(subSaveBody.includes("isPrimary ? taxableAmt : 0") && subSaveBody.includes("isPrimary ? totalGst : 0"), "handleSubconInvoiceSave must store GST totals on primary GRN only");
});

test("R11-1: labourInvoiceBundle returns factoryState/stateCode and labour-invoice.js toggles IGST/CGST rows in renderNote", () => {
  const serverSrc = read("server.js");
  const labBundleStart = serverSrc.indexOf("async function labourInvoiceBundle(");
  const labBundleEnd = serverSrc.indexOf("async function handleLabourInvoiceGet(", labBundleStart);
  assert.ok(labBundleStart !== -1 && labBundleEnd !== -1, "labourInvoiceBundle must exist");
  const labBundleBody = serverSrc.slice(labBundleStart, labBundleEnd);

  assert.ok(labBundleBody.includes('factoryState: session.factory_state_code || "29"'), "labourInvoiceBundle must return factoryState");
  assert.ok(labBundleBody.includes("c.state_code") && labBundleBody.includes("stateCode: r.state_code"), "labourInvoiceBundle must expose customer stateCode");

  const labJs = read("public/labour-invoice.js");
  assert.ok(labJs.includes("if (data.factoryState) factoryState = String(data.factoryState);"), "labour-invoice.js must read factoryState from bundle");
  assert.ok(labJs.includes("function renderGstSummary(note)"), "labour-invoice.js must define renderGstSummary");
  assert.ok(labJs.includes("renderGstSummary(note);"), "renderNote must invoke renderGstSummary(note)");

  // Behavioral VM check on renderGstSummary
  const vm = require("node:vm");
  const fnStart = labJs.indexOf("function renderGstSummary(note)");
  const fnEnd = labJs.indexOf("function renderNote(note)", fnStart);
  const fnSrc = labJs.slice(fnStart, fnEnd);
  const makeEl = (val = "") => ({ value: val, textContent: "", style: { display: "" } });
  const dom = {
    posState: makeEl("24"),
    taxableAmt: makeEl(),
    cgstAmt: makeEl(),
    sgstAmt: makeEl(),
    igstAmt: makeEl(),
    totGst: makeEl(),
    roundOff: makeEl(),
    supplyNature: makeEl(),
    cgstSgstRow: makeEl(),
    igstRow: makeEl()
  };
  const ctx = {
    factoryState: "24",
    dom,
    window: { erpSupplyTax: require("../public/supply-tax.js").erpSupplyTax },
    fmt2: (v) => Number(v || 0).toFixed(2)
  };
  vm.runInNewContext(fnSrc, ctx);

  // New/blank with POS=24 matching factoryState="24" -> Intra-State
  ctx.renderGstSummary(null);
  assert.equal(dom.cgstSgstRow.style.display, "flex");
  assert.equal(dom.igstRow.style.display, "none");
  assert.ok(dom.supplyNature.textContent.includes("Intra-State Supply (State 24:"));

  // Loaded Inter-State invoice (posState="29", igstAmt=180) -> IGST row visible
  ctx.renderGstSummary({ posState: "29", taxableAmt: 1000, cgstAmt: 0, sgstAmt: 0, igstAmt: 180, totalGst: 180, roundOff: 0 });
  assert.equal(dom.cgstSgstRow.style.display, "none");
  assert.equal(dom.igstRow.style.display, "flex");
  assert.equal(dom.igstAmt.value, "180.00");
  assert.ok(dom.supplyNature.textContent.includes("Inter-State Supply (State 29: IGST 18%)"));

  // Absent posState with igstAmt > 0 -> still Inter-State
  ctx.renderGstSummary({ posState: "", taxableAmt: 500, cgstAmt: 0, sgstAmt: 0, igstAmt: 90, totalGst: 90, roundOff: 0 });
  assert.equal(dom.cgstSgstRow.style.display, "none");
  assert.equal(dom.igstRow.style.display, "flex");

  // Loaded Intra-State invoice (posState="24", cgst=90, sgst=90) -> CGST/SGST row visible
  ctx.renderGstSummary({ posState: "24", taxableAmt: 1000, cgstAmt: 90, sgstAmt: 90, igstAmt: 0, totalGst: 180, roundOff: 0 });
  assert.equal(dom.cgstSgstRow.style.display, "flex");
  assert.equal(dom.igstRow.style.display, "none");
  assert.ok(dom.supplyNature.textContent.includes("Intra-State Supply (State 24: CGST 9% + SGST 9%)"));
});

test("R11-2: Subcontract 0% GST rate is preserved on Save, Bundle Load, and UI recalculation", () => {
  const serverSrc = read("server.js");
  const subBundleStart = serverSrc.indexOf("async function subconInvoiceBundle(");
  const subBundleEnd = serverSrc.indexOf("async function handleSubconInvoiceSuppliers(", subBundleStart);
  const subBundleBody = serverSrc.slice(subBundleStart, subBundleEnd);

  assert.ok(
    subBundleBody.includes('primaryRec.tax_regime === "GST" && subconTaxableAmt > 0'),
    "subconInvoiceBundle must derive 0% gstRate when tax_regime is GST and taxable_amt > 0"
  );
  assert.ok(
    !subBundleBody.includes("subconTaxableAmt > 0 && subconTotalGst > 0"),
    "subconInvoiceBundle must not require subconTotalGst > 0 to derive gstRate"
  );

  const subJs = read("public/subcon-invoice.js");
  assert.ok(!subJs.includes('el("subcon-inv-gst-rate")?.value || 18'), "recalculateTotals must not use || 18 on gstRate");
  assert.ok(!subJs.includes("r.gstRate || 18"), "applyBundle must not use r.gstRate || 18");
  assert.ok(!subJs.includes('parseFloat(el("subcon-inv-gst-rate")?.value) || 18'), "handleSave must not use || 18 on gstRate");
  assert.ok(subJs.includes("r.gstRate !== undefined && r.gstRate !== null ? r.gstRate : 18"), "applyBundle must preserve 0% gstRate");

  // Behavioral VM check on calculateSubconInvoiceTotals with gstRate = 0
  const vm = require("node:vm");
  const calcStart = serverSrc.indexOf("function calculateSubconInvoiceTotals(");
  const calcEnd = serverSrc.indexOf("async function subconInvoiceBundle(", calcStart);
  const calcSrc = serverSrc.slice(calcStart, calcEnd);
  const ctx = {};
  vm.runInNewContext(calcSrc, ctx);
  const zeroGstTotals = ctx.calculateSubconInvoiceTotals(
    [{ accpQty: 4, rate: 100, discount: 0 }],
    { taxRegime: "GST", gstRate: 0, packForwd: 0, otherCharges: 0 },
    false
  );
  assert.equal(zeroGstTotals.gstRate, 0);
  assert.equal(zeroGstTotals.totGst, 0);
  assert.equal(zeroGstTotals.totVal, 400);
});

test("R11-3: handleSubconInvoiceGet and totalInvoicesQ normalize Nil case-insensitively and honor optional suppId", () => {
  const serverSrc = read("server.js");
  const subBundleStart = serverSrc.indexOf("async function subconInvoiceBundle(");
  const subBundleEnd = serverSrc.indexOf("async function handleSubconInvoiceSuppliers(", subBundleStart);
  const subBundleBody = serverSrc.slice(subBundleStart, subBundleEnd);

  assert.ok(
    subBundleBody.includes("invno IS NOT NULL AND TRIM(invno) <> '' AND LOWER(TRIM(invno)) <> 'nil'"),
    "totalInvoicesQ must normalize Nil case-insensitively"
  );
  assert.ok(!subBundleBody.includes("invno <> 'Nil'"), "subconInvoiceBundle must not use case-sensitive invno <> 'Nil'");

  const getStart = serverSrc.indexOf("async function handleSubconInvoiceGet(");
  const getEnd = serverSrc.indexOf("async function handleSubconInvoiceSupplierDcs(", getStart);
  assert.ok(getStart !== -1 && getEnd !== -1, "handleSubconInvoiceGet must exist");
  const getBody = serverSrc.slice(getStart, getEnd);

  assert.ok(!getBody.includes("invno <> 'Nil'"), "handleSubconInvoiceGet must not use case-sensitive invno <> 'Nil'");
  assert.equal(
    (getBody.match(/invno IS NOT NULL AND TRIM\(invno\) <> '' AND LOWER\(TRIM\(invno\)\) <> 'nil'/g) || []).length,
    5,
    "all 5 queries in handleSubconInvoiceGet must filter trimmed case-insensitive Nil"
  );
  assert.ok(getBody.includes('url.searchParams.get("suppId")'), "handleSubconInvoiceGet must read optional suppId parameter");
  assert.ok(getBody.includes("($6 = 0 OR suppid = $6)"), "handleSubconInvoiceGet wanted lookup must scope by suppId when provided");
});


test("R12-1: subcon-invoice print route normalizes Nil/suppId and renders accurate 18%, 12%, 0%, and IGST breakdowns", () => {
  const serverSrc = read("server.js");
  const printStart = serverSrc.indexOf('if (type === "subcon-invoice" || type === "inv-subcon")');
  const printEnd = serverSrc.indexOf('if (type === "payment-voucher"', printStart);
  assert.ok(printStart !== -1 && printEnd !== -1, "subcon-invoice print route must exist");
  const printBody = serverSrc.slice(printStart, printEnd);

  assert.ok(printBody.includes("LOWER(TRIM(invno)) = LOWER(TRIM($3))"), "subcon-invoice print route must match invno case-insensitively and trimmed");
  assert.ok(printBody.includes("invno IS NOT NULL AND TRIM(invno) <> '' AND LOWER(TRIM(invno)) <> 'nil'"), "subcon-invoice print route must exclude Nil/empty invno");
  assert.ok(printBody.includes("($5 = 0 OR suppid = $5)"), "subcon-invoice print route must scope by suppId when provided");
  assert.ok(printBody.includes("taxRegime: inv.taxRegime"), "subcon-invoice print route must pass taxRegime into calculateSubconInvoiceTotals");
  assert.ok(printBody.includes("gstRate: inv.gstRate"), "subcon-invoice print route must pass gstRate into calculateSubconInvoiceTotals");

  // Behavioral check: calculateSubconInvoiceTotals + printTemplates.renderSubconInvoice
  const vm = require("node:vm");
  const calcStart = serverSrc.indexOf("function calculateSubconInvoiceTotals(");
  const calcEnd = serverSrc.indexOf("async function subconInvoiceBundle(", calcStart);
  const calcSrc = serverSrc.slice(calcStart, calcEnd);
  const ctx = {};
  vm.runInNewContext(calcSrc, ctx);
  const printTemplates = require("../print-templates");

  const company = {
    name: "Tamba Precision Brass Works",
    addressLines: ["Plot 45, Jamnagar"],
    gstin: "24AABCT1234F1Z5",
    stateName: "Gujarat",
    stateCode: "24"
  };
  const lines = [{ dcNo: "SD-1", itemCode: "IT-1", itemName: "Valve", measureUnit: "NOS", accpQty: 4, rate: 100, discount: 0, amount: 400 }];

  const t18 = ctx.calculateSubconInvoiceTotals(lines, { taxRegime: "GST", gstRate: 18, packForwd: 0, otherCharges: 0 }, false);
  const html18 = printTemplates.renderSubconInvoice(company, {
    inv: { invNo: "SCI-18", invDate: "2026-12-04", recDate: "2026-12-04", suppName: "Vendor A", totVal: t18.totVal, packForwd: 0, vat: 0, servTax: 0, otherCharges: 0, taxRegime: "GST", gstRate: 18 },
    lines,
    totals: t18,
    dcNumbers: "SD-1"
  });
  assert.ok(html18.includes("CGST (9%)") && html18.includes("Rs. 36.00"), "18% subcon invoice must render CGST (9%) Rs. 36.00");
  assert.ok(html18.includes("SGST (9%)") && html18.includes("Rs. 72.00"), "18% subcon invoice must render SGST (9%) and Total GST Rs. 72.00");

  const t12 = ctx.calculateSubconInvoiceTotals(lines, { taxRegime: "GST", gstRate: 12, packForwd: 0, otherCharges: 0 }, false);
  const html12 = printTemplates.renderSubconInvoice(company, {
    inv: { invNo: "SCI-12", invDate: "2026-12-04", recDate: "2026-12-04", suppName: "Vendor A", totVal: t12.totVal, packForwd: 0, vat: 0, servTax: 0, otherCharges: 0, taxRegime: "GST", gstRate: 12 },
    lines,
    totals: t12,
    dcNumbers: "SD-1"
  });
  assert.ok(html12.includes("CGST (6%)") && html12.includes("Rs. 24.00"), "12% subcon invoice must render CGST (6%) Rs. 24.00");
  assert.ok(html12.includes("SGST (6%)") && html12.includes("Rs. 48.00"), "12% subcon invoice must render SGST (6%) and Total GST Rs. 48.00");

  const t0 = ctx.calculateSubconInvoiceTotals(lines, { taxRegime: "GST", gstRate: 0, packForwd: 0, otherCharges: 0 }, false);
  const html0 = printTemplates.renderSubconInvoice(company, {
    inv: { invNo: "SCI-0", invDate: "2026-12-04", recDate: "2026-12-04", suppName: "Vendor A", totVal: t0.totVal, packForwd: 0, vat: 0, servTax: 0, otherCharges: 0, taxRegime: "GST", gstRate: 0 },
    lines,
    totals: t0,
    dcNumbers: "SD-1"
  });
  assert.ok(html0.includes("CGST (0%)") && html0.includes("SGST (0%)"), "0% subcon invoice must render CGST (0%) and SGST (0%)");
  assert.ok(!html0.includes("CGST (9%)") && !html0.includes("SGST (9%)"), "0% subcon invoice must not coerce 0% to 9%");

  const htmlIgst = printTemplates.renderSubconInvoice(company, {
    inv: { invNo: "SCI-IGST", invDate: "2026-12-04", recDate: "2026-12-04", suppName: "Vendor B", totVal: 472, packForwd: 0, vat: 0, servTax: 0, otherCharges: 0, taxRegime: "GST", gstRate: 18, cgstAmt: 0, sgstAmt: 0, igstAmt: 72, totalGst: 72 },
    lines,
    totals: t18,
    dcNumbers: "SD-1"
  });
  assert.ok(htmlIgst.includes("IGST (18%)") && htmlIgst.includes("Rs. 72.00"), "Inter-State subcon invoice must render IGST (18%) Rs. 72.00");
});

test("R12-2: invoice-mfg.js defaults New mode POS state to factoryState and updates on customer selection", async () => {
  const invJs = read("public/invoice-mfg.js");
  assert.ok(!invJs.includes('dom.posState.value = "29";'), "invoice-mfg.js must not hardcode dom.posState.value = \"29\"");
  assert.ok(invJs.includes('dom.posState.value = factoryState || "29";'), "invoice-mfg.js must default dom.posState.value to factoryState || \"29\"");

  const vm = require("node:vm");
  const makeEl = (val = "") => ({
    value: val,
    textContent: "",
    innerHTML: "",
    disabled: false,
    readOnly: false,
    style: { display: "" },
    options: [],
    dataset: {},
    replaceChildren() { this.options = []; },
    append(opt) { this.options.push(opt); },
    appendChild(opt) { this.options.push(opt); }
  });

  const dom = {
    section: { dataset: {} },
    cust: makeEl(),
    altCust: makeEl(),
    dcs: makeEl(),
    rem: makeEl(),
    no: makeEl(),
    date: makeEl(),
    time: makeEl(),
    payterm: makeEl(),
    pfPerc: makeEl(),
    pfRs: makeEl(),
    otherChrg: makeEl(),
    totVal: makeEl(),
    curr: makeEl(),
    posState: makeEl(),
    supplyNature: makeEl(),
    taxableAmt: makeEl(),
    cgstAmt: makeEl(),
    sgstAmt: makeEl(),
    igstAmt: makeEl(),
    totGst: makeEl(),
    roundOff: makeEl(),
    cgstSgstRow: makeEl(),
    igstRow: makeEl(),
    gridBody: makeEl(),
    lblItem: makeEl(),
    lblUom: makeEl(),
    btnNew: makeEl(),
    btnSave: makeEl(),
    btnDelete: makeEl(),
    btnFirst: makeEl(),
    btnPrev: makeEl(),
    btnNext: makeEl(),
    btnLast: makeEl(),
    btnFind: makeEl(),
    btnCorres: makeEl()
  };

  const fStart = invJs.indexOf("let factoryState =");
  const fEnd = invJs.indexOf("// Event Handlers", fStart);
  assert.ok(fStart !== -1 && fEnd !== -1, "invoice-mfg.js core functions must be locatable");
  const snippet = invJs.slice(fStart, fEnd);

  const preamble = `
    let mode = "view";
    let currentNote = null;
    let lines = [];
    let meta = { customers: [], allCustomers: [], currencies: [], ids: [], nextNo: "1" };
    function fmt2(v) { const n = Number(v); return Number.isFinite(n) ? n.toFixed(2) : "0.00"; }
    function setMode(m) { mode = m; }
    function populateDropdowns() {}
    function updateCorresButton() {}
    function renderLines() {}
    async function apiGet(url) {
      if (url.startsWith("/api/invoice-mfg?new=1")) {
        return {
          factoryState: "24",
          nextNo: "101",
          customers: [
            { id: 1, name: "KA Cust", stateCode: "29" },
            { id: 2, name: "NoState Cust", stateCode: "" }
          ],
          allCustomers: [
            { id: 1, name: "KA Cust", stateCode: "29" },
            { id: 2, name: "NoState Cust", stateCode: "" }
          ],
          currencies: [{ id: 1, name: "RUPEES" }],
          ids: []
        };
      }
      if (url.startsWith("/api/invoice-mfg/customer-dcs")) {
        return { dcs: [], defaults: null };
      }
      return {};
    }
  `;

  const ctx = {
    dom,
    document: { createElement: (tag) => ({ tag, value: "", textContent: "" }), querySelectorAll: () => [] },
    fetch: async () => ({
      json: async () => ({
        ok: true,
        states: [{ code: "24", name: "Gujarat" }, { code: "29", name: "Karnataka" }]
      })
    }),
    alert: () => {},
    clearAllFlags: () => {}, // inline Save errors (defined after this snippet in invoice-mfg.js)
    window: { erpSupplyTax: require("../public/supply-tax.js").erpSupplyTax },
    console
  };
  vm.runInNewContext(preamble + "\n" + snippet + "\nthis._test = { fetchBundle, loadCustomerDcs };", ctx);

  await ctx._test.fetchBundle(null, true);
  assert.equal(dom.posState.value, "24", "Initial New mode must default posState to factoryState '24'");
  assert.equal(dom.supplyNature.textContent, "Intra-State Supply (State 24: CGST 9% + SGST 9%)");
  assert.equal(dom.cgstSgstRow.style.display, "flex");
  assert.equal(dom.igstRow.style.display, "none");

  await ctx._test.loadCustomerDcs(1);
  assert.equal(dom.posState.value, "29", "Selecting customer with stateCode '29' must update posState to '29'");
  assert.equal(dom.supplyNature.textContent, "Inter-State Supply (State 29: IGST 18%)");

  await ctx._test.loadCustomerDcs(2);
  assert.equal(dom.posState.value, "24", "Selecting customer without stateCode must fall back to factoryState '24'");
  assert.equal(dom.supplyNature.textContent, "Intra-State Supply (State 24: CGST 9% + SGST 9%)");
});

test("R12-3: labour-invoice.js renderGstSummary preserves 0% rates and Non-GST / Exempt label", () => {
  const labJs = read("public/labour-invoice.js");
  const vm = require("node:vm");
  const fnStart = labJs.indexOf("function renderGstSummary(note)");
  const fnEnd = labJs.indexOf("function renderNote(note)", fnStart);
  assert.ok(fnStart !== -1 && fnEnd !== -1, "renderGstSummary must exist in labour-invoice.js");
  const fnSrc = labJs.slice(fnStart, fnEnd);

  const makeEl = (val = "") => ({ value: val, textContent: "", style: { display: "" } });
  const dom = {
    posState: makeEl("24"),
    taxableAmt: makeEl(),
    cgstAmt: makeEl(),
    sgstAmt: makeEl(),
    igstAmt: makeEl(),
    totGst: makeEl(),
    roundOff: makeEl(),
    supplyNature: makeEl(),
    cgstSgstRow: makeEl(),
    igstRow: makeEl()
  };
  const ctx = {
    factoryState: "24",
    dom,
    fmt2: (v) => Number(v || 0).toFixed(2)
  };
  vm.runInNewContext(fnSrc, ctx);

  // EXEMPT taxRegime with 0% rates
  ctx.renderGstSummary({
    taxRegime: "EXEMPT",
    posState: "24",
    taxableAmt: 1000,
    cgstRate: 0,
    cgstAmt: 0,
    sgstRate: 0,
    sgstAmt: 0,
    igstRate: 0,
    igstAmt: 0,
    totalGst: 0,
    roundOff: 0
  });
  assert.ok(dom.supplyNature.textContent.includes("Non-GST / Exempt") && dom.supplyNature.textContent.includes("0%"), "EXEMPT regime must render Non-GST / Exempt 0%");
  assert.ok(!dom.supplyNature.textContent.includes("9%") && !dom.supplyNature.textContent.includes("18%"), "EXEMPT regime must not display 9% or 18%");

  // GST regime with explicit 0% Intra-State rates
  ctx.renderGstSummary({
    taxRegime: "GST",
    posState: "24",
    taxableAmt: 500,
    cgstRate: 0,
    cgstAmt: 0,
    sgstRate: 0,
    sgstAmt: 0,
    igstRate: 0,
    igstAmt: 0,
    totalGst: 0,
    roundOff: 0
  });
  assert.equal(dom.supplyNature.textContent, "Intra-State Supply (State 24: CGST 0% + SGST 0%)");

  // GST regime with explicit 0% Inter-State rate
  ctx.renderGstSummary({
    taxRegime: "GST",
    posState: "29",
    taxableAmt: 500,
    cgstRate: 0,
    cgstAmt: 0,
    sgstRate: 0,
    sgstAmt: 0,
    igstRate: 0,
    igstAmt: 0,
    totalGst: 0,
    roundOff: 0
  });
  assert.equal(dom.supplyNature.textContent, "Inter-State Supply (State 29: IGST 0%)");
});

test("R13-1: invoiceMfgBundle, labourInvoiceBundle, and invpurchBundle preserve empty stateCode on NULL state_code instead of coercing to '29'", () => {
  const serverSrc = read("server.js");

  const mfgStart = serverSrc.indexOf("async function invoiceMfgBundle(");
  const mfgEnd = serverSrc.indexOf("async function handleInvoiceMfgGet(", mfgStart);
  const mfgBody = serverSrc.slice(mfgStart, mfgEnd);
  assert.ok(!mfgBody.includes('stateCode: r.state_code || "29"'), "invoiceMfgBundle must not coerce NULL state_code to '29'");
  assert.equal((mfgBody.match(/stateCode: r\.state_code \|\| ""/g) || []).length, 2, "invoiceMfgBundle customers and allCustomers must return stateCode: r.state_code || \"\"");

  const labStart = serverSrc.indexOf("async function labourInvoiceBundle(");
  const labEnd = serverSrc.indexOf("async function handleLabourInvoiceGet(", labStart);
  const labBody = serverSrc.slice(labStart, labEnd);
  assert.ok(!labBody.includes('stateCode: r.state_code || "29"'), "labourInvoiceBundle must not coerce NULL state_code to '29'");
  assert.equal((labBody.match(/stateCode: r\.state_code \|\| ""/g) || []).length, 2, "labourInvoiceBundle customers and allCustomers must return stateCode: r.state_code || \"\"");

  const purStart = serverSrc.indexOf("async function invpurchBundle(");
  const purEnd = serverSrc.indexOf("async function handleInvPurchGet(", purStart);
  const purBody = serverSrc.slice(purStart, purEnd);
  assert.ok(!purBody.includes('stateCode: r.state_code || "29"'), "invpurchBundle must not coerce NULL state_code to '29'");
  assert.equal((purBody.match(/stateCode: r\.state_code \|\| ""/g) || []).length, 2, "invpurchBundle uninvoicedVendors and allVendors must return stateCode: r.state_code || \"\"");

  const labJs = read("public/labour-invoice.js");
  assert.ok(labJs.includes('dom.posState.value = cObj.stateCode || factoryState || "29";'), "labour-invoice.js customer change must fall back to factoryState || \"29\" when stateCode is empty");
});

test("R13-2: renderInvPurch renders GST summary rows (Intra-State, Inter-State IGST, Round Off) and omits GST rows on EXEMPT", () => {
  const printTemplates = require("../print-templates");
  const company = {
    name: "Tamba Precision Brass Works",
    addressLines: ["Plot 45, Jamnagar"],
    gstin: "24AABCT1234F1Z5",
    stateName: "Gujarat",
    stateCode: "24"
  };
  const baseLines = [{ dcNo: "DC-1", itemCode: "RM-01", itemName: "Brass Rod", hsnCode: "7407", uom: "KG", accpQty: 450, rate: 85, amount: 45135 }];

  const intraHtml = printTemplates.renderInvPurch(company, {
    note: {
      invNo: "12415",
      invDate: "2026-12-04",
      vendorName: "Mahalaxmi Extrusion",
      taxRegime: "GST",
      taxableAmt: 38250,
      cgstAmt: 3442.5,
      sgstAmt: 3442.5,
      igstAmt: 0,
      totalGst: 6885,
      roundOff: 0,
      totVal: 45135
    },
    vendor: { vendor_name: "Mahalaxmi Extrusion", gstin: "24AABCM1234F1Z2" },
    lines: baseLines
  });
  const intraTfoot = intraHtml.slice(intraHtml.indexOf("<tfoot>"), intraHtml.indexOf("</tfoot>"));
  assert.ok(intraTfoot.includes("Taxable Amount") && intraTfoot.includes("38,250.00"), "Intra-State InvPurch must render Taxable Amount");
  assert.ok(intraTfoot.includes("CGST") && intraTfoot.includes("SGST") && intraTfoot.includes("3,442.50"), "Intra-State InvPurch must render CGST & SGST");
  assert.ok(intraTfoot.includes("Total GST") && intraTfoot.includes("6,885.00"), "Intra-State InvPurch must render Total GST");
  assert.ok(intraTfoot.includes("Total Invoice Value") && intraTfoot.includes("Rs. 45,135.00"), "Intra-State InvPurch must render Total Invoice Value");
  assert.ok(!intraTfoot.includes("IGST"), "Intra-State InvPurch must not render IGST row");
  assert.ok(!intraTfoot.includes("Round Off"), "Zero roundOff must not render Round Off row");

  const interHtml = printTemplates.renderInvPurch(company, {
    note: {
      invNo: "R13-IGST",
      invDate: "2026-12-04",
      vendorName: "KA Brass Corp",
      taxRegime: "GST",
      taxableAmt: 1000,
      cgstAmt: 0,
      sgstAmt: 0,
      igstAmt: 180.4,
      totalGst: 180.4,
      roundOff: -0.4,
      totVal: 1180
    },
    vendor: { name: "KA Brass Corp", gstin: "29AABCK1234F1Z9" },
    lines: [{ dcNo: "DC-2", itemCode: "RM-02", itemName: "Ingot", hsnCode: "7407", uom: "KG", accpQty: 10, rate: 100, amount: 1180.4 }]
  });
  const interTfoot = interHtml.slice(interHtml.indexOf("<tfoot>"), interHtml.indexOf("</tfoot>"));
  assert.ok(interTfoot.includes("Taxable Amount") && interTfoot.includes("1,000.00"));
  assert.ok(interTfoot.includes("IGST") && interTfoot.includes("180.40"), "Inter-State InvPurch must render IGST");
  assert.ok(interTfoot.includes("Total GST") && interTfoot.includes("Round Off") && interTfoot.includes("-0.40"), "Inter-State InvPurch must render Round Off when non-zero");
  assert.ok(interTfoot.includes("Rs. 1,180.00"));
  assert.ok(!interTfoot.includes("CGST") && !interTfoot.includes("SGST"), "Inter-State InvPurch must not render CGST/SGST");

  const exemptHtml = printTemplates.renderInvPurch(company, {
    note: {
      invNo: "R13-EXEMPT",
      invDate: "2026-12-04",
      vendorName: "Exempt Vendor",
      taxRegime: "EXEMPT",
      taxableAmt: 0,
      cgstAmt: 0,
      sgstAmt: 0,
      igstAmt: 0,
      totalGst: 0,
      roundOff: 0,
      totVal: 500
    },
    vendor: {},
    lines: [{ dcNo: "DC-3", itemCode: "RM-03", itemName: "Misc", hsnCode: "-", uom: "NOS", accpQty: 1, rate: 500, amount: 500 }]
  });
  const exemptTfoot = exemptHtml.slice(exemptHtml.indexOf("<tfoot>"), exemptHtml.indexOf("</tfoot>"));
  assert.ok(exemptTfoot.includes("Total Invoice Value") && exemptTfoot.includes("Rs. 500.00"));
  assert.ok(!exemptTfoot.includes("Taxable Amount") && !exemptTfoot.includes("CGST") && !exemptTfoot.includes("IGST") && !exemptTfoot.includes("Total GST"));

  const serverSrc = read("server.js");
  const printStart = serverSrc.indexOf('if (type === "invpurch" || type === "invoice-inwards"');
  const printSlice = serverSrc.slice(printStart, printStart + 600);
  assert.ok(printSlice.includes("bundle.meta?.allVendors || bundle.allVendors"), "server.js invpurch print route must look up vendor in bundle.meta?.allVendors");
});

test("R13-3: labour-invoice.js printInvoice renders EXEMPT 0%, 5% CGST/SGST, 0% GST, and 12% IGST rate labels without hardcoded 9%/18%", async () => {
  const labJs = read("public/labour-invoice.js");
  const vm = require("node:vm");
  const fnStart = labJs.indexOf("async function printInvoice(type)");
  const fnEnd = labJs.indexOf("dom.btnTaxPrint.addEventListener", fnStart);
  assert.ok(fnStart !== -1 && fnEnd !== -1, "printInvoice must exist in labour-invoice.js");
  const fnSrc = labJs.slice(fnStart, fnEnd);

  let capturedPreview = null;
  const ctx = {
    factoryState: "24",
    currentNote: null,
    fetch: async () => ({
      ok: true,
      json: async () => ({ head: "Tamba Precision Brass Works\nJamnagar", stateCode: "24" })
    }),
    window: {
      erpSupplyTax: require("../public/supply-tax.js").erpSupplyTax,
      PrintKit: {
        companyContext: (raw) => ({ name: "Tamba Precision Brass Works", stateCode: "24", ...raw }),
        masthead: () => "<div>MASTHEAD</div>",
        partyCard: () => "<div>PARTY</div>",
        metaCard: () => "<div>META</div>",
        esc: (s) => String(s || ""),
        fmtDate: (d) => String(d || ""),
        fmtNum: (n, dec = 2) => Number(n || 0).toFixed(dec),
        fmtRs: (n) => `Rs. ${Number(n || 0).toFixed(2)}`,
        wordsINR: () => "Rupees Only",
        bankBox: () => "",
        signatures: () => "<div>SIGN</div>"
      },
      openPrintPreview: (opts) => { capturedPreview = opts; }
    }
  };
  vm.runInNewContext(fnSrc, ctx);

  // 1. EXEMPT 0%
  ctx.currentNote = {
    invNo: "R13-EX", invDate: "2026-12-04", custName: "Test Cust", taxRegime: "EXEMPT", posState: "24",
    taxableAmt: 1000, cgstRate: 0, cgstAmt: 0, sgstRate: 0, sgstAmt: 0, igstRate: 0, igstAmt: 0, totalGst: 0, totVal: 1000, lines: []
  };
  await ctx.printInvoice("tax");
  assert.ok(capturedPreview.html.includes("Non-GST / Exempt (0%)"), "EXEMPT printInvoice must render Non-GST / Exempt (0%)");
  assert.ok(!capturedPreview.html.includes("CGST (9%)") && !capturedPreview.html.includes("SGST (9%)") && !capturedPreview.html.includes("IGST (18%)"), "EXEMPT printInvoice must not leak 9% or 18%");

  // 2. Intra-State 5% GST (2.5% + 2.5%)
  ctx.currentNote = {
    invNo: "R13-5", invDate: "2026-12-04", custName: "Test Cust", taxRegime: "GST", posState: "24",
    taxableAmt: 1000, cgstRate: 2.5, cgstAmt: 25, sgstRate: 2.5, sgstAmt: 25, igstRate: 0, igstAmt: 0, totalGst: 50, totVal: 1050, lines: []
  };
  await ctx.printInvoice("tax");
  assert.ok(capturedPreview.html.includes("CGST (2.5%)") && capturedPreview.html.includes("SGST (2.5%)"), "5% GST printInvoice must render CGST (2.5%) and SGST (2.5%)");
  assert.ok(!capturedPreview.html.includes("CGST (9%)"), "5% GST printInvoice must not hardcode 9%");

  // 3. Intra-State 0% GST (nullish ?? check preserves 0)
  ctx.currentNote = {
    invNo: "R13-0", invDate: "2026-12-04", custName: "Test Cust", taxRegime: "GST", posState: "24",
    taxableAmt: 1000, cgstRate: 0, cgstAmt: 0, sgstRate: 0, sgstAmt: 0, igstRate: 0, igstAmt: 0, totalGst: 0, totVal: 1000, lines: []
  };
  await ctx.printInvoice("tax");
  assert.ok(capturedPreview.html.includes("CGST (0%)") && capturedPreview.html.includes("SGST (0%)"), "0% GST printInvoice must preserve 0% via nullish coalescing");

  // 4. Inter-State 12% IGST
  ctx.currentNote = {
    invNo: "R13-12", invDate: "2026-12-04", custName: "Test Cust", taxRegime: "GST", posState: "29",
    taxableAmt: 1000, cgstRate: 0, cgstAmt: 0, sgstRate: 0, sgstAmt: 0, igstRate: 12, igstAmt: 120, totalGst: 120, totVal: 1120, lines: []
  };
  await ctx.printInvoice("tax");
  assert.ok(capturedPreview.html.includes("IGST (12%)"), "12% Inter-State IGST printInvoice must render IGST (12%)");
  assert.ok(!capturedPreview.html.includes("IGST (18%)"), "12% Inter-State IGST printInvoice must not hardcode 18%");
});
test("GST, Reports, Audit Trail and Traceability open as workspace screens, not floating boxes", () => {
  const html = read("public/index.html");
  const stage = html.slice(html.indexOf('<div class="stage">'), html.indexOf("</main>", html.indexOf('<div class="stage">')));
  for (const id of ["gst-reports", "reports-window", "audit-window", "traceability-window"]) {
    const tag = stage.match(new RegExp(`<section id="${id}"[^>]*>`));
    assert.ok(tag, `#${id} must sit inside .stage`);
    assert.ok(!/erp-workspace-modal|no-layout-override|role="dialog"/.test(tag[0]), `#${id} must not be a dialog`);
  }
  const css = read("public/modern-theme.css");
  assert.ok(!/#traceability-window \{\s*position: fixed/.test(css), "no fixed-size rule: it outranks the workspace layout");
  assert.ok(!css.includes("#gst-reports > div:last-child"), "that div is the whole GST report body, not a button bar");
});
