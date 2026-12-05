"""Unified CLI runner, contract validator, and reporting engine for e2e-redesign."""

from __future__ import annotations

import argparse
import ast
import json
import re
import sys
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PACKAGE_DIR = Path(__file__).resolve().parent
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

from browser_harness import BrowserSessionManager  # noqa: E402
from config import (  # noqa: E402
    CONTRACT_ADDITIONS_8_2,
    CONTRACT_IDS_8_1,
    SMART_ERP_DIR,
    make_run_id,
)
from db_preflight import PreflightError, run_db_preflight  # noqa: E402
from server_harness import ServerHarness, ServerStartupError  # noqa: E402
from tier1_features import TIER1_TESTS  # noqa: E402
from tier2_boundaries import TIER2_TESTS  # noqa: E402
from tier3_pairwise import TIER3_TESTS  # noqa: E402
from tier4_scenarios import TIER4_TESTS  # noqa: E402

ALL_TESTS: list[dict[str, Any]] = [
    *TIER1_TESTS,
    *TIER2_TESTS,
    *TIER3_TESTS,
    *TIER4_TESTS,
]


def filter_tests(tier: str, pattern: str | None) -> list[dict[str, Any]]:
    if tier == "all":
        selected = list(ALL_TESTS)
    else:
        tier_num = int(tier)
        selected = [t for t in ALL_TESTS if t["tier"] == tier_num]
    if pattern:
        try:
            rx = re.compile(pattern, re.IGNORECASE)
            selected = [
                t for t in selected
                if rx.search(t["id"]) or rx.search(t["area"]) or rx.search(t["title"])
            ]
        except re.error:
            needle = pattern.lower()
            selected = [
                t for t in selected
                if needle in t["id"].lower() or needle in t["area"].lower() or needle in t["title"].lower()
            ]
    return selected


def cmd_list(tier: str, pattern: str | None) -> int:
    tests = filter_tests(tier, pattern)
    counts = {1: 0, 2: 0, 3: 0, 4: 0}
    for t in tests:
        counts[t["tier"]] += 1
        print(f"{t['id']:12s} | Tier {t['tier']} | {t['area']:36s} | {t['title']}")
    print("-" * 96)
    print(
        f"Total listed: {len(tests)} "
        f"(Tier 1: {counts[1]}, Tier 2: {counts[2]}, Tier 3: {counts[3]}, Tier 4: {counts[4]})"
    )
    return 0


def cmd_validate_contracts() -> int:
    errors: list[str] = []

    # 1. Exact counts & uniqueness
    expected_counts = {1: 59, 2: 55, 3: 10, 4: 6}
    actual_counts = {1: len(TIER1_TESTS), 2: len(TIER2_TESTS), 3: len(TIER3_TESTS), 4: len(TIER4_TESTS)}
    if actual_counts != expected_counts:
        errors.append(f"Tier count mismatch: expected {expected_counts}, got {actual_counts}")

    seen_ids: set[str] = set()
    for t in ALL_TESTS:
        tid = t["id"]
        if tid in seen_ids:
            errors.append(f"Duplicate test ID: {tid}")
        seen_ids.add(tid)
        fn = t["fn"]
        if not callable(fn):
            errors.append(f"Test {tid} fn is not callable")

    if len(seen_ids) != 130:
        errors.append(f"Expected 130 unique test IDs, found {len(seen_ids)}")

    # 2. Check no stubbed / trivial test bodies in tier*.py
    for fname in ("tier1_features.py", "tier2_boundaries.py", "tier3_pairwise.py", "tier4_scenarios.py"):
        fpath = PACKAGE_DIR / fname
        tree = ast.parse(fpath.read_text(encoding="utf-8"), filename=str(fpath))
        for node in tree.body:
            if isinstance(node, ast.FunctionDef) and node.name.startswith("t"):
                non_doc = [
                    st for st in node.body
                    if not (isinstance(st, ast.Expr) and isinstance(st.value, ast.Constant) and isinstance(st.value.value, str))
                ]
                if not non_doc or (len(non_doc) == 1 and isinstance(non_doc[0], (ast.Pass, ast.Return))):
                    errors.append(f"Stubbed test body detected in {fname}:{node.name}")

    # 3. Verify §8.1 preserved IDs against smart-erp/public/
    public_dir = SMART_ERP_DIR / "public"
    public_blob = ""
    if public_dir.exists():
        chunks = []
        for p in public_dir.rglob("*"):
            if p.is_file() and p.suffix.lower() in (".html", ".js"):
                chunks.append(p.read_text(encoding="utf-8", errors="replace"))
        public_blob = "\n".join(chunks)

    missing_8_1: list[str] = []
    for group, sels in CONTRACT_IDS_8_1.items():
        for sel in sels:
            if sel.startswith("#"):
                raw_id = sel[1:]
                if f'id="{raw_id}"' not in public_blob and f"id='{raw_id}'" not in public_blob and f'"{raw_id}"' not in public_blob and f"'{raw_id}'" not in public_blob:
                    missing_8_1.append(f"{group}:{sel}")
    if missing_8_1:
        errors.append(f"Missing §8.1 contract IDs in public/: {missing_8_1}")

    # Check §8.2 additions presence (informational — M1-M4 may be in progress)
    present_8_2 = []
    pending_8_2 = []
    for sel in CONTRACT_ADDITIONS_8_2:
        token = sel.lstrip("#.").split("[")[0]
        if token in public_blob:
            present_8_2.append(sel)
        else:
            pending_8_2.append(sel)

    # 4. Zero forbidden references to smart-erp/tests/ inside e2e-redesign/*.py
    forbidden_hits: list[str] = []
    for py_file in PACKAGE_DIR.glob("*.py"):
        if py_file.name == "run_e2e.py":
            continue
        txt = py_file.read_text(encoding="utf-8", errors="replace")
        if re.search(r"(smart-erp[/\\]tests|['\"]tests[/\\])", txt):
            forbidden_hits.append(py_file.name)
    if forbidden_hits:
        errors.append(f"Forbidden smart-erp/tests reference found in: {forbidden_hits}")

    report = {
        "unique_test_ids": len(seen_ids),
        "tier_counts": actual_counts,
        "contract_8_1_verified": len(missing_8_1) == 0,
        "contract_8_2_present_count": len(present_8_2),
        "contract_8_2_pending_count": len(pending_8_2),
        "contract_8_2_pending_items": pending_8_2,
        "forbidden_tests_refs": forbidden_hits,
        "errors": errors,
    }
    print(json.dumps(report, indent=2))
    return 0 if not errors else 1


