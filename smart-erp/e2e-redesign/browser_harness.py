"""Playwright browser session manager, dialog/onboarding handlers, and semantic UI helpers."""

from __future__ import annotations

import json
import re
import sys
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterator

from playwright.sync_api import Browser, BrowserContext, Page, Playwright, sync_playwright

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from assertions import (  # noqa: E402
    HygieneMonitor,
    assert_no_duplicate_ids,
    assert_no_horizontal_overflow,
)
from config import (  # noqa: E402
    E2E_BASE_URL,
    E2E_PASS,
    E2E_USER,
    E2E_YEAR,
    MASTER_DATA,
    VIEWPORT_DESKTOP,
    resolve_browser_channel,
)
from db_preflight import cleanup_run_transactions, ensure_masters_via_api  # noqa: E402


@dataclass
class DialogTracker:
    """Captures native browser alert/confirm/prompt dialogs and responds deterministically."""

    messages: list[str] = field(default_factory=list)
    accept_next_confirm: bool = True
    next_prompt_text: str = "HT-BRASS-701"

    def attach(self, page: Page) -> None:
        def _handler(dialog) -> None:
            self.messages.append(f"[{dialog.type}] {dialog.message}")
            if dialog.type == "confirm":
                if self.accept_next_confirm:
                    dialog.accept()
                else:
                    dialog.dismiss()
            elif dialog.type == "prompt":
                dialog.accept(self.next_prompt_text)
            else:
                dialog.accept()

        page.on("dialog", _handler)

    def reset(self) -> None:
        self.messages.clear()
        self.accept_next_confirm = True


@dataclass
class RunTracker:
    """Tracks created transaction IDs/numbers for reverse-dependency teardown."""

    created: dict[str, list[Any]] = field(
        default_factory=lambda: {
            "receipts": [],
            "debit_invoices": [],
            "invoices": [],
            "dcs": [],
            "mfgpos": [],
            "quotes": [],
            "scnpurchs": [],
            "grns": [],
            "pos": [],
            "enqs": [],
            "vendors": [],
            "customers": [],
            "users": [],
        }
    )

    def record(self, kind: str, value: Any) -> None:
        if value is None or value == "" or value == 0:
            return
        bucket = self.created.setdefault(kind, [])
        if value not in bucket:
            bucket.append(value)

    def cleanup(self, page: Page) -> list[str]:
        return cleanup_run_transactions(page.request, self.created)


def handle_onboarding_if_present(page: Page, complete_via_api: bool = True) -> None:
    """Dismiss or complete #manufacturer-onboarding-dialog if it appears after login."""
    dlg = page.locator("#manufacturer-onboarding-dialog")
    try:
        dlg.wait_for(state="visible", timeout=1500)
    except Exception:
        return

    if complete_via_api:
        resp = page.request.post(
            "/api/onboarding",
            data=json.dumps({
                "action": "complete",
                "step": 3,
                "confirmed": True,
                "draft": {
                    "companyName": "Tamba Precision Manufacturing Pvt Ltd",
                    "address": "Peenya Industrial Area, Bengaluru 560058",
                    "phone": "080-40001234",
                    "email": "ops@tamba-erp.local",
                    "gstRegistered": True,
                    "gstin": "29AABCT1234F1Z5",
                    "pan": "AABCT1234F",
                    "stateCode": "29",
                    "prefixQuote": "QT/",
                    "prefixPo": "PO/",
                    "prefixWo": "WO/",
                    "prefixEnq": "ENQ/",
                    "bookType": "1",
                    "bookTypeInv": "1",
                },
            }),
            headers={"Content-Type": "application/json"},
        )
        if resp.ok:
            page.evaluate(
                "() => { const d = document.getElementById('manufacturer-onboarding-dialog'); if (d) d.remove(); }"
            )
            return

    save_leave = dlg.locator("[data-action-button='save']")
    if save_leave.count() > 0:
        save_leave.first.click()
        dlg.wait_for(state="hidden", timeout=4000)


