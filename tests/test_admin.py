"""Admin dashboard test with a fake backend: renders every section from sample data,
and shows the right message for a non-admin and a signed-out visitor.
Run: python tests/test_admin.py   (optional: SHOT=/tmp/admin.png to save a screenshot)"""
import asyncio, functools, http.server, json, os, pathlib, threading

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
SAMPLE = {
  "generated_at": "2026-12-11T15:00:00Z",
  "overview": {"signed_up": 9, "finished_onboarding": 7, "level_reset": 2, "level_rebuild": 4, "level_allin": 1, "active_last_24h": 4, "active_last_7d": 6},
  "daily": [{"day": f"2026-12-{d:02d}", "people_logged": p, "avg_rhythm_steps_of_6": 3.5, "pct_night_log": 60, "pct_food_logged": 40, "avg_water_cups": 5.2, "pct_proof_action": 70}
            for d, p in [(11, 4), (10, 6), (9, 5), (8, 3)]],
  "habits_daily": [{"day": f"2026-12-{d:02d}", "people": 4, "pct_habits_done": v} for d, v in [(11, 55), (10, 72), (9, 64)]],
  "retention": [{"days_logged": 1, "people": 2}, {"days_logged": 3, "people": 3}, {"days_logged": 5, "people": 2}],
  "results": {"energy_day0": 2.4, "energy_latest": 3.6, "stress_day0": 3.8, "stress_latest": 2.9, "mood_day0": 2.7, "mood_latest": 3.5, "belief_day0": 5.1, "belief_latest": 7.0, "people_rescored": 3},
  "checkins_total": 7,
  "whys": [{"reason": "reset", "people": 5}, {"reason": "body", "people": 3}],
  "colors": [{"color": "#12b6f8", "people": 4}, {"color": "#c6ff00", "people": 3}],
  "tones": [{"tone": "steady", "people": 4}, {"tone": "direct", "people": 3}],
  "feedback": [{"created_at": "2026-12-11T14:00:00Z", "screen": "today", "message": "Love the <b>recap</b>"}, {"created_at": "2026-12-11T14:05:00Z", "screen": "reply:m1234567", "message": "Going well"}],
}

def mock(mode):
    user = "null" if mode == "signed_out" else '{"id":"u1","email":"k@example.com"}'
    rpc = (f'return {{data:{json.dumps(SAMPLE)},error:null}}' if mode == "admin"
           else 'return {data:null,error:{message:"not authorized",code:"42501"}}')
    msgs = '[{id:"m1234567-aaaa",title:"Day 10 check-in",body:"How is it going?",created_at:"2026-12-11T10:00:00Z"}]'
    return (f'window.__rpc=[];export const sb={{async rpc(n,a){{ window.__rpc.push([n,a]); if(n!=="admin_dashboard") return {{data:null,error:null}}; {rpc} }}}};'
            f'export async function currentUser(){{return {user}}};export async function activeMessages(){{return {msgs}}}')

def serve_js(body):
    async def handler(route, request=None):
        await route.fulfill(status=200, content_type="text/javascript", body=body)
    return handler

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

async def run():
    from playwright.async_api import async_playwright
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for mode, expect in [("admin", None), ("not_admin", "isn't an admin"), ("signed_out", "Sign in first")]:
            ctx = await b.new_context(viewport={"width": 390, "height": 844})
            body = mock(mode)
            await ctx.route("**/core.js", serve_js(body))
            await ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, body=""))
            pg = await ctx.new_page()
            if os.environ.get("DEBUG"): pg.on("console", lambda m: print("console:", m.text))
            pg.on("pageerror", lambda e, m=mode: errs.append(f"{m}: {e}"))
            await pg.goto("http://127.0.0.1:8766/admin.html"); await pg.wait_for_timeout(700)
            txt = await pg.inner_text("#out")
            if os.environ.get("DEBUG"): print(mode, errs, txt[:300])
            if expect:
                if expect not in txt: errs.append(f"{mode}: expected message missing")
            else:
                for want in ["Signed up", "Rebuild", "People logging", "Habits done", "3 days", "Is it working", "Reset my life", "Volt", "Steady"]:
                    if want.lower() not in txt.lower(): errs.append(f"admin: '{want}' missing")
                if "<b>recap</b>" not in txt: errs.append("admin: feedback not escaped as text")
                if await pg.locator(".cols .col").count() != 7: errs.append("admin: wrong number of columns")
                if await pg.locator(".cols .col").count(): await pg.click(".cols .col >> nth=1")
                if not await pg.is_visible("#tip"): errs.append("admin: tap tooltip didn't show")
                if "Reply to “Day 10 check-in”" not in txt: errs.append("admin: reply not labeled with its message")
                if "1 reply" not in txt: errs.append("admin: reply count missing")
                await pg.fill("#mTitle", "Week 2"); await pg.fill("#mBody", "Keep going"); await pg.click("#mPost"); await pg.wait_for_timeout(300)
                calls = await pg.evaluate("window.__rpc.map(c=>c[0])")
                if "admin_post_message" not in calls: errs.append("admin: post message not called")
                await pg.click('[data-end]'); await pg.click('[data-end]'); await pg.wait_for_timeout(300)
                calls = await pg.evaluate("window.__rpc.map(c=>c[0])")
                if "admin_end_message" not in calls: errs.append("admin: end message not called")
                if os.environ.get("SHOT"):
                    await pg.screenshot(path=os.environ["SHOT"], full_page=True)
            await ctx.close()
        await b.close()
    return errs

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8766), functools.partial(H, directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = asyncio.run(run()); srv.shutdown()
print("PASS" if not fails else "FAIL")
for f in fails: print(" -", f)
raise SystemExit(1 if fails else 0)
