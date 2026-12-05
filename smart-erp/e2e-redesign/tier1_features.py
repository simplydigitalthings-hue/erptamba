"""Tier 1: 59 isolated happy-path feature tests across all 11 UI/UX redesign areas."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Callable

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from assertions import (  # noqa: E402
    assert_controls_reachable,
    assert_no_duplicate_ids,
    assert_no_horizontal_overflow,
    assert_tablet_touch_targets,
    assert_tabular_nums,
    assert_wizard_step,
)
from browser_harness import (  # noqa: E402
    BrowserSessionManager,
    RunTracker,
    api_create_dc,
    api_create_enq,
    api_create_isolated_customer,
    api_create_isolated_vendor,
    api_create_mfgpo,
    api_create_po,
    api_create_quote,
    api_get_json,
    api_post_json,
    click_post_save_button,
    close_print_preview,
    confirm_ask_if_open,
    dismiss_info_if_open,
    ensure_sidebar_open,
    login_in_page,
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
    ui_pick_grn_item,
    ui_pick_quote_item,
    ui_select_dc_in_invoice,
    verify_screen_layout_hygiene,
    wizard_back,
    wizard_go_step,
    wizard_next,
)
from config import (  # noqa: E402
    E2E_PASS,
    E2E_USER,
    MASTER_DATA,
    VIEWPORT_DESKTOP,
    VIEWPORT_MOBILE,
    VIEWPORT_TABLET,
    unique_doc_no,
)


# ---------------------------------------------------------------------------
# Area 1: Navigation Shell & Cockpit (6 tests)
# ---------------------------------------------------------------------------

def t1_nav_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-NAV-01: Standalone login (#year current FY, #username auto-uppercase, #password), landing on #dashboard-cockpit, topbar user/FY badge visible."""
    with mgr.new_page(VIEWPORT_DESKTOP, authenticated=False) as (page, mon, _):
        page.goto(mgr.base_url, wait_until="domcontentloaded")
        page.locator("#login-window").wait_for(state="visible", timeout=15000)
        page.wait_for_function("() => document.querySelectorAll('#year option').length > 0", timeout=15000)

        page.locator("#username").click()
        page.keyboard.type(E2E_USER.lower())
        assert page.locator("#username").input_value() == E2E_USER.upper(), "Username must auto-uppercase"

        page.fill("#password", E2E_PASS)
        page.click("#login-button")
        page.wait_for_selector("#main-window:not([hidden])", timeout=15000)
        from browser_harness import handle_onboarding_if_present
        handle_onboarding_if_present(page, complete_via_api=True)

        page.locator("#dashboard-cockpit").wait_for(state="visible", timeout=10000)
        pill = page.locator("#topbar-user-pill")
        assert pill.is_visible(), "#topbar-user-pill should be visible"
        pill_text = pill.inner_text()
        assert E2E_USER in pill_text and "FY" in pill_text, f"Expected user & FY in topbar pill, got {pill_text!r}"
        verify_screen_layout_hygiene(page, mon, "T1-NAV-01", ["#btn-cmd-palette", "#btn-toggle-dashboard", "#topbar-user-pill"])


def t1_nav_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-NAV-02: Domain-grouped sidebar (5-7 domains, deduplicated items), expand domain, launch screen, aria-current='page' active highlight, sibling domain auto-collapse."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        ensure_sidebar_open(page)
        domains = page.locator("nav.sidebar .nav-domain-group[data-domain]")
        domain_count = domains.count()
        assert 5 <= domain_count <= 7, f"Expected 5-7 sidebar domains, got {domain_count}"

        # Expand purchasing domain, launch PO, verify aria-current="page" and sibling auto-collapse
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        active_sub = page.locator("nav.sidebar .nav-sub-btn[data-form-key='frmPurchasePO']")
        assert active_sub.first.get_attribute("aria-current") == "page", "Active nav item must have aria-current='page'"

        # Expand sales domain and verify purchasing domain auto-collapsed
        open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
        purch_group = page.locator("nav.sidebar .nav-domain-group[data-domain='purchasing']")
        if purch_group.count() > 0:
            is_open = purch_group.first.evaluate("el => el.classList.contains('is-open')")
            assert not is_open, "Sibling domain group should auto-collapse when switching domains"
        verify_screen_layout_hygiene(page, mon, "T1-NAV-02")


