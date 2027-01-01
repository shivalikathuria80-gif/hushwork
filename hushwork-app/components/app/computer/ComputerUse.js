"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Btn } from "../../ui";
import { Icon } from "../../icons";
import { findChrome, runInChrome } from "@/lib/chat/chrome";
import { CHROME_AGENTS, PILOT_TASKS, MY_AGENTS_KEY, PILOT_HANDOFF_KEY, fillTask, readMyAgents } from "@/lib/computer-agents";

// The Computer use page (/app/computer): one place for Hushwork for Chrome (the extension in /chrome-extension) and Pilot (screen control in
// the Windows app, desktop/Pilot.cs + components/pilot/Pilot.js). A web page cannot reach the computer by itself, so this page finds out what
// is there, offers setup for what is missing, and hands tasks to what is present:
//   Chrome: runInChrome() (lib/chat/chrome.js) talks to the extension; steps that send, buy, post, submit or delete come back here as cards.
//   Pilot:  only inside the Windows app. The task goes into localStorage (shared with Pilot's bar) and the bar is opened; it starts there.

const noChange = () => () => {};
const host = (url) => { try { return new URL(url).host; } catch { return ""; } };

// Where the page is: "server" while drawing on the server, "app" inside the Hushwork app for Windows, "browser" anywhere else.
function usePlace() {
  return useSyncExternalStore(noChange, () => (window.chrome?.webview ? "app" : "browser"), () => "server");
}

// Pilot inside the Windows app: null while asking, false when the app is too old to have Pilot, else { key } (the shortcut, may be "").
function usePilot(place) {
  const [pilot, setPilot] = useState(null);
  useEffect(() => {
    if (place !== "app") return undefined;
    const view = window.chrome.webview;
    const heard = (event) => { if (event.data?.hushwork === "pilot") setPilot({ key: typeof event.data.key === "string" ? event.data.key : "" }); };
    view.addEventListener("message", heard);
    view.postMessage("hushwork:pilot-key");
    const timer = setTimeout(() => setPilot((now) => now ?? false), 2500);
    return () => { clearTimeout(timer); view.removeEventListener("message", heard); };
  }, [place]);
  return pilot;
}

// The extension: "checking" | "ready" | "missing".
function useChrome(place) {
  const [state, setState] = useState("checking");
  const check = useCallback(async () => {
    setState("checking");
    const port = await findChrome();
    if (port) { try { port.disconnect(); } catch { /* gone */ } }
    setState(port ? "ready" : "missing");
  }, []);
  useEffect(() => {
    if (place !== "browser") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the check is async; its answer arrives later
    check();
  }, [place, check]);
  return [place === "app" ? "missing" : state, check];
}

function Pill({ tone, children }) {
  const look = {
    good: "bg-success/12 text-success",
    wait: "bg-sunken text-mute",
    off: "bg-warning/12 text-warning",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${look}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone === "good" ? "bg-success" : tone === "off" ? "bg-warning" : "bg-mute"} ${tone === "wait" ? "animate-pulse" : ""}`} />
      {children}
    </span>
  );
}

function Orb({ busy, size = "h-10 w-10", children = "H" }) {
  return <span aria-hidden="true" data-busy={busy || undefined} className={`hw-pilot-orb grid ${size} shrink-0 place-items-center rounded-full text-sm font-bold text-white`}>{children}</span>;
}

function StatusTile({ icon, title, pill, children, action }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent-subtle text-accent-text"><Icon name={icon} size={20} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold">{title}</h2>{pill}</div>
          <div className="mt-1 text-sm text-mute">{children}</div>
        </div>
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </section>
  );
}

function Steps({ items }) {
  if (!items.length) return null;
  return (
    <ol className="mt-4 space-y-1.5 border-l border-line pl-4">
      {items.map((step, i) => (
        <li key={i} className="hw-pilot-in relative text-sm">
          <span aria-hidden="true" className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface ${/failed|said no|not done|gone/.test(step.result ?? "") ? "bg-warning" : "bg-accent"}`} />
          <span className="text-ink">{step.say || step.action?.action}</span>
          {/failed|said no|not done|gone/.test(step.result ?? "") && <span className="text-mute"> · {step.result}</span>}
        </li>
      ))}
    </ol>
  );
}

