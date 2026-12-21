// OTW Daily pilot · shared core: Supabase sign-in, per-user storage, AI calls.
// The publishable key is safe in the browser: database rules (RLS) limit every
// request to the signed-in user's own rows.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";

export const SUPABASE_URL = "https://hioinwfgqokruqkduacd.supabase.co";
export const SUPABASE_KEY = "sb_publishable_rfD1sRjm2m26LR6cszWoYg_Y3UhWvek";
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

export async function currentUser() {
  const { data } = await sb.auth.getSession();
  return data.session ? data.session.user : null;
}

// Same get/set shape as the personal app's store, backed by public.user_docs.
export const Store = {
  async get(key) {
    const { data, error } = await sb.from("user_docs").select("data").eq("key", key).maybeSingle();
    if (error) throw error;
    return data ? data.data : null;
  },
  async set(key, value) {
    const user = await currentUser();
    if (!user) throw { code: "signed_out" };
    const { error } = await sb.from("user_docs").upsert({ user_id: user.id, key, data: value }, { onConflict: "user_id,key" });
    if (error) throw error;
  },
  async deleteAll() {
    const user = await currentUser();
    if (!user) return;
    const { error } = await sb.from("user_docs").delete().eq("user_id", user.id);
    if (error) throw error;
  },
};

export async function sendFeedback(message, screen) {
  const { error } = await sb.from("feedback").insert({ message: String(message).slice(0, 4000), screen: String(screen || "").slice(0, 40) });
  if (error) throw error;
}

// Messages from the OTW team (active only; the database rules hide ended ones).
export async function activeMessages() {
  const { data, error } = await sb.from("announcements").select("id,title,body,created_at").order("created_at", { ascending: false }).limit(5);
  if (error) throw error;
  return data || [];
}

// AI goes through our own server function; the Anthropic key never reaches the browser.
async function callAI(body) {
  const { data } = await sb.auth.getSession();
  const token = data.session && data.session.access_token;
  if (!token) throw { code: "signed_out" };
  const r = await fetch("/api/ai", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw { code: out.code || (r.status === 429 ? "rate_limited" : "ai_error"), message: out.error };
  return out;
}

// Drop-in for the personal app's `sample`: sample(messages, opts) and sample.json(prompt, opts).
export const sample = async (messages, opts = {}) => {
  const conv = typeof messages === "string" ? [{ role: "user", content: messages }] : messages;
  const out = await callAI({ mode: "chat", messages: conv, tier: opts.modelTier || "default" });
  if (opts.onText) opts.onText({ text: out.text, delta: out.text });
  return { text: out.text };
};
sample.json = async (prompt, opts = {}) => {
  const out = await callAI({ mode: "json", prompt, tier: opts.modelTier || "default" });
  return out.value;
};