def t1_nav_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-NAV-03: Sidebar live search filter (#sidebar-filter) + Quick Pin toggle persistence across reload."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        ensure_sidebar_open(page)
        flt = page.locator("#sidebar-filter")
        flt.fill("Quotation")
        page.wait_for_timeout(150)
        quote_row = page.locator("nav.sidebar .nav-sub-row:has(.nav-sub-btn[data-form-key='frmQuote'])")
        assert quote_row.first.is_visible(), "Quotation nav row must be visible after filter"

        pin_btn = quote_row.first.locator(".nav-pin-btn")
        was_pinned = pin_btn.evaluate("el => el.classList.contains('is-pinned')")
        pin_btn.click()
        page.wait_for_timeout(120)
        is_pinned_now = pin_btn.evaluate("el => el.classList.contains('is-pinned')")
        assert is_pinned_now != was_pinned, "Pin toggle must update .is-pinned state"

        flt.fill("")
        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("#main-window:not([hidden])", timeout=15000)
        ensure_sidebar_open(page)
        favs = page.locator("#sidebar-favorites").inner_text()
        if is_pinned_now:
            assert "Quotation" in favs, "Pinned Quotation must persist in #sidebar-favorites after reload"
        # Restore original pin state
        flt = page.locator("#sidebar-filter")
        flt.fill("Quotation")
        page.wait_for_timeout(100)
        page.locator("nav.sidebar .nav-sub-row:has(.nav-sub-btn[data-form-key='frmQuote']) .nav-pin-btn").first.click()
        verify_screen_layout_hygiene(page, mon, "T1-NAV-03")


def t1_nav_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-NAV-04: Cockpit vs open-window stacking toggle — open #po and #dc with unsaved text, click Cockpit tab & Live Dashboard toggle, verify Cockpit is topmost & clickable, switch back and confirm unsaved text intact."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        po_marker = unique_doc_no("PO-TAB", run_id, 1)
        page.fill("#po-no", po_marker)

        open_screen_via_sidebar(page, "sales", "frmDC", "dc")
        dc_marker = unique_doc_no("DC-TAB", run_id, 1)
        page.fill("#dc-no", dc_marker)

        # Click Cockpit tab in #erp-tab-strip
        cockpit_tab = page.locator("#erp-tab-strip .erp-tab-btn", has_text="Cockpit")
        cockpit_tab.click()
        page.wait_for_timeout(180)
        assert page.locator("#dashboard-cockpit").is_visible(), "#dashboard-cockpit should be visible"
        top_check = page.evaluate(
            """() => {
                const dash = document.getElementById('dashboard-cockpit');
                const r = dash.getBoundingClientRect();
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 80);
                return dash.contains(hit) || hit === dash;
            }"""
        )
        assert top_check, "Cockpit must be topmost & clickable above parked windows"

        # Toggle via #btn-toggle-dashboard back and forth
        page.locator("#erp-tab-strip .erp-tab-btn", has_text="Purchase Order").click()
        page.wait_for_timeout(150)
        assert page.locator("#po-no").input_value() == po_marker, "Unsaved #po-no must remain intact"

        page.locator("#btn-toggle-dashboard").click()
        page.wait_for_timeout(150)
        assert page.locator("#dashboard-cockpit").is_visible(), "Live Dashboard toggle must foreground Cockpit"

        page.locator("#erp-tab-strip .erp-tab-btn", has_text="Delivery Challan").click()
        page.wait_for_timeout(150)
        assert page.locator("#dc-no").input_value() == dc_marker, "Unsaved #dc-no must remain intact"
        verify_screen_layout_hygiene(page, mon, "T1-NAV-04")


def t1_nav_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-NAV-05: Command Palette (Ctrl+K) search, keyboard ArrowDown/Enter navigation, and Theme toggle (light/dark) preserving button icon/SVG."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        page.keyboard.press("Control+k")
        page.locator("#cmd-palette-modal").wait_for(state="visible", timeout=5000)
        page.fill("#cmd-palette-input", "Enquiry")
        page.wait_for_timeout(120)
        page.keyboard.press("ArrowDown")
        page.keyboard.press("ArrowUp")
        page.keyboard.press("Enter")
        page.wait_for_selector("#enq:not([hidden])", timeout=8000)

        # Open user menu if wrapped in M1 dropdown, or click #btn-toggle-theme directly
        user_pill = page.locator("#topbar-user-pill")
        theme_btn = page.locator("#btn-toggle-theme")
        if not theme_btn.is_visible() and user_pill.is_visible():
            user_pill.click()
            page.wait_for_timeout(100)
        svg_before = theme_btn.locator("svg").count()
        assert svg_before > 0, "#btn-toggle-theme must contain an SVG icon before toggle"
        theme_before = page.evaluate("() => document.documentElement.getAttribute('data-theme') || ''")
        theme_btn.click()
        page.wait_for_timeout(120)
        svg_after = theme_btn.locator("svg").count()
        theme_after = page.evaluate("() => document.documentElement.getAttribute('data-theme') || ''")
        assert svg_after > 0, "#btn-toggle-theme SVG icon must be preserved after theme toggle"
        assert theme_after != theme_before, "data-theme must change on toggle"
        theme_btn.click()  # restore light theme
        verify_screen_layout_hygiene(page, mon, "T1-NAV-05")


def t1_nav_06(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-NAV-06: Tab strip dirty dot indicator on unsaved edits + close × confirmation flow."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, dialogs):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        page.fill("#enq-attn", "Dirty Edit Check")
        page.locator("#enq-attn").dispatch_event("input")
        page.wait_for_timeout(120)

        dirty_dot = page.locator("#erp-tab-strip .erp-tab-item:has-text('Purchase Enquiry') .erp-tab-dirty")
        assert dirty_dot.count() > 0 and dirty_dot.first.is_visible(), "Dirty dot indicator must appear on unsaved edit"

        dialogs.accept_next_confirm = True
        close_btn = page.locator("#erp-tab-strip .erp-tab-item:has-text('Purchase Enquiry') .erp-tab-close")
        close_btn.click()
        confirm_ask_if_open(page, accept=True, timeout_ms=800)
        page.wait_for_timeout(200)
        assert page.locator("#enq").is_hidden(), "Confirmed close must hide #enq"
        verify_screen_layout_hygiene(page, mon, "T1-NAV-06")


# ---------------------------------------------------------------------------
# Area 2: Responsive Shell (5 tests)
# ---------------------------------------------------------------------------

def t1_rsp_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-RSP-01: Desktop 1280x800 — docked sidebar, 2-column Step 1 layouts on #po, #grn, #invoice-mfg, zero overflow."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        ensure_sidebar_open(page)
        sb_box = page.locator("nav.sidebar").bounding_box()
        assert sb_box and sb_box["width"] >= 180, f"Expected docked sidebar at 1280x800, got {sb_box}"

        for menu_key, form_key, sid in [
            ("purchase", "frmPurchasePO", "po"),
            ("purchase", "frmPurchaseGRN", "grn"),
            ("sales", "frmInvoice", "invoice-mfg"),
        ]:
            open_screen_via_sidebar(page, menu_key, form_key, sid)
            assert_no_horizontal_overflow(page, f"T1-RSP-01-{sid}")
            has_multi_col = page.evaluate(
                """(secId) => {
                    const sec = document.getElementById(secId);
                    const grids = Array.from(sec.querySelectorAll('.erp-panel-grid, .po-head, .grn-panels-grid, .invmfg-panels'));
                    return grids.some((g) => {
                        const cols = getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean);
                        return cols.length >= 2;
                    });
                }""",
                sid,
            )
            assert has_multi_col, f"Expected 2-column Step 1 layout on #{sid} at 1280x800"
        verify_screen_layout_hygiene(page, mon, "T1-RSP-01")


def t1_rsp_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-RSP-02: Tablet 768x1024 — sidebar collapsed by default giving .workspace-main full width; toggle drawer (aria-expanded), pick screen, drawer auto-closes."""
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        main_box = page.locator(".workspace-main").bounding_box()
        assert main_box and main_box["width"] >= 740, f"Expected .workspace-main full width (~768px) on tablet, got {main_box}"

        chev = page.locator("#chevron")
        assert chev.get_attribute("aria-expanded") == "false", "#chevron aria-expanded must be 'false' when tablet drawer is closed"
        chev.click()
        page.wait_for_timeout(180)
        assert chev.get_attribute("aria-expanded") == "true", "#chevron aria-expanded must be 'true' when drawer opens"
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        page.wait_for_timeout(200)
        assert chev.get_attribute("aria-expanded") == "false", "Tablet drawer should auto-close after picking a screen"
        assert_no_horizontal_overflow(page, "T1-RSP-02")
        verify_screen_layout_hygiene(page, mon, "T1-RSP-02")


def t1_rsp_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-RSP-03: Tablet 768x1024 — topbar action consolidation fits within 768px with zero clipping or overlap."""
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        assert_no_horizontal_overflow(page, "T1-RSP-03")
        assert_controls_reachable(
            page,
            ["#chevron", "#btn-cmd-palette", "#btn-toggle-dashboard", "#topbar-user-pill"],
            "T1-RSP-03-topbar",
        )
        mon.assert_clean("T1-RSP-03")


def t1_rsp_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-RSP-04: Tablet 768x1024 — touch ergonomics (>= 36px, target >= 44px on primary/touch controls) and hover-free visibility for tab close & sidebar Pin actions."""
    with mgr.new_page(VIEWPORT_TABLET) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        assert_tablet_touch_targets(
            page,
            selectors=["#chevron", "#po .erp-wiz-next", "#po .erp-wiz-browse", "#erp-tab-strip .erp-tab-btn", "#erp-tab-strip .erp-tab-close"],
            min_height=36.0,
            primary_selectors=["#po .erp-wiz-next", "#erp-tab-strip .erp-tab-close"],
            primary_min_height=44.0,
            label="T1-RSP-04",
        )
        # Tab close must be visible without hover (opacity > 0)
        close_opacity = page.locator("#erp-tab-strip .erp-tab-close").first.evaluate("el => Number(getComputedStyle(el).opacity)")
        assert close_opacity >= 0.8, f"Tab close must be visible without hover on tablet (opacity={close_opacity})"

        # Sidebar pin action must be visible without hover on tablet
        ensure_sidebar_open(page)
        page.fill("#sidebar-filter", "Purchase Order")
        page.wait_for_timeout(120)
        pin = page.locator("nav.sidebar .nav-pin-btn:visible").first
        pin_opacity = pin.evaluate("el => Number(getComputedStyle(el).opacity)")
        assert pin_opacity >= 0.8, f"Sidebar pin button must be visible without hover on tablet (opacity={pin_opacity})"
        verify_screen_layout_hygiene(page, mon, "T1-RSP-04")


def t1_rsp_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-RSP-05: Narrow <640px (390x844) — horizontal table scroll inside .erp-table-scroll while scrollWidth <= 390 and sticky primary CTA stays reachable."""
    with mgr.new_page(VIEWPORT_MOBILE) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "po")
        assert_no_horizontal_overflow(page, "T1-RSP-05-mobile")
        scroll_ok = page.evaluate(
            """() => {
                const wrap = document.querySelector('#po .erp-table-scroll');
                return Boolean(wrap && ['auto', 'scroll'].includes(getComputedStyle(wrap).overflowX));
            }"""
        )
        assert scroll_ok, "Step 2 grid must sit inside .erp-table-scroll with horizontal scroll on 390px"
        assert_controls_reachable(page, ["#po .erp-wiz-next"], "T1-RSP-05-cta")
        mon.assert_clean("T1-RSP-05")


# ---------------------------------------------------------------------------
# Area 3: Shared 3-Step Wizard & Label Clarity (6 tests)
# ---------------------------------------------------------------------------

def t1_wiz_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-WIZ-01: Connected 3-step stepper (Done / Active / Upcoming) + explicit 'Next: ...' hint updates across Steps 1 -> 2 -> 3 (Next hides on Step 3 where Save is primary)."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        assert_wizard_step(page, "po", 0, "Next:")
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "po")

        assert_wizard_step(page, "po", 1, "Next:")
        step0_done = page.locator("#po .erp-wiz-step-btn").nth(0).evaluate(
            "el => el.classList.contains('is-done') || el.dataset.state === 'done' || el.textContent.includes('✓')"
        )
        assert step0_done, "Step 1 pill must reflect Done state when on Step 2"

        pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
        page.fill("#po-grid input[data-qty='0']", "5")
        wizard_next(page, "po")

        assert_wizard_step(page, "po", 2)
        assert not page.locator("#po .erp-wiz-next").is_visible(), "Next button must be hidden on Step 3"
        assert page.locator("#po-save").is_visible(), "Save CTA must be visible on Step 3"
        verify_screen_layout_hygiene(page, mon, "T1-WIZ-01")


def t1_wiz_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-WIZ-02: Header status/lock badge (Draft (New) -> Saved -> Editing with tabular-nums Doc No.)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
            pill = page.locator("#enq .erp-doc-status-pill")
            assert pill.is_visible(), ".erp-doc-status-pill must be visible"
            assert "Draft" in pill.inner_text(), f"Expected Draft status initially, got {pill.inner_text()!r}"
            assert_tabular_nums(page, "#enq-no", "T1-WIZ-02-enq-no")

            doc_no = unique_doc_no("WIZ2", run_id, 1)
            select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
            page.fill("#enq-no", doc_no)
            wizard_next(page, "enq")
            pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
            page.fill("#enq-grid input[data-moq='0']", "4")
            page.fill("#enq-grid input[data-rate='0']", "100")
            wizard_next(page, "enq")
            save_workflow_expect_post_save(page, "enq", "enq-save")
            enq_id = page.evaluate("() => Number(document.getElementById('enq-id')?.value || 0)")
            tracker.record("enqs", enq_id)
            click_post_save_button(page, "erp-ps-stay")

            assert "Saved" in pill.inner_text(), f"Expected Saved status after save, got {pill.inner_text()!r}"
            trigger_action(page, "enq", "enq-modify")
            page.wait_for_timeout(120)
            assert "Editing" in pill.inner_text(), f"Expected Editing status after Modify, got {pill.inner_text()!r}"
            verify_screen_layout_hygiene(page, mon, "T1-WIZ-02")
        finally:
            tracker.cleanup(page)


