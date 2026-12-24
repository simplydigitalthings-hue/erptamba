# Wave 4 — 1-Click Export Documentation Suite & Customer Order-Tracking Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a 1-Click Export Documentation Suite (Commercial Invoice FOB/CIF/DDP, Crate-wise Export Packing List, LUT/COO/RoHS Declarations, RoDTEP & Duty Drawback Calculator, and FX Realization Gain/Loss Tracker) plus a Zero-Login, Token-Scoped Customer Order-Tracking Portal where OEM/export buyers view live order progress and download printable Commercial Invoice, Packing List, and EN 10204 3.1 MTC documents.

**Architecture:** Add a dedicated `export-portal-engine.js` (pure calculation + HTML packet renderers + Postgres persistence/portal resolution) backed by 2 additive Postgres tables (`export_shipments`, `customer_portal_tokens`) in `db.js`. Wire RBAC-protected internal endpoints (`/api/export/*`, `/api/portal/tokens/*`) and strictly read-only, unauthenticated token-scoped public endpoints (`GET /track/:token`, `GET /api/public/track/:token`, `GET /api/public/track/:token/doc/:docType`) in `server.js`, plus a workspace screen `#export-portal-hub` (`public/export-portal.js`, `public/export-portal.css`) inside `<div class="stage">`.

**Tech Stack:** Node.js (native `http`, `node:test`, `node:crypto`), PostgreSQL (`pg` pool via `db.js`), vanilla ES6 frontend with Precision Cockpit `--pc-*` Dark/Light design tokens, Playwright for Dark/Light visual QA.

**Spec:** Inline Jamnagar Brass ERP Roadmap — Pillar 3 (Export, Dispatch & Commercial Operations: 1-Click Export Documentation Suite + Customer Portal & Order-Tracking Link).

## Global Constraints

- Never modify `smart-erp/public/styles.css`.
- Zero Unicode emojis anywhere in `smart-erp/public/` (enforced by `tests/de-emoji.test.cjs`).
- Zero prefilled dummy values or hidden numeric presets in UI forms (blank inputs with clean placeholders; calculations reflect explicit user inputs or live DB values).
- Workspace screen `#export-portal-hub` must sit inside `<div class="stage">`, carry `class="invmfg-window"` (not modal/dialog), call `window.toggleDashboard(false)` and `window.erpActivatePanel(panel)`, and close on `Escape`.
- Full Precision Cockpit `--pc-*` Dark & Light theme parity (`tally-whatsapp.css` / `brass-economics.css` token pattern, loaded after `precision-cockpit-theme.css`).
- Internal badge/kicker copy must be operational (e.g., `EXPORT & PORTAL`), never internal milestone names (`Wave 4`, `Pillar 3`).
- All Node DB tests must pass with `--test-concurrency=1` and use non-destructive cleanup (`try/finally` with isolated test rows).
- Public portal endpoints (`GET /track/:token`, `GET /api/public/track/:token*`) must NEVER leak internal costs, margins, scrap loss, vendor names, or other customers' orders — strictly scoped to the token's `(factory_id, year_label, customer_id, order_ref)` and active non-revoked/non-expired tokens.

## Review Focus

1. **Public portal token security & revocation**: Expired, revoked, or malformed tokens must return `404`/`410` without leaking whether a token existed, and must never expose internal cost/margin/vendor data or allow cross-customer IDOR via query params.
2. **Incoterm & FX realization math**: FOB vs CIF vs DDP totals must add freight/insurance cleanly without double-counting, RoDTEP + Drawback caps must evaluate to `0` when blank (no hidden preset %), and FX realization gain/loss (`(realizedRate - invoiceRate) * fxAmount`) must accurately distinguish gain vs loss.
3. **Printable export packet completeness & XSS safety**: Commercial Invoice, Export Packing List, LUT/COO/RoHS Declaration, and 3.1 MTC HTML must escape every DB/user string (`escapeHtml`) and work cleanly even when optional Packing/Spectro/Traveler records are not yet linked.
4. **Live ERP order-stage derivation**: Customer tracking timeline (`Order Confirmed → Raw Material → Machining → QC / Spectro → Packed → Dispatched`) must derive truthfully from real `mfgpo`, `prodn_traveler`, `spectro_heat_analysis`, `packing_consignments`, and `dcinv` rows with zero fabricated progress.
5. **RBAC & Audit logging**: Export shipment saves/deletes and portal token creation/revocation must enforce `EXPORT_ROLES` (`OWNER`, `PLANT_MANAGER`, `ACCOUNTS_BILLING`) and write valid `recordAuditLog` entries (`userCode`, `username`, `recordId`, `ipAddress`).

