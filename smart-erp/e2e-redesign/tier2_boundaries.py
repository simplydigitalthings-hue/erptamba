"""Tier 2: 55 boundary, negative, lock, validation, cross-FY, and viewport edge tests."""

from __future__ import annotations

import json
import sys
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from assertions import (  # noqa: E402
    assert_controls_reachable,
    assert_no_duplicate_ids,
    assert_no_horizontal_overflow,
    assert_wizard_step,
)
from browser_harness import (  # noqa: E402
    BrowserSessionManager,
    RunTracker,
    api_create_dc,
    api_create_enq,
    api_create_isolated_customer,
    api_create_mfgpo,
    api_create_po,
    api_create_quote,
    api_get_json,
    api_post_json,
    click_post_save_button,
    close_print_preview,
    collect_validation_messages,
    confirm_ask_if_open,
    dismiss_info_if_open,
    ensure_sidebar_open,
    login_in_page,
    open_browse_drawer,
    open_screen_via_sidebar,
    pick_enq_or_po_item,
    resolve_master_context,
    save_workflow_expect_post_save,
    select_first_nonempty_option,
    select_option_matching,
    trigger_action,
    ui_fill_and_save_enq,
    ui_pick_grn_item,
    ui_pick_quote_item,
    ui_select_dc_in_invoice,
    verify_screen_layout_hygiene,
    wizard_go_step,
    wizard_next,
)
from config import (  # noqa: E402
    MASTER_DATA,
    VIEWPORT_DESKTOP,
    VIEWPORT_MOBILE,
    VIEWPORT_TABLET,
    unique_doc_no,
)


# ---------------------------------------------------------------------------
# Area 1: Navigation Shell & Cockpit (5 tests)
# ---------------------------------------------------------------------------

def t2_nav_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-NAV-01: RBAC-restricted user menu denial."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (admin_page, admin_mon, _):
        try:
            roles_res = api_get_json(admin_page, "/api/rbac/roles")
            roles = roles_res.get("roles") or []
            restricted_role = next(
                (r["key"] if isinstance(r, dict) else r for r in roles if "STORE" in str(r).upper() or "OPERATOR" in str(r).upper() or "VIEW" in str(r).upper()),
                "STORE_KEEPER",
            )
            nxt = api_get_json(admin_page, "/api/users/next")
            user_code = int(nxt.get("userCode") or nxt.get("nextCode") or 99)
            uname = f"E2EREST{run_id[:4]}"[:10].upper()
            upass = "E2E99"
            create_res = api_post_json(admin_page, "/api/users", {
                "mode": "new",
                "userCode": user_code,
                "username": uname,
                "password": upass,
                "confirm": upass,
            })
            assert create_res.get("ok") is not False and not create_res.get("error"), (
                f"Expected RBAC user creation to succeed, got {create_res!r}"
            )
            tracker.record("users", {"userCode": user_code, "username": uname})
            role_res = api_post_json(admin_page, "/api/rbac/apply-role", {
                "userCode": user_code,
                "roleKey": restricted_role,
            })
            assert role_res.get("ok") is not False and not role_res.get("error"), (
                f"Expected RBAC role assignment to succeed, got {role_res!r}"
            )
            admin_mon.assert_clean("T2-NAV-01-admin")

            with mgr.new_page(VIEWPORT_DESKTOP, authenticated=False) as (page, mon, _):
                login_in_page(page, username=uname, password=upass)
                ensure_sidebar_open(page)
                disabled_count = page.locator("nav.sidebar .nav-sub-row.is-disabled, nav.sidebar .nav-sub-btn:disabled").count()
                assert disabled_count > 0, "Restricted RBAC role must disable unauthorized sidebar items"
                verify_screen_layout_hygiene(page, mon, "T2-NAV-01")
        finally:
            cleanup_errors = tracker.cleanup(admin_page)
            assert not cleanup_errors, f"Failed to clean up RBAC test user: {cleanup_errors}"


def t2_nav_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-NAV-02: Ctrl+K empty search & ArrowUp wrap."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        page.keyboard.press("Control+k")
        page.locator("#cmd-palette-modal:not([hidden])").wait_for(state="visible", timeout=5000)
        page.fill("#cmd-palette-input", "ZZZ_NO_SUCH_SCREEN_999")
        page.wait_for_timeout(120)
        assert "No matching" in page.locator("#cmd-palette-results").inner_text()

        page.fill("#cmd-palette-input", "")
        page.wait_for_timeout(120)
        page.keyboard.press("ArrowUp")
        selected = page.locator("#cmd-palette-results .cmd-palette-row.is-selected")
        assert selected.count() == 1, "ArrowUp must wrap cleanly to a selected palette row"
        page.keyboard.press("Escape")
        assert page.locator("#cmd-palette-modal").is_hidden()
        verify_screen_layout_hygiene(page, mon, "T2-NAV-02")


def t2_nav_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-NAV-03: Dirty tab close cancellation keeps form & input intact."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, dialogs):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        marker = "KEEP-UNSAVED-TEXT"
        page.fill("#enq-attn", marker)
        page.locator("#enq-attn").dispatch_event("input")
        page.wait_for_timeout(120)

        dialogs.accept_next_confirm = False
        page.locator("#erp-tab-strip .erp-tab-item:has-text('Purchase Enquiry') .erp-tab-close").click()
        confirm_ask_if_open(page, accept=False, timeout_ms=800)
        page.wait_for_timeout(150)
        assert page.locator("#enq").is_visible(), "Canceling dirty close must keep #enq open"
        assert page.locator("#enq-attn").input_value() == marker
        verify_screen_layout_hygiene(page, mon, "T2-NAV-03")


def t2_nav_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-NAV-04: Rapid 5-tab + Cockpit switching without listener leaks or duplicate IDs."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        screens = [
            ("purchase", "frmEnquiry", "enq"),
            ("purchase", "frmPurchasePO", "po"),
            ("purchase", "frmPurchaseGRN", "grn"),
            ("sales", "frmQuote", "quote"),
            ("sales", "frmDC", "dc"),
        ]
        for mk, fk, sid in screens:
            open_screen_via_sidebar(page, mk, fk, sid)

        tabs = page.locator("#erp-tab-strip .erp-tab-btn")
        assert tabs.count() >= 6, "Expected Cockpit + 5 open tabs in #erp-tab-strip"
        for i in range(tabs.count()):
            tabs.nth(i).click()
            page.wait_for_timeout(60)
        page.locator("#btn-toggle-dashboard").click()
        page.wait_for_timeout(100)
        assert page.locator("#dashboard-cockpit").is_visible()
        verify_screen_layout_hygiene(page, mon, "T2-NAV-04")