class BrowserSessionManager:
    """Manages a single Playwright browser instance and reusable authenticated storage_state."""

    def __init__(self, base_url: str = E2E_BASE_URL, headed: bool = False) -> None:
        self.base_url = base_url.rstrip("/")
        self.headed = headed
        self.channel = resolve_browser_channel()
        self._pw: Playwright | None = None
        self.browser: Browser | None = None
        self.storage_state: dict[str, Any] | None = None

    def start(self) -> "BrowserSessionManager":
        self._pw = sync_playwright().start()
        try:
            self.browser = self._pw.chromium.launch(
                channel=self.channel,
                headless=not self.headed,
            )
        except Exception:
            fallback = "msedge" if self.channel != "msedge" else "chrome"
            self.browser = self._pw.chromium.launch(
                channel=fallback,
                headless=not self.headed,
            )
            self.channel = fallback
        return self

    def stop(self) -> None:
        if self.browser:
            self.browser.close()
            self.browser = None
        if self._pw:
            self._pw.stop()
            self._pw = None

    def __enter__(self) -> "BrowserSessionManager":
        return self.start()

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.stop()

    def authenticate_once(self) -> dict[str, Any]:
        """Log in once via #login-window using CHECK26/CTY9J and save storage_state."""
        if not self.browser:
            raise RuntimeError("BrowserSessionManager not started")
        ctx = self.browser.new_context(base_url=self.base_url, viewport=VIEWPORT_DESKTOP)
        page = ctx.new_page()
        tracker = DialogTracker()
        tracker.attach(page)
        try:
            page.goto(self.base_url, wait_until="domcontentloaded")
            page.locator("#login-window").wait_for(state="visible", timeout=15000)
            page.wait_for_function(
                "() => document.querySelectorAll('#year option').length > 0",
                timeout=15000,
            )
            if E2E_YEAR:
                page.select_option("#year", E2E_YEAR)
            else:
                # Prefer 2026-27 or the preselected current year option
                has_selected = page.evaluate("() => Boolean(document.querySelector('#year')?.value)")
                if not has_selected:
                    page.evaluate(
                        "() => { const s = document.querySelector('#year'); if (s && s.options.length) s.selectedIndex = 0; }"
                    )
            page.fill("#username", E2E_USER.lower())  # Exercises uppercase coercion
            page.fill("#password", E2E_PASS)
            page.click("#login-button")

            # Handle possible 409 prior-year #ask modal if year wasn't current
            try:
                page.wait_for_selector("#main-window:not([hidden])", timeout=10000)
            except Exception:
                ask_yes = page.locator("#ask:not([hidden]) #ask-yes")
                if ask_yes.count() > 0 and ask_yes.is_visible():
                    ask_yes.click()
                    page.wait_for_selector("#main-window:not([hidden])", timeout=10000)
                else:
                    raise

            handle_onboarding_if_present(page, complete_via_api=True)
            page.locator("#dashboard-cockpit").wait_for(state="visible", timeout=10000)
            ensure_masters_via_api(page.request)
            self.storage_state = ctx.storage_state()
            return self.storage_state
        finally:
            ctx.close()

    @contextmanager
    def new_page(
        self,
        viewport: dict[str, int] | None = None,
        authenticated: bool = True,
    ) -> Iterator[tuple[Page, HygieneMonitor, DialogTracker]]:
        """Yield an isolated (page, HygieneMonitor, DialogTracker) context."""
        if not self.browser:
            raise RuntimeError("BrowserSessionManager not started")
        if authenticated and self.storage_state is None:
            self.authenticate_once()

        kwargs: dict[str, Any] = {
            "base_url": self.base_url,
            "viewport": viewport or VIEWPORT_DESKTOP,
        }
        if authenticated and self.storage_state is not None:
            kwargs["storage_state"] = self.storage_state

        ctx: BrowserContext = self.browser.new_context(**kwargs)
        page = ctx.new_page()
        monitor = HygieneMonitor(page)
        dialogs = DialogTracker()
        dialogs.attach(page)
        try:
            if authenticated:
                page.goto(self.base_url, wait_until="domcontentloaded")
                page.wait_for_selector("#main-window:not([hidden])", timeout=15000)
                handle_onboarding_if_present(page, complete_via_api=True)
                page.wait_for_timeout(150)
            yield page, monitor, dialogs
        finally:
            ctx.close()


def login_in_page(
    page: Page,
    username: str = E2E_USER,
    password: str = E2E_PASS,
    year_label: str = E2E_YEAR,
) -> None:
    """Perform UI login in an unauthenticated page."""
    page.goto(E2E_BASE_URL, wait_until="domcontentloaded")
    page.locator("#login-window").wait_for(state="visible", timeout=15000)
    page.wait_for_function("() => document.querySelectorAll('#year option').length > 0", timeout=15000)
    if year_label:
        page.select_option("#year", year_label)
    page.fill("#username", username)
    page.fill("#password", password)
    page.click("#login-button")
    page.wait_for_selector("#main-window:not([hidden])", timeout=15000)
    handle_onboarding_if_present(page, complete_via_api=True)


