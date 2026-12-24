# Bugs found during the Foundry redesign pass

Screen-by-screen findings. "Fixed" items were fixed in the same step as that screen's redesign;
"Open" items need a decision (money, tax, schema or behaviour change) and were not touched.

## Purchase Invoice (`invpurch`), 2026-12-06

Fixed:
- Dates came back a day early (invoice date, DC and GRN dates in the DC picker). `invpurchBundle` in
  `server.js` formatted local-midnight timestamps with `toISOString()`. Now `to_char(..., 'YYYY-MM-DD')`.
  Checked: invoice 12415 is stored as 2026-11-07; the old code showed 2026-11-06, the new code shows 2026-11-07.
- New invoice defaulted to yesterday's date before 05:30 IST (`todayStr()` used `toISOString()`). Now local date.
- After New, the GST strip kept the previous invoice's CGST/SGST figures over an empty grid. Now recalculated.
- After New, the vendor list showed every vendor instead of only vendors with uninvoiced GRNs
  (the list was drawn while the screen was still in view mode). Now redrawn in new mode.
- Save problems were `alert()` pop-ups shown one at a time. Now inline in the field labels, all at once,
  with a count on Save; they clear when the field is edited or another record loads.

Open:
- [FIXED 2026-12-06, see "Money / tax fixes"] **Stored GST header can disagree with the lines.** Invoice 12415 (test data) had header CGST 3,442.50 and
  SGST 3,442.50, while its only line has CGST/SGST 0% and the invoice total is 38,250 (no GST in it).
  `applyBundle` (`public/invpurch.js`, "if (currentNote.taxableAmt > 0)") shows the stored header figures,
  so the screen hides the mismatch; Modify + Save recomputes from the lines and silently rewrites the
  header to 0. During testing on 2026-12-06 a no-change Modify + Save on 12415 did exactly that
  (header CGST/SGST now 0, total unchanged at 38,250). Decide which side is right, then either warn when
  header and line sums differ or always show line sums.
- [FIXED 2026-12-06, see "Money / tax fixes"] **Lines loaded with GST 0% stay at 0%.** `recalcRow` only applies the item's default GST rate when
  `cgstRate`/`sgstRate`/`igstRate` are undefined; a line saved once with 0 keeps 0 even if the item has a
  GST rate. Probably how 12415 got 0% lines. Needs a rule (e.g. default when 0 and the item rate is > 0).
- **DC checkboxes stay locked in Modify.** `setMode` enables the grid inputs but does not redraw the DC
  list, which was drawn disabled in view mode, so DCs cannot be added or removed while modifying
  (code read; confirm whether the legacy screen allowed it before changing).
- The currency check in Save can never fail (`Number(dom.curr.value) || 1`). Harmless; left as is.

## Quotation (`quote`), 2026-12-06

Fixed:
- Quotation date and enquiry date came back a day early, and every Modify + Save then stored the earlier
  date, so a quotation lost a day each time it was saved. `quoteBundle` in `server.js` now uses `to_char`.
  Checked: quotation 2 is stored as 2026-11-05; the old code showed 2026-11-04, the new code shows 2026-11-05,
  and a Modify + Save + reload keeps 2026-11-05.
- New quotation defaulted to yesterday before 05:30 IST (`todayStr()`). Now local date.
- Changing a row's item code to a different item kept the old item's rate and MOQ when the new item had no
  suggested rate. Now cleared first, so the new item's own rate is used.
- Typing an unknown item code cleared the item name in memory but the old name stayed on screen. Now cleared.
- **The printed quotation showed the internal remark and never the terms.** The terms table read fields the
  quotation does not have (payment, delivery, packing, freight), so the only row that printed was
  "Remarks", which the screen labels "For internal use". Now it prints the Terms & Conditions text instead.
  Checked: quotation 2's internal remark no longer appears in the print. Not checked with a quotation that
  has terms text (none in the test data).
- Save problems were `alert()` pop-ups one at a time. Now inline (header fields in their labels, item rows
  on the row), all at once, with a count on Save.

Open:
- [FIXED 2026-12-06, see "Money / tax fixes"] **Total Quote Value can be typed in, but Save ignores it** and stores the sum of the rows. The box should
  be read-only (it already recalculates on double-click), or a typed total should be refused.
- The terms table on the print still lists Payment / Delivery / Packing / Freight / Validity labels in code;
  they never have data. Either add those fields to the quotation or drop them from the print.

## Customer PO (`mfgpo`), 2026-12-06

Fixed:
- PO date, valid from / to, follow-up date and line due dates came back a day early (`mfgpoBundle` in
  `server.js` used `toISOString()`), so every Modify + Save moved them back a day. Now `to_char`.
  Checked: PO-INV-42497595 is stored as 2026-11-05 / 2026-11-05 / 2026-12-05 and the screen shows the same.
- New PO defaulted to yesterday before 05:30 IST (`todayStr()`). Now local date.
- **Print showed no item rows** (it read `itemCode`/`itemName`; lines carry `code`/`name`), and for a customer
  without a stored address it threw on `dom.custAddr` (no such element), so print never opened. The remark
  read `note.remarks` (the field is `remark`). All three fixed; checked: PO-INV-42497595 prints its row
  (B1, BRASS BALL VALVE, 300 x 150) and its remark.
- Changing a row to a different item kept the old item's rate; an unknown code left the old name on screen. Fixed.
- Save problems were `alert()` pop-ups one at a time. Now inline (header fields and item rows), all at once,
  with a count on Save. The "are you sure" confirm and the server's messages are unchanged.

Open:
- [FIXED 2026-12-06, see "Money / tax fixes"] **A PO saved with 0% GST reloads as 18%.** `renderNote` (`public/mfgpo.js`) sets the GST box to
  `note.tinPerc || 18`, so a stored 0 shows 18, and Modify + Save then stores 18% and adds 18% tax to the
  PO value. 119 of 121 POs in the test data have `tinperc = 0` (and `purchval = 0`, seed rows), so this
  needs a decision: show the stored rate for saved POs (default 18 only on New), or treat 0 as "not set".
- [FIXED 2026-12-06, see "Money / tax fixes"] **Printed Order Value leaves out GST.** Print totals the line amounts (`note.totalVal` does not exist), while
  the screen's PO Value is "inclusive of Taxes" and adds the GST rate. PO-INV-42497595 prints Rs. 45,000;
  the screen would compute 53,100 at 18%. Decide which the customer copy should show (or print both).