def t2_nav_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-NAV-05: 401 expired session graceful handling."""
    with mgr.new_page(VIEWPORT_DESKTOP, authenticated=False) as (page, mon, _):
        login_in_page(page)
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        # Clear session cookie / invoke logout API in background to simulate session expiry
        page.request.post("/api/logout")
        resp = page.request.get("/api/enquiry?new=1")
        assert resp.status == 401, f"Expired session must return 401, got {resp.status}"
        # Reloading should cleanly render #login-window without runtime crash
        page.reload(wait_until="domcontentloaded")
        page.locator("#login-window").wait_for(state="visible", timeout=10000)
        mon.assert_clean("T2-NAV-05")


# ---------------------------------------------------------------------------
# Area 2: Responsive Shell (5 tests)
# ---------------------------------------------------------------------------

def t2_rsp_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-RSP-01: 768x1024 drawer Esc/backdrop dismiss without closing form."""
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        ensure_sidebar_open(page)
        page.keyboard.press("Escape")
        page.wait_for_timeout(180)
        assert page.locator("#po").is_visible(), "Dismissing tablet drawer via Esc must NOT close open #po form"
        assert page.locator("#chevron").get_attribute("aria-expanded") == "false"
        verify_screen_layout_hygiene(page, mon, "T2-RSP-01")