def ensure_sidebar_open(page: Page) -> None:
    """Open sidebar (or tablet drawer) if currently hidden."""
    is_visible = page.evaluate(
        """() => {
            const sb = document.querySelector('nav.sidebar');
            if (!sb || sb.hidden) return false;
            const r = sb.getBoundingClientRect();
            return r.width > 20 && r.height > 20;
        }"""
    )
    if not is_visible:
        page.locator("#chevron").click()
        page.wait_for_timeout(150)


def open_screen_via_sidebar(
    page: Page,
    menu_key: str,
    form_key: str,
    section_id: str,
) -> None:
    """Navigate to a screen via the sidebar (supporting both M1 7-domain accordions and legacy data-menu)."""
    ensure_sidebar_open(page)
    sub_btn = page.locator(f"nav.sidebar .nav-sub-btn[data-form-key='{form_key}']")
    if sub_btn.count() > 0:
        if not sub_btn.first.is_visible():
            # Check if nested inside an M1 [data-domain] group first
            domain_btn = page.locator(
                f"nav.sidebar .nav-domain-group:has(button[data-menu='{menu_key}']) > .nav-domain-btn"
            )
            if domain_btn.count() > 0 and not page.locator(f"nav.sidebar button[data-menu='{menu_key}']").is_visible():
                domain_btn.first.click()
                page.wait_for_timeout(100)
            menu_btn = page.locator(f"nav.sidebar button[data-menu='{menu_key}']")
            if menu_btn.count() > 0 and not sub_btn.first.is_visible():
                menu_btn.first.click()
                page.wait_for_timeout(100)
        sub_btn.first.click()
    else:
        page.locator(f"nav.sidebar button[data-menu='{menu_key}']").click()

    page.wait_for_selector(f"#{section_id}:not([hidden])", timeout=10000)
    page.wait_for_timeout(180)


def open_screen_via_palette(page: Page, query: str, section_id: str) -> None:
    """Open a screen via Ctrl+K Command Palette."""
    page.keyboard.press("Control+k")
    modal = page.locator("#cmd-palette-modal")
    modal.wait_for(state="visible", timeout=5000)
    inp = page.locator("#cmd-palette-input")
    inp.fill(query)
    page.wait_for_timeout(120)
    page.keyboard.press("Enter")
    page.wait_for_selector(f"#{section_id}:not([hidden])", timeout=10000)
    page.wait_for_timeout(180)


def select_option_matching(page: Page, select_selector: str, text_substring: str) -> str:
    """Select the first <option> in select_selector whose text contains text_substring."""
    val = page.evaluate(
        """([sel, needle]) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const target = needle.toLowerCase();
            const opt = Array.from(el.options).find((o) => o.value && o.textContent.toLowerCase().includes(target));
            if (!opt) return null;
            el.value = opt.value;
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return opt.value;
        }""",
        [select_selector, text_substring],
    )
    if not val:
        raise AssertionError(f"Could not find option matching {text_substring!r} in {select_selector}")
    page.wait_for_timeout(120)
    return str(val)


def select_first_nonempty_option(page: Page, select_selector: str) -> str:
    """Select first option with non-empty value."""
    val = page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const opt = Array.from(el.options).find((o) => o.value && o.value !== '0');
            if (!opt) return null;
            el.value = opt.value;
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return opt.value;
        }""",
        select_selector,
    )
    if not val:
        raise AssertionError(f"No non-empty option available in {select_selector}")
    page.wait_for_timeout(80)
    return str(val)


def wizard_next(page: Page, section_id: str) -> None:
    btn = page.locator(f"#{section_id} .erp-wiz-next")
    btn.wait_for(state="visible", timeout=5000)
    btn.click()
    page.wait_for_timeout(120)


def wizard_back(page: Page, section_id: str) -> None:
    btn = page.locator(f"#{section_id} .erp-wiz-prev")
    btn.wait_for(state="visible", timeout=5000)
    btn.click()
    page.wait_for_timeout(120)


def wizard_go_step(page: Page, section_id: str, step_idx: int) -> None:
    btn = page.locator(f"#{section_id} .erp-wiz-step-btn").nth(step_idx)
    btn.click()
    page.wait_for_timeout(120)


def trigger_action(page: Page, section_id: str, canonical_id: str) -> None:
    """Click a canonical action button directly if visible, or via More Actions menu."""
    direct = page.locator(f"#{canonical_id}")
    if direct.count() > 0 and direct.first.is_visible():
        direct.first.click()
        return
    more_btn = page.locator(f"#{section_id} .erp-more-actions-btn")
    if more_btn.count() > 0 and more_btn.first.is_visible():
        more_btn.first.click()
        page.wait_for_timeout(80)
        proxy = page.locator(f"#{section_id} .erp-more-actions-menu [data-proxy-for='#{canonical_id}']")
        if proxy.count() > 0 and proxy.first.is_visible():
            proxy.first.click()
            return
        if direct.count() > 0 and direct.first.is_visible():
            direct.first.click()
            return
    raise AssertionError(f"Action #{canonical_id} in #{section_id} is neither directly visible nor in More Actions")


def confirm_ask_if_open(page: Page, accept: bool = True, timeout_ms: int = 800) -> bool:
    """Click #ask-yes or #ask-no if the #ask confirmation modal opens."""
    ask = page.locator("#ask:not([hidden])")
    try:
        ask.wait_for(state="visible", timeout=timeout_ms)
    except Exception:
        return False
    btn = ask.locator("#ask-yes" if accept else "#ask-no")
    btn.click()
    ask.wait_for(state="hidden", timeout=4000)
    return True