Also fixed later (2026-12-06): after New, the title kept the previous PO's status badge ("Open Order"). Now hidden.

## Delivery Challan (`dc`), 2026-12-06

Fixed:
- DC date and customer PO date came back a day early (`dcBundle` and the customer-PO picker in `server.js`).
  Checked: DC 4 is stored as 2026-11-05 / PO date 2026-11-04 and now shows the same; its print says 05/11/2026.
- New DC defaulted to yesterday before 05:30 IST. Now local date.
- **Saved DCs showed a blank Customer PO.** The picker lists only POs still open for dispatch, so once a PO was
  fully dispatched (`potally`), its own DCs lost the PO number on screen (DC 4 / PO 15396). By code read, Modify + Save
  would then either ask for a PO or save the DC with the PO number blanked. The DC's own PO is now added to the list when it is missing.
- After New, the title kept the previous DC's "Invoiced (7047)" badge. Now hidden.
- Typing an unknown item code left the previous item's name, stock and PO balance on the row. Now cleared.
- Save messages were wrong or misleading: "Qty should not be greater than 0" (meant "must be more than 0"), and
  the row number counted only filled rows, so it could point at the wrong row. Unknown item codes were not
  checked at all. Now inline, all at once, with the real row number and a count on Save.
- "More Actions" swallowed Find and sat at the far left of the footer. Find is back by the search box and
  More Actions sits next to Save.

Open:
- The DC quantity is not checked against stock (Stk.Qty is shown but a DC can send more than is in the store).
  Confirm whether negative stock is allowed before adding a check.

Fixed in the layout: "Form VAT 515" showed although the markup hides it. A modern-theme rule forces
`display:flex !important` on every button, which beats inline `display:none`. Same on Sales Invoice (Exc. Invoice
Printer). Each redesigned screen now re-hides such buttons (see Shared).

## Sales Invoice, Manufacturing (`invoice-mfg`), 2026-12-06

Fixed:
- Invoice date, DC dates, PO date, ARE and D3 dates came back a day early, and **the invoice time showed 5:30 hours
  early** (invoice 7047 stored at 00:00 showed 18:30). `invoiceMfgBundle` and the customer-DC picker now use `to_char`.
  Checked: 7047 shows 05-11-2026 00:00; print shows 05/11/2026.
- New invoice defaulted to yesterday before 05:30 IST. Now local date.
- **The customer list depended on the previous record's mode**: after New, opening a saved invoice showed a blank
  customer (7047 lost "Karan"), and New after viewing listed all 78 customers instead of only those with DCs
  waiting. Now decided by whether the record is new. Checked both ways.
- Save problems were `alert()` pop-ups one at a time ("Select atleast a DC....."). Now inline, all at once, with a
  count on Save, and they say why (no DCs waiting vs none ticked, invoice value 0).
- "More Actions" swallowed Find, and the footer took three rows. Find is back; the footer is one wrapping row.

Open (tax / money, not changed):
- GST rate 18% is correct for brass parts and job work (kept fixed by decision). The missing piece was exports:
  **done 2026-12-06**, see "Export / SEZ supply type" below.
- [FIXED 2026-12-06, see "Money / tax fixes"] If both P&F % and P&F Rs are filled, the % is used and the Rs figure is silently ignored.
- Saved invoice 7047 (test data) has total 32,62,360.48 but a stored GST split of 0, so the GST box shows 0.00 GST.
  Same pattern as Purchase Invoice 12415.

## Server-wide: dates one day early (`server.js`), 2026-12-06

Fixed:
- pg returns `date` / `timestamp` columns as local-time Dates; `toISOString().slice(0, 10)` turns them into the
  UTC date, which is the previous day for anything saved at local midnight (every date-only column in IST).
  All 63 date-only conversions now use the existing `formatDateInput()` (local getters), plus the generic date
  parser, the day register, the GRN bundle (GRN date, DC date, PO date), the receipt voucher date, and the
  new `localDates(row)` helper for the Labour / SubCon DC bundles. Checked against the database on DC 4,
  invoice 7047, Labour PO, SubCon PO 1, SubCon DC Out 3 and SubCon SCN 2: the screen now shows the stored date.
- **Cash flow report started in the wrong month**: `startOfMonth`, `sixMonthsAgo` and the default "from" date were
  built at local midnight and converted with `toISOString()`, so in IST they became the last day of the previous
  month. Now `formatDateInput(...)`.
- Front-end "today" defaults built with `toISOString()` (yesterday before 05:30 IST) now use `window.erpToday()`
  (`public/window-kit.js`) on every screen in this pass.
- Left as is (correct): `analyticsAddDays` (works in UTC on purpose) and the calibration next-due date.

## Labour PO / DC In / DC Out / Invoice, 2026-12-06

Fixed:
- Save problems show at the field instead of pop-ups (all four); Save success is a toast.
- Labour PO could be saved with no items. Now it says "Add at least one item before saving."
- Labour DC In "Add Line" accepted quantity 0.
- Labour Invoice: the customer list was the full customer list on New instead of customers with pending DCs
  (`populateDropdowns(forNew)`), same fix as Sales Invoice.
- Labour Invoice footer took three rows at 1024 and 1440 (no More Actions menu, five print buttons): now two rows.

Open (behaviour / money, not changed):
- **Labour DC Out lets you return more than the customer's balance** for a line; only the stock check runs.
- Labour Invoice GST 18%: correct; exports now handled by the supply type (see below).

## SubCon PO / DC Out / DC In / SCN / Invoice, 2026-12-06

Fixed:
- All five: Save problems show at the field (inline), Save success is a toast, theme and layout applied.
- SubCon PO: Print while editing showed an OK-only pop-up asking "Do you want to save changes?" (a question
  with no No). Now it says "Save the work order before printing."
- SubCon DC Out: supplier, store and DC number were only checked by the server, so the clerk got a pop-up after
  the round trip. Now checked at the field before saving (the server checks stay).
- SubCon DC In: its footer had no class, so it was unstyled and scrolled away; and a shared rule painted its
  items table as an entry strip, which squeezed the grid to one row. Both fixed in `family-po-layout.css`.
- SubCon DC In / DC Out / PO: legacy navy / grey / red inline text and the light-yellow hint box were unreadable
  on the dark theme; mapped to theme colours.

