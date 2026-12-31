// Hushwork for Chrome: the runner. One task at a time, one small step at a time:
//   read the tab (page.js) -> ask Hushwork for ONE step (POST /api/browser) -> check it again here (safety.js) -> wait for the person's yes
//   when it sends, buys, posts, submits or deletes -> do it -> read again ...
// Two kinds of screens watch and steer a task over a port, and both see the same state: the side panel (panel.js), and the Hushwork chat
// in a hushwork.in tab (hushwork-app/lib/chat/chrome.js), which lets the agent and custom bots hand a job to Chrome.
//
// What it never does: type into password or payment fields, act on a site the person has not allowed, keep anything after the task, or
// follow instructions it reads on a page (the server's prompt says so, and a page's words only ever reach the AI as quoted data).
import { localCheck, stricter } from "./safety.js";

const DEFAULT_SERVER = "https://hushwork.in";
const LIMITS = { steps: 40, history: 30, chatWaitMs: 15 * 60_000 };
const TERMINAL = new Set(["done", "failed", "stopped"]);
const ports = new Set();
const chatPorts = new WeakSet(); // ports from the Hushwork chat page
let run = null; // { id, task, from, tabId, windowId, status, steps, ask, question, site, note, result, error, tab }
let wake = null; // resolves the current wait (an answer, a reply, a site allowed, continue, stop)
let keepAlive = null;

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// ---- state, shown to every open screen -------------------------------------------------------------------------------------------------
const view = () => (run ? { ...run, steps: run.steps.slice(-LIMITS.history) } : null);
function publish() {
  const message = { type: "state", run: view() };
  for (const port of ports) { try { port.postMessage(message); } catch { ports.delete(port); } }
  chrome.storage.session.set({ run: view() }).catch(() => {});
  const badge = !run || TERMINAL.has(run.status) ? "" : ["waiting", "site", "question", "paused"].includes(run.status) ? "!" : "•";
  chrome.action.setBadgeText({ text: badge }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ color: badge === "!" ? "#b45309" : "#7c3aed" }).catch(() => {});
}
function set(changes) {
  if (!run) return;
  Object.assign(run, changes);
  publish();
}
// While a task is open the worker must not be put to sleep by Chrome (it would forget the task): a tiny call every 20 seconds keeps it awake.
function stayAwake(on) {
  clearInterval(keepAlive);
  keepAlive = on ? setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20_000) : null;
}

// Waits for the person (or for stop). Resolves with what they sent.
function waitForPerson(status, extra = {}) {
  set({ status, ...extra });
  return new Promise((resolve) => { wake = resolve; });
}
function answer(message) {
  if (!wake) return;
  const resolve = wake;
  wake = null;
  resolve(message);
}

// ---- settings ----------------------------------------------------------------------------------------------------------------------
async function settings() {
  const saved = await chrome.storage.local.get(["server", "token"]);
  return { server: String(saved.server || DEFAULT_SERVER).replace(/\/+$/, ""), token: String(saved.token || "") };
}
async function callServer(path, body) {
  const { server, token } = await settings();
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${server}${path}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined, credentials: "include", cache: "no-store" });
  } catch {
    return { error: `Hushwork could not be reached at ${server}. Check your connection.`, why: "network" };
  }
  let data = {};
  try { data = await response.json(); } catch { /* not JSON */ }
  if (!response.ok) return { error: data.error || `Hushwork answered ${response.status}.`, why: data.why || "server" };
  return data;
}

// ---- the tab ------------------------------------------------------------------------------------------------------------------------
const originOf = (url) => { try { const u = new URL(url); return ["http:", "https:"].includes(u.protocol) ? u.origin : ""; } catch { return ""; } };
const hasSite = (origin) => chrome.permissions.contains({ origins: [`${origin}/*`] });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function loaded(tabId, ms = 12_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return false;
    if (tab.status === "complete") return true;
    await pause(250);
  }
  return true;
}
async function inject(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["page.js"] });
}
async function toPage(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    await inject(tabId);
    return chrome.tabs.sendMessage(tabId, message);
  }
}
async function showFrame(tabId, on, label = "") {
  try { await toPage(tabId, { hw: "frame", on, label }); } catch { /* the page cannot be reached (closed, or not allowed) */ }
}
async function openTabs(windowId) {
  const tabs = await chrome.tabs.query({ windowId }).catch(() => []);
  return tabs.slice(0, 12).map((tab) => ({ id: tab.id, title: tab.title ?? "(Hushwork may not read this tab)", url: tab.url ?? "", active: tab.id === run?.tabId }));
}
async function describeTab(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  return tab ? { title: tab.title || "", url: tab.url || "", favicon: tab.favIconUrl || "" } : null;
}

// ---- one step at a time --------------------------------------------------------------------------------------------------------------
function record(action, result) {
  run.steps.push({ action, result, say: action.say || "", at: Date.now() });
  publish();
}

