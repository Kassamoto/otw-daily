// OTW Daily · automatic check-ins from the OTW team, by program day.
// Plain script (not a module) so the app and the tests can both use it.
//
// Rules
// 1. A check-in is due once the person reaches its program day.
// 2. It only shows if they've logged something today or yesterday (logging is enough).
// 3. Only the newest due check-in shows. Older ones they never saw are skipped quietly,
//    so nobody gets a backlog after a few days away.
// 4. If the last two check-ins they saw both went unanswered, new ones are paused.
//    Replying to anything (a check-in or a team message) lifts the pause.
(function () {
  const CHECKINS = [
    { day: 2,  title: "Day 2: how's it landing?",
      body: "Two days in. What's felt easy so far, and what's felt like a lot?" },
    { day: 5,  title: "Day 5 check-in",
      body: "Which part of the morning rhythm is actually sticking? Which one do you skip?" },
    { day: 7,  title: "One week in",
      body: "You've shown up for a week. What's one thing that's different from Day 1, even if it's small?" },
    { day: 10, title: "Day 10 check-in",
      body: "What's getting in the way most days? Time, energy, or something else?" },
    { day: 14, title: "Halfway",
      body: "Two weeks done. If you could change one thing about the program, what would it be?" },
    { day: 21, title: "Three weeks",
      body: "What would you tell someone starting Day 1 today?" },
    { day: 28, title: "Almost there",
      body: "Two days left. What are you keeping after Day 30?" },
  ];

  // log: { "<day>": { shown: "YYYY-MM-DD", replied: bool, dismissed: bool, skipped: "missed"|"paused" } }
  // replyAt: date of their latest reply to anything (lifts a pause), or null
  // Returns { show: checkin|null, updates: {day: record} } and never mutates `log`.
  function pick(progDay, log, loggedRecently, replyAt) {
    const updates = {};
    if (!progDay || progDay < 1) return { show: null, updates };
    log = log || {};
    const due = CHECKINS.filter(c => c.day <= progDay);
    if (!due.length) return { show: null, updates };
    const latest = due[due.length - 1];

    // older due check-ins that never showed: mark missed so they never pop up late
    due.slice(0, -1).forEach(c => { if (!log[c.day]) updates[c.day] = { skipped: "missed" }; });

    const rec = log[latest.day];
    if (rec) {
      // already handled: show it again only if it was shown and not yet answered or dismissed
      const open = rec.shown && !rec.replied && !rec.dismissed && !rec.skipped;
      return { show: open ? latest : null, updates };
    }

    // pause rule: the last two check-ins they actually saw both went unanswered
    const seen = CHECKINS.filter(c => c.day < latest.day && log[c.day] && log[c.day].shown)
                         .map(c => ({ day: c.day, ...log[c.day] }));
    const lastTwo = seen.slice(-2);
    const paused = lastTwo.length === 2 && lastTwo.every(r => !r.replied) &&
                   !(replyAt && lastTwo[1].shown && replyAt >= lastTwo[1].shown);
    if (paused) { updates[latest.day] = { skipped: "paused" }; return { show: null, updates }; }

    if (!loggedRecently) return { show: null, updates };   // wait until they log
    return { show: latest, updates };
  }

  const api = { CHECKINS, pick };
  window.OTWCheckins = api;
})();
