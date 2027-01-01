// Hushwork for Chrome: the side panel. It shows the task, every step, and the cards where the person decides (allow a step, allow a site,
// answer a question, continue after a pause). The runner is worker.js; this page only shows its state and sends the person's choices.
// Text from the AI and from web pages is always put on screen as plain text (textContent), never as HTML.
const $ = (id) => document.getElementById(id);
const DEFAULT_SERVER = "https://hushwork.in";
const ALL_SITES = ["https://*/*", "http://*/*"];
let port = null;
let run = null;
let here = null; // the active tab in this window: { id, windowId, url, title, favIconUrl }
let signedIn = null;

// ---- the runner ------------------------------------------------------------------------------------------------------------------------
function connect() {
  port = chrome.runtime.connect({ name: "panel" });
  port.onMessage.addListener((message) => {
    if (message.type === "state") { run = message.run; render(); }
    if (message.type === "started" && message.error) showComposeError(message.error);
  });
  port.onDisconnect.addListener(() => setTimeout(connect, 300)); // the worker restarted: join it again
  port.postMessage({ type: "hello" });
}
const send = (message) => port?.postMessage(message);

// ---- the tab the person is looking at -------------------------------------------------------------------------------------------------
// panel.html?tab=<id> opens the panel for one particular tab (used when the panel is opened as a page of its own).
const pinnedTab = Number(new URLSearchParams(location.search).get("tab")) || null;
async function refreshHere() {
  const [tab] = pinnedTab ? [await chrome.tabs.get(pinnedTab).catch(() => null)] : await chrome.tabs.query({ active: true, currentWindow: true });
  here = tab ?? null;
  const name = here?.title || (here?.url ? hostOf(here.url) : "") || "This tab";
  $("tab-name").textContent = name;
  setFav($("tab-fav"), here?.favIconUrl);
}
chrome.tabs.onActivated.addListener(refreshHere);
chrome.tabs.onUpdated.addListener((id, change) => { if (id === here?.id && (change.title || change.url || change.favIconUrl)) refreshHere(); });
const hostOf = (url) => { try { return new URL(url).host; } catch { return ""; } };
const originOf = (url) => { try { const u = new URL(url); return ["http:", "https:"].includes(u.protocol) ? u.origin : ""; } catch { return ""; } };
function setFav(el, url) {
  el.style.backgroundImage = url && /^(https?:|data:image\/)/.test(url) ? `url("${url.replace(/"/g, "%22")}")` : "";
}

// ---- sign-in ---------------------------------------------------------------------------------------------------------------------------
async function server() {
  const { server: saved } = await chrome.storage.local.get("server");
  return String(saved || DEFAULT_SERVER).replace(/\/+$/, "");
}
async function checkSignIn() {
  const address = await server();
  const { token } = await chrome.storage.local.get("token");
  try {
    const response = await fetch(`${address}/api/browser`, { credentials: "include", cache: "no-store", headers: token ? { authorization: `Bearer ${token}` } : {} });
    const data = await response.json();
    signedIn = data.signedIn === true;
    $("who").textContent = signedIn ? data.email || "Signed in" : "";
    $("who").hidden = !signedIn;
  } catch {
    signedIn = false;
    $("who").hidden = true;
  }
  $("signin").hidden = signedIn !== false;
}
$("signin-btn").addEventListener("click", async () => chrome.tabs.create({ url: `${await server()}/login` }));
$("signin-check").addEventListener("click", checkSignIn);

// ---- starting a task -------------------------------------------------------------------------------------------------------------------
const task = $("task");
task.addEventListener("input", () => { $("count").textContent = `${task.value.length} / 600`; });
task.addEventListener("keydown", (event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); $("task-form").requestSubmit(); } });
for (const chip of document.querySelectorAll(".chip")) chip.addEventListener("click", () => { task.value = chip.textContent; task.dispatchEvent(new Event("input")); task.focus(); });

$("task-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const words = task.value.trim();
  if (!words || !here) return;
  // Chrome lets a site be allowed only from a click, so ask now, while this click counts.
  const origin = originOf(here.url ?? "");
  if (origin && !(await chrome.permissions.contains({ origins: [`${origin}/*`] }))) {
    const yes = await chrome.permissions.request({ origins: [`${origin}/*`] }).catch(() => false);
    if (!yes) { showComposeError(`Hushwork needs your OK to work on ${hostOf(here.url)}. Press Start again and choose Allow.`); return; }
  }
  if (!origin && here.url && !/^(about:blank|chrome:\/\/newtab)/.test(here.url)) {
    // chrome:// pages and the Web Store cannot be read by any extension. The task may still open a site itself.
  }
  send({ type: "start", task: words, tabId: here.id, windowId: here.windowId });
});
function showComposeError(text) {
  let note = $("compose-error");
  if (!note) { note = document.createElement("p"); note.id = "compose-error"; note.className = "small"; note.style.color = "var(--error)"; $("task-form").after(note); }
  note.textContent = text;
}