def dismiss_info_if_open(page: Page, timeout_ms: int = 800) -> str | None:
    """Dismiss #info modal if visible and return its message text."""
    info = page.locator("#info:not([hidden])")
    try:
        info.wait_for(state="visible", timeout=timeout_ms)
    except Exception:
        return None
    msg = info.locator("#info-text").text_content() or ""
    info.locator("#info-ok").click()
    info.wait_for(state="hidden", timeout=4000)
    return msg.strip()


def save_workflow_expect_post_save(
    page: Page,
    section_id: str,
    save_btn_id: str,
    timeout_ms: int = 8000,
) -> None:
    """Click Save, handle #ask/native confirm, dismiss #info if legacy, and wait for #erp-post-save-modal."""
    page.locator(f"#{save_btn_id}").click()
    confirm_ask_if_open(page, accept=True, timeout_ms=1000)
    dismiss_info_if_open(page, timeout_ms=800)
    page.locator("#erp-post-save-modal:not([hidden])").wait_for(state="visible", timeout=timeout_ms)


def click_post_save_button(page: Page, btn_id: str) -> None:
    modal = page.locator("#erp-post-save-modal:not([hidden])")
    modal.wait_for(state="visible", timeout=5000)
    modal.locator(f"#{btn_id}").click()
    page.wait_for_timeout(200)


def close_print_preview(page: Page) -> None:
    modal = page.locator("#print-preview-modal:not([hidden])")
    modal.wait_for(state="visible", timeout=8000)
    close_btn = modal.locator("#print-preview-btn-close")
    if close_btn.count() > 0 and close_btn.is_visible():
        close_btn.click()
    else:
        page.keyboard.press("Escape")
    modal.wait_for(state="hidden", timeout=5000)


def pick_enq_or_po_item(page: Page, section_id: str, row_idx: int, item_code: str) -> None:
    """Pick an item in #enq-grid or #po-grid using the .item-pick / .item-menu combobox."""
    inp = page.locator(f"#{section_id}-grid input[data-code='{row_idx}']")
    inp.click()
    inp.fill(item_code)
    menu_btn = page.locator(f"#{section_id} .item-menu button[data-pick='{item_code}']")
    if menu_btn.count() > 0 and menu_btn.first.is_visible():
        menu_btn.first.dispatch_event("mousedown")
    else:
        inp.press("Enter")
    page.wait_for_timeout(150)


def open_browse_drawer(page: Page, section_id: str) -> None:
    btn = page.locator(f"#{section_id} .erp-wiz-browse, #{section_id} .erp-browse-header-btn")
    btn.first.click()
    page.locator("#erp-doc-register-drawer:not([hidden])").wait_for(state="visible", timeout=5000)
    page.wait_for_timeout(250)


def verify_screen_layout_hygiene(
    page: Page,
    monitor: HygieneMonitor,
    label: str,
    reachable_selectors: list[str] | None = None,
) -> None:
    """Run standard hygiene + overflow + duplicate-ID + optional reachability checks."""
    monitor.assert_clean(label)
    assert_no_horizontal_overflow(page, label)
    assert_no_duplicate_ids(page, label)
    if reachable_selectors:
        from assertions import assert_controls_reachable
        assert_controls_reachable(page, reachable_selectors, label)


def today_iso() -> str:
    from datetime import date
    return date.today().isoformat()


def api_get_json(page: Page, path: str) -> dict[str, Any]:
    resp = page.request.get(path)
    if not resp.ok:
        raise AssertionError(f"GET {path} failed with HTTP {resp.status}")
    return resp.json()


