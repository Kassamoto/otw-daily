"""Pilot end-to-end test with a mocked backend (no real Supabase/AI calls).
Signs up → onboarding (AI chat + Aim) → app → check-in, feedback, food → sign out.
Run: python3 test_pilot.py"""
import os, asyncio, re, subprocess, pathlib, json, threading, http.server, functools

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
fails = []

# static checks on each page's classic script
for name in ["app.html", "onboarding.html"]:
    src = (SITE / name).read_text()
    js = [s for s in re.findall(r"<script>(.*?)</script>", src, re.S) if len(s) > 1000][-1]
    pathlib.Path("/tmp/_t.js").write_text(js)
    r = subprocess.run(["node", "--check", "/tmp/_t.js"], capture_output=True, text=True)
    if r.returncode: fails.append(f"{name} syntax: " + r.stderr.strip().splitlines()[0])
    ids = set(re.findall(r'id="([^"$]+)"', src))
    missing = sorted(set(re.findall(r'\$\("#([A-Za-z0-9_-]+)"\)', js)) - ids - {"live", "chatLog", "backToChat", "rewriteAim", "restart", "saveNote", "v_belief"})
    if missing and name == "app.html": fails.append(f"{name} missing ids: {missing}")
    kb = len(src.encode()) / 1024
    if kb > 120: fails.append(f"{name} is {kb:.0f} KB")
for f in ["core.js", "accent.js", "whatsnew.js", "index.html", "manifest.webmanifest", "icon-180.png"]:
    if not (SITE / f).exists(): fails.append("missing " + f)
r = subprocess.run(["node", "--check", "--input-type=module"], input=(SITE / "core.js").read_text().replace('from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm"', 'from "data:text/javascript,export const createClient=()=>({})"'), capture_output=True, text=True)
if r.returncode: fails.append("core.js syntax: " + r.stderr[:200])

MOCK = r'''
const db = JSON.parse(localStorage.getItem("__mockdb")||"{}");
const save=()=>localStorage.setItem("__mockdb",JSON.stringify(db));
let session = JSON.parse(localStorage.getItem("__mocksess")||"null");
export const feedbackLog = [];
export const sb = { auth: {
  async getSession(){return {data:{session}}},
  async signUp({email}){session={user:{id:"u1",email},access_token:"t"};localStorage.setItem("__mocksess",JSON.stringify(session));return {data:{session},error:null}},
  async signInWithPassword({email}){session={user:{id:"u1",email},access_token:"t"};localStorage.setItem("__mocksess",JSON.stringify(session));return {data:{session},error:null}},
  async signOut(){session=null;localStorage.removeItem("__mocksess")} } };
export async function currentUser(){return session?session.user:null}
export const Store = {
  async get(k){return db[k]??null},
  async set(k,v){if(!session)throw{code:"signed_out"};db[k]=JSON.parse(JSON.stringify(v));save()},
  async deleteAll(){for(const k in db)delete db[k];save()} };
export async function activeMessages(){return [{id:"m1234567-aaaa",title:"Day 10 check-in",body:"What is working so far?",created_at:"2026-12-11T10:00:00Z"}]}
export async function sendFeedback(m,s){const l=JSON.parse(localStorage.getItem("__fb")||"[]");l.push({m,s});localStorage.setItem("__fb",JSON.stringify(l))}
export const sample = async (messages, opts={}) => { const t="What would change first if you kept that promise for 30 days?"; if(opts.onText)opts.onText({text:t}); return {text:t} };
sample.json = async (prompt) => (/aim/i.test(prompt)?{aim:"I am becoming someone who keeps every promise to myself. Each day I move with energy and purpose, and the life I want is already taking shape.",affirmations:["I keep small promises.","I move with purpose.","I am already becoming."]}:{name:"Egg",serving:"1 large",kcal:72,p:6,c:0,f:5,items:[{name:"Egg",serving:"1 large",kcal:72,p:6,c:0,f:5}]});
'''

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    h = functools.partial(H, directory=str(SITE))
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 8765), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s

