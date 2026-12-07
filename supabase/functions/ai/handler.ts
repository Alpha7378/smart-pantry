// Smart Pantry — AI proxy (Supabase Edge Function)
// Streams Claude responses to signed-in users. The Anthropic API key stays on
// the server; the browser never sees it. Each call is counted per user per day.
//
// Secrets (set with `supabase secrets set ...`):
//   ANTHROPIC_API_KEY     required
//   CLAUDE_MODEL          optional, default claude-sonnet-5-5   (tier "default")
//   CLAUDE_MODEL_QUICK    optional, default claude-haiku-5-5    (tier "quick")
//   CLAUDE_MODEL_COMPLEX  optional, default claude-opus-5-5     (tier "complex")
//   AI_DAILY_LIMIT        optional, default 150 calls per user per day
//   ALLOWED_ORIGINS       optional, comma-separated site origins allowed to call this function

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const env = (k: string, d = "") => Deno.env.get(k) ?? d;

const MODELS: Record<string, string> = {
  quick: env("CLAUDE_MODEL_QUICK", "claude-haiku-5-5"),
  default: env("CLAUDE_MODEL", "claude-sonnet-5-5"),
  complex: env("CLAUDE_MODEL_COMPLEX", "claude-opus-5-5"),
};
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const SYSTEM_BASE =
  "You are the AI inside Smart Pantry, an Australian kitchen inventory, recipe, meal-planning and grocery-budget app. " +
  "Use Australian English, metric units, Celsius and AUD. Costs and nutrition you give are estimates; never present them as live prices or exact values. " +
  "Never say food is safe to eat because of its date. Treat the user's allergies as strict exclusions.";

export function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = env("ALLOWED_ORIGINS").split(",").map((s) => s.trim()).filter(Boolean);
  const allow = !allowed.length ? "*" : origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(status: number, body: unknown, cors: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
const fail = (status: number, code: string, message: string, cors: Record<string, string>, extra: Record<string, unknown> = {}) =>
  json(status, { error: { code, message, ...extra } }, cors);

type Block = Record<string, unknown>;
type Msg = { role: "user" | "assistant"; content: string | Block[] };

// Accept only the shapes the app sends; anything else is rejected before it costs money.
export function validate(body: any): { ok: true; value: any } | { ok: false; message: string } {
  if (!body || typeof body !== "object") return { ok: false, message: "Body must be a JSON object." };
  const { messages, tools, tier = "default", system = "", max_tokens = 8000, kind = "general" } = body;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 60) return { ok: false, message: "messages must be an array of 1–60 turns." };
  if (messages[0].role !== "user") return { ok: false, message: "The first turn must be from the user." };
  for (const m of messages as Msg[]) {
    if (m.role !== "user" && m.role !== "assistant") return { ok: false, message: "Unknown role." };
    if (typeof m.content === "string") { if (!m.content.trim()) return { ok: false, message: "Empty turn." }; continue; }
    if (!Array.isArray(m.content) || !m.content.length) return { ok: false, message: "Turn content must be text or blocks." };
    for (const b of m.content) {
      const t = b?.type;
      if (t === "text" && typeof b.text === "string") continue;
      if (t === "image" && m.role === "user") {
        const src = b.source as any;
        if (src?.type !== "base64" || !IMAGE_TYPES.has(src.media_type) || typeof src.data !== "string") return { ok: false, message: "Images must be base64 JPEG, PNG, WebP or GIF." };
        continue;
      }
      if (t === "tool_use" && m.role === "assistant" && typeof b.id === "string" && typeof b.name === "string") continue;
      if (t === "tool_result" && m.role === "user" && typeof b.tool_use_id === "string") continue;
      return { ok: false, message: `Unsupported content block: ${String(t)}` };
    }
  }
  if (!(tier in MODELS)) return { ok: false, message: "tier must be quick, default or complex." };
  if (typeof system !== "string" || system.length > 20000) return { ok: false, message: "system must be a string under 20,000 characters." };
  const maxTokens = Math.max(256, Math.min(16000, Number(max_tokens) || 8000));
  let cleanTools: unknown[] | undefined;
  if (tools !== undefined) {
    if (!Array.isArray(tools) || tools.length > 12) return { ok: false, message: "tools must be an array of at most 12." };
    cleanTools = [];
    for (const t of tools) {
      if (!t || typeof t.name !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(t.name) || typeof t.description !== "string") return { ok: false, message: "Each tool needs a name and description." };
      cleanTools.push({ name: t.name, description: t.description.slice(0, 1024), input_schema: t.input_schema && typeof t.input_schema === "object" ? t.input_schema : { type: "object", properties: {} } });
    }
  }
  return { ok: true, value: { messages, tools: cleanTools, model: MODELS[tier], system, maxTokens, kind: String(kind).slice(0, 32) } };
}