Open:
- SubCon DC In `buildPayload` drops rows that have quantities but no item before validating (`filter(l => l.itemId > 0)`),
  so its "Select Valid Item Code" check can never fire and such rows vanish silently on save.
- SubCon DC Out validates only row 1 on the client; empty middle rows are caught by the server.
- Test record SubCon DC In 3 (`TEST-GRN-...`) has store 0, so it opens with no store. Data only: the server
  refuses a save without a store.

## Inspection: Random, Individual, SubContract, Common samples, 2026-12-06

Fixed:
- The window was a fixed 980/1040px card (dead space on wide screens) and the footer buttons stacked into a
  column. Now full width with a one-row sticky footer (`inspection-layout.css`).
- At 1024 the DC No. picker was squeezed to about 55px; the head rows now wrap.
- Grid rows carried inline white stripes under the dark theme.
- Save problems show at the field (inline) with plain messages; Save success is a toast.

## Customer PO footer, 2026-12-06

Fixed:
- The Customer PO footer was not sticky, so at 1024x768 Save sat below the fold. Now sticky like the others.

## Stores, Production, Masters, Finance, HR, Maintenance (58 windows), 2026-12-06

These windows keep their modern-theme.css layout (already compact: title, field grid, items table, sticky
action bar). They now get the Foundry theme (`window-foundry.css` scope) plus `foundry-generic.css` for what the
dark theme exposed. Scanned at 1440x900 and 1024x768: no clipped fields, no page overflow, footer visible.

Fixed:
- **Unreadable panels** (light background under light text): Assembly, Plan, CAPA and Estimate item grids;
  Salary staff list, gross / deductions / net-pay cards; Staff Loan staff list; Breakdown and Calibration form
  frames. Now graphite surfaces.
- **Dark text on dark** (legacy slate / navy / Bootstrap inline colours): the hub windows (Stock, Traceability,
  Traveler, Spectro, Gauge, Recipe), Attendance note, Salary labels, Unit Convert result, Audit chain status,
  and "* Optional Fields" hints on the Masters. Mapped to theme text / status colours.
- List boxes (Customer, Supplier, Item ...): the selected row used the browser's light highlight.
- Dates a day early before 05:30 IST: "today" defaults in Bank Transactions, Cash Flow (today and week start),
  Gauge calibration (date and next due), Packing, Spectro and GRN, and invoice dates in the GST reports /
  GSTR-1 export, now use the local date (`window.erpToday`). `window-kit.js` now loads before those scripts.
- Save validation in these windows showed as pop-ups (the shared #info dialog or alert()). `window-kit.js` now shows
  them as an inline note by Save (or at the field the code focuses, as in Payments / Receipts / Bank / Advance),
  and "saved" messages as a toast. Checked with New + Save on 40 windows (confirm answered No, nothing saved):
  every one showed its note and no pop-up; Staff Loan, Salary and Maintenance already used toasts.
  Messages keep the legacy wording ("Please Enter the Customer Name."), since they come from the server.
- Traceability window used keycap emoji as step numbers (against the no-emoji rule); removed, the
  "Step 1:" text already numbers them.

Open / not done:
- Status badges in Attendance and the Audit trail keep their light chip colours (dark text on light chips,
  readable; left as status colours).
- Salary auto-calculates on open and the server answers 400 "Enter the Basic Salary" (handled silently by
  `doCalc(false)`); noise in the network log, not a user-facing bug.
- Windows opened from the sidebar stack as fixed overlays; with many open, an older window's title bar can show
  above the active one. Workspace behaviour, not theme; worth a look in `nav-shell.js` / workspace tabs.

## Shared (all business windows)

Open:
- The post-save dialog ("<Screen> Saved: Print & Continue / Continue / Print Only / Stay on Screen", built by
  `public/wizard-shell.js`) still uses the old teal primary button inside Foundry-themed windows. It is shared
  by every screen, so it should be restyled once (copper primary, Foundry surface), not per screen.
- The "More Actions" footer menu (`public/wizard-shell.js`, "Group secondary footer buttons") moves every footer
  button whose id is not save / print / close / prev / next into the menu, including a screen's **Find**
  button, and inserts the menu button as its own row above the footer. On Quotation this hid Find (the search
  box had no button) and pushed the Terms box under the footer. Fixed for Quotation in `quote.js`
  `dockChrome()`; each redesigned screen with this menu needs the same check (or add `find` to the
  keep-visible list in wizard-shell.js once for all screens).

## Export / SEZ supply type (Sales Invoice, Labour Invoice), 2026-12-06

Built (terms in `GLOSSARY.md`):
- Supply type on each invoice: Normal / Export-SEZ under LUT (0%) / Export-SEZ with IGST paid (IGST 18%).
  Defaults from the customer: State 96 "Other Countries" gives LUT, others Normal. Old invoices read as Normal.
- One GST rule for screen and server: `public/supply-tax.js` (tests: `tests/supply-tax.test.cjs`). The server
  rejects rates that do not match the supply type.
- LUT No. and valid-till on Master > My Company Details (per year, `misc.lut_no / lut_upto`). Export under LUT
  with no LUT on file: Save is stopped at the Supply Type field. LUT expired: saved, with a warning toast.
- Prints: the LUT / IGST export line on the tax invoice (Sales and Labour) and the Sales export print; the
  export print's old "Rule 19 / ARE-1 / EOU" heading now shows the supply type.
- New columns: `dcinv.supply_type`, `dcoutgoinginv.supply_type` (default 'N'), `misc.lut_no`, `misc.lut_upto`;
  state codes 96 / 97 added to `tax-engine.js`.

Open (next piece of work, not done):
- **GSTR-1 export files every invoice as B2B.** Export invoices belong in table 6A (EXPWP with IGST / EXPWOP
  under LUT) and SEZ sales in SEZWP / SEZWOP (`generateGSTR1Summary` in `tax-engine.js`, GSTR-1 export in
  `exportGstr1Json` in `public/gst-reports.js`). Needs the supply type plus shipping bill no. / date and port code.
- **e-invoice JSON** (`generateEInvoiceJson`, tax-engine.js:568): SupTyp is only B2B / B2C; exports need EXPWP / EXPWOP / SEZWP /
  SEZWOP and the ExpDtls block (port, shipping bill, country, currency).
- Shipping bill no. / date and port code are not captured anywhere yet (left out on purpose; see above).
- **Company "More" / EOU dates may load blank**: `dateText()` in server.js does `String(value).slice(0, 10)` on
  `date` columns, which `pg` returns as Date objects ("Sun Dec 06"), not "YYYY-MM-DD". The new LUT date avoids it
  with `to_char`; the EOU licence / bond / notification dates and the opening-balance date still go through
  `dateText`. Check in the browser and switch those selects to `to_char` like the Inspection loaders.
- Verified in the browser 2026-12-06 (2025-26, throwaway DCs since removed): LUT, IGST-paid and Normal saves, missing / expired LUT, server rejects wrong rates, prints. The 2026-27 year was not used (its seed login password has been changed).

## Money / tax fixes, 2026-12-06

Decisions taken with the user (all as recommended):
- **Customer PO 0% GST** (`public/mfgpo.js` renderNote): a saved PO shows the rate it was saved with; 0% stays
  0% (export orders). New POs still start at 18%. Seed POs stored with 0 now show 0%.
- **Customer PO print**: Sub Total, GST @ saved rate, Total Order Value (incl. GST), same figures as the screen's
  PO Value; line amounts include the discount like the screen.
- **Purchase Invoice header vs rows** (`public/invpurch.js`): the item rows are the truth. The GST strip always
  shows the row sums; when the saved header differs by more than Rs 1, a note says so and that Save will store
  the row figures. Invoice 12415's header (CGST / SGST 3,442.50, zeroed by a test save on 2026-12-06) was put back.
- **Purchase Invoice rates on a state switch** (`recalcRow`): the total rate is carried across
  (IGST 18 <-> CGST 9 + SGST 9). This was the real cause of lines ending up at 0%; a deliberate 0% line stays 0%.
- **Quotation total**: read-only; it is always the sum of the rows.
- **P&F % and Rs both filled** (Sales and Labour Invoice): Save stops with "Fill P&F % or P&F Rs, not both." at
  P&F Rs (the Sales Invoice opens its optional panel to show it); the server refuses the same case.
- Tests: `tests/money-fixes.test.cjs`.

## Export GST returns: GSTR-1, e-invoice, shipping bill, 2026-12-06

Done (decided with the user):
- **Five supply types**: Normal, Export under LUT, Export with IGST paid, SEZ under LUT, SEZ with IGST paid.
  An export needs Place of Supply 96; an SEZ type needs the customer's GSTIN (inline error at Supply Type, and the
  server refuses the same). The two LUT types need the LUT number on My Company Details.
