// Custom report builder (report-builder.js). Pure tests of the compiler, plus database tests that skip
// quietly when the dev database is offline. Test rows go under their own year_label and are removed afterwards.
const test = require("node:test");
const assert = require("node:assert/strict");
const { pool } = require("../db");
const B = require("../report-builder");

const offline = (err) => err && /ECONNREFUSED|timeout|ENOTFOUND/i.test(err.message);
const TODAY = "2026-12-17";
const owner = { factoryId: 1, yearLabel: "2026-27", role: "OWNER", today: TODAY };
const store = { ...owner, role: "STORE_KEEPER" };
const status = (code) => (e) => e.status === code;

test("the compiler refuses anything outside the dataset's whitelist", () => {
  assert.throws(() => B.compile({ dataset: "users" }, owner), status(400));
  assert.throws(() => B.compile({ dataset: "dcs", columns: ["password_stored"] }, owner), status(400));
  assert.throws(() => B.compile({ dataset: "dcs", filters: [{ field: "party", op: "drop", value: "x" }] }, owner), status(400));
  assert.throws(() => B.compile({ dataset: "dcs", groupBy: { field: "party" }, values: [{ field: "qty", agg: "median" }] }, owner), status(400));
  assert.throws(() => B.compile({ dataset: "dcs", groupBy: { field: "qty" } }, owner), status(400), "numbers are not grouped on");
  assert.throws(() => B.compile({ dataset: "dcs", filters: [{ field: "qty", op: "gt", value: "abc" }] }, owner), status(400));
  assert.throws(() => B.compile({ dataset: "grn_lines" }, { ...owner, role: "ACCOUNTS_BILLING" }), status(403), "dataset outside the role");
});

test("user text only ever reaches SQL as a parameter", () => {
  const evil = "x'); DROP TABLE item; --";
  const c = B.compile({ dataset: "dcs", filters: [{ field: "party", op: "contains", value: evil }, { field: "kind", op: "is", value: evil }] }, owner);
  assert.ok(!c.sql.includes("DROP TABLE"));
  assert.ok(c.params.includes(evil));
  assert.ok(c.params.includes("x'); DROP TABLE item; --".replace(/[\\%_]/g, (m) => "\\" + m)));
});

test("money is refused for Store in a new spec, and dropped from a saved one", () => {
  assert.throws(() => B.compile({ dataset: "dcs", columns: ["dcNo", "value"] }, store), status(403));
  assert.throws(() => B.compile({ dataset: "dcs", groupBy: { field: "party" }, values: [{ field: "value", agg: "sum" }] }, store), status(403));
  const { spec, hidden } = B.stripMoney({ dataset: "dcs", columns: ["dcNo", "value"], filters: [{ field: "value", op: "gt", value: 5 }], groupBy: { field: "party" }, values: [{ field: "value", agg: "sum" }] }, "STORE_KEEPER");
  assert.deepEqual(hidden, ["Value"]);
  assert.deepEqual([spec.columns, spec.filters, spec.values], [["dcNo"], [], [{ agg: "count" }]]);
  assert.doesNotThrow(() => B.compile(spec, store));
  assert.ok(!B.datasetsFor("STORE_KEEPER").some((d) => d.fields.some((f) => f.type === "money")));
  assert.ok(!B.datasetsFor("STORE_KEEPER").some((d) => d.key === "outstanding"));
});

test("relative periods resolve from today, financial year from April", () => {
  const r = (kind) => B.periodRange({ kind }, TODAY);
  assert.deepEqual(r("this_month"), ["2026-12-01", "2026-12-31"]);
  assert.deepEqual(r("last_month"), ["2026-11-01", "2026-11-30"]);
  assert.deepEqual(r("this_quarter"), ["2026-10-01", "2026-12-31"]);
  assert.deepEqual(r("this_fy"), ["2026-04-01", "2027-03-31"]);
  assert.deepEqual(r("last_fy"), ["2025-04-01", "2026-03-31"]);
  assert.deepEqual(r("last_30"), ["2026-11-18", "2026-12-17"]);
  assert.deepEqual(B.periodRange({ kind: "this_fy" }, "2027-03-31"), ["2026-04-01", "2027-03-31"]);
  assert.deepEqual(B.periodRange({ kind: "custom", from: "2026-12-10", to: "2026-12-01" }, TODAY), ["2026-12-01", "2026-12-10"]);
  assert.equal(r("all"), null);
  assert.throws(() => r("someday"), status(400));
});

