const test = require("node:test");
const assert = require("node:assert/strict");
const { pool } = require("../db");

// Skips quietly when the dev database is not running, like audit-fixes.test.cjs.
const offline = (err) => err && /ECONNREFUSED|timeout|ENOTFOUND/i.test(err.message);

test.after(() => pool.end().catch(() => {}));

test("the pool returns date and timestamp columns as the text Postgres stored", async () => {
  let client;
  try {
    client = await pool.connect();
    await client.query("CREATE TEMP TABLE date_seam_t (d date, ts timestamp, tz timestamptz)");
    await client.query("INSERT INTO date_seam_t VALUES ('2026-12-16', '2026-12-16 00:15:07.123', '2026-12-16 00:15:07+05:30'), (NULL, NULL, NULL)");
    const { rows } = await client.query("SELECT d, ts, tz FROM date_seam_t ORDER BY d NULLS LAST");
    assert.equal(rows[0].d, "2026-12-16");
    assert.equal(rows[0].ts, "2026-12-16T00:15:07");
    assert.ok(rows[0].tz instanceof Date, "timestamptz stays a Date (audit signatures, session expiry)");
    assert.equal(rows[0].tz.toISOString(), "2026-12-15T18:45:07.000Z");
    assert.equal(rows[1].d, null);
    assert.equal(rows[1].ts, null);
    // A date written back as read keeps its day
    const back = await client.query("SELECT $1::date AS d, $2::timestamp AS ts", [rows[0].d, rows[0].ts]);
    assert.deepEqual(back.rows[0], { d: "2026-12-16", ts: "2026-12-16T00:15:07" });
  } catch (err) {
    if (offline(err)) return;
    throw err;
  } finally {
    if (client) client.release();
  }
});

test("the audit chain still verifies through the app pool", async () => {
  const { recordAuditLog, verifyAuditIntegrity } = require("../audit-engine");
  const yearLabel = "SEAM-" + process.pid + "-" + Date.now();
  let factoryId;
  try {
    factoryId = (await pool.query("SELECT id FROM factories ORDER BY id LIMIT 1")).rows[0].id;
    for (let i = 0; i < 3; i += 1) {
      await recordAuditLog(pool, { factoryId, yearLabel, username: "test", action: "TEST", module: "DATE_SEAM", recordId: String(i) });
    }
    const result = await verifyAuditIntegrity(pool, { factoryId, yearLabel });
    assert.equal(result.totalRecords, 3);
    assert.equal(result.ok, true, result.message);
  } catch (err) {
    if (offline(err)) return;
    throw err;
  } finally {
    if (factoryId) await pool.query("DELETE FROM audit_trail WHERE factory_id = $1 AND year_label = $2", [factoryId, yearLabel]).catch(() => {});
  }
});
