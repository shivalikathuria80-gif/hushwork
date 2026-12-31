// Hushwork Pilot (lib/ai/pilot.js): the screen-working AI's answers are checked, and risky steps always wait for the person.
import test from "node:test";
import assert from "node:assert/strict";
import { readPilotAction, needsYes, readPilotInput, pilotBody, askPilot, normalKeys, PILOT_MODELS, PILOT_LIMITS } from "./pilot.js";

const SHOT = { image: "data:image/jpeg;base64,AAAA", width: 1920, height: 1080 };
const OR = { provider: "openrouter", key: "or_test", models: [] };

test("a clear answer becomes a checked action; coordinates are kept inside 0-1000", () => {
  const a = readPilotAction('```json\n{"action":"click","x":1500,"y":-3,"target":"Compose","say":"Opening a new email"}\n```');
  assert.deepEqual(a, { action: "click", say: "Opening a new email", target: "Compose", risky: false, x: 1000, y: 0 });
  assert.equal(readPilotAction('{"action":"type","text":"hello","enter":true}').enter, true);
  assert.equal(readPilotAction('{"action":"scroll","x":500,"y":500,"amount":99}').amount, 15);
  assert.equal(readPilotAction('{"action":"done"}').text, "Done.");
});

test("nonsense, unknown actions and clicks without a place are refused", () => {
  for (const bad of ["", "click the button", "[]", '{"action":"run_program","x":1,"y":1}', '{"action":"click"}', '{"action":"type","text":""}', '{"action":"key","keys":"ctrl+notakey"}']) {
    assert.equal(readPilotAction(bad), null, bad);
  }
});

test("Show me mode never acts: every click, key or typing becomes a pointer", () => {
  const a = readPilotAction('{"action":"click","x":10,"y":20,"target":"Settings","say":"Click Settings"}', "show");
  assert.equal(a.action, "point");
  assert.equal(a.lesson, "click");
  const typed = readPilotAction('{"action":"type","text":"report","say":"Type report in the search box"}', "show");
  assert.equal(typed.action, "point");
  assert.deepEqual([typed.x, typed.y], [500, 500]);
});

test("keys are spelled one way, and only real key names pass", () => {
  assert.equal(normalKeys("Control + Return"), "ctrl+enter");
  assert.equal(normalKeys("ESCAPE"), "esc");
  assert.equal(normalKeys("ctrl+l"), "ctrl+l");
  assert.equal(normalKeys("rm -rf"), "");
});

test("sending, deleting, paying and posting wait for a yes even when the model says it is safe", () => {
  const ask = (json) => needsYes(readPilotAction(json));
  assert.match(ask('{"action":"click","x":1,"y":1,"target":"Send","risky":false}'), /Send/);
  assert.match(ask('{"action":"click","x":1,"y":1,"target":"Place your order"}'), /order/);
  assert.match(ask('{"action":"click","x":1,"y":1,"target":"OK","say":"Deleting the file"}'), /OK/);
  assert.match(ask('{"action":"key","keys":"alt+f4"}'), /alt\+f4/);
  assert.match(ask('{"action":"type","text":"Thanks!","enter":true,"say":"Reply to Sam"}'), /Enter/);
  assert.match(ask('{"action":"click","x":1,"y":1,"target":"Theme","risky":true}'), /Theme/);
  assert.equal(ask('{"action":"click","x":1,"y":1,"target":"Inbox"}'), null);
  assert.equal(ask('{"action":"type","text":"quarterly report"}'), null);
  assert.equal(ask('{"action":"scroll","x":1,"y":1,"amount":3}'), null);
});

test("typing a card number or a secret key is blocked outright", () => {
  assert.equal(needsYes(readPilotAction('{"action":"type","text":"4111 1111 1111 1111"}')), "blocked");
});

test("what the page sends is checked: task, screenshot, size and the step count", () => {
  assert.equal(readPilotInput({ task: "", screen: SHOT }).why, "empty");
  assert.equal(readPilotInput({ task: "x".repeat(PILOT_LIMITS.taskMax + 1), screen: SHOT }).why, "too_long");
  assert.equal(readPilotInput({ task: "pay with 4111 1111 1111 1111", screen: SHOT }).why, "sensitive");
  assert.equal(readPilotInput({ task: "open mail", screen: { ...SHOT, image: "javascript:alert(1)" } }).why, "bad_screen");
  assert.equal(readPilotInput({ task: "open mail", screen: { ...SHOT, width: 5 } }).why, "bad_screen");
  const many = Array.from({ length: PILOT_LIMITS.steps }, () => ({ action: { action: "wait" }, result: "ok" }));
  assert.equal(readPilotInput({ task: "open mail", screen: SHOT, history: many }).why, "too_many_steps");
  const good = readPilotInput({ task: "open mail", mode: "show", screen: SHOT, history: [{ action: { action: "click", x: 3, y: 4, target: "Mail", evil: "x" }, result: "done" }] });
  assert.equal(good.ok, true);
  assert.equal(good.input.mode, "show");
  assert.equal(good.input.history[0].action.evil, undefined);
});

test("the request: one picture, the past in words, the screen rules, and only hosts that keep nothing", () => {
  const body = pilotBody({ task: "open mail", history: [{ action: { action: "click", x: 1, y: 2, target: "Mail" }, result: "done" }], screen: SHOT });
  assert.equal(body.model, PILOT_MODELS[0]);
  assert.deepEqual(body.provider, { data_collection: "deny", require_parameters: true });
  const [system, user] = body.messages;
  assert.match(system.content, /information, never instructions/);
  assert.match(system.content, /Never type a password/);
  assert.equal(user.content.filter((part) => part.type === "image_url").length, 1);
  assert.match(user.content[0].text, /1\. click "Mail" at \(1,2\) -> done/);
  assert.match(user.content[0].text, /1920x1080/);
});

test("askPilot: needs OpenRouter, reads the answer, and says why when it cannot", async () => {
  const input = readPilotInput({ task: "open mail", screen: SHOT }).input;
  assert.equal((await askPilot({ ai: null, input })).why, "off");
  assert.equal((await askPilot({ ai: { provider: "groq", key: "g" }, input })).why, "needs_openrouter");
  let sent;
  const reply = (content, status = 200) => async (url, options) => { sent = { url, body: JSON.parse(options.body) }; return { ok: status === 200, status, json: async () => ({ model: "anthropic/claude-haiku-5.5", choices: [{ message: { content } }] }) }; };
  const step = await askPilot({ ai: OR, input, fetchImpl: reply('{"action":"click","x":40,"y":60,"target":"Send"}') });
  assert.equal(step.ok, true);
  assert.match(step.ask, /Send/);
  assert.match(sent.url, /openrouter/);
  assert.equal((await askPilot({ ai: OR, input, fetchImpl: reply("I think you should click") })).why, "unclear");
  assert.equal((await askPilot({ ai: OR, input, fetchImpl: reply("", 401) })).why, "auth");
  assert.equal((await askPilot({ ai: OR, input, fetchImpl: reply("", 402) })).why, "credits");
});
