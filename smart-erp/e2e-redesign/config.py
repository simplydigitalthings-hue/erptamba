"""Configuration, viewport presets, master-data constants, and §8 contract registry."""

from __future__ import annotations

import os
import re
import secrets
import shutil
import sys
from pathlib import Path
from urllib.parse import urlparse

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

SMART_ERP_DIR = PACKAGE_DIR.parent

E2E_HOST = os.getenv("E2E_HOST", "127.0.0.1")
E2E_PORT = int(os.getenv("E2E_PORT", "3199"))
E2E_BASE_URL = os.getenv("E2E_BASE_URL", f"http://{E2E_HOST}:{E2E_PORT}").rstrip("/")
E2E_DATABASE_URL = os.getenv(
    "E2E_DATABASE_URL",
    "postgres://smart:smart@127.0.0.1:5434/smart",
)
E2E_REUSE_SERVER = os.getenv("E2E_REUSE_SERVER", "0").strip() == "1"

_parsed_db = urlparse(E2E_DATABASE_URL)
DB_HOST = _parsed_db.hostname or "127.0.0.1"
DB_PORT = int(_parsed_db.port or 5434)

E2E_USER = os.getenv("E2E_USER", "CHECK26")
E2E_PASS = os.getenv("E2E_PASS", "CTY9J")
E2E_YEAR = os.getenv("E2E_YEAR", "").strip()

VIEWPORT_DESKTOP = {"width": 1280, "height": 800}
VIEWPORT_TABLET = {"width": 768, "height": 1024}
VIEWPORT_MOBILE = {"width": 390, "height": 844}

CHROME_PATHS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
]
EDGE_PATHS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]

DEFAULT_RUN_ID = os.getenv("E2E_RUN_ID", "").strip() or secrets.token_hex(3).upper()

MASTER_DATA = {
    "vendor_name": "E2E-MASTER-VEND-01",
    "vendor_addr": "42 Foundry Industrial Estate, Peenya, Bengaluru 560058",
    "cust_intra_name": "E2E-MASTER-CUST-INTRA-29",
    "cust_intra_addr": "18 Precision Valve Park, Bommasandra, Bengaluru 560099",
    "cust_intra_state": "29",
    "cust_inter_name": "E2E-MASTER-CUST-INTER-27",
    "cust_inter_addr": "77 Chakan MIDC Phase II, Pune 410501",
    "cust_inter_state": "27",
    "item1_code": "E2E-ITEM-01",
    "item1_name": "E2E Brass Valve Body 25mm",
    "item1_rate": 100.0,
    "item2_code": "E2E-ITEM-02",
    "item2_name": "E2E Forged Spindle Assembly",
    "item2_rate": 250.0,
    "measure_code": "NOS",
    "measure_name": "Numbers",
    "category_name": "E2E-MASTER-CAT",
    "store1_name": "E2E-MASTER-STORE-01",
    "store2_name": "E2E-MASTER-STORE-02",
    "cost_center_name": "E2E-MASTER-CC-01",
    "curr_inr_name": "Rupees",
    "curr_fx_name": "USD",
    "curr_fx_rate": 84.50,
}


def resolve_browser_channel() -> str:
    """Return preferred Playwright channel ('chrome' or fallback 'msedge')."""
    env_channel = os.getenv("E2E_BROWSER_CHANNEL", "").strip()
    if env_channel:
        return env_channel
    for path in CHROME_PATHS:
        if Path(path).exists():
            return "chrome"
    if shutil.which("chrome"):
        return "chrome"
    for path in EDGE_PATHS:
        if Path(path).exists():
            return "msedge"
    if shutil.which("msedge"):
        return "msedge"
    return "chrome"


def make_run_id() -> str:
    return DEFAULT_RUN_ID


def unique_doc_no(prefix: str, run_id: str | None = None, seq: int = 1) -> str:
    rid = run_id or make_run_id()
    clean = re.sub(r"[^A-Za-z0-9]", "", prefix).upper()[:8]
    return f"E2E-{rid}-{clean}-{seq:02d}"