const CHROME_WORDS = { reading: "Reading the page", thinking: "Deciding the next step", acting: "Working in the tab", waiting: "Waiting for your OK", question: "Has a question for you", site: "Needs your OK for a new site", paused: "Paused", done: "Done", failed: "Stopped", stopped: "Stopped" };

export default function ComputerUse() {
  const place = usePlace();
  const pilot = usePilot(place);
  const [chrome, recheck] = useChrome(place);

  const [target, setTarget] = useState("chrome"); // chrome | pilot
  const [mode, setMode] = useState("do"); // Pilot only: do | show
  const [task, setTask] = useState("");
  const [url, setUrl] = useState("");
  const [run, setRun] = useState(null); // the Chrome job as the extension reports it, plus { result, failed } at the end
  const [card, setCard] = useState(null); // { title, body, resolve }
  const [busy, setBusy] = useState(false);
  const [handed, setHanded] = useState("");
  const [copied, setCopied] = useState(false);
  const [mine, setMine] = useState([]);
  const [openAgent, setOpenAgent] = useState(null);
  const [values, setValues] = useState({});
  const stopper = useRef(null);
  const box = useRef(null);

  // Inside the Windows app, Pilot is the natural first choice (Chrome tasks need Chrome itself).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the place is only known in the browser
    if (place === "app") setTarget("pilot");
    if (place !== "server") setMine(readMyAgents(window.localStorage.getItem(MY_AGENTS_KEY)));
  }, [place]);

  const saveMine = (list) => { setMine(list); window.localStorage.setItem(MY_AGENTS_KEY, JSON.stringify(list)); };

  const ask = (next) => new Promise((resolve) => setCard({ ...next, resolve: (value) => { setCard(null); resolve(value); } }));

  const startChrome = async (job, start = "") => {
    if (busy) return;
    setBusy(true);
    setCopied(false);
    setRun({ status: "reading", task: job, steps: [] });
    const stop = new AbortController();
    stopper.current = stop;
    const done = await runInChrome({ task: job, url: start }, ask, stop.signal, (state) => setRun(state));
    setRun((now) => ({ ...(now ?? { steps: [] }), status: done.failed ? "failed" : done.refused ? "stopped" : "done", final: done.text, failed: done.failed }));
    setCard(null);
    setBusy(false);
    if (done.failed && /not installed/.test(done.text)) recheck();
  };

  const startPilot = (job, how = mode) => {
    if (place !== "app" || !pilot) return;
    window.localStorage.setItem(PILOT_HANDOFF_KEY, JSON.stringify({ task: job, mode: how, at: Date.now() }));
    window.chrome.webview.postMessage("hushwork:pilot");
    setHanded(job);
  };

  const submit = (event) => {
    event.preventDefault();
    const job = task.trim();
    if (!job) { box.current?.focus(); return; }
    if (target === "chrome") startChrome(job, /^https?:\/\//i.test(url.trim()) ? url.trim() : "");
    else startPilot(job);
  };

  const stopChrome = () => { stopper.current?.abort(); card?.resolve(false); };

  const ready = target === "chrome" ? chrome === "ready" : place === "app" && Boolean(pilot);
  const ended = run && ["done", "failed", "stopped"].includes(run.status);
  const visibleSteps = (run?.steps ?? []).filter((step) => !["done", "ask"].includes(step.action?.action));
  const result = run?.status === "done" ? (run.result || run.final) : run?.status === "failed" ? (run.error || run.final) : run?.status === "stopped" ? "You stopped this task." : "";

  const chromePill = place === "app" ? <Pill tone="wait">Use Chrome for this</Pill> : chrome === "checking" ? <Pill tone="wait">Checking</Pill> : chrome === "ready" ? <Pill tone="good">Connected</Pill> : <Pill tone="off">Not added yet</Pill>;
  const pilotPill = place === "app" ? (pilot === null ? <Pill tone="wait">Checking</Pill> : pilot ? <Pill tone="good">Ready</Pill> : <Pill tone="off">Update the app</Pill>) : <Pill tone="off">Windows app needed</Pill>;

  return (
    <div className="mt-8 space-y-8">
      {/* What is here, and what is not */}
      <div className="grid gap-4 lg:grid-cols-2">
        <StatusTile icon="AppWindow" title="Hushwork for Chrome" pill={chromePill}
          action={place === "browser" && chrome !== "ready" ? <>
            <Download href="/download/hushwork-chrome.zip">Download the extension</Download>
            <Btn size="sm" variant="secondary" icon="RefreshCw" onClick={recheck} loading={chrome === "checking"}>Check again</Btn>
          </> : null}
        >
          {place === "app"
            ? "Chrome tasks run in your own Chrome. Open hushwork.in in Chrome to start them; here in the Windows app, use Pilot."
            : chrome === "ready"
              ? "Works in a new tab of this Chrome, signed in as you. It reads pages as text, and asks before it sends, buys, posts, submits or deletes."
              : "Reads pages, clicks, types and fills in forms in your own Chrome. Add it once (about a minute, steps below), then come back here."}
        </StatusTile>
        <StatusTile icon="Mouse" title="Pilot for Windows" pill={pilotPill}
          action={place === "app"
            ? (pilot ? <Btn size="sm" variant="secondary" icon="Sparkles" onClick={() => window.chrome.webview.postMessage("hushwork:pilot")}>Open the Pilot bar{pilot.key ? ` (${pilot.key.replace(/\+/g, " ")})` : ""}</Btn> : <Download href="/download/Hushwork.exe">Get the latest Windows app</Download>)
            : <Download href="/download/Hushwork.exe">Download for Windows</Download>}
        >
          {place === "app"
            ? "Sees your screen and uses the mouse and keyboard in any app. Move the mouse or press Esc twice to stop it at once."
            : "Uses any app on your PC, not only websites. It needs the Hushwork app for Windows: install it, sign in, and open this page there."}
        </StatusTile>
      </div>

      {/* The task box */}
      <section aria-labelledby="give-task" className="hw-pilot relative overflow-hidden rounded-3xl border border-line p-5 shadow-sm sm:p-7">
        {busy && <span aria-hidden="true" className="hw-pilot-line" />}
        <div className="flex flex-wrap items-center gap-3">
          <Orb busy={busy} />
          <div className="min-w-0 flex-1">
            <h2 id="give-task" className="text-lg font-semibold tracking-tight">Give it a task</h2>
            <p className="text-sm text-mute">Say what you want done, as you would to an assistant.</p>
          </div>
          <div role="radiogroup" aria-label="Where it works" className="flex rounded-full border border-line bg-surface/70 p-1 text-sm">
            {[["chrome", "In Chrome", "AppWindow"], ["pilot", "On my screen", "Mouse"]].map(([value, label, icon]) => (
              <button key={value} type="button" role="radio" aria-checked={target === value} onClick={() => setTarget(value)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 font-medium transition-colors duration-120 ${target === value ? "bg-accent text-on-accent" : "text-mute hover:text-ink"}`}>
                <Icon name={icon} size={15} />{label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-3">
          <label htmlFor="computer-task" className="sr-only">Task</label>
          <textarea id="computer-task" ref={box} value={task} onChange={(event) => setTask(event.target.value)} maxLength={1000} rows={3}
            onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) submit(event); }}
            placeholder={target === "chrome" ? "Find the three cheapest flights from Delhi to Lisbon on 14 March and list them" : "Open Excel and start a new blank workbook"}
            className="block w-full resize-none rounded-2xl border border-field bg-surface px-4 py-3 text-[15px] text-ink shadow-sm placeholder:text-hint focus:border-accent focus:outline-none" />
          <div className="flex flex-wrap items-center gap-3">
            {target === "chrome" ? (
              <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-line bg-surface/70 px-3">
                <Icon name="Link" size={15} className="text-mute" />
                <label htmlFor="computer-url" className="sr-only">Start on this address (optional)</label>
                <input id="computer-url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Start on this address (optional)" maxLength={500}
                  className="h-10 w-full bg-transparent text-sm text-ink placeholder:text-hint focus:outline-none" />
              </div>
            ) : (
              <div role="radiogroup" aria-label="How Pilot helps" className="flex rounded-full border border-line bg-surface/70 p-1 text-sm">
                {[["do", "Do it"], ["show", "Show me"]].map(([value, label]) => (
                  <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
                    className={`h-8 rounded-full px-3.5 font-medium transition-colors duration-120 ${mode === value ? "bg-ink text-bg" : "text-mute hover:text-ink"}`}>{label}</button>
                ))}
              </div>
            )}
            <div className="ml-auto flex items-center gap-2">
              {busy && <Btn variant="secondary" icon="Stop" onClick={stopChrome}>Stop</Btn>}
              <Btn type="submit" icon={target === "chrome" ? "Play" : "Sparkles"} disabled={!ready || busy} loading={busy}>
                {target === "chrome" ? "Start in Chrome" : mode === "show" ? "Show me with Pilot" : "Start Pilot"}
              </Btn>
            </div>
          </div>
          {!ready && (
            <p className="text-sm text-mute">
              {target === "chrome"
                ? place === "app" ? "Chrome tasks start from hushwork.in in Chrome." : chrome === "checking" ? "Looking for Hushwork for Chrome…" : "Add Hushwork for Chrome first (steps below), then press Check again."
                : place === "app" ? "This Windows app has no Pilot yet. Download the latest version." : "Pilot starts from the Hushwork app for Windows. Download it, sign in, and open Computer use there."}
            </p>
          )}
          {target === "pilot" && handed && <p role="status" className="text-sm text-accent-text">Sent to the Pilot bar at the top of your screen: “{handed}”.</p>}
        </form>

        {target === "pilot" && (
          <div className="mt-4 flex flex-wrap gap-2">
            {PILOT_TASKS.map((idea) => (
              <button key={idea.text} type="button" onClick={() => { setTask(idea.text); setMode(idea.mode); box.current?.focus(); }}
                className="rounded-full border border-line bg-surface/70 px-3 py-1.5 text-xs text-mute transition-colors duration-120 hover:border-accent-edge hover:text-ink">
                {idea.mode === "show" && <span className="mr-1 font-medium text-accent-text">Show me ·</span>}{idea.text.replace(/^Show me /, "")}
              </button>
            ))}
          </div>
        )}

        {/* The Chrome job as it happens */}
        {target === "chrome" && run && (
          <div className="mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-live="polite">
            <div className="flex items-center gap-3">
              <Orb busy={!ended} size="h-8 w-8" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{CHROME_WORDS[run.status] ?? "Working"}</p>
                <p className="truncate text-xs text-mute">{run.tab?.url ? `${run.tab.title || host(run.tab.url)} · ${host(run.tab.url)}` : run.task}</p>
              </div>
              {ended && <Btn size="sm" variant="ghost" icon="X" onClick={() => setRun(null)}>Clear</Btn>}
            </div>
            <Steps items={visibleSteps} />
            {card && (
              <div className="hw-pilot-in mt-4 rounded-2xl border border-accent-edge bg-accent-subtle p-4">
                <p className="font-semibold">{card.title}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-mute">{card.body.replace(/\n\nTab: [\s\S]*$/, "")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Btn size="sm" icon="Check" onClick={() => card.resolve(true)}>{/new site|Allow Hushwork on/.test(card.title) ? "I have allowed it" : /paused/.test(card.title) ? "Continue" : "Allow this step"}</Btn>
                  <Btn size="sm" variant="secondary" onClick={() => card.resolve(false)}>{/paused/.test(card.title) ? "Stop the task" : "Don't allow"}</Btn>
                </div>
              </div>
            )}
            {ended && result && (
              <div className="mt-4">
                <p className={`whitespace-pre-line text-[15px] ${run.status === "done" ? "text-ink" : "text-mute"}`}>{result}</p>
                {run.status === "done" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Btn size="sm" variant="secondary" icon={copied ? "Check" : "Copy"} onClick={() => { navigator.clipboard?.writeText(result); setCopied(true); }}>{copied ? "Copied" : "Copy"}</Btn>
                    <Btn size="sm" variant="secondary" icon="Save" onClick={() => saveMine([{ id: crypto.randomUUID(), name: run.task.slice(0, 60), task: run.task, url: /^https?:\/\//i.test(url.trim()) ? url.trim() : "" }, ...mine].slice(0, 24))}>Save as a Chrome agent</Btn>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Chrome agents */}
      <section aria-labelledby="chrome-agents">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-mute">Chrome agents</p>
            <h2 id="chrome-agents" className="mt-1 text-2xl font-semibold tracking-tight">Ready-made jobs for the web</h2>
            <p className="mt-1 max-w-[62ch] text-sm text-mute">Pick one, fill in a line or two, and it runs in your Chrome. Anything that sends, buys, posts or submits still waits for your OK.</p>
          </div>
        </div>

        {mine.length > 0 && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold">Your Chrome agents</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {mine.map((agent) => (
                <li key={agent.id} className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-subtle text-accent-text"><Icon name="Bot" size={16} /></span>
                  <p className="min-w-0 flex-1 truncate text-sm font-medium" title={agent.task}>{agent.name}</p>
                  <button type="button" aria-label={`Run ${agent.name}`} disabled={chrome !== "ready" || busy} onClick={() => { setTarget("chrome"); setTask(agent.task); setUrl(agent.url); startChrome(agent.task, agent.url); }}
                    className="grid h-9 w-9 place-items-center rounded-lg text-accent-text hover:bg-accent-subtle disabled:opacity-40"><Icon name="Play" size={16} /></button>
                  <button type="button" aria-label={`Delete ${agent.name}`} onClick={() => saveMine(mine.filter((one) => one.id !== agent.id))}
                    className="grid h-9 w-9 place-items-center rounded-lg text-mute hover:bg-raised hover:text-ink"><Icon name="Trash" size={16} /></button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {CHROME_AGENTS.map((agent) => {
            const opened = openAgent === agent.id;
            return (
              <li key={agent.id} className={`flex flex-col rounded-2xl border bg-surface p-4 transition-colors duration-120 ${opened ? "border-accent-edge shadow-sm sm:col-span-2" : "border-line hover:border-accent-edge"}`}>
                <button type="button" aria-expanded={opened} onClick={() => { setOpenAgent(opened ? null : agent.id); setValues({}); }} className="flex flex-1 flex-col items-start gap-3 text-left">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-subtle text-accent-text"><Icon name={agent.icon} size={18} /></span>
                  <span className="font-semibold">{agent.name}</span>
                  <span className="text-sm text-mute">{agent.about}</span>
                </button>
                {opened && (
                  <form className="hw-pilot-in mt-4 space-y-3 border-t border-line pt-4" onSubmit={(event) => {
                    event.preventDefault();
                    const filled = fillTask(agent, values);
                    setTarget("chrome"); setTask(filled.task); setUrl(filled.url);
                    startChrome(filled.task, filled.url);
                  }}>
                    {agent.fields.map((field, i) => (
                      <label key={field.key} className="block text-sm">
                        <span className="font-medium">{field.label}</span>
                        <input autoFocus={i === 0} required value={values[field.key] ?? ""} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} placeholder={field.placeholder} maxLength={field.url ? 500 : 400}
                          className="mt-1 block h-10 w-full rounded-xl border border-field bg-surface px-3 text-sm text-ink placeholder:text-hint focus:border-accent focus:outline-none" />
                      </label>
                    ))}
                    <div className="flex flex-wrap items-center gap-2">
                      <Btn size="sm" type="submit" icon="Play" disabled={chrome !== "ready" || busy}>Run in Chrome</Btn>
                      {chrome !== "ready" && <span className="text-xs text-mute">{place === "app" ? "Open hushwork.in in Chrome to run this." : "Add Hushwork for Chrome first."}</span>}
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-mute">Want an agent that uses Chrome inside the chat? In <Link href="/app" className="font-medium text-accent-text underline-offset-4 hover:underline">Chat</Link>, add a bot and give it the <span className="font-medium text-ink">use_chrome</span> tool.</p>
      </section>

      {/* Setup */}
      <section aria-labelledby="setup" className="grid items-start gap-4 lg:grid-cols-2">
        <h2 id="setup" className="sr-only">Set up</h2>
        <details open={place === "browser" && chrome === "missing"} className="group rounded-2xl border border-line bg-surface p-5">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
            <Icon name="ChevronDown" size={16} className="-rotate-90 transition-transform group-open:rotate-0" />Add Hushwork for Chrome (about a minute)
          </summary>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-mute marker:text-accent-text">
            <li><a href="/download/hushwork-chrome.zip" download className="font-medium text-accent-text underline-offset-4 hover:underline">Download the extension</a> and unzip it.</li>
            <li>In Chrome, open <code className="rounded bg-sunken px-1.5 py-0.5 text-ink">chrome://extensions</code> <CopyText text="chrome://extensions" /> and turn on <span className="text-ink">Developer mode</span> (top right).</li>
            <li>Press <span className="text-ink">Load unpacked</span> and choose the unzipped <span className="text-ink">hushwork-chrome</span> folder.</li>
            <li>Pin <span className="text-ink">Hushwork for Chrome</span> from the puzzle piece in the toolbar.</li>
            <li>Reload this page. The status above turns to <span className="text-ink">Connected</span>.</li>
          </ol>
          <p className="mt-3 text-xs text-mute">It works on hushwork.in in Chrome (and other Chromium browsers such as Edge and Brave). <Link href="/docs/chrome" className="text-accent-text underline-offset-4 hover:underline">Full guide</Link></p>
        </details>
        <details open={place === "browser" && chrome === "ready" ? false : undefined} className="group rounded-2xl border border-line bg-surface p-5">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">
            <Icon name="ChevronDown" size={16} className="-rotate-90 transition-transform group-open:rotate-0" />Set up Pilot for Windows
          </summary>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-mute marker:text-accent-text">
            <li><a href="/download/Hushwork.exe" className="font-medium text-accent-text underline-offset-4 hover:underline">Download Hushwork for Windows</a> and run it. If Windows warns about an unknown app, choose <span className="text-ink">More info</span>, then <span className="text-ink">Run anyway</span>.</li>
            <li>Sign in, then open <span className="text-ink">Computer use</span> in the sidebar.</li>
            <li>Type a task and press <span className="text-ink">Start Pilot</span>, or press <kbd className="rounded border border-line px-1 text-xs text-ink">Ctrl Alt H</kbd> anywhere.</li>
            <li>Move the mouse to take over: Pilot pauses until you press Resume. To stop it, press <kbd className="rounded border border-line px-1 text-xs text-ink">Esc</kbd> twice, or press Stop.</li>
          </ol>
          <p className="mt-3 text-xs text-mute"><Link href="/docs/pilot" className="text-accent-text underline-offset-4 hover:underline">Full guide</Link></p>
        </details>
      </section>
    </div>
  );
}

function CopyText({ text }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }} aria-label={`Copy ${text}`}
      className="ml-1 inline-grid h-6 w-6 place-items-center rounded-md align-middle text-mute hover:bg-raised hover:text-ink">
      <Icon name={done ? "Check" : "Copy"} size={13} />
    </button>
  );
}

// A plain link (not Next's Link), so the browser downloads the file instead of trying to open it as a page.
function Download({ href, children }) {
  return (
    <a href={href} download className="inline-flex h-11 items-center gap-2 rounded-xl border border-transparent bg-accent px-4 text-sm font-semibold text-on-accent transition-colors duration-120 hover:bg-accent-hover active:bg-accent-active md:h-9">
      <Icon name="Download" size={16} />{children}
    </a>
  );
}
