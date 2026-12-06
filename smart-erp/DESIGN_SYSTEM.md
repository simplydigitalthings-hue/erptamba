# Tamba ERP design system: Foundry Control Room

This is the visual language for the whole of Tamba ERP. It started with the Live Dashboard (the
role cockpits and the Owner / Plant Manager analytics view) and is the target look for every
business window as the app is restyled.

- Exact values and component specs: `.claude/skills/tamba-design/references/` at the repository root (tokens, components, analytics pattern).
- Claude uses the same material automatically through the `tamba-design` skill.
- This document explains the why and the plan. When a value here and in the references disagree, the references win.

## The idea

A foundry control room: dark graphite panels, quiet hairlines, and light only where something needs
attention. Two kinds of colour do all the work:

- **Copper means "do something".** Save, Post, Bill Now, Export, the active tab, the focus ring. If it is copper, you can press it.
- **Bright series colours mean "data".** Every business line has one colour everywhere: Manufacturing violet, Labour green, Purchases / GRN orange, with pink and cyan for extra figures. Status (ok, due, overdue, error) uses its own green / amber / red / blue-grey.

Everything else is greyscale. Nothing is decorated with colour, gradients, shadows, glass or emoji.

## Palette (dark, canonical)

| Swatch | Hex | Role |
|---|---|---|
| Canvas | `#121614` | Background behind cards |
| Rail | `#101312` | Top bar, sidebar, tab strip, window title bars |
| Surface | `#161b19` | Cards, windows, panels |
| Raised | `#1b221f` | Hover rows, popovers |
| Inset | `#0f1312` | Inputs, segmented controls |
| Line | `#29302d` | Borders and dividers |
| Text | `#e4e8e6` | Primary text and figures |
| Muted | `#8e9b96` | Secondary text |
| Faint | `#84918c` | Micro-labels, axis ticks (dimmest allowed) |
| Copper | `#c8843a` | Actions only |
| Violet | `#7c6cf0` | Manufacturing series |
| Green | `#34d399` | Labour series / success |
| Orange | `#f59e42` | Purchases and GRN series / warning |
| Red | `#e07a77` | Danger text |

A light theme uses the same hues, darkened for contrast (copper becomes `#9a5518` and so on). The full table is in
`tokens.md`. Every text and control pair in both themes passes WCAG AA. Check it with:

```
node .claude/skills/tamba-design/scripts/contrast-check.cjs
```

## Type and numbers

- **DM Sans** for everything you read; **DM Mono** for everything you compare (amounts, codes, dates, counts).
- Amounts are right aligned, mono with tabular figures, formatted en-IN: `Rs. 84,14,765.42` in documents, `Rs. 84,14,765` on KPI cards.
- Sizes: page title 22px, card title 13px, body 12-13px, micro-labels 10px uppercase with wide tracking.

## Screen anatomy

1. **Top bar**: brand, financial year, Ctrl+K jump, theme toggle, Live Dashboard toggle, user.
2. **Live-rates band**: scrolling metal rates. It shows only on the Live Dashboard or when no screen is open, and hides as soon as a screen opens.
3. **Sidebar**: menu filter, Cockpit, Quick Pins, Domains.
4. **Tab strip**: one tab per open screen; the active tab is copper.
5. **Stage**: the cockpit or business windows.

**Analytics views** read top to bottom as: header (what and which period) → 4 KPI cards (figure, trend
sparkline, change vs the previous period) → one large stacked chart by business line (value or document
count, toggle chips) → the documents behind the numbers (searchable list with share bars) next to an
activity heatmap (when work happens) → quick actions.

**Business windows** (DC, Invoice, GRN, PO and so on) read as: title bar (name, mode / status pill,
close) → grouped fieldsets → line-item grid → sticky action footer with one copper primary action.

## Do / don't

| Do | Don't |
|---|---|
| One copper primary action per window | Copper series lines, copper headings, several primary buttons |
| Keep a business line on the same colour in every chart | Re-colour series per chart "for variety" |
| Show "vs previous N days" only when there is a previous figure | Show +100% / -100% against nothing |
| Hairline borders, flat surfaces | Drop shadows on cards, glass, decorative gradients |
| Line-art SVG empty states with a next step | Emoji, blank grids |
| Restyle with tokens and the shared window hooks | Edit `styles.css` or reorder fields and columns |

## Rules that never change

These come from the preservation work in `UI_MODERNIZATION.md` and still apply:

- Field, column and section order, ids, names and tab order stay exactly as they are; users' muscle memory and the code depend on them.
- `public/styles.css` (the legacy form geometry) is not edited. New styling goes in `modern-theme.css`, `workspace-layout.css` or `cockpit-foundry.css`.
- No emoji in any `public/` file (`tests/de-emoji.test.cjs`).
- Note: the static preservation check (`tests/check_ui_structure.py`) has a stale baseline on the beta branch (56 of the 87 fingerprinted files already differ at HEAD), so it currently fails regardless of changes. It needs a deliberate re-baseline after review; until then, follow its rules by hand.

## Restyle roadmap (whole app)

Done:
- Role cockpits in Foundry dark (`cockpit-foundry.css`), the live-rates band, and the Owner / Plant analytics view.

Next, in order. Each phase ships on its own and is checked in the browser:

1. **Token swap.** Re-point the palette tokens in `modern-theme.css` (`@layer tokens`, light and dark blocks) to the Foundry values using the mapping table in `tokens.md`. Add `--control-border` and the `--series-*` tokens. This alone moves most screens from teal to copper because every alias follows the palette.
2. **Shared window hooks.** Style the runtime classes from `workspace-layout.js` (`.erp-workspace-window`, `.erp-form-frame`, `.erp-form-body`, `.erp-field-row`, `.erp-data-table`, `.erp-window-actions`): title bars, fieldsets, grids and sticky footers as described in `components.md`.
3. **Module clean-up.** Remove per-module overrides that fight the system (inline button colours in the DC footer, hard-coded teal hex values, local toast helpers), one module at a time, starting with the most used: DC, Invoice, GRN, PO.
4. **Retire the old look.** Delete the Foundry Ledger teal-only rules and the stale `-oklch` twins, then re-baseline the preservation check once the structure is confirmed unchanged.

Each phase is verified at 1440px and 1024px, in both themes, with no console errors and no horizontal
overflow, and with the contrast and de-emoji checks passing.

## Where things live

| What | File |
|---|---|
| Palette and semantic tokens | `public/modern-theme.css` (`@layer tokens`) |
| Window geometry and runtime hooks | `public/workspace-layout.css`, `public/workspace-layout.js` |
| Cockpit and analytics styling | `public/cockpit-foundry.css` |
| Cockpit markup and charts | `public/dashboard.js` |
| Analytics maths (tested) | `public/analytics-helpers.js`, `tests/dashboard-analytics.test.cjs` |
| Analytics endpoint | `server.js` → `handleDashboardAnalytics` |
| Specs for Claude and for detail | `.claude/skills/tamba-design/` |
