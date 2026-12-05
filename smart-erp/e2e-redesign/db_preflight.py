"""Database preflight checks, schema diagnostics, idempotent E2E-MASTER-* seeding, and teardown.

Uses zero external Python DB drivers: fast Python socket TCP check on 127.0.0.1:5434 plus
Node `pg` (`smart-erp/node_modules/pg`) and authenticated HTTP APIs (`confirmed: true`).
"""

from __future__ import annotations

import json
import os
import re
import socket
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from config import (  # noqa: E402
    DB_HOST,
    DB_PORT,
    E2E_DATABASE_URL,
    MASTER_DATA,
    SMART_ERP_DIR,
)


class PreflightError(RuntimeError):
    """Raised when PostgreSQL or database prerequisites are unavailable."""


@dataclass
class PreflightResult:
    tcp_ok: bool
    host: str
    port: int
    active_year: str = ""
    dcinvsub_has_amount: bool = False
    dcinvsub_has_amt: bool = False
    server_queries_amt_bug: bool = False
    seeded: dict[str, Any] = field(default_factory=dict)
    diagnostics: list[str] = field(default_factory=list)


def check_pg_tcp(host: str = DB_HOST, port: int = DB_PORT, timeout: float = 1.5) -> None:
    """Fast TCP probe on PostgreSQL port (127.0.0.1:5434)."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return
    except OSError as exc:
        raise PreflightError(
            f"PostgreSQL TCP check failed on {host}:{port} ({exc}). "
            f"Start Docker Desktop / PostgreSQL 16 by running `docker compose up -d` in `{SMART_ERP_DIR}`."
        ) from exc


def check_server_dcinvsub_amt_bug() -> bool:
    """Detect whether smart-erp/server.js still queries non-existent `dcinvsub.amt` (line ~16716)."""
    server_js = SMART_ERP_DIR / "server.js"
    if not server_js.exists():
        return False
    text = server_js.read_text(encoding="utf-8", errors="replace")
    return bool(re.search(r"COALESCE\s*\(\s*amt\b[\s\S]{0,400}FROM\s+dcinvsub\b", text))


def run_db_preflight(
    seed_masters: bool = True,
    host: str = DB_HOST,
    port: int = DB_PORT,
    database_url: str = E2E_DATABASE_URL,
) -> PreflightResult:
    """Verify PostgreSQL connectivity, run initDatabase/initOnboarding, inspect dcinvsub, and seed masters."""
    check_pg_tcp(host=host, port=port, timeout=1.5)
    server_amt_bug = check_server_dcinvsub_amt_bug()

    node_script = r"""
const { pool, initDatabase } = require("./db");
const { initOnboarding } = require("./onboarding-engine");

