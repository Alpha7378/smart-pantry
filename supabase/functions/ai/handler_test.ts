// Run: deno test --allow-env supabase/functions/ai/handler_test.ts
import { handler, validate } from "./handler.ts";
const eq = (a: unknown, b: unknown, msg = "") => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };

Deno.env.set("SUPABASE_URL", "https://proj.supabase.co");
Deno.env.set("ANTHROPIC_API_KEY", "sk-test");
Deno.env.set("AI_DAILY_LIMIT", "3");

let usageCount = 0; let lastAnthropic: any = null; let anthropicStatus = 200;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  if (u.endsWith("/rest/v1/rpc/ai_usage_bump")) {
    if ((init!.headers as any).Authorization === "Bearer expired") return new Response("{}", { status: 401 });
    usageCount++; return new Response(String(usageCount), { status: 200 });
  }
  if (u === "https://api.anthropic.com/v1/messages") {
    lastAnthropic = { headers: init!.headers, body: JSON.parse(String(init!.body)) };
    if (anthropicStatus !== 200) return new Response('{"error":{}}', { status: anthropicStatus });
    return new Response("event: message_start\ndata: {}\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
  }
  throw new Error("unexpected fetch " + u);
}) as typeof fetch;

const req = (body: unknown, auth = "Bearer good", method = "POST") => new Request("https://x/functions/v1/ai", { method, headers: { Authorization: auth, apikey: "sb_publishable_x", "content-type": "application/json", Origin: "https://smartpantry.netlify.app" }, body: method === "POST" ? JSON.stringify(body) : undefined });
const ok = { messages: [{ role: "user", content: "Hi" }], tier: "quick", kind: "chat" };

Deno.test("streams a valid request with the server key and mapped model", async () => {
  usageCount = 0;
  const r = await handler(req(ok));
  eq(r.status, 200); eq(r.headers.get("content-type"), "text/event-stream");
  eq(lastAnthropic.headers["x-api-key"], "sk-test"); eq(lastAnthropic.body.model, "claude-haiku-5-5"); eq(lastAnthropic.body.stream, true);
  if (!lastAnthropic.body.system.includes("Australian English")) throw new Error("system prompt missing");
});
Deno.test("CORS preflight", async () => { const r = await handler(new Request("https://x", { method: "OPTIONS" })); eq(r.status, 204); });
Deno.test("rejects missing auth", async () => { const r = await handler(req(ok, "")); eq(r.status, 401); });
Deno.test("expired session maps to 401", async () => { const r = await handler(req(ok, "Bearer expired")); eq(r.status, 401); eq((await r.json()).error.code, "session_expired"); });
Deno.test("daily limit enforced", async () => {
  usageCount = 3; const r = await handler(req(ok)); eq(r.status, 429); const j = await r.json(); eq(j.error.code, "rate_limited"); eq(j.error.reason, "daily_limit");
});
Deno.test("bad shapes rejected before any cost", async () => {
  for (const bad of [{}, { messages: [] }, { messages: [{ role: "system", content: "x" }] }, { messages: [{ role: "assistant", content: "x" }] }, { ...ok, tier: "opus" },
    { messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url: "http://x" } }] }] },
    { ...ok, tools: [{ name: "bad name!", description: "x" }] }]) {
    eq(validate(bad).ok, false, JSON.stringify(bad));
  }
});
Deno.test("tools and images pass through", async () => {
  usageCount = 0;
  const body = { tier: "default", messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } }, { type: "text", text: "What is this?" }] },
    { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "add_to_shopping_list", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "{}" }] }],
    tools: [{ name: "add_to_shopping_list", description: "Adds items", input_schema: { type: "object", properties: {} } }] };
  const r = await handler(req(body)); eq(r.status, 200); eq(lastAnthropic.body.model, "claude-sonnet-5-5"); eq(lastAnthropic.body.tools.length, 1);
});
Deno.test("upstream errors are mapped", async () => {
  usageCount = 0; anthropicStatus = 529; const r = await handler(req(ok)); eq(r.status, 502); eq((await r.json()).error.code, "upstream_error");
  anthropicStatus = 401; const r2 = await handler(req(ok)); eq((await r2.json()).error.code, "not_configured"); anthropicStatus = 200;
});
Deno.test("missing API key is reported clearly", async () => { Deno.env.delete("ANTHROPIC_API_KEY"); const r = await handler(req(ok)); eq((await r.json()).error.code, "not_configured"); Deno.env.set("ANTHROPIC_API_KEY", "sk-test"); });
Deno.test("allowed origins", async () => { Deno.env.set("ALLOWED_ORIGINS", "https://smartpantry.netlify.app"); const r = await handler(req(ok)); eq(r.headers.get("Access-Control-Allow-Origin"), "https://smartpantry.netlify.app"); Deno.env.delete("ALLOWED_ORIGINS"); });