def api_post_json(page: Page, path: str, payload: dict[str, Any]) -> dict[str, Any]:
    resp = page.request.post(
        path,
        data=json.dumps(payload),
        headers={"Content-Type": "application/json"},
    )
    if not resp.ok:
        raise AssertionError(f"POST {path} failed with HTTP {resp.status}: {resp.text()[:200]}")
    return resp.json()


def resolve_master_context(page: Page) -> dict[str, Any]:
    """Resolve live DB IDs for E2E-MASTER-* records via authenticated GET APIs."""
    po_bundle = api_get_json(page, "/api/po?new=1")
    dc_bundle = api_get_json(page, "/api/dc?new=1")

    vendors = po_bundle.get("vendors") or []
    vendor = next((v for v in vendors if v.get("name") == MASTER_DATA["vendor_name"]), vendors[0] if vendors else None)
    if not vendor:
        raise AssertionError("No active vendor available for E2E tests")

    customers = dc_bundle.get("customers") or []
    cust_intra = next(
        (c for c in customers if c.get("name") == MASTER_DATA["cust_intra_name"]),
        customers[0] if customers else None,
    )
    cust_inter = next(
        (c for c in customers if c.get("name") == MASTER_DATA["cust_inter_name"]),
        cust_intra,
    )
    if not cust_intra:
        raise AssertionError("No active customer available for E2E tests")

    items = po_bundle.get("items") or dc_bundle.get("items") or []
    item1 = next((it for it in items if it.get("code") == MASTER_DATA["item1_code"]), items[0] if items else None)
    item2 = next((it for it in items if it.get("code") == MASTER_DATA["item2_code"]), item1)
    if not item1:
        raise AssertionError("No active item available for E2E tests")

    stores = dc_bundle.get("stores") or []
    store1 = next((s for s in stores if s.get("name") == MASTER_DATA["store1_name"]), stores[0] if stores else None)
    store2 = next((s for s in stores if s.get("name") == MASTER_DATA["store2_name"]), store1)

    ccs = po_bundle.get("costCenters") or dc_bundle.get("costCenters") or []
    cc = next((c for c in ccs if c.get("name") == MASTER_DATA["cost_center_name"]), ccs[0] if ccs else None)

    currs = po_bundle.get("currencies") or []
    inr = next((c for c in currs if str(c.get("name", "")).upper() in ("RUPEES", "RS", "INR")), currs[0] if currs else None)
    usd = next((c for c in currs if str(c.get("name", "")).upper() == "USD"), inr)

    return {
        "vendorCode": vendor["code"],
        "vendorName": vendor["name"],
        "custIntraId": cust_intra["id"],
        "custIntraName": cust_intra["name"],
        "custInterId": cust_inter["id"],
        "custInterName": cust_inter["name"],
        "item1Id": item1["id"],
        "item1Code": item1["code"],
        "item1Name": item1["name"],
        "item2Id": item2["id"],
        "item2Code": item2["code"],
        "item2Name": item2["name"],
        "store1Id": store1["id"] if store1 else 1,
        "store1Name": store1["name"] if store1 else "",
        "store2Id": store2["id"] if store2 else 1,
        "store2Name": store2["name"] if store2 else "",
        "costCntrId": cc["id"] if cc else 1,
        "costCntrName": cc["name"] if cc else "",
        "inrCurrId": inr["id"] if inr else 1,
        "usdCurrId": usd["id"] if usd else 1,
    }


