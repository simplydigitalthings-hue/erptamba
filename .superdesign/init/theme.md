# Theme — Tamba ERP "Foundry Ledger"

## Part 1 — Token summary
Concept: workshop ledger paper, brushed steel surfaces, oxidized foundry teal, machined brass. Flat (no shadows except overlays), hairline borders, 8px max radius.

Fonts: DM Sans (UI/headings), DM Mono (numbers/data, labels), Newsreader serif (editorial accents, login only). Loaded from Google Fonts.
Type scale: xs .75rem, sm .8125rem, base .875rem, lg clamp(1rem→1.25rem), xl clamp(1.25rem→1.5rem). Dense ERP UI.
Spacing: 4 / 8 / 12 / 16 / 24 / 32px. Sidebar width 228px.
Radius: xs 4, sm 6, md 8, lg 8, full 9999. Shadows: none; overlays only `0 12px 32px rgba(20,34,31,.18)` + 1px hairline.

Light (default):
- Canvas #e9efeb (steel-canvas), sidebar rail #e2e9e5, paper #f8faf7, card #fbfcfa, strip/header #edf2ee, input #fcfdfb
- Ink: primary #192625, secondary #465853, tertiary #5b6d68, muted #74847f
- Hairlines: rgba(25,38,37,.07 / .14 / .25); focus #1c625a
- Primary foundry teal #1c625a (hover #154c46, tint #e1eee8, on-teal #fbfcfa)
- Success oxide green #205e45 / bg #e3f0e8 / bd #9ec5ad
- Warning brass #7a4b16 / bg #f4ecdd / bd #d6bd91
- Danger oxide crimson #99352c / bg #f6e8e5 / bd #d9aaa0
- Info cobalt #1e5a63 / bg #e1eff0 / bd #a3c5c8

Dark: canvas #16211f, rail #1b2725, paper #202e2b, card #263733 (see raw block for the rest).

## Part 2 — Raw tokens

### `smart-erp/public/modern-theme.css` (lines 1-340)