test("bucket labels: a March date and an April date fall in different financial years", () => {
  assert.equal(B.bucketLabel("2026-04-01", "fy"), "FY 2026-27");
  assert.equal(B.bucketLabel("2026-01-01", "quarter"), "Jan-Mar 2026");
  assert.equal(B.bucketLabel("2026-12-01", "month"), "Dec 2026");
});

test("rows, totals and ratios against the database", async (t) => {
  const Y = "RB-" + process.pid;
  let fid = null;
  try {
    fid = (await pool.query("SELECT id FROM factories ORDER BY id LIMIT 1")).rows[0].id;
  } catch (err) {
    if (offline(err)) return t.skip("database offline");
    throw err;
  }
  const ctx = { factoryId: fid, yearLabel: Y, role: "OWNER", today: TODAY };
  const plant = { ...ctx, role: "PLANT_MANAGER" };
  const who = (username, role) => ({ factoryId: fid, username, role });
  const savedIds = [];
  try {
    await pool.query("INSERT INTO customer (factory_id, year_label, cust_id, cust_name) VALUES ($1, $2, 990101, 'RB Alpha'), ($1, $2, 990102, 'RB Beta')", [fid, Y]);
    await pool.query("INSERT INTO vendor (factory_id, year_label, vendor_code, vendor_name) VALUES ($1, $2, 990101, 'RB Vendor')", [fid, Y]);
    await pool.query(
      `INSERT INTO dcinv (factory_id, year_label, dcinvid, dcno, dcdate, custid, invno, invdate, totval, balance, totqty) VALUES
       ($1, $2, 990101, 'RB-DC1', '2026-11-03', 990101, 'RB-INV1', '2026-11-03', 100, 0, 1),
       ($1, $2, 990102, 'RB-DC2', '2026-11-20', 990101, 'RB-INV2', '2026-11-20', 300, 0, 3),
       ($1, $2, 990103, 'RB-DC3', '2026-12-02', 990102, 'RB-INV3', '2026-12-02', 50, 0, 2)`,
      [fid, Y]
    );
    // Two GRN lines: 10% and 50% rejection; the true total is 20/120, not the average of 30%
    await pool.query("INSERT INTO purchase (factory_id, year_label, purchid, vendorcode, grndate, invno, totval, balance) VALUES ($1, $2, 990101, 990101, '2026-12-01', 'RB-P', 0, 0)", [fid, Y]);
    await pool.query(
      `INSERT INTO purchase_sub (factory_id, year_label, purchid, slno, itemid, qty, accpqty, rejqty) VALUES
       ($1, $2, 990101, 1, 0, 100, 90, 10), ($1, $2, 990101, 2, 0, 20, 10, 10), ($1, $2, 990101, 3, 0, 5, 0, 0)`,
      [fid, Y]
    );
    const mine = [{ field: "party", op: "contains", value: "RB " }];

    const byMonth = await B.run(pool, { dataset: "sales_invoices", filters: mine, groupBy: { field: "invDate", bucket: "month" }, values: [{ field: "value", agg: "sum" }, { measure: "invoices" }] }, ctx);
    assert.deepEqual(byMonth.rows, [{ group: "Nov 2026", value_sum: 400, invoices: 2 }, { group: "Dec 2026", value_sum: 50, invoices: 1 }]);
    assert.deepEqual(byMonth.total, { value_sum: 450, invoices: 3 });

    const split = await B.run(pool, { dataset: "sales_invoices", filters: mine, groupBy: { field: "party" }, splitBy: { field: "invDate", bucket: "month" }, values: [{ field: "value", agg: "sum" }] }, ctx);
    assert.deepEqual(split.columns.map((c) => c.label), ["Customer", "Nov 2026", "Dec 2026"]);
    assert.deepEqual(split.rows.find((r) => r.group === "RB Alpha"), { group: "RB Alpha", s0: 400 });
    assert.deepEqual(split.total, { s0: 400, s1: 50 });

    const custom = await B.run(pool, { dataset: "sales_invoices", filters: mine, period: { kind: "custom", from: "2026-11-15", to: "2026-11-30" } }, ctx);
    assert.deepEqual(custom.rows.map((r) => r.invNo), ["RB-INV2"]);
    assert.equal(custom.total.value, 300);

    const rej = await B.run(pool, { dataset: "grn_lines", filters: [{ field: "vendor", op: "is", value: "RB Vendor" }], groupBy: { field: "vendor" }, values: [{ measure: "rejectionPct" }] }, ctx);
    assert.equal(rej.total.rejectionPct, 16.67, "20 rejected of 120 inspected; the uninspected line does not count");

    const pie = await B.run(pool, { dataset: "sales_invoices", filters: mine, groupBy: { field: "invNo" }, chart: { type: "pie" } }, ctx);
    assert.equal(pie.chart.type, "pie");

    const hours = await pool.query(`SELECT ${B.hoursSql("t", "a", "b")} AS h FROM (VALUES ('4.25 hrs', '', ''), ('2:30', '', ''), ('', '10:30 AM', '02:45 PM'), ('', '11:00 PM', '01:30 AM'), ('', '', ''), ('soon', 'x', 'y')) v(t, a, b)`);
    assert.deepEqual(hours.rows.map((r) => (r.h == null ? null : Math.round(Number(r.h) * 100) / 100)), [4.25, 2.5, 4.25, 2.5, null, null]);

    // Saved reports: only the creator or the Owner edits; only the Owner shares
    const spec = { dataset: "sales_invoices", filters: mine };
    const a = await B.saveReport(pool, who("rb-anil", "PLANT_MANAGER"), { name: "RB sales", spec }, plant);
    savedIds.push(a.row.id);
    await assert.rejects(B.saveReport(pool, who("rb-bina", "PLANT_MANAGER"), { id: a.row.id, name: "Mine now", spec }, plant), status(403));
    await assert.rejects(B.deleteReport(pool, who("rb-bina", "PLANT_MANAGER"), a.row.id), status(403));
    await assert.rejects(B.saveReport(pool, who("rb-anil", "PLANT_MANAGER"), { id: a.row.id, name: "RB sales", spec, sharedRoles: ["STORE_KEEPER"] }, plant), status(403));
    const copy = await B.saveReport(pool, who("rb-bina", "PLANT_MANAGER"), { name: "RB sales (copy)", spec }, plant);
    savedIds.push(copy.row.id);
    assert.equal((await B.listSaved(pool, who("rb-bina", "PLANT_MANAGER"))).shared.some((r) => r.id === a.row.id), false, "not shared yet");
    const shared = await B.saveReport(pool, who("rb-owner", "OWNER"), { id: a.row.id, name: "RB sales", spec, sharedRoles: ["PLANT_MANAGER", "NOPE"] }, ctx);
    assert.deepEqual(shared.row.sharedRoles, ["PLANT_MANAGER"]);
    assert.equal(shared.row.canEdit, true, "the Owner may edit anyone's report");
    const bina = await B.listSaved(pool, who("rb-bina", "PLANT_MANAGER"));
    assert.equal(bina.shared.find((r) => r.id === a.row.id).canEdit, false);
    assert.ok(bina.mine.some((r) => r.id === copy.row.id));
    await assert.rejects(B.saveReport(pool, who("rb-anil", "PLANT_MANAGER"), { name: "Bad", spec: { dataset: "users" } }, plant), status(400), "a spec that would not run is not saved");
    await assert.rejects(B.saveReport(pool, who("rb-anil", "PLANT_MANAGER"), { name: "", spec }, plant), status(400));
    await B.deleteReport(pool, who("rb-anil", "PLANT_MANAGER"), a.row.id);
    assert.equal((await pool.query("SELECT 1 FROM saved_reports WHERE id = $1", [a.row.id])).rows.length, 0);
  } catch (err) {
    if (offline(err)) return;
    throw err;
  } finally {
    if (fid) {
      for (const id of savedIds) await pool.query("DELETE FROM saved_reports WHERE id = $1", [id]).catch(() => {});
      for (const tb of ["dcinv", "purchase_sub", "purchase", "customer", "vendor"]) {
        await pool.query(`DELETE FROM ${tb} WHERE factory_id = $1 AND year_label = $2`, [fid, Y]).catch(() => {});
      }
    }
    await pool.end().catch(() => {});
  }
});
