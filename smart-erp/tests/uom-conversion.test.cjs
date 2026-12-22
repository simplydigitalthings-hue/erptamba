const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pool, initDatabase } = require("../db");

test("Dual-UOM: resolveItemUomFactor handles BOX->NOS (100), direct NOS->NOS (1), and same-unit (1)", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  const match = src.match(/function resolveItemUomFactor\([\s\S]*?\n\}/);
  assert.ok(match, "resolveItemUomFactor must exist in server.js");
  // eslint-disable-next-line no-new-func
  const resolveItemUomFactor = new Function(`${match[0]}; return resolveItemUomFactor;`)();

  const item = { measure_unit: "NOS", purchase_unit: "BOX", unit_convert: 100 };
  assert.deepEqual(resolveItemUomFactor(item, "BOX"), { purchUom: "BOX", stockUom: "NOS", factor: 100 });
  assert.deepEqual(resolveItemUomFactor(item, "NOS"), { purchUom: "NOS", stockUom: "NOS", factor: 1 });
  assert.deepEqual(resolveItemUomFactor(item, ""), { purchUom: "BOX", stockUom: "NOS", factor: 100 });

  const same = { measure_unit: "KGs", purchase_unit: "KGs", unit_convert: 1 };
  assert.deepEqual(resolveItemUomFactor(same, "KGs"), { purchUom: "KGs", stockUom: "KGs", factor: 1 });

  const badConv = { measure_unit: "NOS", purchase_unit: "BOX", unit_convert: 0 };
  assert.deepEqual(resolveItemUomFactor(badConv, "BOX"), { purchUom: "BOX", stockUom: "NOS", factor: 1 });
});

test("Dual-UOM: purchase_sub stores frozen uom_factor snapshot and stock valuation divides Purchase Rate by factor", async () => {
  await initDatabase();
  const colsQ = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'purchase_sub' AND column_name IN ('purch_uom', 'stock_uom', 'uom_factor')`
  );
  const cols = new Set(colsQ.rows.map((r) => r.column_name));
  assert.ok(cols.has("purch_uom"), "purchase_sub.purch_uom must exist");
  assert.ok(cols.has("stock_uom"), "purchase_sub.stock_uom must exist");
  assert.ok(cols.has("uom_factor"), "purchase_sub.uom_factor must exist");

  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.ok(src.includes("const stockQty = Number((poQtyToDeduct * conv.factor).toFixed(6));"), "GRN must multiply poQtyToDeduct by conv.factor for stockQty");
  assert.ok(src.includes("const stockRate = conv.factor > 0 ? Number((poRate / conv.factor).toFixed(6)) : poRate;"), "GRN must divide poRate by conv.factor for stock valuation");
  assert.ok(src.includes("const recdStock = Number(((Number(l.qtyRecd) || 0) * factor).toFixed(6));"), "SCN must issue recdStock in Stock UOM from temp store");
  assert.ok(src.includes("const accpStock = Number((accp * factor).toFixed(6));"), "SCN must credit accpStock in Stock UOM to destination store");
  assert.ok(src.includes("SET accpqty = $1, rejqty = $2, rejrowrem = $3, stkqty = $4, qtyconv = $4"), "SCN must keep accpqty in Purchase UOM and stkqty/qtyconv in Stock UOM");
});
