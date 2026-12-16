// Design review 2026-12-16: labels the server sends to the UI (e.g. the cockpit role switcher) carry no emoji either
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

test("server.js has no emoji in the text it sends to screens", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  const found = src.match(/(\p{Extended_Pictographic}|\p{Emoji_Presentation})/gu);
  assert.equal(found, null, `emoji found: ${found && found.join(" ")}`);
});