async def run():
    from playwright.async_api import async_playwright
    base = "http://127.0.0.1:8765"
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        await ctx.route("**/core.js", lambda r: r.fulfill(status=200, content_type="text/javascript", body=MOCK))
        await ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, body=""))
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(f"[{pg.url.split('/')[-1]}] {e}"))

        # 1. sign-up
        await pg.goto(base + "/"); await pg.wait_for_timeout(500)
        await pg.click("#swap"); await pg.fill("#em", "tester@example.com"); await pg.fill("#pw", "longpassword")
        await pg.click("#go"); await pg.wait_for_timeout(300)
        if "check the box" not in await pg.inner_text("#msg"): errs.append("consent not enforced")
        await pg.check("#ok"); await pg.click("#go")
        await pg.wait_for_url("**/onboarding.html", timeout=5000); await pg.wait_for_timeout(600)

        # 2. onboarding: answer every screen until the plan
        for step in range(30):
            main = await pg.inner_text("#main")
            if await pg.locator(".lvl").count(): break
            for sel, val in [('[data-bind="name"]', "Sam"), ('[data-bind="vision"]', "I want structure and energy again."),
                             ('[data-bind="age"]', "30"), ('[data-bind="ft"]', "5"), ('[data-bind="inch"]', "9"), ('[data-bind="lb"]', "170")]:
                if await pg.locator(sel).count() and not await pg.input_value(sel): await pg.fill(sel, val)
            if await pg.locator('[data-tog="whys"]').count() and not await pg.locator('[data-tog="whys"].on').count():
                await pg.click('[data-tog="whys"]')
            if await pg.locator("#chatIn").count() and not await pg.is_enabled("#nextBtn"):
                for _ in range(2):
                    await pg.fill("#chatIn", "I keep starting and stopping. I want to finish something."); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(300)
            for grp in ["ready", "time", "tone", "track", "sex", "work"]:
                loc = pg.locator(f'[data-set="{grp}"]')
                if await loc.count() and not await pg.locator(f'[data-set="{grp}"].on').count():
                    await loc.first.click(); await pg.wait_for_timeout(100)
            if await pg.locator('[data-accent="#c6ff00"]').count() and not await pg.locator('[data-accent="#c6ff00"].on').count():
                await pg.click('[data-accent="#c6ff00"]')
                acc = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()")
                if acc != "#c6ff00": errs.append(f"onboarding color preview didn't change: {acc}")
            await pg.wait_for_timeout(250)
            if not await pg.is_enabled("#nextBtn"):
                errs.append(f"onboarding stuck at step {step}: {main[:80]!r}"); break
            await pg.click("#nextBtn"); await pg.wait_for_timeout(300)
        if not await pg.locator(".lvl").count():
            errs.append("never reached plan screen"); await pg.screenshot(path="/tmp/stuck.png"); await b.close(); return errs
        await pg.click("#nextBtn")
        await pg.wait_for_url("**/app.html", timeout=6000); await pg.wait_for_timeout(1500)

        # walkthrough: shows on first open, every step finds its target, Done marks it seen
        if not await pg.locator("#tour").count(): errs.append("walkthrough didn't start on first open")
        else:
            steps = await pg.evaluate("OTWTour.STEPS.length")
            for n in range(steps):
                hole = await pg.evaluate("(()=>{const h=document.querySelector('.tour-hole').getBoundingClientRect();return [h.width,h.height]})()")
                tgt = await pg.evaluate(f"OTWTour.STEPS[{n}].target")
                if tgt and (hole[0] < 10 or hole[1] < 10): errs.append(f"walkthrough step {n+1} couldn't find {tgt}")
                if os.environ.get("TOURSHOTS") and n in (0, 2, 4, 10): await pg.screenshot(path=f"/tmp/tour{n}.png")
                await pg.click(".tour-next"); await pg.wait_for_timeout(120)
            if await pg.locator("#tour").count(): errs.append("walkthrough didn't close on Done")
            seen = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')")).get("seen", {})
            if not seen.get("tour"): errs.append("walkthrough not marked as seen")
            await pg.click("#helpBtn"); await pg.wait_for_timeout(200)
            if not await pg.locator("#tour").count(): errs.append("? button didn't replay the walkthrough")
            await pg.click(".tour-skip"); await pg.wait_for_timeout(150)

        # 3. app
        db = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')"))
        for k in ["onboarding", "program", "habits", "settings", "checkins"]:
            if k not in db: errs.append(f"onboarding didn't save {k}")
        if db.get("settings", {}).get("accent") != "#c6ff00": errs.append("chosen color not saved")
        warn = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--warn').trim()")
        if warn != "#c6ff00": errs.append(f"app didn't apply chosen color: {warn}")
        if db.get("onboarding", {}).get("level") not in ("reset", "rebuild", "allin"): errs.append("level missing")
        txt = await pg.inner_text("body")
        if "rap" in txt.lower().split() or "17-year-old" in txt: errs.append("personal content leaked into general app")
        for k in ["rhythm", "page", "habits", "fuel", "night"]:
            await pg.click(f'[data-open="{k}"]')
        # messages + what's new
        if not await pg.locator('#notes [data-msg]').count(): errs.append("message card not shown")
        if not await pg.locator('#notes [data-new]').count(): errs.append("what's new card not shown")
        if os.environ.get("SHOT"):
            await pg.evaluate("document.querySelector('#scroller')?.scrollTo(0,0)"); await pg.wait_for_timeout(200); await pg.screenshot(path=os.environ["SHOT"])
        await pg.click('#notes [data-msg] [data-act="reply"]'); await pg.fill('#notes [data-msg] textarea', "Rhythm is great")
        await pg.click('#notes [data-msg] [data-act="reply"]'); await pg.wait_for_timeout(300)
        fb0 = json.loads(await pg.evaluate("localStorage.getItem('__fb')") or "[]")
        if not any(f["s"] == "reply:m1234567" for f in fb0): errs.append("message reply not sent with its tag")
        await pg.click('#notes [data-act="gotnew"]'); await pg.wait_for_timeout(300)
        if await pg.locator('#notes .note').count(): errs.append("cards didn't clear after reply / got it")
        seen = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')")).get("seen", {})
        if seen.get("whatsnew") is None or "m1234567-aaaa" not in seen.get("msgs", []): errs.append("dismissals not saved")
        txt = await pg.inner_text("body")
        my_aim = db.get("program", {}).get("aim", "")
        if not my_aim or my_aim[:40] not in txt: errs.append("tester's own Aim isn't shown on Today")
        if "storyteller" in txt or "at 17" in txt: errs.append("personal Aim leaked into general app")
        await pg.click('#rhythmCard [data-mr] >> nth=0'); await pg.click("#habList [data-toggle]")
        for v in ["fuel", "progress", "setup", "today"]:
            await pg.click(f'nav.tabs [data-v="{v}"]'); await pg.wait_for_timeout(250)
        await pg.click('nav.tabs [data-v="fuel"]'); await pg.click("#fab"); await pg.wait_for_timeout(350)
        await pg.fill("#q", "egg"); await pg.click("#results [data-food]"); await pg.click("#svAdd")
        await pg.click('nav.tabs [data-v="today"]')
        trk = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')"))["settings"].get("track")
        if trk == "none":
            if "cal" in (await pg.inner_text("#sumFuel")).lower(): errs.append("water-only tester sees calories in recap")
        elif "72 cal" not in await pg.inner_text("#sumFuel"): errs.append("food didn't reach recap")

        # personal score: breakdown opens and lists only what this person tracks
        await pg.click('nav.tabs [data-v="today"]'); await pg.click("#scoreWhy")
        parts = (await pg.inner_text("#scoreParts")).lower()
        if "non-negotiables" not in parts or "night log" not in parts: errs.append("score breakdown missing parts")
        track = db.get("settings", {}).get("track")
        if track == "none" and "calories" in parts: errs.append("water-only tester scored on calories")
        # routine editor: rename first step, remove last, save → Today reflects it
        await pg.click('nav.tabs [data-v="setup"]')
        before = await pg.locator("#rtList .rt").count()
        await pg.fill('#rtList .rt >> nth=0 >> [data-f="name"]', "Breathe")
        await pg.click(f'#rtList .rt >> nth={before-1} >> [data-rm]')
        await pg.select_option("#rtAdd", "custom"); await pg.fill('#rtList .rt >> nth=-1 >> [data-f="name"]', "Cold water on face")
        if os.environ.get("SHOT3"):
            await pg.locator("#routineCard").scroll_into_view_if_needed(); await pg.screenshot(path=os.environ["SHOT3"])
        await pg.click("#rtSave"); await pg.wait_for_timeout(500)
        rt = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')")).get("routine", {}).get("steps", [])
        if len(rt) != before or rt[0]["name"] != "Breathe" or rt[-1]["name"] != "Cold water on face": errs.append(f"routine not saved right: {rt}")
        await pg.click('nav.tabs [data-v="today"]')
        rtxt = await pg.evaluate("document.querySelector('#rhythmCard').textContent")
        if "Breathe" not in rtxt or "Cold water on face" not in rtxt: errs.append("Today doesn't show the edited routine")
        # switch food tracking off → calories leave the score
        await pg.click('nav.tabs [data-v="setup"]'); await pg.select_option("#trackSel", "none"); await pg.wait_for_timeout(300)
        await pg.click('nav.tabs [data-v="today"]')
        if not await pg.is_visible("#scoreParts"): await pg.click("#scoreWhy")
        if "calories" in (await pg.inner_text("#scoreParts")).lower(): errs.append("calories still scored after turning food tracking off")
        if os.environ.get("SHOT4"):
            await pg.locator("#todayCard").scroll_into_view_if_needed(); await pg.screenshot(path=os.environ["SHOT4"])
        # habit schedules: move one habit to the days that exclude today → it drops out of today's count
        import datetime as _dt
        await pg.click('nav.tabs [data-v="setup"]')
        before_total = int((await pg.inner_text("#habK")).split("/")[-1])
        clicks = 2 if _dt.date.today().weekday() < 5 else 1        # weekday → set Weekends (2 taps); weekend → Weekdays (1 tap)
        for _ in range(clicks): await pg.click("#habManage [data-sched] >> nth=0")
        await pg.wait_for_timeout(300)
        h0 = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')"))["habits"]["list"][0]
        if h0.get("on") not in ("weekdays", "weekends"): errs.append(f"habit schedule not saved: {h0}")
        await pg.click('nav.tabs [data-v="today"]')
        after_total = int((await pg.inner_text("#habK")).split("/")[-1])
        if after_total != before_total - 1: errs.append(f"off-day habit still counted today ({before_total} → {after_total})")
        if "off today" not in (await pg.inner_text("#habList")).lower(): errs.append("'Off today' note missing")
        await pg.click('nav.tabs [data-v="setup"]')
        await pg.click('#accSetup [data-accent="#ff6b1a"]'); await pg.wait_for_timeout(800)
        db2 = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')"))
        if db2["settings"].get("accent") != "#ff6b1a": errs.append("Setup color change not saved")
        dark_ok = await pg.evaluate("OTWAccent.valid('#202020')")
        if dark_ok: errs.append("too-dark custom color was accepted")
        await pg.fill("#ci_energy", "5"); await pg.click("#ciSave"); await pg.wait_for_timeout(300)
        await pg.fill("#fbIn", "Love it"); await pg.click("#fbSend"); await pg.wait_for_timeout(300)
        fb = json.loads(await pg.evaluate("localStorage.getItem('__fb')") or "[]")
        if not fb: errs.append("feedback not sent")
        db = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')"))
        if db["checkins"]["latest"]["energy"] != 5: errs.append("check-in not saved")
        if not any(k.startswith("d-") for k in db): errs.append("day doc not saved")
        await pg.screenshot(path="/tmp/pilot_setup.png", full_page=False)

        # automatic check-in: pretend they started 4 days ago (Day 5) and logged today
        await pg.evaluate("""(()=>{const db=JSON.parse(localStorage.getItem('__mockdb'));
          const d=new Date(Date.now()-4*864e5),p=n=>String(n).padStart(2,'0');
          db.program.start=`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
          localStorage.setItem('__mockdb',JSON.stringify(db))})()""")
        await pg.goto(base + "/app.html"); await pg.wait_for_timeout(1500)
        if not await pg.locator('#notes [data-ci="5"]').count(): errs.append("Day 5 check-in not shown")
        if os.environ.get("SHOT2"): await pg.screenshot(path=os.environ["SHOT2"])
        if "otw team" not in (await pg.inner_text("#notes")).lower(): errs.append("check-in not labeled as from the OTW team")
        await pg.click('#notes [data-ci] [data-act="reply"]'); await pg.fill('#notes [data-ci] textarea', "Rhythm sticks")
        await pg.click('#notes [data-ci] [data-act="reply"]'); await pg.wait_for_timeout(400)
        fb1 = json.loads(await pg.evaluate("localStorage.getItem('__fb')") or "[]")
        if not any(f["s"] == "checkin:5" for f in fb1): errs.append("check-in reply not tagged checkin:5")
        ci = json.loads(await pg.evaluate("localStorage.getItem('__mockdb')"))["seen"]["ci"]
        if not ci.get("5", {}).get("replied") or ci.get("2", {}).get("skipped") != "missed": errs.append(f"check-in log wrong: {ci}")

        # 4. reload goes straight to app; sign out returns to sign-in
        await pg.goto(base + "/"); await pg.wait_for_url("**/app.html", timeout=5000); await pg.wait_for_timeout(800)
        await pg.click('nav.tabs [data-v="setup"]'); await pg.click("#signOut")
        await pg.wait_for_url(re.compile(r".*/$|.*/index.html"), timeout=5000)
        await pg.goto(base + "/app.html"); await pg.wait_for_timeout(800)
        if "app.html" in pg.url: errs.append("signed-out user could stay on app")
        await b.close()
        return errs

s = serve()
fails += asyncio.run(run())
s.shutdown()
print("PASS" if not fails else "FAIL")
for f in fails: print(" -", f)