async function doStep(action) {
  const tabId = run.tabId;
  switch (action.action) {
    case "go":
      await chrome.tabs.update(tabId, { url: action.url });
      await pause(400);
      await loaded(tabId);
      return { ok: true, result: "opened" };
    case "new_tab": {
      const tab = await chrome.tabs.create({ url: action.url || "about:blank", windowId: run.windowId, active: run.from === "panel", openerTabId: tabId });
      run.tabId = tab.id;
      await pause(400);
      await loaded(tab.id);
      return { ok: true, result: "opened in a new tab" };
    }
    case "switch_tab": {
      const tab = await chrome.tabs.get(action.tab).catch(() => null);
      if (!tab || tab.windowId !== run.windowId) return { ok: false, result: "there is no such tab in this window" };
      await showFrame(tabId, false);
      run.tabId = tab.id;
      if (run.from === "panel") await chrome.tabs.update(tab.id, { active: true });
      return { ok: true, result: "moved to that tab" };
    }
    case "back":
      await chrome.tabs.goBack(tabId).catch(() => {});
      await pause(400);
      await loaded(tabId);
      return { ok: true, result: "went back" };
    case "wait":
      await pause(action.seconds * 1000);
      return { ok: true, result: "waited" };
    default: {
      const done = await toPage(tabId, { hw: "act", step: action });
      await pause(500);
      await loaded(tabId, 8000);
      return done ?? { ok: false, result: "the page did not answer" };
    }
  }
}

async function loop() {
  const mine = run;
  stayAwake(true);
  try {
    while (run === mine && !TERMINAL.has(run.status)) {
      if (run.steps.length >= LIMITS.steps) { set({ status: "failed", error: `That took ${LIMITS.steps} steps, so Hushwork stopped. Try a smaller task.` }); break; }
      const tab = await chrome.tabs.get(run.tabId).catch(() => null);
      if (!tab) { set({ status: "failed", error: "The tab Hushwork was working in was closed." }); break; }
      set({ tab: await describeTab(run.tabId) });

      // A site the person has not allowed yet: ask (the panel has the Allow button; Chrome only lets a click there grant it).
      const origin = originOf(tab.url ?? "");
      if (origin && !(await hasSite(origin))) {
        const reply = await waitForPerson("site", { site: origin });
        if (run !== mine || reply?.type === "stop") break;
        set({ site: null });
        continue;
      }

      set({ status: "reading" });
      let page = { url: tab.url || "about:blank", title: tab.title || "", elements: [], text: "" };
      if (origin) {
        await loaded(run.tabId);
        try { page = await toPage(run.tabId, { hw: "read" }); } catch { page.text = ""; }
        await showFrame(run.tabId, true, run.steps.at(-1)?.say?.slice(0, 60) ?? "");
      }
      if (run !== mine || TERMINAL.has(run.status)) break;

      set({ status: "thinking" });
      const reply = await callServer("/api/browser", {
        task: run.task,
        history: run.steps.map((step) => ({ action: step.action, result: step.result })),
        page: { ...page, tabs: await openTabs(run.windowId) },
        note: run.note || "",
      });
      if (run !== mine || TERMINAL.has(run.status)) break;
      run.note = "";
      if (reply.error) { set({ status: "failed", error: reply.error, why: reply.why }); break; }
      const action = reply.action;
      const ask = stricter(reply.ask ?? null, localCheck(action, page.elements));

      if (action.action === "done") { record(action, "finished"); set({ status: "done", result: action.text }); break; }
      if (action.action === "ask") {
        record(action, "asked the person");
        const said = await waitForPerson("question", { question: action.text });
        if (run !== mine || said?.type === "stop") break;
        run.note = String(said?.text ?? "").slice(0, 400);
        set({ question: null });
        continue;
      }
      if (ask === "blocked") {
        record({ ...action, text: action.text ? "(hidden)" : undefined }, "not done: Hushwork never types passwords, card numbers or keys");
        const said = await waitForPerson("paused", { pauseWhy: "This step needs a password, card number or key, and Hushwork never types those. Type it on the page yourself, then press Continue." });
        if (run !== mine || said?.type === "stop") break;
        run.note = "The person typed the secret part themselves. Read the page again and go on.";
        set({ pauseWhy: null });
        continue;
      }
      if (ask) {
        const said = await waitForPerson("waiting", { ask: { why: ask, say: action.say || "", action } });
        if (run !== mine || said?.type === "stop") break;
        set({ ask: null });
        if (!said?.yes) { record(action, "the person said no: do not try this again another way; ask or finish"); continue; }
      }

      set({ status: "acting" });
      const done = await doStep(action).catch((problem) => ({ ok: false, result: `failed: ${String(problem?.message ?? problem).slice(0, 100)}` }));
      if (run !== mine) break;
      record(action, done.result);

      // The person used the page during that step: hand it over to them until they press Continue.
      if (run.touched) {
        run.touched = false;
        const said = await waitForPerson("paused", { pauseWhy: "You used the page, so Hushwork paused to stay out of your way. Press Continue when you want it to go on." });
        if (run !== mine || said?.type === "stop") break;
        run.note = "The person used the page themselves while Hushwork was paused. Read it again before going on.";
        set({ pauseWhy: null });
      }
    }
  } finally {
    if (run === mine) {
      if (!TERMINAL.has(run.status)) set({ status: "stopped" });
      await showFrame(mine.tabId, false);
      stayAwake(false);
    }
  }
}