- **Export Details** button on a saved Sales Invoice with an export type: shipping bill no. / date and port code,
  stored on the invoice's DC rows and shown on the export print.
- **GSTR-1 file** (FIXED): was fixed GSTIN 29AABCB1234F1Z5 and period 032027, every invoice under B2B (even with
  no GSTIN), dates in the wrong format, and an invoice listed once per year its customer exists in. Now built on
  the server (`tax-engine.js buildGstr1Json`) into b2b (R / SEWP / SEWOP), b2cl, b2cs and exp (WPAY / WOPAY) from
  the saved invoice tax; GSTIN from the company, period from the report's To date.
- **e-invoice JSON** (FIXED): SupTyp EXPWP / EXPWOP / SEZWP / SEZWOP, the invoice's own rate (0 under LUT) instead
  of the item master's 18%, export buyer URP / 96 / 999999, ExpDtls when filled. Also fixed: the date came out
  empty ("Sun Dec 06" was sliced), totals were read from the first DC row instead of the one that carries them,
  and customer / item joins without the year could duplicate lines.
- **GSTR-3B and GSTR-2B** (FIXED): vendor / supplier joined without the year, so a purchase could be counted once
  per year its vendor exists in.

Not done (logged):
- GSTR-1 has no `hsn` and `doc_issue` tables, and puts each invoice in as one item at its single rate.
- e-invoice has no CntCode (the customer master has no country).
- E-way bill for the movement to the port (sub-supply type 3, export) is not generated from an export invoice.

## Fake GSTINs / start-up filler, foreign currency, customer year joins, 2026-12-06

Decided with the user (all as recommended):
- **Company GSTIN** (FIXED): it is blank today. GSTR-1 file, e-invoice and e-way bill downloads are refused until a
  valid GSTIN is entered in Master > My Company Details (the GSTR-1 summary still shows). Company save checks the
  format and that it starts with the company's state (24); error inline at My GSTIN. All fake fallbacks are gone.
- **Start-up filler** (FIXED): `seedGSTDefaults` (db.js) filled every missing GSTIN / state with made-up ones, and
  every missing HSN / heat / batch / MTC number with made-up ones, on each start, so unregistered customers became
  "registered". It now clears those exact fake values instead: 2 customers, 2 suppliers, 1 vendor GSTIN and the
  heat HT-BRASS-704 / batch BT-2026-081 / MTC-EN10204-982 rows are blank again, for users to fill.
- **Exchange rate** (FIXED): Sales Invoice asks "Exchange Rate (Rs per unit)" when the currency is not Rupees (it was
  always saved as 1). GSTR-1 and the e-invoice convert to rupees; the e-invoice gets ForCur (e.g. USD).
- **Customer / item year joins** (FIXED): the 10 inspection screen and print queries now pick the customer and item
  of the record's own year.

Not done (logged):
- State codes the filler set to 29 Karnataka can't be told apart from real ones: check customers / suppliers /
  vendors whose state is 29 but whose GSTIN is blank.
- HSN 8482 on 3 items may be filler: check them.
- Labour Invoice has no exchange rate box (its currency also saves as 1).

## Made-up heat numbers and trace report, 2026-12-06

- **Labels, packing, traveller, barcode hub, MTC prompt** (FIXED): no longer invent heat HT-BRASS-704 / HT-GEN-01
  or batch BT-2026-081 / BT-2026-421 when none is recorded; they print "-" or stay blank. The barcode window and
  export centre no longer start pre-filled with the fake heat.
