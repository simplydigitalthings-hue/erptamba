# 1. Date and timestamp columns come back from the pool as text

Date: 2026-12-16. Status: accepted.

## Context

Postgres runs in UTC and Node runs in Asia/Kolkata. With no type parsers, the pg driver turned `date` and
`timestamp without time zone` values into JS `Date` objects at local midnight. Those were then handled in
several ways across the codebase:

- `JSON.stringify` gave UTC ISO strings, a day early for any value before 05:30 IST;
- `String(date).slice(0, 10)` gave "Wed Dec 16", which broke screens, prints and a work-order year filter;
- `toISOString().slice(0, 10)` gave the previous day.

About a dozen helpers existed only to undo this (`formatDateInput`, `localDates`, `docRegDay` and others).

## Decision

The one pool in `db.js` sets type parsers for that pool only:

- `date` (OID 1082) is returned as the stored text, `"YYYY-MM-DD"`;
- `timestamp without time zone` (OID 1114) is returned as `"YYYY-MM-DDTHH:MM:SS"`, with the space replaced
  by `T` and fractional seconds dropped;
- `timestamp with time zone` (OID 1184) stays a `Date`. That type is used for real instants: the audit
  trail, whose HMAC signs `timestamp.toISOString()`, and session login times and expiry.

The old helpers stay because they already accept strings. They can be removed one at a time later.

## Rejected

- **Set the Node process time zone to UTC.** Every `new Date()` used for "today" (document dates, payroll
  month, financial year) would then be wrong between 00:00 and 05:30 IST.
- **Convert to text in each query with `to_char(...)`.** 61 queries already do this. It has to be repeated
  in every new query, and one missed column brings the bug back.
- **Parse `timestamptz` to text too.** The audit chain signs the instant. Changing its form would need the
  signatures re-checked, and the audit trail gains nothing from it.

## Consequences

Code must not call Date methods (`getDate`, `getHours` and so on) directly on a `date` or `timestamp` row
value. Wrap the value in `new Date(...)` first, or work on the text. `tests/date-seam.test.cjs` checks the
round trip and that the audit chain still verifies.
