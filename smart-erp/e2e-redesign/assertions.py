"""Runtime hygiene, viewport overflow, reachability, touch-target, and DOM assertions."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable


@dataclass
class HygieneMonitor:
    """Attaches to a Playwright Page to record console errors, page errors, and 5xx HTTP responses."""

    page: object
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    http_5xx: list[str] = field(default_factory=list)

    def __post_init__(self) -> None:
        self.page.on("console", self._on_console)
        self.page.on("pageerror", self._on_pageerror)
        self.page.on("response", self._on_response)

    def _on_console(self, msg) -> None:
        if msg.type == "error":
            self.console_errors.append(msg.text)

    def _on_pageerror(self, err) -> None:
        self.page_errors.append(str(err))

    def _on_response(self, resp) -> None:
        if resp.status >= 500:
            self.http_5xx.append(f"{resp.status} {resp.request.method} {resp.url}")

    def reset(self) -> None:
        self.console_errors.clear()
        self.page_errors.clear()
        self.http_5xx.clear()

    def assert_clean(self, label: str = "") -> None:
        problems: list[str] = []
        if self.console_errors:
            problems.append(f"console.error ({len(self.console_errors)}): {self.console_errors[:3]}")
        if self.page_errors:
            problems.append(f"pageerror ({len(self.page_errors)}): {self.page_errors[:3]}")
        if self.http_5xx:
            problems.append(f"HTTP >=500 ({len(self.http_5xx)}): {self.http_5xx[:3]}")
        if problems:
            prefix = f"[{label}] " if label else ""
            raise AssertionError(prefix + " | ".join(problems))


def assert_no_horizontal_overflow(page, label: str = "") -> None:
    """Verify document.documentElement.scrollWidth <= window.innerWidth."""
    metrics = page.evaluate(
        """() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            bodyScrollWidth: document.body ? document.body.scrollWidth : 0
        })"""
    )
    if metrics["scrollWidth"] > metrics["innerWidth"]:
        prefix = f"[{label}] " if label else ""
        raise AssertionError(
            f"{prefix}Horizontal overflow detected: scrollWidth={metrics['scrollWidth']} > innerWidth={metrics['innerWidth']}"
        )


def assert_controls_reachable(page, selectors: Iterable[str], label: str = "") -> None:
    """Verify each selector resolves to a visible control inside viewport and hit-testable via elementFromPoint."""
    selector_list = list(selectors)
    results = page.evaluate(
        """(sels) => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            return sels.map((sel) => {
                const el = document.querySelector(sel);
                if (!el) return { sel, status: 'missing' };
                const style = getComputedStyle(el);
                if (el.hidden || style.display === 'none' || style.visibility === 'hidden') {
                    return { sel, status: 'hidden' };
                }
                const rect = el.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) {
                    return { sel, status: 'zero_box', rect: { w: rect.width, h: rect.height } };
                }
                if (rect.left < -1 || rect.top < -1 || rect.right > vw + 1 || rect.bottom > vh + 1) {
                    return {
                        sel,
                        status: 'clipped_outside_viewport',
                        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
                        vw,
                        vh
                    };
                }
                const cx = Math.min(vw - 1, Math.max(1, rect.left + rect.width / 2));
                const cy = Math.min(vh - 1, Math.max(1, rect.top + rect.height / 2));
                const hit = document.elementFromPoint(cx, cy);
                const lbl = el.id ? document.querySelector(`label[for="${el.id}"]`) : el.closest('label');
                const ok = hit && (hit === el || el.contains(hit) || hit.contains(el) || (lbl && (hit === lbl || lbl.contains(hit))));
                if (!ok) {
                    return {
                        sel,
                        status: 'occluded',
                        hitTag: hit ? hit.tagName : null,
                        hitId: hit ? hit.id : null,
                        hitClass: hit ? hit.className : null
                    };
                }
                return { sel, status: 'ok', width: rect.width, height: rect.height };
            });
        }""",
        selector_list,
    )
    failures = [r for r in results if r["status"] != "ok"]
    if failures:
        prefix = f"[{label}] " if label else ""
        raise AssertionError(f"{prefix}Control reachability failures: {failures}")


def assert_tablet_touch_targets(
    page,
    selectors: Iterable[str],
    min_height: float = 36.0,
    primary_selectors: Iterable[str] = (),
    primary_min_height: float = 44.0,
    label: str = "",
) -> None:
    """Check touch-target minimum heights on tablet/touch viewports."""
    sel_list = list(selectors)
    prim_set = set(primary_selectors)
    rects = page.evaluate(
        """(sels) => sels.map((sel) => {
            const el = document.querySelector(sel);
            if (!el) return { sel, missing: true };
            const st = getComputedStyle(el);
            if (el.hidden || st.display === 'none' || st.visibility === 'hidden') {
                return { sel, hidden: true };
            }
            const r = el.getBoundingClientRect();
            return { sel, width: r.width, height: r.height };
        })""",
        sel_list,
    )
    failures = []
    for item in rects:
        if item.get("missing"):
            failures.append(f"{item['sel']}: missing")
            continue
        if item.get("hidden"):
            failures.append(f"{item['sel']}: hidden")
            continue
        req_h = primary_min_height if item["sel"] in prim_set else min_height
        if item["height"] < req_h - 0.5:
            failures.append(f"{item['sel']}: height={item['height']:.1f}px < {req_h:.1f}px")
    if failures:
        prefix = f"[{label}] " if label else ""
        raise AssertionError(f"{prefix}Touch-target violations: {failures}")


def assert_no_duplicate_ids(page, label: str = "") -> None:
    """Verify zero duplicate element IDs exist in the live DOM."""
    dups = page.evaluate(
        """() => {
            const counts = new Map();
            for (const el of document.querySelectorAll('[id]')) {
                const id = el.id;
                if (!id) continue;
                counts.set(id, (counts.get(id) || 0) + 1);
            }
            return Array.from(counts.entries()).filter(([, c]) => c > 1);
        }"""
    )
    if dups:
        prefix = f"[{label}] " if label else ""
        raise AssertionError(f"{prefix}Duplicate DOM IDs found: {dups[:10]}")


def assert_tabular_nums(page, selector: str, label: str = "") -> None:
    """Verify numeric/document-number element uses monospace/tabular-nums styling."""
    info = page.evaluate(
        """(sel) => {
            const el = document.querySelector(sel);
            if (!el) return { missing: true };
            const cs = getComputedStyle(el);
            return {
                missing: false,
                fontVariantNumeric: cs.fontVariantNumeric,
                fontFamily: cs.fontFamily,
                className: el.className
            };
        }""",
        selector,
    )
    if info.get("missing"):
        raise AssertionError(f"[{label}] Missing element for tabular-nums check: {selector}")
    fvn = info.get("fontVariantNumeric", "")
    ff = info.get("fontFamily", "").lower()
    cls = info.get("className", "")
    if "tabular-nums" not in fvn and "mono" not in ff and "erp-num" not in cls and "mono" not in cls:
        raise AssertionError(
            f"[{label}] Expected tabular-nums or monospace on {selector}, got fontVariantNumeric={fvn!r}, fontFamily={ff!r}"
        )


def assert_wizard_step(
    page,
    section_id: str,
    expected_step_idx: int,
    expected_next_contains: str | None = None,
) -> None:
    """Verify wizard stepper active pill and optional Next-step hint."""
    state = page.evaluate(
        """(sid) => {
            const sec = document.getElementById(sid);
            if (!sec) return { missing: true };
            const btns = Array.from(sec.querySelectorAll('.erp-wiz-step-btn'));
            const activeIdx = btns.findIndex((b) => b.classList.contains('is-active') || b.getAttribute('aria-current') === 'step' || b.getAttribute('aria-selected') === 'true');
            const hint = sec.querySelector('.erp-next-step-hint');
            return {
                missing: false,
                stepCount: btns.length,
                activeIdx,
                hintText: hint ? hint.textContent.trim() : '',
                hintHidden: hint ? Boolean(hint.hidden) : true
            };
        }""",
        section_id,
    )
    if state.get("missing"):
        raise AssertionError(f"Section #{section_id} not found for wizard step check")
    if state["activeIdx"] != expected_step_idx:
        raise AssertionError(
            f"#{section_id} expected active step index {expected_step_idx}, got {state['activeIdx']}"
        )
    if expected_next_contains is not None:
        if expected_next_contains not in state["hintText"]:
            raise AssertionError(
                f"#{section_id} expected Next hint containing {expected_next_contains!r}, got {state['hintText']!r}"
            )
