"""Upgrade test: a tester who joined before this release (old-shaped data) opens the new app.
No routine doc, no food-tracking choice, day logs with the old six-step 'mr' list.
Run: python tests/test_upgrade.py"""
import asyncio, functools, http.server, json, pathlib, threading, datetime

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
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

def seed():
    today = datetime.date.today()
    k = lambda d: d.strftime("%Y-%m-%d")
    start = today - datetime.timedelta(days=9)          # Day 10
    yday = today - datetime.timedelta(days=1)
    db = {
      "onboarding": {"completed": "2026-12-09T12:00:00Z", "level": "rebuild", "tone": "steady", "whys": ["body"]},
      "program": {"start": k(start), "aim": "I keep my word to myself and my body shows it."},
      "habits": {"list": [{"id": "h1", "name": "Wake on time", "created": k(start)}, {"id": "h2", "name": "Morning rhythm", "created": k(start)}], "log": {k(yday): ["h1"]}},
      "settings": {"goal": 2100, "p": 160, "c": 200, "f": 70, "water": 8},
      "checkins": {"day0": {"date": k(start), "energy": 2, "stress": 4, "mood": 3, "belief": 5}, "latest": {"date": k(start), "energy": 2, "stress": 4, "mood": 3, "belief": 5}},
      "d-" + k(yday): {"food": [{"name": "Eggs", "kcal": 140, "p": 12, "c": 0, "f": 10}], "water": 5, "mr": [True, True, False, True, False, False], "evidence": "Walked", "catch": "Snacked late", "proof": "Gym"},
    }
    return db

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

async def run():
    from playwright.async_api import async_playwright
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        await ctx.route("**/core.js", lambda r: r.fulfill(status=200, content_type="text/javascript", body=MOCK))
        await ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, body=""))
        db = seed()
        await ctx.add_init_script(f"""if(!localStorage.getItem('__seeded')){{localStorage.setItem('__mockdb',{json.dumps(json.dumps(db))});
          localStorage.setItem('__mocksess',JSON.stringify({{user:{{id:'u1',email:'old@example.com'}},access_token:'t'}}));localStorage.setItem('__seeded','1')}}""")
        pg = await ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(f"page error: {e}"))
        await pg.goto("http://127.0.0.1:8767/app.html"); await pg.wait_for_timeout(1800)
        if not await pg.locator("#tour").count(): errs.append("existing tester didn't get the walkthrough")
        else: await pg.click(".tour-skip"); await pg.wait_for_timeout(150)
        if "app.html" not in pg.url: errs.append(f"existing tester was sent away to {pg.url}")
        # today: Rebuild default routine (5 steps), What's new shows, Day 10 check-in shows (logged yesterday)
        summ = await pg.inner_text("#sumRhythm")
        if "/5" not in summ: errs.append(f"Rebuild tester should get the 5-step routine, got '{summ}'")
        if not await pg.locator('#notes [data-new]').count(): errs.append("What's new card missing for existing tester")
        if not await pg.locator('#notes [data-ci="10"]').count(): errs.append("Day 10 check-in missing for existing tester who logged yesterday")
        # score: no track setting = early tester → calories + protein still counted
        await pg.click("#scoreWhy")
        parts = (await pg.inner_text("#scoreParts")).lower()
        if "calories" not in parts or "protein" not in parts: errs.append("early tester lost calories/protein from score")
        # yesterday's old-style log still reads: 3 of the original steps done → still, aim done map onto Rebuild routine
        await pg.click("#prevDay") if await pg.locator("#prevDay").count() else None
        await pg.wait_for_timeout(600)
        y = await pg.inner_text("#sumRhythm")
        if await pg.locator("#prevDay").count() and not y.startswith(("2/5", "3/5")): errs.append(f"yesterday's old rhythm log didn't carry over: '{y}'")
        await b.close()
    return errs

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8767), functools.partial(H, directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = asyncio.run(run()); srv.shutdown()
print("PASS" if not fails else "FAIL")
for f in fails: print(" -", f)
raise SystemExit(1 if fails else 0)
