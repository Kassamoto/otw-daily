// OTW Daily · personal morning routine + personal day score.
// Plain script (not a module): used by app.html and by tests/test_routine.cjs.
(function () {
  // Special steps carry a feature: "aim" shows the Aim, "aff" today's affirmation,
  // "proof" the proof-action box, "ifthen" the if-then plan. "plain" is just a step.
  const LIBRARY = {
    still:    { kind: "plain",  name: "Stillness",           min: 3, note: "Eyes closed, slow breaths. Name the old feeling." },
    aim:      { kind: "aim",    name: "Read your Aim aloud", min: 1, note: "Out loud, slowly, like it's already done." },
    rehearse: { kind: "plain",  name: "Rehearse",            min: 5, note: "See one moment today handled the new way." },
    aff:      { kind: "aff",    name: "Affirmation",         min: 3, note: "Write it 3× in your journal." },
    proof:    { kind: "proof",  name: "Proof action",        min: 3, note: "One small, real thing the new you does today." },
    ifthen:   { kind: "ifthen", name: "If-then plan",        min: 1, note: "Name what could get in the way, and your move." },
  };
  // Order of the original six (old day logs stored done-ness by this position).
  const LEGACY_ORDER = ["still", "aim", "rehearse", "aff", "proof", "ifthen"];

  const step = (id, over) => ({ id, ...LIBRARY[id], ...(over || {}) });
  const DEFAULTS = {
    reset:   [step("still", { min: 2 }), step("aim"), step("proof", { min: 2 })],                                        // 5 min
    rebuild: [step("still"), step("aim"), step("rehearse", { min: 3 }), step("proof", { min: 2 }), step("ifthen")],      // 10 min
    allin:   LEGACY_ORDER.map(id => step(id)),                                                                            // 16 min
  };
  const forLevel = level => JSON.parse(JSON.stringify(DEFAULTS[level] || DEFAULTS.allin));
  const minutes = steps => steps.reduce((a, s) => a + (+s.min || 0), 0);

  // Clean a saved/edited routine: known kinds, sane names and minutes, unique ids, max 10 steps.
  function sanitize(steps) {
    if (!Array.isArray(steps)) return null;
    const seen = new Set(), out = [];
    for (const s of steps) {
      if (!s || typeof s.id !== "string" || seen.has(s.id)) continue;
      const kind = ["plain", "aim", "aff", "proof", "ifthen"].includes(s.kind) ? s.kind : "plain";
      const name = String(s.name || "").trim().slice(0, 40);
      if (!name) continue;
      const min = Math.max(0, Math.min(60, Math.round(+s.min || 0)));
      seen.add(s.id);
      out.push({ id: s.id, kind, name, min, note: String(s.note || "").trim().slice(0, 100) });
      if (out.length >= 10) break;
    }
    return out.length ? out : null;
  }

  // Which step ids are done on a day. New days store day.rd (array of ids);
  // older days stored day.mr (true/false by the original six positions).
  function doneIds(day) {
    if (day && Array.isArray(day.rd)) return day.rd.slice();
    const mr = (day && day.mr) || [];
    return LEGACY_ORDER.filter((id, i) => mr[i]);
  }

  // The day score, built only from what this person chose.
  //   habits: {done, total}  routine: steps array  settings: {track, goal, p, water}
  //   track: "none" | "cal" | "macros"; missing = "macros" (early testers tracked everything)
  function score({ day, routine, habits, settings, totals }) {
    day = day || {}; settings = settings || {}; totals = totals || { kcal: 0, p: 0 };
    const track = ["none", "cal", "macros"].includes(settings.track) ? settings.track : "macros";
    const done = new Set(doneIds(day));
    const parts = [];
    if (habits && habits.total > 0)
      parts.push({ key: "habits", label: "Non-negotiables", weight: 3, value: habits.done / habits.total, detail: `${habits.done}/${habits.total}` });
    if (routine && routine.length) {
      const n = routine.filter(s => done.has(s.id)).length;
      parts.push({ key: "rhythm", label: "Morning routine", weight: 1, value: n / routine.length, detail: `${n}/${routine.length}` });
    }
    if (routine && routine.some(s => s.kind === "proof")) {
      const ok = !!String(day.proof || "").trim();
      parts.push({ key: "proof", label: "Proof action", weight: 1, value: ok ? 1 : 0, detail: ok ? "set" : "–" });
    }
    if (track !== "none") {
      const goal = +settings.goal || 0, ok = totals.kcal > 0 && totals.kcal - goal <= 100;
      parts.push({ key: "cal", label: "Calories", weight: 1, value: ok ? 1 : 0, detail: totals.kcal > 0 ? (ok ? "on target" : "over") : "not logged" });
    }
    if (track === "macros") {
      const ok = totals.p >= (+settings.p || 0) * 0.9 && totals.p > 0;
      parts.push({ key: "protein", label: "Protein", weight: 1, value: ok ? 1 : 0, detail: ok ? "hit" : "under" });
    }
    const wGoal = +settings.water || 8, w = +day.water || 0;
    parts.push({ key: "water", label: "Water", weight: 1, value: Math.min(1, w / wGoal), detail: `${w}/${wGoal}` });
    const night = !!(String(day.evidence || "").trim() && String(day.catch || "").trim());
    parts.push({ key: "night", label: "Night log", weight: 1, value: night ? 1 : 0, detail: night ? "done" : "–" });

    const totalW = parts.reduce((a, p) => a + p.weight, 0);
    const value = Math.round(parts.reduce((a, p) => a + p.value * p.weight, 0) / totalW * 100);
    return { value, parts, track };
  }

  window.OTWRoutine = { LIBRARY, LEGACY_ORDER, DEFAULTS, forLevel, minutes, sanitize, doneIds, score };
})();