def api_create_enq(
    page: Page,
    tracker: RunTracker,
    doc_no: str,
    moq: float = 10,
    rate: float = 100,
    ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    m = ctx or resolve_master_context(page)
    res = api_post_json(page, "/api/enquiry/save", {
        "id": 0,
        "no": doc_no,
        "date": today_iso(),
        "vendorCode": m["vendorCode"],
        "attn": "E2E Purchase Contact",
        "remark": "E2E Enquiry Setup",
        "cert": True,
        "lines": [{
            "code": m["item1Code"],
            "name": m["item1Name"],
            "uom": "NOS",
            "moq": moq,
            "rate": rate,
        }],
    })
    if res.get("error"):
        raise AssertionError(f"api_create_enq failed: {res['error']}")
    note = res.get("note") or {}
    enq_id = note.get("id") or res.get("id")
    tracker.record("enqs", enq_id)
    return {"id": enq_id, "no": note.get("no") or doc_no}


def api_create_po(
    page: Page,
    tracker: RunTracker,
    doc_no: str,
    qty: float = 10,
    rate: float = 100,
    is_open: bool = False,
    is_sch: bool = False,
    ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    m = ctx or resolve_master_context(page)
    res = api_post_json(page, "/api/po/save", {
        "id": 0,
        "vendorCode": m["vendorCode"],
        "isOpenPo": is_open,
        "isSchPo": is_sch,
        "kindAttn": "E2E Supplier Desk",
        "no": doc_no,
        "date": today_iso(),
        "prNo": "",
        "prDate": None,
        "refQuoteNo": "",
        "refQuoteDate": None,
        "validFrom": today_iso(),
        "validTo": today_iso(),
        "costCntrId": m["costCntrId"],
        "currId": m["inrCurrId"],
        "isTestCert": False,
        "retrkRej": False,
        "remark": "E2E PO Setup",
        "body": "Standard terms",
        "lines": [] if is_sch else [{
            "code": m["item1Code"],
            "uom": "NOS",
            "qty": qty,
            "rate": rate,
            "discount": 0,
            "dueDate": today_iso(),
        }],
    })
    if res.get("error"):
        raise AssertionError(f"api_create_po failed: {res['error']}")
    note = res.get("note") or {}
    po_id = note.get("id") or res.get("id")
    tracker.record("pos", po_id)
    return {"id": po_id, "no": note.get("no") or doc_no}


def api_create_mfgpo(
    page: Page,
    tracker: RunTracker,
    doc_no: str,
    cust_id: int | None = None,
    qty: float = 10,
    rate: float = 100,
    is_open: bool = False,
    ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    m = ctx or resolve_master_context(page)
    cid = cust_id or m["custIntraId"]
    res = api_post_json(page, "/api/mfgpo/save", {
        "isNew": True,
        "poId": 0,
        "custId": cid,
        "isOpenPo": is_open,
        "isSchPo": False,
        "poNo": doc_no,
        "poDate": today_iso(),
        "validFrom": today_iso(),
        "validTo": today_iso(),
        "costCntrId": m["costCntrId"],
        "remark": "E2E Customer PO Setup",
        "payTerm": "30 Days",
        "tinPerc": 18,
        "cstPerc": 0,
        "purchVal": round(qty * rate * 1.18, 2),
        "currId": m["inrCurrId"],
        "todayVal": 1.0,
        "reTrkRej": False,
        "lines": [{
            "slno": 1,
            "itemId": m["item1Id"],
            "code": m["item1Code"],
            "name": m["item1Name"],
            "uom": "NOS",
            "qty": qty,
            "rate": rate,
            "discount": 0,
            "dueDate": today_iso(),
        }],
    })
    if res.get("error"):
        raise AssertionError(f"api_create_mfgpo failed: {res['error']}")
    note = res.get("note") or {}
    po_id = note.get("id") or note.get("poId") or res.get("poId")
    tracker.record("mfgpos", po_id)
    return {"id": po_id, "no": note.get("poNo") or doc_no}


def api_create_dc(
    page: Page,
    tracker: RunTracker,
    doc_no: str,
    cust_id: int | None = None,
    po_no: str = "",
    qty: float = 5,
    ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    m = ctx or resolve_master_context(page)
    cid = cust_id or m["custIntraId"]
    res = api_post_json(page, "/api/dc/save", {
        "isNew": True,
        "dcInvId": 0,
        "custId": cid,
        "storeId": m["store1Id"],
        "costCntrId": m["costCntrId"],
        "dcNo": doc_no,
        "dcDate": today_iso(),
        "poNo": po_no,
        "poDate": today_iso() if po_no else "",
        "girNo": "",
        "transport": "Road",
        "vehicleNo": "KA01E2E001",
        "transFrom": "Bengaluru",
        "transTo": "Customer Works",
        "dcSigned": False,
        "remark": "E2E DC Setup",
        "lines": [{
            "code": m["item1Code"],
            "name": m["item1Name"],
            "qty": qty,
            "remarks": "Batch E2E",
            "stkQty": "500",
            "poBalQty": str(qty),
        }],
    })
    if res.get("error"):
        raise AssertionError(f"api_create_dc failed: {res['error']}")
    note = res.get("note") or {}
    dc_id = note.get("id") or res.get("id")
    tracker.record("dcs", dc_id)
    return {"id": dc_id, "no": note.get("dcNo") or doc_no}


def api_create_quote(
    page: Page,
    tracker: RunTracker,
    doc_no: str,
    cust_id: int | None = None,
    moq: float = 5,
    rate: float = 120,
    ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    m = ctx or resolve_master_context(page)
    cid = cust_id or m["custIntraId"]
    res = api_post_json(page, "/api/quote/save", {
        "isNew": True,
        "quoteId": 0,
        "custId": cid,
        "kindAttn": "Procurement Manager",
        "remark": "E2E Quote",
        "quoteNo": doc_no,
        "quoteDate": today_iso(),
        "refEnqNo": "",
        "refEnqDate": today_iso(),
        "mfgOrLab": True,
        "body": "Ex-Works Bengaluru. Net 30 days.",
        "totVal": round(moq * rate, 2),
        "lines": [{
            "code": m["item1Code"],
            "name": m["item1Name"],
            "uom": "NOS",
            "moq": moq,
            "rate": rate,
        }],
    })
    if res.get("error"):
        raise AssertionError(f"api_create_quote failed: {res['error']}")
    note = res.get("note") or {}
    q_id = note.get("id") or res.get("quoteId")
    tracker.record("quotes", q_id)
    return {"id": q_id, "no": note.get("no") or doc_no}


def api_create_isolated_vendor(
    page: Page,
    tracker: RunTracker,
    name: str,
) -> dict[str, Any]:
    """Create a dedicated vendor with 0 open POs and register it for teardown."""
    v_data = api_get_json(page, "/api/vendor")
    existing = next((v for v in (v_data.get("vendors") or []) if v.get("name") == name), None)
    if existing:
        vid = int(existing["id"])
        tracker.record("vendors", {"id": vid, "name": name})
        return {"id": vid, "name": name}
    res = api_post_json(page, "/api/vendor", {
        "mode": "new",
        "id": int(v_data.get("nextId") or 1),
        "name": name,
        "addr": "E2E Isolated Vendor Address, Bengaluru 560058",
        "stateCode": "29",
        "stateName": "Karnataka",
        "gstin": "29AABCE1234F1Z5",
        "inactive": False,
        "confirmed": True,
    })
    if res.get("ok") is False or res.get("error"):
        raise AssertionError(f"api_create_isolated_vendor failed: {res}")
    vid = int(res.get("id") or 0)
    if not vid:
        after = api_get_json(page, "/api/vendor")
        match = next((v for v in (after.get("vendors") or []) if v.get("name") == name), None)
        vid = int(match["id"]) if match else 0
    if not vid:
        raise AssertionError(f"api_create_isolated_vendor did not resolve id for {name!r}")
    tracker.record("vendors", {"id": vid, "name": name})
    return {"id": vid, "name": name}


def api_create_isolated_customer(
    page: Page,
    tracker: RunTracker,
    name: str,
    state_code: str = "29",
    state_name: str = "Karnataka",
    gstin: str = "29AABCC1111F1Z2",
) -> dict[str, Any]:
    """Create a dedicated customer with 0 open Customer POs and register it for teardown."""
    c_data = api_get_json(page, "/api/customer")
    existing = next((c for c in (c_data.get("customers") or []) if c.get("name") == name), None)
    if existing:
        cid = int(existing["id"])
        tracker.record("customers", {"id": cid, "name": name})
        return {"id": cid, "name": name}
    res = api_post_json(page, "/api/customer", {
        "mode": "new",
        "id": int(c_data.get("nextId") or 1),
        "name": name,
        "addr": "E2E Isolated Customer Address, Industrial Estate",
        "stateCode": state_code,
        "stateName": state_name,
        "gstin": gstin,
        "inactive": False,
        "confirmed": True,
    })
    if res.get("ok") is False or res.get("error"):
        raise AssertionError(f"api_create_isolated_customer failed: {res}")
    cid = int(res.get("id") or 0)
    if not cid:
        after = api_get_json(page, "/api/customer")
        match = next((c for c in (after.get("customers") or []) if c.get("name") == name), None)
        cid = int(match["id"]) if match else 0
    if not cid:
        raise AssertionError(f"api_create_isolated_customer did not resolve id for {name!r}")
    tracker.record("customers", {"id": cid, "name": name})
    return {"id": cid, "name": name}


def collect_validation_messages(page: Page, dialogs: DialogTracker | None = None) -> list[str]:
    """Collect any visible validation/error messages from toasts, #info, inline alerts, or native dialogs."""
    msgs: list[str] = []
    if dialogs and dialogs.messages:
        msgs.extend(dialogs.messages)
    dom_msgs = page.evaluate(
        """() => {
            const out = [];
            const toast = document.getElementById('smart-toast-container');
            if (toast) {
                for (const child of toast.children) {
                    const txt = (child.innerText || child.textContent || '').trim();
                    if (txt) out.push(txt);
                }
            }
            const info = document.getElementById('info');
            if (info && !info.hidden) {
                const txt = (document.getElementById('info-text')?.textContent || info.innerText || '').trim();
                if (txt) out.push(txt);
            }
            for (const el of document.querySelectorAll('.erp-field-error, .erp-wiz-error, [role="alert"]')) {
                if (el.hidden) continue;
                const style = getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden') continue;
                const txt = (el.innerText || el.textContent || '').trim();
                if (txt) out.push(txt);
            }
            return out;
        }"""
    )
    for m in dom_msgs:
        if m and m not in msgs:
            msgs.append(m)
    return msgs


def ui_fill_and_save_enq(
    page: Page,
    tracker: RunTracker,
    doc_no: str,
    moq: str = "10",
    rate: str = "100",
) -> int:
    open_screen_via_sidebar(page, "purchase", "frmEnquiry", "enq")
    select_option_matching(page, "#enq-vendor", MASTER_DATA["vendor_name"])
    page.fill("#enq-no", doc_no)
    wizard_next(page, "enq")
    pick_enq_or_po_item(page, "enq", 0, MASTER_DATA["item1_code"])
    page.fill("#enq-grid input[data-moq='0']", moq)
    page.fill("#enq-grid input[data-rate='0']", rate)
    page.locator("#enq-grid input[data-rate='0']").dispatch_event("input")
    wizard_next(page, "enq")
    save_workflow_expect_post_save(page, "enq", "enq-save")
    enq_id = page.evaluate("() => Number(document.getElementById('enq-id')?.value || 0)")
    if not enq_id:
        res = api_get_json(page, f"/api/enquiry?no={doc_no}")
        enq_id = (res.get("note") or {}).get("id") or 0
    tracker.record("enqs", enq_id)
    return int(enq_id)


def ui_select_dc_in_invoice(page: Page, dc_no: str) -> None:
    """Check a DC in Sales Invoice using M4 DC Checklist Cards or fallback <select multiple>."""
    cards = page.locator("#invmfg-dc-checklist .erp-dc-card")
    if cards.count() > 0:
        matching = cards.filter(has_text=dc_no)
        if matching.count() > 0:
            chk = matching.first.locator("input[type='checkbox']")
            if chk.count() > 0:
                chk.check()
            else:
                matching.first.click()
            page.wait_for_timeout(200)
            return
    selected = page.evaluate(
        """(targetNo) => {
            const sel = document.getElementById('invmfg-dcs');
            if (!sel) return false;
            let found = false;
            for (const opt of sel.options) {
                if (opt.textContent.includes(targetNo)) {
                    opt.selected = true;
                    found = true;
                }
            }
            if (found) sel.dispatchEvent(new Event('change', { bubbles: true }));
            return found;
        }""",
        dc_no,
    )
    if not selected:
        raise AssertionError(f"DC {dc_no!r} not found in #invmfg-dc-checklist or #invmfg-dcs")
    page.wait_for_timeout(250)


def ui_pick_grn_item(page: Page, row_idx: int, item_code: str) -> None:
    """Pick an item in GRN Step 2 supporting both M3 .item-pick combobox and baseline <select>."""
    row = page.locator("#grn-items-body tr").nth(row_idx)
    pick_input = row.locator(".item-pick input, input[data-code]")
    if pick_input.count() > 0:
        pick_input.first.click()
        pick_input.first.fill(item_code)
        menu_btn = page.locator(f"#grn .item-menu button[data-pick='{item_code}']")
        if menu_btn.count() > 0 and menu_btn.first.is_visible():
            menu_btn.first.dispatch_event("mousedown")
        else:
            pick_input.first.press("Enter")
        page.wait_for_timeout(150)
        return
    sel = row.locator("select")
    val = sel.evaluate(
        """(el, code) => {
            const opt = Array.from(el.options).find((o) => o.textContent.trim().toUpperCase().includes(code.toUpperCase()));
            return opt ? opt.value : '';
        }""",
        item_code,
    )
    if not val:
        raise AssertionError(f"Item {item_code!r} not found in GRN row {row_idx} select")
    sel.select_option(val)
    page.wait_for_timeout(150)


def ui_pick_quote_item(page: Page, row_idx: int, item_code: str) -> None:
    """Pick an item in Quote Step 2 supporting both M4 .item-pick and baseline datalist input."""
    row = page.locator("#quote-grid-body tr").nth(row_idx)
    inp = row.locator("[data-field='code'], .item-pick input, input[data-code]").first
    inp.click()
    inp.fill(item_code)
    menu_btn = page.locator(f"#quote .item-menu button[data-pick='{item_code}']")
    if menu_btn.count() > 0 and menu_btn.first.is_visible():
        menu_btn.first.dispatch_event("mousedown")
    else:
        inp.press("Tab")
    page.wait_for_timeout(180)