---

### Task 1: Export & Customer Portal Engine + Schema (TDD)

**Files:**
- Modify: `smart-erp/db.js:1320-1335` (add `export_shipments` and `customer_portal_tokens` tables + indexes)
- Create: `smart-erp/export-portal-engine.js`
- Create: `smart-erp/tests/export-portal.test.cjs`

**Interfaces:**
- Produces in `export-portal-engine.js`:
  - `INCOTERMS` (`["EXW", "FOB", "CIF", "CFR", "DDP", "DAP"]`), `CURRENCIES` (`["USD", "EUR", "GBP", "AED", "INR"]`)
  - `calculateExportCommercials({ fobValueFx, freightFx, insuranceFx, incoterm, invoiceFxRate, realizedFxRate, rodtepPct, drawbackPct })` → `{ fobValueFx, freightFx, insuranceFx, invoiceValueFx, invoiceValueInr, realizedValueInr, fxGainLossInr, rodtepInr, drawbackInr, totalIncentiveInr }`
  - `generatePortalToken()` → 48-char cryptographically random hex string (`crypto.randomBytes(24).toString("hex")`)
  - `deriveOrderTimeline({ po, travelers, spectro, packing, invoices })` → `{ currentStage, progressPct, stages: [{ key, label, status, detail, date }] }`
  - `renderExportPacketHtml({ docKind, shipment, company, customer, items, packing, crates, spectro })` → standalone printable A4 HTML (`commercial_invoice` | `packing_list` | `coo_lut_rohs` | `mtc_31` | `full_packet`)
  - `renderPublicPortalPageHtml(token)` → standalone zero-login customer tracking HTML page (responsive, clean Light/Dark friendly, calls `/api/public/track/:token`)
  - Postgres helpers: `ensureTables`, `listExportShipments`, `getExportShipment`, `saveExportShipment`, `deleteExportShipment`, `listSourceOrders`, `createPortalToken`, `listPortalTokens`, `revokePortalToken`, `resolvePublicTracking(pool, token)`

- [ ] **Step 1: Write failing tests in `smart-erp/tests/export-portal.test.cjs`**
  - Test `calculateExportCommercials`: FOB vs CIF/DDP totals, blank `rodtepPct`/`drawbackPct` stays `0`, positive FX gain when `realizedFxRate > invoiceFxRate`, negative FX loss when lower, rejects negative values.
  - Test `deriveOrderTimeline`: maps real PO → Traveler → Spectro → Packing → Invoice stages accurately with zero fake progress when downstream records don't exist.
  - Test `renderExportPacketHtml`: escapes `<script>`/HTML entities, renders Commercial Invoice (Incoterm, Port, LUT, HS Code, FX total), Packing List (Crates/CBM/ISPM-15), COO/LUT/RoHS Declaration, and 3.1 MTC without crashing when optional packing/spectro is null.
  - Test Postgres integration (isolated `yearLabel: "2099-00"` with `try/finally` cleanup): save/list/delete `export_shipments`, create/resolve/revoke `customer_portal_tokens`, verify revoked & expired tokens return `null`, verify resolved public payload strips internal cost/vendor fields.

- [ ] **Step 2: Run test to verify RED**
  - Run: `node --test tests/export-portal.test.cjs`
  - Expected: FAIL (`Cannot find module '../export-portal-engine'`)