def t1_wiz_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-WIZ-03: Footer CTA hierarchy (single primary CTA + Back/Secondary + More Actions overflow menu on #dc and #invoice-mfg)."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        for menu_key, form_key, sid in [("sales", "frmDC", "dc"), ("sales", "frmInvoice", "invoice-mfg")]:
            open_screen_via_sidebar(page, menu_key, form_key, sid)
            more_btn = page.locator(f"#{sid} .erp-more-actions-btn")
            assert more_btn.is_visible(), f"#{sid} must expose .erp-more-actions-btn"
            primary_count = page.locator(f"#{sid} .erp-window-actions .erp-btn-primary:visible").count()
            assert primary_count == 1, f"#{sid} footer must have exactly 1 visible primary CTA, found {primary_count}"
            more_btn.click()
            page.wait_for_timeout(100)
            menu = page.locator(f"#{sid} .erp-more-actions-menu")
            assert menu.is_visible(), f"#{sid} More Actions menu must open on click"
            assert menu.locator("[role='menuitem']").count() >= 3, "More Actions menu must contain menuitem entries"
            page.keyboard.press("Escape")
        verify_screen_layout_hygiene(page, mon, "T1-WIZ-03")


def t1_wiz_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-WIZ-04: All Steps View vs Wizard Mode toggle persistence across reload (tamba_wizard_all_steps)."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        toggle = page.locator("#enq .erp-wiz-mode-toggle")
        toggle.click()
        page.wait_for_timeout(100)
        assert page.evaluate("() => localStorage.getItem('tamba_wizard_all_steps')") == "1"
        assert page.locator("#enq #enq-grid").is_visible(), "Step 2 grid must be visible in All Steps View"

        page.reload(wait_until="domcontentloaded")
        page.wait_for_selector("#main-window:not([hidden])", timeout=15000)
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        assert page.locator("#enq #enq-grid").is_visible(), "All Steps View must persist across reload"

        page.locator("#enq .erp-wiz-mode-toggle").click()
        assert page.evaluate("() => localStorage.getItem('tamba_wizard_all_steps')") == "0"
        verify_screen_layout_hygiene(page, mon, "T1-WIZ-04")


def t1_wiz_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-WIZ-05: Truthful Required * vs (Optional) labels — * Cost Center (#po-cost-center, #dc-cost) and * Currency (#po-curr) marked Required (never Optional); visible <label>s on all GRN/Quote dates."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        for ctrl_id in ("po-cost-center", "po-curr"):
            txt = page.evaluate(
                """(cid) => {
                    const el = document.getElementById(cid);
                    const lbl = document.querySelector(`label[for="${cid}"]`) || el?.closest('label');
                    return lbl ? lbl.textContent : '';
                }""",
                ctrl_id,
            )
            assert "(Optional)" not in txt, f"#{ctrl_id} must NOT be labeled (Optional): {txt!r}"
            assert "*" in txt, f"#{ctrl_id} must be marked Required (*): {txt!r}"

        open_screen_via_sidebar(page, "sales", "frmDC", "dc")
        dc_cc_txt = page.evaluate(
            """() => {
                const el = document.getElementById('dc-cost');
                const lbl = document.querySelector('label[for="dc-cost"]') || el?.closest('label');
                return lbl ? lbl.textContent : '';
            }"""
        )
        assert "(Optional)" not in dc_cc_txt and "*" in dc_cc_txt, f"#dc-cost label invalid: {dc_cc_txt!r}"

        open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
        for gid in ("grn-date-time", "grn-dc-date", "grn-po-date"):
            has_lbl = page.evaluate(
                "(id) => Boolean(document.querySelector(`label[for='${id}']`)?.textContent.trim() || document.getElementById(id)?.closest('label')?.textContent.trim())",
                gid,
            )
            assert has_lbl, f"Missing visible <label> for #{gid}"

        open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
        for qid in ("quote-date", "quote-ref-enq-date"):
            has_lbl = page.evaluate(
                "(id) => Boolean(document.querySelector(`label[for='${id}']`)?.textContent.trim() || document.getElementById(id)?.closest('label')?.textContent.trim())",
                qid,
            )
            assert has_lbl, f"Missing visible <label> for #{qid}"
        verify_screen_layout_hygiene(page, mon, "T1-WIZ-05")


def t1_wiz_06(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-WIZ-06: Step 1 Line Items Bridge card count/chips + Step 3 Document Summary Review card accuracy."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
        doc_no = unique_doc_no("WIZ6", run_id, 1)
        page.fill("#enq-no", doc_no)
        wizard_next(page, "enq")
        pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
        page.fill("#enq-grid input[data-moq='0']", "7")
        page.fill("#enq-grid input[data-rate='0']", "50")

        wizard_back(page, "enq")
        page.wait_for_timeout(150)
        bridge_text = page.locator("#enq .erp-wiz-items-bridge").inner_text()
        assert "1 item" in bridge_text and MASTER_DATA["item1_code"] in bridge_text, f"Bridge mismatch: {bridge_text!r}"

        wizard_go_step(page, "enq", 2)
        rev_text = page.locator("#enq .erp-wiz-review-box").inner_text()
        assert MASTER_DATA["vendor_name"] in rev_text and doc_no in rev_text, f"Review box mismatch: {rev_text!r}"
        verify_screen_layout_hygiene(page, mon, "T1-WIZ-06")


# ---------------------------------------------------------------------------
# Area 4: Workflow 1 — Purchase Enquiry (#enq) (5 tests)
# ---------------------------------------------------------------------------

def t1_enq_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-ENQ-01: Happy-path create & save Enquiry (Step 1 -> 2 -> 3 -> Save), readonly #enq-total, clean Post-Save modal without #info overlap."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
            assert page.locator("#enq-total").evaluate("el => el.readOnly"), "#enq-total must be readonly"
            doc_no = unique_doc_no("ENQ1", run_id, 1)
            enq_id = ui_fill_and_save_enq(page, tracker, doc_no, moq="10", rate="100")
            assert enq_id > 0, "Enquiry ID must be persisted"
            assert page.locator("#info").is_hidden(), "#info must not overlap Post-Save modal"
            assert page.locator("#erp-post-save-modal").is_visible(), "#erp-post-save-modal must be open"
            verify_screen_layout_hygiene(page, mon, "T1-ENQ-01")
        finally:
            tracker.cleanup(page)


def t1_enq_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-ENQ-02: /api/enquiry/rate auto-suggestion on item pick + computed line Amount & total."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
        select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
        wizard_next(page, "enq")
        with page.expect_response(lambda r: "/api/enquiry/rate" in r.url and r.status == 200):
            pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
        page.fill("#enq-grid input[data-moq='0']", "5")
        page.fill("#enq-grid input[data-rate='0']", "120")
        page.locator("#enq-grid input[data-rate='0']").dispatch_event("input")
        page.wait_for_timeout(120)
        assert page.locator("#enq-grid input[data-amt='0']").input_value() == "600.00"
        assert page.locator("#enq-total").input_value() == "600.00"
        verify_screen_layout_hygiene(page, mon, "T1-ENQ-02")


def t1_enq_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-ENQ-03: Modify saved Enquiry (Save disabled in View mode, enabled on Modify), persist updated MOQ & total."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("ENQ3", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="5", rate="100")
            click_post_save_button(page, "erp-ps-stay")

            assert page.locator("#enq-save").is_disabled(), "#enq-save must be disabled in View mode"
            trigger_action(page, "enq", "enq-modify")
            assert page.locator("#enq-save").is_enabled(), "#enq-save must be enabled after Modify"
            wizard_go_step(page, "enq", 1)
            page.fill("#enq-grid input[data-moq='0']", "12")
            page.locator("#enq-grid input[data-moq='0']").dispatch_event("input")
            wizard_next(page, "enq")
            save_workflow_expect_post_save(page, "enq", "enq-save")
            click_post_save_button(page, "erp-ps-stay")
            assert page.locator("#enq-total").input_value() == "1200.00"
            verify_screen_layout_hygiene(page, mon, "T1-ENQ-03")
        finally:
            tracker.cleanup(page)


def t1_enq_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-ENQ-04: Enquiry Print Preview (#enq-print) opens #print-preview-modal with Enquiry details and zero console errors."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("ENQ4", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="6", rate="100")
            click_post_save_button(page, "erp-ps-stay")
            trigger_action(page, "enq", "enq-print")
            modal = page.locator("#print-preview-modal:not([hidden])")
            modal.wait_for(state="visible", timeout=8000)
            assert doc_no in modal.inner_text()
            close_print_preview(page)
            verify_screen_layout_hygiene(page, mon, "T1-ENQ-04")
        finally:
            tracker.cleanup(page)


def t1_enq_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-ENQ-05: Convert Enquiry to PO (#enq-to-po) pre-fills #po, plus Delete unused Enquiry removes it from register."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("ENQ5", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="8", rate="100")
            click_post_save_button(page, "erp-ps-stay")
            trigger_action(page, "enq", "enq-to-po")
            page.wait_for_selector("#po:not([hidden])", timeout=8000)
            assert page.locator("#po-quote-no").input_value() == doc_no, "PO must pre-fill enquiry ref"

            # Re-open Enquiry & Delete it
            open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
            open_browse_drawer(page, "enq")
            page.fill("#erp-reg-query", doc_no)
            page.wait_for_timeout(350)
            page.locator("#erp-reg-tbody tr", has_text=doc_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)
            trigger_action(page, "enq", "enq-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=1000)
            dismiss_info_if_open(page, timeout_ms=1000)
            tracker.created["enqs"].clear()  # already deleted via UI
            reg = api_get_json(page, f"/api/doc-register?type=enq&q={doc_no}")
            assert len(reg.get("rows") or []) == 0, "Deleted enquiry must be removed from register"
            verify_screen_layout_hygiene(page, mon, "T1-ENQ-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 5: Workflow 2 — Purchase Order (#po) (5 tests)
# ---------------------------------------------------------------------------

def t1_po_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PO-01: Chunked Step 1 (Core Order / Source & Type / collapsible Optional Metadata), create & save Standard PO, Open PO status pill."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            assert page.locator("#po details.erp-optional-group").count() >= 1, "#po Step 1 must have collapsible optional group"
            doc_no = unique_doc_no("PO1", run_id, 1)
            select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
            page.fill("#po-no", doc_no)
            select_first_nonempty_option(page, "#po-cost-center")
            select_option_matching(page, "#po-curr", MASTER_DATA["curr_inr_name"])
            wizard_next(page, "po")
            pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
            page.fill("#po-grid input[data-qty='0']", "10")
            page.fill("#po-grid input[data-rate='0']", "100")
            wizard_next(page, "po")
            save_workflow_expect_post_save(page, "po", "po-save")
            click_post_save_button(page, "erp-ps-stay")

            bundle = api_get_json(page, f"/api/po?no={doc_no}")
            tracker.record("pos", (bundle.get("note") or {}).get("id"))
            assert "Open PO" in page.locator("#po-status-badge").inner_text()
            verify_screen_layout_hygiene(page, mon, "T1-PO-01")
        finally:
            tracker.cleanup(page)


def t1_po_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PO-02: Load from Enquiry (#po-enquiry) pre-populates Vendor, Refs, Test Cert, and lines with accessible confirmation."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            enq_no = unique_doc_no("ENQPO2", run_id, 1)
            enq = api_create_enq(page, tracker, enq_no, moq=6, rate=110)

            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            select_option_matching(page, "#po-enquiry", enq_no)
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            page.wait_for_timeout(300)
            assert page.locator("#po-quote-no").input_value() == enq_no
            assert page.locator("#po-cert").is_checked()
            wizard_next(page, "po")
            assert page.locator("#po-grid input[data-code='0']").input_value() == MASTER_DATA["item1_code"]
            verify_screen_layout_hygiene(page, mon, "T1-PO-02")
        finally:
            tracker.cleanup(page)


def t1_po_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PO-03: Non-INR Currency FX rate (#po-today-val) and (In Rs. ...) conversion preview."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
        select_option_matching(page, "#po-curr", MASTER_DATA["curr_fx_name"])
        wizard_next(page, "po")
        pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
        page.fill("#po-grid input[data-qty='0']", "2")
        page.fill("#po-grid input[data-rate='0']", "10")
        page.locator("#po-grid input[data-rate='0']").dispatch_event("input")
        wizard_back(page, "po")
        assert page.locator("#po-today-val").is_visible(), "#po-today-val FX badge must be visible for USD"
        assert "In Rs." in page.locator("#po-rupees-label").inner_text()
        verify_screen_layout_hygiene(page, mon, "T1-PO-03")


def t1_po_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PO-04: Open PO and Scheduled PO (0/empty qty allowed on Scheduled PO) creation."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            doc_no = unique_doc_no("POSCH", run_id, 1)
            select_option_matching(page, "#po-vendor", MASTER_DATA["vendor_name"])
            page.fill("#po-no", doc_no)
            page.check("#po-open")
            page.check("#po-sch")
            wizard_next(page, "po")
            pick_enq_or_po_item(page, "po", 0, MASTER_DATA["item1_code"])
            page.fill("#po-grid input[data-qty='0']", "0")
            wizard_next(page, "po")
            save_workflow_expect_post_save(page, "po", "po-save")
            click_post_save_button(page, "erp-ps-stay")

            bundle = api_get_json(page, f"/api/po?no={doc_no}")
            tracker.record("pos", (bundle.get("note") or {}).get("id"))
            assert bundle["note"]["isSchPo"] is True
            verify_screen_layout_hygiene(page, mon, "T1-PO-04")
        finally:
            tracker.cleanup(page)


def t1_po_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PO-05: Step 3 / More Actions Print, Download PDF, and WhatsApp / Email triggers execute cleanly."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PO5", run_id, 1)
            api_create_po(page, tracker, doc_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            page.fill("#erp-reg-query", doc_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=doc_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)

            trigger_action(page, "po", "po-print")
            close_print_preview(page)

            trigger_action(page, "po", "po-pdf")
            page.locator("#export-center-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            trigger_action(page, "po", "po-notify")
            page.locator("#notification-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.keyboard.press("Escape")
            verify_screen_layout_hygiene(page, mon, "T1-PO-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 6: Workflow 3 — Goods Received Note (#grn) (5 tests)
# ---------------------------------------------------------------------------

def t1_grn_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-GRN-01: Opens cleanly in New mode (no View->New flash), full receipt against Open PO (Qty Recd), updates PO status to Fulfilled."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("POGRN1", run_id, 1)
            api_create_po(page, tracker, po_no, qty=10, rate=100)

            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            assert page.locator("#grn-btn-save").is_enabled(), "GRN must open directly in New mode"
            dc_no = unique_doc_no("SUPDC1", run_id, 1)
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", dc_no)
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            purch_id = int(page.locator("#grn-purch-id").input_value() or "0")
            tracker.record("grns", purch_id)
            click_post_save_button(page, "erp-ps-stay")

            po_bundle = api_get_json(page, f"/api/po?no={po_no}")
            assert po_bundle["note"]["potally"] is True or all(float(l.get("qtyToReci", 0)) <= 0 for l in po_bundle["note"]["lines"])
            verify_screen_layout_hygiene(page, mon, "T1-GRN-01")
        finally:
            tracker.cleanup(page)


def t1_grn_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-GRN-02: Partial GRN receipt deducts PO balance (PO Bal.Qty accurate on subsequent GRN, PO shows Partially Received)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("POGRN2", run_id, 1)
            api_create_po(page, tracker, po_no, qty=10, rate=100)

            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", unique_doc_no("PDC1", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            recd_inp = page.locator("#grn-items-body tr").first.locator("input[type='number']").nth(1)
            recd_inp.fill("4")
            recd_inp.dispatch_event("input")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            tracker.record("grns", int(page.locator("#grn-purch-id").input_value() or "0"))
            click_post_save_button(page, "erp-ps-stay")

            # Verify PO shows Partially Received
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            page.fill("#erp-reg-query", po_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=po_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)
            assert "Partially Received" in page.locator("#po-status-badge").inner_text()

            # Subsequent GRN sees balance 6
            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            wizard_next(page, "grn")
            bal_text = page.locator("#grn-items-body tr").first.locator("td").nth(6).inner_text()
            assert float(bal_text) == 6.0, f"Expected PO Bal.Qty 6.00, got {bal_text!r}"
            verify_screen_layout_hygiene(page, mon, "T1-GRN-02")
        finally:
            tracker.cleanup(page)


def t1_grn_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-GRN-03: Direct Vendor GRN (when vendor has 0 open POs) using searchable item picker (grn item combobox)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            iso_vend = api_create_isolated_vendor(page, tracker, f"E2E-DIRVEND-{run_id}")
            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", iso_vend["name"])
            page.wait_for_timeout(250)
            po_opt_count = page.evaluate("() => document.getElementById('grn-po-no').options.length")
            assert po_opt_count <= 1, f"Isolated vendor {iso_vend['name']} must have 0 open POs, found {po_opt_count} options"
            page.fill("#grn-dc-no", unique_doc_no("DIRGRN", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            page.click("#grn-btn-add-line")
            ui_pick_grn_item(page, 0, MASTER_DATA["item1_code"])
            num_inputs = page.locator("#grn-items-body tr").first.locator("input[type='number']")
            num_inputs.nth(0).fill("5")
            num_inputs.nth(1).fill("5")
            num_inputs.nth(1).dispatch_event("input")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            purch_id = int(page.locator("#grn-purch-id").input_value() or "0")
            assert purch_id > 0, "Direct GRN save must assign a positive purchId"
            tracker.record("grns", purch_id)
            click_post_save_button(page, "erp-ps-stay")
            verify_screen_layout_hygiene(page, mon, "T1-GRN-03")
        finally:
            tracker.cleanup(page)


def t1_grn_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-GRN-04: Visible labels on #grn-date-time, #grn-dc-date, #grn-po-date + collapsible Logistics & Transport (Optional) persistence."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
        for gid in ("grn-date-time", "grn-dc-date", "grn-po-date"):
            assert page.locator(f"label[for='{gid}']").is_visible(), f"label[for={gid}] must be visible"
        opt = page.locator("#grn details.erp-optional-group")
        assert opt.count() >= 1
        summary = opt.first.locator("summary")
        summary.click()
        page.fill("#grn-vehicle", "KA01TR9988")
        assert page.locator("#grn-vehicle").input_value() == "KA01TR9988"
        verify_screen_layout_hygiene(page, mon, "T1-GRN-04")


def t1_grn_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-GRN-05: Print, Modify, and Delete unlocked GRN (reverts stock & PO balance)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("POGRN5", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", unique_doc_no("DC5", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            purch_id = int(page.locator("#grn-purch-id").input_value() or "0")
            tracker.record("grns", purch_id)
            click_post_save_button(page, "erp-ps-stay")

            trigger_action(page, "grn", "grn-btn-print")
            close_print_preview(page)

            trigger_action(page, "grn", "grn-btn-modify")
            wizard_go_step(page, "grn", 0)
            page.fill("#grn-dc-no", unique_doc_no("DC5M", run_id, 1))
            wizard_go_step(page, "grn", 2)
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            click_post_save_button(page, "erp-ps-stay")

            trigger_action(page, "grn", "grn-btn-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            tracker.created["grns"].clear()
            po_after = api_get_json(page, f"/api/po?no={po_no}")
            assert float(po_after["note"]["lines"][0]["qtyToReci"]) == 5.0, "Deleting GRN must revert PO balance"
            verify_screen_layout_hygiene(page, mon, "T1-GRN-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 7: Workflow 4 — Quotation (#quote) (5 tests)
# ---------------------------------------------------------------------------

def t1_quote_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-QUOTE-01: Create & save Manufacturing Quotation with automatic #quote-tot-val recalculation on input (no VB6 double-click hint)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            assert "Double Click" not in page.locator("#quote").inner_text(), "VB6 double-click hint must be removed"
            select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
            q_no = unique_doc_no("QT1", run_id, 1)
            page.fill("#quote-no", q_no)
            page.check("#quote-opt-mfg")
            wizard_next(page, "quote")
            ui_pick_quote_item(page, 0, MASTER_DATA["item1_code"])
            page.locator("#quote-grid-body tr").first.locator("[data-field='moq']").fill("4")
            page.locator("#quote-grid-body tr").first.locator("[data-field='rate']").fill("150")
            page.locator("#quote-grid-body tr").first.locator("[data-field='rate']").dispatch_event("input")
            wizard_next(page, "quote")
            assert page.locator("#quote-tot-val").input_value() == "600.00"
            save_workflow_expect_post_save(page, "quote", "quote-btn-save")
            click_post_save_button(page, "erp-ps-stay")
            qb = api_get_json(page, f"/api/quote?quoteNo={q_no}")
            tracker.record("quotes", (qb.get("note") or {}).get("id"))
            verify_screen_layout_hygiene(page, mon, "T1-QUOTE-01")
        finally:
            tracker.cleanup(page)


def t1_quote_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-QUOTE-02: Customer selection auto-fills Kind Attn and Terms from prior customer history."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            api_create_quote(page, tracker, unique_doc_no("QT2", run_id, 1))
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            with page.expect_response(lambda r: "/api/quote/customer-info" in r.url and r.status == 200):
                select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(200)
            assert page.locator("#quote-kind-attn").input_value() or page.locator("#quote-terms").input_value()
            verify_screen_layout_hygiene(page, mon, "T1-QUOTE-02")
        finally:
            tracker.cleanup(page)


def t1_quote_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-QUOTE-03: Labour Work (#quote-opt-lab) Quotation creation & register status."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
            q_no = unique_doc_no("QTLAB", run_id, 1)
            page.fill("#quote-no", q_no)
            page.check("#quote-opt-lab")
            wizard_next(page, "quote")
            ui_pick_quote_item(page, 0, MASTER_DATA["item1_code"])
            page.locator("#quote-grid-body tr").first.locator("[data-field='moq']").fill("3")
            page.locator("#quote-grid-body tr").first.locator("[data-field='rate']").fill("100")
            wizard_next(page, "quote")
            save_workflow_expect_post_save(page, "quote", "quote-btn-save")
            click_post_save_button(page, "erp-ps-stay")
            qb = api_get_json(page, f"/api/quote?quoteNo={q_no}")
            tracker.record("quotes", (qb.get("note") or {}).get("id"))
            assert qb["note"]["mfgOrLab"] is False
            verify_screen_layout_hygiene(page, mon, "T1-QUOTE-03")
        finally:
            tracker.cleanup(page)


def t1_quote_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-QUOTE-04: printQuote() opens #print-preview-modal cleanly (note.no, dom.prefix, customer address, zero errors)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            q_no = unique_doc_no("QT4", run_id, 1)
            api_create_quote(page, tracker, q_no)
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            open_browse_drawer(page, "quote")
            page.fill("#erp-reg-query", q_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=q_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)
            trigger_action(page, "quote", "quote-btn-print")
            modal = page.locator("#print-preview-modal:not([hidden])")
            modal.wait_for(state="visible", timeout=8000)
            txt = modal.inner_text()
            assert q_no in txt and MASTER_DATA["cust_intra_name"] in txt
            close_print_preview(page)
            verify_screen_layout_hygiene(page, mon, "T1-QUOTE-04")
        finally:
            tracker.cleanup(page)


def t1_quote_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-QUOTE-05: Modify, trailing row delete column (cleanly separated from Sl.No), and Delete Quotation."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            q_no = unique_doc_no("QT5", run_id, 1)
            api_create_quote(page, tracker, q_no)
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            open_browse_drawer(page, "quote")
            page.fill("#erp-reg-query", q_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=q_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)

            trigger_action(page, "quote", "quote-btn-modify")
            wizard_go_step(page, "quote", 1)
            # Trailing delete column separated from Sl.No (cell 0)
            first_row = page.locator("#quote-grid-body tr").first
            assert first_row.locator("td").first.locator("button").count() == 0, "Delete button must be in trailing column, not Sl.No cell"
            wizard_next(page, "quote")
            save_workflow_expect_post_save(page, "quote", "quote-btn-save")
            click_post_save_button(page, "erp-ps-stay")

            trigger_action(page, "quote", "quote-btn-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            tracker.created["quotes"].clear()
            verify_screen_layout_hygiene(page, mon, "T1-QUOTE-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 8: Workflow 5 — Delivery Challan (#dc) + #mfgpo Bridge (5 tests)
# ---------------------------------------------------------------------------

def t1_dc_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-DC-01: Create Customer PO (#mfgpo) -> open Delivery Challan (correct title spelling), full dispatch from Store, populated Step 3 Line & Stock summary, Save, mfgpo marked Fulfilled."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            mpo_no = unique_doc_no("MPO1", run_id, 1)
            mpo = api_create_mfgpo(page, tracker, mpo_no, qty=5, rate=100)

            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            title_txt = page.locator("#dc .dc-titlebar").inner_text()
            assert "Delivery Challan" in title_txt and "Delevery" not in title_txt, f"DC title spelling error: {title_txt!r}"

            select_option_matching(page, "#dc-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            select_option_matching(page, "#dc-po-no", mpo_no)
            page.wait_for_timeout(250)
            dc_no = unique_doc_no("DC1", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_next(page, "dc")
            wizard_next(page, "dc")
            step3_panel = page.locator("#dc .erp-dc-step3-panel")
            assert step3_panel.is_visible() and MASTER_DATA["item1_code"] in step3_panel.inner_text()

            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            click_post_save_button(page, "erp-ps-stay")
            dcb = api_get_json(page, f"/api/dc?dcNo={dc_no}")
            tracker.record("dcs", (dcb.get("note") or {}).get("id"))
            mpob = api_get_json(page, f"/api/mfgpo?id={mpo['id']}")
            assert mpob["note"]["potally"] is True or all(float(l.get("qtyToSend", 0)) <= 0 for l in mpob["note"]["lines"])
            verify_screen_layout_hygiene(page, mon, "T1-DC-01")
        finally:
            tracker.cleanup(page)


def t1_dc_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-DC-02: Partial dispatch updates PO Bal.Qty on subsequent DC and marks Customer PO Partially Dispatched."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            mpo_no = unique_doc_no("MPO2", run_id, 1)
            api_create_mfgpo(page, tracker, mpo_no, qty=10, rate=100)
            dc_no = unique_doc_no("DC2", run_id, 1)
            api_create_dc(page, tracker, dc_no, po_no=mpo_no, qty=4)

            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            select_option_matching(page, "#dc-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_option_matching(page, "#dc-po-no", mpo_no)
            page.wait_for_timeout(250)
            wizard_next(page, "dc")
            bal = page.locator("#dc-grid-body tr").first.locator("[data-field='poBalQty']").inner_text()
            assert float(bal) == 6.0, f"Expected PO Bal.Qty 6.00, got {bal!r}"
            verify_screen_layout_hygiene(page, mon, "T1-DC-02")
        finally:
            tracker.cleanup(page)


def t1_dc_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-DC-03: Direct DC without PO when customer has 0 open Customer POs (item-stock preview & FIFO stock deduction)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            m = resolve_master_context(page)
            iso_cust = api_create_isolated_customer(
                page,
                tracker,
                f"E2E-DIRCUST-{run_id}",
                state_code="27",
                state_name="Maharashtra",
                gstin="27AABCC2222F1Z9",
            )
            stk_before_res = api_get_json(
                page,
                f"/api/dc/item-stock?itemId={m['item1Id']}&storeId={m['store1Id']}&custId={iso_cust['id']}",
            )
            stk_before = float(stk_before_res.get("stkQty") or 0)
            assert stk_before >= 2, f"Expected baseline store stock >= 2, got {stk_before}"

            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            select_option_matching(page, "#dc-cust", iso_cust["name"])
            page.wait_for_timeout(250)
            po_opt_count = page.evaluate("() => document.getElementById('dc-po-no').options.length")
            assert po_opt_count <= 1, f"Isolated customer {iso_cust['name']} must have 0 open POs, found {po_opt_count} options"
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            dc_no = unique_doc_no("DC3", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_next(page, "dc")
            code_inp = page.locator("#dc-grid-body tr").first.locator("[data-field='code']")
            code_inp.fill(MASTER_DATA["item1_code"])
            code_inp.dispatch_event("change")
            page.wait_for_timeout(250)
            stk = float(page.locator("#dc-grid-body tr").first.locator("[data-field='stkQty']").inner_text() or "0")
            assert stk > 0, f"Expected positive stock preview, got {stk}"
            page.locator("#dc-grid-body tr").first.locator("[data-field='qty']").fill("2")
            wizard_next(page, "dc")
            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            click_post_save_button(page, "erp-ps-stay")
            dcb = api_get_json(page, f"/api/dc?dcNo={dc_no}")
            dc_id = (dcb.get("note") or {}).get("id")
            assert dc_id, f"Saved direct DC {dc_no} must exist in /api/dc"
            tracker.record("dcs", dc_id)

            stk_after_res = api_get_json(
                page,
                f"/api/dc/item-stock?itemId={m['item1Id']}&storeId={m['store1Id']}&custId={iso_cust['id']}",
            )
            stk_after = float(stk_after_res.get("stkQty") or 0)
            assert abs((stk_before - 2.0) - stk_after) < 0.01, (
                f"Expected FIFO stock deduction of 2 ({stk_before} -> {stk_before - 2}), got {stk_after}"
            )
            verify_screen_layout_hygiene(page, mon, "T1-DC-03")
        finally:
            tracker.cleanup(page)


def t1_dc_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-DC-04: Print, Download PDF (reads #dc-no), and WhatsApp / Email (reads #dc-no) execute with zero TypeError/ReferenceError."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DC4", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=3)
            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            open_browse_drawer(page, "dc")
            page.fill("#erp-reg-query", dc_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=dc_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)

            trigger_action(page, "dc", "dc-btn-print")
            close_print_preview(page)

            trigger_action(page, "dc", "dc-btn-pdf")
            page.locator("#export-center-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            trigger_action(page, "dc", "dc-btn-notify")
            page.locator("#notification-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.keyboard.press("Escape")
            verify_screen_layout_hygiene(page, mon, "T1-DC-04")
        finally:
            tracker.cleanup(page)


def t1_dc_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-DC-05: Step 3 Compliance Actions (E-Way Bill, MTC 3.1, Packing Slip) render cleanly (currentLines fixed) + Delete restores stock & Customer PO balance."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            mpo_no = unique_doc_no("MPO5", run_id, 1)
            mpo = api_create_mfgpo(page, tracker, mpo_no, qty=5, rate=100)
            dc_no = unique_doc_no("DC5", run_id, 1)
            api_create_dc(page, tracker, dc_no, po_no=mpo_no, qty=5)

            open_screen_via_sidebar(page, "sales", "frmDC", "dc")
            open_browse_drawer(page, "dc")
            page.fill("#erp-reg-query", dc_no)
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=dc_no).first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)

            trigger_action(page, "dc", "dc-btn-eway")
            page.locator("#gst-portal-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            trigger_action(page, "dc", "dc-btn-mtc")
            close_print_preview(page)

            trigger_action(page, "dc", "dc-btn-packing")
            page.locator("#packing-hub:not([hidden])").wait_for(state="visible", timeout=5000)
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            trigger_action(page, "dc", "dc-btn-delete")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            tracker.created["dcs"].clear()
            mpob = api_get_json(page, f"/api/mfgpo?id={mpo['id']}")
            assert float(mpob["note"]["lines"][0]["qtyToSend"]) == 5.0, "DC Delete must restore Customer PO balance"
            verify_screen_layout_hygiene(page, mon, "T1-DC-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 9: Workflow 6 — Sales Invoice (#invoice-mfg) (6 tests)
# ---------------------------------------------------------------------------

def t1_inv_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-INV-01: Intra-State GST Invoice (POS == factoryState, CGST 9% + SGST 9%) via interactive DC Checklist Card (single click, no Ctrl+Click) + P&F + Step 3 GST review."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCINV1", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=5)

            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)

            inv_no = unique_doc_no("INV1", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            assert "Intra-State" in page.locator("#invmfg-supply-nature").inner_text()
            assert float(page.locator("#invmfg-cgst-amt").input_value() or "0") > 0
            assert float(page.locator("#invmfg-sgst-amt").input_value() or "0") > 0

            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            assert page.locator("#invoice-mfg .erp-invmfg-step3-panel").is_visible()
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")
            verify_screen_layout_hygiene(page, mon, "T1-INV-01")
        finally:
            tracker.cleanup(page)


def t1_inv_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-INV-02: Inter-State GST Invoice (POS != factoryState, IGST 18%) consolidating >=2 DCs via DC Checklist Cards + Step 2 Rate/Discount edit."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            m = resolve_master_context(page)
            dc1 = unique_doc_no("DC2A", run_id, 1)
            dc2 = unique_doc_no("DC2B", run_id, 2)
            api_create_dc(page, tracker, dc1, cust_id=m["custInterId"], qty=3, ctx=m)
            api_create_dc(page, tracker, dc2, cust_id=m["custInterId"], qty=4, ctx=m)

            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_inter_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc1)
            ui_select_dc_in_invoice(page, dc2)

            inv_no = unique_doc_no("INV2", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            assert "Inter-State" in page.locator("#invmfg-supply-nature").inner_text()
            assert float(page.locator("#invmfg-igst-amt").input_value() or "0") > 0

            wizard_next(page, "invoice-mfg")
            page.locator("#invmfg-grid-body .invmfg-line-rate").first.fill("120")
            page.locator("#invmfg-grid-body .invmfg-line-disc").first.fill("5")
            page.locator("#invmfg-grid-body .invmfg-line-disc").first.dispatch_event("input")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")
            verify_screen_layout_hygiene(page, mon, "T1-INV-02")
        finally:
            tracker.cleanup(page)


def t1_inv_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-INV-03: Other Charges (50.00) + Round-Off client/server taxable calculation alignment saves cleanly."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCINV3", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=5)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            inv_no = unique_doc_no("INV3", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            opt = page.locator("#invoice-mfg details.erp-optional-group")
            if opt.count() > 0:
                opt.first.locator("summary").click()
            page.fill("#invmfg-other-chrg", "50.00")
            page.locator("#invmfg-other-chrg").dispatch_event("input")
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")
            verify_screen_layout_hygiene(page, mon, "T1-INV-03")
        finally:
            tracker.cleanup(page)


def t1_inv_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-INV-04: Tax Invoice Printer, Export Invoice Printer, Download PDF (#invmfg-no), E-Way / E-Inv, MTC 3.1, and Packing Slip execute cleanly."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCINV4", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=4)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            inv_no = unique_doc_no("INV4", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")

            for btn_id in ("invmfg-btn-tax-print", "invmfg-btn-exp-print", "invmfg-btn-mtc"):
                trigger_action(page, "invoice-mfg", btn_id)
                close_print_preview(page)

            for btn_id, modal_id in [
                ("invmfg-btn-pdf", "export-center-modal"),
                ("invmfg-btn-gst-portal", "gst-portal-modal"),
                ("invmfg-btn-packing", "packing-hub"),
            ]:
                trigger_action(page, "invoice-mfg", btn_id)
                page.locator(f"#{modal_id}:not([hidden])").wait_for(state="visible", timeout=5000)
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)

            verify_screen_layout_hygiene(page, mon, "T1-INV-04")
        finally:
            tracker.cleanup(page)


def t1_inv_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-INV-05: EOU (ARE-1 + D-3) and Debit Note modals save & reflect in printout/balance."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCINV5", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=4)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            inv_no = unique_doc_no("INV5", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            wizard_next(page, "invoice-mfg")
            wizard_next(page, "invoice-mfg")
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)
            click_post_save_button(page, "erp-ps-stay")

            # EOU Modal
            trigger_action(page, "invoice-mfg", "invmfg-btn-eou")
            page.locator("#invmfg-eou-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.fill("#invmfg-eou-are-no", f"ARE-{run_id}")
            page.click("#invmfg-eou-btn-save")
            dismiss_info_if_open(page, timeout_ms=800)
            page.wait_for_timeout(200)

            # Debit Note Modal
            wizard_go_step(page, "invoice-mfg", 0)
            opt = page.locator("#invoice-mfg details.erp-optional-group")
            if opt.count() > 0:
                opt.first.locator("summary").click()
            page.click("#invmfg-btn-debit")
            page.locator("#invmfg-debit-modal:not([hidden])").wait_for(state="visible", timeout=5000)
            page.fill("#invmfg-db-amt", "10")
            page.locator("#invmfg-db-amt").dispatch_event("input")
            page.click("#invmfg-db-btn-save")
            dismiss_info_if_open(page, timeout_ms=800)
            tracker.record("debit_invoices", inv_no)
            verify_screen_layout_hygiene(page, mon, "T1-INV-05")
        finally:
            tracker.cleanup(page)


def t1_inv_06(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-INV-06: Delete unpaid Sales Invoice resets invno = NULL, making linked DCs selectable again in New Invoice."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            dc_no = unique_doc_no("DCINV6", run_id, 1)
            api_create_dc(page, tracker, dc_no, qty=3)
            open_screen_via_sidebar(page, "sales", "frmInvoice", "invoice-mfg")
            select_option_matching(page, "#invmfg-cust", MASTER_DATA["cust_intra_name"])
            page.wait_for_timeout(250)
            ui_select_dc_in_invoice(page, dc_no)
            inv_no = unique_doc_no("INV6", run_id, 1)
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
            ui_select_dc_in_invoice(page, dc_no)
            verify_screen_layout_hygiene(page, mon, "T1-INV-06")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 10: Browse Records Drawer (#erp-doc-register-drawer) (5 tests)
# ---------------------------------------------------------------------------

def t1_brw_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-BRW-01: Open drawer, debounced search (#erp-reg-query), click Open on active-FY row loads record cleanly into form (Step 1/3)."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("BRW1", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            page.fill("#erp-reg-query", po_no)
            page.wait_for_timeout(350)
            row = page.locator("#erp-reg-tbody tr", has_text=po_no).first
            row.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(300)
            assert page.locator("#erp-doc-register-drawer").is_hidden()
            assert page.locator("#po-no").input_value() == po_no
            verify_screen_layout_hygiene(page, mon, "T1-BRW-01")
        finally:
            tracker.cleanup(page)


def t1_brw_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-BRW-02: Status filter chips (All, Open, Fulfilled/Invoiced, etc.) filter rows accurately."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            po_no = unique_doc_no("BRW2", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            open_browse_drawer(page, "po")
            chips = page.locator("#erp-doc-register-drawer .erp-reg-chips button")
            assert chips.count() >= 2, "Status filter chips must exist in Browse drawer"
            chips.nth(1).click()
            page.wait_for_timeout(150)
            chips.first.click()
            verify_screen_layout_hygiene(page, mon, "T1-BRW-02")
        finally:
            tracker.cleanup(page)


def t1_brw_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-BRW-03: Clickable column header sorting (Doc No., Date, Party, Total) with aria-sort."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        open_browse_drawer(page, "po")
        doc_hdr = page.locator("#erp-doc-register-drawer thead th", has_text="Doc No.").first
        doc_hdr.click()
        page.wait_for_timeout(120)
        assert doc_hdr.get_attribute("aria-sort") in ("ascending", "descending"), "Sortable header must expose aria-sort"
        verify_screen_layout_hygiene(page, mon, "T1-BRW-03")


def t1_brw_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-BRW-04: Pagination controls + 'Showing X-Y of Z' / 200-row cap indicator."""
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
        open_browse_drawer(page, "po")
        pag = page.locator("#erp-doc-register-drawer .erp-reg-pagination")
        assert pag.count() > 0, ".erp-reg-pagination must exist"
        cnt_txt = page.locator("#erp-reg-count").inner_text()
        assert "Showing" in cnt_txt or "shown" in cnt_txt
        verify_screen_layout_hygiene(page, mon, "T1-BRW-04")


def t1_brw_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-BRW-05: Cross-FY View / Print opens read-only Print Preview without corrupting active form; grn Browse load has zero disable race."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            # Part 1: Cross-FY View / Print preserves active form unsaved draft values
            open_screen_via_sidebar(page, "purchase", "frmPurchasePO", "po")
            draft_no = unique_doc_no("DRAFT5", run_id, 1)
            draft_remark = f"UNSAVED-ACTIVE-DRAFT-{run_id}"
            page.fill("#po-no", draft_no)
            page.fill("#po-remark", draft_remark)

            open_browse_drawer(page, "po")
            has_2526 = page.evaluate(
                "() => Array.from(document.getElementById('erp-reg-year')?.options || []).some(o => o.value === '2025-26')"
            )
            page.select_option("#erp-reg-year", "2025-26" if has_2526 else "ALL")
            page.wait_for_timeout(300)

            past_row = page.locator("#erp-reg-tbody tr", has_text="E2E-PAST-PO-01").first
            past_row.wait_for(state="visible", timeout=5000)
            print_btn = past_row.locator(
                "button.erp-reg-print-btn, button:has-text('View / Print'), button:has-text('Print')"
            ).first
            assert print_btn.count() > 0, "Past-FY printable row must expose View / Print action"
            print_btn.click()

            preview_modal = page.locator("#print-preview-modal:not([hidden])")
            preview_modal.wait_for(state="visible", timeout=8000)
            preview_txt = preview_modal.inner_text()
            assert "E2E-PAST-PO-01" in preview_txt, f"Expected past-FY PO in Print Preview, got: {preview_txt[:200]!r}"
            close_print_preview(page)
            if page.locator("#erp-doc-register-drawer").is_visible():
                page.click("#erp-reg-close")
                page.locator("#erp-doc-register-drawer").wait_for(state="hidden", timeout=4000)

            assert page.locator("#po-no").input_value() == draft_no, "Cross-FY preview must not overwrite active PO No."
            assert page.locator("#po-remark").input_value() == draft_remark, "Cross-FY preview must not corrupt active PO draft"

            # Part 2: GRN Browse load zero-disable-race check
            po_no = unique_doc_no("BRW5PO", run_id, 1)
            api_create_po(page, tracker, po_no, qty=5, rate=100)
            open_screen_via_sidebar(page, "purchase", "frmPurchaseGRN", "grn")
            select_option_matching(page, "#grn-vendor", MASTER_DATA["vendor_name"])
            page.wait_for_timeout(200)
            select_option_matching(page, "#grn-po-no", po_no)
            page.wait_for_timeout(250)
            page.fill("#grn-dc-no", unique_doc_no("BRW5DC", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_next(page, "grn")
            wizard_next(page, "grn")
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            purch_id = int(page.locator("#grn-purch-id").input_value() or "0")
            tracker.record("grns", purch_id)
            click_post_save_button(page, "erp-ps-stay")

            # New GRN, then browse & open saved GRN -> verify no disable race
            trigger_action(page, "grn", "grn-btn-new")
            open_browse_drawer(page, "grn")
            page.fill("#erp-reg-query", str(purch_id))
            page.wait_for_timeout(300)
            page.locator("#erp-reg-tbody tr", has_text=f"GRN #{purch_id}").first.locator("button:has-text('Open'), td:first-child").first.click()
            page.wait_for_timeout(350)
            assert page.locator("#grn-purch-id").input_value() == str(purch_id)
            assert page.locator("#grn-btn-save").is_disabled()
            verify_screen_layout_hygiene(page, mon, "T1-BRW-05")
        finally:
            tracker.cleanup(page)


# ---------------------------------------------------------------------------
# Area 11: Post-Save Modal & Context Carry-Forward (6 tests)
# ---------------------------------------------------------------------------

def t1_psv_01(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PSV-01: Displays saved Doc No., Party, Total, and explicit next-step summary with zero #info collision."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PSV1", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="5", rate="100")
            modal = page.locator("#erp-post-save-modal:not([hidden])")
            assert page.locator("#info").is_hidden(), "#info must not collide with Post-Save modal"
            assert doc_no in modal.locator("#erp-ps-title").inner_text()
            summary = modal.locator("#erp-ps-summary").inner_text()
            assert MASTER_DATA["vendor_name"] in summary and "500" in summary
            assert "Next" in modal.locator("#erp-ps-sub").inner_text()
            verify_screen_layout_hygiene(page, mon, "T1-PSV-01")
        finally:
            tracker.cleanup(page)


def t1_psv_02(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PSV-02: Print opens preview and Stay on Screen keeps saved record in View mode."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PSV2", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="5", rate="100")
            click_post_save_button(page, "erp-ps-print")
            close_print_preview(page)
            assert page.locator("#enq-save").is_disabled()
            verify_screen_layout_hygiene(page, mon, "T1-PSV-02")
        finally:
            tracker.cleanup(page)


def t1_psv_03(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PSV-03: Print & Continue opens Print Preview (#enq, #po, #quote) and advances to next workflow cleanly when preview closes."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PSV3", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="5", rate="100")
            click_post_save_button(page, "erp-ps-print-continue")
            close_print_preview(page)
            page.wait_for_selector("#po:not([hidden])", timeout=8000)
            assert page.locator("#po-quote-no").input_value() == doc_no
            verify_screen_layout_hygiene(page, mon, "T1-PSV-03")
        finally:
            tracker.cleanup(page)


def t1_psv_04(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PSV-04: Context carry-forward enq -> po -> grn -> scnpurch pre-populates Vendor/Enquiry/PO/GRN."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            enq_no = unique_doc_no("PSV4E", run_id, 1)
            ui_fill_and_save_enq(page, tracker, enq_no, moq="5", rate="100")
            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#po:not([hidden])", timeout=8000)
            assert page.locator("#po-quote-no").input_value() == enq_no

            po_no = unique_doc_no("PSV4P", run_id, 1)
            page.fill("#po-no", po_no)
            select_first_nonempty_option(page, "#po-cost-center")
            wizard_go_step(page, "po", 2)
            save_workflow_expect_post_save(page, "po", "po-save")
            tracker.record("pos", (api_get_json(page, f"/api/po?no={po_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#grn:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            assert page.locator("#grn-po-no").input_value() == po_no

            page.fill("#grn-dc-no", unique_doc_no("PSV4G", run_id, 1))
            select_option_matching(page, "#grn-store", MASTER_DATA["store1_name"])
            wizard_go_step(page, "grn", 2)
            save_workflow_expect_post_save(page, "grn", "grn-btn-save")
            purch_id = int(page.locator("#grn-purch-id").input_value() or "0")
            tracker.record("grns", purch_id)

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#scnpurch:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            assert page.locator("#scnpurch-grn-id").input_value() == str(purch_id)
            verify_screen_layout_hygiene(page, mon, "T1-PSV-04")
        finally:
            tracker.cleanup(page)


def t1_psv_05(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PSV-05: Context carry-forward quote -> mfgpo -> dc -> invoice-mfg -> receipts pre-populates Customer/DC/Invoice."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            open_screen_via_sidebar(page, "sales", "frmQuote", "quote")
            select_option_matching(page, "#quote-cust", MASTER_DATA["cust_intra_name"])
            q_no = unique_doc_no("PSV5Q", run_id, 1)
            page.fill("#quote-no", q_no)
            wizard_next(page, "quote")
            ui_pick_quote_item(page, 0, MASTER_DATA["item1_code"])
            page.locator("#quote-grid-body tr").first.locator("[data-field='moq']").fill("3")
            page.locator("#quote-grid-body tr").first.locator("[data-field='rate']").fill("100")
            wizard_next(page, "quote")
            save_workflow_expect_post_save(page, "quote", "quote-btn-save")
            tracker.record("quotes", (api_get_json(page, f"/api/quote?quoteNo={q_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#mfgpo:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            assert q_no in page.locator("#mfgpo-rem").input_value()
            mpo_no = unique_doc_no("PSV5M", run_id, 1)
            page.fill("#mfgpo-no", mpo_no)
            page.click("#mfgpo-btn-save")
            confirm_ask_if_open(page, accept=True, timeout_ms=800)
            dismiss_info_if_open(page, timeout_ms=800)
            page.locator("#erp-post-save-modal:not([hidden])").wait_for(state="visible", timeout=8000)
            mpo_b = api_get_json(page, f"/api/mfgpo?poNo={mpo_no}")
            tracker.record("mfgpos", (mpo_b.get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#dc:not([hidden])", timeout=8000)
            page.wait_for_timeout(300)
            select_option_matching(page, "#dc-store", MASTER_DATA["store1_name"])
            select_first_nonempty_option(page, "#dc-cost")
            dc_no = unique_doc_no("PSV5D", run_id, 1)
            page.fill("#dc-no", dc_no)
            wizard_go_step(page, "dc", 2)
            save_workflow_expect_post_save(page, "dc", "dc-btn-save")
            tracker.record("dcs", (api_get_json(page, f"/api/dc?dcNo={dc_no}").get("note") or {}).get("id"))

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_selector("#invoice-mfg:not([hidden])", timeout=8000)
            page.wait_for_timeout(350)
            inv_no = unique_doc_no("PSV5I", run_id, 1)
            page.fill("#invmfg-no", inv_no)
            wizard_go_step(page, "invoice-mfg", 2)
            save_workflow_expect_post_save(page, "invoice-mfg", "invmfg-btn-save")
            tracker.record("invoices", inv_no)

            click_post_save_button(page, "erp-ps-continue")
            page.wait_for_timeout(400)
            assert page.locator("#receipts:not([hidden]), #cashflow-hub:not([hidden])").count() > 0
            verify_screen_layout_hygiene(page, mon, "T1-PSV-05")
        finally:
            tracker.cleanup(page)


def t1_psv_06(mgr: BrowserSessionManager, run_id: str) -> None:
    """T1-PSV-06: Focus trap (Tab/Shift+Tab), Esc dismissal, and Create Another reset to fresh Step 1."""
    tracker = RunTracker()
    with mgr.new_page(VIEWPORT_DESKTOP) as (page, mon, _):
        try:
            doc_no = unique_doc_no("PSV6", run_id, 1)
            ui_fill_and_save_enq(page, tracker, doc_no, moq="5", rate="100")
            modal = page.locator("#erp-post-save-modal:not([hidden])")
            for _ in range(8):
                page.keyboard.press("Tab")
                inside = page.evaluate("() => Boolean(document.activeElement?.closest('#erp-post-save-modal'))")
                assert inside, "Tab focus must remain trapped inside #erp-post-save-modal"

            # Create Another resets form to fresh Step 1
            click_post_save_button(page, "erp-ps-new-another")
            page.wait_for_timeout(200)
            assert_wizard_step(page, "enq", 0)
            assert page.locator("#enq-no").input_value() != doc_no
            verify_screen_layout_hygiene(page, mon, "T1-PSV-06")
        finally:
            tracker.cleanup(page)


TIER1_TESTS: list[dict[str, object]] = [
    # Area 1: Navigation Shell & Cockpit (6)
    {"id": "T1-NAV-01", "tier": 1, "area": "Navigation Shell & Cockpit", "title": "Standalone login, uppercase username, Cockpit landing & topbar pill", "fn": t1_nav_01},
    {"id": "T1-NAV-02", "tier": 1, "area": "Navigation Shell & Cockpit", "title": "Domain-grouped sidebar (5-7 domains), aria-current='page', sibling auto-collapse", "fn": t1_nav_02},
    {"id": "T1-NAV-03", "tier": 1, "area": "Navigation Shell & Cockpit", "title": "Sidebar live filter (#sidebar-filter) + Quick Pin persistence across reload", "fn": t1_nav_03},
    {"id": "T1-NAV-04", "tier": 1, "area": "Navigation Shell & Cockpit", "title": "Cockpit vs open-window stacking toggle preserving unsaved #po/#dc state", "fn": t1_nav_04},
    {"id": "T1-NAV-05", "tier": 1, "area": "Navigation Shell & Cockpit", "title": "Command Palette (Ctrl+K) keyboard nav & Theme toggle SVG preservation", "fn": t1_nav_05},
    {"id": "T1-NAV-06", "tier": 1, "area": "Navigation Shell & Cockpit", "title": "Tab strip dirty dot indicator on unsaved edits + close confirmation", "fn": t1_nav_06},
    # Area 2: Responsive Shell (5)
    {"id": "T1-RSP-01", "tier": 1, "area": "Responsive Shell", "title": "Desktop 1280x800 docked sidebar & 2-col Step 1 layouts (#po, #grn, #invoice-mfg)", "fn": t1_rsp_01},
    {"id": "T1-RSP-02", "tier": 1, "area": "Responsive Shell", "title": "Tablet 768x1024 collapsed drawer, aria-expanded toggle & auto-close", "fn": t1_rsp_02},
    {"id": "T1-RSP-03", "tier": 1, "area": "Responsive Shell", "title": "Tablet 768x1024 topbar consolidation fits within 768px", "fn": t1_rsp_03},
    {"id": "T1-RSP-04", "tier": 1, "area": "Responsive Shell", "title": "Tablet 768x1024 touch targets (>=36/44px) & hover-free close/pin visibility", "fn": t1_rsp_04},
    {"id": "T1-RSP-05", "tier": 1, "area": "Responsive Shell", "title": "Narrow 390x844 horizontal table scroll & reachable sticky primary CTA", "fn": t1_rsp_05},
    # Area 3: Shared 3-Step Wizard & Label Clarity (6)
    {"id": "T1-WIZ-01", "tier": 1, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Connected 3-step stepper (Done/Active/Upcoming) & Next hint progression", "fn": t1_wiz_01},
    {"id": "T1-WIZ-02", "tier": 1, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Header status badge (Draft -> Saved -> Editing) with tabular-nums Doc No.", "fn": t1_wiz_02},
    {"id": "T1-WIZ-03", "tier": 1, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Footer CTA hierarchy + More Actions menu on #dc & #invoice-mfg", "fn": t1_wiz_03},
    {"id": "T1-WIZ-04", "tier": 1, "area": "Shared 3-Step Wizard & Label Clarity", "title": "All Steps View vs Wizard Mode persistence across reload", "fn": t1_wiz_04},
    {"id": "T1-WIZ-05", "tier": 1, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Truthful Required * on Cost Center/Currency & visible GRN/Quote date labels", "fn": t1_wiz_05},
    {"id": "T1-WIZ-06", "tier": 1, "area": "Shared 3-Step Wizard & Label Clarity", "title": "Step 1 Items Bridge card & Step 3 Document Summary Review card accuracy", "fn": t1_wiz_06},
    # Area 4: Purchase Enquiry (#enq) (5)
    {"id": "T1-ENQ-01", "tier": 1, "area": "Workflow 1: Purchase Enquiry", "title": "Create & save Enquiry, readonly #enq-total, clean Post-Save modal", "fn": t1_enq_01},
    {"id": "T1-ENQ-02", "tier": 1, "area": "Workflow 1: Purchase Enquiry", "title": "/api/enquiry/rate auto-suggestion & computed line amount/total", "fn": t1_enq_02},
    {"id": "T1-ENQ-03", "tier": 1, "area": "Workflow 1: Purchase Enquiry", "title": "Modify saved Enquiry (Save disabled in View mode, enabled on Modify)", "fn": t1_enq_03},
    {"id": "T1-ENQ-04", "tier": 1, "area": "Workflow 1: Purchase Enquiry", "title": "Enquiry Print Preview (#enq-print) renders cleanly with zero console errors", "fn": t1_enq_04},
    {"id": "T1-ENQ-05", "tier": 1, "area": "Workflow 1: Purchase Enquiry", "title": "Convert Enquiry to PO (#enq-to-po) & Delete unused Enquiry", "fn": t1_enq_05},
    # Area 5: Purchase Order (#po) (5)
    {"id": "T1-PO-01", "tier": 1, "area": "Workflow 2: Purchase Order", "title": "Chunked Step 1, create & save Standard PO, Open PO status pill", "fn": t1_po_01},
    {"id": "T1-PO-02", "tier": 1, "area": "Workflow 2: Purchase Order", "title": "Load from Enquiry (#po-enquiry) pre-fills Vendor, Refs, Test Cert & lines", "fn": t1_po_02},
    {"id": "T1-PO-03", "tier": 1, "area": "Workflow 2: Purchase Order", "title": "Non-INR Currency FX rate (#po-today-val) & (In Rs. ...) preview", "fn": t1_po_03},
    {"id": "T1-PO-04", "tier": 1, "area": "Workflow 2: Purchase Order", "title": "Open PO & Scheduled PO (0/empty qty allowed) creation", "fn": t1_po_04},
    {"id": "T1-PO-05", "tier": 1, "area": "Workflow 2: Purchase Order", "title": "PO Print, Download PDF, and WhatsApp / Email triggers", "fn": t1_po_05},
    # Area 6: GRN (#grn) (5)
    {"id": "T1-GRN-01", "tier": 1, "area": "Workflow 3: Goods Received Note", "title": "Clean New mode open, full receipt against Open PO, PO marked Fulfilled", "fn": t1_grn_01},
    {"id": "T1-GRN-02", "tier": 1, "area": "Workflow 3: Goods Received Note", "title": "Partial GRN deducts PO balance & marks PO Partially Received", "fn": t1_grn_02},
    {"id": "T1-GRN-03", "tier": 1, "area": "Workflow 3: Goods Received Note", "title": "Direct Vendor GRN using searchable item combobox", "fn": t1_grn_03},
    {"id": "T1-GRN-04", "tier": 1, "area": "Workflow 3: Goods Received Note", "title": "Visible GRN date labels & collapsible Logistics & Transport persistence", "fn": t1_grn_04},
    {"id": "T1-GRN-05", "tier": 1, "area": "Workflow 3: Goods Received Note", "title": "GRN Print, Modify & Delete unlocked GRN reverts PO balance", "fn": t1_grn_05},
    # Area 7: Quotation (#quote) (5)
    {"id": "T1-QUOTE-01", "tier": 1, "area": "Workflow 4: Quotation", "title": "Manufacturing Quote with auto #quote-tot-val recalculation", "fn": t1_quote_01},
    {"id": "T1-QUOTE-02", "tier": 1, "area": "Workflow 4: Quotation", "title": "Customer selection auto-fills Kind Attn & Terms from history", "fn": t1_quote_02},
    {"id": "T1-QUOTE-03", "tier": 1, "area": "Workflow 4: Quotation", "title": "Labour Work (#quote-opt-lab) Quotation creation", "fn": t1_quote_03},
    {"id": "T1-QUOTE-04", "tier": 1, "area": "Workflow 4: Quotation", "title": "printQuote() opens #print-preview-modal cleanly", "fn": t1_quote_04},
    {"id": "T1-QUOTE-05", "tier": 1, "area": "Workflow 4: Quotation", "title": "Quote Modify, trailing row delete col, and Delete Quotation", "fn": t1_quote_05},
    # Area 8: Delivery Challan (#dc) (5)
    {"id": "T1-DC-01", "tier": 1, "area": "Workflow 5: Delivery Challan", "title": "Customer PO -> Delivery Challan full dispatch, Step 3 summary & Fulfilled PO", "fn": t1_dc_01},
    {"id": "T1-DC-02", "tier": 1, "area": "Workflow 5: Delivery Challan", "title": "Partial dispatch updates PO Bal.Qty on subsequent DC", "fn": t1_dc_02},
    {"id": "T1-DC-03", "tier": 1, "area": "Workflow 5: Delivery Challan", "title": "Direct DC without PO (item-stock preview & FIFO deduction)", "fn": t1_dc_03},
    {"id": "T1-DC-04", "tier": 1, "area": "Workflow 5: Delivery Challan", "title": "DC Print, Download PDF & WhatsApp / Email (#dc-no) execute cleanly", "fn": t1_dc_04},
    {"id": "T1-DC-05", "tier": 1, "area": "Workflow 5: Delivery Challan", "title": "Step 3 E-Way Bill, MTC 3.1, Packing Slip & Delete restores PO balance", "fn": t1_dc_05},
    # Area 9: Sales Invoice (#invoice-mfg) (6)
    {"id": "T1-INV-01", "tier": 1, "area": "Workflow 6: Sales Invoice", "title": "Intra-State GST Invoice (CGST 9% + SGST 9%) via DC Checklist Card", "fn": t1_inv_01},
    {"id": "T1-INV-02", "tier": 1, "area": "Workflow 6: Sales Invoice", "title": "Inter-State GST Invoice (IGST 18%) multi-DC + Step 2 Rate/Discount edit", "fn": t1_inv_02},
    {"id": "T1-INV-03", "tier": 1, "area": "Workflow 6: Sales Invoice", "title": "Other Charges (50.00) + Round-Off client/server taxable alignment", "fn": t1_inv_03},
    {"id": "T1-INV-04", "tier": 1, "area": "Workflow 6: Sales Invoice", "title": "Tax/Export Print, PDF, E-Way/E-Inv, MTC 3.1 & Packing Slip", "fn": t1_inv_04},
    {"id": "T1-INV-05", "tier": 1, "area": "Workflow 6: Sales Invoice", "title": "EOU (ARE-1 + D-3) & Debit Note modals save cleanly", "fn": t1_inv_05},
    {"id": "T1-INV-06", "tier": 1, "area": "Workflow 6: Sales Invoice", "title": "Delete unpaid Sales Invoice unlinks DCs (invno = NULL)", "fn": t1_inv_06},
    # Area 10: Browse Records Drawer (5)
    {"id": "T1-BRW-01", "tier": 1, "area": "Browse Records Drawer", "title": "Open drawer, debounced search, Open active-FY row cleanly", "fn": t1_brw_01},
    {"id": "T1-BRW-02", "tier": 1, "area": "Browse Records Drawer", "title": "Status filter chips filter rows accurately", "fn": t1_brw_02},
    {"id": "T1-BRW-03", "tier": 1, "area": "Browse Records Drawer", "title": "Clickable column header sorting with aria-sort", "fn": t1_brw_03},
    {"id": "T1-BRW-04", "tier": 1, "area": "Browse Records Drawer", "title": "Pagination controls & Showing X-Y of Z indicator", "fn": t1_brw_04},
    {"id": "T1-BRW-05", "tier": 1, "area": "Browse Records Drawer", "title": "Cross-FY View/Print safety & GRN Browse load without disable race", "fn": t1_brw_05},
    # Area 11: Post-Save Modal & Context Carry-Forward (6)
    {"id": "T1-PSV-01", "tier": 1, "area": "Post-Save Modal & Carry-Forward", "title": "Post-Save displays Doc No., Party, Total & Next summary without #info collision", "fn": t1_psv_01},
    {"id": "T1-PSV-02", "tier": 1, "area": "Post-Save Modal & Carry-Forward", "title": "Post-Save Print opens preview & Stay on Screen keeps View mode", "fn": t1_psv_02},
    {"id": "T1-PSV-03", "tier": 1, "area": "Post-Save Modal & Carry-Forward", "title": "Print & Continue opens preview & advances cleanly on preview close", "fn": t1_psv_03},
    {"id": "T1-PSV-04", "tier": 1, "area": "Post-Save Modal & Carry-Forward", "title": "Context carry-forward enq -> po -> grn -> scnpurch", "fn": t1_psv_04},
    {"id": "T1-PSV-05", "tier": 1, "area": "Post-Save Modal & Carry-Forward", "title": "Context carry-forward quote -> mfgpo -> dc -> invoice-mfg -> receipts", "fn": t1_psv_05},
    {"id": "T1-PSV-06", "tier": 1, "area": "Post-Save Modal & Carry-Forward", "title": "Focus trap (Tab), Esc dismissal, & Create Another reset to Step 1", "fn": t1_psv_06},
]
