// The chat's door to Hushwork for Chrome (the extension in /chrome-extension). Runs in the person's browser, in the Hushwork tab: the agent,
// or a custom bot that was given the use_chrome tool, hands one job to the extension, which does it in a new background tab of this same
// Chrome, step by step. Every step that sends, buys, posts, submits or deletes comes back here as an approval card, and only the
// person's press on that card lets it happen. Nothing here can reach a website by itself: the extension does the work, on the sites the
// person allowed in its panel.
//
// Chrome lets only the pages named in the extension's manifest ("externally_connectable") talk to it, so this works on hushwork.in (and on
// localhost:3100 for development). The Chrome Web Store gives its own id to the published extension: put it in
// NEXT_PUBLIC_CHROME_EXTENSION_IDS (comma list) on Vercel; the id below is the one Chrome gives when the folder is loaded unpacked.
export const UNPACKED_ID = "okochdmlkafnfknenkicklipnjopafnh";
export const CHROME_IDS = [...new Set([...(process.env.NEXT_PUBLIC_CHROME_EXTENSION_IDS ?? "").split(",").map((one) => one.trim()).filter(Boolean), UNPACKED_ID])];
export const CHROME_WAIT_MS = 15 * 60_000; // a job that waits longer than this for the person is left in the extension's panel

const INSTALL = "Hushwork for Chrome is not installed in this browser, so this cannot be done in Chrome yet. Tell the person they can add it (see the help page /docs/chrome), then ask again. Do not try another way to reach the site unless the person asks.";

// Opens a line to the extension: resolves to a Port, or null when it is not there.
function reach(id, wait = 900) {
  return new Promise((resolve) => {
    let port;
    try { port = globalThis.chrome?.runtime?.connect?.(id, { name: "chat" }); } catch { resolve(null); return; }
    if (!port) { resolve(null); return; }
    const timer = setTimeout(() => { try { port.disconnect(); } catch { /* gone */ } resolve(null); }, wait);
    port.onDisconnect.addListener(() => { clearTimeout(timer); void globalThis.chrome?.runtime?.lastError; resolve(null); });
    port.onMessage.addListener(function hello(message) {
      if (message?.type !== "hello") return;
      port.onMessage.removeListener(hello);
      clearTimeout(timer);
      resolve(port);
    });
    port.postMessage({ type: "hello" });
  });
}

export async function findChrome() {
  if (typeof window === "undefined" || !globalThis.chrome?.runtime?.connect) return null;
  for (const id of CHROME_IDS) {
    const port = await reach(id);
    if (port) return port;
  }
  return null;
}

const host = (url) => { try { return new URL(url).host; } catch { return ""; } };

// One job in Chrome. `ask(card)` shows the chat's approval card and resolves true or false. Returns { text } for the AI.
// `onState(run)`, when given, hears every update of the job (the Computer use page draws its steps from it).
export async function runInChrome({ task, url }, ask, signal, onState) {
  const words = String(task ?? "").trim();
  if (!words) return { text: "Say what to do in Chrome.", failed: true };
  const port = await findChrome();
  if (!port) return { text: INSTALL, failed: true };
  return new Promise((resolve) => {
    let runId = null;
    let asked = null; // the step we are showing a card for, so one step gets one card
    let told = null;
    const finish = (result) => { clearTimeout(timer); signal?.removeEventListener?.("abort", onAbort); try { port.disconnect(); } catch { /* gone */ } resolve(result); };
    const onAbort = () => { port.postMessage({ type: "stop" }); finish({ text: "The person stopped the chat, so the Chrome job was stopped too.", refused: true }); };
    signal?.addEventListener?.("abort", onAbort, { once: true });
    const timer = setTimeout(() => finish({ text: "The Chrome job is still waiting for the person in the Hushwork panel in Chrome. Tell them to open it (the Hushwork button in Chrome's toolbar) to go on.", failed: true }), CHROME_WAIT_MS);
    const steps = (run) => run.steps.filter((step) => !["done", "ask"].includes(step.action?.action)).map((step, i) => `${i + 1}. ${step.say || step.action?.action}${/said no|not done|failed|gone/.test(step.result) ? ` (${step.result})` : ""}`).slice(-12).join("\n");

    port.onDisconnect.addListener(() => finish({ text: "The Chrome extension stopped answering (it may have been turned off or updated).", failed: true }));
    port.onMessage.addListener(async (message) => {
      if (message?.type === "started") {
        if (message.error) finish({ text: `Chrome did not start: ${message.error}`, failed: true });
        else runId = message.id;
        return;
      }
      if (message?.type !== "state" || !message.run || message.run.id !== runId) return;
      const run = message.run;
      try { onState?.(run); } catch { /* a drawing problem must not stop the job */ }
      const where = run.tab?.url ? `${run.tab.title || host(run.tab.url)} (${host(run.tab.url)})` : "a new tab";
      if (run.status === "done") finish({ text: `Done in Chrome (${where}).\n${run.result}\n\nSteps:\n${steps(run)}` });
      else if (run.status === "failed") finish({ text: `The Chrome job stopped: ${run.error}\nSteps so far:\n${steps(run)}`, failed: true });
      else if (run.status === "stopped") finish({ text: `The person stopped the Chrome job.${run.steps.length ? `\nSteps so far:\n${steps(run)}` : ""}`, refused: true });
      else if (run.status === "waiting" && run.ask && asked !== run.steps.length) {
        asked = run.steps.length;
        const yes = await ask({ kind: "ask", title: "Allow this step in Chrome?", body: `${run.ask.why.charAt(0).toUpperCase()}${run.ask.why.slice(1)}${run.ask.say ? `\n\n${run.ask.say}` : ""}\n\nTab: ${where}\nTask: ${run.task}` });
        if (signal?.aborted) return;
        port.postMessage({ type: "answer", runId, yes: yes === true });
      } else if (run.status === "question" && run.question && asked !== `q${run.steps.length}`) {
        // The AI in the chat answers for the person only when the person already said it; otherwise it hands the question back.
        asked = `q${run.steps.length}`;
        port.postMessage({ type: "stop" });
        finish({ text: `The Chrome job needs an answer from the person and was stopped: "${run.question}". Ask the person, then run use_chrome again with the answer in the task.\nSteps so far:\n${steps(run)}`, failed: true });
      } else if ((run.status === "site" || run.status === "paused") && told !== `${run.status}${run.steps.length}`) {
        told = `${run.status}${run.steps.length}`;
        await ask({ kind: "ask", title: run.status === "site" ? `Allow Hushwork on ${host(run.site)} in Chrome` : "The Chrome job is paused", body: run.status === "site" ? "Chrome asks you once per site, and only from the extension. Click the Hushwork button in Chrome's toolbar and press Allow on this site. Press Yes here once you have." : `${run.pauseWhy}\n\nPress Yes to resume (Hushwork looks at the page again first), or No to stop the job.` }).then((yes) => {
          if (signal?.aborted) return;
          port.postMessage(yes ? { type: "continue", runId } : { type: "stop" });
        });
      }
    });
    port.postMessage({ type: "start", task: words, url: typeof url === "string" ? url : "" });
  });
}
