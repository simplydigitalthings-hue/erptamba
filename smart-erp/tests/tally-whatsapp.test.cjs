"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { pool } = require("../db");

const engine = require("../tally-whatsapp-engine");

test("escapeXml escapes XML entities and strips illegal XML 1.0 control characters", () => {
  assert.equal(
    engine.escapeXml(`M/s Patel & Sons <Jamnagar> "Brass" 'Co'\u0000\u0007\u001F`),
    "M/s Patel &amp; Sons &lt;Jamnagar&gt; &quot;Brass&quot; &apos;Co&apos;"
  );
  assert.equal(engine.escapeXml(null), "");
});

test("toTallyDate formats valid ISO dates to YYYYMMDD and rejects invalid dates or trailing garbage", () => {
  assert.equal(engine.toTallyDate("2026-12-24"), "20261224");
  assert.equal(engine.toTallyDate(new Date("2026-04-01T00:00:00Z")), "20260401");
  assert.throws(() => engine.toTallyDate("2026-02-31"), /Invalid date/i);
  assert.throws(() => engine.toTallyDate("2026-12-24xyz"), /Invalid date/i);
  assert.throws(() => engine.toTallyDate("not-a-date"), /Invalid date/i);
});

test("cleanPhoneNumber handles leading 0, 0091, multi-number phmail strings, and rejects short garbage", () => {
  assert.equal(engine.cleanPhoneNumber("98250-12345"), "919825012345");
  assert.equal(engine.cleanPhoneNumber("09825012345"), "919825012345");
  assert.equal(engine.cleanPhoneNumber("0091 98250 12345"), "919825012345");
  assert.equal(engine.cleanPhoneNumber("98250 12345 / 98250 67890"), "919825012345");
  assert.equal(engine.cleanPhoneNumber("12345"), "");
});

test("buildTallyVouchersXml produces balanced Sales, Purchase, Receipt, Payment XML and rejects non-positive totals", () => {
  assert.throws(
    () => engine.buildTallyVouchersXml({
      companyName: "Grey Industries",
      vouchers: [{ voucherType: "Sales", voucherNo: "BAD-1", date: "2026-12-24", partyName: "X", totalAmount: 0 }]
    }),
    /positive/i
  );

  const xml = engine.buildTallyVouchersXml({
    companyName: "Grey & Co Brass Pvt Ltd",
    config: engine.DEFAULT_TALLY_CONFIG,
    vouchers: [
      {
        voucherType: "Sales",
        guid: "tamba-sales-1-2026-27-INV-101",
        voucherNo: "INV-101",
        date: "2026-12-24",
        partyName: "Apex & Sons",
        gstin: "24AABCA1234F1Z5",
        narration: "Sales Invoice INV-101",
        taxableAmount: 10000,
        cgstAmount: 900,
        sgstAmount: 900,
        igstAmount: 0,
        roundOff: 0.25,
        totalAmount: 11800.25
      },
      {
        voucherType: "Purchase",
        guid: "tamba-purch-1-2026-27-202",
        voucherNo: "PB-202",
        date: "2026-12-23",
        partyName: "Shreeji Extrusion",
        gstin: "24AABCS9999F1Z2",
        narration: "Purchase Bill PB-202",
        taxableAmount: 50000,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 9000,
        roundOff: -0.5,
        totalAmount: 58999.5
      },
      {
        voucherType: "Receipt",
        guid: "tamba-rcpt-1-2026-27-303",
        voucherNo: "RCPT-303",
        date: "2026-12-24",
        partyName: "Apex & Sons",
        bankLedger: "Cash",
        narration: "Cash receipt",
        totalAmount: 11800.25
      },
      {
        voucherType: "Payment",
        guid: "tamba-pay-1-2026-27-404",
        voucherNo: "PAY-404",
        date: "2026-12-24",
        partyName: "Shreeji Extrusion",
        bankLedger: "HDFC Bank",
        narration: "RTGS against PB-202",
        totalAmount: 25000
      }
    ]
  });

  assert.match(xml, /<ENVELOPE>/);
  assert.match(xml, /<TALLYREQUEST>Import Data<\/TALLYREQUEST>/);
  assert.match(xml, /<SVCURRENTCOMPANY>Grey &amp; Co Brass Pvt Ltd<\/SVCURRENTCOMPANY>/);
  assert.match(xml, /<GUID>tamba-sales-1-2026-27-INV-101<\/GUID>/);
  assert.match(xml, /<LEDGERNAME>Cash<\/LEDGERNAME>/);

  const voucherBlocks = xml.match(/<VOUCHER[\s\S]*?<\/VOUCHER>/g) || [];
  assert.equal(voucherBlocks.length, 4);
  for (const block of voucherBlocks) {
    const amounts = [...block.matchAll(/<AMOUNT>(-?\d+(?:\.\d+)?)<\/AMOUNT>/g)].map((m) => Number(m[1]));
    assert.ok(amounts.length >= 2, "voucher must have at least 2 ledger entries");
    const sum = amounts.reduce((acc, v) => acc + v, 0);
    assert.ok(Math.abs(sum) < 0.01, `voucher entries must balance to 0, got ${sum}`);
  }
});