(async () => {
  const master = JSON.parse(process.env.E2E_MASTER_JSON);
  const doSeed = process.env.E2E_DO_SEED === "1";

  const freshFactory = await initDatabase();
  await initOnboarding(pool, freshFactory);

  const colsRes = await pool.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'dcinvsub'`
  );
  const cols = new Set(colsRes.rows.map((r) => r.column_name));

  const fyRes = await pool.query(
    `SELECT factory_id, (min_year::text || '-' || RIGHT(max_year::text, 2)) AS year_label, is_current
     FROM financial_years
     WHERE factory_id = 1
     ORDER BY is_current DESC, min_year DESC
     LIMIT 1`
  );
  const factoryId = fyRes.rows[0]?.factory_id || 1;
  const yearLabel = fyRes.rows[0]?.year_label || "2026-27";

  const seeded = {};
  if (doSeed) {
    // 1. Ensure misc row exists
    const miscRes = await pool.query(
      `SELECT 1 FROM misc WHERE factory_id = $1 AND year_label = $2`,
      [factoryId, yearLabel]
    );
    if (!miscRes.rowCount) {
      await pool.query(
        `INSERT INTO misc (
           factory_id, year_label, print_head, print_short_addr,
           prefix_quote, prefix_po, prefix_wo, prefix_enq,
           book_type, book_type_inv,
           red_stk_m, red_stk_l, red_stk_sc, red_stk_iwo,
           roff_purch, roff_sales, roff_labour, roff_sub_con,
           retrk_rej_purch, retrk_rej_mfg_sale
         ) VALUES (
           $1, $2,
           'Tamba Precision Manufacturing Pvt Ltd\nPeenya Industrial Area, Bengaluru\nKarnataka - 560058',
           'Tamba Precision Manufacturing Pvt Ltd\nPeenya Industrial Area, Bengaluru\nKarnataka - 560058',
           'QT/', 'PO/', 'WO/', 'ENQ/',
           1, 1,
           true, true, true, true,
           true, true, true, true,
           false, false
         )
         ON CONFLICT (factory_id, year_label) DO NOTHING`,
        [factoryId, yearLabel]
      );
      seeded.misc = "created";
    } else {
      seeded.misc = "exists";
    }

    // 2. Ensure category
    let catRow = await pool.query(
      `SELECT category_code FROM category WHERE factory_id=$1 AND year_label=$2 ORDER BY category_code LIMIT 1`,
      [factoryId, yearLabel]
    );
    let categoryCode = catRow.rows[0]?.category_code;
    if (!categoryCode) {
      const nextCat = await pool.query(
        `SELECT COALESCE(MAX(category_code), 0) + 1 AS nxt FROM category WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      categoryCode = Number(nextCat.rows[0].nxt);
      await pool.query(
        `INSERT INTO category (factory_id, year_label, category_code, category_name, category_desc)
         VALUES ($1, $2, $3, $4, 'E2E Master Category')
         ON CONFLICT DO NOTHING`,
        [factoryId, yearLabel, categoryCode, master.category_name]
      );
      seeded.category = categoryCode;
    } else {
      seeded.category = categoryCode;
    }

    // 3. Ensure measurement NOS
    await pool.query(
      `INSERT INTO measurement (factory_id, year_label, measure_code, measure_name)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (factory_id, year_label, measure_code) DO NOTHING`,
      [factoryId, yearLabel, master.measure_code, master.measure_name]
    );
    seeded.measure = master.measure_code;

    // 4. Ensure Cost Center
    let ccRow = await pool.query(
      `SELECT id FROM cost_center WHERE factory_id=$1 AND year_label=$2 AND cost_cntr=$3 LIMIT 1`,
      [factoryId, yearLabel, master.cost_center_name]
    );
    let ccId = ccRow.rows[0]?.id;
    if (!ccId) {
      const nxt = await pool.query(
        `SELECT COALESCE(MAX(id), 0) + 1 AS nxt FROM cost_center WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      ccId = Number(nxt.rows[0].nxt);
      await pool.query(
        `INSERT INTO cost_center (factory_id, year_label, id, created_date, cost_cntr, descr, is_closed)
         VALUES ($1, $2, $3, CURRENT_DATE, $4, 'E2E Test Cost Center', false)`,
        [factoryId, yearLabel, ccId, master.cost_center_name]
      );
    }
    seeded.costCenterId = ccId;

    // 5. Ensure Currencies (Rupees + USD @ 84.50)
    const ensureCurrency = async (currName, currSub, symbol) => {
      const existing = await pool.query(
        `SELECT curr_id FROM currency_type WHERE factory_id=$1 AND year_label=$2 AND UPPER(curr_name)=UPPER($3) LIMIT 1`,
        [factoryId, yearLabel, currName]
      );
      if (existing.rowCount) return Number(existing.rows[0].curr_id);
      const nxt = await pool.query(
        `SELECT COALESCE(MAX(curr_id), 0) + 1 AS nxt FROM currency_type WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      const id = Number(nxt.rows[0].nxt);
      await pool.query(
        `INSERT INTO currency_type (factory_id, year_label, curr_id, curr_name, curr_sub, symbol)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [factoryId, yearLabel, id, currName, currSub, symbol]
      );
      return id;
    };
    const inrId = await ensureCurrency(master.curr_inr_name, "Paise", "Rs");
    const usdId = await ensureCurrency(master.curr_fx_name, "Cents", "$");
    seeded.currencies = { inrId, usdId };

    const fxExists = await pool.query(
      `SELECT 1 FROM currency_today WHERE factory_id=$1 AND year_label=$2 AND curr_id=$3 LIMIT 1`,
      [factoryId, yearLabel, usdId]
    );
    if (!fxExists.rowCount) {
      const nxtFx = await pool.query(
        `SELECT COALESCE(MAX(id), 0) + 1 AS nxt FROM currency_today WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      await pool.query(
        `INSERT INTO currency_today (factory_id, year_label, id, curr_id, curr_value_in_rs, curr_value_date)
         VALUES ($1, $2, $3, $4, $5, CURRENT_DATE)`,
        [factoryId, yearLabel, Number(nxtFx.rows[0].nxt), usdId, master.curr_fx_rate]
      );
    }

    // 6. Ensure 2 Stores & store_map
    const ensureStore = async (storeName) => {
      const existing = await pool.query(
        `SELECT store_id FROM store WHERE factory_id=$1 AND year_label=$2 AND store_name=$3 LIMIT 1`,
        [factoryId, yearLabel, storeName]
      );
      if (existing.rowCount) return Number(existing.rows[0].store_id);
      const nxt = await pool.query(
        `SELECT COALESCE(MAX(store_id), 0) + 1 AS nxt FROM store WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      const sid = Number(nxt.rows[0].nxt);
      await pool.query(
        `INSERT INTO store (factory_id, year_label, store_id, store_name, can_add, can_issue, store_desc)
         VALUES ($1, $2, $3, $4, true, true, 'E2E Store')`,
        [factoryId, yearLabel, sid, storeName]
      );
      return sid;
    };
    const store1Id = await ensureStore(master.store1_name);
    const store2Id = await ensureStore(master.store2_name);
    seeded.stores = { store1Id, store2Id };

    const mapDefaults = [
      [1, "frmPurchaseGRN", store1Id],
      [2, "frmPurchStoreCrNote", store2Id],
      [3, "frmDCSubConIn", store1Id],
    ];
    for (const [slno, scr, sid] of mapDefaults) {
      const mRes = await pool.query(
        `SELECT 1 FROM store_map WHERE factory_id=$1 AND year_label=$2 AND screen_name=$3`,
        [factoryId, yearLabel, scr]
      );
      if (!mRes.rowCount) {
        const nxtSl = await pool.query(
          `SELECT COALESCE(MAX(slno), 0) + 1 AS nxt FROM store_map WHERE factory_id=$1 AND year_label=$2`,
          [factoryId, yearLabel]
        );
        await pool.query(
          `INSERT INTO store_map (factory_id, year_label, slno, screen_name, store_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [factoryId, yearLabel, Math.max(slno, Number(nxtSl.rows[0].nxt)), scr, sid]
        );
      }
    }

    // 7. Ensure Vendor
    let vendRes = await pool.query(
      `SELECT vendor_code FROM vendor WHERE factory_id=$1 AND year_label=$2 AND vendor_name=$3 LIMIT 1`,
      [factoryId, yearLabel, master.vendor_name]
    );
    let vendorCode = vendRes.rows[0]?.vendor_code;
    if (!vendorCode) {
      const nxt = await pool.query(
        `SELECT COALESCE(MAX(vendor_code), 0) + 1 AS nxt FROM vendor WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      vendorCode = Number(nxt.rows[0].nxt);
      await pool.query(
        `INSERT INTO vendor (
           factory_id, year_label, vendor_code, vendor_name, vendor_addr,
           gstin, state_code, state_name, contact, created_date, inactive
         ) VALUES ($1, $2, $3, $4, $5, '29AABCE1234F1Z5', '29', 'Karnataka', 'Mr. Rao', CURRENT_DATE, false)`,
        [factoryId, yearLabel, vendorCode, master.vendor_name, master.vendor_addr]
      );
    }
    seeded.vendorCode = vendorCode;

    // 8. Ensure 2 Customers (State 29 Intra + State 27 Inter)
    const ensureCustomer = async (name, addr, stateCode, stateName, gstin) => {
      const existing = await pool.query(
        `SELECT cust_id FROM customer WHERE factory_id=$1 AND year_label=$2 AND cust_name=$3 LIMIT 1`,
        [factoryId, yearLabel, name]
      );
      if (existing.rowCount) return Number(existing.rows[0].cust_id);
      const nxt = await pool.query(
        `SELECT COALESCE(MAX(cust_id), 0) + 1 AS nxt FROM customer WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      const cid = Number(nxt.rows[0].nxt);
      await pool.query(
        `INSERT INTO customer (
           factory_id, year_label, cust_id, cust_name, cust_addr,
           gstin, state_code, state_name, contact, created_date, inactive
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Purchase Desk', CURRENT_DATE, false)`,
        [factoryId, yearLabel, cid, name, addr, gstin, stateCode, stateName]
      );
      return cid;
    };
    const custIntraId = await ensureCustomer(
      master.cust_intra_name,
      master.cust_intra_addr,
      master.cust_intra_state,
      "Karnataka",
      "29AABCC1111F1Z2"
    );
    const custInterId = await ensureCustomer(
      master.cust_inter_name,
      master.cust_inter_addr,
      master.cust_inter_state,
      "Maharashtra",
      "27AABCC2222F1Z9"
    );
    seeded.customers = { custIntraId, custInterId };

    // 9. Ensure 2 Items with rate > 0
    const ensureItem = async (code, name, rate) => {
      const existing = await pool.query(
        `SELECT item_id FROM item WHERE factory_id=$1 AND year_label=$2 AND item_code=$3 LIMIT 1`,
        [factoryId, yearLabel, code]
      );
      if (existing.rowCount) return Number(existing.rows[0].item_id);
      const nxt = await pool.query(
        `SELECT COALESCE(MAX(item_id), 0) + 1 AS nxt FROM item WHERE factory_id=$1 AND year_label=$2`,
        [factoryId, yearLabel]
      );
      const itemId = Number(nxt.rows[0].nxt);
      await pool.query(
        `INSERT INTO item (
           factory_id, year_label, item_id, item_code, item_name,
           category_code, measure_unit, purchase_unit, unit_convert,
           rate, hsn_code, gst_rate, hide
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 1, $8, '84818090', 18.0, false)`,
        [factoryId, yearLabel, itemId, code, name, categoryCode, master.measure_code, rate]
      );
      return itemId;
    };
    const item1Id = await ensureItem(master.item1_code, master.item1_name, master.item1_rate);
    const item2Id = await ensureItem(master.item2_code, master.item2_name, master.item2_rate);
    seeded.items = { item1Id, item2Id };

    // 10. Ensure baseline stock in Store 1 so DC / Sales flows have available FIFO stock
    for (const itemId of [item1Id, item2Id]) {
      const balRes = await pool.query(
        `SELECT COALESCE(SUM(sas.bal_qty), 0) AS bal
         FROM store_add_sub sas
         JOIN store_add sa ON sa.factory_id=sas.factory_id AND sa.year_label=sas.year_label AND sa.id=sas.id
         WHERE sas.factory_id=$1 AND sas.year_label=$2 AND sa.store_id=$3 AND sas.item_id=$4`,
        [factoryId, yearLabel, store1Id, itemId]
      );
      if (Number(balRes.rows[0]?.bal || 0) < 200) {
        const nxtAdd = await pool.query(
          `SELECT COALESCE(MAX(id), 0) + 1 AS nxt FROM store_add WHERE factory_id=$1 AND year_label=$2`,
          [factoryId, yearLabel]
        );
        const addId = Number(nxtAdd.rows[0].nxt);
        await pool.query(
          `INSERT INTO store_add (factory_id, year_label, id, store_id, doa, ts, cost_cntr_id, prep_by, rem_any)
           VALUES ($1, $2, $3, $4, CURRENT_DATE, '1', NULL, 'E2E', 'E2E Baseline Stock')`,
          [factoryId, yearLabel, addId, store1Id]
        );
        await pool.query(
          `INSERT INTO store_add_sub (factory_id, year_label, id, slno, item_id, qty, bal_qty, rate, batch_no, heat_no)
           VALUES ($1, $2, $3, 1, $4, 500, 500, 100, 'E2E-BATCH-01', 'HT-E2E-01')`,
          [factoryId, yearLabel, addId, itemId]
        );
      }
    }

    // 11. Ensure deterministic past-FY records (e.g. 2025-26) for Cross-FY Browse tests (T1-BRW-05, T2-BRW-02)
    const pastFyRes = await pool.query(
      `SELECT (min_year::text || '-' || RIGHT(max_year::text, 2)) AS yl
       FROM financial_years
       WHERE factory_id = $1 AND is_current = false
       ORDER BY CASE WHEN min_year = 2025 THEN 0 ELSE 1 END, min_year DESC
       LIMIT 1`,
      [factoryId]
    );
    const pastYear = pastFyRes.rows[0]?.yl || "";
    if (pastYear && pastYear !== yearLabel) {
      await pool.query(
        `INSERT INTO misc (
           factory_id, year_label, print_head, print_short_addr,
           prefix_quote, prefix_po, prefix_wo, prefix_enq,
           book_type, book_type_inv,
           red_stk_m, red_stk_l, red_stk_sc, red_stk_iwo,
           roff_purch, roff_sales, roff_labour, roff_sub_con,
           retrk_rej_purch, retrk_rej_mfg_sale
         ) VALUES (
           $1, $2,
           'Tamba Precision Manufacturing Pvt Ltd\nPeenya Industrial Area, Bengaluru\nKarnataka - 560058',
           'Tamba Precision Manufacturing Pvt Ltd\nPeenya Industrial Area, Bengaluru\nKarnataka - 560058',
           'QT/', 'PO/', 'WO/', 'ENQ/',
           1, 1,
           true, true, true, true,
           true, true, true, true,
           false, false
         )
         ON CONFLICT (factory_id, year_label) DO NOTHING`,
        [factoryId, pastYear]
      );

      let pastCatRes = await pool.query(
        `SELECT category_code FROM category WHERE factory_id=$1 AND year_label=$2 ORDER BY category_code LIMIT 1`,
        [factoryId, pastYear]
      );
      let pastCatCode = pastCatRes.rows[0]?.category_code;
      if (!pastCatCode) {
        pastCatCode = 1;
        await pool.query(
          `INSERT INTO category (factory_id, year_label, category_code, category_name, category_desc)
           VALUES ($1, $2, $3, $4, 'E2E Past-FY Category')
           ON CONFLICT (factory_id, year_label, category_code) DO NOTHING`,
          [factoryId, pastYear, pastCatCode, master.category_name]
        );
      }

      let pastCcRes = await pool.query(
        `SELECT id FROM cost_center WHERE factory_id=$1 AND year_label=$2 ORDER BY id LIMIT 1`,
        [factoryId, pastYear]
      );
      let pastCcId = pastCcRes.rows[0]?.id;
      if (!pastCcId) {
        pastCcId = 1;
        await pool.query(
          `INSERT INTO cost_center (factory_id, year_label, id, created_date, cost_cntr, descr, is_closed)
           VALUES ($1, $2, $3, DATE '2025-05-01', $4, 'E2E Past-FY Cost Center', false)
           ON CONFLICT (factory_id, year_label, id) DO NOTHING`,
          [factoryId, pastYear, pastCcId, master.cost_center_name]
        );
      }

      let pastCurrRes = await pool.query(
        `SELECT curr_id FROM currency_type WHERE factory_id=$1 AND year_label=$2 ORDER BY curr_id LIMIT 1`,
        [factoryId, pastYear]
      );
      let pastCurrId = pastCurrRes.rows[0]?.curr_id;
      if (!pastCurrId) {
        pastCurrId = 1;
        await pool.query(
          `INSERT INTO currency_type (factory_id, year_label, curr_id, curr_name, curr_sub, symbol)
           VALUES ($1, $2, $3, $4, 'Paise', 'Rs')
           ON CONFLICT (factory_id, year_label, curr_id) DO NOTHING`,
          [factoryId, pastYear, pastCurrId, master.curr_inr_name]
        );
      }

      let pastVendRes = await pool.query(
        `SELECT vendor_code FROM vendor WHERE factory_id=$1 AND year_label=$2 AND vendor_name=$3 LIMIT 1`,
        [factoryId, pastYear, master.vendor_name]
      );
      let pastVendCode = pastVendRes.rows[0]?.vendor_code;
      if (!pastVendCode) {
        const nxtV = await pool.query(
          `SELECT COALESCE(MAX(vendor_code), 0) + 1 AS nxt FROM vendor WHERE factory_id=$1 AND year_label=$2`,
          [factoryId, pastYear]
        );
        pastVendCode = Number(nxtV.rows[0].nxt);
        await pool.query(
          `INSERT INTO vendor (
             factory_id, year_label, vendor_code, vendor_name, vendor_addr,
             gstin, state_code, state_name, contact, created_date, inactive
           ) VALUES ($1, $2, $3, $4, $5, '29AABCE1234F1Z5', '29', 'Karnataka', 'Mr. Rao', DATE '2025-05-01', false)`,
          [factoryId, pastYear, pastVendCode, master.vendor_name, master.vendor_addr]
        );
      }

      let pastCustRes = await pool.query(
        `SELECT cust_id FROM customer WHERE factory_id=$1 AND year_label=$2 AND cust_name=$3 LIMIT 1`,
        [factoryId, pastYear, master.cust_intra_name]
      );
      let pastCustId = pastCustRes.rows[0]?.cust_id;
      if (!pastCustId) {
        const nxtC = await pool.query(
          `SELECT COALESCE(MAX(cust_id), 0) + 1 AS nxt FROM customer WHERE factory_id=$1 AND year_label=$2`,
          [factoryId, pastYear]
        );
        pastCustId = Number(nxtC.rows[0].nxt);
        await pool.query(
          `INSERT INTO customer (
             factory_id, year_label, cust_id, cust_name, cust_addr,
             gstin, state_code, state_name, contact, created_date, inactive
           ) VALUES ($1, $2, $3, $4, $5, '29AABCC1111F1Z2', '29', 'Karnataka', 'Purchase Desk', DATE '2025-05-01', false)`,
          [factoryId, pastYear, pastCustId, master.cust_intra_name, master.cust_intra_addr]
        );
      }

      let pastItemRes = await pool.query(
        `SELECT item_id FROM item WHERE factory_id=$1 AND year_label=$2 AND item_code=$3 LIMIT 1`,
        [factoryId, pastYear, master.item1_code]
      );
      let pastItemId = pastItemRes.rows[0]?.item_id;
      if (!pastItemId) {
        const nxtI = await pool.query(
          `SELECT COALESCE(MAX(item_id), 0) + 1 AS nxt FROM item WHERE factory_id=$1 AND year_label=$2`,
          [factoryId, pastYear]
        );
        pastItemId = Number(nxtI.rows[0].nxt);
        await pool.query(
          `INSERT INTO item (
             factory_id, year_label, item_id, item_code, item_name,
             category_code, measure_unit, purchase_unit, unit_convert,
             rate, hsn_code, gst_rate, hide
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 1, $8, '84818090', 18.0, false)`,
          [factoryId, pastYear, pastItemId, master.item1_code, master.item1_name, pastCatCode, master.measure_code, master.item1_rate]
        );
      }

      // Past-FY printable PO (E2E-PAST-PO-01)
      const pastPoNo = "E2E-PAST-PO-01";
      const pastPoChk = await pool.query(
        `SELECT poid FROM purch_po WHERE factory_id=$1 AND year_label=$2 AND pono=$3 LIMIT 1`,
        [factoryId, pastYear, pastPoNo]
      );
      if (!pastPoChk.rowCount) {
        const nxtPo = await pool.query(
          `SELECT COALESCE(MAX(poid), 0) + 1 AS nxt FROM purch_po WHERE factory_id=$1 AND year_label=$2`,
          [factoryId, pastYear]
        );
        const pastPoId = Number(nxtPo.rows[0].nxt);
        await pool.query(
          `INSERT INTO purch_po (
             factory_id, year_label, poid, vendor_code, is_open_po, issch_po,
             kind_attn, pono, podate, podatet, valid_from, valid_to,
             cost_cntr_id, remark, is_test_cert, purch_val, curr_id, today_val,
             no_of_items, body, retrk_rej, potally, cancl
           ) VALUES (
             $1, $2, $3, $4, false, false,
             'Past FY Buyer', $5, '2025-11-15', TIMESTAMPTZ '2025-11-15T10:00:00Z', DATE '2025-11-15', DATE '2026-03-31',
             $6, 'E2E Past-FY Printable PO', false, 500, $7, 1,
             1, 'Standard Past-FY Terms', false, true, false
           )`,
          [factoryId, pastYear, pastPoId, pastVendCode, pastPoNo, pastCcId, pastCurrId]
        );
        await pool.query(
          `INSERT INTO purch_po_sub (
             factory_id, year_label, poid, slno, category_code, item_id, uom,
             qty, rate, discount, qty_to_reci, duedate
           ) VALUES ($1, $2, $3, 1, $4, $5, $6, 5, 100, 0, 0, DATE '2025-12-15')`,
          [factoryId, pastYear, pastPoId, pastCatCode, pastItemId, master.measure_code]
        );
      }

      // Past-FY non-printable Customer PO (E2E-PAST-MPO-01)
      const pastMpoNo = "E2E-PAST-MPO-01";
      const pastMpoChk = await pool.query(
        `SELECT poid FROM mfgpo WHERE factory_id=$1 AND year_label=$2 AND pono=$3 LIMIT 1`,
        [factoryId, pastYear, pastMpoNo]
      );
      if (!pastMpoChk.rowCount) {
        const nxtMpo = await pool.query(
          `SELECT COALESCE(MAX(poid), 0) + 1 AS nxt FROM mfgpo WHERE factory_id=$1 AND year_label=$2`,
          [factoryId, pastYear]
        );
        const pastMpoId = Number(nxtMpo.rows[0].nxt);
        await pool.query(
          `INSERT INTO mfgpo (
             factory_id, year_label, poid, custid, isopenpo, isschpo,
             pono, podate, validfrom, validto, costcntrid, remark, payterm,
             tinperc, cstperc, purchval, currid, todayval, noofitems, retrkrej,
             potally, cancl
           ) VALUES (
             $1, $2, $3, $4, false, false,
             $5, DATE '2025-11-20', DATE '2025-11-20', DATE '2026-03-31', $6, 'E2E Past-FY MfgPO', '30 Days',
             18, 0, 590, $7, 1, 1, false,
             true, false
           )`,
          [factoryId, pastYear, pastMpoId, pastCustId, pastMpoNo, pastCcId, pastCurrId]
        );
        await pool.query(
          `INSERT INTO mfgposub (
             factory_id, year_label, poid, slno, itemid, uom,
             qty, rate, discount, qtytosend, duedate, statusc
           ) VALUES ($1, $2, $3, 1, $4, $5, 5, 100, 0, 0, DATE '2025-12-20', true)`,
          [factoryId, pastYear, pastMpoId, pastItemId, master.measure_code]
        );
      }
      seeded.pastFy = { year: pastYear, poNo: pastPoNo, mfgPoNo: pastMpoNo };
    }
  }

  console.log(JSON.stringify({
    activeYear: yearLabel,
    dcinvsubHasAmount: cols.has("amount"),
    dcinvsubHasAmt: cols.has("amt"),
    seeded
  }));
  await pool.end();
})().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
"""

    env = os.environ.copy()
    env["DATABASE_URL"] = database_url
    env["EXTERNAL_DATABASE_URL"] = database_url
    env["E2E_MASTER_JSON"] = json.dumps(MASTER_DATA)
    env["E2E_DO_SEED"] = "1" if seed_masters else "0"

    proc = subprocess.run(
        ["node", "-e", node_script],
        cwd=str(SMART_ERP_DIR),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=30,
        check=False,
    )
    if proc.returncode != 0:
        raise PreflightError(
            f"Node DB preflight failed (exit {proc.returncode}):\n"
            f"STDOUT: {proc.stdout.strip()}\nSTDERR: {proc.stderr.strip()}"
        )

    last_line = [ln for ln in proc.stdout.splitlines() if ln.strip()][-1]
    data = json.loads(last_line)

    diagnostics: list[str] = []
    has_amount = bool(data.get("dcinvsubHasAmount"))
    has_amt = bool(data.get("dcinvsubHasAmt"))
    if has_amount and not has_amt and server_amt_bug:
        diagnostics.append(
            "Known baseline mismatch detected: `dcinvsub` schema defines `amount` (not `amt`), "
            "while `server.js:16716` still queries `COALESCE(amt, ...)` in `handleInvoiceMfgSave` "
            "(scheduled for M4 fix)."
        )

    return PreflightResult(
        tcp_ok=True,
        host=host,
        port=port,
        active_year=str(data.get("activeYear", "")),
        dcinvsub_has_amount=has_amount,
        dcinvsub_has_amt=has_amt,
        server_queries_amt_bug=server_amt_bug,
        seeded=data.get("seeded", {}),
        diagnostics=diagnostics,
    )


def ensure_masters_via_api(request_ctx) -> dict[str, Any]:
    """Idempotently verify/provision E2E-MASTER-* records over authenticated HTTP APIs (`confirmed: true`)."""
    summary: dict[str, Any] = {}

    def _get(path: str) -> dict:
        r = request_ctx.get(path)
        return r.json() if r.ok else {}

    def _post(path: str, payload: dict) -> dict:
        r = request_ctx.post(path, data=json.dumps(payload), headers={"Content-Type": "application/json"})
        return r.json() if r.ok else {}

    # Vendor
    v_data = _get("/api/vendor")
    vendors = v_data.get("vendors") or []
    if not any(v.get("name") == MASTER_DATA["vendor_name"] for v in vendors):
        _post("/api/vendor", {
            "mode": "new",
            "id": v_data.get("nextId", 1),
            "name": MASTER_DATA["vendor_name"],
            "addr": MASTER_DATA["vendor_addr"],
            "stateCode": "29",
            "stateName": "Karnataka",
            "gstin": "29AABCE1234F1Z5",
            "inactive": False,
            "confirmed": True,
        })
        summary["vendor"] = "api_created"
    else:
        summary["vendor"] = "present"

    # Customers (Intra 29 + Inter 27)
    c_data = _get("/api/customer")
    customers = c_data.get("customers") or []
    next_cid = int(c_data.get("nextId", 1))
    for key_name, key_addr, state_code, state_name, gstin in [
        ("cust_intra_name", "cust_intra_addr", "29", "Karnataka", "29AABCC1111F1Z2"),
        ("cust_inter_name", "cust_inter_addr", "27", "Maharashtra", "27AABCC2222F1Z9"),
    ]:
        if not any(c.get("name") == MASTER_DATA[key_name] for c in customers):
            _post("/api/customer", {
                "mode": "new",
                "id": next_cid,
                "name": MASTER_DATA[key_name],
                "addr": MASTER_DATA[key_addr],
                "stateCode": state_code,
                "stateName": state_name,
                "gstin": gstin,
                "inactive": False,
                "confirmed": True,
            })
            next_cid += 1

    # Measure + Category + Items
    i_data = _get("/api/item")
    measures = i_data.get("measures") or []
    if not any((m.get("code") if isinstance(m, dict) else m) == MASTER_DATA["measure_code"] for m in measures):
        _post("/api/measure", {
            "code": MASTER_DATA["measure_code"],
            "name": MASTER_DATA["measure_name"],
            "confirmed": True,
        })
    cats = i_data.get("categories") or []
    cat_id = cats[0]["id"] if cats and isinstance(cats[0], dict) else 1
    if not cats:
        _post("/api/category", {
            "mode": "new",
            "id": 1,
            "name": MASTER_DATA["category_name"],
            "desc": "E2E Category",
            "confirmed": True,
        })
    items = i_data.get("items") or []
    next_iid = int(i_data.get("nextId", 1))
    for code_k, name_k, rate_k in [
        ("item1_code", "item1_name", "item1_rate"),
        ("item2_code", "item2_name", "item2_rate"),
    ]:
        if not any(it.get("code") == MASTER_DATA[code_k] for it in items):
            _post("/api/item", {
                "mode": "new",
                "id": next_iid,
                "code": MASTER_DATA[code_k],
                "name": MASTER_DATA[name_k],
                "categoryId": cat_id,
                "measure": MASTER_DATA["measure_code"],
                "purchase": MASTER_DATA["measure_code"],
                "convert": 1,
                "rate": MASTER_DATA[rate_k],
                "hsnCode": "84818090",
                "gstRate": 18,
                "hide": False,
                "confirmed": True,
            })
            next_iid += 1

    # Stores
    s_data = _get("/api/store")
    stores = s_data.get("stores") or []
    next_sid = int(s_data.get("nextId", 1))
    for sk in ("store1_name", "store2_name"):
        if not any(s.get("name") == MASTER_DATA[sk] for s in stores):
            _post("/api/store", {
                "mode": "new",
                "id": next_sid,
                "name": MASTER_DATA[sk],
                "addable": True,
                "issuable": True,
                "confirmed": True,
            })
            next_sid += 1

    # Cost center
    cc_data = _get("/api/cost-center")
    ccs = cc_data.get("rows") or []
    if not any(cc.get("name") == MASTER_DATA["cost_center_name"] for cc in ccs):
        _post("/api/cost-center", {
            "mode": "new",
            "id": cc_data.get("nextId", 1),
            "name": MASTER_DATA["cost_center_name"],
            "desc": "E2E Cost Center",
            "closed": False,
            "confirmed": True,
        })

    # Currencies + USD FX rate
    cu_data = _get("/api/currency")
    currs = cu_data.get("rows") or cu_data.get("currencies") or []
    next_cuid = int(cu_data.get("nextId", 1))
    for cname, cpart, csym in [
        (MASTER_DATA["curr_inr_name"], "Paise", "Rs"),
        (MASTER_DATA["curr_fx_name"], "Cents", "$"),
    ]:
        if not any(str(c.get("name", "")).upper() == cname.upper() for c in currs):
            _post("/api/currency", {
                "mode": "new",
                "id": next_cuid,
                "name": cname,
                "part": cpart,
                "symbol": csym,
                "confirmed": True,
            })
            next_cuid += 1
    cu_after = _get("/api/currency")
    usd_row = next(
        (c for c in (cu_after.get("rows") or cu_after.get("currencies") or []) if str(c.get("name", "")).upper() == "USD"),
        None,
    )
    if usd_row:
        _post("/api/currency-today", {
            "currId": usd_row.get("id") or usd_row.get("currId"),
            "rate": MASTER_DATA["curr_fx_rate"],
            "confirmed": True,
        })

    summary["status"] = "ok"
    return summary


def cleanup_run_transactions(
    request_ctx,
    created: dict[str, list[Any]],
) -> list[str]:
    """Delete test-created transactions in strict reverse dependency order via /api/*/delete.

    Expected `created` keys:
      receipts, debit_invoices, invoices, dcs, mfgpos, quotes, scnpurchs, grns, pos, enqs
    """
    errors: list[str] = []

    def _post_del(path: str, payload: dict[str, Any]) -> None:
        try:
            resp = request_ctx.post(
                path,
                data=json.dumps(payload),
                headers={"Content-Type": "application/json"},
            )
            if not resp.ok:
                errors.append(f"{path} {payload} -> HTTP {resp.status}")
        except Exception as exc:
            errors.append(f"{path} {payload} -> {exc}")

    # 1. Sales dependency chain: Receipts -> Debit Note reset -> Invoice -> DC -> MfgPO -> Quote
    for rno in reversed(created.get("receipts", [])):
        _post_del("/api/receipts/delete", {"receiptNo": rno})
    for inv_no in reversed(created.get("debit_invoices", [])):
        _post_del("/api/invoice-mfg/debit-note", {"invNo": inv_no, "debit": 0})
    for inv_no in reversed(created.get("invoices", [])):
        _post_del("/api/invoice-mfg/delete", {"invNo": inv_no})
    for dc_id in reversed(created.get("dcs", [])):
        _post_del("/api/dc/delete", {"dcInvId": dc_id})
    for mpo_id in reversed(created.get("mfgpos", [])):
        _post_del("/api/mfgpo/delete", {"poId": mpo_id})
    for q_id in reversed(created.get("quotes", [])):
        _post_del("/api/quote/delete", {"quoteId": q_id})

    # 2. Purchase dependency chain: Purchase SCN -> GRN -> PO -> Enquiry
    for scn_id in reversed(created.get("scnpurchs", [])):
        _post_del("/api/scnpurch/delete", {"id": scn_id})
    for grn_id in reversed(created.get("grns", [])):
        _post_del("/api/grn/delete", {"id": grn_id})
    for po_id in reversed(created.get("pos", [])):
        _post_del("/api/po/delete", {"id": po_id})
    for enq_id in reversed(created.get("enqs", [])):
        _post_del("/api/enquiry/delete", {"id": enq_id})

    # 3. Isolated test masters / users (deleted only after dependent transactions)
    for v in reversed(created.get("vendors", [])):
        if isinstance(v, dict):
            _post_del("/api/vendor/delete", {"id": v.get("id"), "name": v.get("name", ""), "confirmed": True})
    for c in reversed(created.get("customers", [])):
        if isinstance(c, dict):
            _post_del("/api/customer/delete", {"id": c.get("id"), "name": c.get("name", ""), "confirmed": True})
    for u in reversed(created.get("users", [])):
        if isinstance(u, dict):
            _post_del("/api/users/delete", {"userCode": u.get("userCode"), "username": u.get("username", "")})

    return errors


def main() -> int:
    try:
        res = run_db_preflight(seed_masters=True)
    except PreflightError as exc:
        print(f"[DB PREFLIGHT ERROR] {exc}", file=sys.stderr)
        return 2
    print(
        json.dumps(
            {
                "tcp_ok": res.tcp_ok,
                "host": res.host,
                "port": res.port,
                "active_year": res.active_year,
                "dcinvsub_has_amount": res.dcinvsub_has_amount,
                "dcinvsub_has_amt": res.dcinvsub_has_amt,
                "server_queries_amt_bug": res.server_queries_amt_bug,
                "seeded": res.seeded,
                "diagnostics": res.diagnostics,
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
