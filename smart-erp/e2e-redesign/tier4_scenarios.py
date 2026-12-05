"""Tier 4: 6 real-world end-to-end operational user journeys."""

from __future__ import annotations

import sys
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from assertions import assert_no_horizontal_overflow  # noqa: E402
from browser_harness import (  # noqa: E402
    BrowserSessionManager,
    RunTracker,
    api_create_dc,
    api_create_mfgpo,
    api_create_po,
    api_get_json,
    api_post_json,
    click_post_save_button,
    close_print_preview,
    confirm_ask_if_open,
    dismiss_info_if_open,
    open_browse_drawer,
    open_screen_via_palette,
    open_screen_via_sidebar,
    pick_enq_or_po_item,
    resolve_master_context,
    save_workflow_expect_post_save,
    select_first_nonempty_option,
    select_option_matching,
    trigger_action,
    ui_fill_and_save_enq,
    ui_pick_quote_item,
    ui_select_dc_in_invoice,
    verify_screen_layout_hygiene,
    wizard_go_step,
    wizard_next,
)
from config import (  # noqa: E402
    MASTER_DATA,
    VIEWPORT_DESKTOP,
    VIEWPORT_TABLET,
    unique_doc_no,
)


def t4_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T4-01: Procure-to-Pay / Purchase-to-Receipt Chain (Purchase Officer, 1280x800)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            enq_no = unique_doc_no("T401E", run_id, 1)
            ui_fill_and_save_enq(page, tracker, enq_no, moq="10", rate="100")

            # Print & Continue -> PO
            click_post_save_button(page, "erp-ps-print-continue")
            close_print_preview(page)
            page.wait_for_selector("#po:not([hidden])", timeout=8000)

            po_no = unique_doc_no("T401P", run_id, 1)
            page.fill("#po-no", po_no)
            select_first_nonempty_option(page, "#po-cost-center")
            wizard_go_step(page, "po", 2)
            save_workflow_expect_post_save(page, "po", "po-save")
            tracker.record("pos", (api_get_json(page, f"/api/po?no={po_no}").get("note") or {}).get("id"))

            # Continue -> Partial GRN (4 of 10)
            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#grn:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            page.fill("#grn-dc-no", unique_doc_no("T401G1", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            recd = page.locator("#grn-items-body tr").first.locator("input[type='number']").nth(1)
            recd.fill("4")
            recd.dispatch_event("input")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            tracker.record("grns", int(page.locator("#grn-purch-id").input_value() or "0"))

            # Create Another -> Final GRN (remaining 6)
            click_post_save_button(page, "erp-ps-new-another")
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", unique_doc_no("T401G2", run_id, 2))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            tracker.record("grns", int(page.locator("#grn-purch-id").input_value() or "0"))
            click_post_save_button(page, "erp-ps-stay")

            # Verify PO Fulfilled in Browse Records
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            page.fill("#erp-reg-query", po_no)
            page.wait_for_timeout(300)
            assert "Fulfilled" in page.locator("#erp-reg-tbody").inner_text()
            verify_screen_layout_hygiene(page, mon, "T4-01")
        finally:
            tracker.cleanup(page)