def write_reports(report_dir: Path, payload: dict[str, Any]) -> tuple[Path, Path]:
    report_dir.mkdir(parents=True, exist_ok=True)
    json_path = report_dir / "latest_e2e_summary.json"
    md_path = report_dir / "latest_e2e_summary.md"
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    lines = [
        "# E2E Redesign Test Run Summary",
        f"- **Timestamp (UTC)**: {payload['timestamp']}",
        f"- **Run ID**: `{payload['run_id']}`",
        f"- **Tier**: `{payload['tier']}`",
        f"- **Passed / Total**: `{payload['passed']} / {payload['total']}`",
        f"- **Failed**: `{payload['failed']}`",
        "",
        "| ID | Tier | Area | Status | Duration (s) | Error |",
        "|---|---:|---|---|---:|---|",
    ]
    for r in payload["results"]:
        err = (r.get("error") or "").replace("\n", " ").replace("|", "\\|")[:140]
        lines.append(
            f"| `{r['id']}` | {r['tier']} | {r['area']} | **{r['status']}** | {r['duration_s']:.2f} | {err} |"
        )
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return json_path, md_path


def run_suite(args: argparse.Namespace) -> int:
    tests = filter_tests(args.tier, args.filter)
    if not tests:
        print("No tests matched filter.", file=sys.stderr)
        return 2

    run_id = make_run_id()
    try:
        preflight = run_db_preflight(seed_masters=True)
    except PreflightError as exc:
        print(f"[PREFLIGHT FAILED] {exc}", file=sys.stderr)
        return 2

    for diag in preflight.diagnostics:
        print(f"[PREFLIGHT DIAGNOSTIC] {diag}", file=sys.stderr)

    results: list[dict[str, Any]] = []
    passed = 0
    failed = 0

    try:
        with ServerHarness() as srv:
            with BrowserSessionManager(base_url=srv.base_url, headed=args.headed) as mgr:
                mgr.authenticate_once()
                for test in tests:
                    tid = test["id"]
                    t0 = time.monotonic()
                    status = "PASS"
                    err_text = ""
                    try:
                        test["fn"](mgr, run_id)
                        passed += 1
                    except Exception as exc:
                        status = "FAIL"
                        failed += 1
                        err_text = f"{type(exc).__name__}: {exc}\n{traceback.format_exc(limit=4)}"
                    dur = time.monotonic() - t0
                    results.append({
                        "id": tid,
                        "tier": test["tier"],
                        "area": test["area"],
                        "title": test["title"],
                        "status": status,
                        "duration_s": round(dur, 3),
                        "error": err_text,
                    })
                    print(f"[{status}] {tid} ({dur:.2f}s) - {test['title']}")
                    if err_text:
                        print(f"       -> {err_text.splitlines()[0]}")
    except (ServerStartupError, PreflightError) as exc:
        print(f"[HARNESS ERROR] {exc}", file=sys.stderr)
        return 2

    summary = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "run_id": run_id,
        "tier": args.tier,
        "filter": args.filter,
        "total": len(results),
        "passed": passed,
        "failed": failed,
        "preflight_diagnostics": preflight.diagnostics,
        "results": results,
    }
    report_dir = Path(args.report_dir) if args.report_dir else (PACKAGE_DIR / "reports")
    json_p, md_p = write_reports(report_dir, summary)
    print(f"\nCompleted {passed}/{len(results)} passed ({failed} failed). Reports: {json_p}, {md_p}")
    return 0 if failed == 0 and passed == len(results) else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="run_e2e.py",
        description="Tamba Smart-ERP UI/UX Redesign E2E & Viewport Verification Runner (130 Tests)",
    )
    parser.add_argument("--tier", choices=["1", "2", "3", "4", "all"], default="all", help="Test tier to run")
    parser.add_argument("--filter", default=None, help="Substring or regex filter on test ID, area, or title")
    parser.add_argument("--headed", action="store_true", help="Run browser visibly (non-headless)")
    parser.add_argument("--list", action="store_true", help="List all matching tests without executing")
    parser.add_argument("--validate-contracts", action="store_true", help="Validate 130 test IDs, §8 contracts, and isolation")
    parser.add_argument("--report-dir", default=None, help="Directory for JSON/MD run summaries (default: e2e-redesign/reports)")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.validate_contracts:
        return cmd_validate_contracts()
    if args.list:
        return cmd_list(args.tier, args.filter)
    return run_suite(args)


if __name__ == "__main__":
    raise SystemExit(main())
