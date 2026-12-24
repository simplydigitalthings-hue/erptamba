// Read-only check before putting the wrong-number fixes (b2ec95c) on a real factory's data.
// It reports what the new rules would stop: GSTR-1 files without HSN codes, and store
// stock that has already drifted (so DCs and issues will now be refused).
//
// Run against a COPY of the real database:
//   DATABASE_URL=postgres://user:pass@host:port/db node scripts/precheck-wrong-number.cjs [--year 2026-27]
// Every query runs inside a READ ONLY transaction, so it cannot change data.
const { Pool } = require("pg");

const url = process.env.DATABASE_URL || "postgres://smart:smart@127.0.0.1:5434/smart";
const yearArg = process.argv.indexOf("--year");
const year = yearArg > 0 ? process.argv[yearArg + 1] : null;
const LIST = 15;

async function main() {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  const safeUrl = url.replace(/\/\/([^:@/]+):[^@]*@/, "//$1:***@");
  let warnings = 0;
  const section = (title, rows, line, why) => {
    console.log(`\n${rows.length ? "WARN" : "OK  "}  ${title}: ${rows.length}`);
    if (!rows.length) return;
    warnings++;
    console.log(`      ${why}`);
    for (const r of rows.slice(0, LIST)) console.log("      - " + line(r));
    if (rows.length > LIST) console.log(`      ... and ${rows.length - LIST} more`);
  };
  try {
    await client.query("BEGIN READ ONLY");
    const years = year
      ? [year]
      : (await client.query("SELECT DISTINCT year_label FROM dcinv WHERE year_label ~ '^[0-9]{4}-[0-9]{2}$' ORDER BY 1 DESC LIMIT 1")).rows.map((r) => r.year_label);
    const yl = years[0];
    console.log(`Database: ${safeUrl}\nYear: ${yl || "(none found)"}`);
    if (!yl) return;

    // 1. GSTR-1 needs the company GSTIN.
    const noGstin = (await client.query("SELECT id, name FROM factories WHERE COALESCE(TRIM(gstin), '') = ''")).rows;
    section("Companies with no GSTIN", noGstin, (r) => `${r.id} ${r.name}`,
      "GSTR-1 files cannot be made for these companies until the GSTIN is entered.");

    // 2. Items on this year's GST invoices with no HSN code: the GSTR-1 file stops on them.
    const noHsn = (await client.query(
      `SELECT DISTINCT i.factory_id, i.item_code, i.item_name, d.invno
       FROM dcinvsub s
       JOIN dcinv d ON d.factory_id = s.factory_id AND d.year_label = s.year_label AND d.dcinvid = s.dcinvid
       JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.itemid
       WHERE s.year_label = $1 AND COALESCE(TRIM(d.invno), '') <> '' AND d.tax_regime = 'GST'
         AND COALESCE(TRIM(s.dcrowrem), '') <> 'NV' AND COALESCE(TRIM(i.hsn_code), '') = ''
       ORDER BY 1, 2`, [yl])).rows;
    section("Invoiced items with no HSN code", noHsn, (r) => `factory ${r.factory_id}: ${r.item_code} ${r.item_name} (invoice ${r.invno})`,
      "GSTR-1 file creation stops for the month until these items have an HSN code.");

    const allNoHsn = (await client.query(
      "SELECT factory_id, item_code, item_name FROM item WHERE year_label = $1 AND COALESCE(TRIM(hsn_code), '') = '' AND hide IS NOT TRUE ORDER BY 1, 2", [yl])).rows;
    section("All items with no HSN code", allNoHsn, (r) => `factory ${r.factory_id}: ${r.item_code} ${r.item_name}`,
      "Not urgent, but any of these on a future invoice will stop that month's GSTR-1 file.");

    // 3. Past store issues that took more than the store held (the shortfall the new rule now refuses).
    //    trak lists "receiptId,taken,..."; when its takings add up to less than iss_qty, stock went short silently.
    const issues = (await client.query(
      `SELECT s.factory_id, s.id, s.slno, s.iss_qty, s.trak, i.item_code, h.doi
       FROM store_iss_sub s
       JOIN store_iss h ON h.factory_id = s.factory_id AND h.year_label = s.year_label AND h.id = s.id
       LEFT JOIN item i ON i.factory_id = s.factory_id AND i.year_label = s.year_label AND i.item_id = s.item_id
       WHERE s.year_label = $1 AND s.iss_qty > 0`, [yl])).rows;
    // Older rows hold only a receipt id ("6"), not "id,taken" pairs, so they cannot be checked.
    const paired = issues.filter((r) => String(r.trak || "").includes(","));
    console.log(`\n      (${issues.length - paired.length} of ${issues.length} store issue rows use the older tracking format and are not checked)`);
    const shortIssues = paired
      .map((r) => {
        const parts = String(r.trak || "").split(",").map(Number);
        let taken = 0;
        for (let k = 1; k < parts.length; k += 2) taken += parts[k] || 0;
        return { ...r, taken, missing: Number(r.iss_qty) - taken };
      })
      .filter((r) => r.missing > 1e-6);
    section("Past store issues that took more than the store held", shortIssues,
      (r) => `factory ${r.factory_id}: issue ${r.id} row ${r.slno} item ${r.item_code || "?"}: issued ${r.iss_qty}, store had ${r.taken}`,
      "The stock books have already drifted for these items. Saves like these are now refused.");

    // 4. Items sent on DCs in the last 90 days whose store now holds nothing:
    //    the next DC or issue of these items will be refused until stock is corrected.
    const empty = (await client.query(
      `WITH sent AS (
         SELECT d.factory_id, d.storeid, s.itemid, SUM(s.qty) AS qty, MAX(d.dcdate_t) AS last_dc
         FROM dcinvsub s
         JOIN dcinv d ON d.factory_id = s.factory_id AND d.year_label = s.year_label AND d.dcinvid = s.dcinvid
         WHERE s.year_label = $1 AND d.dcdate_t >= (CURRENT_DATE - 90)
         GROUP BY 1, 2, 3),
       held AS (
         SELECT a.factory_id, a.store_id, s.item_id, SUM(s.bal_qty) AS bal
         FROM store_add_sub s
         JOIN store_add a ON a.factory_id = s.factory_id AND a.year_label = s.year_label AND a.id = s.id
         WHERE s.year_label = $1
         GROUP BY 1, 2, 3)
       SELECT sent.factory_id, sent.storeid, i.item_code, i.item_name, sent.qty, sent.last_dc
       FROM sent
       LEFT JOIN held ON held.factory_id = sent.factory_id AND held.store_id = sent.storeid AND held.item_id = sent.itemid
       LEFT JOIN item i ON i.factory_id = sent.factory_id AND i.year_label = $1 AND i.item_id = sent.itemid
       WHERE COALESCE(held.bal, 0) <= 0
       ORDER BY sent.last_dc DESC`, [yl])).rows;
    section("Items dispatched in the last 90 days with an empty store", empty,
      (r) => `factory ${r.factory_id} store ${r.storeid}: ${r.item_code || "?"} ${r.item_name || ""} (sent ${r.qty}, last DC ${r.last_dc instanceof Date ? r.last_dc.toLocaleDateString("en-CA") : r.last_dc})`,
      "The next DC of these items will be refused until a GRN or stock entry brings the store back up.");

    console.log(`\n${warnings ? `${warnings} check(s) need attention before going live.` : "All checks clear."}`);
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Check failed:", err.message);
  process.exit(1);
});
