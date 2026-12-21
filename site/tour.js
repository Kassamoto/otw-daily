// OTW Daily · walkthrough. A spotlight tour of the app, shown once and replayable from the ? button.
// Plain script. The app calls OTWTour.start({onDone, before}) and decides when it has been seen.
(function () {
  // Each step: target (CSS selector, or null for a centered card), view (tab to switch to first),
  // title and text. Keep each step to one idea and two sentences.
  const STEPS = [
    { target: null, view: "today", title: "Welcome to OTW Daily",
      text: "This is your daily home base. Take 60 seconds to see where everything lives. You can replay this anytime with the ? button." },
    { target: "#todayCard .score, #scoreBox", view: "today", title: "Your day score",
      text: "One number for how today is going, built from what you signed up for. Tap \"what counts\" to see the breakdown." },
    { target: '[data-sec="rhythm"]', view: "today", title: "Morning routine",
      text: "Start here every morning. Tap each step as you finish it. Make the routine your own in Setup." },
    { target: '[data-sec="page"]', view: "today", title: "Today's page",
      text: "Today's prompt for your journal. The writing happens on paper; the app keeps you on track." },
    { target: '[data-sec="habits"]', view: "today", title: "Non-negotiables",
      text: "Your daily promises. Tap to check them off. They count triple in your score, and they can be weekdays or weekends only." },
    { target: '[data-sec="fuel"]', view: "today", title: "Fuel and water",
      text: "Your food and water at a glance. Tap the cups to log water as you go." },
    { target: '[data-sec="night"]', view: "today", title: "Night log",
      text: "Before bed: one piece of evidence you showed up, and one thing you caught yourself doing. Two lines is plenty." },
    { target: ".datenav", view: "today", title: "Other days",
      text: "Use the arrows to look back at a past day or fill in one you missed." },
    { target: 'nav.tabs [data-v="fuel"]', view: "today", title: "Fuel tab",
      text: "Log meals here with the + button: search, scan your saved foods, or describe a meal and get an estimate." },
    { target: 'nav.tabs [data-v="progress"]', view: "today", title: "Progress",
      text: "Your streaks, completion and the week at a glance. The proof that it's working." },
    { target: 'nav.tabs [data-v="setup"]', view: "today", title: "Setup",
      text: "Your routine, non-negotiables, goals, Aim, color and the weekly check-in. Send the team feedback from here too." },
    { target: "#helpBtn", view: "today", title: "That's it",
      text: "Tap ? anytime to see this again. Now go start your morning routine." },
  ];

  let i = 0, opts = {}, root = null;

  function el(sel) {
    if (!sel) return null;
    for (const s of sel.split(",")) { const e = document.querySelector(s.trim()); if (e && e.offsetParent !== null) return e; }
    return null;
  }

  function build() {
    root = document.createElement("div");
    root.id = "tour";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.innerHTML = `<div class="tour-hole"></div>
      <div class="tour-card" role="document"><div class="tour-step"></div><h4></h4><p></p>
        <div class="tour-acts"><button class="tour-skip" type="button">Skip</button><span style="flex:1"></span>
          <button class="tour-back" type="button">Back</button><button class="tour-next" type="button">Next</button></div></div>`;
    document.body.appendChild(root);
    root.querySelector(".tour-next").onclick = () => go(i + 1);
    root.querySelector(".tour-back").onclick = () => go(i - 1);
    root.querySelector(".tour-skip").onclick = () => end(true);
    root.addEventListener("keydown", e => {
      if (e.key === "Escape") end(true);
      if (e.key === "ArrowRight") go(i + 1);
      if (e.key === "ArrowLeft") go(i - 1);
    });
    window.addEventListener("resize", place);
  }

  function place() {
    if (!root) return;
    const s = STEPS[i], hole = root.querySelector(".tour-hole"), card = root.querySelector(".tour-card");
    const t = el(s.target);
    const vw = innerWidth, vh = innerHeight, pad = 6;
    if (!t) {                                   // centered card, dim everything
      hole.style.cssText = `left:${vw / 2}px;top:${vh / 2}px;width:0;height:0`;
      card.style.left = Math.max(12, (vw - card.offsetWidth) / 2) + "px";
      card.style.top = Math.max(12, (vh - card.offsetHeight) / 2) + "px";
      return;
    }
    const r = t.getBoundingClientRect();
    hole.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    const ch = card.offsetHeight, cw = card.offsetWidth;
    const below = r.bottom + pad + 12, above = r.top - pad - 12 - ch;
    const top = below + ch < vh - 8 ? below : above > 8 ? above : Math.max(8, vh - ch - 8);
    card.style.top = top + "px";
    card.style.left = Math.min(vw - cw - 12, Math.max(12, r.left + r.width / 2 - cw / 2)) + "px";
  }

  function go(n) {
    if (n < 0) return;
    if (n >= STEPS.length) return end(false);
    i = n;
    const s = STEPS[i];
    if (opts.before) opts.before(s);            // app switches tabs / opens sections
    const card = root.querySelector(".tour-card");
    root.querySelector(".tour-step").textContent = `${i + 1} of ${STEPS.length}`;
    card.querySelector("h4").textContent = s.title;
    card.querySelector("p").textContent = s.text;
    root.querySelector(".tour-back").style.visibility = i ? "visible" : "hidden";
    root.querySelector(".tour-next").textContent = i === STEPS.length - 1 ? "Done" : "Next";
    const t = el(s.target);
    if (t) t.scrollIntoView({ block: "center", behavior: "instant" in document.documentElement.style ? "instant" : "auto" });
    requestAnimationFrame(() => { place(); root.querySelector(".tour-next").focus({ preventScroll: true }); });
  }

  function end(skipped) {
    if (!root) return;
    window.removeEventListener("resize", place);
    root.remove(); root = null;
    if (opts.onDone) opts.onDone({ skipped, step: i });
  }

  function start(o) {
    opts = o || {};
    if (root) end(true);
    build();
    go(0);
  }

  const css = document.createElement("style");
  css.textContent = `
#tour{position:fixed;inset:0;z-index:1000}
.tour-hole{position:fixed;border:2px solid var(--warn,#12b6f8);box-shadow:0 0 0 9999px rgba(0,0,0,.78);pointer-events:none;transition:all .2s ease}
.tour-card{position:fixed;width:min(320px,calc(100vw - 24px));background:#fff;color:#000;padding:16px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.tour-step{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#666}
.tour-card h4{font-family:var(--hd,sans-serif);font-size:16px;text-transform:uppercase;margin:6px 0 0}
.tour-card p{margin:8px 0 0;line-height:1.5;font-size:14.5px}
.tour-acts{display:flex;gap:8px;align-items:center;margin-top:14px}
.tour-acts button{font:inherit;font-weight:800;font-size:12px;text-transform:uppercase;letter-spacing:.06em;padding:9px 12px;cursor:pointer;border:1.5px solid #000;background:#fff;color:#000}
.tour-acts .tour-next{background:#000;color:#fff}
.tour-acts .tour-skip{border-color:transparent;padding-left:0;color:#666}
@media (prefers-reduced-motion:reduce){.tour-hole{transition:none}}`;
  document.head.appendChild(css);

  window.OTWTour = { STEPS, start };
})();