- **Traceability report** (FIXED, rewritten with the user): it invented most of its content (hard-coded work orders,
  machine, chemistry, tensile, "Accepted" / "VERIFIED PASS", suppliers, customers, store stock) and linked any
  dispatch to the newest purchase whatever its heat. `traceability-engine.js` now traces only recorded rows:
  Invoice / DC -> heat on its lines -> purchase lines with that heat; Heat / Batch -> purchase lines -> every
  dispatch line with that heat; plus the Spectro analysis for the heat. Unrecorded values show "Not recorded";
  work order / machine / stock sections are gone (nothing links them to a heat). Screen, on-screen print and the
  PDF use the same data. No heat numbers are recorded on any purchase or dispatch line yet, so traces find
  nothing until users enter them. The sample-preset buttons are hidden.
- Tests: `tests/no-made-up-data.test.cjs`.

Not done (logged):
- **Spectro heat analysis invents lab results**: FIXED (2026-12-06). Decided with the user:
  - QA status is still picked by hand, but checked. New analyses start at PENDING REVIEW. PASSED is refused when
    any required reading is blank or outside the grade's limits (required = every element with limits for the
    grade, plus tensile, elongation and hardness).
  - Blank readings are stored as blank (NULL), never the typical value; no automatic zinc. Tester, equipment and
    RoHS exemption are blank unless entered; RoHS / REACH only when ticked. Column defaults dropped (rohs/reach
    default false, status default PENDING_REVIEW).
  - The screen starts empty (no random HT-BRASS heat), shows NOT TESTED / OUT OF SPEC / OK per element, and
    changing the grade keeps what was entered.
  - MTC prints from any saved analysis with its real status and CONFORMS / OUT OF LIMIT / NOT TESTED per row;
    a heat with no saved analysis is refused (404).
  - Tests: `tests/spectro-honest.test.cjs`. Live check on 2025-26: 9/9, test rows removed.
  - Not checked: existing analyses saved before this fix may hold typical values; there were none in the DB.
- **Other made-up defaults**: FIXED (2026-12-06). Decided with the user:
  - Packing: a save is refused without a part code, a piece weight (APW) and at least one carton with a gross
    weight. A blank tare counts as 0 kg. No more 15 g / box of 1000 / 0.2 kg tare / made-up carton, customer,
    work order, part name, packer or "scale calibrated, VCI polybag" remarks; the prints show '-' (and the
    company name only from My Company Details). Sample piece count still starts at 20.
  - Traveller: refused without a part code or planned quantity. Heat, batch and work order stay blank when
    unknown (was HT-STD-001 and random numbers; the column defaulted to HT-BRASS-704). The 6 standard stage
    names stay; machine, operator and QC start blank, stage 1 is in progress and the rest PENDING (stage 1 was
    saved PASSED with a made-up QC note). Print shows the item's grade as Raw Material Spec, or '-'.
  - Labels: an unknown item is refused (404) instead of using the first item or B1 / SS-304; the window opens
    blank and won't print until an item is picked. Quantity, grade and drawing are blank or '-' unless entered.
  - Export centre PO number starts blank and is required; order-book export no longer shows 'B1 / Brass Part'
    for lines without an item.
  - Tests: `tests/no-made-up-defaults.test.cjs`; `tests/piece-packing.test.cjs` now passes a company name.
    Live check on 2025-26: 14/14 (one read from the DB), test rows removed.
- **Gauge register and setup recipe defaults**: FIXED (2026-12-06). Decided with the user:
  - Calibration log: the result starts blank and must be picked; "calibrated by" is required; the measured GO /
    NO-GO diameters start blank (they were pre-filled with the nominal values); wear status is blank unless
    entered. PASS is refused when a measured diameter is outside the band between the gauge's GO and NO-GO
    nominals (no separate wear allowance is stored - add one if the lab works to a wear limit).
  - New gauges: no last-calibration date means NOT CALIBRATED with no due date (was: calibrated today). Brand,
    class of fit, pitch, nominal diameters, control no and thread size start blank; the 6-month interval,
    10000-cycle wear life and 'Tool Crib' location stay as editable starting values.
  - Found while fixing: editing any gauge reset its last-calibration date to today (the form has no date field).
    Editing now keeps the stored calibration and due dates.
  - Setup recipe print: no made-up QC note or 'Master Setter'; recipe and gauge column defaults dropped.
  - Not changed: the licence number default is the software's own licence key, not business data. The tooling
    and thread preset libraries stay (they are picked on purpose).
  - Tests: `tests/no-made-up-defaults.test.cjs`. Live check on 2025-26: 9/9 (two dates read from the DB because
    the API sends dates as UTC timestamps), test rows removed.
- Not checked: the traveller's stage-update screen for its own defaults.

## Item Master units (2026-12-06)

- **Ordering Unit and conversion factor are stored but unused** (OPEN, user chose to leave it). `item.purchase_unit`
  and `item.unit_convert` are saved and copied to a new year, but no Purchase Order, GRN or stock code reads them: a
  GRN quantity goes into stock as typed, so e.g. "1 PIPES = 18 KGs" converts nothing.
- **Add Units panel unreadable**: FIXED. It kept the light `styles.css` box inside the dark Item window, so its labels
  were near-invisible and the title / button strips overhung. `modern-theme.css` now themes the box, labels and list.
- **Add Units list showed only codes**: FIXED. It shows "CODE - Name" when the saved name adds something (not '-'
  or the code again).
- **Negative conversion factor accepted**: FIXED. When the stock and ordering units differ the factor must be above 0;
  same-unit items are always 1 (they no longer need a typed factor).
- Seen, not fixed: the item save fills a blank HSN with 8482 and a blank GST rate with 18 (`server.js` handleItemSave),
  the same made-up-default pattern fixed elsewhere.
- Tests: `tests/item-units.test.cjs`. Live check on 2025-26: 3/3, nothing saved.

## Cash flow hub (2026-12-06, found during the Hallmark redesign)

- **Total liquid funds and the 30-day forecast left out every bank account**: FIXED. `getFundTransBalances` returns
  `bankBalances` (opening balance plus bank transactions), but the overview and forecast handlers summed the raw
  `banks` rows, which have no `balance` field, so banks counted as 0. The overview also sent those raw rows, so each
  bank showed with no name and a ₹0 balance. Both handlers now use `bankBalances`. On the test company the total
  went from ₹-1,250 (cash only) to ₹1,26,250.
- **A zero forecast showed liquid funds instead**: FIXED (`projectedNet || totalLiquid` is now `??`).
- **The chart drew a 6px bar for a month with nothing in it**: FIXED. Zero now draws no bar.
- **Voucher preview had a hard-coded company**: FIXED. "BHARANI BRASS INDUSTRIES" and its tagline are replaced by the
  first line of the print heading and the short address from Master > My Company Details (blank if none set). The
  sample date and "ABC Metals" placeholders are gone too (the script always filled them anyway).