async function start({ task, from, tabId, windowId, url }) {
  if (run && !TERMINAL.has(run.status)) return { error: "Hushwork is already working on a task in Chrome. Stop it first, or wait for it to finish.", why: "busy" };
  const words = String(task ?? "").trim().slice(0, 600);
  if (!words) return { error: "Write what you want done first.", why: "empty" };
  let tab;
  if (from === "chat") {
    // A job from the Hushwork chat gets its own tab beside the chat, so the chat stays where it is.
    const start = url && /^https?:\/\//i.test(url) ? url : "about:blank";
    tab = await chrome.tabs.create({ url: start, windowId, active: false, openerTabId: tabId });
  } else {
    tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return { error: "There is no tab to work in.", why: "no_tab" };
    if (url && /^https?:\/\//i.test(url)) await chrome.tabs.update(tab.id, { url });
  }
  run = { id: crypto.randomUUID(), task: words, from, tabId: tab.id, windowId: tab.windowId, status: "reading", steps: [], ask: null, question: null, site: null, note: "", result: "", error: "", tab: null, startedAt: Date.now() };
  publish();
  loop();
  return { ok: true, id: run.id };
}

function stop() {
  if (!run || TERMINAL.has(run.status)) return;
  set({ status: "stopped", ask: null, question: null, site: null, pauseWhy: null });
  answer({ type: "stop" });
}

// ---- messages from the screens ---------------------------------------------------------------------------------------------------------
async function handle(message, port) {
  switch (message?.type) {
    case "hello": port.postMessage({ type: "hello", version: chrome.runtime.getManifest().version }); port.postMessage({ type: "state", run: view() }); return;
    case "start": port.postMessage({ type: "started", ...(await start({ ...message, from: chatPorts.has(port) ? "chat" : "panel", windowId: message.windowId ?? port.sender?.tab?.windowId, tabId: message.tabId ?? port.sender?.tab?.id })) }); return;
    case "answer": if (run?.status === "waiting" && message.runId === run.id) answer({ yes: message.yes === true }); return;
    case "reply": if (run?.status === "question" && message.runId === run.id) answer({ text: String(message.text ?? "") }); return;
    case "continue": if (run && ["paused", "site"].includes(run.status) && message.runId === run.id) answer({ type: "continue" }); return;
    case "stop": stop(); return;
    case "show": if (run) { await chrome.tabs.update(run.tabId, { active: true }).catch(() => {}); await chrome.windows.update(run.windowId, { focused: true }).catch(() => {}); } return;
    case "clear": if (run && TERMINAL.has(run.status)) { run = null; publish(); } return;
    default:
  }
}
function attach(port) {
  ports.add(port);
  port.onMessage.addListener((message) => { handle(message, port).catch(() => {}); });
  port.onDisconnect.addListener(() => ports.delete(port));
  port.postMessage({ type: "state", run: view() });
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.sender?.id !== chrome.runtime.id || port.name !== "panel") return port.disconnect();
  attach(port);
});
// The Hushwork chat (only the addresses in manifest.json "externally_connectable" can even try).
chrome.runtime.onConnectExternal.addListener((port) => {
  const origin = port.sender?.origin ?? "";
  if (!["https://hushwork.in", "https://hushwork-six.vercel.app", "http://localhost:3100"].includes(origin)) return port.disconnect();
  chatPorts.add(port);
  attach(port);
});

// From page.js: the frame's Stop button (a real click), and "the person used the page".
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || !run || sender.tab?.id !== run.tabId) return;
  if (message?.hw === "stop_from_page") stop();
  if (message?.hw === "touched" && ["reading", "thinking", "acting"].includes(run.status)) run.touched = true;
});

// If Chrome restarted this worker in the middle of a task, the task cannot go on: say so instead of pretending.
chrome.storage.session.get("run").then(({ run: old }) => {
  if (!run && old && !TERMINAL.has(old.status)) {
    run = { ...old, status: "stopped", error: "Chrome restarted the Hushwork helper, so the task stopped. Start it again." };
    publish();
    showFrame(old.tabId, false);
  }
}).catch(() => {});
chrome.tabs.onRemoved.addListener((tabId) => { if (run?.tabId === tabId && !TERMINAL.has(run.status)) { set({ status: "failed", error: "The tab Hushwork was working in was closed." }); answer({ type: "stop" }); } });
