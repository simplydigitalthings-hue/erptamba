"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  calculateCbm,
  reconcilePackingHierarchy,
  renderMasterPackingListHtml,
  DEFAULT_CONTAINER_TYPES
} = require("../packing-engine");

test("calculateCbm computes cubic meters from cm accurately", () => {
  assert.equal(calculateCbm(100, 80, 75), 0.6);
  assert.equal(calculateCbm(120, 80, 95), 0.912);
  assert.equal(calculateCbm(35, 25, 20), 0.0175);
  assert.equal(calculateCbm(0, 80, 75), 0);
  assert.equal(calculateCbm(-10, 20, 30), 0);
});

test("DEFAULT_CONTAINER_TYPES seeds standard boxes, inner pouch, and crates", () => {
  assert.ok(Array.isArray(DEFAULT_CONTAINER_TYPES));
  assert.ok(DEFAULT_CONTAINER_TYPES.length >= 6);
  assert.ok(DEFAULT_CONTAINER_TYPES.some((c) => c.category === "BOX"));
  assert.ok(DEFAULT_CONTAINER_TYPES.some((c) => c.category === "CRATE"));
  assert.ok(DEFAULT_CONTAINER_TYPES.some((c) => c.category === "INNER"));
});

test("reconcilePackingHierarchy computes exact 3-level Box -> Crate -> Dispatch totals", () => {
  // 4 boxes in Crate 1 (each 0.55 kg tare, 10.55 kg gross => 10.00 kg net)
  // Crate 1 empty tare = 18.0 kg, dims 100x80x75 cm (0.6 CBM)
  // Plus 1 loose box (0.90 kg tare, 15.90 kg gross => 15.00 kg net, dims 40x30x25 cm = 0.03 CBM)
  // APW = 10 g/pc => 10 kg net = 1000 pcs per crated box, 15 kg net = 1500 pcs for loose box
  const cartons = [
    { crate_no: 1, box_type: "5-Ply Master Carton", tare_weight_kg: 0.55, gross_weight_kg: 10.55, inner_pack_count: 10, pcs_per_inner_pack: 100 },
    { crate_no: 1, box_type: "5-Ply Master Carton", tare_weight_kg: 0.55, gross_weight_kg: 10.55, inner_pack_count: 10, pcs_per_inner_pack: 100 },
    { crate_no: 1, box_type: "5-Ply Master Carton", tare_weight_kg: 0.55, gross_weight_kg: 10.55, inner_pack_count: 10, pcs_per_inner_pack: 100 },
    { crate_no: 1, box_type: "5-Ply Master Carton", tare_weight_kg: 0.55, gross_weight_kg: 10.55, inner_pack_count: 10, pcs_per_inner_pack: 100 },
    { crate_no: null, box_type: "7-Ply Export Heavy Carton", tare_weight_kg: 0.90, gross_weight_kg: 15.90, length_cm: 40, width_cm: 30, height_cm: 25 }
  ];
  const crates = [
    {
      crate_no: 1,
      crate_type: "Wooden Export Crate (ISPM-15)",
      tare_weight_kg: 18.0,
      length_cm: 100,
      width_cm: 80,
      height_cm: 75
    }
  ];

  const result = reconcilePackingHierarchy(cartons, crates, 10, "PKG-2026-0001");

  // Crate 1 checks: 4 boxes, net = 40 kg, boxes gross = 42.20 kg, crate gross = 42.20 + 18.0 = 60.20 kg
  assert.equal(result.crates.length, 1);
  assert.equal(result.crates[0].total_boxes, 4);
  assert.equal(result.crates[0].net_weight_kg, 40);
  assert.equal(result.crates[0].gross_weight_kg, 60.2);
  assert.equal(result.crates[0].cbm, 0.6);

  // Totals checks:
  // total_net_weight_kg = 40 + 15 = 55 kg
  // total_gross_weight_kg = 42.20 + 15.90 = 58.10 kg
  // total_tare_weight_kg = 2.20 + 0.90 = 3.10 kg
  // crate_tare_total_kg = 18.0 kg
  // dispatch_gross_weight_kg = 60.20 (crate 1) + 15.90 (loose) = 76.10 kg
  // total_cbm = 0.6 + 0.03 = 0.63 CBM
  // total_qty_pieces = 4*1000 + 1500 = 5500 pcs
  assert.equal(result.totals.total_cartons, 5);
  assert.equal(result.totals.total_crates, 1);
  assert.equal(result.totals.total_net_weight_kg, 55);
  assert.equal(result.totals.total_gross_weight_kg, 58.1);
  assert.equal(result.totals.total_tare_weight_kg, 3.1);
  assert.equal(result.totals.crate_tare_total_kg, 18);
  assert.equal(result.totals.dispatch_gross_weight_kg, 76.1);
  assert.equal(result.totals.total_cbm, 0.63);
  assert.equal(result.totals.total_qty_pieces, 5500);
});