# UX_REDESIGN_PLAN.md §8.1 Preserved DOM IDs & Selectors
CONTRACT_IDS_8_1 = {
    "shell": [
        "#login-window", "#login-form", "#username", "#password", "#year",
        "#main-window", "header.main-bar", "#chevron", "#btn-cmd-palette",
        "#topbar-user-pill", "#btn-toggle-theme", "#btn-toggle-dashboard",
        "#topbar-btn-guide", "#manufacturer-setup-trigger", "nav.sidebar",
        "#sidebar-filter", "#sidebar-favorites", "#btn-menu-guide", "#exit",
        "#erp-tab-strip", "#dashboard-cockpit", "#cmd-palette-modal", "#ask",
        "#info", "#smart-toast-container", "#print-preview-modal",
    ],
    "wizard_browse_post_save": [
        "#erp-doc-register-drawer", "#erp-reg-query", "#erp-reg-year",
        "#erp-reg-count", "#erp-reg-tbody", "#erp-reg-close",
        "#erp-post-save-modal", "#erp-ps-title", "#erp-ps-sub",
        "#erp-ps-print", "#erp-ps-print-continue", "#erp-ps-continue",
        "#erp-ps-stay", "#erp-ps-close", ".erp-wizard-bar",
        ".erp-wiz-step-btn", ".erp-wiz-error", ".erp-wiz-browse",
    ],
    "enq": [
        "#enq", "#enq-vendor", "#enq-prefix", "#enq-no", "#enq-date",
        "#enq-attn", "#enq-remark", "#enq-cert", "#enq-total", "#enq-grid",
        "#enq-btn-add-line", "#enq-new", "#enq-save", "#enq-modify",
        "#enq-delete", "#enq-to-po", "#enq-print", "#enq-close",
        "#enq-btn-close-top",
    ],
    "po": [
        "#po", "#po-vendor", "#po-prefix", "#po-no", "#po-date",
        "#po-cost-center", "#po-curr", "#po-today-val", "#po-enquiry",
        "#po-open", "#po-sch", "#po-pr-no", "#po-pr-date", "#po-quote-no",
        "#po-quote-date", "#po-valid-from", "#po-valid-to", "#po-cert",
        "#po-retrk", "#po-remark", "#po-terms", "#po-total",
        "#po-status-badge", "#po-grid", "#po-btn-add-line", "#po-new",
        "#po-save", "#po-modify", "#po-delete", "#po-print", "#po-pdf",
        "#po-notify", "#po-close", "#po-btn-close-x",
    ],
    "grn": [
        "#grn", "#grn-purch-id", "#grn-date-time", "#grn-vendor", "#grn-store",
        "#grn-dc-no", "#grn-dc-date", "#grn-po-no", "#grn-po-date",
        "#grn-cost-cntr", "#grn-transport", "#grn-vehicle", "#grn-trans-from",
        "#grn-trans-to", "#grn-type", "#grn-remarks", "#grn-items-table",
        "#grn-items-body", "#grn-btn-add-line", "#grn-btn-new",
        "#grn-btn-save", "#grn-btn-modify", "#grn-btn-delete",
        "#grn-btn-print", "#grn-btn-close", "#grn-btn-x",
    ],
    "quote": [
        "#quote", "#quote-cust", "#quote-prefix", "#quote-no", "#quote-date",
        "#quote-opt-mfg", "#quote-opt-lab", "#quote-kind-attn",
        "#quote-ref-enq-no", "#quote-ref-enq-date", "#quote-rem",
        "#quote-tot-val", "#quote-terms", "#quote-grid", "#quote-grid-body",
        "#quote-btn-add-line", "#quote-btn-new", "#quote-btn-save",
        "#quote-btn-modify", "#quote-btn-delete", "#quote-btn-print",
        "#quote-btn-close", "#quote-btn-x",
    ],
    "dc": [
        "#dc", "#dc-cust", "#dc-no", "#dc-date", "#dc-store", "#dc-cost",
        "#dc-po-no", "#dc-po-date", "#dc-preformat", "#dc-transport",
        "#dc-vehicle", "#dc-from", "#dc-to", "#dc-gir-no", "#dc-signed",
        "#dc-rem", "#dc-grid", "#dc-grid-body", "#dc-btn-add-line",
        "#dc-btn-new", "#dc-btn-save", "#dc-btn-modify", "#dc-btn-delete",
        "#dc-btn-print", "#dc-btn-pdf", "#dc-btn-notify", "#dc-btn-eway",
        "#dc-btn-mtc", "#dc-btn-packing", "#dc-btn-close", "#dc-btn-x",
    ],
    "invoice-mfg": [
        "#invoice-mfg", "#invmfg-cust", "#invmfg-alt-cust", "#invmfg-dcs",
        "#invmfg-no", "#invmfg-date", "#invmfg-time", "#invmfg-curr",
        "#invmfg-payterm", "#invmfg-pf-perc", "#invmfg-pf-rs",
        "#invmfg-other-chrg", "#invmfg-tot-val", "#invmfg-gst-panel",
        "#invmfg-pos-state", "#invmfg-supply-nature", "#invmfg-taxable-amt",
        "#invmfg-tot-gst", "#invmfg-cgst-amt", "#invmfg-sgst-amt",
        "#invmfg-igst-amt", "#invmfg-round-off", "#invmfg-grid",
        "#invmfg-grid-body", "#invmfg-btn-tax-print", "#invmfg-btn-pdf",
        "#invmfg-btn-notify", "#invmfg-btn-exp-print",
        "#invmfg-btn-gst-portal", "#invmfg-btn-mtc", "#invmfg-btn-packing",
        "#invmfg-btn-new", "#invmfg-btn-save", "#invmfg-btn-delete",
        "#invmfg-btn-eou", "#invmfg-btn-debit", "#invmfg-btn-close",
        "#invmfg-btn-x",
    ],
}

# UX_REDESIGN_PLAN.md §8.2 New & Modified Contracts (M1-M4)
CONTRACT_ADDITIONS_8_2 = [
    "#topbar-user-menu-wrap", "#topbar-user-menu", "#topbar-user-name",
    "#topbar-user-meta", "#nav-btn-cockpit", ".nav-domain-group[data-domain]",
    ".nav-domain-btn", ".nav-domain-body", ".erp-panel-parked",
    ".erp-workspace-modal", "#enq-id", ".erp-doc-status-pill",
    ".erp-next-step-hint", ".erp-more-actions-btn", ".erp-more-actions-menu",
    "[data-proxy-for]", ".erp-optional-group", ".erp-field-error",
    "#grn-lock-banner", "#invmfg-dc-checklist", ".erp-dc-card",
    ".invmfg-line-qty", ".erp-dc-step3-panel", ".erp-invmfg-step3-panel",
    ".erp-reg-chips", ".erp-reg-pagination", "#erp-ps-summary",
    "#erp-ps-new-another",
]
