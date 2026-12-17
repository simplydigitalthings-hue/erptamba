// Reports and "needs attention" rules (docs/ideas/reports-dashboard.md). Uses the dev database and
// skips quietly when it is offline. Test rows go under their own year_label and are removed afterwards.
const test = require("node:test");
const assert = require("node:assert/strict");
const { pool } = require("../db");
const R = require("../reports-engine");

const offline = (err) => err && /ECONNREFUSED|timeout|ENOTFOUND/i.test(err.message);
const Y = "RPT-" + process.pid;
const TODAY = "2026-12-17";
const daysAgo = (n) => { const d = new Date(TODAY + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const TABLES = ["dcinv", "purchase", "mfgposub", "mfgpo", "purch_po_sub", "purch_po", "customer", "vendor"];
let factoryId = null;

test.after(async () => {
  if (factoryId) {
    for (const t of TABLES) await pool.query(`DELETE FROM ${t} WHERE factory_id = $1 AND year_label = $2`, [factoryId, Y]).catch(() => {});
  }
  await pool.end().catch(() => {});
});

test("age buckets split at 30, 60 and 90 days", () => {
  assert.deepEqual([0, 30, 31, 60, 61, 90, 91].map(R.ageBucket), ["0-30", "0-30", "31-60", "31-60", "61-90", "61-90", "90+"]);
});

test("reorder gap matches the stock screen rule", () => {
  assert.equal(R.stockToOrder("100", 40), "60");
  assert.equal(R.stockToOrder("100", 100), "");
  assert.equal(R.stockToOrder("", 0), "");
  assert.equal(R.stockToOrder("abc", 0), "");
});

test("rules find the overdue records, skip closed ones, and hide money from Store", async () => {
  let saved = [];
  try {
    factoryId = (await pool.query("SELECT id FROM factories ORDER BY id LIMIT 1")).rows[0].id;
    saved = (await pool.query("SELECT rule_key, threshold, enabled FROM report_rule_settings WHERE factory_id = $1", [factoryId])).rows;
    await pool.query("DELETE FROM report_rule_settings WHERE factory_id = $1", [factoryId]);
    const owner = { factoryId, yearLabel: Y, role: "OWNER", today: TODAY };
    const store = { ...owner, role: "STORE_KEEPER" };
    const before = await R.attention(pool, owner);
    const countOf = (a, key) => (a.items.find((i) => i.key === key) || { count: 0 }).count;

    await pool.query("INSERT INTO customer (factory_id, year_label, cust_id, cust_name) VALUES ($1, $2, 990001, 'RPT Customer')", [factoryId, Y]);
    await pool.query("INSERT INTO vendor (factory_id, year_label, vendor_code, vendor_name) VALUES ($1, $2, 990001, 'RPT Vendor')", [factoryId, Y]);
    // Sales bill 70 days old with 500 unpaid, and a paid one that must not count
    await pool.query(
      `INSERT INTO dcinv (factory_id, year_label, dcinvid, dcno, dcdate, custid, invno, invdate, totval, balance, totqty)
       VALUES ($1, $2, 990001, 'RPT-DC1', $3::date, 990001, 'RPT-INV1', $3::date, 1000, 500, 10),
              ($1, $2, 990002, 'RPT-DC2', $3::date, 990001, 'RPT-INV2', $3::date, 800, 0, 5),
              ($1, $2, 990003, 'RPT-DC3', $4::date, 990001, NULL, NULL, 300, 0, 3)`,
      [factoryId, Y, daysAgo(70), daysAgo(10)]
    );
    // Purchase bill 50 days old, 200 unpaid
    await pool.query(
      "INSERT INTO purchase (factory_id, year_label, purchid, vendorcode, grndate, invno, invdate, totval, balance) VALUES ($1, $2, 990001, 990001, $3::date, 'RPT-PINV', $3::date, 200, 200)",
      [factoryId, Y, daysAgo(50)]
    );
    // Customer PO: one line 5 days past due, one closed line, one not yet due
    await pool.query("INSERT INTO mfgpo (factory_id, year_label, poid, pono, podate, custid, cancl, isopenpo) VALUES ($1, $2, 990001, 'RPT-PO1', $3, 990001, false, false)", [factoryId, Y, daysAgo(40)]);
    await pool.query(
      `INSERT INTO mfgposub (factory_id, year_label, poid, slno, itemid, qty, qtytosend, duedate, statusc)
       VALUES ($1, $2, 990001, 1, 0, 10, 4, $3, false), ($1, $2, 990001, 2, 0, 10, 0, $3, true), ($1, $2, 990001, 3, 0, 10, 10, $4, false)`,
      [factoryId, Y, daysAgo(5), daysAgo(-10)]
    );
    // Supplier PO line 10 days past due (late at the 7-day default)
    await pool.query("INSERT INTO purch_po (factory_id, year_label, poid, pono, podate, vendor_code, cancl, is_open_po) VALUES ($1, $2, 990001, 'RPT-SPO', $3, 990001, false, false)", [factoryId, Y, daysAgo(30)]);
    await pool.query("INSERT INTO purch_po_sub (factory_id, year_label, poid, slno, item_id, qty, qty_to_reci, duedate) VALUES ($1, $2, 990001, 1, 0, 20, 20, $3)", [factoryId, Y, daysAgo(10)]);

    const after = await R.attention(pool, owner);
    assert.equal(countOf(after, "receivables_overdue") - countOf(before, "receivables_overdue"), 1, "the 70-day bill is overdue; the paid one is not");
    assert.equal(countOf(after, "payables_old") - countOf(before, "payables_old"), 1);
    assert.equal(countOf(after, "dispatch_not_invoiced") - countOf(before, "dispatch_not_invoiced"), 1, "RPT-DC3 has no invoice after 10 days");
    assert.equal(countOf(after, "customer_orders_late") - countOf(before, "customer_orders_late"), 1, "only the open, past-due line");
    assert.equal(countOf(after, "supplier_late") - countOf(before, "supplier_late"), 1);

    const ageing = await R.runReport(pool, owner, "ageing", { side: "receivable", minDays: 60 });
    const bill = ageing.rows.find((r) => r.billNo === "RPT-INV1");
    assert.deepEqual({ party: bill.party, days: bill.days, bucket: bill.bucket, balance: bill.balance }, { party: "RPT Customer", days: 70, bucket: "61-90", balance: 500 });
    assert.ok(!ageing.rows.some((r) => r.billNo === "RPT-INV2"));

    const pending = await R.runReport(pool, owner, "pending", { side: "customer", minLate: 0 });
    const late = pending.rows.filter((r) => r.poNo === "RPT-PO1");
    assert.deepEqual(late.map((r) => [r.qtyPending, r.daysLate]), [[4, 5]]);

    // Store sees counts, never money
    const storeView = await R.attention(pool, store);
    assert.ok(storeView.items.every((i) => i.amount === null));
    assert.ok(!storeView.items.some((i) => i.key === "receivables_overdue"), "Store has no money rules");
    const dispatch = await R.runReport(pool, store, "dispatch", { status: "pending" });
    assert.ok(!dispatch.columns.some((c) => c.key === "value") && dispatch.rows.every((r) => !("value" in r)));
    await assert.rejects(R.runReport(pool, store, "ageing", {}), (e) => e.status === 403);
    await assert.rejects(R.runReport(pool, store, "pending", { side: "supplier" }).then(() => R.runReport(pool, { ...owner, role: "PRODUCTION_SUPERVISOR" }, "pending", { side: "supplier" })), (e) => e.status === 403);

    // Raising the threshold to 80 days drops the 70-day bill
    await R.saveRuleSettings(pool, factoryId, [{ key: "receivables_overdue", threshold: 80, enabled: true }]);
    const raised = await R.attention(pool, owner);
    const ageing80 = await R.runReport(pool, owner, "ageing", { side: "receivable", minDays: 80 });
    assert.equal(countOf(raised, "receivables_overdue"), ageing80.rows.length);
    assert.ok(!ageing80.rows.some((r) => r.billNo === "RPT-INV1"));
    // Turning a rule off removes it
    await R.saveRuleSettings(pool, factoryId, [{ key: "supplier_late", threshold: 7, enabled: false }]);
    assert.ok(!(await R.attention(pool, owner)).items.some((i) => i.key === "supplier_late"));
  } catch (err) {
    if (offline(err)) return;
    throw err;
  } finally {
    if (factoryId) {
      await pool.query("DELETE FROM report_rule_settings WHERE factory_id = $1", [factoryId]).catch(() => {});
      for (const r of saved) {
        await pool.query("INSERT INTO report_rule_settings (factory_id, rule_key, threshold, enabled) VALUES ($1, $2, $3, $4)", [factoryId, r.rule_key, r.threshold, r.enabled]).catch(() => {});
      }
    }
  }
});
