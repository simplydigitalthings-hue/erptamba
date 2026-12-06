# Extractable components

## TopBar
- Source: `smart-erp/public/index.html` 125-160 (`header.main-bar`)
- Category: layout
- Description: Sidebar toggle, "Tamba ERP" brand, FY pill, Ctrl+K "Jump to screen or task..." palette trigger, Dark Theme toggle, Live Dashboard toggle, user pill (username + role · FY)
- Extractable props: userName (string, "CHECK26"), userMeta (string, "Plant Manager / Administrator · FY 2026-27"), fy (string, "FY 2026-27")
- Hardcoded: brand text, icons (inline SVG), labels, CSS

## Sidebar
- Source: `smart-erp/public/nav-shell.js` `buildAccordionSidebar` 467-772, `renderFavorites` 363
- Category: layout
- Description: Filter menu input, "Cockpit / Overview" item, Quick Pins list, Domains accordion with icons and chevrons
- Extractable props: activeItem (string, "cockpit")
- Hardcoded: domain names and icons, CSS

## TabStrip
- Source: `smart-erp/public/nav-shell.js` `renderTabStrip` 773
- Category: layout
- Description: Open-screen tabs above the stage; "Cockpit" tab first
- Extractable props: activeTab (string, "Cockpit")

## Basic: KPI card, metal-rate card, launchpad button, status badge
- Source: `smart-erp/public/dashboard.js` + `modern-theme.css` 963-1358, 1810-2124
- Category: basic