- **Bank overdraft sign**: FIXED. The Banks master labels the choice Credit [+] (default) and Debit [-], but the
  Dashboard and Receipts counted Debit as positive, and Cash Flow, Payments, Bank Transactions and the Cash & Bank Book
  ignored the choice. The user chose to follow the screen. One shared expression (`BANK_OPENING_SIGNED` in
  `server.js`) now signs the opening balance in all five places. Note: both test banks are saved as Debit, so they now
  show as overdrafts (HDFC -72,500, SBI -50,000, total liquid -1,23,750) until someone re-saves them as Credit.
- Seen, not fixed: the Dashboard bank list shows opening balances only (it ignores bank transactions), and the Bank
  Transactions balance counts cancelled transactions (its `bank_trans` sum has no `status_c = true` filter, unlike
  the other screens).
- Seen, not fixed: the voucher preview date shows as 2026-12-06 (ISO) while the rest of the app uses DD-MM-YYYY.
- Tests: `tests/cashflow-redesign.test.cjs`. Checked in the preview on FY 2026-27: all five tabs open and render, and
  nothing was saved.

## HR windows (2026-12-06, found during the Hallmark redesign)

- **"No active employees" shown beside a filled staff list** (Attendance, Salary, Staff Loan): FIXED. The scripts set
  `hidden` correctly, but `modern-theme.css` gives `.att-empty-state`, `.sal-empty-state` and `.loan-empty-state` a
  `display` that beat `[hidden]`. `hr-layout.css` makes `[hidden]` win in these windows.
- **Staff Loan's "+ Add Employee" closed the Salary window** instead of Staff Loan: FIXED (`closeStaffLoan`).
- **Attendance day cells were never coloured**: FIXED. attendance.js adds `code-p`, `code-a` and the rest to each cell,
  but no stylesheet styled them, so only the legend had colours. Each status now has its own colour, and the letter stays.
- Seen, not fixed: selecting an employee on Salary auto-runs Calculate, which returns 400 "Enter the Basic Salary..."
  when the employee has no basic pay set. Harmless, but it fills the console.
- Seen, not checked: Salary shows Old Balance 500 for the test employee while Net payable reads 0.00 before Calculate.
- Tests: `tests/hr-redesign.test.cjs`. The two older failing HR tests (section `no-layout-override`, payslip fonts)
  were failing before this change and still fail.

## Left navigation rail (2026-12-06, Hallmark redesign)

- **Dark Theme toggle removed** on purpose (the app has one mode now). `modern-theme.js` always applies "light" and
  ignores a saved "dark" choice from before, so a user who had picked dark gets the light shell on next load.
  `app.js` still guards `#btn-toggle-theme` (a regression test needs that guard); it is harmless with no button.
- Risk: `ux-redesign-shell.test.cjs` checks that the `nav-shell.js` cache key starts with `20261130`, so a new key has
  to keep that stem (`20261130_sb1`), or the test fails.
- Revert: remove the `sidebar-layout.css` link line in index.html. Backups of the touched files: `.hallmark/backup/sidebar/`.

## Command palette (2026-12-06, Hallmark redesign)

- **Arrow keys moved the selection out of sight**: FIXED. Past the 10th row the selected row scrolled out of the list;
  `renderPaletteList` now keeps it in view (`scrollIntoView({ block: "nearest" })`).
