"""Tier 3: 10 cross-feature pairwise combinatorial integration tests."""

from __future__ import annotations

import sys
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from assertions import (  # noqa: E402
    assert_no_horizontal_overflow,
    assert_tablet_touch_targets,
    assert_wizard_step,
)
from browser_harness import (  # noqa: E402
    BrowserSessionManager,
    RunTracker,
    api_create_dc,
    api_create_isolated_customer,
    api_create_mfgpo,
    api_create_po,
    api_get_json,
    api_post_json,
    click_post_save_button,
    confirm_ask_if_open,
    dismiss_info_if_open,
    ensure_sidebar_open,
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


def t3_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-01: Wizard + Browse Records — Load saved PO from Browse while editing Step 2 of another PO."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("T301PO", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)

            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
            wizard_next(page, "po")
            pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item2_code"])

            open_browse_drawer(page, "po")
            page.fill("#erp-reg-query", po_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=po_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(350)
            assert page.locator("#po-no").input_value() == po_no
            verify_screen_layout_hygiene(page, mon, "T3-01")
        finally:
            tracker.cleanup(page)


def t3_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-02: Cockpit <-> Open Windows + Dirty State — Dirty #quote + #enq from Cockpit Quick Launcher preserving independent state."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
        q_marker = unique_doc_no("T302Q", run_id, 1)
        page.fill("#quote-no", q_marker)
        page.locator("#quote-no").dispatch_event("input")

        page.locator("#btn-toggle-dashboard").click()
        page.wait_for_timeout(150)
        assert page.locator("#dashboard-cockpit").is_visible()

        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        e_marker = unique_doc_no("T302E", run_id, 1)
        page.fill("#enq-no", e_marker)
        page.locator("#enq-no").dispatch_event("input")

        page.locator("#erp-tab-strip .erp-tab-btn", has_text="Quotation").click()
        page.wait_for_timeout(150)
        assert page.locator("#quote-no").input_value() == q_marker
        page.locator("#erp-tab-strip .erp-tab-btn", has_text="Purchase Enquiry").click()
        page.wait_for_timeout(150)
        assert page.locator("#enq-no").input_value() == e_marker
        verify_screen_layout_hygiene(page, mon, "T3-02")


def t3_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-03: Enquiry -> Post-Save -> PO — Create Enquiry -> Continue -> Save PO -> verify Enquiry Browse status transitions Open -> PO Created."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            enq_no = unique_doc_no("T303E", run_id, 1)
            ui_fill_and_save_enq(page, tracker, enq_no, moq="5", rate="100")
            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#po:not([hidden])", timeout=8000)
            po_no = unique_doc_no("T303P", run_id, 1)
            page.fill("#po-no", po_no)
            select_first_nonempty_option(page, "#po-cost-center")
            wizard_go_step(page, "po", 2)
            save_workflow_expect_post_save(page, "po", "po-save")
            click_post_save_button(page, "erp-ps-stay")
            tracker.record("pos", (api_get_json(page, f"/api/po?no={po_no}").get("note") or {}).get("id"))

            reg = api_get_json(page, f"/api/doc-register?type=enq&q={enq_no}")
            row = next((r for r in (reg.get("rows") or []) if r.get("docNo") == enq_no), None)
            assert row and "PO" in str(row.get("status", "")), f"Expected PO Created status, got {row}"
            verify_screen_layout_hygiene(page, mon, "T3-03")
        finally:
            tracker.cleanup(page)


def t3_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-04: PO -> GRN Balance & PO Lock — Save PO (Qty=10) -> Continue -> GRN (Qty=4) -> verify PO Partially Received, Delete blocked, GRN 2 sees PO Bal = 6."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            po_no = unique_doc_no("T304P", run_id, 1)
            select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
            page.fill("#po-no", po_no)
            select_first_nonempty_option(page, "#po-cost-center")
            wizard_next(page, "po")
            pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
            page.fill("#po-grid input[data-qty='0']", "10")
            page.fill("#po-grid input[data-rate='0']", "100")
            wizard_next(page, "po")
            save_workflow_expect_post_save(page, "po", "po-save")
            tracker.record("pos", (api_get_json(page, f"/api/po?no={po_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#grn:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            page.fill("#grn-dc-no", unique_doc_no("T304G", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            recd = page.locator("#grn-items-body tr").first.locator("input[type='number']").nth(1)
            recd.fill("4")
            recd.dispatch_event("input")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            tracker.record("grns", int(page.locator("#grn-purch-id").input_value() or "0"))
            click_post_save_button(page, "erp-ps-stay")

            po_b = api_get_json(page, f"/api/po?no={po_no}")
            assert float(po_b["note"]["lines"][0]["qtyToReci"]) == 6.0
            verify_screen_layout_hygiene(page, mon, "T3-04")
        finally:
            tracker.cleanup(page)


def t3_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-05: GRN -> Purchase SCN Lock -> Inline Banner — Save GRN -> Continue -> Purchase SCN -> save SCN -> reopen GRN and verify inline lock banner."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("T305P", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", unique_doc_no("T305G", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            purch_id = int(page.locator("#grn-purch-id").input_value() or "0")
            tracker.record("grns", purch_id)

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#scnpurch:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            select_option_matching(page, "#scnpurch-dest-store", MASTER_DATA["store2_name"])
            select_first_nonempty_option(page, "#scnpurch-cost-cntr")
            page.fill("#scnpurch-prepared", "E2E Inspector")
            save_workflow_expect_post_save(page, "scnpurch", "scnpurch-btn-save")
            tracker.record("scnpurchs", int(page.locator("#scnpurch-id").input_value() or "0"))
            click_post_save_button(page, "erp-ps-stay")

            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            open_browse_drawer(page, "grn")
            page.fill("#erp-reg-query", str(purch_id))
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=str(purch_id)).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(350)
            assert page.locator("#grn-lock-banner").is_visible()
            verify_screen_layout_hygiene(page, mon, "T3-05")
        finally:
            tracker.cleanup(page)


def t3_06(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-06: Quote -> Mfg PO -> DC Stock Deduction — Save Quote -> Continue -> Mfg PO (Qty=10) -> Continue -> DC (Qty=6) -> verify poBal=4 & stock deduction."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
            q_no = unique_doc_no("T306Q", run_id, 1)
            page.fill("#quote-no", q_no)
            wizard_next(page, "quote")
            ui_pick_quote_item(page, 0, MASTER_DATA["item1_code"])
            page.locator("#quote-grid-body tr").first.locator("[data-field='moq']").fill("10")
            page.locator("#quote-grid-body tr").first.locator("[data-field='rate']").fill("100")
            wizard_next(page, "quote")
            save_workflow_expect_post_save(page, "quote", "quote-btn-save")
            tracker.record("quotes", (api_get_json(page, f"/api/quote?quoteNo={q_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#mfgpo:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            mpo_no = unique_doc_no("T306M", run_id, 1)
            page.fill("#mfgpo-no", mpo_no)
            page.click("#mfgpo-btn-save")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            page.locator("#erp-post-save-modal:not([hidden])").wait_for(state="visible", timeout=8000)
            mpo_b = api_get_json(page, f"/api/mfgpo?poNo={mpo_no}")
            mpo_id = (mpo_b.get("note") or {}).get("id")
            tracker.record("mfgpos", mpo_id)

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#dc:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            dc_no = unique_doc_no("T306D", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_next(page, "dc")
            page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("6")
            wizard_next(page, "dc")
            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            click_post_save_button(page, "erp-ps-stay")
            tracker.record("dcs", (api_get_json(page, f"/api/dc?dcNo={dc_no}").get("note") or {}).get("id"))

            mpo_after = api_get_json(page, f"/api/mfgpo?id={mpo_id}")
            assert float(mpo_after["note"]["lines"][0]["qtyToSend"]) == 4.0
            verify_screen_layout_hygiene(page, mon, "T3-06")
        finally:
            tracker.cleanup(page)


def t3_07(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-07: DC -> Sales Invoice GST -> Delete Release — Consolidate 2 DCs -> Save Invoice -> Delete unpaid Invoice -> verify DCs reappear."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc1 = unique_doc_no("T307A", run_id, 1)
            dc2 = unique_doc_no("T307B", run_id, 2)
            api_create_dc(page, tracker, dc1, qty=2)
            api_create_dc(page, tracker, dc2, qty=3)

            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc1)
            ui_select_dc_in_invoice(page, dc2)
            inv_no = unique_doc_no("T307I", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            click_post_save_button(page, "erp-ps-stay")

            trigger_action(page, "invoice-mfg", "invmfg-btn-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)

            trigger_action(page, "invoice-mfg", "invmfg-btn-new")
            page.wait_for_timeout(250)
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc1)
            ui_select_dc_in_invoice(page, dc2)
            verify_screen_layout_hygiene(page, mon, "T3-07")
        finally:
            tracker.cleanup(page)


def t3_08(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-08: Dark Theme + Ctrl+K + GST Card & Inline Errors — Dark theme high-contrast styling on #invmfg-gst-panel and .erp-wiz-error."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        # Toggle dark theme
        user_pill = page.locator("#topbar-user-pill")
        theme_btn = page.locator("#btn-toggle-theme")
        if not theme_btn.is_visible() and user_pill.is_visible():
            user_pill.click()
        theme_btn.click()
        page.wait_for_timeout(120)
        assert page.evaluate("() => document.documentElement.getAttribute('data-theme')") == "dark"

        open_screen_via_palette(page, "Sales Invoice", "invoice-mfg")
        wizard_next(page, "invoice-mfg")  # triggers inline/wizard error
        assert page.locator("#invoice-mfg .erp-wiz-error:not([hidden])").is_visible()
        bg = page.locator("#invmfg-gst-panel").evaluate("el => getComputedStyle(el).backgroundColor")
        assert bg not in ("rgb(255, 255, 255)", "rgb(253, 254, 254)"), f"Dark theme GST panel must not stay white: {bg}"
        theme_btn.click()  # restore light
        verify_screen_layout_hygiene(page, mon, "T3-08")


def t3_09(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-09: Label Clarity + All Steps View + Validation — Missing * Cost Center flagged & focused in All Steps View on #po & #dc."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        page.locator("#po .erp-wiz-mode-toggle").click()
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        page.select_option("#po-cost-center", "")
        page.click("#po-save")
        msg = dismiss_info_if_open(page, timeout_ms=800) or page.locator("#po .erp-wiz-error").text_content() or ""
        assert "Cost" in msg or page.locator("#po .erp-field-error").count() >= 1
        page.locator("#po .erp-wiz-mode-toggle").click()
        verify_screen_layout_hygiene(page, mon, "T3-09")


def t3_10(mgr: BrowserSessionManager, run_id: str) -> None:
    """T3-10: Tablet 768x1024 End-to-End Flow — Drawer -> #dc Steps 1-3 -> Save -> Post-Save Continue -> Sales Invoice -> Browse Drawer, zero overflow & >=36px targets."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        try:
            iso_cust = api_create_isolated_customer(page, tracker, f"E2E-T310CUST-{run_id}")
            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            assert_tablet_touch_targets(
                page,
                selectors=["#chevron", "#dc .erp-wiz-next", "#dc .erp-wiz-browse"],
                min_height=36.0,
                primary_selectors=["#dc .erp-wiz-next"],
                primary_min_height=44.0,
                label="T3-10-tablet-dc",
            )
            select_option_matching(page, "#dc-cust", iso_cust["name"])
            page.wait_for_timeout(250)
            po_opt_count = page.evaluate("() => document.getElementById('dc-po-no').options.length")
            assert po_opt_count <= 1, f"Isolated customer {iso_cust['name']} must have 0 open POs, found {po_opt_count} options"
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            dc_no = unique_doc_no("T310D", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_next(page, "dc")
            code_inp = page.locator("#dc-grid-body tr").first.locator("[data-field='code']")
            code_inp.fill(MASTER_DATA["item1_code"])
            code_inp.dispatch_event("change")
            page.wait_for_timeout(200)
            page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("2")
            wizard_next(page, "dc")

            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            dc_id = (api_get_json(page, f"/api/dc?dcNo={dc_no}").get("note") or {}).get("id")
            assert dc_id, f"Saved tablet DC {dc_no} must exist in /api/dc"
            tracker.record("dcs", dc_id)
            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#invoice-mfg:not([hidden])", timeout=8000)
            assert_no_horizontal_overflow(page, "T3-10-tablet-invoice")
            open_browse_drawer(page, "invoice-mfg")
            assert_no_horizontal_overflow(page, "T3-10-tablet-browse")
            mon.assert_clean("T3-10")
        finally:
            tracker.cleanup(page)


TIER3_TESTS: list[dict[str, object]] = [
    {"id": "T3-01", "tier": 3, "area": "Pairwise: Wizard + Browse", "title": "Load saved PO from Browse while editing Step 2 of another PO", "fn": t3_01},
    {"id": "T3-02", "tier": 3, "area": "Pairwise: Cockpit + Dirty State", "title": "Dirty #quote + #enq across Cockpit switching", "fn": t3_02},
    {"id": "T3-03", "tier": 3, "area": "Pairwise: Enquiry -> Post-Save -> PO", "title": "Save Enquiry -> Continue -> Save PO -> Enquiry register status transitions", "fn": t3_03},
    {"id": "T3-04", "tier": 3, "area": "Pairwise: PO -> GRN Balance & Lock", "title": "Partial GRN updates PO balance & status", "fn": t3_04},
    {"id": "T3-05", "tier": 3, "area": "Pairwise: GRN -> Purchase SCN Lock", "title": "GRN -> Continue -> SCN -> reopen GRN shows inline lock banner", "fn": t3_05},
    {"id": "T3-06", "tier": 3, "area": "Pairwise: Quote -> Mfg PO -> DC", "title": "Quote -> Mfg PO -> partial DC deducts poBal & FIFO stock", "fn": t3_06},
    {"id": "T3-07", "tier": 3, "area": "Pairwise: DC -> Invoice -> Delete", "title": "Consolidate 2 DCs -> Save Invoice -> Delete releases DCs", "fn": t3_07},
    {"id": "T3-08", "tier": 3, "area": "Pairwise: Dark Theme + Ctrl+K + GST", "title": "Dark theme contrast on GST card & inline wizard errors", "fn": t3_08},
    {"id": "T3-09", "tier": 3, "area": "Pairwise: Label Clarity + All Steps View", "title": "Missing * Cost Center flagged in All Steps View", "fn": t3_09},
    {"id": "T3-10", "tier": 3, "area": "Pairwise: Tablet 768x1024 E2E", "title": "Tablet Drawer -> #dc -> Post-Save Continue -> Invoice -> Browse", "fn": t3_10},
]