// ---- showing the task ------------------------------------------------------------------------------------------------------------------
const STATUS = {
  reading: ["Reading the page", ""],
  thinking: ["Choosing the next step", ""],
  acting: ["Working", ""],
  waiting: ["Waiting for your OK", "still"],
  site: ["Waiting for your OK on a new site", "still"],
  question: ["Hushwork has a question", "still"],
  paused: ["Paused. Press Resume to carry on", "still"],
  done: ["Done", "ok"],
  failed: ["Stopped: something went wrong", "bad"],
  stopped: ["Stopped", "off"],
};
const ICON = { close_tab: "×", click: "↗", type: "⌨", select: "☰", key: "⏎", scroll: "↕", go: "→", back: "←", new_tab: "+", switch_tab: "⇄", wait: "…", done: "✓", ask: "?" };

function detailOf(action) {
  switch (action.action) {
    case "type": if (action.text === "(hidden)") return "Not typed"; return `Typed “${String(action.text).slice(0, 80)}”${action.enter ? " and pressed Enter" : ""}`;
    case "go": case "new_tab": return action.url ? hostOf(action.url) + new URL(action.url).pathname.slice(0, 40) : "New tab";
    case "key": return `Pressed ${action.keys}`;
    case "select": return `Chose “${action.option}”`;
    case "scroll": return action.amount > 0 ? "Scrolled down" : "Scrolled up";
    default: return action.target ? `${action.action === "click" ? "Clicked" : ""} “${action.target}”`.trim() : "";
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderSteps() {
  const list = $("steps");
  const steps = run?.steps ?? [];
  // Add only the new ones, so the list does not flicker.
  if (list.dataset.run !== run?.id) { list.replaceChildren(); list.dataset.run = run?.id ?? ""; }
  for (let i = list.children.length; i < steps.length; i += 1) {
    const step = steps[i];
    if (step.action?.action === "done") { list.append(el("li", "hidden-step")); continue; } // the result card says it
    const said = /said no|not done|gone|failed|no such|not a /.test(step.result ?? "");
    const item = el("li", said ? "no" : "done");
    item.append(el("span", "mark", said ? "!" : ICON[step.action?.action] ?? "•"));
    const words = el("div");
    words.append(el("p", "say", step.say || detailOf(step.action) || step.action?.action || "Step"));
    const detail = [step.say ? detailOf(step.action) : "", said ? step.result : ""].filter(Boolean).join(" · ");
    if (detail) words.append(el("p", "detail", detail));
    item.append(words);
    list.append(item);
  }
}

function renderCard() {
  const card = $("card");
  card.replaceChildren();
  card.className = "card";
  const head = (badge, title) => { const h = el("h2"); h.append(el("span", "badge", badge), el("span", "", title)); card.append(h); };
  const row = (...buttons) => { const r = el("div", "row"); r.append(...buttons); card.append(r); };
  const button = (kind, text, onClick) => { const b = el("button", `btn ${kind}`, text); b.type = "button"; b.addEventListener("click", onClick); return b; };

  if (run.status === "waiting" && run.ask) {
    head("✋", "Allow this step?");
    card.append(el("p", "what", capital(run.ask.why)));
    if (run.ask.say) card.append(el("p", "why", run.ask.say));
    row(button("primary", "Allow this step", () => send({ type: "answer", runId: run.id, yes: true })), button("secondary", "Skip it", () => send({ type: "answer", runId: run.id, yes: false })), button("ghost", "Stop", () => send({ type: "stop" })));
  } else if (run.status === "site" && run.site) {
    head("🌐", `Let Hushwork work on ${hostOf(run.site)}?`);
    card.append(el("p", "why", "Allow all sites once so Hushwork can open and compare sites on its own without stopping here. It still asks before anything is sent, bought, posted or deleted. You can remove access any time in Settings."));
    row(
      button("primary", "Allow all sites", async () => { if (await chrome.permissions.request({ origins: ALL_SITES }).catch(() => false)) send({ type: "continue", runId: run.id }); }),
      button("secondary", "Only this site", async () => { if (await chrome.permissions.request({ origins: [`${run.site}/*`] }).catch(() => false)) send({ type: "continue", runId: run.id }); }),
      button("ghost", "Stop", () => send({ type: "stop" })),
    );
  } else if (run.status === "question" && run.question) {
    head("?", "Hushwork has a question");
    card.append(el("p", "what", run.question));
    const box = el("textarea");
    box.setAttribute("aria-label", "Your answer");
    box.maxLength = 400;
    card.append(box);
    const reply = () => { if (box.value.trim()) send({ type: "reply", runId: run.id, text: box.value.trim() }); };
    box.addEventListener("keydown", (event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) reply(); });
    row(button("primary", "Send answer", reply), button("ghost", "Stop", () => send({ type: "stop" })));
    setTimeout(() => box.focus(), 50);
  } else if (run.status === "paused") {
    card.classList.add("warn");
    head("⏸", run.tookOver ? "You have the page" : "Paused");
    card.append(el("p", "why", run.pauseWhy || "Press Resume when you are ready."));
    row(button("primary", "Resume", () => send({ type: "continue", runId: run.id })), button("ghost", "Stop", () => send({ type: "stop" })));
  }
  card.hidden = !card.childElementCount;
}
const capital = (text) => String(text).charAt(0).toUpperCase() + String(text).slice(1);

function render() {
  const live = run && !["done", "failed", "stopped"].includes(run.status);
  $("compose").hidden = Boolean(run);
  $("running").hidden = !run;
  $("bar").hidden = !live;
  if (!run) { refreshHere(); return; }
  $("run-task").textContent = run.task;
  $("run-tab").textContent = run.tab?.title || (run.tab?.url ? hostOf(run.tab.url) : "a new tab");
  setFav($("run-fav"), run.tab?.favicon);
  const [words, tone] = STATUS[run.status] ?? ["Working", ""];
  $("status").className = `status ${tone}`;
  $("status-text").textContent = run.status === "acting" && run.steps.at(-1) ? words : words;
  renderSteps();
  renderCard();
  const finished = ["done", "failed", "stopped"].includes(run.status);
  $("result").hidden = !finished;
  if (finished) {
    $("result").className = `result${run.status === "failed" ? " bad" : ""}`;
    $("result-label").textContent = run.status === "done" ? "Result" : run.status === "failed" ? "What went wrong" : "Stopped";
    $("result-text").textContent = run.status === "done" ? run.result || "Done." : run.error || "You stopped the task. Nothing more will happen in that tab.";
    $("copy").hidden = run.status !== "done";
  }
}
$("stop").addEventListener("click", () => send({ type: "stop" }));
$("where").addEventListener("click", () => send({ type: "show" }));
$("again").addEventListener("click", () => { const old = run?.task ?? ""; send({ type: "clear" }); task.value = run?.status === "done" ? "" : old; task.dispatchEvent(new Event("input")); setTimeout(() => task.focus(), 50); });
$("copy").addEventListener("click", async () => { await navigator.clipboard.writeText(run?.result ?? ""); $("copy").textContent = "Copied"; setTimeout(() => { $("copy").textContent = "Copy"; }, 1500); });
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && run && !["done", "failed", "stopped"].includes(run.status) && $("settings").hidden) send({ type: "stop" }); });

