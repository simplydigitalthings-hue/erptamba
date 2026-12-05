const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Item Attachments: db.js defines item_attachments table and lookup index", () => {
  const dbJs = read("db.js");
  assert.ok(dbJs.includes("CREATE TABLE IF NOT EXISTS item_attachments"), "db.js must create item_attachments table");
  assert.ok(dbJs.includes("drawing_file_id integer NOT NULL REFERENCES engineering_drawings(drawing_id)"), "item_attachments must reference engineering_drawings");
  assert.ok(dbJs.includes("idx_item_attachments_lookup"), "db.js must create idx_item_attachments_lookup");
});

test("Item Attachments: drawing-engine.js protects item_attachments in deleteDrawingIfUnreferenced", () => {
  const engineJs = read("drawing-engine.js");
  assert.ok(
    engineJs.includes("SELECT 1 FROM item_attachments ia WHERE ia.factory_id = $1 AND ia.drawing_file_id = $2"),
    "deleteDrawingIfUnreferenced must check item_attachments before deleting a drawing blob"
  );
});

test("Item Attachments: server.js exposes list, upload, and delete routes with tenant scoping", () => {
  const serverJs = read("server.js");
  assert.ok(serverJs.includes('url.pathname === "/api/item-attachments"'), "Must expose GET /api/item-attachments");
  assert.ok(serverJs.includes('url.pathname === "/api/item-attachments/upload"'), "Must expose POST /api/item-attachments/upload");
  assert.ok(serverJs.includes('url.pathname === "/api/item-attachments/delete"'), "Must expose POST /api/item-attachments/delete");
  assert.ok(serverJs.includes("async function handleItemAttachmentsList"), "Must define handleItemAttachmentsList");
  assert.ok(serverJs.includes("async function handleItemAttachmentUpload"), "Must define handleItemAttachmentUpload");
  assert.ok(serverJs.includes("async function handleItemAttachmentDelete"), "Must define handleItemAttachmentDelete");
  assert.ok(serverJs.includes("WHERE ia.factory_id = $1 AND ia.year_label = $2 AND ia.item_id = $3"), "List query must scope by factory_id, year_label, item_id");
});

test("Item Attachments: item.js and bom.js wire Upload buttons to openItemAttachmentsModal without frmUpload stub", () => {
  const itemJs = read("public/item.js");
  const bomJs = read("public/bom.js");
  const drawingUiJs = read("public/drawing-ui.js");

  assert.ok(!itemJs.includes("Form: frmUpload"), "item.js must no longer contain unbuilt frmUpload stub");
  assert.ok(!bomJs.includes("Form: frmUpload"), "bom.js must no longer contain unbuilt frmUpload stub");
  assert.ok(itemJs.includes("window.openItemAttachmentsModal"), "item.js must open Item Attachments modal");
  assert.ok(bomJs.includes("window.openItemAttachmentsModal"), "bom.js must open Item Attachments modal");
  assert.ok(drawingUiJs.includes("async function openItemAttachmentsModal"), "drawing-ui.js must implement openItemAttachmentsModal");
  assert.ok(drawingUiJs.includes("/api/item-attachments/upload"), "drawing-ui.js must call /api/item-attachments/upload");
  assert.ok(drawingUiJs.includes("/api/item-attachments/delete"), "drawing-ui.js must call /api/item-attachments/delete");
});