- [ ] **Step 3: Add additive tables to `smart-erp/db.js` and implement `smart-erp/export-portal-engine.js`**
  - `export_shipments`: `id`, `factory_id`, `year_label`, `shipment_no`, `shipment_date`, `po_id`, `po_no`, `invoice_id`, `invoice_no`, `packing_id`, `packing_no`, `customer_id`, `customer_name`, `buyer_country`, `currency`, `incoterm`, `port_of_loading`, `port_of_discharge`, `final_destination`, `vessel_flight`, `shipping_bill_no`, `shipping_bill_date`, `bl_awb_no`, `lut_no`, `hs_code_summary`, `fob_value_fx`, `freight_fx`, `insurance_fx`, `invoice_value_fx`, `invoice_fx_rate`, `realized_fx_rate`, `realized_date`, `firc_no`, `rodtep_pct`, `drawback_pct`, `status`, `remarks`, `created_at`, `updated_at`.
  - `customer_portal_tokens`: `id`, `factory_id`, `year_label`, `token_hash` (SHA-256 of raw token, or indexed token), `token_preview`, `customer_id`, `customer_name`, `po_id`, `po_no`, `shipment_id`, `allow_invoice`, `allow_packing`, `allow_mtc`, `expires_at`, `revoked_at`, `view_count`, `last_viewed_at`, `created_by`, `created_at`.
  - Note: Store `token` (random 48-hex, 192-bit entropy) with a UNIQUE index so `GET /track/:token` resolves in O(1) and the ERP UI can copy the live link for active tokens.

- [ ] **Step 4: Run test to verify GREEN**
  - Run: `node --test tests/export-portal.test.cjs`
  - Expected: PASS (all unit + Postgres integration tests green)

---

### Task 2: Internal RBAC & Public Token-Scoped Routes in `server.js`

**Files:**
- Modify: `smart-erp/server.js` (import `export-portal-engine`, add handlers + route dispatch)