// ---- settings --------------------------------------------------------------------------------------------------------------------------
async function renderSites() {
  const { origins = [] } = await chrome.permissions.getAll();
  const mine = origins.filter((one) => !one.startsWith("https://hushwork.in"));
  const list = $("sites");
  list.replaceChildren();
  for (const origin of mine) {
    const item = el("li", "", origin === "https://*/*" || origin === "http://*/*" ? `All sites (${origin.split(":")[0]})` : origin.replace(/\/\*$/, ""));
    const remove = el("button", "", "Remove");
    remove.type = "button";
    remove.addEventListener("click", async () => { await chrome.permissions.remove({ origins: [origin] }).catch(() => {}); renderSites(); });
    item.append(remove);
    list.append(item);
  }
  $("sites-empty").hidden = mine.length > 0;
  $("clear-sites").hidden = mine.length === 0;
}
$("open-settings").addEventListener("click", async () => {
  const saved = await chrome.storage.local.get(["server", "token"]);
  $("server").value = saved.server || DEFAULT_SERVER;
  $("token").value = saved.token || "";
  $("version").textContent = `Hushwork for Chrome ${chrome.runtime.getManifest().version}`;
  await renderSites();
  $("settings").hidden = false;
  $("close-settings").focus();
});
$("close-settings").addEventListener("click", () => { $("settings").hidden = true; });
$("settings").addEventListener("click", (event) => { if (event.target === $("settings")) $("settings").hidden = true; });
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("settings").hidden) $("settings").hidden = true; });
$("all-sites").addEventListener("click", async () => { await chrome.permissions.request({ origins: ALL_SITES }).catch(() => false); renderSites(); });
$("clear-sites").addEventListener("click", async () => {
  const { origins = [] } = await chrome.permissions.getAll();
  await chrome.permissions.remove({ origins: origins.filter((one) => !one.startsWith("https://hushwork.in")) }).catch(() => {});
  renderSites();
});
$("save-settings").addEventListener("click", async () => {
  let address = $("server").value.trim().replace(/\/+$/, "") || DEFAULT_SERVER;
  try { address = new URL(address).origin; } catch { address = DEFAULT_SERVER; }
  // Any other Hushwork address (your own copy, or one on this computer) needs Chrome's OK to be reached.
  if (address !== DEFAULT_SERVER && !(await chrome.permissions.request({ origins: [`${address}/*`] }).catch(() => false))) return;
  const token = $("token").value.trim();
  await chrome.storage.local.set({ server: address, token: /^hw_[A-Za-z0-9_-]{43}$/.test(token) ? token : "" });
  $("saved").hidden = false;
  setTimeout(() => { $("saved").hidden = true; }, 1500);
  checkSignIn();
});

connect();
refreshHere();
checkSignIn();
