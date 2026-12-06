# Tamba ERP: Design System ("Foundry Control Room")

Canonical guide: `smart-erp/DESIGN_SYSTEM.md`. Exact tokens and components:
`.claude/skills/tamba-design/references/`. This file is the short context Superdesign reads.

## Product context
Tamba ERP is an industrial ERP for small and medium Indian manufacturers (brass, metal components, subcontract
machining). Its users are owners, plant managers, accounts, stores, production, QA and HR staff. It is desktop-first,
data-dense and used all day. Currency is INR (`Rs. 84,14,765.42`, en-IN grouping). The financial year runs April to March.

## Visual language
A dark foundry control room: graphite surfaces, hairline borders, no card shadows, no glass, no decorative
gradients and no emoji. Copper is the only action colour. Data uses fixed bright series colours. A light theme
uses the same hues, darkened for contrast.

## Colour (dark, canonical)
- Canvas #121614, rail #101312, surface/card #161b19, raised #1b221f, inset #0f1312
- Lines #1f2523 (soft) / #29302d / #3d4945; form-control border #6a7772
- Text #e4e8e6, secondary #b8c2be, muted #8e9b96, faint #84918c
- Copper action #c8843a (hover #b07130, tint rgba(200,132,58,.15), label on copper #121614)
- Status: success #34d399, warning #f59e42, danger #e07a77 (fill #b94a48), info #6f9aa8
- Series: Mfg #7c6cf0, Labour #34d399, Purchases/GRN #f59e42, extra #ec4899 / #22d3ee
- Heat scale: #1f2523, #3b2f86, #7c6cf0, #ec4899, #f59e42, #facc15

## Typography
DM Sans for UI text; DM Mono (tabular) for amounts, codes, dates and counts. Page title 22px, KPI value 24px
mono, card title 13px, body 12-13px, micro-labels 10px uppercase with 0.08em tracking.

## Shape and spacing
Cockpit cards have a 12px radius, segmented controls 8px, pills 9999px, inputs and windows 6-8px. Spacing steps are 4/8/12/16/24/32.

## Layout
Top bar → live-rates band (Live Dashboard or idle only) → sidebar (filter, Cockpit, Quick Pins, Domains)
→ tab strip → stage. Analytics view: header → 4 KPI cards with sparklines and "vs previous N days" →
stacked area chart by business line with Value/Documents tabs and toggle chips → searchable share-bar list
and hex activity heatmap with stats → quick launchpad.

## Motion
Minimal: 150-300ms colour and chart transitions; the marquee pauses on hover; respect reduced motion.