def t2_rsp_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-RSP-02: 768x1024 Browse drawer with 60+ char party names (scrollWidth <= 768)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        try:
            po_no = unique_doc_no("RSP2", run_id, 1)
            api_create_po(page, tracker, po_no, qty=2, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            # Inject long 65-char party text into first visible cell to stress layout wrapping/scroll
            page.evaluate(
                """() => {
                    const cell = document.querySelector('#erp-reg-tbody tr td:nth-child(3)');
                    if (cell) cell.textContent = 'A'.repeat(65) + ' PRECISION MANUFACTURING LTD';
                }"""
            )
            assert_no_horizontal_overflow(page, "T2-RSP-02-tablet-browse")
            mon.assert_clean("T2-RSP-02")
        finally:
            tracker.cleanup(page)


def t2_rsp_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-RSP-03: 768x1024 Post-Save & Print modals reachability."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        try:
            doc_no = unique_doc_no("RSP3", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="4", rate="100")
            assert_controls_reachable(
                page,
                ["#erp-ps-print", "#erp-ps-print-continue", "#erp-ps-continue", "#erp-ps-stay"],
                "T2-RSP-03-post-save",
            )
            click_post_save_button(page, "erp-ps-print")
            page.locator("#print-preview-modal:not([hidden])").wait_for(state="visible", timeout=8000)
            assert_controls_reachable(page, ["#print-preview-btn-close"], "T2-RSP-03-print")
            close_print_preview(page)
            assert_no_horizontal_overflow(page, "T2-RSP-03")
            mon.assert_clean("T2-RSP-03")
        finally:
            tracker.cleanup(page)


def t2_rsp_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-RSP-04: Dynamic 1280x800 <-> 768x1024 resize mid-edit preserving values."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        marker = unique_doc_no("RSP4", run_id, 1)
        page.fill("#po-no", marker)
        page.set_viewport_size(VIEWPORT_TABLET)
        page.wait_for_timeout(200)
        assert_no_horizontal_overflow(page, "T2-RSP-04-tablet")
        assert page.locator("#po-no").input_value() == marker
        page.set_viewport_size(VIEWPORT_DESKTOP)
        page.wait_for_timeout(200)
        assert_no_horizontal_overflow(page, "T2-RSP-04-desktop")
        assert page.locator("#po-no").input_value() == marker
        mon.assert_clean("T2-RSP-04")


def t2_rsp_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-RSP-05: <640px (390x844) Invoice vertical stacking without overflow."""
    with mgr.new_page(VIEWPORT_MOBILE) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
        assert_no_horizontal_overflow(page, "T2-RSP-05-invoice-390")
        assert_controls_reachable(page, ["#invoice-mfg .erp-wiz-next"], "T2-RSP-05-cta")
        mon.assert_clean("T2-RSP-05")


# ---------------------------------------------------------------------------
# Area 3: Shared Wizard & Label Clarity (5 tests)
# ---------------------------------------------------------------------------

def t2_wiz_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-WIZ-01: Step 1->2 blocked on empty Party with inline/wizard error and focus."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        wizard_next(page, "enq")
        assert_wizard_step(page, "enq", 0)
        assert page.locator("#enq .erp-wiz-error:not([hidden]), #enq .erp-field-error").count() >= 1
        verify_screen_layout_hygiene(page, mon, "T2-WIZ-01")


def t2_wiz_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-WIZ-02: Step 1->2 blocked on 0 DCs checked in #invoice-mfg."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
        select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
        page.wait_for_timeout(200)
        wizard_next(page, "invoice-mfg")
        assert_wizard_step(page, "invoice-mfg", 0)
        assert page.locator("#invoice-mfg .erp-wiz-error:not([hidden]), #invoice-mfg .erp-field-error").count() >= 1
        verify_screen_layout_hygiene(page, mon, "T2-WIZ-02")


def t2_wiz_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-WIZ-03: Step 2->3 blocked on empty/Qty<=0 grid."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "enq")
        wizard_next(page, "enq")
        assert_wizard_step(page, "enq", 1)
        assert page.locator("#enq .erp-wiz-error:not([hidden])").is_visible()
        verify_screen_layout_hygiene(page, mon, "T2-WIZ-03")


def t2_wiz_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-WIZ-04: Jumping Step 1->3 lands & alerts on Step 2 when Step 2 has no items."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
        wizard_go_step(page, "enq", 2)
        assert_wizard_step(page, "enq", 1)
        assert page.locator("#enq .erp-wiz-error:not([hidden])").is_visible()
        verify_screen_layout_hygiene(page, mon, "T2-WIZ-04")


def t2_wiz_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-WIZ-05: All Steps View enforces identical required-field validation (Cost Center/Currency)."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        page.locator("#po .erp-wiz-mode-toggle").click()
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        page.select_option("#po-cost-center", "")
        page.click("#po-save")
        err_msg = dismiss_info_if_open(page, timeout_ms=1000) or page.locator("#po .erp-wiz-error").text_content() or ""
        assert "Cost" in err_msg or page.locator("#po .erp-field-error").count() >= 1
        page.locator("#po .erp-wiz-mode-toggle").click()
        verify_screen_layout_hygiene(page, mon, "T2-WIZ-05")


# ---------------------------------------------------------------------------
# Area 4: Enquiry (#enq) (5 tests)
# ---------------------------------------------------------------------------

def t2_enq_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-ENQ-01: Missing Vendor / Enquiry No. blocked."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        page.locator("#enq .erp-wiz-mode-toggle").click()
        page.click("#enq-save")
        msg = dismiss_info_if_open(page, timeout_ms=1000) or page.locator("#enq .erp-wiz-error").text_content() or ""
        assert "Vendor" in msg or page.locator("#enq .erp-field-error").count() >= 1
        page.locator("#enq .erp-wiz-mode-toggle").click()
        verify_screen_layout_hygiene(page, mon, "T2-ENQ-01")


def t2_enq_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-ENQ-02: Unknown Item Code or MOQ = 0 rejected."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "enq")
        page.fill("#enq-grid input[data-code='0']", "NO-SUCH-ITEM-999")
        page.fill("#enq-grid input[data-moq='0']", "5")
        wizard_next(page, "enq")
        page.click("#enq-save")
        msg = dismiss_info_if_open(page, timeout_ms=1000) or ""
        assert "Item" in msg or "Add" in msg or page.locator("#enq .erp-wiz-error").is_visible()
        verify_screen_layout_hygiene(page, mon, "T2-ENQ-02")


def t2_enq_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-ENQ-03: Duplicate enq_no in FY rejected without triggering Post-Save modal."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dup_no = unique_doc_no("ENQDUP", run_id, 1)
            api_create_enq(page, tracker, dup_no)

            open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
            select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
            page.fill("#enq-no", dup_no)
            wizard_next(page, "enq")
            pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
            page.fill("#enq-grid input[data-moq='0']", "5")
            page.fill("#enq-grid input[data-rate='0']", "100")
            wizard_next(page, "enq")
            page.click("#enq-save")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            msg = dismiss_info_if_open(page, timeout_ms=1200) or ""
            assert msg or page.locator("#enq .erp-wiz-error").is_visible()
            assert page.locator("#erp-post-save-modal").is_hidden(), "Duplicate error must not open Post-Save modal"
            verify_screen_layout_hygiene(page, mon, "T2-ENQ-03")
        finally:
            tracker.cleanup(page)


def t2_enq_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-ENQ-04: Deleting only remaining row resets cleanly to 1 empty row."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "enq")
        pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
        page.locator("#enq-grid [data-del='0']").click()
        page.wait_for_timeout(120)
        assert page.locator("#enq-grid tbody tr").count() == 1
        assert page.locator("#enq-grid input[data-code='0']").input_value() == ""
        verify_screen_layout_hygiene(page, mon, "T2-ENQ-04")


def t2_enq_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-ENQ-05: Non-numeric rejection & large 2-decimal values in MOQ/Rate."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "enq")
        pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
        moq = page.locator("#enq-grid input[data-moq='0']")
        moq.click()
        moq.fill("")
        page.keyboard.type("abc12.50")
        assert moq.input_value() == "12.50", f"Non-numeric chars must be rejected, got {moq.input_value()!r}"
        page.fill("#enq-grid input[data-rate='0']", "9999.99")
        page.locator("#enq-grid input[data-rate='0']").dispatch_event("input")
        assert page.locator("#enq-total").input_value() == "124999.88"
        verify_screen_layout_hygiene(page, mon, "T2-ENQ-05")


# ---------------------------------------------------------------------------
# Area 5: Purchase Order (#po) (5 tests)
# ---------------------------------------------------------------------------

def t2_po_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PO-01: Missing required Cost Center or Currency blocked."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        page.select_option("#po-cost-center", "")
        wizard_next(page, "po")
        pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
        page.fill("#po-grid input[data-qty='0']", "5")
        wizard_next(page, "po")
        page.click("#po-save")
        msg = dismiss_info_if_open(page, timeout_ms=1000) or ""
        assert "Cost" in msg or page.locator("#po .erp-field-error").count() >= 1
        verify_screen_layout_hygiene(page, mon, "T2-PO-01")


def t2_po_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PO-02: Duplicate Part No. across rows rejected."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "po")
        pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
        page.fill("#po-grid input[data-qty='0']", "2")
        page.click("#po-btn-add-line")
        pick_enq_or_po_item(page, "po", 1, MASTER_DATA["item1_code"])
        page.fill("#po-grid input[data-qty='1']", "3")
        wizard_next(page, "po")
        page.click("#po-save")
        msg = dismiss_info_if_open(page, timeout_ms=1000) or ""
        assert "Duplication" in msg or "Duplicate" in msg
        verify_screen_layout_hygiene(page, mon, "T2-PO-02")


def t2_po_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PO-03: Qty <= 0 on non-Scheduled PO blocked."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "po")
        pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
        page.fill("#po-grid input[data-qty='0']", "0")
        wizard_next(page, "po")
        assert_wizard_step(page, "po", 1)
        assert page.locator("#po .erp-wiz-error:not([hidden])").is_visible()
        verify_screen_layout_hygiene(page, mon, "T2-PO-03")


def t2_po_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PO-04: Duplicate pono in FY rejected."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dup_po = unique_doc_no("PODUP", run_id, 1)
            api_create_po(page, tracker, dup_po, qty=4, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
            page.fill("#po-no", dup_po)
            wizard_next(page, "po")
            pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
            page.fill("#po-grid input[data-qty='0']", "4")
            wizard_next(page, "po")
            page.click("#po-save")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            msg = dismiss_info_if_open(page, timeout_ms=1000) or ""
            assert msg and page.locator("#erp-post-save-modal").is_hidden()
            verify_screen_layout_hygiene(page, mon, "T2-PO-04")
        finally:
            tracker.cleanup(page)


def t2_po_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PO-05: Locked PO protection after GRN receipt (blocks Open PO / Re-Track toggle & Delete)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("POLOCK", run_id, 1)
            po = api_create_po(page, tracker, po_no, qty=10, rate=100)
            # Create partial GRN via API
            m = resolve_master_context(page)
            grn_res = api_post_json(page, "/api/grn/save", {
                "purchId": 0,
                "vendorCode": m["vendorCode"],
                "costCntrId": m["costCntrId"],
                "dcNo": unique_doc_no("LOCKDC", run_id, 1),
                "dcDate": "2026-06-01",
                "poNo": po_no,
                "poDate": "2026-06-01",
                "storeId": m["store1Id"],
                "lines": [{
                    "itemId": m["item1Id"],
                    "catCode": 1,
                    "dnQty": 4,
                    "qty": 4,
                    "rejQty": 0,
                    "toStock": 4,
                }],
            })
            tracker.record("grns", (grn_res.get("note") or {}).get("purchId"))

            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            page.fill("#erp-reg-query", po_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=po_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)

            trigger_action(page, "po", "po-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            msg = dismiss_info_if_open(page, timeout_ms=1000) or ""
            assert msg, "Deleting PO with GRN must be blocked with explanation"
            # Verify PO still exists
            check_po = api_get_json(page, f"/api/po?id={po['id']}")
            assert check_po.get("note") is not None
            verify_screen_layout_hygiene(page, mon, "T2-PO-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 6: GRN (#grn) (5 tests)
# ---------------------------------------------------------------------------

def t2_grn_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-GRN-01: Missing Vendor / DC No. / Store blocked."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
        page.locator("#grn .erp-wiz-mode-toggle").click()
        page.click("#grn-btn-save")
        page.wait_for_timeout(120)
        assert page.locator("#erp-post-save-modal").is_hidden()
        page.locator("#grn .erp-wiz-mode-toggle").click()
        verify_screen_layout_hygiene(page, mon, "T2-GRN-01")


def t2_grn_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-GRN-02: Missing PO when vendor has open POs blocked."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("GRNREQPO", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", unique_doc_no("GRN2DC", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            page.click("#grn-btn-add-line")
            ui_pick_grn_item(page, 0, MASTER_DATA["item1_code"])
            page.locator("#grn-items-body tr").first.locator("input[type='number']").nth(1).fill("2")
            wizard_next(page, "grn")
            page.click("#grn-btn-save")
            page.wait_for_timeout(150)
            assert page.locator("#erp-post-save-modal").is_hidden(), "GRN save without PO must be blocked when open POs exist"
            verify_screen_layout_hygiene(page, mon, "T2-GRN-02")
        finally:
            tracker.cleanup(page)


def t2_grn_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-GRN-03: Duplicate supplier dcNo per vendor rejected."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("GRNDUPPO", run_id, 1)
            api_create_po(page, tracker, po_no, qty=10, rate=100)
            m = resolve_master_context(page)
            dup_dc = unique_doc_no("DUPDC", run_id, 1)
            g1 = api_post_json(page, "/api/grn/save", {
                "purchId": 0, "vendorCode": m["vendorCode"], "costCntrId": m["costCntrId"],
                "dcNo": dup_dc, "dcDate": "2026-06-01", "poNo": po_no, "poDate": "2026-06-01",
                "storeId": m["store1Id"],
                "lines": [{"itemId": m["item1Id"], "catCode": 1, "dnQty": 3, "qty": 3, "rejQty": 0, "toStock": 3}],
            })
            tracker.record("grns", (g1.get("note") or {}).get("purchId"))

            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", dup_dc)
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            wizard_next(page, "grn")
            page.click("#grn-btn-save")
            page.wait_for_timeout(300)
            assert page.locator("#erp-post-save-modal").is_hidden(), "Duplicate vendor dcNo must not open Post-Save modal"
            verify_screen_layout_hygiene(page, mon, "T2-GRN-03")
        finally:
            tracker.cleanup(page)


def t2_grn_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-GRN-04: Qty Recd. = 0 blocked on Step 2->3."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("GRN0PO", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", unique_doc_no("G0DC", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            recd = page.locator("#grn-items-body tr").first.locator("input[type='number']").nth(1)
            recd.fill("0")
            recd.dispatch_event("input")
            wizard_next(page, "grn")
            assert_wizard_step(page, "grn", 1)
            verify_screen_layout_hygiene(page, mon, "T2-GRN-04")
        finally:
            tracker.cleanup(page)


def t2_grn_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-GRN-05: Locked GRN (scnpurchid > 0) renders visible inline lock banner & disables Modify/Delete."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            m = resolve_master_context(page)
            po_no = unique_doc_no("GRNLKPO", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100, ctx=m)
            g_res = api_post_json(page, "/api/grn/save", {
                "purchId": 0, "vendorCode": m["vendorCode"], "costCntrId": m["costCntrId"],
                "dcNo": unique_doc_no("LKDC", run_id, 1), "dcDate": "2026-06-01",
                "poNo": po_no, "poDate": "2026-06-01", "storeId": m["store1Id"],
                "lines": [{"itemId": m["item1Id"], "catCode": 1, "dnQty": 5, "qty": 5, "rejQty": 0, "toStock": 5}],
            })
            purch_id = (g_res.get("note") or {}).get("purchId")
            tracker.record("grns", purch_id)
            scn_res = api_post_json(page, "/api/scnpurch/save", {
                "scnPurchId": 0, "scnPurchDate": "2026-06-01", "purchId": purch_id,
                "sourceStoreId": m["store1Id"], "destStoreId": m["store2Id"],
                "costCntrId": m["costCntrId"], "preparedBy": "E2E", "remarks": "Lock Test",
                "lines": [{"slno": 1, "itemId": m["item1Id"], "qtyRecd": 5, "qtyAccp": 5, "qtyRej": 0, "qtyToStock": 5, "remarks": ""}],
            })
            tracker.record("scnpurchs", (scn_res.get("note") or {}).get("scnPurchId"))

            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            open_browse_drawer(page, "grn")
            page.fill("#erp-reg-query", str(purch_id))
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=str(purch_id)).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(350)

            banner = page.locator("#grn-lock-banner")
            assert banner.is_visible(), "#grn-lock-banner must be visible on SCN-locked GRN"
            assert page.locator("#grn-btn-modify").is_disabled()
            assert page.locator("#grn-btn-delete").is_disabled()
            verify_screen_layout_hygiene(page, mon, "T2-GRN-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 7: Quotation (#quote) (5 tests)
# ---------------------------------------------------------------------------

def t2_quote_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-QUOTE-01: Missing Customer / Quote No. / lines blocked."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
        wizard_next(page, "quote")
        assert_wizard_step(page, "quote", 0)
        verify_screen_layout_hygiene(page, mon, "T2-QUOTE-01")


def t2_quote_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-QUOTE-02: Unknown item or MOQ = 0 or Rate = 0 blocked."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
        select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
        wizard_next(page, "quote")
        page.locator("#quote-grid-body tr").first.locator("[data-field='code'], input").first.fill("UNKNOWN-PART-999")
        wizard_next(page, "quote")
        page.click("#quote-btn-save")
        page.wait_for_timeout(150)
        assert page.locator("#erp-post-save-modal").is_hidden()
        verify_screen_layout_hygiene(page, mon, "T2-QUOTE-02")


def t2_quote_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-QUOTE-03: Duplicate quoteNo in FY rejected."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            q_no = unique_doc_no("QTDUP", run_id, 1)
            api_create_quote(page, tracker, q_no)
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
            page.fill("#quote-no", q_no)
            wizard_next(page, "quote")
            ui_pick_quote_item(page, 0, MASTER_DATA["item1_code"])
            page.locator("#quote-grid-body tr").first.locator("[data-field='moq']").fill("2")
            page.locator("#quote-grid-body tr").first.locator("[data-field='rate']").fill("100")
            wizard_next(page, "quote")
            page.click("#quote-btn-save")
            page.wait_for_timeout(300)
            assert page.locator("#erp-post-save-modal").is_hidden()
            verify_screen_layout_hygiene(page, mon, "T2-QUOTE-03")
        finally:
            tracker.cleanup(page)


def t2_quote_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-QUOTE-04: Printer on unsaved quote shows friendly guard (no TypeError)."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
        select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
        wizard_go_step(page, "quote", 2)
        trigger_action(page, "quote", "quote-btn-print")
        dismiss_info_if_open(page, timeout_ms=500)
        mon.assert_clean("T2-QUOTE-04")


def t2_quote_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-QUOTE-05: Empty/missing Find search guard."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
        page.evaluate(
            """() => {
                const btn = document.getElementById('quote-btn-find');
                if (btn) { btn.disabled = false; btn.click(); }
            }"""
        )
        dismiss_info_if_open(page, timeout_ms=500)
        mon.assert_clean("T2-QUOTE-05")


# ---------------------------------------------------------------------------
# Area 8: Delivery Challan (#dc) (5 tests)
# ---------------------------------------------------------------------------

def t2_dc_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-DC-01: Missing Cost Center / Store / required Customer PO blocked."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmDC", "dc")
        select_option_matching(page, "#dc-cust", MASTER_DATA["cust_intra_name"])
        page.select_option("#dc-cost", "")
        wizard_next(page, "dc")
        page.locator("#dc-grid-body tr").first.locator("[data-field='code']").fill(MASTER_DATA["item1_code"])
        page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("1")
        wizard_next(page, "dc")
        page.click("#dc-btn-save")
        page.wait_for_timeout(150)
        assert page.locator("#erp-post-save-modal").is_hidden()
        verify_screen_layout_hygiene(page, mon, "T2-DC-01")


def t2_dc_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-DC-02: Excessive qty > poBalQty on standard Customer PO blocked."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            mpo_no = unique_doc_no("DCMAXPO", run_id, 1)
            api_create_mfgpo(page, tracker, mpo_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            select_option_matching(page, "#dc-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            select_option_matching(page, "#dc-po-no", mpo_no)
            page.wait_for_timeout(250)
            page.fill("#dc-no", unique_doc_no("DCMAX", run_id, 1))
            wizard_next(page, "dc")
            page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("99")
            wizard_next(page, "dc")
            page.click("#dc-btn-save")
            page.wait_for_timeout(200)
            assert page.locator("#erp-post-save-modal").is_hidden()
            verify_screen_layout_hygiene(page, mon, "T2-DC-02")
        finally:
            tracker.cleanup(page)


def t2_dc_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-DC-03: qty <= 0 or non-numeric rejected."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmDC", "dc")
        select_option_matching(page, "#dc-cust", MASTER_DATA["cust_intra_name"])
        wizard_next(page, "dc")
        page.locator("#dc-grid-body tr").first.locator("[data-field='code']").fill(MASTER_DATA["item1_code"])
        page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("0")
        wizard_next(page, "dc")
        assert_wizard_step(page, "dc", 1)
        verify_screen_layout_hygiene(page, mon, "T2-DC-03")


def t2_dc_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-DC-04: Duplicate dcNo in FY rejected."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCDUP", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=2)
            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            select_option_matching(page, "#dc-cust", MASTER_DATA["cust_inter_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            page.fill("#dc-no", dc_no)
            wizard_next(page, "dc")
            code_inp = page.locator("#dc-grid-body tr").first.locator("[data-field='code']")
            code_inp.fill(MASTER_DATA["item1_code"])
            code_inp.dispatch_event("change")
            page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("2")
            wizard_next(page, "dc")
            page.click("#dc-btn-save")
            page.wait_for_timeout(300)
            assert page.locator("#erp-post-save-modal").is_hidden()
            verify_screen_layout_hygiene(page, mon, "T2-DC-04")
        finally:
            tracker.cleanup(page)


def t2_dc_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-DC-05: Unsaved compliance triggers guarded & Open PO allows dispatch without poBalQty cap."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            mpo_no = unique_doc_no("OPENMPO", run_id, 1)
            api_create_mfgpo(page, tracker, mpo_no, qty=1, rate=100, is_open=True)
            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            select_option_matching(page, "#dc-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            select_option_matching(page, "#dc-po-no", mpo_no)
            page.wait_for_timeout(250)
            assert "Open PO" in page.locator("#dc-lbl-open-po").inner_text()
            dc_no = unique_doc_no("DCOPEN", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_next(page, "dc")
            page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("5")
            wizard_next(page, "dc")
            # Unsaved compliance guard
            trigger_action(page, "dc", "dc-btn-eway")
            dismiss_info_if_open(page, timeout_ms=500)
            assert page.locator("#gst-portal-modal").is_hidden()

            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            click_post_save_button(page, "erp-ps-stay")
            dcb = api_get_json(page, f"/api/dc?dcNo={dc_no}")
            tracker.record("dcs", (dcb.get("note") or {}).get("id"))
            verify_screen_layout_hygiene(page, mon, "T2-DC-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 9: Sales Invoice (#invoice-mfg) (5 tests)
# ---------------------------------------------------------------------------

def t2_inv_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-INV-01: 0 DCs checked blocked on Step 1->2 & Save."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
        select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
        page.wait_for_timeout(200)
        wizard_next(page, "invoice-mfg")
        assert_wizard_step(page, "invoice-mfg", 0)
        verify_screen_layout_hygiene(page, mon, "T2-INV-01")


def t2_inv_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-INV-02: totVal <= 0 rejected."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCZERO", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=2)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            wizard_next(page, "invoice-mfg")
            page.locator("#invmfg-grid-body .invmfg-line-rate").first.fill("0")
            page.locator("#invmfg-grid-body .invmfg-line-rate").first.dispatch_event("input")
            wizard_next(page, "invoice-mfg")
            page.click("#invmfg-btn-save")
            page.wait_for_timeout(150)
            assert page.locator("#erp-post-save-modal").is_hidden()
            verify_screen_layout_hygiene(page, mon, "T2-INV-02")
        finally:
            tracker.cleanup(page)


def t2_inv_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-INV-03: Duplicate invNo across Mfg & Labour invoices rejected."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc1 = unique_doc_no("DCID1", run_id, 1)
            dc2 = unique_doc_no("DCID2", run_id, 2)
            api_create_dc(page, tracker, dc1, qty=2)
            api_create_dc(page, tracker, dc2, qty=2)
            inv_no = unique_doc_no("INVDUP", run_id, 1)

            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc1)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")

            trigger_action(page, "invoice-mfg", "invmfg-btn-new")
            page.wait_for_timeout(250)
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc2)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            page.click("#invmfg-btn-save")
            page.wait_for_timeout(300)
            assert page.locator("#erp-post-save-modal").is_hidden()
            verify_screen_layout_hygiene(page, mon, "T2-INV-03")
        finally:
            tracker.cleanup(page)


def t2_inv_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-INV-04: Delete blocked when totval <> balance (cash flow/debit recorded)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCDBLK", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=3)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            inv_no = unique_doc_no("INVBLK", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")

            api_post_json(page, "/api/invoice-mfg/debit-note", {"invNo": inv_no, "debit": 10, "tds": 0, "remark": "Lock"})
            tracker.record("debit_invoices", inv_no)

            trigger_action(page, "invoice-mfg", "invmfg-btn-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            check = api_get_json(page, f"/api/invoice-mfg?invNo={inv_no}")
            assert check.get("note") is not None, "Invoice with debit note must remain undeleted"
            verify_screen_layout_hygiene(page, mon, "T2-INV-04")
        finally:
            tracker.cleanup(page)


def t2_inv_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-INV-05: EOU D-3 without ARE No & negative/excess Debit Note blocked."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, dialogs):
        try:
            dc_no = unique_doc_no("DCEOU", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=3)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            inv_no = unique_doc_no("INVEOU", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")

            inv_before = api_get_json(page, f"/api/invoice-mfg?invNo={inv_no}")
            note_before = inv_before.get("note") or {}

            # 1. EOU D-3 without ARE No must fail validation and NOT persist
            trigger_action(page, "invoice-mfg", "invmfg-btn-eou")
            page.locator("#invmfg-eou-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.fill("#invmfg-eou-are-no", "")
            page.fill("#invmfg-eou-d3-no", "D3-ONLY")
            page.evaluate("() => { const c = document.getElementById('smart-toast-container'); if (c) c.innerHTML = ''; }")
            dialogs.reset()
            page.click("#invmfg-eou-btn-save")
            page.wait_for_timeout(200)
            eou_msgs = collect_validation_messages(page, dialogs)
            assert any(
                "are" in m.lower() or "cannot" in m.lower() or "required" in m.lower() or "d3" in m.lower()
                for m in eou_msgs
            ), f"Expected validation message for EOU D-3 without ARE No, got {eou_msgs!r}"
            dismiss_info_if_open(page, timeout_ms=400)
            assert page.locator("#invmfg-eou-modal:not([hidden])").is_visible(), (
                "EOU modal must stay open when ARE No validation fails"
            )
            page.click("#invmfg-eou-btn-close")
            page.locator("#invmfg-eou-modal").wait_for(state="hidden", timeout=4000)

            inv_after_eou = api_get_json(page, f"/api/invoice-mfg?invNo={inv_no}")
            note_after_eou = inv_after_eou.get("note") or {}
            assert not note_after_eou.get("d3SalesNo"), (
                f"Invalid EOU D-3 without ARE No must not persist, got {note_after_eou.get('d3SalesNo')!r}"
            )
            assert not note_after_eou.get("areNo"), (
                f"ARE No must remain empty after rejected EOU save, got {note_after_eou.get('areNo')!r}"
            )

            # 2. Negative Debit Note (-50) must fail validation and NOT mutate invoice
            wizard_go_step(page, "invoice-mfg", 0)
            opt = page.locator("#invoice-mfg details.erp-optional-group")
            if opt.count() > 0:
                opt.first.locator("summary").click()
            page.click("#invmfg-btn-debit")
            page.locator("#invmfg-debit-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.fill("#invmfg-db-amt", "-50")
            page.evaluate("() => { const c = document.getElementById('smart-toast-container'); if (c) c.innerHTML = ''; }")
            dialogs.reset()
            page.click("#invmfg-db-btn-save")
            page.wait_for_timeout(200)
            db_msgs = collect_validation_messages(page, dialogs)
            assert any(
                "negative" in m.lower() or "cannot" in m.lower() or "invalid" in m.lower() or "error" in m.lower()
                for m in db_msgs
            ), f"Expected validation message for negative Debit Note -50, got {db_msgs!r}"
            dismiss_info_if_open(page, timeout_ms=400)
            assert page.locator("#invmfg-debit-modal:not([hidden])").is_visible(), (
                "Debit Note modal must stay open when negative amount validation fails"
            )
            page.click("#invmfg-db-btn-close")
            page.locator("#invmfg-debit-modal").wait_for(state="hidden", timeout=4000)

            inv_after_db = api_get_json(page, f"/api/invoice-mfg?invNo={inv_no}")
            note_after_db = inv_after_db.get("note") or {}
            assert float(note_after_db.get("debitAmt") or 0) == 0.0, (
                f"Negative debit must not persist, got debitAmt={note_after_db.get('debitAmt')!r}"
            )
            assert float(note_after_db.get("debit") or 0) == 0.0, (
                f"Negative debit must not persist, got debit={note_after_db.get('debit')!r}"
            )
            assert abs(float(note_after_db.get("balance") or 0) - float(note_before.get("balance") or 0)) < 0.01, (
                f"Invoice balance must not mutate on rejected negative debit: {note_before.get('balance')} -> {note_after_db.get('balance')}"
            )
            verify_screen_layout_hygiene(page, mon, "T2-INV-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 10: Browse Records Drawer (5 tests)
# ---------------------------------------------------------------------------

def t2_brw_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-BRW-01: Empty/SQL-special searches (%, ', /) return 0 HTTP 500s."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        open_browse_drawer(page, "po")
        for q in ("", "%", "'", "/"):
            page.fill("#erp-reg-query", q)
            page.wait_for_timeout(280)
        mon.assert_clean("T2-BRW-01")


def t2_brw_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-BRW-02: Cross-FY non-printable doc safety (never fails silently in active FY)."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "sales", "frmMfgPO", "mfgpo")
        sentinel_rem = f"CROSSFY-SAFE-{run_id}"
        page.fill("#mfgpo-rem", sentinel_rem)
        initial_no = page.locator("#mfgpo-no").input_value()

        open_browse_drawer(page, "mfgpo")
        page.select_option("#erp-reg-year", "ALL")
        page.wait_for_timeout(300)

        past_row = page.locator("#erp-reg-tbody tr", has_text="E2E-PAST-MPO-01").first
        past_row.wait_for(state="visible", timeout=5000)
        open_btn = past_row.locator("button:has-text('Open')")
        if open_btn.count() > 0:
            assert open_btn.first.is_disabled(), "Active-FY Open action must be disabled on past-FY mfgpo row"
        print_btns = past_row.locator(
            "button.erp-reg-print-btn, button:has-text('View / Print'), button:has-text('Print')"
        )
        assert print_btns.count() == 0, "Non-printable mfgpo must not render active Print button"

        # Clicking past-FY non-printable row must be safely guarded (never fire active-FY findAction)
        past_row.click()
        page.wait_for_timeout(250)
        assert page.locator("#mfgpo-rem").input_value() == sentinel_rem, (
            "Past-FY non-printable row click must not trigger active-FY findAction() or overwrite active form"
        )
        assert page.locator("#mfgpo-no").input_value() == initial_no, (
            "Past-FY non-printable row click must not mutate #mfgpo-no"
        )
        if page.locator("#erp-doc-register-drawer").is_visible():
            page.keyboard.press("Escape")
            page.locator("#erp-doc-register-drawer").wait_for(state="hidden", timeout=4000)
        verify_screen_layout_hygiene(page, mon, "T2-BRW-02")


def t2_brw_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-BRW-03: Esc/backdrop closes only drawer, leaving underlying form open."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        open_browse_drawer(page, "enq")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        assert page.locator("#erp-doc-register-drawer").is_hidden()
        assert page.locator("#enq").is_visible()
        verify_screen_layout_hygiene(page, mon, "T2-BRW-03")


def t2_brw_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-BRW-04: Combined Status + Search + Sort."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("BRW4", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            chips = page.locator("#erp-doc-register-drawer .erp-reg-chips button")
            if chips.count() > 1:
                chips.nth(1).click()
            page.fill("#erp-reg-query", po_no)
            page.wait_for_timeout(300)
            page.locator("#erp-doc-register-drawer thead th", has_text="Doc No.").first.click()
            page.wait_for_timeout(120)
            assert po_no in page.locator("#erp-reg-tbody").inner_text()
            verify_screen_layout_hygiene(page, mon, "T2-BRW-04")
        finally:
            tracker.cleanup(page)


def t2_brw_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-BRW-05: Rapid typing debounce race produces consistent results with zero 500s."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        open_browse_drawer(page, "po")
        q = page.locator("#erp-reg-query")
        for txt in ("E", "E2", "E2E", "E2E-", "NONEXISTENT_XYZ"):
            q.fill(txt)
            page.wait_for_timeout(40)
        page.wait_for_timeout(350)
        assert "No matching" in page.locator("#erp-reg-tbody").inner_text() or page.locator("#erp-reg-tbody tr").count() >= 1
        mon.assert_clean("T2-BRW-05")


# ---------------------------------------------------------------------------
# Area 11: Post-Save Modal (5 tests)
# ---------------------------------------------------------------------------

def t2_psv_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PSV-01: Print & Continue when Print Preview is immediately closed via Esc advances cleanly."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PSV21", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no)
            click_post_save_button(page, "erp-ps-print-continue")
            page.locator("#print-preview-modal:not([hidden])").wait_for(state="visible", timeout=8000)
            page.keyboard.press("Escape")
            page.wait_for_selector("#po:not([hidden])", timeout=8000)
            verify_screen_layout_hygiene(page, mon, "T2-PSV-01")
        finally:
            tracker.cleanup(page)


def t2_psv_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PSV-02: Esc dismisses Post-Save without closing form."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PSV22", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no)
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            assert page.locator("#erp-post-save-modal").is_hidden()
            assert page.locator("#enq").is_visible()
            verify_screen_layout_hygiene(page, mon, "T2-PSV-02")
        finally:
            tracker.cleanup(page)


def t2_psv_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PSV-03: Server { error } response does NOT trigger Post-Save modal."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dup_no = unique_doc_no("PSV23", run_id, 1)
            api_create_enq(page, tracker, dup_no)
            open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
            select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
            page.fill("#enq-no", dup_no)
            wizard_next(page, "enq")
            pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
            page.fill("#enq-grid input[data-moq='0']", "5")
            page.fill("#enq-grid input[data-rate='0']", "100")
            wizard_next(page, "enq")
            page.click("#enq-save")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=1000)
            page.wait_for_timeout(300)
            assert page.locator("#erp-post-save-modal").is_hidden()
            verify_screen_layout_hygiene(page, mon, "T2-PSV-03")
        finally:
            tracker.cleanup(page)


def t2_psv_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PSV-04: Double-click Save de-duplication (single record & single modal)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
            select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
            doc_no = unique_doc_no("PSV24", run_id, 1)
            page.fill("#enq-no", doc_no)
            wizard_next(page, "enq")
            pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
            page.fill("#enq-grid input[data-moq='0']", "5")
            page.fill("#enq-grid input[data-rate='0']", "100")
            wizard_next(page, "enq")
            page.dblclick("#enq-save")
            confirm_ask_if_open(page, accept=True, timeout_ms=1000)
            dismiss_info_if_open(page, timeout_ms=800)
            page.locator("#erp-post-save-modal:not([hidden])").wait_for(state="visible", timeout=8000)
            tracker.record("enqs", (api_get_json(page, f"/api/enquiry?no={doc_no}").get("note") or {}).get("id"))
            assert page.locator("#erp-post-save-modal").count() == 1
            verify_screen_layout_hygiene(page, mon, "T2-PSV-04")
        finally:
            tracker.cleanup(page)


def t2_psv_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T2-PSV-05: Source screen close* cleanup on Continue."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PSV25", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no)
            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#po:not([hidden])", timeout=8000)
            assert page.locator("#enq").is_hidden(), "Source #enq must be closed via closeEnq() on Continue"
            verify_screen_layout_hygiene(page, mon, "T2-PSV-05")
        finally:
            tracker.cleanup(page)


TIER2_TESTS: list[dict[str, object]] = [
    # Area 1 (5)
    {"id": "T2-NAV-01", "tier": 2, "area": "Navigation Shell & Cockpit", "title": "RBAC-restricted user menu denial", "fn": t2_nav_01},
    {"id": "T2-NAV-02", "tier": 2, "area": "Navigation Shell & Cockpit", "title": "Ctrl+K empty search & ArrowUp wrap", "fn": t2_nav_02},
    {"id": "T2-NAV-03", "tier": 2, "area": "Navigation Shell & Cockpit", "title": "Dirty tab close cancellation keeps unsaved form intact", "fn": t2_nav_03},
    {"id": "T2-NAV-04", "tier": 2, "area": "Navigation Shell & Cockpit", "title": "Rapid 5-tab + Cockpit switching without listener leaks", "fn": t2_nav_04},
    {"id": "T2-NAV-05", "tier": 2, "area": "Navigation Shell & Cockpit", "title": "401 expired session graceful handling", "fn": t2_nav_05},
    # Area 2 (5)
    {"id": "T2-RSP-01", "tier": 2, "area": "Responsive Shell", "title": "768x1024 drawer Esc/backdrop dismiss without closing form", "fn": t2_rsp_01},
    {"id": "T2-RSP-02", "tier": 2, "area": "Responsive Shell", "title": "768x1024 Browse drawer with 60+ char party names", "fn": t2_rsp_02},
    {"id": "T2-RSP-03", "tier": 2, "area": "Responsive Shell", "title": "768x1024 Post-Save & Print modals reachability", "fn": t2_rsp_03},
    {"id": "T2-RSP-04", "tier": 2, "area": "Responsive Shell", "title": "Dynamic 1280x800 <-> 768x1024 resize mid-edit preserving values", "fn": t2_rsp_04},
    {"id": "T2-RSP-05", "tier": 2, "area": "Responsive Shell", "title": "<640px (390x844) Invoice vertical stacking without overflow", "fn": t2_rsp_05},
    # Area 3 (5)
    {"id": "T2-WIZ-01", "tier": 2, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Step 1->2 blocked on empty Party", "fn": t2_wiz_01},
    {"id": "T2-WIZ-02", "tier": 2, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Step 1->2 blocked on 0 DCs checked in #invoice-mfg", "fn": t2_wiz_02},
    {"id": "T2-WIZ-03", "tier": 2, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Step 2->3 blocked on empty/Qty<=0 grid", "fn": t2_wiz_03},
    {"id": "T2-WIZ-04", "tier": 2, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Jumping Step 1->3 lands & alerts on Step 2", "fn": t2_wiz_04},
    {"id": "T2-WIZ-05", "tier": 2, "area": "Shared 3-Step Wizard & Label Clarity", "title": "All Steps View enforces identical required-field validation", "fn": t2_wiz_05},
    # Area 4 (5)
    {"id": "T2-ENQ-01", "tier": 2, "area": "Workflow 1: Purchase Enquiry", "title": "Missing Vendor/Enquiry No. blocked", "fn": t2_enq_01},
    {"id": "T2-ENQ-02", "tier": 2, "area": "Workflow 1: Purchase Enquiry", "title": "Unknown Item Code or MOQ = 0 rejected", "fn": t2_enq_02},
    {"id": "T2-ENQ-03", "tier": 2, "area": "Workflow 1: Purchase Enquiry", "title": "Duplicate enq_no in FY rejected", "fn": t2_enq_03},
    {"id": "T2-ENQ-04", "tier": 2, "area": "Workflow 1: Purchase Enquiry", "title": "Deleting only remaining row resets cleanly to 1 empty row", "fn": t2_enq_04},
    {"id": "T2-ENQ-05", "tier": 2, "area": "Workflow 1: Purchase Enquiry", "title": "Non-numeric rejection & large 2-decimal values", "fn": t2_enq_05},
    # Area 5 (5)
    {"id": "T2-PO-01", "tier": 2, "area": "Workflow 2: Purchase Order", "title": "Missing required Cost Center or Currency blocked", "fn": t2_po_01},
    {"id": "T2-PO-02", "tier": 2, "area": "Workflow 2: Purchase Order", "title": "Duplicate Part No. across rows rejected", "fn": t2_po_02},
    {"id": "T2-PO-03", "tier": 2, "area": "Workflow 2: Purchase Order", "title": "Qty <= 0 on non-Scheduled PO blocked", "fn": t2_po_03},
    {"id": "T2-PO-04", "tier": 2, "area": "Workflow 2: Purchase Order", "title": "Duplicate pono in FY rejected", "fn": t2_po_04},
    {"id": "T2-PO-05", "tier": 2, "area": "Workflow 2: Purchase Order", "title": "Locked PO protection after GRN receipt", "fn": t2_po_05},
    # Area 6 (5)
    {"id": "T2-GRN-01", "tier": 2, "area": "Workflow 3: Goods Received Note", "title": "Missing Vendor/DC No./Store blocked", "fn": t2_grn_01},
    {"id": "T2-GRN-02", "tier": 2, "area": "Workflow 3: Goods Received Note", "title": "Missing PO when vendor has open POs blocked", "fn": t2_grn_02},
    {"id": "T2-GRN-03", "tier": 2, "area": "Workflow 3: Goods Received Note", "title": "Duplicate supplier dcNo per vendor rejected", "fn": t2_grn_03},
    {"id": "T2-GRN-04", "tier": 2, "area": "Workflow 3: Goods Received Note", "title": "Qty Recd. = 0 blocked on Step 2->3", "fn": t2_grn_04},
    {"id": "T2-GRN-05", "tier": 2, "area": "Workflow 3: Goods Received Note", "title": "Locked GRN (scnpurchid>0) shows inline lock banner & disables Modify/Delete", "fn": t2_grn_05},
    # Area 7 (5)
    {"id": "T2-QUOTE-01", "tier": 2, "area": "Workflow 4: Quotation", "title": "Missing Customer/Quote No./lines blocked", "fn": t2_quote_01},
    {"id": "T2-QUOTE-02", "tier": 2, "area": "Workflow 4: Quotation", "title": "Unknown item or MOQ = 0 or Rate = 0 blocked", "fn": t2_quote_02},
    {"id": "T2-QUOTE-03", "tier": 2, "area": "Workflow 4: Quotation", "title": "Duplicate quoteNo in FY rejected", "fn": t2_quote_03},
    {"id": "T2-QUOTE-04", "tier": 2, "area": "Workflow 4: Quotation", "title": "Printer on unsaved quote shows friendly guard", "fn": t2_quote_04},
    {"id": "T2-QUOTE-05", "tier": 2, "area": "Workflow 4: Quotation", "title": "Empty/missing Find search guard", "fn": t2_quote_05},
    # Area 8 (5)
    {"id": "T2-DC-01", "tier": 2, "area": "Workflow 5: Delivery Challan", "title": "Missing Cost Center/Store/required Customer PO blocked", "fn": t2_dc_01},
    {"id": "T2-DC-02", "tier": 2, "area": "Workflow 5: Delivery Challan", "title": "Excessive qty > poBalQty on standard Customer PO blocked", "fn": t2_dc_02},
    {"id": "T2-DC-03", "tier": 2, "area": "Workflow 5: Delivery Challan", "title": "qty <= 0 or non-numeric rejected", "fn": t2_dc_03},
    {"id": "T2-DC-04", "tier": 2, "area": "Workflow 5: Delivery Challan", "title": "Duplicate dcNo in FY rejected", "fn": t2_dc_04},
    {"id": "T2-DC-05", "tier": 2, "area": "Workflow 5: Delivery Challan", "title": "Unsaved compliance triggers guarded & Open PO bypasses poBalQty", "fn": t2_dc_05},
    # Area 9 (5)
    {"id": "T2-INV-01", "tier": 2, "area": "Workflow 6: Sales Invoice", "title": "0 DCs checked blocked on Step 1->2 & Save", "fn": t2_inv_01},
    {"id": "T2-INV-02", "tier": 2, "area": "Workflow 6: Sales Invoice", "title": "totVal <= 0 rejected", "fn": t2_inv_02},
    {"id": "T2-INV-03", "tier": 2, "area": "Workflow 6: Sales Invoice", "title": "Duplicate invNo across Mfg & Labour invoices rejected", "fn": t2_inv_03},
    {"id": "T2-INV-04", "tier": 2, "area": "Workflow 6: Sales Invoice", "title": "Delete blocked when totval <> balance (debit/cash flow recorded)", "fn": t2_inv_04},
    {"id": "T2-INV-05", "tier": 2, "area": "Workflow 6: Sales Invoice", "title": "EOU D-3 without ARE No & negative/excess Debit Note blocked", "fn": t2_inv_05},
    # Area 10 (5)
    {"id": "T2-BRW-01", "tier": 2, "area": "Browse Records Drawer", "title": "Empty/SQL-special searches (%, ', /) return 0 HTTP 500s", "fn": t2_brw_01},
    {"id": "T2-BRW-02", "tier": 2, "area": "Browse Records Drawer", "title": "Cross-FY non-printable doc safety", "fn": t2_brw_02},
    {"id": "T2-BRW-03", "tier": 2, "area": "Browse Records Drawer", "title": "Esc/backdrop closes only drawer without closing underlying form", "fn": t2_brw_03},
    {"id": "T2-BRW-04", "tier": 2, "area": "Browse Records Drawer", "title": "Combined Status + Search + Sort", "fn": t2_brw_04},
    {"id": "T2-BRW-05", "tier": 2, "area": "Browse Records Drawer", "title": "Rapid typing debounce race", "fn": t2_brw_05},
    # Area 11 (5)
    {"id": "T2-PSV-01", "tier": 2, "area": "Post-Save Modal & Carry-Forward", "title": "Print & Continue when Print Preview immediately closed via Esc", "fn": t2_psv_01},
    {"id": "T2-PSV-02", "tier": 2, "area": "Post-Save Modal & Carry-Forward", "title": "Esc dismisses Post-Save without closing form", "fn": t2_psv_02},
    {"id": "T2-PSV-03", "tier": 2, "area": "Post-Save Modal & Carry-Forward", "title": "Server { error } response does NOT trigger Post-Save modal", "fn": t2_psv_03},
    {"id": "T2-PSV-04", "tier": 2, "area": "Post-Save Modal & Carry-Forward", "title": "Double-click Save de-duplication", "fn": t2_psv_04},
    {"id": "T2-PSV-05", "tier": 2, "area": "Post-Save Modal & Carry-Forward", "title": "Source screen close* cleanup on Continue", "fn": t2_psv_05},
]