- **Rows rendered as centred, bordered boxes** (a shared button rule beat the palette's own): FIXED in `palette-layout.css`.
- Seen, not fixed: searching "guide" lists "User Guide & Knowledge Base" twice, once as a menu screen and once as the
  Help shortcut. Both open the guide.
- Revert: remove the `palette-layout.css` link line in index.html. Backups: `.hallmark/backup/palette/`.

## Dark sweep (2026-12-06): the rest of the app in dark Foundry

- **Joined the theme list** (`window-foundry.css`, 19 selector copies, and `foundry-generic.css`): Packing hub,
  Correspondence, GST reports, Company more/EOU panels, Status and generic popups, User Guide, the export, EOU and
  debit invoice dialogs, Ask/Info confirm boxes, item more/assign, gauge issue/calibration, notification, metal rate,
  GST portal, barcode, cash flow bill matcher, export centre and the login licence box.
- **New files:** `shell-layout.css` (top bar, tab strip, workspace, footer), `login-dark.css` (sign-in colours only),
  `foundry-inline.css` (generated by `.hallmark/gen-foundry-inline.cjs`). Each has its own revert line in index.html.
- **Risk, inline colours:** `foundry-inline.css` maps light inline `style="background:..."`, dark inline `color:` and
  the old coloured gradient title bars inside themed windows by attribute matching. New markup with a light inline
  colour not in the list stays light until the generator is re-run. Status text keeps its role (red, green, blue) in a
  light shade.
- Left on purpose: print preview (shows the paper), the dashboard legend swatches, the photo panel on the sign-in page.
- Seen, not fixed: the guide's chapter tags and some window titles use mono capitals (content, not theme).
- Backups: `.hallmark/backup/dark-sweep/`.

## Repo audit fixes (2026-12-06)

- **Sessions expire after 12 hours** (`SESSION_HOURS` in server.js). Expired rows are deleted at each login (2,899
  were waiting). Cookie now has Max-Age and, on https (or `X-Forwarded-Proto: https`), `Secure`. `currentSession` and
  `getSessionWithFallback` were folded into `openSession`.
- **Old-format passwords** (reversible byte shift) are replaced by a real hash the next time that user logs in.
  Users who never log in again keep the old format until an admin resets them.
- **Invoice numbers**: Sales and Labour invoice saves now check for a duplicate inside their transaction, under one
  advisory lock per factory + year + invoice number, so two clerks can no longer save the same number.
- **Login lockout** is per IP (30 tries / 15 min) and per IP+username (5 tries); a username alone can no longer be
  locked out from another machine.
- **Audit trail**: writes take a lock per chain, so parallel writes no longer show "CHAIN_BROKEN". The signing key is
  `AUDIT_SECRET`, else a random key in `.audit-secret` beside server.js (created on first start). **Back that file up
  with the database**: without it the trail cannot be verified. On first start 3,610 rows signed with the old in-code
  key were re-signed with the new one; rows that failed the old key were left as stored.
- **Metal-rate changes** are now written to the audit trail (the call had the wrong arguments and hid the error).
- **Deleted**: the GSTR-2B "Load Portal Simulation" button and its invented data, and the unused `/api/gst/calculate`
  calculator that rounded half-paise cases down (Rs 4,550.50 at 18% gave CGST 409.54). Real invoices use `gstSplit`.
- Not run live: a fresh login (the E2E login is not in config.py). Covered by `tests/audit-fixes.test.cjs`.
- Backups: `.hallmark/backup/audit-fix/`.

## Login username box (2026-12-06)

- The login username box only allowed A-Z, 0-9 and spaces, and turned every letter into a capital, so email usernames (with @ and .) could not be typed. The server then matched the name exactly, case included. Fixed: the box keeps what is typed, and the server matches the username without case, preferring an exact match. Backups in `.hallmark/backup/login-fix/`.

## Login crash on short old passwords (2026-12-16)

- The audit fix that re-stores old-format passwords as a hash at login called hashPassword, which refuses passwords under 12 characters (the rule for new passwords). Users with a short old password got "The server could not complete that request." Fixed: login passes minLength 1 for this re-store; choosing a new password still needs 12. Backups in `.hallmark/backup/login-fix2/`.

## GRN print (2026-12-16)

- Date & Time ran off the page: the server sent the receipt time as `String(Date)` ("Wed Dec 16 2026 ... (Coordinated Universal Time)"). It now sends `YYYY-MM-DDTHH:MM`; the print shows `DD/MM/YYYY HH:MM`. This also fills the Date & Time box when an existing GRN is opened (it was blank).
- Every quantity printed 0.00 or "-": the print read `qtyDc/qtyReci/qtyAccp/qtyRej`, which the server never sends. It now reads the grid fields `dnQty/qty/rejQty/toStock`. Test: `tests/grn-print.test.cjs`.
- Seen, not changed: `server.js` lines ~5836 and ~6782 also call `String(date).slice(0, 10)` on DATE columns, which gives "Wed Dec 16" rather than a date; the year filter at ~6782 may drop rows.

## Date seam: date and timestamp columns as text (2026-12-16)

- `db.js` now returns `date` as `"YYYY-MM-DD"` and `timestamp` as `"YYYY-MM-DDTHH:MM:SS"`; `timestamptz` stays a Date. Reasons and rejected options: `docs/adr/0001-calendar-values-as-text.md`.
- Fixed by this: currency-today date (~5836), the work-order year filter (~6782, which compared "Wed Dec 16" with "2026-04-01" and could drop rows), the material issue note date (~9209), employee doj/dol (~2835), and every place that sent a date as a UTC ISO string or used `toISOString().slice(0, 10)` (a day early before 05:30 IST).
- Grep of Date methods on row values (server.js and the engine files): only three needed a change.
  - `server.js` ~9468, tool crib `date_trans_t.getDate()`: now formats the text.
  - `server.js` ~11696, GRN `recdate`: now `slice(0, 16)`.
  - `toolDay()` ~9437, called with row values by PO validFrom/validTo/dueDate and IST date: it now accepts text. This one was missed by the grep and found by the preview sweep, where `/api/po` returned 500.
  - Every other site wraps the value in `new Date(...)` first (excel, traveler, spectro, tax, print-kit and gauge engines; `scnStamp`, `enqDay`, `docRegDay`, `formatDateInput`, `localDates`), which works with text.
- Checked: `tests/date-seam.test.cjs` (round trip, and the audit chain verifies through the app pool); 162 GET routes, 318 register rows and the register prints in the preview showed no 500s, no "Invalid Date" and no long Date strings.
- Risk to watch: a new `row.someDate.getX()` call will throw. The ADR says to wrap the value in `new Date(...)` first.
- Backups: `.hallmark/backup/date-seam/`.

## GRN print: Received and Accepted columns (2026-12-16)

- The server GRN print (`renderGrn`, opened from Browse Records) put the supplier DC qty under Received and the received qty under Accepted. It now prints DC Qty, Received, Accepted and Rejected, matching the screen print.
- Both prints, the screen one included (my earlier fix), took Accepted from `toStock`. But `toStock` is the temporary stock booked at receipt (`tmpstkqty`, which equals the received qty), not the accepted qty. The real accepted qty is `accpqty`, written by the Store Credit Note inspection. GRN 8 printed 150 accepted with 30 rejected out of 150; it now prints 120. The GRN bundle now also sends `accpQty`; before inspection, Accepted prints "-".
- Test: `tests/grn-print.test.cjs` (renders the print and checks each cell). Backups: `.hallmark/backup/grn-labels/`.

## Reports & Insights and "Needs attention" (2026-12-17)

- New: `reports-engine.js` (6 rules, 5 reports), routes `/api/reports/*`, the Reports & Insights screen (Utilities menu, `public/reports.js`, `public/reports-layout.css`) and a "Needs attention" block at the top of every cockpit role. Plan: `docs/ideas/reports-dashboard.md`.
- Each rule runs its report with a filter, so the count in the cockpit always equals the rows the report shows.
- Bills and open orders are read across all years for the factory; last year's unpaid bill still counts.
- Money (amounts, value and balance columns) is removed on the server for Store, Production, QA and HR. Thresholds are saved in `report_rule_settings`; only the Owner can change them (audited).
- The stock screen's query and "To Order" rule moved into `reports-engine.js` (`stockLevels`, `stockToOrder`) so the stock screen and the reorder rule cannot disagree. The stock screen's behaviour is unchanged.
- Test: `tests/reports-engine.test.cjs` (rule counts on known records, closed lines skipped, money hidden from Store, threshold changes, bucket edges).
- Not checked live: saving thresholds as the Owner through the screen. The preview login is a Plant Manager; the save path is covered by the test, and a non-Owner save returns 403.
- Seen, not changed:
  - The Accounts cockpit "receivables" sums `customer.open_bal` (opening balances), not unpaid bills (server.js ~2283).
  - Cockpit analytics and the summary look up purchase vendors in the `supplier` table (`supp_id = vendorcode`). Purchases belong to the `vendor` table (as the GRN register and payments use), so supplier names on purchases there can be wrong or missing.
  - Cockpit analytics count only the logged-in year.
  - The dark theme id lists in `window-foundry.css` hold the list twice on some lines (19 occurrences in 15 lines). Any append must replace all of them.
- Backups: `.hallmark/backup/reports-mvp/`.

## Custom report builder (2026-12-17)

- New: `report-builder.js` holds the dataset catalogue and turns a report spec into SQL. Also new: the `saved_reports` table, the routes `/api/report-builder/*`, and the builder in the Reports & Insights screen (Standard / My reports / Shared).
- Safety: every field, operator, calculation and bucket is checked against the dataset. User values only reach SQL as parameters. Each run is read-only with a 15-second limit.
- Money: a new spec that asks for money fields is refused (403) for Store, Production, QA and HR. A saved or standard report opened by those roles has its money parts dropped, and the screen says what was hidden.
- Row limits for some roles: Plant Manager sees only money owed to us in Outstanding; Production sees only customer orders in Open order lines. Both match the MVP.
- The five standard reports and the six rules now run through the builder, so a rule, its report and a user's copy share one definition. `tests/reports-engine.test.cjs` passes unchanged, and the sandbox rule counts match the MVP (72 / Rs 20,000, 121, 7, 1).
- Breakdown hours are read from the free text `brkdown.timespent` ("4.25 hrs", "2:30"). When that is blank, they come from `brkto - brkfrom` ("10:30 AM"). Other text gives no hours. This is done in SQL, so hours can be summed by machine or month.
- Test: `tests/report-builder.test.cjs`. It covers whitelist refusals, parameters only, money refusal and stripping, periods, buckets, the group / split / total sums, rejection % over all rows, breakdown hours, and the owner and sharing rules.
- Not checked live: sharing and editing as the Owner through the screen. The preview login is a Plant Manager; the test covers this, and a Plant Manager's share attempt returns 403.
- Seen, not changed:
  - Fixed after (same day): `print-theme.css:108` `.print-studio-field { display: ... }` overrode the `hidden` attribute; a `.print-studio-field[hidden] { display: none; }` rule now keeps it hidden. Was: The "Copy" picker in the print preview therefore shows even when print.js hides it, for every document without a copy badge (reports included). A `.print-studio-field[hidden] { display: none; }` rule would fix it.
  - `fund_trans.track_bill` links receipts to bills as free text, so a true days-to-pay figure is not reliable yet.
  - `modern-theme.css` puts its button rules in `@layer components` with `!important`. A screen that needs a button to look different has to override it from an earlier layer (`legacy`, as `reports-layout.css` does).
- Backups: `.hallmark/backup/report-builder/`.

## Wrong-number fixes (2026-12-22)

Decisions taken with the user: refuse shortfalls; keep the 8482 / 18% item default for a blank HSN or rate, but a real 0% stays 0%; the server works out the sales invoice GST split; GSTR-1 gets tables 12 and 13 in this change.
- **Outward shortfalls refused (FIXED).** Seven outward movements took stock or a balance batch by batch and silently dropped whatever was left over. A DC for 100 against 60 in the store set the store to 0 and lost the other 40. The seven are: DC, labour DC Out (customer's job-work balance), internal work order, store / tool / transfer issues (`issueFromStore`, `issueFromItem`, `issueFromReturnReceipt`) and the work-order return. Each now throws `shortfallError` (409) inside its transaction, so nothing is written. The top-level handler returns that message instead of a generic 500. Checked live: a DC for 509 B1 against 508 in store 4 is refused, with no DC row and stock still 508.
- **0% GST no longer turns into 18% (FIXED):**
  - The e-way bill now uses the invoice's saved rate (an LUT export got 18%). The DC e-way bill used a fixed 18% split as 9 + 9 even for another state; it now uses item rates and the customer's state. The e-way item rates in `tax-engine.js` now read `?? 18`.
  - Purchase invoice reopen: `i.gst_rate` / `i.hsn_code` from the item join overwrote the line's saved `gst_rate` / `hsn_code`. They are now aliased. Checked live: invoices 12415 and 140 now show their saved 0% line. Before, both showed the item master's 18%.
  - Purchase invoice save: an IGST line also got CGST + SGST at half the rate (`l.cgstRate || gstRate / 2`). `purchaseLineSplit` now keeps the rates as sent and works out the amounts.
  - The Sales Invoice supply label now reads `?? 9 / ?? 18`.
- **Sales invoice GST split worked out on the server (FIXED).** Manufacturing and labour invoice saves store CGST / SGST / IGST from `invoiceGstSplit` (the taxable value from the lines, times the rates). A screen total more than Rs 1 away is refused (it was Rs 10 on manufacturing; labour had no check). Labour also refuses a round-off above Rs 1 and no longer back-calculates taxable as total / 1.18.
- **GSTR-1 tables 12 and 13 (FIXED):**
  - The HSN summary spreads each invoice's taxable value and tax over its item lines by amount. Labour lines use the invoice SAC (default 9988, uqc NA, qty 0).
  - From the 05-2025 period it writes `hsn_b2b` / `hsn_b2c` (exports in b2c, empty lists left out); before that, `hsn.data`.
  - `doc_issue` lists one row per invoice-number series. There is no cancel flag on invoices, so cancel is 0.
  - An invoice with no lines, or with an item without HSN, stops the file and is named.
  - One item per invoice in b2b / b2cl / exp is right: an invoice has one GST rate.
  - Not confirmed against the official GSTN schema: whether the HSN description field must be `desc` or `hsn_user_desc`.
- Test: `tests/wrong-number-fixes.test.cjs`.
- Seen, not changed:
  - Sandbox seed invoices 7047 (MFG) and 7048 (labour) have taxable 0 and no GST stored, so re-saving them is now refused. Purchase invoice 12415's line is at 0% while its header holds CGST / SGST 3,442.50 (the existing "header differs" note shows). Invoice 140's line has gst_rate 0 with IGST 18%. All are test data.
  - The DC save checks the PO balance against `poBalQty` sent by the screen, not the PO on the server.
  - A GRN can receive more than the PO balance (the extra is not tracked). Subcon DC In can receive back more than was sent. Both are inward and were left as before.
  - Subcon DC Out does not take material out of store stock.
  - The sandbox company has no GSTIN, so the GSTR-1 file is not produced there (existing check). The table 12 / 13 builder is covered by the test only.
- Backups: `.hallmark/backup/wrong-number/`.
