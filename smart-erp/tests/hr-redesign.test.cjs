// HR redesign: empty states really hide, Staff Loan's add button closes Staff Loan, net pay card mirrors its parts.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const section = (html, id) => html.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`))[0];

test("hidden HR empty states stay hidden over the theme's display rules", () => {
  const css = read("public/hr-layout.css");
  assert.match(css, /:is\(#attendance, #salary, #staff-loan\) \[hidden\] \{ display: none !important; \}/);
  assert.match(read("public/index.html"), /hr-layout\.css\?v=[^"]+"><!-- HR: Attendance, Salary, Staff Loan redesign \(Hallmark\); remove this line to revert -->/);
});

test("Staff Loan's + Add Employee closes Staff Loan, not Salary", () => {
  const loan = section(read("public/index.html"), "staff-loan");
  assert.match(loan, /window\.closeStaffLoan\(\); if \(window\.openStaff\) window\.openStaff\(\);/);
  assert.doesNotMatch(loan, /closeSalary/);
});

test("net pay card shows gross and deductions from the same fields", () => {
  const sal = section(read("public/index.html"), "salary");
  assert.match(sal, /id="sal-net-gross"/);
  assert.match(sal, /id="sal-net-ded"/);
  assert.match(read("public/salary.js"), /\{ "sal-gross": "sal-net-gross", "sal-totded": "sal-net-ded" \}\[id\]/);
});

test("attendance day cells are coloured by status code", () => {
  const css = read("public/hr-layout.css");
  for (const c of ["p", "l", "m", "a", "n", "h"]) {
    assert.match(css, new RegExp(`#att-flexgrid \\.att-input-code\\.code-${c} \\{ background: var\\(--hr-${c}-bg\\)`), c);
  }
});
