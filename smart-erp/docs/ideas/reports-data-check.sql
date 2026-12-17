-- Read-only check for docs/ideas/reports-dashboard.md: are the report sources filled in, month by month?
-- Run on the company's real database, for example:  psql "<connection>" -f reports-data-check.sql
-- Changes nothing. A source with months missing or very low counts cannot drive a rule yet.

SELECT s AS source, to_char(d, 'YYYY-MM') AS month, count(*) AS entries
FROM (
  SELECT 'sales invoices' s, invdate::date d FROM dcinv WHERE trim(coalesce(invno, '')) NOT IN ('', 'nil', 'NIL')
  UNION ALL SELECT 'dispatch DCs', dcdate FROM dcinv
  UNION ALL SELECT 'job-work DCs out', dcdate FROM dcoutgoinginv
  UNION ALL SELECT 'customer POs', podate FROM mfgpo
  UNION ALL SELECT 'GRNs', grndate FROM purchase
  UNION ALL SELECT 'GRN inspections (SCN)', scnpurchdate FROM purchase WHERE scnpurchdate > DATE '1901-01-01'
  UNION ALL SELECT 'receipts', datet FROM fund_trans WHERE p_r_a = 1
  UNION ALL SELECT 'payments', datet FROM fund_trans WHERE p_r_a = 2
  UNION ALL SELECT 'breakdowns', brkdate FROM brkdown
  UNION ALL SELECT 'work-order returns', dc_date FROM prodn_iwo_ret
  UNION ALL SELECT 'outgoing inspections', ins_date FROM inspection
) x
WHERE d IS NOT NULL
GROUP BY 1, 2
ORDER BY 1, 2;

-- How complete the fields behind each rule are
SELECT 'breakdowns with hours / cost' AS check, count(*) AS total,
       count(*) FILTER (WHERE timespent ~ '[0-9]') AS with_hours, count(*) FILTER (WHERE amt > 0) AS with_cost
FROM brkdown;
SELECT 'work-order return lines with rejections', count(*), count(*) FILTER (WHERE rej_qty > 0), NULL::bigint FROM prodn_iwo_ret_sub;
SELECT 'schedule lines with target / daily plan', count(*), count(*) FILTER (WHERE target_qty > 0),
       count(*) FILTER (WHERE array_length(day_qty, 1) > 0) FROM prod_schd_sub;
SELECT 'items with a numeric reorder level', count(*), count(*) FILTER (WHERE rol ~ '^[0-9.]+$' AND rol::numeric > 0), NULL::bigint FROM item;
SELECT 'purchase PO lines with due date', count(*), count(duedate), NULL::bigint FROM purch_po_sub;
SELECT 'attendance months', count(DISTINCT (year, monthid)), count(*), NULL::bigint FROM attendance;