def t4_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T4-02: Quote-to-Cash Dispatch & GST Billing (Sales & Billing, 1280x800)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_palette(page, "Quotation", "quote")
            select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
            q_no = unique_doc_no("T402Q", run_id, 1)
            page.fill("#quote-no", q_no)
            wizard_next(page, "quote")
            ui_pick_quote_item(page, 0, MASTER_DATA["item1_code"])
            page.locator("#quote-grid-body tr").first.locator("[data-field='moq']").fill("5")
            page.locator("#quote-grid-body tr").first.locator("[data-field='rate']").fill("120")
            wizard_next(page, "quote")
            save_workflow_expect_post_save(page, "quote", "quote-btn-save")
            tracker.record("quotes", (api_get_json(page, f"/api/quote?quoteNo={q_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#mfgpo:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            mpo_no = unique_doc_no("T402M", run_id, 1)
            page.fill("#mfgpo-no", mpo_no)
            page.click("#mfgpo-btn-save")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            page.locator("#erp-post-save-modal:not([hidden])").wait_for(state="visible", timeout=8000)
            tracker.record("mfgpos", (api_get_json(page, f"/api/mfgpo?poNo={mpo_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#dc:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            dc_no = unique_doc_no("T402D", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_go_step(page, "dc", 2)
            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            tracker.record("dcs", (api_get_json(page, f"/api/dc?dcNo={dc_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#invoice-mfg:not([hidden])", timeout=8000)
            page.wait_for_timeout(350)
            inv_no = unique_doc_no("T402I", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            opt = page.locator("#invoice-mfg details.erp-optional-group")
            if opt.count() > 0:
                opt.first.locator("summary").click()
            page.fill("#invmfg-pf-perc", "2")
            page.locator("#invmfg-pf-perc").dispatch_event("input")
            wizard_go_step(page, "invoice-mfg", 2)
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-print")
            close_print_preview(page)
            verify_screen_layout_hygiene(page, mon, "T4-02")
        finally:
            tracker.cleanup(page)


def t4_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T4-03: Tablet Shopfloor & Stores Operator (Store Keeper, 768x1024)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        try:
            mpo_no = unique_doc_no("T403M", run_id, 1)
            api_create_mfgpo(page, tracker, mpo_no, qty=5, rate=100)

            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            select_option_matching(page, "#dc-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            select_option_matching(page, "#dc-po-no", mpo_no)
            page.wait_for_timeout(250)
            dc_no = unique_doc_no("T403D", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_next(page, "dc")
            wizard_next(page, "dc")
            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            tracker.record("dcs", (api_get_json(page, f"/api/dc?dcNo={dc_no}").get("note") or {}).get("id"))
            click_post_save_button(page, "erp-ps-stay")

            open_browse_drawer(page, "dc")
            page.locator("#erp-doc-register-drawer thead th", has_text="Doc No.").first.click()
            assert_no_horizontal_overflow(page, "T4-03-tablet-browse")
            page.keyboard.press("Escape")

            # Toggle Dark mode & Cockpit
            user_pill = page.locator("#topbar-user-pill")
            theme_btn = page.locator("#btn-toggle-theme")
            if not theme_btn.is_visible() and user_pill.is_visible():
                user_pill.click()
            theme_btn.click()
            page.locator("#btn-toggle-dashboard").click()
            assert_no_horizontal_overflow(page, "T4-03-tablet-cockpit-dark")
            theme_btn.click()
            mon.assert_clean("T4-03")
        finally:
            tracker.cleanup(page)


def t4_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T4-04: Manager Review, Cross-FY Audit & Multi-Tab Triage (Plant Manager, 1280x800)."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        page.fill("#po-no", unique_doc_no("T404P", run_id, 1))
        open_screen_via_sidebar(page, "sales", "frmDC", "dc")
        page.fill("#dc-no", unique_doc_no("T404D", run_id, 1))

        page.locator("#btn-toggle-dashboard").click()
        page.locator("#dashboard-cockpit").wait_for(state="visible", timeout=5000)

        page.locator("#erp-tab-strip .erp-tab-btn", has_text="Purchase Order").click()
        open_browse_drawer(page, "po")
        page.select_option("#erp-reg-year", "ALL")
        page.wait_for_timeout(300)
        page.keyboard.press("Escape")
        verify_screen_layout_hygiene(page, mon, "T4-04")


def t4_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T4-05: Error Recovery, Modify & Reversal Lifecycle (Operational Staff, 1280x800)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            wizard_next(page, "po")  # intentional error: empty vendor
            assert page.locator("#po .erp-wiz-error:not([hidden])").is_visible()

            select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
            po_no = unique_doc_no("T405P", run_id, 1)
            page.fill("#po-no", po_no)
            select_first_nonempty_option(page, "#po-cost-center")
            wizard_next(page, "po")
            pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
            page.fill("#po-grid input[data-qty='0']", "5")
            page.fill("#po-grid input[data-rate='0']", "100")
            wizard_next(page, "po")
            save_workflow_expect_post_save(page, "po", "po-save")
            click_post_save_button(page, "erp-ps-stay")
            tracker.record("pos", (api_get_json(page, f"/api/po?no={po_no}").get("note") or {}).get("id"))

            # Modify saved PO
            trigger_action(page, "po", "po-modify")
            wizard_go_step(page, "po", 1)
            page.fill("#po-grid input[data-qty='0']", "6")
            wizard_next(page, "po")
            save_workflow_expect_post_save(page, "po", "po-save")
            click_post_save_button(page, "erp-ps-stay")

            # DC + Invoice -> Delete Invoice -> Delete DC
            dc_no = unique_doc_no("T405D", run_id, 1)
            dc = api_create_dc(page, tracker, dc_no, qty=2)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            inv_no = unique_doc_no("T405I", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            click_post_save_button(page, "erp-ps-stay")

            trigger_action(page, "invoice-mfg", "invmfg-btn-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            api_post_json(page, "/api/dc/delete", {"dcInvId": dc["id"]})
            tracker.created["dcs"].clear()
            verify_screen_layout_hygiene(page, mon, "T4-05")
        finally:
            tracker.cleanup(page)


def t4_06(mgr: BrowserSessionManager, run_id: str) -> None:
    """T4-06: Multi-DC Consolidation + EOU + Debit Note Lock (Billing Clerk, 1280x800)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc1 = unique_doc_no("T406A", run_id, 1)
            dc2 = unique_doc_no("T406B", run_id, 2)
            api_create_dc(page, tracker, dc1, qty=3)
            api_create_dc(page, tracker, dc2, qty=4)

            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc1)
            ui_select_dc_in_invoice(page, dc2)
            inv_no = unique_doc_no("T406I", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            opt = page.locator("#invoice-mfg details.erp-optional-group")
            if opt.count() > 0:
                opt.first.locator("summary").click()
            page.fill("#invmfg-other-chrg", "50.00")
            page.locator("#invmfg-other-chrg").dispatch_event("input")
            wizard_next(page, "invoice-mfg")
            page.locator("#invmfg-grid-body .invmfg-line-disc").first.fill("5")
            page.locator("#invmfg-grid-body .invmfg-line-disc").first.dispatch_event("input")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")

            # EOU + Debit Note Lock
            trigger_action(page, "invoice-mfg", "invmfg-btn-eou")
            page.locator("#invmfg-eou-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.fill("#invmfg-eou-are-no", f"ARE-{run_id}")
            page.click("#invmfg-eou-btn-save")
            dismiss_info_if_open(page, timeout_ms=600)

            wizard_go_step(page, "invoice-mfg", 0)
            if opt.count() > 0 and not opt.first.evaluate("el => el.open"):
                opt.first.locator("summary").click()
            page.click("#invmfg-btn-debit")
            page.locator("#invmfg-debit-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.fill("#invmfg-db-amt", "20")
            page.locator("#invmfg-db-amt").dispatch_event("input")
            page.click("#invmfg-db-btn-save")
            dismiss_info_if_open(page, timeout_ms=600)
            tracker.record("debit_invoices", inv_no)

            trigger_action(page, "invoice-mfg", "invmfg-btn-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            assert api_get_json(page, f"/api/invoice-mfg?invNo={inv_no}").get("note") is not None
            verify_screen_layout_hygiene(page, mon, "T4-06")
        finally:
            tracker.cleanup(page)


TIER4_TESTS: list[dict[str, object]] = [
    {"id": "T4-01", "tier": 4, "area": "Scenario: Procure-to-Pay", "title": "Purchase Officer full Enquiry -> PO -> Partial/Final GRN -> Browse (1280x800)", "fn": t4_01},
    {"id": "T4-02", "tier": 4, "area": "Scenario: Quote-to-Cash", "title": "Sales & Billing Quote -> MfgPO -> DC -> GST Invoice + Print (1280x800)", "fn": t4_02},
    {"id": "T4-03", "tier": 4, "area": "Scenario: Tablet Shopfloor", "title": "Store Keeper tablet Drawer -> DC -> Browse -> Dark Mode -> Cockpit (768x1024)", "fn": t4_03},
    {"id": "T4-04", "tier": 4, "area": "Scenario: Manager Audit", "title": "Plant Manager multi-tab dirty switch -> Cockpit -> Cross-FY Browse (1280x800)", "fn": t4_04},
    {"id": "T4-05", "tier": 4, "area": "Scenario: Error Recovery & Reversal", "title": "Validation recovery -> PO Modify -> Invoice & DC Delete reversals (1280x800)", "fn": t4_05},
    {"id": "T4-06", "tier": 4, "area": "Scenario: Multi-DC + EOU + Debit Lock", "title": "Multi-DC consolidation + EOU ARE-1 + Debit Note delete lock (1280x800)", "fn": t4_06},
]
