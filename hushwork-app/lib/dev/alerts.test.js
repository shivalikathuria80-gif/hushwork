// Run with: npm test   (or: node --test lib/dev/alerts.test.js)
import test from "node:test";
import assert from "node:assert/strict";
import { addRecent, alertMessage, diffDeploys, diffSentry, pageAlert } from "./alerts.js";

const issue = (id, kind, count) => ({ id, kind, count, title: `${kind}: boom ${id}`, link: `https://acme.sentry.io/issues/${id}/` });
const deploy = (id, state, production = true, mins = 5) => ({ id, state, production, created: new Date(Date.now() - mins * 60000).toISOString(), message: `commit ${id}`, branch: "main", inspect: "", url: `${id}.vercel.app` });

test("the first look only takes note: no alerts at all", () => {
  assert.deepEqual(diffSentry(undefined, [issue("1", "TypeError", 900)]).alerts, []);
  assert.deepEqual(diffDeploys(undefined, [deploy("a", "ERROR")]).alerts, []);
  assert.equal(diffDeploys(undefined, [deploy("a", "READY")]).checkLive, null);
});

test("Sentry: a new kind of error and a spike alert once; small growth does not", () => {
  const first = diffSentry(undefined, [issue("1", "TypeError", 100), issue("2", "RangeError", 10)]).seen;
  const next = diffSentry(first, [issue("1", "TypeError", 260), issue("2", "RangeError", 40), issue("3", "ChunkLoadError", 1), issue("4", "ChunkLoadError", 2)]);
  assert.deepEqual(next.alerts.map((a) => a.kind), ["error_spike", "error_new"]);
  assert.match(next.alerts[1].title, /ChunkLoadError/);
  assert.deepEqual(diffSentry(next.seen, [issue("3", "ChunkLoadError", 5)]).alerts, []);
});

test("Vercel: a build that just failed alerts once; a new live production deploy asks for a page check", () => {
  const first = diffDeploys(undefined, [deploy("a", "READY"), deploy("b", "BUILDING")]).seen;
  const next = diffDeploys(first, [deploy("c", "ERROR", false), deploy("b", "READY"), deploy("a", "READY"), deploy("old", "ERROR", true, 3000)]);
  assert.deepEqual(next.alerts.map((a) => a.title), ["Preview build failed"]);
  assert.equal(next.checkLive.id, "b");
  const again = diffDeploys(next.seen, [deploy("c", "ERROR", false), deploy("b", "READY")]);
  assert.deepEqual(again.alerts, []);
  assert.equal(again.checkLive, null);
});

test("pages that stop loading make one alert; the message points at the panel tab", () => {
  assert.equal(pageAlert({ host: "hushwork.in", results: [{ path: "/", ok: true, status: 200 }] }, deploy("b", "READY")), null);
  const alert = pageAlert({ host: "hushwork.in", results: [{ path: "/", ok: true, status: 200 }, { path: "/pricing", ok: false, status: 500, note: "Server error" }] }, deploy("b", "READY"));
  assert.match(alert.title, /1 page not loading/);
  assert.equal(alert.link, "https://hushwork.in/pricing");
  const message = alertMessage([alert, alert], "https://hushwork.in/");
  assert.equal(message.url, "https://hushwork.in/app/dev?tab=deploys");
  assert.match(message.body, /and 1 more/);
  assert.equal(addRecent(Array.from({ length: 30 }, () => ({})), [alert]).length, 20);
});
