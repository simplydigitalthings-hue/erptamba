# Reports and "needs attention" dashboard

## Problem Statement
How might we give each role one place that shows what is off target this week and turns into the
report they currently make by hand?

## Recommended Direction
One rules engine feeding a ranked "needs attention" list in the existing cockpit, filtered by the
existing role picker. Each item opens a report page: chart on top, the records behind it below,
Excel/PDF export. Built family by family: Outstanding/ageing and Sales/dispatch first, then
Production & rejection, then Machine & maintenance. Only data the ERP already records.

## Key Assumptions to Validate
- [ ] Breakdowns, rejections and receipts are entered on time: count entries per month in live data
- [ ] Users act on a ranked list: two weeks with one owner and one plant manager, note what got chased
- [ ] Fixed ageing buckets (0-30/31-60/61-90/90+) are enough: ask accounts after the first month
- [x] Production plan vs actual is computable: prod_schd_sub has target_qty (month) and day_qty
      (per day) per item; actual comes from work-order returns (prodn_iwo_ret_sub qty, rej_qty)

## Data check (2026-12-17, local sandbox database)
The sandbox is test data, nearly all entered in Nov 2026, so it cannot show whether the company
enters records on time. Run `reports-data-check.sql` (read-only) on the real database first.
What the sandbox did confirm about the fields:
- Every source table and field the MVP rules need exists. Purchase PO lines all carry a due date;
  receipts and payments are in fund_trans (p_r_a 1 and 2); sales invoices are in dcinv.
- Empty in the sandbox, so untested: breakdowns, work-order returns, schedules, outgoing
  inspections. These feed the phase 2 and 3 families (rejection, machines), not the MVP.
- Reorder level (item.rol) is text, and only 2 of 43 items hold a number: the "stock below
  reorder level" rule is only useful once reorder levels are filled in.
- Breakdown time spent (brkdown.timespent) is text: downtime hours need parsing or a numeric field.

## MVP Scope
In: rules table with editable thresholds; ~6 rules (receivables over 60 days, payables due,
dispatch later than customer PO due date, pending customer orders past due, supplier delivery
late vs PO due date, stock below reorder level); 4 report pages (ageing, sales by customer/item,
dispatch register, pending orders) with chart, table, Excel/PDF; the list in the cockpit for
Owner, Accounts and Plant Manager. A test per rule against a known record.
Out: everything below.

## Phase 2: custom report builder (agreed 2026-12-17)
After the MVP the user asked for reports people build themselves. Agreed in two grilling rounds:
- Pick a dataset (fixed list, joins done, plain names), tick columns, add filters, group by one field
  with an optional split, sum/count/average/min/max, and a bar, line or pie chart. Save with a name.
- Day-one datasets: sales invoices and lines, delivery challans, outstanding bills, open order lines,
  stock, GRN lines, work-order returns, sub-contract inspections, breakdowns, maintenance.
- Built-in ratios: rejection % (inspected lines only), breakdown hours (read from the free-text time
  fields), and average age of unpaid bills.
- Everyone saves their own reports. The Owner shares a report with roles. Only the person who made a
  report, or the Owner, can change or delete it; everyone else uses Save as. Save, share and delete
  are audited.
- Money columns are hidden from Store, Production, QA and HR, and the server enforces this.
- The five MVP reports are kept as Standard reports, re-expressed as builder specs.
- Relative periods (this month, this financial year, last 30 days) roll forward. Limits are 5,000 rows
  on screen and 50,000 in Excel.
- Built in `report-builder.js`, the `saved_reports` table and `/api/report-builder/*`.

Deferred: alerts on custom reports, scheduled email or WhatsApp sends, dashboards of several reports,
a pivot builder, user formulas, the second batch of datasets (POs, attendance, receipts and
payments), and true "days to pay". Receipts link to bills only through the free-text
`fund_trans.track_bill` field, so average age of unpaid bills stands in for it.

## Not Doing (and Why)
- Machine output / operator efficiency: production entries have no machine or operator; no new
  data entry asked for
- AI "ask a question" over data: wrong numbers would kill trust; rules first
- WhatsApp/email digests: later, once the list has proved it is read
- Loss ledger in rupees: needs rejection and downtime costing agreed first; candidate for phase 3
- Credit terms per customer: fixed buckets until accounts asks

## Open Questions
- Which thresholds does the company use today (what counts as "late", "too many rejections")?
- Who should see money figures? (Store and QA roles probably not)
- Are the four families' reports needed in a specific format (a customer's or bank's template)?
