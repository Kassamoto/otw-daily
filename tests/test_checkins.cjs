// Unit tests for the check-in schedule rules. Run: node tests/test_checkins.cjs
const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/checkins.js"), "utf8"), sandbox);
const { pick } = sandbox.window.OTWCheckins;
let n = 0;
const t = (name, fn) => { fn(); n++; };

t("nothing before day 2", () => assert.equal(pick(1, {}, true).show, null));
t("day 2 shows when they've logged", () => assert.equal(pick(2, {}, true).show.day, 2));
t("day 2 waits if they haven't logged", () => {
  const r = pick(2, {}, false); assert.equal(r.show, null); assert.deepEqual(r.updates, {});
});
t("day 3: day 2 still shows if never seen", () => assert.equal(pick(3, {}, true).show.day, 2));
t("open check-in keeps showing until answered or dismissed", () =>
  assert.equal(pick(4, { 2: { shown: "2026-12-12" } }, false).show.day, 2));
t("dismissed check-in stays hidden", () =>
  assert.equal(pick(4, { 2: { shown: "2026-12-12", dismissed: true } }, true).show, null));
t("came back on day 6 after a break: only day 5 shows, day 2 marked missed", () => {
  const r = pick(6, {}, true);
  assert.equal(r.show.day, 5); assert.deepEqual(r.updates[2], { skipped: "missed" });
});
t("ignored 2 and 5 → day 7 paused", () => {
  const log = { 2: { shown: "2026-12-12", dismissed: true }, 5: { shown: "2026-12-15", dismissed: true } };
  const r = pick(7, log, true);
  assert.equal(r.show, null); assert.deepEqual(r.updates[7], { skipped: "paused" });
});
t("answered 5 → day 7 shows", () => {
  const log = { 2: { shown: "2026-12-12", dismissed: true }, 5: { shown: "2026-12-15", replied: true } };
  assert.equal(pick(7, log, true).show.day, 7);
});
t("paused stays paused for day 10", () => {
  const log = { 2: { shown: "a", dismissed: true }, 5: { shown: "b", dismissed: true }, 7: { skipped: "paused" } };
  assert.equal(pick(10, log, true).show, null);
});
t("a later reply to anything lifts the pause", () => {
  const log = { 2: { shown: "2026-12-12" }, 5: { shown: "2026-12-15" }, 7: { skipped: "paused" } };
  assert.equal(pick(10, log, true, "2026-12-18").show.day, 10);
});
t("missed ones don't count toward the pause", () => {
  const log = { 2: { skipped: "missed" }, 5: { shown: "2026-12-15", dismissed: true } };
  assert.equal(pick(7, log, true).show.day, 7);
});
t("after day 28 nothing new", () => {
  const log = { 28: { shown: "x", replied: true } };
  assert.equal(pick(31, log, true).show, null);
});
console.log(`PASS (${n} check-in rules)`);
