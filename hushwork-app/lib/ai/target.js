// Where one AI request goes: Groq or OpenRouter. Every AI call in Hushwork (plans, Hushwork AI in the Builder, the developer
// panel, Ask the AI steps, summaries, the agent's look) builds its request body as before and hands it here with the key it was
// given. Back comes the address, the headers and the body to send, already in that company's dialect and with the model chosen
// for that job. The chat has its own door (lib/ai/llm.js) because it tries several models in turn.
//
// `key` is either a plain Groq key (old callers, tests) or what lib/ai/key.js getAiKey() returns: { provider, key, models }.
// No Next.js and no secrets read here: the key is handed in, so tests can pretend.
import { GROQ_MODEL, GROQ_URL } from "./groq.js";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
export const OPENROUTER_HEADERS = { "HTTP-Referer": "https://hushwork.in", "X-Title": "Hushwork" };

// The OpenRouter model for each job, best first. OpenRouter moves to the next one by itself when the first is down or full.
// The open-weight gpt-oss models are cheap, follow a strict JSON shape well and call tools reliably; the big one where quality
// shows (plans, the Builder chat, Ask the AI with tools, the agent's notes), the small fast one for summaries and developer notes.
export const OPENROUTER_MODELS = {
  plan: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  copilot: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  agent: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  look: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  // Hushwork for Chrome (lib/ai/browser.js): one small step per call, reading the page as text, so the big model for good judgement.
  browser: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  summary: ["openai/gpt-oss-20b", "openai/gpt-oss-120b"],
  dev: ["openai/gpt-oss-20b", "openai/gpt-oss-120b"],
};

// Turns a plain key into { provider, key }. null when there is no key (AI off).
export function aiOf(key) {
  if (!key) return null;
  if (typeof key === "string") return { provider: "groq", key };
  return key.key ? key : null;
}

export const aiProviderName = (key) => (aiOf(key)?.provider === "openrouter" ? "OpenRouter" : "Groq");

// The request for one job. `body` is written the Groq way (model, max_completion_tokens, reasoning_effort, response_format, tools).
export function aiRequest(key, job, body) {
  const ai = aiOf(key);
  const auth = { Authorization: `Bearer ${ai?.key ?? ""}`, "Content-Type": "application/json" };
  if (ai?.provider !== "openrouter") return { url: GROQ_URL, headers: auth, body: { ...body, model: body.model ?? GROQ_MODEL } };

  const { model: _groqModel, max_completion_tokens: maxTokens, reasoning_effort: effort, ...rest } = body;
  const models = OPENROUTER_MODELS[job] ?? OPENROUTER_MODELS.plan;
  const strict = Boolean(rest.response_format || rest.tools);
  return {
    url: OPENROUTER_URL,
    headers: { ...auth, ...OPENROUTER_HEADERS },
    body: {
      ...rest,
      model: models[0],
      models,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
      ...(effort ? { reasoning: { effort, exclude: true } } : {}),
      // Only hosts that do not keep or train on what we send (data_collection: deny), and for a JSON shape or tools only hosts
      // that really honour them, so the answer can be read.
      provider: { data_collection: "deny", ...(strict ? { require_parameters: true } : {}) },
    },
  };
}
