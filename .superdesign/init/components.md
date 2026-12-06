# Components — Tamba ERP

No component library: shared UI is plain HTML built in JS template strings, styled by global CSS classes in `smart-erp/public/modern-theme.css` (Foundry Ledger design system). Primitives below are the CSS + markup builders the dashboard uses.

### `smart-erp/public/modern-theme.css` (lines 806-900)

```css
/* Universal Button Baseline (Single Token-Driven System) */
button, .btn, .invmfg-btn {
  font-family: var(--font-sans) !important;
  font-size: 12.5px !important;
  font-weight: 600 !important;
  letter-spacing: -0.005em !important;
  border-radius: var(--radius-sm) !important;
  cursor: pointer !important;
  border: 1px solid var(--border-color) !important;
  background: var(--bg-surface-elevated) !important;
  color: var(--text-main) !important;
  box-shadow: none !important;
  min-height: 32px !important;
  padding: 4px 14px !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  transition: background 150ms ease, border-color 150ms ease, color 150ms ease !important;
  box-sizing: border-box !important;
  white-space: nowrap !important;
}

button:hover, .btn:hover, .invmfg-btn:hover {
  background: var(--bg-hover) !important;
  border-color: var(--border-focus) !important;
}

button:active, .btn:active, .invmfg-btn:active {
  transform: scale(0.985) !important;
}

/* Bottom Action Toolbars: New, Save, Modify, Delete, Exit, Search */
.actions,
.company-actions,
.users-actions,
.issue .actions,
.esti .actions,
.invmfg-bottom-actions,
#audit-window > div:last-child,
#gst-reports > div:last-child {
  display: flex !important;
  align-items: center !important;
  justify-content: flex-end !important;
  gap: 8px !important;
  padding: 10px 16px !important;
  margin: 12px 0 0 0 !important;
  background: var(--bg-toolbar) !important;
  border-top: 1px solid var(--border-color) !important;
  border-radius: 0 0 var(--radius-md) var(--radius-md) !important;
  min-height: 46px !important;
  box-sizing: border-box !important;
}

.actions button,
.company-actions button,
.users-actions button,
.issue .actions button,
.esti .actions button,
.toolcrib fieldset button,
.tool-return button {
  min-height: 32px !important;
  min-width: 70px !important;
  padding: 4px 14px !important;
  font-size: 12px !important;
  font-weight: 600 !important;
  border-radius: var(--radius-sm) !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
}

/* Navigation Paging Buttons: |<<, <<, >>, >>| */
#item-first, #item-prev, #item-next, #item-last,
#cust-first, #cust-prev, #cust-next, #cust-last,
#supp-first, #supp-prev, #supp-next, #supp-last,
#vend-first, #vend-prev, #vend-next, #vend-last {
  min-width: 32px !important;
  height: 30px !important;
  padding: 0 6px !important;
  font-family: var(--font-mono) !important;
  font-size: 11px !important;
  border-radius: var(--radius-sm) !important;
}

/* Close & Exit Ghost Buttons */
#item-close, #cust-exit, #supp-exit, #vend-exit, #users-close, #company-exit {
  background: transparent !important;
  border-color: var(--border-color) !important;
  color: var(--text-muted) !important;
}
#item-close:hover, #cust-exit:hover, #supp-exit:hover, #vend-exit:hover {
  background: var(--bg-hover) !important;
  color: var(--text-main) !important;
}

```

### `smart-erp/public/modern-theme.css` (lines 963-1358)

