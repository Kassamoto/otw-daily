import type { Config, Context } from "@netlify/functions"

// OTW Daily pilot · AI proxy.
// Only signed-in OTW users can call it: we check their Supabase session token,
// then call Claude with the server-side ANTHROPIC_API_KEY (never sent to browsers).

const SUPABASE_URL = "https://hioinwfgqokruqkduacd.supabase.co"
const SUPABASE_KEY = "sb_publishable_rfD1sRjm2m26LR6cszWoYg_Y3UhWvek"
const MODELS: Record<string, string> = {
  quick: "claude-haiku-5-5",     // food estimates
  default: "claude-sonnet-5-5",  // onboarding coach, Aim writing
}
const MAX_CHARS = 14000
const PER_MINUTE = 20
const hits = new Map<string, number[]>() // best-effort per-instance limiter

const json = (body: unknown, status = 200) => Response.json(body, { status })

async function verifyUser(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization") || ""
  if (!auth.startsWith("Bearer ")) return null
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { authorization: auth, apikey: SUPABASE_KEY } })
  if (!r.ok) return null
  const u = await r.json().catch(() => null)
  return u && u.id ? String(u.id) : null
}

function limited(uid: string): boolean {
  const now = Date.now()
  const list = (hits.get(uid) || []).filter(t => now - t < 60_000)
  list.push(now)
  hits.set(uid, list)
  return list.length > PER_MINUTE
}

type Msg = { role: "user" | "assistant"; content: string }

function cleanMessages(raw: unknown): Msg[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 24) return null
  const out: Msg[] = []
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null
    out.push({ role: m.role, content: m.content.slice(0, 6000) })
  }
  if (out[out.length - 1].role !== "user") return null
  return out
}

async function claude(model: string, messages: Msg[], system: string, maxTokens: number) {
  const key = Netlify.env.get("ANTHROPIC_API_KEY")
  if (!key) throw { status: 503, code: "not_configured", error: "AI is not set up yet." }
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    console.error("anthropic error", r.status, data?.error?.type)
    throw { status: r.status === 429 ? 429 : 502, code: r.status === 429 ? "rate_limited" : "ai_error", error: "The coach is unavailable right now." }
  }
  return (data.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim()
}

function parseJSON(text: string) {
  const start = text.search(/[\[{]/)
  if (start < 0) throw new Error("no json")
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"))
  return JSON.parse(text.slice(start, end + 1))
}

export default async (req: Request, context: Context) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)
  const uid = await verifyUser(req)
  if (!uid) return json({ code: "signed_out", error: "Please sign in again." }, 401)
  if (limited(uid)) return json({ code: "rate_limited", error: "Too many requests. Try again in a minute." }, 429)

  const body = await req.json().catch(() => null)
  if (!body || JSON.stringify(body).length > MAX_CHARS) return json({ error: "Request too large." }, 400)
  const model = MODELS[body.tier] || MODELS.default

  try {
    if (body.mode === "json") {
      if (typeof body.prompt !== "string") return json({ error: "Missing prompt." }, 400)
      const text = await claude(model, [{ role: "user", content: body.prompt }],
        "You return only valid JSON that matches the requested shape. No prose, no code fences.", 900)
      return json({ value: parseJSON(text) })
    }
    const messages = cleanMessages(body.messages)
    if (!messages) return json({ error: "Bad messages." }, 400)
    const text = await claude(model, messages,
      "You are a warm, direct coach inside the OTW Daily app by Only The Willing. Follow the instructions in the user's first message.", 400)
    return json({ text })
  } catch (e: any) {
    if (e && e.status) return json({ code: e.code, error: e.error }, e.status)
    console.error("ai function error", e)
    return json({ code: "ai_error", error: "Something went wrong." }, 500)
  }
}

export const config: Config = { path: "/api/ai", method: "POST" }
