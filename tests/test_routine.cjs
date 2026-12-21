// Unit tests for the personal routine + score rules. Run: node tests/test_routine.cjs
const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/routine.js"), "utf8"), sandbox);
const R = sandbox.window.OTWRoutine;
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("FAIL:", name); throw e; } };
const eq = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));

t("level defaults match the minutes onboarding promises", () => {
  assert.equal(R.minutes(R.forLevel("reset")), 5);
  assert.equal(R.minutes(R.forLevel("rebuild")), 10);
  assert.equal(R.forLevel("allin").length, 6);
});
t("unknown level falls back to the full routine", () => assert.equal(R.forLevel("x").length, 6));
t("forLevel returns a copy", () => { const a = R.forLevel("reset"); a[0].name = "X"; assert.notEqual(R.forLevel("reset")[0].name, "X"); });
t("sanitize trims, drops blanks and duplicates, caps at 10", () => {
  const s = R.sanitize([{ id: "a", name: "  Walk ", min: "7.4", kind: "weird" }, { id: "a", name: "dup" }, { id: "b", name: "  " },
    ...Array.from({ length: 12 }, (_, i) => ({ id: "x" + i, name: "S" + i, min: 999 }))]);
  eq(s[0], { id: "a", kind: "plain", name: "Walk", min: 7, note: "" });
  assert.equal(s.length, 10); assert.equal(s[1].min, 60);
});
t("sanitize of nothing is null", () => { assert.equal(R.sanitize([]), null); assert.equal(R.sanitize("x"), null); });
t("old days map the six positions to step ids", () =>
  eq(R.doneIds({ mr: [true, false, true, false, false, true] }), ["still", "rehearse", "ifthen"]));
t("new days use rd", () => eq(R.doneIds({ rd: ["aim"], mr: [true] }), ["aim"]));

const base = { routine: R.forLevel("reset"), habits: { done: 0, total: 3 }, settings: { track: "none", water: 8 } };
t("water-only person is never scored on food", () => {
  const s = R.score(base);
  assert.ok(!s.parts.some(p => p.key === "cal" || p.key === "protein"));
});
t("perfect day for a water-only Reset person is 100", () => {
  const s = R.score({ ...base, habits: { done: 3, total: 3 },
    day: { rd: ["still", "aim", "proof"], proof: "walk", water: 8, evidence: "a", catch: "b" } });
  assert.equal(s.value, 100);
});
t("macros tracker is scored on calories and protein", () => {
  const s = R.score({ ...base, settings: { track: "macros", goal: 2000, p: 150 } });
  assert.ok(s.parts.some(p => p.key === "cal") && s.parts.some(p => p.key === "protein"));
});
t("calories-only tracker has no protein part", () => {
  const s = R.score({ ...base, settings: { track: "cal", goal: 2000 } });
  assert.ok(s.parts.some(p => p.key === "cal") && !s.parts.some(p => p.key === "protein"));
});
t("missing track (early testers) counts as macros", () => assert.equal(R.score({ ...base, settings: {} }).track, "macros"));
t("no proof step in routine → proof isn't scored", () => {
  const s = R.score({ ...base, routine: [R.LIBRARY && { id: "still", kind: "plain", name: "Stillness", min: 3 }] });
  assert.ok(!s.parts.some(p => p.key === "proof"));
});
t("habits weigh 3x: all habits only, nothing else, water-only Reset", () => {
  // habits 3 + rhythm 1 + proof 1 + water 1 + night 1 = 7 → 3/7 = 43
  assert.equal(R.score({ ...base, habits: { done: 3, total: 3 }, day: {} }).value, 43);
});
t("no habits yet → habits part left out, not counted as zero", () =>
  assert.ok(!R.score({ ...base, habits: { done: 0, total: 0 } }).parts.some(p => p.key === "habits")));
t("calories over target by more than 100 don't count", () => {
  const s = R.score({ ...base, settings: { track: "cal", goal: 2000 }, totals: { kcal: 2150, p: 0 } });
  assert.equal(s.parts.find(p => p.key === "cal").value, 0);
});
console.log(`PASS (${n} routine + score rules)`);