**Interfaces:**
- Consumes: `export-portal-engine.js` functions, `openSession`, `readBody`, `sendJson`, `recordAuditLog`, `brassRoleOf`.
- Produces HTTP endpoints:
  - Internal (authenticated + `EXPORT_ROLES = Set(["OWNER", "PLANT_MANAGER", "ACCOUNTS_BILLING"])`):
    - `GET /api/export/overview` (shipments, source POs/Invoices/Packings, company LUT/bank profile, FX realization KPIs)
    - `POST /api/export/shipment/save` (create/update shipment + audit log)
    - `POST /api/export/shipment/delete` (delete shipment + audit log)
    - `GET /api/export/packet` (`?id=<shipmentId>&kind=commercial_invoice|packing_list|coo_lut_rohs|mtc_31|full_packet` → printable HTML)
    - `GET /api/portal/tokens` (list tokens for active factory/FY)
    - `POST /api/portal/tokens/create` (generate shareable tracking link for a Customer PO / Shipment + audit log)
    - `POST /api/portal/tokens/revoke` (revoke token immediately + audit log)
  - Public (zero-login, strictly token-scoped, `Cache-Control: no-store`, `X-Robots-Tag: noindex`):
    - `GET /track/:token` (standalone Customer Order-Tracking Portal HTML)
    - `GET /api/public/track/:token` (read-only JSON: company header, order timeline, shipment summary, allowed document flags — ZERO internal costs/vendors/margins)
    - `GET /api/public/track/:token/doc/:docKind` (`commercial_invoice` | `packing_list` | `coo_lut_rohs` | `mtc_31` — enforces token's `allow_*` permissions)

- [ ] **Step 1: Wire imports, handlers, RBAC, input validation, and audit logs in `smart-erp/server.js`**
  - Validate plain-object JSON bodies, positive int IDs, valid ISO dates, and allow-listed `docKind` / `incoterm` / `currency`.
  - Ensure public `/track/:token` and `/api/public/track/:token*` bypass session auth cleanly while returning `404` for unknown/revoked/expired tokens.

- [ ] **Step 2: Syntax-check `server.js`**
  - Run: `node --check server.js; node --check export-portal-engine.js; node --check db.js`
  - Expected: exit 0

---

### Task 3: Export Documentation & Customer Portal Workspace UI

**Files:**
- Create: `smart-erp/public/export-portal.css`
- Create: `smart-erp/public/export-portal.js`
- Modify: `smart-erp/public/index.html` (CSS link after `precision-cockpit-theme.css`, `#export-portal-hub` section inside `.stage`, JS script tag)
- Modify: `smart-erp/public/app.js` (menu entry under Sales/Utilities + open/close wiring)
- Modify: `smart-erp/public/nav-shell.js` (`frmExportPortal: "export-portal-hub"`, panel title `"Export Docs & Buyer Portal"`)

**Interfaces:**
- Produces: `window.openExportPortalHub(tab)`, `window.closeExportPortalHub()`
- 3 focused tabs inside `#export-portal-hub` (`EXPORT & PORTAL` badge):
  1. **Export Shipments & 1-Click Docs**: Select existing Customer PO / Sales Invoice / Packing Slip to auto-link, enter Incoterm (`FOB`/`CIF`/`DDP`), Currency, Port of Loading/Discharge, Shipping Bill, LUT, FOB/Freight/Insurance, Invoice FX Rate, Realized FX Rate & FIRC, RoDTEP % & Drawback % (all blank by default, no hidden presets), live Commercial/Incentive/FX Gain-Loss calculation card, Save / `+ New Shipment`, and 1-Click print/preview buttons (**Commercial Invoice**, **Export Packing List**, **COO + LUT + RoHS**, **3.1 MTC**, **Full Export Packet**).
  2. **FX Realization & Incentives Ledger**: Summary KPIs (Total Export Value FX/INR, Realized vs Pending Realization, Net FX Gain/Loss ₹, Total RoDTEP + Drawback ₹) + filterable shipment register with 1-click Open / Print.
  3. **Customer Order-Tracking Links**: Pick a Customer PO or Export Shipment, choose expiry days (optional) & allowed document downloads (`Commercial Invoice`, `Packing List`, `3.1 MTC`), generate a 1-click zero-login tracking URL (`http://.../track/<token>`), Copy Link / Open Preview / Share on WhatsApp, and Revoke active links with view counts & last-viewed timestamps.

- [ ] **Step 1: Create `public/export-portal.css` (full `--pc-*` Dark/Light parity, high-specificity `html[data-theme] #export-portal-hub.invmfg-window` table/button lock, zero hardcoded light/dark colors)**
- [ ] **Step 2: Create `public/export-portal.js` (zero Unicode emojis, zero prefilled dummy values, double-submit guards, `reqSeq` stale-response guard, `Escape` close)**
- [ ] **Step 3: Wire into `public/index.html`, `public/app.js`, and `public/nav-shell.js`**
- [ ] **Step 4: Syntax-check frontend JS**
  - Run: `node --check public/export-portal.js; node --check public/app.js; node --check public/nav-shell.js`
  - Expected: exit 0

---

### Task 4: Full Verification, Live Playwright Dark/Light & Public Portal QA

**Files:**
- Test: all 11 Node test suites + live server on port `3001` + Playwright Dark/Light + Zero-Login `/track/:token` browser test

- [ ] **Step 1: Run full Node test suite**
  - Run: `node --test --test-concurrency=1 tests/export-portal.test.cjs tests/tally-whatsapp.test.cjs tests/brass-economics.test.cjs tests/packing-real-world.test.cjs tests/reports-engine.test.cjs tests/report-builder.test.cjs tests/wrong-number-fixes.test.cjs tests/audit-fixes.test.cjs tests/de-emoji.test.cjs tests/phase3-unification.test.cjs tests/qa-remediation-regression.test.cjs`
  - Expected: 100% pass, 0 failures (including `de-emoji.test.cjs`)

- [ ] **Step 2: Restart sandbox server on `3001` and run Playwright QA**
  - Verify `#export-portal-hub` in Dark & Light modes (all 3 tabs, 0 console/page errors, visual screenshot inspection).
  - Verify creating a live portal token, opening `http://127.0.0.1:3001/track/<token>` in a **brand-new unauthenticated browser context** (no cookies!), confirming the live order timeline renders cleanly, downloading a printable document, revoking the token, and confirming `GET /api/public/track/<token>` immediately returns `404`.

---

### Task 5: Fresh Independent Code Review & Remediation

- [ ] **Step 1: Dispatch fresh Senior Code Reviewer (`research` subagent, `pro` model) on the entire Wave 4 diff**
- [ ] **Step 2: Fix any Critical/Important findings via TDD (RED → GREEN), re-run full Node suite + live Playwright QA, and present final verification report before committing/pushing**
