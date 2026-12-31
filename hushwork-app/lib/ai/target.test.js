// Every AI job goes to Groq or OpenRouter through lib/ai/target.js, following the one switch in lib/ai/key.js.
import test from "node:test";
import assert from "node:assert/strict";
import { aiRequest, aiOf, OPENROUTER_MODELS, OPENROUTER_URL } from "./target.js";
import { GROQ_MODEL, GROQ_URL, writeWithGroq, resetCoolOff } from "./groq.js";
import { askCopilot } from "./copilot.js";
import { runAgent, summarizeData } from "./agent.js";
import { askModel, resetResting } from "./llm.js";

const OR = { provider: "openrouter", key: "or_test", models: [] };
const groqBody = { model: GROQ_MODEL, messages: [], max_completion_tokens: 900, reasoning_effort: "low", response_format: { type: "json_schema" } };

test("a plain key, or the Groq switch, keeps the Groq request exactly as before", () => {
  for (const key of ["gsk_test", { provider: "groq", key: "gsk_test", models: [] }]) {
    const request = aiRequest(key, "plan", groqBody);
    assert.equal(request.url, GROQ_URL);
    assert.equal(request.headers.Authorization, "Bearer gsk_test");
    assert.deepEqual(request.body, groqBody);
  }
  assert.equal(aiOf(null), null);
  assert.equal(aiOf({ provider: "openrouter", key: "" }), null);
});

test("OpenRouter: its address, its parameter names, the job's models, and only hosts that honour a JSON shape or tools", () => {
  const request = aiRequest(OR, "copilot", groqBody);
  assert.equal(request.url, OPENROUTER_URL);
  assert.equal(request.headers.Authorization, "Bearer or_test");
  assert.equal(request.headers["X-Title"], "Hushwork");
  assert.equal(request.body.model, OPENROUTER_MODELS.copilot[0]);
  assert.deepEqual(request.body.models, OPENROUTER_MODELS.copilot);
  assert.equal(request.body.max_tokens, 900);
  assert.deepEqual(request.body.reasoning, { effort: "low", exclude: true });
  assert.deepEqual(request.body.provider, { data_collection: "deny", require_parameters: true });
  assert.ok(!("max_completion_tokens" in request.body) && !("reasoning_effort" in request.body));
  const plain = aiRequest(OR, "summary", { model: GROQ_MODEL, messages: [], max_completion_tokens: 100 });
  assert.equal(plain.body.model, OPENROUTER_MODELS.summary[0]);
  assert.deepEqual(plain.body.provider, { data_collection: "deny" });
});

const answer = (content, extra = {}) => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ choices: [{ message: { content, ...extra }, finish_reason: "stop" }] }) });
function recorder(content) {
  const seen = [];
  return { seen, fetchImpl: async (url, init) => { seen.push({ url, init, body: JSON.parse(init.body) }); return answer(content); } };
}

test("plans, Hushwork AI, Ask the AI and summaries all go to OpenRouter when the switch says so", async () => {
  resetCoolOff();
  const plan = recorder(JSON.stringify({ title: "x", steps: [] }));
  await writeWithGroq("Chase invoices every Monday", { groqKey: OR, fetchImpl: plan.fetchImpl });
  assert.equal(plan.seen[0].url, OPENROUTER_URL);
  assert.equal(plan.seen[0].body.model, OPENROUTER_MODELS.plan[0]);

  const copilot = recorder(JSON.stringify({ reply: "Hi", action: "none", request: "" }));
  const turn = await askCopilot({ message: "hello", groqKey: OR, fetchImpl: copilot.fetchImpl });
  assert.equal(turn.ok, true);
  assert.equal(copilot.seen[0].url, OPENROUTER_URL);

  const agent = recorder("Done.");
  const ran = await runAgent({ task: "Say hi", groqKey: OR, fetchImpl: agent.fetchImpl });
  assert.equal(ran.ok, true);
  assert.equal(agent.seen[0].body.model, OPENROUTER_MODELS.agent[0]);

  const summary = recorder("One line.");
  await summarizeData({ goal: "sum up", data: "a", groqKey: OR, fetchImpl: summary.fetchImpl });
  assert.equal(summary.seen[0].body.model, OPENROUTER_MODELS.summary[0]);
});

test("the chat door uses OpenRouter's max_tokens and needs tool-capable hosts when it offers tools", async () => {
  resetResting();
  const chat = recorder("Hello");
  await askModel({ ai: OR, system: "s", messages: [{ role: "user", content: "hi" }], tools: [{ type: "function", function: { name: "x", parameters: {} } }], answerTokens: 700, fetchImpl: chat.fetchImpl });
  assert.equal(chat.seen[0].body.max_tokens, 700);
  assert.deepEqual(chat.seen[0].body.provider, { data_collection: "deny", require_parameters: true });
  const groq = recorder("Hello");
  await askModel({ ai: { provider: "groq", key: "gsk_test" }, system: "s", messages: [{ role: "user", content: "hi" }], answerTokens: 700, fetchImpl: groq.fetchImpl });
  assert.equal(groq.seen[0].body.max_completion_tokens, 700);
});
