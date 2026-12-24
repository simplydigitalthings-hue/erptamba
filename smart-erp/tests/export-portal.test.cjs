"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { pool } = require("../db");

const engine = require("../export-portal-engine");

test("calculateExportCommercials computes FOB/CIF/DDP totals, zero-default incentives, FX gain/loss, and rejects >100% or booleans", () => {
  const fob = engine.calculateExportCommercials({
    incoterm: "FOB",
    fobValueFx: 10000,
    freightFx: 500,
    insuranceFx: 100,
    invoiceFxRate: 84,
    realizedFxRate: 85.5,
    rodtepPct: "",
    drawbackPct: ""
  });
  assert.equal(fob.invoiceValueFx, 10000);
  assert.equal(fob.invoiceValueInr, 840000);
  assert.equal(fob.realizedValueInr, 855000);
  assert.equal(fob.fxGainLossInr, 15000);
  assert.equal(fob.rodtepInr, 0);
  assert.equal(fob.drawbackInr, 0);

  const cif = engine.calculateExportCommercials({
    incoterm: "CIF",
    fobValueFx: 20000,
    freightFx: 1200,
    insuranceFx: 300,
    invoiceFxRate: 90,
    realizedFxRate: 88.5,
    rodtepPct: 1.5,
    drawbackPct: 1.2
  });
  assert.equal(cif.invoiceValueFx, 21500);
  assert.equal(cif.invoiceValueInr, 1935000);
  assert.equal(cif.realizedValueInr, 1902750);
  assert.equal(cif.fxGainLossInr, -32250);
  assert.equal(cif.rodtepInr, 27000);
  assert.equal(cif.drawbackInr, 21600);
  assert.equal(cif.totalIncentiveInr, 48600);

  assert.throws(() => engine.calculateExportCommercials({ incoterm: "FOB", fobValueFx: -100 }), /non-negative/i);
  assert.throws(() => engine.calculateExportCommercials({ incoterm: "FOB", rodtepPct: 150 }), /100/i);
  assert.throws(() => engine.calculateExportCommercials({ incoterm: "FOB", fobValueFx: true }), /non-negative/i);
});

test("toIsoDate preserves local calendar date for JS Date objects (no IST 1-day-back shift)", () => {
  // Local midnight in any positive UTC offset (e.g. IST +05:30) would shift back 1 day with toISOString()
  const localMay1 = new Date(2026, 4, 1, 0, 0, 0);
  assert.equal(engine.toIsoDate(localMay1), "2026-05-01");
  assert.equal(engine.toIsoDate("2026-12-24"), "2026-12-24");
  assert.equal(engine.toIsoDate("2026-02-31"), "");
});

test("deriveOrderTimeline never fabricates QC pass on FAIL spectro and respects shipment status", () => {
  const failQc = engine.deriveOrderTimeline({
    po: { pono: "EXP-PO-1", podate: "2026-12-01" },
    travelers: [],
    spectro: [{ heat_no: "H-1", qa_status: "FAIL", sample_date: "2026-12-08" }],
    packing: [{ packing_no: "PKG-1", status: "PACKED", total_crates: 1, total_qty_pieces: 100, packing_date: "2026-12-10" }],
    invoices: []
  });
  const qcStage = failQc.stages.find((s) => s.key === "QC_SPECTRO");
  assert.notEqual(qcStage.status, "done", "FAIL spectro must never show done");

  const shipped = engine.deriveOrderTimeline({
    po: { pono: "EXP-PO-1", podate: "2026-12-01" },
    travelers: [{ traveler_no: "TRC-1", status: "COMPLETED", current_stage_name: "Final QC", updated_at: "2026-12-10" }],
    spectro: [{ heat_no: "H-99", qa_status: "PASS", sample_date: "2026-12-08" }],
    packing: [{ packing_no: "PKG-1", status: "DISPATCHED", total_crates: 2, total_qty_pieces: 5000, packing_date: "2026-12-12" }],
    invoices: [{ invno: "EXP-INV-1", invdate: "2026-12-14" }],
    shipment: { status: "SHIPPED", bl_awb_no: "BL-123" }
  });
  assert.equal(shipped.currentStage, "DISPATCHED");
  assert.equal(shipped.progressPct, 100);
});