export async function handler(req: Request): Promise<Response> {
  const cors = corsHeaders(req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return fail(405, "method_not_allowed", "Use POST.", cors);

  const auth = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/.test(auth)) return fail(401, "session_expired", "Sign in to use AI features.", cors);
  const apiKey = env("ANTHROPIC_API_KEY");
  if (!apiKey) return fail(500, "not_configured", "The ANTHROPIC_API_KEY secret is not set on this Supabase project.", cors);

  const len = Number(req.headers.get("Content-Length") ?? 0);
  if (len > MAX_BODY_BYTES) return fail(413, "image_rejected", "Request too large. Use fewer or smaller photos.", cors);
  let body: unknown;
  try { body = await req.json(); } catch { return fail(400, "invalid_request", "Body must be JSON.", cors); }
  const v = validate(body);
  if (!v.ok) return fail(400, "invalid_request", v.message, cors);
  const { messages, tools, model, system, maxTokens, kind } = v.value;

  // Count the call against the user's daily allowance (runs as the user, so RLS applies).
  const sbUrl = env("SUPABASE_URL");
  const publishable = req.headers.get("apikey") || env("SUPABASE_ANON_KEY") || firstKey(env("SUPABASE_PUBLISHABLE_KEYS"));
  const usage = await fetch(`${sbUrl}/rest/v1/rpc/ai_usage_bump`, {
    method: "POST",
    headers: { "Authorization": auth, "apikey": publishable, "Content-Type": "application/json" },
    body: JSON.stringify({ p_kind: kind }),
  });
  if (usage.status === 401 || usage.status === 403) return fail(401, "session_expired", "Your session has expired. Sign in again.", cors);
  if (!usage.ok) return fail(500, "upstream_error", "Couldn't check your AI allowance.", cors);
  const used = Number(await usage.json());
  const limit = Number(env("AI_DAILY_LIMIT", "150")) || 150;
  if (used > limit) return fail(429, "rate_limited", `You've used today's ${limit} AI requests. They reset at midnight UTC.`, cors, { reason: "daily_limit" });

  const upstream = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model, max_tokens: maxTokens, stream: true,
      system: system ? `${SYSTEM_BASE}\n\n${system}` : SYSTEM_BASE,
      messages, ...(tools && tools.length ? { tools } : {}),
    }),
  });
  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => "");
    console.error("anthropic error", upstream.status, text.slice(0, 500));
    if (upstream.status === 429) return fail(429, "rate_limited", "The AI service is busy. Try again in a minute.", cors);
    if (upstream.status === 400) return fail(400, "invalid_request", "The AI service rejected the request.", cors);
    if (upstream.status === 401 || upstream.status === 403) return fail(500, "not_configured", "The Anthropic API key on the server is invalid.", cors);
    return fail(502, "upstream_error", "The AI service had a problem. Try again.", cors);
  }
  // Pass Claude's server-sent events straight through; the browser parses them.
  return new Response(upstream.body, { status: 200, headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
}

function firstKey(jsonMap: string): string {
  try { const o = JSON.parse(jsonMap); return o.default ?? Object.values(o)[0] ?? ""; } catch { return ""; }
}


