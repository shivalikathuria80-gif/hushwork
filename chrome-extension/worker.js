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
const LIMITS = { steps: 60, history: 30, chatWaitMs: 15 * 60_000 };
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

// Waits until a tab can be read: its HTML is in and it has stopped changing for a moment. It does NOT wait for Chrome's "complete",
// because on many real sites (flights, shops, news) some picture, advert or tracker never finishes, and the tab stays "loading" for ever
// although the page is there. `navigating`: the last step may have opened another page, so first give Chrome a moment to start it.
async function ready(tabId, { navigating = false, max = 9000 } = {}) {
  const end = Date.now() + max;
  if (navigating) {
    const before = await chrome.tabs.get(tabId).catch(() => null);
    for (let i = 0; i < 6; i += 1) { // up to 0.6 s for the new page to start
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab) return false;
      if (tab.status === "loading" || tab.url !== before?.url) break;
      await pause(100);
    }
  }
  while (Date.now() < end) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return false;
    if (!originOf(tab.url ?? tab.pendingUrl ?? "")) { await pause(150); if (tab.status === "complete") return true; continue; }
    try {
      // executeScript (inside toPage) waits for the document itself, not for every picture; then page.js waits for a quiet moment.
      await toPage(tabId, { hw: "settle", max: Math.min(2500, Math.max(300, end - Date.now())), quiet: 350 });
      return true;
    } catch {
      await pause(200); // between two pages: try again
    }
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
async function showFrame(tabId, on, label = "", paused = false) {
  try { await toPage(tabId, { hw: "frame", on, label, paused }); } catch { /* the page cannot be reached (closed, or not allowed) */ }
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
  const { next: _chain, ...one } = action;
  run.steps.push({ action: one, result, say: action.say || "", at: Date.now() });
  publish();
}
// What the AI found on the way (a price, an address, a date), kept for the whole task, so it can compare across pages and tabs.
function keepNotes(action) {
  const words = String(action.notes ?? "").trim();
  if (!words) return;
  run.notes.push(words.slice(0, 400));
  while (run.notes.join("\n").length > 3500) run.notes.shift();
}

