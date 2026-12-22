const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pool, initDatabase } = require("../db");

test("Phase 2: erp_tasks & erp_task_attachments schema and OPEN -> SUBMITTED -> REOPEN -> VERIFIED lifecycle", async () => {
  await initDatabase();
  const facQ = await pool.query("SELECT id FROM factories ORDER BY id LIMIT 1");
  assert.ok(facQ.rows.length > 0, "Expected at least one factory in local DB");
  const factoryId = facQ.rows[0].id;

  let taskId = 0;
  try {
    // 1. Create OPEN task
    const ins = await pool.query(
      `INSERT INTO erp_tasks (
         factory_id, year_label, title, description, priority, status,
         assigned_by, assigned_to_user, assigned_to_role, doc_type, doc_ref, doc_lookup
       ) VALUES ($1,'2026-27','QA inspect brass rod batch','Verify diameter & weight','HIGH','OPEN','OWNER_TEST','QA_USER','QA_INSPECTOR','grn','GRN #10','10')
       RETURNING id, status`,
      [factoryId]
    );
    taskId = ins.rows[0].id;
    assert.equal(ins.rows[0].status, "OPEN");

    // 2. Attach valid PNG proof & submit
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const attIns = await pool.query(
      `INSERT INTO erp_task_attachments (task_id, factory_id, file_name, mime_type, file_data, uploaded_by)
       VALUES ($1,$2,'batch_photo.png','image/png',$3,'QA_USER') RETURNING id`,
      [taskId, factoryId, pngBuf]
    );
    assert.ok(attIns.rows[0].id > 0);

    await pool.query(
      `UPDATE erp_tasks SET status = 'SUBMITTED', completion_note = 'Passed micrometer check', completed_by = 'QA_USER', completed_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [taskId]
    );
    const subQ = await pool.query("SELECT status, completion_note FROM erp_tasks WHERE id = $1", [taskId]);
    assert.equal(subQ.rows[0].status, "SUBMITTED");

    // 3. Reopen with note
    await pool.query(
      `UPDATE erp_tasks SET status = 'OPEN', verify_note = 'Need weighbridge slip photo' WHERE id = $1`,
      [taskId]
    );
    const reQ = await pool.query("SELECT status, verify_note FROM erp_tasks WHERE id = $1", [taskId]);
    assert.equal(reQ.rows[0].status, "OPEN");
    assert.equal(reQ.rows[0].verify_note, "Need weighbridge slip photo");

    // 4. Verify & close
    await pool.query(
      `UPDATE erp_tasks SET status = 'VERIFIED', verified_by = 'OWNER_TEST', verified_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [taskId]
    );
    const verQ = await pool.query("SELECT status, verified_by FROM erp_tasks WHERE id = $1", [taskId]);
    assert.equal(verQ.rows[0].status, "VERIFIED");
    assert.equal(verQ.rows[0].verified_by, "OWNER_TEST");
  } finally {
    if (taskId > 0) {
      await pool.query("DELETE FROM erp_tasks WHERE id = $1", [taskId]);
    }
  }
});

test("Phase 2: server.js enforces isAllowedUploadBuffer and tenant scoping on task attachments", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.ok(src.includes("async function handleTasksComplete"), "handleTasksComplete must exist");
  assert.ok(src.includes("isAllowedUploadBuffer(buf, fname)"), "Task uploads must validate magic bytes via isAllowedUploadBuffer");
  assert.ok(src.includes("X-Content-Type-Options\": \"nosniff\""), "Task attachment download must set nosniff");
  assert.ok(src.includes("WHERE id = $1 AND factory_id = $2"), "Task attachment download must enforce factory_id tenant scoping");
});