```css
/* ==========================================================================
   TAMBA ERP — Foundry Ledger Design System
   Workshop ledger paper, brushed steel surfaces, oxidized foundry teal, machined brass.
   ========================================================================== */

@layer tokens {
  :root, [data-theme="light"] {
    --font-heading: "DM Sans", system-ui, -apple-system, sans-serif;
    --font-sans: "DM Sans", system-ui, -apple-system, sans-serif;
    --font-serif: "Newsreader", Georgia, serif;
    --font-mono: "DM Mono", ui-monospace, "SF Mono", Consolas, monospace;

    --text-xs: 0.75rem;
    --text-sm: 0.8125rem;
    --text-base: 0.875rem;
    --text-lg: clamp(1rem, 0.95rem + 0.35vw, 1.25rem);
    --text-xl: clamp(1.25rem, 1rem + 0.8vw, 1.5rem);

    --space-1: 4px;
    --space-2: 8px;
    --space-3: 12px;
    --space-4: 16px;
    --space-6: 24px;
    --space-8: 32px;

    --nav-width: 228px;

    /* 14-Tier Canonical Z-Index Ladder */
    --z-stage-cockpit: 5;
    --z-window-base: 100;
    --z-cockpit-active: 200;
    --z-sticky-footer: 220;
    --z-topbar: 400;
    --z-sidebar-drawer: 1000;
    --z-popup: 2000;
    --z-workspace-modal: 5000;
    --z-drawer: 11000;
    --z-palette: 12000;
    --z-post-save: 12500;
    --z-dialog-confirm: 13000;
    --z-print-studio: 20000;
    --z-toast: 30000;

    /* Foundry Ledger Tokens (Light Default — Hex + OKLCH) */
    --steel-canvas: #e9efeb;
    --steel-canvas-oklch: oklch(0.946 0.008 160);
    --steel-rail: #e2e9e5;
    --steel-rail-oklch: oklch(0.925 0.009 160);
    --ledger-paper: #f8faf7;
    --ledger-paper-oklch: oklch(0.982 0.004 140);
    --ledger-card: #fbfcfa;
    --ledger-card-oklch: oklch(0.990 0.003 140);
    --ledger-strip: #edf2ee;
    --ledger-strip-oklch: oklch(0.955 0.007 155);
    --ledger-inset: #fcfdfb;
    --ledger-inset-oklch: oklch(0.993 0.002 140);
    --ledger-muted: #e9eeea;
    --ledger-muted-oklch: oklch(0.944 0.007 155);
    --ledger-overlay: #fbfcfa;
    --ledger-overlay-oklch: oklch(0.990 0.003 140);

    --ink-primary: #192625;
    --ink-primary-oklch: oklch(0.255 0.018 178);
    --ink-secondary: #465853;
    --ink-secondary-oklch: oklch(0.440 0.018 172);
    --ink-tertiary: #5b6d68;
    --ink-tertiary-oklch: oklch(0.520 0.016 172);
    --ink-muted: #74847f;
    --ink-muted-oklch: oklch(0.595 0.014 172);
    --ink-disabled: var(--ink-muted);

    --hairline-subtle: rgba(25, 38, 37, 0.07);
    --hairline-default: rgba(25, 38, 37, 0.14);
    --hairline-strong: rgba(25, 38, 37, 0.25);
    --hairline-focus: #1c625a;

    --foundry-teal: #1c625a;
    --foundry-teal-oklch: oklch(0.455 0.082 178);
    --foundry-teal-hover: #154c46;
    --foundry-teal-tint: #e1eee8;
    --foundry-teal-ink: #fbfcfa;

    --oxide-green: #205e45;
    --oxide-green-bg: #e3f0e8;
    --oxide-green-bd: #9ec5ad;

    --brass-accent: #7a4b16;
    --brass-accent-bg: #f4ecdd;
    --brass-accent-bd: #d6bd91;

    --oxide-crimson: #99352c;
    --oxide-crimson-bg: #f6e8e5;
    --oxide-crimson-bd: #d9aaa0;

    --cool-cobalt: #1e5a63;
    --cool-cobalt-bg: #e1eff0;
    --cool-cobalt-bd: #a3c5c8;

    --focus-halo: rgba(28, 98, 90, 0.24);

    /* Legacy Token Aliases Preserved */
    --bg-app: var(--steel-canvas);
    --bg-surface: var(--ledger-paper);
    --bg-surface-elevated: var(--ledger-card);
    --bg-surface-raised: var(--ledger-strip);
    --bg-modal: var(--ledger-overlay);
    --bg-sidebar: var(--steel-rail);
    --bg-sidebar-hover: #d7e2dc;
    --bg-sidebar-active: var(--foundry-teal-tint);
    --bg-header: var(--ledger-strip);
    --bg-toolbar: var(--ledger-strip);
    --bg-card: var(--ledger-paper);
    --bg-panel: var(--ledger-card);
    --bg-input: var(--ledger-inset);
    --bg-input-disabled: var(--ledger-muted);
    --bg-stripe: #f2f6f3;
    --bg-hover: #eaf2ed;
    --bg-selected: #dceae3;

    --text-main: var(--ink-primary);
    --text-color: var(--ink-primary);
    --text-secondary: var(--ink-secondary);
    --text-muted: var(--ink-secondary);
    --text-subtle: var(--ink-tertiary);
    --text-inverse: var(--foundry-teal-ink);
    --text-on-primary: var(--foundry-teal-ink);
    --text-sidebar: #233632;
    --text-sidebar-muted: var(--ink-tertiary);

    --primary: var(--foundry-teal);
    --primary-hover: var(--foundry-teal-hover);
    --primary-subtle: var(--foundry-teal-tint);
    --primary-border: #a8c5b8;
    --focus-ring: var(--focus-halo);

    --success: var(--oxide-green);
    --success-hover: #184935;
    --success-subtle: var(--oxide-green-bg);
    --success-border: var(--oxide-green-bd);
    --success-text: var(--oxide-green);

    --warning: var(--brass-accent);
    --warning-hover: #623b10;
    --warning-subtle: var(--brass-accent-bg);
    --warning-border: var(--brass-accent-bd);
    --warning-text: var(--brass-accent);

    --danger: var(--oxide-crimson);
    --danger-hover: #7c2a22;
    --danger-subtle: var(--oxide-crimson-bg);
    --danger-border: var(--oxide-crimson-bd);
    --danger-text: var(--oxide-crimson);

    --info: var(--cool-cobalt);
    --info-hover: #16464d;
    --info-subtle: var(--cool-cobalt-bg);
    --info-border: var(--cool-cobalt-bd);
    --info-text: var(--cool-cobalt);

    --indigo: #4c6269;
    --brass: var(--brass-accent);
    --brass-subtle: var(--brass-accent-bg);
    --steel: #687b77;
    --steel-subtle: #e8eeeb;

    --border-color: var(--hairline-default);
    --border-light: var(--hairline-subtle);
    --border-strong: var(--hairline-strong);
    --border-focus: var(--hairline-focus);
    --border-color-hover: var(--primary-border);
    --font-family: var(--font-sans);
    --transition-speed: 150ms;

    --radius-xs: 4px;
    --radius-sm: 6px;
    --radius-md: 8px;
    --radius-lg: 8px;
    --radius-full: 9999px;

    --shadow-overlay: 0 12px 32px rgba(20, 34, 31, 0.18), 0 0 0 1px var(--hairline-default);
    --shadow-xs: none;
    --shadow-sm: none;
    --shadow-md: none;
    --shadow-lg: var(--shadow-overlay);
    --shadow-modal: var(--shadow-overlay);
    --shadow-glass: var(--shadow-overlay);
    color-scheme: light;
  }

  /* --------------------------------------------------------------------------
     Design Tokens: Dark Appearance (:root[data-theme="dark"])
     -------------------------------------------------------------------------- */
  :root[data-theme="dark"], [data-theme="dark"] {
    --steel-canvas: #16211f;
    --steel-canvas-oklch: oklch(0.235 0.015 172);
    --steel-rail: #1b2725;
    --steel-rail-oklch: oklch(0.262 0.016 172);
    --ledger-paper: #202e2b;
    --ledger-paper-oklch: oklch(0.292 0.016 172);
    --ledger-card: #263733;
    --ledger-card-oklch: oklch(0.326 0.017 172);
    --ledger-strip: #283935;
    --ledger-strip-oklch: oklch(0.335 0.017 172);
    --ledger-inset: #182422;
    --ledger-inset-oklch: oklch(0.245 0.015 172);
    --ledger-muted: #2b3a36;
    --ledger-muted-oklch: oklch(0.342 0.016 172);
    --ledger-overlay: #2c3f3a;
    --ledger-overlay-oklch: oklch(0.358 0.018 172);

    --ink-primary: #edf3ee;
    --ink-primary-oklch: oklch(0.958 0.008 155);
    --ink-secondary: #bac9c1;
    --ink-secondary-oklch: oklch(0.818 0.016 160);
    --ink-tertiary: #99aba2;
    --ink-tertiary-oklch: oklch(0.718 0.016 160);
    --ink-muted: #7e9188;
    --ink-muted-oklch: oklch(0.630 0.015 168);
    --ink-disabled: var(--ink-muted);

    --hairline-subtle: rgba(237, 243, 238, 0.08);
    --hairline-default: rgba(237, 243, 238, 0.14);
    --hairline-strong: rgba(237, 243, 238, 0.24);
    --hairline-focus: #8fc0aa;

    --foundry-teal: #8fc0aa;
    --foundry-teal-oklch: oklch(0.768 0.068 164);
    --foundry-teal-hover: #a4d1bc;
    --foundry-teal-tint: #2c473d;
    --foundry-teal-ink: #13201d;

    --oxide-green: #8bc5a0;
    --oxide-green-bg: #294539;
    --oxide-green-bd: #527b60;

    --brass-accent: #e2bd7a;
    --brass-accent-bg: #4a3c27;
    --brass-accent-bd: #806b43;

    --oxide-crimson: #e39a8d;
    --oxide-crimson-bg: #4b302e;
    --oxide-crimson-bd: #875852;

    --cool-cobalt: #91c6ca;
    --cool-cobalt-bg: #294448;
    --cool-cobalt-bd: #527b7e;

    --focus-halo: rgba(143, 192, 170, 0.30);

    --bg-app: var(--steel-canvas);
    --bg-surface: var(--ledger-paper);
    --bg-surface-elevated: var(--ledger-card);
    --bg-surface-raised: var(--ledger-strip);
    --bg-modal: var(--ledger-overlay);
    --bg-sidebar: var(--steel-rail);
    --bg-sidebar-hover: #2b3d38;
    --bg-sidebar-active: var(--foundry-teal-tint);
    --bg-header: var(--ledger-strip);
    --bg-toolbar: var(--ledger-strip);
    --bg-card: var(--ledger-paper);
    --bg-panel: var(--ledger-card);
    --bg-input: var(--ledger-inset);
    --bg-input-disabled: var(--ledger-muted);
    --bg-stripe: #24312e;
    --bg-hover: #2b4039;
    --bg-selected: #314b41;

    --text-main: var(--ink-primary);
    --text-color: var(--ink-primary);
    --text-secondary: var(--ink-secondary);
    --text-muted: var(--ink-secondary);
    --text-subtle: var(--ink-tertiary);
    --text-inverse: var(--foundry-teal-ink);
    --text-on-primary: var(--foundry-teal-ink);
    --text-sidebar: #e6eee8;
    --text-sidebar-muted: var(--ink-tertiary);

    --primary: var(--foundry-teal);
    --primary-hover: var(--foundry-teal-hover);
    --primary-subtle: var(--foundry-teal-tint);
    --primary-border: #567c6b;
    --focus-ring: var(--focus-halo);

    --success: var(--oxide-green);
    --success-hover: #a1d6b2;
    --success-subtle: var(--oxide-green-bg);
    --success-border: var(--oxide-green-bd);
    --success-text: var(--oxide-green);

    --warning: var(--brass-accent);
    --warning-hover: #edcc91;
    --warning-subtle: var(--brass-accent-bg);
    --warning-border: var(--brass-accent-bd);
    --warning-text: var(--brass-accent);

    --danger: var(--oxide-crimson);
    --danger-hover: #f0b0a4;
    --danger-subtle: var(--oxide-crimson-bg);
    --danger-border: var(--oxide-crimson-bd);
    --danger-text: var(--oxide-crimson);

    --info: var(--cool-cobalt);
    --info-hover: #a8d7da;
    --info-subtle: var(--cool-cobalt-bg);
    --info-border: var(--cool-cobalt-bd);
    --info-text: var(--cool-cobalt);

    --indigo: #a5b9bd;
    --brass: var(--brass-accent);
    --brass-subtle: var(--brass-accent-bg);
    --steel: #a5b7b0;
    --steel-subtle: #2e3d38;

    --border-color: var(--hairline-default);
    --border-light: var(--hairline-subtle);
    --border-strong: var(--hairline-strong);
    --border-focus: var(--hairline-focus);
    --border-color-hover: var(--primary-border);

    --shadow-overlay: 0 12px 32px rgba(10, 16, 15, 0.45), 0 0 0 1px var(--hairline-default);
    --shadow-xs: none;
    --shadow-sm: none;
    --shadow-md: none;
    --shadow-lg: var(--shadow-overlay);
    --shadow-modal: var(--shadow-overlay);
    --shadow-glass: var(--shadow-overlay);
    color-scheme: dark;
  }

  body:has(.sidebar[hidden]) {
    --nav-width: 0px;
  }

  @media screen and (max-width: 1024px) {
    :root, [data-theme="light"], [data-theme="dark"] {
      --nav-width: 0px;
    }
  }
}

```