async function doStep(action) {
  const tabId = run.tabId;
  switch (action.action) {
    case "go":
      await chrome.tabs.update(tabId, { url: action.url });
      await ready(tabId, { navigating: true });
      return { ok: true, result: "opened" };
    case "new_tab": {
      const tab = await chrome.tabs.create({ url: action.url || "about:blank", windowId: run.windowId, active: run.from === "panel", openerTabId: tabId });
      await showFrame(tabId, false);
      run.opened.push(tab.id);
      run.tabId = tab.id;
      await ready(tab.id, { navigating: true });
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
    case "close_tab": {
      // Only tabs Hushwork opened for this task, never one of the person's own.
      if (!run.opened.includes(tabId)) return { ok: false, result: "Hushwork only closes tabs it opened itself" };
      const back = (await chrome.tabs.get(tabId).catch(() => null))?.openerTabId;
      run.opened = run.opened.filter((id) => id !== tabId);
      const next = [back, ...run.opened.slice().reverse(), run.firstTab].find(Boolean);
      run.tabId = next;
      await chrome.tabs.remove(tabId).catch(() => {});
      if (run.from === "panel" && next) await chrome.tabs.update(next, { active: true }).catch(() => {});
      return { ok: true, result: "closed that tab" };
    }
    case "back": {
      // Chrome can fold entries together on pages that never finish loading, so check where back landed and fix it.
      const trail = run.trail[tabId] ?? [];
      const want = trail.length > 1 ? trail[trail.length - 2] : null;
      await chrome.tabs.goBack(tabId).catch(() => {});
      await ready(tabId, { navigating: true });
      const now = await chrome.tabs.get(tabId).catch(() => null);
      if (want && now && now.url !== want && /^https?:/.test(want)) {
        await chrome.tabs.update(tabId, { url: want }).catch(() => {});
        await ready(tabId, { navigating: true });
      }
      if (want) trail.splice(-1, 1);
      return { ok: true, result: "went back" };
    }
    case "wait":
      await pause(action.seconds * 1000);
      await ready(tabId, { max: 4000 });
      return { ok: true, result: "waited" };
    default: {
      const before = (await chrome.tabs.get(tabId).catch(() => null))?.url;
      const done = await toPage(tabId, { hw: "act", step: action });
      // A click or Enter may open another page: if it did, wait for that one; otherwise only for the page to settle.
      await pause(150);
      const now = await chrome.tabs.get(tabId).catch(() => null);
      await ready(tabId, { navigating: now?.status === "loading" || now?.url !== before, max: 7000 });
      return done ?? { ok: false, result: "the page did not answer" };
    }
  }
}

// The person clicked or typed in the tab: stop at once and hand the page over until they press Resume.
async function handOver(mine) {
  run.touched = false;
  await showFrame(run.tabId, true, "", true);
  const said = await waitForPerson("paused", { pauseWhy: "You took over the page, so Hushwork paused. Press Resume when you want it to carry on: it will look at the page again first.", tookOver: true });
  if (run !== mine || said?.type === "stop") return false;
  run.note = "The person took over the page for a while and then pressed Resume. The page may have changed: read it again and carry on with the task from where it is now.";
  set({ pauseWhy: null, tookOver: false });
  return true;
}

async function loop() {
  const mine = run;
  stayAwake(true);
  try {
    while (run === mine && !TERMINAL.has(run.status)) {
      if (run.touched && !(await handOver(mine))) break;
      if (run.steps.length >= LIMITS.steps) { set({ status: "failed", error: `That took ${LIMITS.steps} steps, so Hushwork stopped. Try a smaller task, or split it in two.` }); break; }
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
        await ready(run.tabId, { max: 6000 });
        try { page = await toPage(run.tabId, { hw: "read" }); } catch { page.text = ""; }
        // Still nothing to work with: one more short wait and read (a page that draws itself with scripts).
        if (!page.elements?.length && !page.text) { await ready(run.tabId, { max: 2500 }); try { page = await toPage(run.tabId, { hw: "read" }); } catch { /* read as it is */ } }
        await showFrame(run.tabId, true, run.steps.at(-1)?.say?.slice(0, 60) ?? "");
      }
      if (run !== mine || TERMINAL.has(run.status)) break;
      // The pages this task has seen in its tab, so "back" returns to the last one even when Chrome folded history entries together.
      const trail = (run.trail[run.tabId] ??= []);
      if (page.url && trail.at(-1) !== page.url) { trail.push(page.url); if (trail.length > 30) trail.shift(); }
      if (run.touched) continue;

      set({ status: "thinking" });
      const reply = await callServer("/api/browser", {
        task: run.task,
        history: run.steps.map((step) => ({ action: step.action, result: step.result })),
        page: { ...page, tabs: await openTabs(run.windowId) },
        notes: run.notes,
        note: run.note || "",
      });
      if (run !== mine || TERMINAL.has(run.status)) break;
      if (run.touched) continue; // the person took over while the AI was thinking: that step is dropped
      run.note = "";
      if (reply.error) { set({ status: "failed", error: reply.error, why: reply.why }); break; }
      const action = reply.action;
      keepNotes(action);
      const ask = stricter(reply.ask ?? null, localCheck(action, page.elements));

      if (action.action === "done") { record(action, "finished"); set({ status: "done", result: action.text }); break; }
      if (action.action === "ask") {
        record(action, "asked the person");
        const said = await waitForPerson("question", { question: action.text });
        if (run !== mine || said?.type === "stop") break;
        run.note = `The person answered: ${String(said?.text ?? "").slice(0, 400)}`;
        set({ question: null });
        continue;
      }
      if (ask === "blocked") {
        record({ ...action, text: action.text ? "(hidden)" : undefined }, "not done: Hushwork never types passwords, card numbers or keys");
        const said = await waitForPerson("paused", { pauseWhy: "This step needs a password, card number or key, and Hushwork never types those. Type it on the page yourself, then press Resume." });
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

      // Safe follow-on steps on the same page (filling several fields), done one after another without another round trip.
      const startUrl = page.url;
      for (const more of Array.isArray(action.next) ? action.next : []) {
        if (run !== mine || run.touched || TERMINAL.has(run.status) || !done.ok) break;
        const here = await chrome.tabs.get(run.tabId).catch(() => null);
        if (!here || here.url !== startUrl || localCheck(more, page.elements)) break; // another page, or a step that needs a yes: the AI looks again
        const went = await doStep(more).catch((problem) => ({ ok: false, result: `failed: ${String(problem?.message ?? problem).slice(0, 100)}` }));
        record(more, went.result);
        if (!went.ok) break;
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
  run = { id: crypto.randomUUID(), task: words, from, tabId: tab.id, windowId: tab.windowId, status: "reading", steps: [], notes: [], opened: [], trail: {}, firstTab: tab.id, touched: false, ask: null, question: null, site: null, note: "", result: "", error: "", tab: null, startedAt: Date.now() };
  publish();
  loop();
  return { ok: true, id: run.id };
}

// Resume after a pause. If the loop has not reached its pause yet (the person pressed Resume very quickly), it simply carries on.
function resume() {
  if (wake) { answer({ type: "continue" }); return; }
  if (run?.touched) {
    run.touched = false;
    run.note = "The person took over the page for a moment and then pressed Resume. Read the page again and carry on.";
    set({ status: "reading", pauseWhy: null, tookOver: false });
  }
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
    case "continue": if (run && ["paused", "site"].includes(run.status) && message.runId === run.id) resume(); return;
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
  if (message?.hw === "resume_from_page" && run.status === "paused") resume();
  if (message?.hw === "touched" && ["reading", "thinking", "acting"].includes(run.status)) {
    // Shown at once; the loop stops at its next check (it never starts a new step while this is set).
    run.touched = true;
    set({ status: "paused", pauseWhy: "You took over the page, so Hushwork paused. Press Resume when you want it to carry on: it will look at the page again first.", tookOver: true });
    showFrame(run.tabId, true, "", true);
  }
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
