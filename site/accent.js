// OTW Daily · personal highlight color.
// Loaded (plain script, not a module) at the top of onboarding.html and app.html,
// so the saved color is applied before the page draws: no blue flash.
(function () {
  const DEFAULT = "#12b6f8";
  const ACCENTS = [
    ["#12b6f8", "Electric"], ["#c6ff00", "Volt"], ["#ff6b1a", "Blaze"], ["#ff3b5c", "Red"],
    ["#ff5fb8", "Pink"], ["#a98bff", "Violet"], ["#2ee6a6", "Mint"], ["#ffc928", "Gold"],
  ];

  // Relative luminance (WCAG). Highlights carry black text, so they must be bright:
  // 0.18 or more gives at least 4.6:1 contrast for black text on the color.
  function lum(hex) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  const valid = hex => /^#[0-9a-f]{6}$/i.test(hex || "") && lum(hex) >= 0.18;

  // Each page names its highlight variable differently; set them all.
  function apply(hex) {
    if (!valid(hex)) hex = DEFAULT;
    const s = document.documentElement.style;
    ["--acc", "--warn", "--bad", "--amber"].forEach(v => s.setProperty(v, hex));
    return hex;
  }

  // Swatch picker markup, shared by onboarding and Setup.
  function picker(current) {
    const isPreset = ACCENTS.some(([h]) => h === current);
    return `<div class="swatches">${ACCENTS.map(([h, name]) =>
      `<button type="button" class="sw${h === current ? " on" : ""}" data-accent="${h}" style="--c:${h}" aria-label="${name}" aria-pressed="${h === current}"><i></i><span>${name}</span></button>`).join("")}
      <label class="sw custom${isPreset ? "" : " on"}" style="--c:${isPreset ? "#333" : current}"><input type="color" data-accentpick value="${current}" aria-label="Custom color"><i></i><span>Custom</span></label>
    </div><div class="accnote" role="status"></div>`;
  }

  // Wire a container: calls onPick(hex) when the person picks a usable color.
  function wire(root, onPick) {
    const mark = hex => root.querySelectorAll(".sw").forEach(el => {
      const on = el.dataset.accent ? el.dataset.accent === hex : !ACCENTS.some(([h]) => h === hex);
      el.classList.toggle("on", on);
      if (el.dataset.accent) el.setAttribute("aria-pressed", on);
    });
    const note = t => { const n = root.querySelector(".accnote"); if (n) n.textContent = t || ""; };
    root.addEventListener("click", e => {
      const b = e.target.closest("[data-accent]");
      if (!b) return;
      const hex = b.dataset.accent;
      apply(hex); mark(hex); note(""); onPick(hex);
    });
    root.addEventListener("input", e => {
      if (!e.target.matches("[data-accentpick]")) return;
      const hex = e.target.value.toLowerCase();
      if (!valid(hex)) { note("Too dark to read on black. Pick a brighter shade."); return; }
      e.target.closest(".sw").style.setProperty("--c", hex);
      apply(hex); mark(hex); note(""); onPick(hex);
    });
  }

  const css = document.createElement("style");
  css.textContent = `
.swatches{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:14px}
.sw{position:relative;display:flex;align-items:center;gap:10px;padding:10px;background:#111;border:1px solid var(--line,#2b2b2b);color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer;text-align:left}
.sw i{width:22px;height:22px;flex:none;background:var(--c)}
.sw.on{border-color:var(--c);box-shadow:inset 0 0 0 1px var(--c)}
.sw.custom input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;border:0;padding:0}
.accnote{min-height:18px;margin-top:8px;font-size:13px;color:var(--muted,#8a8a8a)}
.accprev{margin-top:14px;border:1px solid var(--line,#2b2b2b);padding:14px;display:flex;align-items:center;gap:14px}
.accprev b{font-family:var(--hd,sans-serif);font-size:38px;line-height:1;color:var(--acc)}
.accprev span{font-size:12px;color:var(--muted,#8a8a8a)}
.accprev em{margin-left:auto;background:var(--acc);color:#000;font-style:normal;font-weight:800;font-size:12px;padding:6px 8px;text-transform:uppercase;letter-spacing:.06em}`;
  document.head.appendChild(css);

  // Apply the color saved on this phone right away (before the network load).
  try {
    const st = JSON.parse(localStorage.getItem("otw:settings") || "null");
    if (st && st.accent) apply(st.accent);
  } catch (e) { /* storage blocked: keep default */ }

  window.OTWAccent = { DEFAULT, ACCENTS, valid, apply, picker, wire };
})();