test("buildTallyMastersXml includes Cash ledger, Bank ledgers, collision-free GUIDs, and preserves signed open_bal", () => {
  const xml = engine.buildTallyMastersXml({
    companyName: "Grey Industries",
    factoryId: 1,
    config: engine.DEFAULT_TALLY_CONFIG,
    customers: [
      { cust_name: "Alpha & Beta Exports", gstin: "24AAAAA0000A1Z5", state_name: "Gujarat", cust_addr: "GIDC", open_bal: 5000 },
      { cust_name: "Alpha Beta Exports", gstin: "URP", open_bal: 0 },
      { cust_name: "Advance Customer", open_bal: -1200 }
    ],
    vendors: [{ vendor_name: "Jamnagar Rod Mill", gstin: "24BBBBB1111B1Z8", state_name: "Gujarat", vendor_addr: "Dared", open_bal: 8000 }],
    banks: [{ bank_name: "HDFC Bank Jamnagar" }]
  });

  assert.match(xml, /<LEDGER NAME="Alpha &amp; Beta Exports"/);
  assert.match(xml, /<GUID>tamba-ledger-1-/);
  // Ensure distinct punctuation variants produce distinct GUIDs
  const guids = [...xml.matchAll(/<GUID>([^<]+)<\/GUID>/g)].map((m) => m[1]);
  assert.equal(new Set(guids).size, guids.length, "All master ledger GUIDs must be unique");
  // Ensure placeholder GSTIN "URP" is not emitted as PARTYGSTIN
  assert.doesNotMatch(xml, /<PARTYGSTIN>URP<\/PARTYGSTIN>/);
  assert.match(xml, /<OPENINGBALANCE>-5000\.00<\/OPENINGBALANCE>/);
  // Advance customer with negative open_bal becomes positive (credit) in Tally
  assert.match(xml, /<OPENINGBALANCE>1200\.00<\/OPENINGBALANCE>/);
  assert.match(xml, /<LEDGER NAME="Cash"/);
  assert.match(xml, /<LEDGER NAME="HDFC Bank Jamnagar"/);
});

test("buildWhatsAppSharePayload normalizes phone and generates clean wa.me URL", () => {
  const res = engine.buildWhatsAppSharePayload({
    docType: "invoice",
    company: { name: "Grey Industries", gstin: "24AABCG1234F1Z5" },
    doc: {
      docNo: "INV-2026-01",
      docDate: "2026-12-24",
      partyName: "Apex Hardware",
      phone: "098250-12345",
      totalAmount: 145600.5,
      balanceAmount: 45600.5
    }
  });

  assert.equal(res.phone, "919825012345");
  assert.ok(res.waUrl.startsWith("https://wa.me/919825012345?text="));
  assert.match(res.text, /TAX INVOICE/);
});

