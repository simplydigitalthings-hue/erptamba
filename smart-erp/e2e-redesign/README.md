# Tamba Smart-ERP UI/UX Redesign — E2E & Viewport Verification Suite

Opaque-box Playwright verification suite covering all 11 redesign feature areas across Desktop (`1280x800`), Tablet (`768x1024`), and Narrow (`390x844`) viewports (**130 tests total**: `59` Tier 1 + `55` Tier 2 + `10` Tier 3 + `6` Tier 4).

## Prerequisites
- **PostgreSQL 16 (Docker)** listening on `127.0.0.1:5434` (`postgres://smart:smart@127.0.0.1:5434/smart`):
  ```powershell
  cd "f:\GITHUB COPY REPLIT\smart-erp"
  docker compose up -d
  ```
- **Node.js v24+** with `smart-erp/node_modules` installed (`pg` used by `db_preflight.py`).
- **Python 3.12+** with Playwright (`playwright==1.58.0`) and system Google Chrome (`channel="chrome"`, automatic fallback `"msedge"`).

## Running the Suite

> **Note on Directory Name (`e2e-redesign` vs `e2e_redesign`):**
> Because the directory name `e2e-redesign` contains a hyphen, Python's `-m e2e_redesign.*` syntax cannot import it directly without an underscore package path. All entrypoints add `e2e-redesign/` to `sys.path` automatically, so invoke via either direct script path or `PYTHONPATH=e2e-redesign python -m ...` from `f:\GITHUB COPY REPLIT\smart-erp`:

```powershell
# 1. List all 130 test specs
python e2e-redesign/run_e2e.py --list
# or:
$env:PYTHONPATH="e2e-redesign"; python -m run_e2e --list

# 2. Validate 130 unique IDs, §8.1/§8.2 contracts, and zero tests/ coupling
python e2e-redesign/run_e2e.py --validate-contracts

# 3. Run standalone DB preflight & E2E-MASTER-* seed check
python e2e-redesign/db_preflight.py

# 4. Run full suite (all 130 tests) or a single tier / filter
python e2e-redesign/run_e2e.py --tier all
python e2e-redesign/run_e2e.py --tier 1
python e2e-redesign/run_e2e.py --tier 2 --filter T2-INV
python e2e-redesign/run_e2e.py --tier 4 --headed
```

## CLI Flags
- `--tier 1|2|3|4|all` — Select test tier (default: `all`).
- `--filter <substring|regex>` — Match test ID, area, or title.
- `--headed` — Launch Chrome visibly instead of headless.
- `--list` — Print all matching test IDs and counts without running browser tests.
- `--validate-contracts` — Verify 130 unique test IDs, non-stubbed AST bodies, §8.1/§8.2 contract coverage, and zero `smart-erp/tests/` references.
- `--report-dir <dir>` — Custom output directory for `latest_e2e_summary.json` / `.md` (default: `e2e-redesign/reports`).

## Environment Variables
| Variable | Default | Purpose |
|---|---|---|
| `E2E_PORT` | `3199` | Isolated Node server port |
| `E2E_BASE_URL` | `http://127.0.0.1:3199` | Target URL (useful with `E2E_REUSE_SERVER=1`) |
| `E2E_DATABASE_URL` | `postgres://smart:smart@127.0.0.1:5434/smart` | PostgreSQL 16 connection string |
| `E2E_USER` | `CHECK26` | Standalone login username |
| `E2E_PASS` | `CTY9J` | Standalone login password |
| `E2E_YEAR` | *(auto-detect current FY)* | Optional FY override (e.g. `2026-27`) |
| `E2E_REUSE_SERVER` | `0` | Set `1` to reuse an already-running server at `E2E_BASE_URL` |
| `E2E_BROWSER_CHANNEL` | *(auto `chrome` -> `msedge`)* | Override Playwright browser channel |
