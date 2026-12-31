import { test } from "node:test";
import assert from "node:assert/strict";
import { CHROME_AGENTS, agentById, fillTask, readMyAgents, readHandoff, PILOT_TASKS } from "./computer-agents.js";

test("every Chrome agent's words name only its own fields", () => {
  const ids = new Set();
  for (const agent of CHROME_AGENTS) {
    assert.ok(!ids.has(agent.id)); ids.add(agent.id);
    const keys = new Set(agent.fields.map((field) => field.key));
    for (const [, key] of agent.task.matchAll(/\{(\w+)\}/g)) assert.ok(keys.has(key), `${agent.id}: {${key}}`);
  }
  assert.ok(PILOT_TASKS.length > 0);
});

test("fillTask fills answers, finds the address, and marks what is missing", () => {
  const form = agentById("form");
  const filled = fillTask(form, { url: "example.com/contact", details: "Name: A" });
  assert.equal(filled.url, "https://example.com/contact");
  assert.match(filled.task, /https:\/\/example\.com\/contact/);
  assert.match(filled.task, /Name: A/);
  const empty = fillTask(agentById("research"), {});
  assert.match(empty.task, /\(not given: ask me\)/);
  assert.equal(empty.url, "");
  assert.equal(fillTask(agentById("summary"), { url: "javascript:alert(1)" }).url, "");
});

test("readMyAgents keeps only well-formed saved agents", () => {
  assert.deepEqual(readMyAgents("not json"), []);
  assert.deepEqual(readMyAgents('{"a":1}'), []);
  const list = readMyAgents(JSON.stringify([{ id: "x", name: "", task: "Do  it", url: "ftp://a" }, { id: 3, task: "no" }, { id: "y", task: "  " }]));
  assert.deepEqual(list, [{ id: "x", name: "Do it", task: "Do it", url: "" }]);
});

test("readHandoff ignores old, future and broken hand-offs", () => {
  const now = 1_000_000;
  assert.deepEqual(readHandoff(JSON.stringify({ task: "Open Excel", mode: "show", at: now - 1000 }), now), { task: "Open Excel", mode: "show" });
  assert.equal(readHandoff(JSON.stringify({ task: "Open Excel", at: now - 60_000 }), now), null);
  assert.equal(readHandoff(JSON.stringify({ task: "Open Excel", at: now + 60_000 }), now), null);
  assert.equal(readHandoff("{", now), null);
  assert.equal(readHandoff(JSON.stringify({ task: "", at: now }), now), null);
  assert.equal(readHandoff(JSON.stringify({ task: "x", mode: "weird", at: now }), now).mode, "do");
});