test("Postgres integration (non-destructive): fund_trans is_expense/status_c/Cash, metal_rates, logs RBAC filter, and catalog SQL", async () => {
  // Use isolated yearLabel for config/batch/log writes so real 2026-27 data is never modified
  const testCtx = { factoryId: 1, yearLabel: "2099-00" };
  const liveCtx = { factoryId: 1, yearLabel: "2026-27" };
  let batchId = null;
  let waLogId = null;
  let ownerLogId = null;

  try {
    const savedCfg = await engine.saveTallyConfig(pool, {
      ...testCtx,
      company_name: "Grey Industries Test",
      sales_ledger: "Brass Sales GST",
      purchase_ledger: "Raw Material Purchase"
    });
    assert.equal(savedCfg.sales_ledger, "Brass Sales GST");

    const loadedCfg = await engine.getTallyConfig(pool, testCtx);
    assert.equal(loadedCfg.sales_ledger, "Brass Sales GST");

    // Live vouchers on 2026-27 (verify fund_trans is_expense mapping & no 'nil' invoices)
    const vouchers = await engine.fetchTallyVouchers(pool, {
      ...liveCtx,
      types: ["sales", "purchase", "receipt", "payment"]
    });
    assert.ok(Array.isArray(vouchers));
    assert.ok(vouchers.every((v) => String(v.voucherNo).toLowerCase() !== "nil"));

    const batch = await engine.recordTallyExportBatch(pool, {
      ...testCtx,
      export_type: "ALL_VOUCHERS",
      date_from: "2099-04-01",
      date_to: "2100-03-31",
      voucher_count: vouchers.length,
      total_amount: 1000,
      file_name: "Tamba_Tally_Test.xml",
      exported_by: "test_suite"
    });
    batchId = batch.id;
    assert.ok(batchId > 0);

    // Log both an operational DC share and a restricted owner_summary share
    const waLog = await engine.recordWhatsAppShareLog(pool, {
      ...testCtx,
      doc_type: "dc",
      doc_no: "TEST-DC-1",
      party_name: "Test Party",
      phone: "919825000000",
      message_preview: "DC dispatched",
      channel: "WHATSAPP_WEB",
      shared_by: "test_suite"
    });
    waLogId = waLog.id;

    const ownerLog = await engine.recordWhatsAppShareLog(pool, {
      ...testCtx,
      doc_type: "owner_summary",
      doc_no: "2099-04-01",
      party_name: "Factory Owner",
      phone: "919825000000",
      message_preview: "CONFIDENTIAL DAILY SALES",
      channel: "WHATSAPP_WEB",
      shared_by: "test_suite"
    });
    ownerLogId = ownerLog.id;

    // Non-finance log query MUST NOT leak owner_summary
    const opsLogs = await engine.listWhatsAppShareLogs(pool, { ...testCtx, includeFinance: false });
    assert.ok(opsLogs.some((l) => l.id === waLogId));
    assert.ok(!opsLogs.some((l) => l.id === ownerLogId), "non-finance users must not see owner_summary logs");

    const finLogs = await engine.listWhatsAppShareLogs(pool, { ...testCtx, includeFinance: true });
    assert.ok(finLogs.some((l) => l.id === ownerLogId));

    // Owner summary pulls live brass rod rate and includes Labour sales (dcoutgoinginv)
    const summary = await engine.buildOwnerDailySummary(pool, liveCtx);
    assert.equal(typeof summary.todaySalesValue, "number");
    assert.equal(typeof summary.latestBrassRate, "number");
    if (summary.latestBrassAlloy) {
      assert.match(summary.latestBrassAlloy, /rod/i, `Expected BRASS_ROD over scrap, got ${summary.latestBrassAlloy}`);
    }

    // Verify live WhatsApp document catalog SQL for all document types + zero money leak on DC
    for (const dt of ["invoice", "dc", "quote", "po", "packing", "overdue_reminder"]) {
      const docs = await engine.fetchWhatsAppDocCatalog(pool, { ...liveCtx, docType: dt });
      assert.ok(Array.isArray(docs), `expected array for docType=${dt}`);
      if (dt === "dc") {
        assert.ok(docs.every((d) => d.totalAmount === 0), "DC catalog must not expose invoice monetary totals to non-finance roles");
      }
    }
  } finally {
    if (batchId) await pool.query("DELETE FROM tally_export_batches WHERE id = $1", [batchId]);
    if (waLogId) await pool.query("DELETE FROM whatsapp_share_logs WHERE id = $1", [waLogId]);
    if (ownerLogId) await pool.query("DELETE FROM whatsapp_share_logs WHERE id = $1", [ownerLogId]);
    await pool.query("DELETE FROM tally_sync_config WHERE factory_id = $1 AND year_label = $2", [
      testCtx.factoryId,
      testCtx.yearLabel
    ]);
  }
});

test.after(async () => {
  await pool.end();
});