```css
/* Cockpit Card Header */
.dash-header {
  background: var(--bg-surface-elevated) !important;
  border: 1px solid var(--border-color) !important;
  border-radius: var(--radius-md) !important;
  box-shadow: none !important;
  padding: 14px 20px !important;
  margin-bottom: 16px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
}

.dash-title-group h2, #dash-comp-name {
  font-family: var(--font-heading) !important;
  font-size: 19px !important;
  font-weight: 750 !important;
  letter-spacing: -0.028em !important;
  color: var(--text-main) !important;
  margin: 0 0 5px 0 !important;
}

.dash-subhead {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  flex-wrap: wrap !important;
}

.dash-badge {
  background: var(--primary-subtle) !important;
  color: var(--primary) !important;
  border: 1px solid var(--primary-border) !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  border-radius: var(--radius-full) !important;
  padding: 2px 10px !important;
  display: inline-flex !important;
  align-items: center !important;
}

.dash-subtitle {
  font-size: 11.5px !important;
  font-weight: 500 !important;
  color: var(--text-muted) !important;
  letter-spacing: -0.005em !important;
}

.dash-actions {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
}

.dash-actions .btn {
  background: var(--bg-surface) !important;
  color: var(--text-main) !important;
  border: 1px solid var(--border-color) !important;
  border-radius: var(--radius-full) !important;
  height: 28px !important;
  padding: 0 14px !important;
  font-size: 11.5px !important;
  font-weight: 500 !important;
  box-shadow: var(--shadow-xs) !important;
  cursor: pointer !important;
  transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1) !important;
}

.dash-actions .btn:hover {
  background: var(--bg-hover) !important;
  border-color: var(--primary) !important;
  color: var(--primary) !important;
  transform: translateY(-0.5px);
}

.dash-actions .btn:active {
  transform: scale(0.97) !important;
}

/* KPI Cards Grid */
.dash-kpi-grid {
  display: grid !important;
  grid-template-columns: repeat(4, 1fr) !important;
  gap: 14px !important;
  margin-bottom: 16px !important;
}

@media (max-width: 1080px) {
  .dash-kpi-grid {
    grid-template-columns: repeat(2, 1fr) !important;
  }
}

.dash-kpi-card {
  background: var(--bg-surface-elevated) !important;
  border: 1px solid var(--border-color) !important;
  border-radius: var(--radius-lg) !important;
  padding: 16px 18px !important;
  box-shadow: var(--shadow-sm) !important;
  box-sizing: border-box !important;
  position: relative !important;
  overflow: hidden !important;
  transition: transform 0.15s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.15s ease !important;
}

.dash-kpi-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md) !important;
}

.dash-kpi-card.kpi-blue::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--primary);
}

.dash-kpi-card.kpi-green::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--success);
}

.dash-kpi-card.kpi-amber::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--warning);
}

.dash-kpi-card.kpi-red::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--danger);
}

.dash-kpi-label {
  font-family: var(--font-heading) !important;
  font-size: 11px !important;
  font-weight: 700 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.06em !important;
  color: var(--text-muted) !important;
  margin-bottom: 6px !important;
}

.dash-kpi-value {
  font-family: var(--font-heading) !important;
  font-size: 25px !important;
  font-weight: 800 !important;
  letter-spacing: -0.035em !important;
  color: var(--text-main) !important;
  font-variant-numeric: tabular-nums lining-nums !important;
  margin: 2px 0 4px 0 !important;
}

.dash-kpi-sub {
  font-family: var(--font-sans) !important;
  font-size: 11px !important;
  color: var(--text-muted) !important;
  font-weight: 500 !important;
  letter-spacing: -0.005em !important;
}

/* Quick Operations Launchpad */
.dash-launchpad {
  background: var(--bg-surface-elevated) !important;
  border: 1px solid var(--border-color) !important;
  border-radius: var(--radius-lg) !important;
  padding: 12px 18px !important;
  margin-bottom: 16px !important;
  box-shadow: var(--shadow-sm) !important;
  display: flex !important;
  align-items: center !important;
  gap: 12px !important;
  flex-wrap: wrap !important;
}

.dash-launchpad-title {
  font-family: var(--font-heading) !important;
  font-size: 11px !important;
  font-weight: 700 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.06em !important;
  color: var(--text-muted) !important;
  white-space: nowrap !important;
}

.dash-launchpad-btns {
  display: flex !important;
  gap: 8px !important;
  flex-wrap: wrap !important;
  align-items: center !important;
}

.dash-quick-btn {
  font-family: var(--font-heading) !important;
  height: 30px !important;
  padding: 0 14px !important;
  border-radius: var(--radius-full) !important;
  border: 1px solid var(--border-color) !important;
  background: var(--bg-surface) !important;
  color: var(--text-main) !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  letter-spacing: -0.01em !important;
  cursor: pointer !important;
  box-shadow: var(--shadow-xs) !important;
  transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1) !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
}

.dash-quick-btn:hover {
  background: var(--bg-hover) !important;
  border-color: var(--primary) !important;
  color: var(--primary) !important;
  transform: translateY(-0.5px);
  box-shadow: var(--shadow-sm) !important;
}

.dash-quick-btn:active {
  transform: scale(0.97) !important;
}

/* Operational Tables - Arranged Vertically Up & Down for Full Data Visibility */
.dash-tables-grid {
  display: flex !important;
  flex-direction: column !important;
  gap: 16px !important;
  margin-bottom: 16px !important;
  width: 100% !important;
}

@media (max-width: 1080px) {
  .dash-tables-grid {
    display: flex !important;
    flex-direction: column !important;
  }
}

.dash-panel {
  background: var(--bg-surface-elevated) !important;
  border: 1px solid var(--border-color) !important;
  border-radius: var(--radius-lg) !important;
  box-shadow: var(--shadow-sm) !important;
  overflow: hidden !important;
  box-sizing: border-box !important;
  margin-bottom: 16px !important;
}

.dash-panel-header {
  background: var(--bg-toolbar) !important;
  border-bottom: 1px solid var(--border-color) !important;
  padding: 10px 16px !important;
  display: flex !important;
  justify-content: space-between !important;
  align-items: center !important;
}

.dash-panel-title {
  font-family: var(--font-heading) !important;
  font-size: 13px !important;
  font-weight: 650 !important;
  letter-spacing: -0.015em !important;
  color: var(--text-main) !important;
}

.dash-panel-subbadge {
  font-size: 10.5px !important;
  font-weight: 500 !important;
  color: var(--text-muted) !important;
  background: var(--bg-surface) !important;
  padding: 2px 10px !important;
  border-radius: var(--radius-full) !important;
  border: 1px solid var(--border-light) !important;
}

.dash-table-wrap {
  border: none !important;
  margin: 0 !important;
  background: var(--bg-surface) !important;
  max-height: 240px !important;
  overflow-y: auto !important;
}

.dash-table {
  width: 100% !important;
  border-collapse: separate !important;
  border-spacing: 0 !important;
  font-size: 11.5px !important;
  background: var(--bg-surface) !important;
}

.dash-table th {
  background: #f1f5f9 !important;
  color: var(--text-muted) !important;
  font-size: 10px !important;
  font-weight: 700 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.04em !important;
  padding: 8px 12px !important;
  border-bottom: 1px solid var(--border-color) !important;
  border-top: none !important;
  border-left: none !important;
  border-right: none !important;
  position: sticky !important;
  top: 0 !important;
  z-index: 10 !important;
  box-shadow: none !important;
}

[data-theme="dark"] .dash-table th {
  background: var(--ledger-strip) !important;
  color: var(--ink-secondary) !important;
}

.dash-table td {
  padding: 9px 12px !important;
  border-bottom: 1px solid var(--border-light) !important;
  border-right: none !important;
  border-left: none !important;
  color: var(--text-main) !important;
  font-size: 11.5px !important;
  letter-spacing: -0.005em !important;
}

.dash-table tbody tr:nth-child(even) {
  background: var(--bg-stripe) !important;
}

.dash-table tbody tr:hover {
  background: var(--bg-hover) !important;
}

.dash-table .btn,
.dash-btn-bill,
.dash-btn-po,
.dash-btn-eway {
  background: var(--primary) !important;
  color: var(--foundry-teal-ink) !important;
  border: none !important;
  border-radius: var(--radius-full) !important;
  height: 26px !important;
  min-height: 26px !important;
  padding: 0 14px !important;
  font-family: var(--font-sans) !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  line-height: 26px !important;
  white-space: nowrap !important;
  box-shadow: var(--shadow-xs) !important;
  cursor: pointer !important;
  transition: all 0.12s ease !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  text-decoration: none !important;
  box-sizing: border-box !important;
  overflow: visible !important;
  flex-shrink: 0 !important;
}

.dash-table .btn:hover,
.dash-btn-bill:hover,
.dash-btn-po:hover,
.dash-btn-eway:hover {
  background: var(--primary-hover) !important;
  transform: translateY(-0.5px);
  color: var(--foundry-teal-ink) !important;
}

.dash-table .btn:active,
.dash-btn-bill:active,
.dash-btn-po:active,
.dash-btn-eway:active {
  transform: scale(0.97) !important;
}


/* ==========================================================================
```

