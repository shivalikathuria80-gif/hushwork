// THE ONE DOOR TO THE CHAT MODEL. Which AI company answers the Hushwork chat (Groq today, OpenRouter when the owner switches) is decided here and in
// lib/ai/key.js, nowhere else. The chat (lib/chat/brain.js) hands over the instructions, the messages and the tools and gets back one tidy answer:
// { ok: true, content, calls, model, cutOff? } or { ok: false, why, retryAfter? }.
//
// To switch: set AI_PROVIDER=openrouter and OPENROUTER_API_KEY on Vercel (AI_MODELS=a,b,c picks the models, best first). Nothing else changes.
// No Next.js and no secrets in this file: the key arrives in `ai`, so tests can pretend.
import { GROQ_URL } from "./groq.js";
import { OPENROUTER_URL, OPENROUTER_HEADERS } from "./target.js";

export { OPENROUTER_URL };

// Each company: its address, its name for the person, and its models in order of quality. When one model is used up the next one is tried, because each
// has its own allowance on the free plans. `extra` is what that company wants for "think only a little".
export const AI_COMPANIES = {
  groq: {
    name: "Groq", url: GROQ_URL,
    models: [
      { id: "openai/gpt-oss-120b", extra: { reasoning_effort: "low" } },
      { id: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" } },
      { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low" } },
    ],
  },
  openrouter: {
    name: "OpenRouter", url: OPENROUTER_URL, headers: OPENROUTER_HEADERS,
    models: [
      { id: "openai/gpt-oss-120b", extra: { reasoning: { effort: "low" } } },
      { id: "qwen/qwen3-235b-a22b-2507", extra: {} },
      { id: "openai/gpt-oss-20b", extra: { reasoning: { effort: "low" } } },
    ],
  },
};

const company = (ai) => AI_COMPANIES[ai?.provider] ?? AI_COMPANIES.groq;
// The models to try: the owner's own list (AI_MODELS) when there is one, else the company's.
export const modelsFor = (ai) => (Array.isArray(ai?.models) && ai.models.length ? ai.models.map((id) => ({ id: String(id), extra: {} })) : company(ai).models);
export const aiName = (ai) => company(ai).name;

// When a model is used up we remember until when, so the next step goes straight to one with room. Per server.
const resting = (globalThis.__hushworkModelResting ??= new Map());
export const resetResting = () => resting.clear();
const waitOf = (response) => { const asked = Number.parseFloat(response.headers?.get?.("retry-after")); return Number.isFinite(asked) ? Math.max(1, Math.ceil(asked)) : 30; };

// One step of a tool-using chat. `ai` = { provider, key, models? } from lib/ai/key.js. `tools` = OpenAI-style function list. `known(name)` says
// whether a tool name is real: a call to any other name is dropped, never run.
export async function askModel({ ai, system, messages, tools = [], known = () => true, answerTokens = 2000, timeoutMs = 45_000, fetchImpl, now = Date.now }) {
  if (!ai?.key) return { ok: false, why: "off" };
  const where = company(ai);
  const models = modelsFor(ai);
  let why = "busy";
  for (const model of models) {
    const rest = `${ai.provider}|${model.id}`;
    if ((resting.get(rest) ?? 0) > now()) continue;
    let response;
    try {
      response = await (fetchImpl ?? globalThis.fetch)(where.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${ai.key}`, "Content-Type": "application/json", ...(where.headers ?? {}) },
        body: JSON.stringify({ model: model.id, ...model.extra, messages: [{ role: "system", content: system }, ...messages], ...(tools.length ? { tools, tool_choice: "auto" } : {}), temperature: 0.3,
          // OpenRouter's names: max_tokens; only hosts that keep nothing and train on nothing, and that really run tools when there are tools.
          ...(ai.provider === "openrouter" ? { max_tokens: answerTokens, provider: { data_collection: "deny", ...(tools.length ? { require_parameters: true } : {}) } } : { max_completion_tokens: answerTokens }) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (problem) {
      why = problem?.name === "TimeoutError" || problem?.name === "AbortError" ? "timeout" : "busy";
      continue;
    }
    if (response.status === 401 || response.status === 403) return { ok: false, why: "auth" };
    if (response.status === 429 || response.status === 402) { resting.set(rest, now() + waitOf(response) * 1000); why = "busy"; continue; } // 402: OpenRouter credits ran out
    if (response.status === 413) { why = "too_long"; continue; }
    if (!response.ok) { why = response.status >= 500 ? "busy" : "unusable"; continue; } // 400 is mostly a tool call the model wrote badly: the next model usually manages
    const data = await response.json().catch(() => null);
    const message = data?.choices?.[0]?.message;
    const content = (typeof message?.content === "string" ? message.content : "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    const cutOff = data?.choices?.[0]?.finish_reason === "length";
    const calls = [];
    for (const call of (Array.isArray(message?.tool_calls) ? message.tool_calls : []).slice(0, 12)) {
      const name = call?.function?.name;
      let args;
      try { args = JSON.parse(call.function.arguments || "{}"); } catch { args = null; }
      if (known(name) && args && typeof args === "object") calls.push({ id: String(call.id), name, args });
    }
    if (!content && !calls.length) { why = cutOff ? "too_long" : "unusable"; continue; }
    return { ok: true, content, calls, model: model.id, ...(cutOff ? { cutOff: true } : {}) };
  }
  const waits = models.map((model) => Math.ceil(((resting.get(`${ai.provider}|${model.id}`) ?? 0) - now()) / 1000)).filter((left) => left > 0);
  return { ok: false, why, ...(waits.length ? { retryAfter: Math.min(...waits) } : {}) };
}
