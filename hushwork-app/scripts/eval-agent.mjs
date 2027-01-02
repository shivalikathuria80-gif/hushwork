// THE PROACTIVE AGENT TEST (npm run eval:agent). Sends every case in lib/agent/eval.js through the real chat prompt and the real model, exactly as the
// Agent channel would: "Brief me", the scan_apps answer the radar makes for that case, then the model's briefing, which judge() grades.
// Uses the AI settings in .env.local (AI_PROVIDER=openrouter + OPENROUTER_API_KEY, or GROQ_API_KEY). About 5 to 10 AI calls in all.
//   npm run eval:agent                  all cases
//   npm run eval:agent -- flooded       only cases whose id has this word
//   npm run eval:agent -- --show        also print each briefing
//   node scripts/eval-agent.mjs --dump <id>   print the prompt for one case as JSON (to try it in another model) and stop, no AI call
import { CHAT_LIMITS, askChat, cleanMessages, fit, nextMoves, systemText } from "../lib/chat/brain.js";
import { buildRadar, radarText } from "../lib/agent/radar.js";
import { EVAL_CASES, EVAL_NOW, judge } from "../lib/agent/eval.js";

const BRIEF = "Brief me: look across my apps and tell me what needs me today, most urgent first. Then offer to handle it.";
const args = process.argv.slice(2);
const show = args.includes("--show");
const dump = args.includes("--dump");
const word = args.find((one) => !one.startsWith("--"));
const cases = EVAL_CASES.filter((one) => !word || one.id.includes(word));

const scanAnswer = (one) => {
  const radar = buildRadar(one.input);
  const connected = [...new Set([...radar.apps.map((app) => app.name), ...radar.raw.map((part) => part.name)])];
  return `Connected: ${connected.join(", ") || "nothing yet"}. Others can be connected on /app/connections.\n\n== Radar ==\n${radarText(radar)}`.slice(0, CHAT_LIMITS.toolChars);
};
const start = (one) => [{ role: "user", content: BRIEF }, { role: "assistant", content: "", tool_calls: [{ id: "scan1", type: "function", function: { name: "scan_apps", arguments: "{}" } }] }, { role: "tool", tool_call_id: "scan1", content: scanAnswer(one) }];
const system = systemText({ mode: "proactive", asked: BRIEF, now: new Date(EVAL_NOW).toString() });

if (dump) {
  const one = cases[0];
  console.log(JSON.stringify({ case: one.id, system, messages: start(one) }, null, 2));
  process.exit(0);
}
const ai = process.env.AI_PROVIDER === "openrouter" && process.env.OPENROUTER_API_KEY ? { provider: "openrouter", key: process.env.OPENROUTER_API_KEY, ...(process.env.AI_MODELS ? { models: process.env.AI_MODELS.split(",").map((m) => m.trim()).filter(Boolean) } : {}) }
  : process.env.GROQ_API_KEY ? { provider: "groq", key: process.env.GROQ_API_KEY } : null;
if (!ai) { console.log("No AI key: set AI_PROVIDER=openrouter and OPENROUTER_API_KEY (or GROQ_API_KEY) in .env.local."); process.exit(1); }

// The model may read more before it answers (an email, a page): the test answers those with a short stand-in, so each case ends in a briefing.
const standIn = (call) => (call.name === "read_app" ? "(test run: the email's text is not available; draft from the subject)" : call.name === "update_plan" || call.name === "add_task" || call.name === "update_task" ? "ok" : "(test run: this tool is not run)");
let passed = 0;
for (const one of cases) {
  let messages = start(one);
  let answer = null;
  for (let step = 0; step < 4; step += 1) {
    const got = await askChat({ ai, system, messages: fit(cleanMessages(messages)) });
    if (!got.ok) { answer = { error: got.why }; break; }
    if (!got.calls.length) { answer = { text: got.content, model: got.model }; break; }
    messages = [...messages, { role: "assistant", content: got.content, tool_calls: got.calls.map((call) => ({ id: call.id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } })) }, ...got.calls.map((call) => ({ role: "tool", tool_call_id: call.id, content: standIn(call) }))];
  }
  if (!answer?.text) { console.log(`FAIL  ${one.id}: no briefing (${answer?.error ?? "kept calling tools"})`); continue; }
  const graded = judge(one.judge, nextMoves(answer.text).text);
  if (graded.pass) passed += 1;
  console.log(`${graded.pass ? "PASS" : "FAIL"}  ${one.id}${graded.misses.length ? `: ${graded.misses.join("; ")}` : ""}  (${answer.model})`);
  if (show || !graded.pass) console.log(`${answer.text.split("\n").map((line) => `      ${line}`).join("\n")}\n`);
}
console.log(`\n${passed} of ${cases.length} briefings passed.`);
process.exit(passed === cases.length ? 0 : 1);