### `smart-erp/public/modern-theme.css` (lines 1511-1524)

```css
/* Status Badges & Chips */
.dash-badge {
  display: inline-flex !important;
  align-items: center !important;
  padding: 2px 8px !important;
  font-size: 10.5px !important;
  font-weight: 600 !important;
  border-radius: var(--radius-full) !important;
  border: 1px solid var(--border-color) !important;
  background: var(--bg-surface-elevated) !important;
  color: var(--text-main) !important;
}

/* ==========================================================================
```

### `smart-erp/public/modern-theme.css` (lines 1810-2124)

```css
/* ==========================================================================
   LIVE METAL RATES & MANDI INTELLIGENCE
   ========================================================================== */

@keyframes pulse-live {
  0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
  70% { transform: scale(1.05); box-shadow: 0 0 0 6px rgba(16, 185, 129, 0); }
  100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
}

.dash-metal-strip {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  margin-bottom: 14px;
  padding: 12px 16px;
  box-shadow: none;
  transition: background-color var(--transition-speed) ease, border-color var(--transition-speed) ease;
}

.dash-metal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-color);
}

.dash-metal-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dash-metal-live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
  display: inline-block;
  animation: pulse-live 2s infinite ease-in-out;
}

.dash-metal-title {
  font-family: var(--font-heading);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--text-color);
}

.dash-metal-badge {
  font-family: var(--font-heading);
  font-size: 10px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 9999px;
  background: rgba(217, 119, 6, 0.12);
  color: #b45309;
}

.dash-metal-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dash-metal-time {
  font-family: var(--font-family);
  font-size: 10.5px;
  color: var(--text-muted);
  font-weight: 500;
}

.dash-metal-action-btn {
  font-family: var(--font-family);
  font-size: 10.5px;
  font-weight: 600;
  padding: 3px 10px;
  border-radius: 6px;
  border: 1px solid var(--border-color);
  background: var(--bg-hover);
  color: var(--text-color);
  cursor: pointer;
  transition: all 0.15s ease;
}

.dash-metal-action-btn:hover {
  background: var(--primary);
  color: var(--foundry-teal-ink);
  border-color: var(--primary);
  transform: translateY(-1px);
}

.dash-metal-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}

.dash-metal-card {
  background: var(--ledger-paper);
  border: 1px solid var(--hairline-default);
  border-radius: var(--radius-md);
  padding: 9px 12px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: transform 0.15s ease, background 0.15s ease;
  cursor: default;
}

.dash-metal-card:hover {
  transform: translateY(-1px);
  box-shadow: none;
  background: var(--ledger-card);
}

.dash-metal-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.dash-metal-sym-pill {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  letter-spacing: 0.02em;
}

.badge-copper {
  background: rgba(180, 83, 9, 0.12);
  color: #b45309;
}

.badge-brass {
  background: rgba(217, 119, 6, 0.12);
  color: #d97706;
}

.badge-scrap {
  background: rgba(120, 53, 15, 0.12);
  color: #78350f;
}

.badge-zinc {
  background: rgba(3, 105, 161, 0.12);
  color: #0284c7;
}

.badge-alu {
  background: rgba(71, 85, 105, 0.12);
  color: #475569;
}

.badge-lead {
  background: rgba(51, 65, 85, 0.12);
  color: #334155;
}

.badge-usd {
  background: rgba(5, 150, 105, 0.12);
  color: #059669;
}

.dash-metal-trend {
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
  letter-spacing: -0.01em;
}

.metal-trend-up {
  color: #059669;
  background: rgba(5, 150, 105, 0.1);
}

.metal-trend-down {
  color: #dc2626;
  background: rgba(220, 38, 38, 0.1);
}

.metal-trend-flat {
  color: #64748b;
  background: rgba(100, 116, 139, 0.1);
}

.dash-metal-card-name {
  font-family: var(--font-heading);
  font-size: 11px;
  font-weight: 600;
  color: var(--text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 6px;
}

.dash-metal-card-price {
  display: flex;
  align-items: baseline;
  gap: 2px;
  margin-bottom: 4px;
}

.dash-metal-currency {
  font-family: var(--font-heading);
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
}

.dash-metal-number {
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 700;
  color: var(--text-color);
  letter-spacing: -0.02em;
}

.dash-metal-unit {
  font-family: var(--font-family);
  font-size: 10px;
  font-weight: 500;
  color: var(--text-muted);
  margin-left: 2px;
}

.dash-metal-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.dash-metal-source-tag {
  font-family: var(--font-family);
  font-size: 9px;
  font-weight: 500;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Dark Theme Adaptations for Metal Rates */
[data-theme="dark"] .dash-metal-card {
  background: var(--ledger-card);
  border-color: var(--hairline-default);
}

[data-theme="dark"] .dash-metal-card:hover {
  background: var(--ledger-strip);
  box-shadow: none;
}

[data-theme="dark"] .badge-copper {
  background: rgba(245, 158, 11, 0.18);
  color: #fbbf24;
}

[data-theme="dark"] .badge-brass {
  background: rgba(251, 191, 36, 0.18);
  color: #fde047;
}

[data-theme="dark"] .badge-scrap {
  background: rgba(217, 119, 6, 0.18);
  color: #f59e0b;
}

[data-theme="dark"] .badge-zinc {
  background: rgba(56, 189, 248, 0.18);
  color: #38bdf8;
}

[data-theme="dark"] .badge-alu {
  background: rgba(148, 163, 184, 0.18);
  color: #cbd5e1;
}

[data-theme="dark"] .badge-lead {
  background: rgba(203, 213, 225, 0.18);
  color: #e2e8f0;
}

[data-theme="dark"] .badge-usd {
  background: rgba(52, 211, 153, 0.18);
  color: #34d399;
}

[data-theme="dark"] .metal-trend-up {
  color: #34d399;
  background: rgba(52, 211, 153, 0.15);
}

[data-theme="dark"] .metal-trend-down {
  color: #f87171;
  background: rgba(248, 113, 113, 0.15);
}

[data-theme="dark"] .metal-trend-flat {
  color: #94a3b8;
  background: rgba(148, 163, 184, 0.15);
}

/* ==========================================================================
```