test("renderExportPacketHtml escapes XSS, avoids fabricated RoHS/0.00% MTC readings, and hides freight/insurance on FOB/EXW", () => {
  const baseArgs = {
    shipment: {
      shipment_no: "EXP-2026-001",
      shipment_date: "2026-12-24",
      po_no: "PO-99",
      invoice_no: "INV-99",
      customer_name: `Euro <script>alert(1)</script> GmbH`,
      buyer_country: "Germany",
      currency: "EUR",
      incoterm: "FOB",
      port_of_loading: "Mundra Port (INMUN1)",
      port_of_discharge: "Hamburg",
      lut_no: "AD2404260001234",
      hs_code_summary: "74198090",
      fob_value_fx: 15000,
      freight_fx: 800,
      insurance_fx: 200,
      invoice_value_fx: 15000
    },
    company: { name: "GREY INDUSTRIES", address: "GIDC Jamnagar", stateName: "Gujarat", gstin: "24AABCG1234F1Z5" },
    items: [{ code: "BR-101", name: "Brass Insert M6", hsn: "74198090", qty: 10000, rate: 1.5, amount: 15000 }],
    packing: null,
    crates: [],
    spectro: { heat_no: "H-1", alloy_grade: "IS-319", cu_pct: 58.2, zn_pct: null, pb_pct: null, rohs_compliant: false, reach_compliant: false, qa_status: "HOLD" }
  };

  // FOB invoice must NOT print Freight/Insurance rows that break the total sum
  const invHtml = engine.renderExportPacketHtml({ docKind: "commercial_invoice", ...baseArgs });
  assert.ok(!invHtml.includes("<script>alert(1)</script>"));
  assert.ok(!invHtml.includes("Freight (EUR)"), "FOB invoice should not display Freight row");
  assert.ok(!invHtml.includes("Insurance (EUR)"), "FOB invoice should not display Insurance row");

  // COO/RoHS must NOT fabricate EU RoHS 3 compliance when rohs_compliant === false or qa_status !== PASS
  const cooHtml = engine.renderExportPacketHtml({ docKind: "coo_lut_rohs", ...baseArgs });
  assert.match(cooHtml, /Pending Lab Verification|Non-Compliant/i);
  assert.ok(!cooHtml.includes("Materials verified compliant with EU RoHS 3"), "Must not fabricate RoHS compliance when false");

  const holdCooHtml = engine.renderExportPacketHtml({
    docKind: "coo_lut_rohs",
    ...baseArgs,
    spectro: { ...baseArgs.spectro, rohs_compliant: true, reach_compliant: true, qa_status: "HOLD" }
  });
  assert.ok(!holdCooHtml.includes("Materials verified compliant with EU RoHS 3"), "HOLD qa_status must not assert verified RoHS compliance");

  // 3.1 MTC must render null Zn/Pb as "-" not "0.00"
  const mtcHtml = engine.renderExportPacketHtml({ docKind: "mtc_31", ...baseArgs });
  assert.ok(mtcHtml.includes("58.20"));
  assert.ok(mtcHtml.includes('<td class="num">-</td>'), "Null spectro readings must render as '-' not '0.00'");
});

test("Postgres integration (non-destructive): strict boolean parsing, allow_invoice=false redaction, and orphan token revocation on shipment delete", async () => {
  const testCtx = { factoryId: 1, yearLabel: "2099-00" };
  let shipmentId = null;
  let tokenId = null;

  try {
    const saved = await engine.saveExportShipment(pool, {
      ...testCtx,
      shipment_no: "EXP-TEST-02",
      shipment_date: "2099-05-01",
      customer_name: "Nordic Brass AB",
      buyer_country: "Sweden",
      currency: "EUR",
      incoterm: "CIF",
      fob_value_fx: 12000,
      freight_fx: 600,
      insurance_fx: 150,
      invoice_no: "SECRET-INV-99",
      invoice_fx_rate: 90,
      realized_fx_rate: 91.5,
      rodtep_pct: 1.5,
      drawback_pct: 1.0
    });
    shipmentId = saved.id;
    assert.equal(saved.invoice_value_fx, 12750);

    // String "false" must parse as boolean false (not Boolean("false") === true!)
    const tok = await engine.createPortalToken(pool, {
      ...testCtx,
      customer_name: "Nordic Brass AB",
      po_no: "TEST-PO-99",
      shipment_id: shipmentId,
      allow_invoice: "false",
      allow_packing: true,
      allow_mtc: "false",
      allow_coo: false,
      expires_in_days: 30,
      created_by: "test_suite"
    });
    tokenId = tok.id;
    assert.equal(tok.allow_invoice, false);
    assert.equal(tok.allow_mtc, false);
    assert.equal(tok.allow_coo, false);

    // Public tracking with allow_invoice=false MUST NOT leak invoice_no or invoice_value_fx
    const pub = await engine.resolvePublicTracking(pool, tok.token, { recordView: false });
    assert.ok(pub !== null);
    assert.equal(pub.permissions.allowInvoice, false);
    assert.equal(pub.permissions.allowCoo, false);
    assert.equal(pub.shipment.invoice_no, undefined, "Must redact invoice_no when allow_invoice=false");
    assert.equal(pub.shipment.invoice_value_fx, undefined, "Must redact invoice_value_fx when allow_invoice=false");

    // Deleting shipment MUST auto-revoke linked portal token
    await engine.deleteExportShipment(pool, { ...testCtx, id: shipmentId });
    shipmentId = null;
    const afterDelete = await engine.resolvePublicTracking(pool, tok.token, { recordView: false });
    assert.equal(afterDelete, null, "Deleting shipment must revoke linked tracking token");
  } finally {
    if (tokenId) await pool.query("DELETE FROM customer_portal_tokens WHERE id = $1", [tokenId]);
    if (shipmentId) await pool.query("DELETE FROM export_shipments WHERE id = $1", [shipmentId]);
  }
});

test.after(async () => {
  await pool.end();
});
