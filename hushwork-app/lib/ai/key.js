import "server-only";

// The ONLY place that reads the Groq API key. An API key is a secret password for a service: whoever holds it can spend
// the account's allowance. It lives in hushwork-app/.env.local (git ignores that file) and is read here, on the server,
// at the moment a request arrives. Three rules:
//   - the name never starts with NEXT_PUBLIC_ (that prefix would copy the value into the browser's JavaScript),
//   - it is never logged, returned to the page or put in a prompt,
//   - "server-only" above makes the build fail if browser code ever imports this file.
// A missing or blank key means AI planning is off and the keyword preview is used.
export function getGroqKey() {
  const value = (process.env.GROQ_API_KEY ?? "").trim();
  return value || null;
}

// Which AI company answers the Hushwork chat, and its key: { provider, key, models } or null when AI is off. Groq unless AI_PROVIDER=openrouter and an
// OpenRouter key is set (then the switch is two settings on Vercel, no code). AI_MODELS (optional, comma list, best first) replaces the model list.
// The same rules as above: read here only, never logged, never sent to the page. lib/ai/llm.js does the asking.
export function getChatAi() {
  const wanted = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();
  const models = (process.env.AI_MODELS ?? "").split(",").map((one) => one.trim()).filter(Boolean).slice(0, 5);
  const openrouter = (process.env.OPENROUTER_API_KEY ?? "").trim();
  if (wanted === "openrouter" && openrouter) return { provider: "openrouter", key: openrouter, models };
  const groq = getGroqKey();
  return groq ? { provider: "groq", key: groq, models: wanted === "groq" ? models : [] } : null;
}

// The key for every other AI job (plans, Hushwork AI in the Builder, Ask the AI steps, summaries, the developer panel, the agent's
// look): the same switch as the chat, so AI_PROVIDER=openrouter moves them all. Returns { provider, key, models } or null when AI
// is off. lib/ai/target.js turns it into the right address, headers and model for each job.
export function getAiKey() {
  return getChatAi();
}