test("reconcilePackingHierarchy stays backward-compatible when crates array is empty", () => {
  const result = reconcilePackingHierarchy(
    [{ box_type: "5-Ply Master Carton", tare_weight_kg: 0.5, gross_weight_kg: 5.5 }],
    [],
    5,
    "PKG-2026-0002"
  );

  assert.equal(result.totals.total_crates, 0);
  assert.equal(result.totals.crate_tare_total_kg, 0);
  assert.equal(result.totals.total_net_weight_kg, 5);
  assert.equal(result.totals.total_gross_weight_kg, 5.5);
  assert.equal(result.totals.dispatch_gross_weight_kg, 5.5);
  assert.equal(result.totals.total_qty_pieces, 1000);
});

test("renderMasterPackingListHtml includes Crate Summary, Dispatch Gross, CBM, Shipping Marks, and ISPM-15", async () => {
  const cartons = [
    {
      carton_no: 1,
      crate_no: 1,
      carton_barcode: "CTN-PKG-2026-0099-B01",
      box_type: "5-Ply Master Carton",
      inner_pack_count: 10,
      pcs_per_inner_pack: 100,
      tare_weight_kg: 0.55,
      gross_weight_kg: 10.55,
      net_weight_kg: 10,
      verified_qty: 1000
    }
  ];
  const html = await renderMasterPackingListHtml(
    {
      packing_no: "PKG-2026-0099",
      packing_date: "2026-12-24",
      customer_name: "ACME PRECISION GMBH",
      ref_doc_type: "DC",
      ref_doc_no: "DC-991",
      part_code: "BR-402",
      part_name: "Brass Fitting M12",
      apw_grams: 10,
      total_cartons: 4,
      total_crates: 1,
      total_net_weight_kg: 40,
      total_gross_weight_kg: 42.2,
      total_tare_weight_kg: 2.2,
      crate_tare_total_kg: 18,
      dispatch_gross_weight_kg: 60.2,
      total_cbm: 0.6,
      total_qty_pieces: 4000,
      shipping_marks: "PORT ROTTERDAM / PO#441",
      fumigation_cert: "IN-HT-40291",
      crates: [
        {
          crate_no: 1,
          crate_barcode: "CRT-PKG-2026-0099-C01",
          crate_type: "Wooden Export Crate (ISPM-15)",
          length_cm: 100,
          width_cm: 80,
          height_cm: 75,
          cbm: 0.6,
          total_boxes: 4,
          tare_weight_kg: 18,
          net_weight_kg: 40,
          gross_weight_kg: 60.2
        }
      ]
    },
    cartons,
    { company_name: "TAMBA PRECISION" }
  );

  assert.match(html, /Crate \/ Pallet Type/i);
  assert.match(html, /CRT-PKG-2026-0099-C01/);
  assert.match(html, /60\.200/);
  assert.match(html, /0\.6000/);
  assert.match(html, /Dispatch Gross Wt/i);
  assert.match(html, /IN-HT-40291/);
  assert.match(html, /PORT ROTTERDAM \/ PO#441/);
});

test("public/packing.js uses design tokens (no hardcoded light linear-gradient) and has Sync label", () => {
  const src = fs.readFileSync(path.join(__dirname, "../public/packing.js"), "utf8");
  assert.ok(!/linear-gradient\(135deg,\s*#f0f9ff/i.test(src), "packing.js should not contain hardcoded light linear-gradient");
  assert.match(src, />Sync<\/button>/, "btn-sync-pcs should have visible Sync label");
  assert.match(src, /btn-bulk-generate/, "Quick Bulk Builder button must exist");
  assert.match(src, /crate-table-body/, "Crates table must exist");
  assert.match(src, /container-master-panel/, "Box & Crate Master panel must exist");
});
