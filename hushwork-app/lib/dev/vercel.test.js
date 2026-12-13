// Run with: npm test   (or: node --test lib/dev/vercel.test.js)
import test from "node:test";
import assert from "node:assert/strict";
import { changelogFacts, checkPages, checkPaths, hostOk, listVercelProjects, loadBuildLog, loadVercelProject, parseBuildLog, parseDeployments, parseDomains } from "./vercel.js";
import { SERVICES } from "./keys.js";
import { explainBuild, writeChangelog } from "../ai/dev.js";
import { resetCoolOff } from "../ai/groq.js";

const answer = (body, status = 200, headers = {}) => ({ ok: status < 400, status, json: async () => body, headers: { get: (name) => headers[name.toLowerCase()] ?? null } });
const deploy = (over = {}) => ({ uid: "dpl_abc123", url: "hushwork-git-main.vercel.app", state: "READY", target: "production", created: 1765612800000, buildingAt: 1765612810000, ready: 1765612880000, meta: { githubCommitSha: "a".repeat(40), githubCommitMessage: "Errors tab\n\nlong body", githubCommitRef: "main", githubCommitAuthorLogin: "arjun", githubOrg: "acme", githubRepo: "app" }, inspectorUrl: "https://vercel.com/acme/app/dpl_abc123", ...over });

test("the Vercel key is used in phase 4 and only reads", () => {
  const vercel = SERVICES.find((one) => one.id === "vercel");
  assert.equal(vercel.ready, true);
  assert.match(vercel.help, /only reads/);
});

test("deployments are read with their state, build time and commit, odd values dropped", () => {
  const [one, two, three] = parseDeployments({ deployments: [deploy(), deploy({ uid: "dpl_x2", state: "weird", target: null, url: "bad host!", inspectorUrl: "https://evil.example/x" }), { uid: "../x" }] });
  assert.equal(one.state, "READY");
  assert.equal(one.production, true);
  assert.equal(one.seconds, 70);
  assert.equal(one.message, "Errors tab");
  assert.equal(one.repo, "acme/app");
  assert.equal(two.state, "QUEUED");
  assert.equal(two.url, "");
  assert.equal(two.inspect, "");
  assert.equal(three, undefined);
});

test("only verified, non-redirect domains of the project count", () => {
  assert.deepEqual(parseDomains({ domains: [{ name: "Hushwork.in", verified: true }, { name: "www.hushwork.in", redirect: "hushwork.in" }, { name: "x.com", verified: false }, { name: "localhost" }] }), ["hushwork.in"]);
  assert.equal(hostOk("169.254.169.254"), false);
  assert.equal(hostOk("a.vercel.app"), true);
});

test("page paths are plain paths, at most 6", () => {
  assert.deepEqual(checkPaths("/ pricing /agents").value, ["/", "/pricing", "/agents"]);
  assert.deepEqual(checkPaths("").value, ["/"]);
  assert.match(checkPaths("/../etc").error, /not a page path/);
  assert.match(checkPaths("//evil.com").error, /not a page path/);
  assert.match(checkPaths("https://evil.com").error, /not a page path/);
  assert.match(checkPaths("/a /b /c /d /e /f /g").error, /at most 6/);
});

test("checkPages opens only the project's hosts and never follows a redirect elsewhere", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.endsWith("/old")) return answer(null, 301, { location: "/new" });
    if (url.endsWith("/away")) return answer(null, 302, { location: "https://evil.example/" });
    if (url.endsWith("/missing")) return answer(null, 404);
    return answer(null, 200);
  };
  assert.equal((await checkPages({ host: "evil.example", allowed: ["hushwork.in"], paths: ["/"], fetchImpl })).ok, false);
  assert.equal(calls.length, 0);
  const got = await checkPages({ host: "hushwork.in", allowed: ["hushwork.in"], paths: ["/", "/old", "/away", "/missing"], fetchImpl });
  assert.deepEqual(got.results.map((one) => [one.path, one.status, one.ok]), [["/", 200, true], ["/old", 200, true], ["/away", 302, false], ["/missing", 404, false]]);
  assert.ok(calls.every((url) => url.startsWith("https://hushwork.in/")));
  assert.ok(calls.includes("https://hushwork.in/new"));
});

test("projects come from the personal account and each team, with the key as a Bearer header", async () => {
  const seen = [];
  const fetchImpl = async (url, options) => {
    seen.push([url, options.headers.Authorization]);
    if (url.includes("/v2/teams")) return answer({ teams: [{ id: "team_abc1", name: "Acme" }] });
    return answer({ projects: [{ id: url.includes("team_abc1") ? "prj_team1" : "prj_mine1", name: "app", link: { type: "github", org: "acme", repo: "app" } }] });
  };
  const got = await listVercelProjects({ key: "vk", fetchImpl });
  assert.deepEqual(got.projects.map((one) => [one.id, one.teamId, one.repo]), [["prj_mine1", "", "acme/app"], ["prj_team1", "team_abc1", "acme/app"]]);
  assert.ok(seen.every(([url, auth]) => url.startsWith("https://api.vercel.com/") && auth === "Bearer vk"));
  assert.match((await listVercelProjects({ key: "x", fetchImpl: async () => answer({}, 401) })).error, /refused the key/);
});

test("ids are checked before Vercel is asked", async () => {
  let asked = 0;
  const fetchImpl = async () => { asked += 1; return answer({}); };
  assert.equal((await loadVercelProject({ key: "k", projectId: "../x", fetchImpl })).ok, false);
  assert.equal((await loadBuildLog({ key: "k", deploymentId: "a/b", fetchImpl })).ok, false);
  assert.equal(asked, 0);
});

test("the build log keeps the lines around the first error", () => {
  const events = [...Array.from({ length: 20 }, (_, i) => ({ type: "stdout", payload: { text: `step ${i}` } })), { type: "stderr", payload: { text: "Error: Module not found: three/addons" } }, { type: "stdout", payload: { text: "Command exited with 1" } }];
  const lines = parseBuildLog(events);
  assert.equal(lines[0], "step 12");
  assert.ok(lines.includes("Error: Module not found: three/addons"));
});

test("the AI explains a build and writes a changelog from the facts only", async () => {
  resetCoolOff();
  let sent = null;
  const reply = (content) => async (_url, options) => { sent = JSON.parse(options.body); return answer({ choices: [{ message: { content: JSON.stringify(content) } }] }); };
  const build = await explainBuild({ lines: ["Error: Module not found"], commit: "aaaaaaa Upgrade three", groqKey: "g", fetchImpl: reply({ cause: "A module is missing.", fix: ["Install it"], headline: "Missing module" }) });
  assert.equal(build.ok, true);
  assert.match(sent.messages[1].content, /^<build>/);
  resetCoolOff();
  const facts = changelogFacts({ deploy: { repo: "acme/app", created: "2026-12-13T10:00:00Z", sha: "a".repeat(40), message: "x" }, previous: { created: "2026-12-12T10:00:00Z" }, commits: [{ sha: "b".repeat(40), author: "arjun", message: "Errors tab" }] });
  assert.match(facts, /bbbbbbb arjun: Errors tab/);
  const notes = await writeChangelog({ facts, groqKey: "g", fetchImpl: reply({ changelog: "- New Errors tab", title: "Errors tab" }) });
  assert.equal(notes.changelog, "- New Errors tab");
});
