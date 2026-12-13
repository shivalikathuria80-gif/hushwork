// Run with: npm test   (or: node --test lib/dev/sentry.test.js)
import test from "node:test";
import assert from "node:assert/strict";
import { errorFacts, groupByKind, issueBody, kindOf, listSentryIssues, loadSentryIssue, parseEvent, parseIssues, parseOrgs, sentryBase } from "./sentry.js";
import { SERVICES } from "./keys.js";
import { explainError } from "../ai/dev.js";
import { resetCoolOff } from "../ai/groq.js";

const issue = (over = {}) => ({ id: "101", shortId: "APP-1", title: "TypeError: Cannot read properties of undefined (reading 'map')", culprit: "app/runs/page.js in RunsList", level: "error", count: "412", userCount: 38, firstSeen: "2026-12-12T08:00:00Z", lastSeen: "2026-12-13T08:00:00Z", project: { slug: "hushwork-app" }, metadata: { type: "TypeError", value: "Cannot read properties of undefined (reading 'map')" }, permalink: "https://acme.sentry.io/issues/101/", ...over });
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test("the Sentry key is used in phase 3 and only reads", () => {
  const sentry = SERVICES.find((one) => one.id === "sentry");
  assert.equal(sentry.ready, true);
  assert.match(sentry.help, /only reads/);
});

test("only Sentry's own addresses are ever called", () => {
  assert.equal(sentryBase("https://us.sentry.io"), "https://us.sentry.io");
  assert.equal(sentryBase("https://de.sentry.io/"), "https://de.sentry.io");
  for (const bad of ["https://evil.example", "http://us.sentry.io", "https://sentry.io.evil.com", "https://a:b@us.sentry.io", "https://us.sentry.io:8443", "nonsense", null]) assert.equal(sentryBase(bad), "https://sentry.io");
});

test("issues are read, cut short and grouped by kind, busiest first", () => {
  const list = parseIssues([issue(), issue({ id: "102", count: "20", metadata: { type: "ChunkLoadError" }, title: "ChunkLoadError: Loading chunk 8 failed" }), issue({ id: "103", count: "5" }), { id: "not a number" }, issue({ id: "104", permalink: "https://evil.example/x", title: "x".repeat(500) })], "acme");
  assert.equal(list.length, 4);
  assert.equal(list[0].count, 412);
  assert.equal(list[0].org, "acme");
  assert.equal(list[3].link, "");
  assert.equal(list[3].title.length, 200);
  const groups = groupByKind(list);
  assert.deepEqual(groups.map((g) => g.kind), ["TypeError", "ChunkLoadError"]);
  assert.equal(groups[0].issues[0].id, "101");
  assert.equal(kindOf({ title: "RangeError: Invalid time value" }), "RangeError");
  assert.equal(kindOf({ title: "something", level: "warning" }), "Warning");
});

test("the newest event keeps only the app's own frames, newest first, and no code lines", () => {
  const event = parseEvent({
    dateCreated: "2026-12-13T08:00:00Z", release: { version: "c01c09a" }, tags: [{ key: "environment", value: "production" }, { key: "url", value: "https://hushwork.in/app/runs?token=secret" }],
    entries: [{ type: "exception", data: { values: [{ type: "TypeError", value: "boom", stacktrace: { frames: [
      { filename: "node_modules/react/index.js", function: "render", inApp: false },
      { filename: "app/runs/page.js", function: "RunsList", lineNo: 41, inApp: true, context: [[41, "const key = 'secret'"]] },
      { filename: "lib/runs.js", function: "rows", lineNo: 9, inApp: true },
    ] } }] } }],
  });
  assert.deepEqual(event.frames.map((f) => f.file), ["lib/runs.js", "app/runs/page.js"]);
  assert.equal(event.release, "c01c09a");
  assert.equal(event.url, "https://hushwork.in/app/runs");
  assert.ok(!JSON.stringify(event).includes("secret"));
});

test("listSentryIssues asks the organizations, then each one's region, with the key as a Bearer header", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, auth: options.headers.Authorization });
    if (url.endsWith("/api/0/organizations/")) return answer([{ slug: "acme", name: "Acme", links: { regionUrl: "https://us.sentry.io" } }]);
    return answer([issue(), issue({ id: "102", count: 3 })]);
  };
  const got = await listSentryIssues({ key: "sntrys_k", fetchImpl });
  assert.equal(got.ok, true);
  assert.equal(got.issues.length, 2);
  assert.match(calls[1].url, /^https:\/\/us\.sentry\.io\/api\/0\/organizations\/acme\/issues\/\?query=is%3Aunresolved&statsPeriod=24h&sort=freq/);
  assert.ok(calls.every((one) => one.auth === "Bearer sntrys_k"));
  const refused = await listSentryIssues({ key: "x", fetchImpl: async () => answer({}, 401) });
  assert.match(refused.error, /refused the key/);
});

test("loadSentryIssue checks the ids before asking anything", async () => {
  let asked = 0;
  const fetchImpl = async () => { asked += 1; return answer([]); };
  assert.equal((await loadSentryIssue({ key: "k", org: "../x", id: "1", fetchImpl })).ok, false);
  assert.equal((await loadSentryIssue({ key: "k", org: "acme", id: "1/../2", fetchImpl })).ok, false);
  assert.equal(asked, 0);
  const ok = await loadSentryIssue({ key: "k", org: "acme", id: "101", fetchImpl: async (url) => answer(url.endsWith("/organizations/") ? [{ slug: "acme", links: { regionUrl: "https://us.sentry.io" } }] : url.includes("/events/latest/") ? { entries: [] } : issue()) });
  assert.equal(ok.ok, true);
  assert.equal(ok.issue.kind, "TypeError");
});

test("the AI gets plain facts, and a suspect commit that was not listed is dropped", async () => {
  resetCoolOff();
  const [one] = parseIssues([issue()], "acme");
  const facts = errorFacts({ issue: one, event: { frames: [{ file: "app/runs/page.js", line: 41, fn: "RunsList" }], release: "c01c09a", environment: "production", browser: "", url: "" }, commits: [{ repo: "acme/app", sha: "abcdef1234567890abcdef1234567890abcdef12", message: "Runs list: new filters" }] });
  assert.match(facts, /app\/runs\/page\.js:41 in RunsList/);
  assert.match(facts, /acme\/app abcdef1 Runs list/);
  let sent = null;
  const fetchImpl = async (_url, options) => { sent = JSON.parse(options.body); return answer({ choices: [{ message: { content: JSON.stringify({ cause: "The list is undefined before the filters load.", confidence: "medium", suspect: "abcdef1", suspectWhy: "It changed the runs list.", steps: ["Default runs to []"], issueTitle: "Runs page crashes before filters load" }) } }] }); };
  const got = await explainError({ facts, shas: ["abcdef1"], groqKey: "g", fetchImpl });
  assert.equal(got.ok, true);
  assert.equal(got.suspect, "abcdef1");
  assert.match(sent.messages[1].content, /^<error>/);
  resetCoolOff();
  const made = await explainError({ facts, shas: ["1234567"], groqKey: "g", fetchImpl });
  assert.equal(made.suspect, "");
  const body = issueBody({ issue: one, event: null, explained: { ...got, suspect: "acme/app@abcdef1" } });
  assert.match(body, /Likely commit/);
  assert.match(body, /https:\/\/acme\.sentry\.io\/issues\/101\//);
});