### `smart-erp/public/dashboard.js` (lines 1221-1267)

```js
  function buildMetalRatesTickerHtml() {
    return `
      <div class="dash-metal-strip" id="dash-metal-strip">
        <div class="dash-metal-header">
          <div class="dash-metal-title-wrap">
            <span class="dash-metal-live-dot" title="Real-Time Market Stream Active"></span>
            <span class="dash-metal-title">Live Metal Rates &amp; Mandi Benchmark</span>
            <span class="dash-metal-badge">MCX &bull; Jamnagar &bull; Forex</span>
          </div>
          <div class="dash-metal-actions">
            <span id="dash-metal-timestamp" class="dash-metal-time">Syncing live benchmark...</span>
            <button type="button" id="btn-metal-edit-modal" class="dash-metal-action-btn" title="Set Today's Factory / Mandi Yard Rates">Set Mandi Rates</button>
            <button type="button" id="btn-metal-refresh" class="dash-metal-action-btn" title="Refresh Live Market Rates">↻ Refresh</button>
          </div>
        </div>
        <div class="dash-metal-grid" id="dash-metal-cards">
          <!-- Dynamically populated -->
        </div>
      </div>
    `;
  }

  function buildQuickLaunchpadHtml() {
    return `
      <div class="dash-launchpad">
        <span class="dash-launchpad-title">Quick Launchpad</span>
        <div class="dash-launchpad-btns">
          <button type="button" class="dash-quick-btn" id="dash-btn-new-mfg-inv">+ New Mfg Invoice</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-new-lab-inv">+ New Labour Invoice</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-new-dc">+ New Delivery Challan</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-new-po">+ New Purchase PO</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-gst-reports">GST Reports &amp; Filing</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-traceability">Material Traceability</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-valuation">AS-2 Stock Valuation</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-export-center">Modern Export Center</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-audit-trail">Security &amp; Audit Trail</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-notify-hub">WhatsApp &amp; Email Dispatch</button>
          <button type="button" class="dash-quick-btn" id="dash-btn-barcode-hub">Barcode &amp; QR Labels</button>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // METAL RATES RENDERING & MODAL
  // =========================================================================
  function renderMetalRates(rates) {
```
