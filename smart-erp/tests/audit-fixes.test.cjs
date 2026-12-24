// Repo audit fixes (2026-12-06): sessions expire, old passwords upgrade, invoice numbers lock,
// audit chain holds under parallel writes, metal-rate changes are audited.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8").replace(/\r\n/g, "\n"); // Windows checkouts use CRLF
const server = read("server.js");
const fnBody = (src, sig) => {
  const at = src.indexOf(sig);
  assert.ok(at >= 0, sig);
  return src.slice(at, src.indexOf("\n}\n", at));
};

test("every session lookup ignores sessions older than the session length", () => {
  assert.match(server, /const SESSION_LIVE = `s\.logged_in_at > now\(\) - interval '\$\{SESSION_HOURS\} hours'`/);
  for (const sig of ["async function openSession(req)", "async function handleSession(req, res)"]) {
    assert.match(fnBody(server, sig), /WHERE s\.id = \$1 AND \$\{SESSION_LIVE\}/, sig);
  }
  assert.equal((server.match(/FROM sessions s\n/g) || []).length, 2, "only openSession and handleSession read sessions");
  assert.doesNotMatch(server, /currentSession|getSessionWithFallback/);
});

test("login upgrades an old-format password and the cookie expires", () => {
  const login = fnBody(server, "async function handleLogin(req, res)");
  assert.match(login, /if \(!isPasswordHash\(row\.password_stored\)\) \{\s+await pool\.query\("UPDATE users SET password_stored = \$1 WHERE id = \$2", \[await hashPassword\(password, \{ minLength: 1 \}\), row\.id\]\);/);
  assert.match(server, /Max-Age=\$\{SESSION_HOURS \* 3600\}\$\{secure\}/);
});

test("a username alone can no longer be locked out from another machine", () => {
  assert.match(server, /return \[`ip:\$\{ip\}`, `pair:\$\{ip\}\|\$\{String\(username \|\| ""\)\.toLowerCase\(\)\.trim\(\)\}`\];/);
  assert.doesNotMatch(server, /`user:\$\{/);
});

test("both invoice saves check the number inside the transaction, after the same lock", () => {
  for (const sig of ["async function handleInvoiceMfgSave(req, res)", "async function handleLabourInvoiceSave(req, res)"]) {
    const body = fnBody(server, sig);
    const begin = body.indexOf('await client.query("BEGIN")');
    const lock = body.indexOf("pg_advisory_xact_lock($1, hashtext($2 || '|' || LOWER(TRIM($3))))");
    const dup = body.indexOf("FROM dcinv\n");
    assert.ok(begin > 0 && lock > begin && dup > lock, `${sig}: BEGIN, then lock, then duplicate check`);
    assert.doesNotMatch(body.slice(0, begin), /LOWER\(TRIM\(invno\)\)/, `${sig}: no duplicate check before BEGIN`);
  }
});

test("metal-rate changes reach the audit trail", () => {
  for (const sig of ["async function handleMetalRateUpdate(req, res)", "async function handleMetalRatesBulkUpdate(req, res)"]) {
    const body = fnBody(server, sig);
    assert.match(body, /await recordAuditLog\(pool, \{\s+factoryId: session\.factory_id,/, sig);
    assert.doesNotMatch(body, /\.catch\(\(\) => \{\}\)/, sig);
  }
});

test("the audit signing key is not in the source as the live key", () => {
  const src = read("audit-engine.js");
  assert.doesNotMatch(src, /process\.env\.AUDIT_SECRET \|\|/);
  assert.match(src, /const AUDIT_SECRET = loadAuditSecret\(\);/);
});

test("parallel audit writes keep one unbroken chain", async () => {
  const pgUrl = process.env.DATABASE_URL || "postgres://smart:smart@127.0.0.1:5434/smart";
  const pool = new Pool({ connectionString: pgUrl, connectionTimeoutMillis: 2000 });
  const { recordAuditLog, verifyAuditIntegrity } = require("../audit-engine");
  const yearLabel = "TEST-" + process.pid + "-" + Date.now();
  let factoryId;
  try {
    factoryId = (await pool.query("SELECT id FROM factories ORDER BY id LIMIT 1")).rows[0].id;
    await Promise.all(Array.from({ length: 12 }, (_, i) => recordAuditLog(pool, {
      factoryId, yearLabel, username: "test", action: "TEST", module: "AUDIT_FIX", recordId: String(i)
    })));
    const result = await verifyAuditIntegrity(pool, { factoryId, yearLabel });
    assert.equal(result.totalRecords, 12);
    assert.equal(result.ok, true, result.message);
  } catch (err) {
    if (err && /ECONNREFUSED|timeout/i.test(err.message)) return;
    throw err;
  } finally {
    if (factoryId) await pool.query("DELETE FROM audit_trail WHERE factory_id = $1 AND year_label = $2", [factoryId, yearLabel]).catch(() => {});
    await pool.end().catch(() => {});
  }
});

test("login accepts email usernames as typed and matches them without case", () => {
  const app = read("public/app.js");
  assert.doesNotMatch(app, /allowedUserChar|upperLetter/, "no filter strips @ or . from the username box");
  assert.match(fnBody(server, "async function handleLogin(req, res)"), /LOWER\(username\) = LOWER\(TRIM\(\$3\)\) ORDER BY \(username = \$3\) DESC, id LIMIT 1/);
});

test("login can re-store a short old password as a hash; new passwords still need 12 characters", async () => {
  const { hashPassword, verifyPassword } = require("../platform/security");
  const stored = await hashPassword("short1", { minLength: 1 });
  assert.equal(await verifyPassword("short1", stored), true);
  await assert.rejects(hashPassword("short1"), /12 and 128/);
});
