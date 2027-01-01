"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "../icons";
import { PILOT_HANDOFF_KEY, readHandoff } from "@/lib/computer-agents";

// Hushwork Pilot: the bar at the top of the screen in the Hushwork app for Windows (Ctrl+Alt+H, the tray icon or "Pilot" in the sidebar).
// The person types a task; Pilot looks at the screen, decides ONE step (app/api/pilot/route.js), and the Windows app does it with its own
// cursor (desktop/Pilot.cs). Then it looks again. "Show me" points at the next thing instead of doing it, so the person learns.
//
// Stops: the Stop button or Esc twice. Moving the mouse while Pilot works pauses it until Resume (the Windows app watches for that). Sending, deleting, paying,
// posting and the like always wait for "Allow". The loop lives here; the server answers one step at a time and keeps nothing.
const STEPS = 40;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const noChange = () => () => {};
const STOP_WORDS = { mouse: "You moved the mouse, so Pilot stopped.", paused: "You have the mouse. Pilot is paused.", esc: "You pressed Esc twice, so Pilot stopped.", button: "Stopped.", hidden: "Pilot was closed, so it stopped." };
const IDEAS = [
  ["Open Notepad and write a shopping list: eggs, milk, bread", "do"],
  ["Turn on dark mode in Windows settings", "do"],
  ["How do I change my desktop background?", "show"],
];
const KIND_ICON = { click: "Click", double_click: "Click", right_click: "Click", type: "Keyboard", key: "Keyboard", scroll: "Mouse", point: "Point", wait: "Hourglass", ask: "MessageSquare", open: "AppWindow" };
// How long the screen gets to catch up after a step before Pilot looks again (ms). "open" waits in the Windows app until the new window is there.
const SETTLE = { type: 250, key: 350, click: 450, double_click: 600, right_click: 400, scroll: 350, open: 300 };

function stepWords(step) {
  const a = step.action;
  if (a.say) return a.say;
  if (a.action === "type") return `Type “${a.text.slice(0, 40)}”`;
  if (a.action === "key") return `Press ${a.keys}`;
  if (a.action === "open") return `Open ${a.text}`;
  return `${a.action.replace("_", " ")}${a.target ? ` ${a.target}` : ""}`;
}

export default function Pilot() {
  // The Windows app's bridge: undefined while the server draws the page, null when this is not the Windows app.
  const bridge = useSyncExternalStore(noChange, () => window.chrome?.webview ?? null, () => undefined);
  const [task, setTask] = useState("");
  const [mode, setMode] = useState("do");
  const [phase, setPhase] = useState("idle"); // idle | thinking | acting | yes | ask | turn | done | stopped | error
  const [say, setSay] = useState("");
  const [card, setCard] = useState(null);
  const [answer, setAnswer] = useState("");
  const [steps, setSteps] = useState([]);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const now = useRef({ stopped: false, running: false, paused: false, mode: "do", waiting: new Map(), next: 1, resolve: null });
  const box = useRef(null);
  const frame = useRef(null);

  // Talking to the Windows app: each request gets an id, its answer comes back with the same id.
  const native = useCallback((kind, extra = {}) => {
    const view = window.chrome?.webview;
    if (!view) return Promise.resolve({ ok: false, error: "not in the app" });
    const id = now.current.next++;
    return new Promise((resolve) => {
      now.current.waiting.set(id, resolve);
      view.postMessage({ pilot: kind, id, ...extra });
      setTimeout(() => { if (now.current.waiting.delete(id)) resolve({ ok: false, error: "the app did not answer" }); }, 20_000);
    });
  }, []);

  // Taking the mouse while Pilot works pauses it (Do it mode): you do your bit, then Resume and it carries on from what the screen shows.
  // Stop, Esc twice or closing the bar end the task.
  const pause = useCallback(() => {
    if (now.current.stopped || !now.current.running || now.current.paused) return;
    now.current.paused = true;
    window.chrome?.webview?.postMessage({ pilot: "clear", id: 0 });
    setSay(STOP_WORDS.paused);
    setCard({ kind: "paused" });
    setPhase("paused");
  }, []);

  const stop = useCallback((why = "button") => {
    if (why === "mouse" && now.current.mode === "do" && now.current.running && !now.current.stopped) { pause(); return; }
    if (now.current.stopped || !now.current.running) return;
    now.current.stopped = true;
    now.current.resolve?.(null);
    window.chrome?.webview?.postMessage({ pilot: "disarm", id: 0 });
    window.chrome?.webview?.postMessage({ pilot: "clear", id: 0 });
    setCard(null);
    setSay(STOP_WORDS[why] ?? STOP_WORDS.button);
    now.current.paused = false;
    setPhase("stopped");
  }, [pause]);

  useEffect(() => {
    if (!bridge) return undefined;
    const heard = (event) => {
      const said = event.data;
      if (!said || typeof said !== "object") return;
      if (said.pilot === "reply") { const resolve = now.current.waiting.get(said.id); now.current.waiting.delete(said.id); resolve?.(said); }
      if (said.pilot === "stop") stop(said.why);
      if (said.pilot === "focus") box.current?.focus();
    };
    bridge.addEventListener("message", heard);
    bridge.postMessage({ pilot: "hello", id: 0 });
    return () => bridge.removeEventListener("message", heard);
  }, [bridge, stop]);

  // The window is exactly as tall as what it shows.
  useEffect(() => {
    if (!bridge || !frame.current) return undefined;
    const tell = () => bridge.postMessage({ pilot: "size", id: 0, height: Math.ceil(frame.current.getBoundingClientRect().height) });
    const watch = new ResizeObserver(tell);
    watch.observe(frame.current);
    tell();
    return () => watch.disconnect();
  }, [bridge]);

  // Waits for the person: a yes, an answer or "I did it". Resolves with their answer, or null when they stop.
  const waitFor = (next, phaseName) => new Promise((resolve) => {
    now.current.resolve = (value) => { now.current.resolve = null; setCard(null); resolve(value); };
    setCard(next);
    setPhase(phaseName);
  });

  const run = async (event, again, how = mode) => {
    event?.preventDefault();
    const job = (again ?? task).trim();
    if (!job || now.current.running) return; // one task at a time, however fast Enter is pressed
    now.current.running = true;
    now.current.stopped = false;
    now.current.paused = false;
    now.current.mode = mode;
    try { await loop(job, how); } finally { now.current.running = false; }
  };

  const loop = async (job, how) => {
    const history = [];
    let note = "";
    setSteps([]);
    setOpen(false);
    setSay("Looking at your screen");
    setPhase("thinking");
    const arm = () => (how === "do" ? native("arm") : Promise.resolve());
    const add = (action, result) => { history.push({ action, result }); setSteps((list) => [...list, { action, result }]); };
    const fail = (words) => { native("disarm"); native("clear"); setSay(words); setPhase("error"); };
    // After each wait: "go" on, look "again" (the person had the mouse and pressed Resume), or "end" (stopped).
    const gate = async () => {
      if (now.current.stopped) return "end";
      if (!now.current.paused) return "go";
      const go = await new Promise((resolve) => { now.current.resolve = (value) => { now.current.resolve = null; setCard(null); resolve(value); }; });
      now.current.paused = false;
      if (!go || now.current.stopped) return "end";
      note = "The person took the mouse for a moment and may have changed things. Look at the screen as it is now and carry on with the task.";
      setSay("Carrying on");
      setPhase("thinking");
      await arm();
      return "again";
    };
    await arm();
    for (let i = 0; i < STEPS; i++) {
      if ((await gate()) === "end") return;
      setPhase("thinking");
      const shot = await native("shot");
      { const g = await gate(); if (g === "end") return; if (g === "again") continue; }
      if (!shot.ok) return fail(`Pilot could not see the screen (${shot.error}).`);
      let data;
      try {
        const response = await fetch("/api/pilot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task: job, mode: how, history, note, screen: { image: shot.image, width: shot.width, height: shot.height, elements: shot.elements, window: shot.window, app: shot.app } }) });
        data = await response.json().catch(() => ({ error: "The server's answer could not be read." }));
      } catch {
        data = { error: "No internet connection." };
      }
      note = "";
      { const g = await gate(); if (g === "end") return; if (g === "again") continue; }
      if (data.error) return fail(data.error);
      const { action, ask, then = [] } = data;
      if (action.action === "done") { native("disarm"); native("clear"); setSay(action.text); setPhase("done"); return; }
      setSay(action.say || stepWords({ action }));
      if (action.action === "ask") {
        native("disarm");
        const said = await waitFor({ kind: "ask", text: action.text }, "ask");
        if (said === null) return;
        note = said;
        add(action, "asked you");
        await arm(); continue;
      }
      if (ask === "blocked") { add(action, "refused: looks like a password, card number or key; ask the person to type it"); continue; }
      if (ask) {
        native("disarm");
        const yes = await waitFor({ kind: "yes", text: ask, say: action.say }, "yes");
        if (!yes) { stop("button"); return; }
        await arm();
      }
      setPhase("acting");
      if (action.action === "wait") { add(action, "waited"); await sleep(action.seconds * 1000); continue; }
      const done = await native("act", { action });
      if (now.current.paused) { add(action, "interrupted: the person took the mouse"); }
      { const g = await gate(); if (g === "end") return; if (g === "again") continue; }
      if (action.action === "point" && how === "show") {
        const went = await waitFor({ kind: "turn", text: action.say || "Use the highlighted spot." }, "turn");
        native("clear");
        if (went === null) return;
        add(action, "the person did it");
        await sleep(400);
        continue;
      }
      add(action, done.ok ? "done" : `failed: ${done.error ?? "unknown"}`);
      // Steps that follow without a new look (typing and keys after a click into a field). The server only sends safe ones.
      let last = action;
      let again = false;
      for (const next of done.ok ? then : []) {
        { const g = await gate(); if (g === "end") return; if (g === "again") { again = true; break; } }
        await sleep(SETTLE[last.action] ?? 300);
        setSay(next.say || stepWords({ action: next }));
        const went = next.action === "wait" ? (await sleep(next.seconds * 1000), { ok: true }) : await native("act", { action: next });
        if (now.current.paused) { add(next, "interrupted: the person took the mouse"); }
        { const g = await gate(); if (g === "end") return; if (g === "again") { again = true; break; } }
        add(next, went.ok ? "done" : `failed: ${went.error ?? "unknown"}`);
        last = next;
        if (!went.ok) break;
      }
      if (again) continue;
      await sleep(SETTLE[last.action] ?? 450); // let the screen catch up
    }
    fail(`That took ${STEPS} steps, so Pilot stopped. Try a smaller task.`);
  };

  // A task handed over from the Computer use page (/app/computer) in the main window: same browser profile, so the write reaches this
  // page as a "storage" event, or is waiting in localStorage when the bar loads for the first time. It is used once, then removed.
  const runNow = useRef(null);
  useEffect(() => { runNow.current = run; });
  useEffect(() => {
    if (!bridge) return undefined;
    const take = () => {
      const handed = readHandoff(window.localStorage.getItem(PILOT_HANDOFF_KEY));
      if (!handed) return;
      window.localStorage.removeItem(PILOT_HANDOFF_KEY);
      if (now.current.running) return;
      setTask(handed.task);
      setMode(handed.mode);
      runNow.current(null, handed.task, handed.mode);
    };
    const heard = (event) => { if (event.key === PILOT_HANDOFF_KEY && event.newValue) take(); };
    take();
    window.addEventListener("storage", heard);
    return () => window.removeEventListener("storage", heard);
  }, [bridge]);

  const answerCard = (value) => now.current.resolve?.(value);
  const busy = ["thinking", "acting", "yes", "ask", "turn", "paused"].includes(phase);
  const ended = ["done", "stopped", "error"].includes(phase);
  const reset = () => { setPhase("idle"); setSay(""); setSteps([]); setTask(""); setOpen(false); setTimeout(() => box.current?.focus(), 0); };

  useEffect(() => {
    if (!busy) return undefined;
    const key = (event) => { if (event.key === "Escape" && !card) stop("esc"); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, card, stop]);

  if (bridge === null) {
    return (
      <main ref={frame} className="hw-pilot space-y-2 p-5 text-ink">
        <p className="font-semibold">Pilot works in the Hushwork app for Windows.</p>
        <p className="text-sm text-mute">It looks at your screen and uses the mouse and keyboard for you, so it needs the desktop app. Open the app and press Ctrl+Alt+H.</p>
        <a href="/download/Hushwork.exe" className="inline-flex h-9 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover"><Icon name="Download" size={14} />Get the Windows app</a>
      </main>
    );
  }

  const round = "grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-120";
  return (
    <main ref={frame} className="hw-pilot select-none text-ink">
      <div className="relative flex h-14 items-center gap-3 pl-3 pr-2.5">
        <span aria-hidden="true" data-busy={busy || undefined} className="hw-pilot-orb grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white">H</span>

        {phase === "idle" ? (
          <form onSubmit={run} className="flex min-w-0 flex-1 items-center gap-2">
            <label htmlFor="pilot-task" className="sr-only">What should Hushwork Pilot do?</label>
            <input id="pilot-task" ref={box} autoFocus value={task} onChange={(event) => setTask(event.target.value)} maxLength={600} autoComplete="off" spellCheck={false}
              placeholder={mode === "show" ? "What should I show you how to do?" : "What should Pilot do on your screen?"}
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-mute" />
            <div role="radiogroup" aria-label="Mode" className="flex shrink-0 rounded-full bg-sunken/70 p-0.5 text-[13px]">
              {[["do", "Do it", "Play"], ["show", "Show me", "Eye"]].map(([value, label, icon]) => (
                <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-3 font-medium transition-colors duration-120 ${mode === value ? "bg-raised text-ink shadow-sm" : "text-mute hover:text-ink"}`}>
                  <Icon name={icon} size={13} weight={mode === value ? "fill" : "regular"} />{label}
                </button>
              ))}
            </div>
            <button type="submit" aria-label="Start" disabled={!task.trim()} className={`${round} bg-accent text-on-accent hover:bg-accent-hover disabled:bg-raised disabled:text-mute`}><Icon name="ArrowUp" size={16} weight="bold" /></button>
          </form>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2" aria-live="polite">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium uppercase tracking-wide text-mute">{ended ? "Task" : mode === "show" ? "Showing you" : "Working on"} · <span className="normal-case tracking-normal">{task}</span></p>
              <p key={say} className="hw-pilot-in truncate text-[15px] font-medium">
                {phase === "done" ? <Icon name="CircleCheck" size={15} weight="fill" className="mr-1.5 inline -translate-y-px text-success" /> : phase === "error" ? <Icon name="CircleAlert" size={15} className="mr-1.5 inline -translate-y-px text-error" /> : null}
                {phase === "done" ? "Done" : say}
              </p>
            </div>
            {steps.length > 0 && <span className="shrink-0 rounded-full bg-sunken/70 px-2 py-0.5 font-mono text-[11px] text-mute">Step {steps.length + (busy ? 1 : 0)}</span>}
            {busy ? (
              <button type="button" onClick={() => stop("button")} className="flex h-9 shrink-0 items-center gap-2 rounded-full bg-raised pl-3 pr-3.5 text-[13px] font-semibold hover:bg-error/20 hover:text-error" title="Stop (or press Esc twice). Moving the mouse pauses Pilot.">
                <Icon name="Square" size={11} weight="fill" />Stop<kbd className="hidden font-mono text-[10px] font-normal text-mute sm:inline">Esc Esc</kbd>
              </button>
            ) : (
              <button type="button" onClick={reset} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-raised px-3.5 text-[13px] font-semibold hover:bg-line"><Icon name="Plus" size={13} />New task</button>
            )}
          </div>
        )}
        <button type="button" aria-label="Hide Pilot" title="Hide (Ctrl+Alt+H)" onClick={() => { stop("hidden"); native("hide"); }} className={`${round} text-mute hover:bg-raised hover:text-ink`}><Icon name="X" size={15} /></button>
        {(phase === "thinking" || phase === "acting") && <span aria-hidden="true" data-acting={phase === "acting" || undefined} className="hw-pilot-line" />}
      </div>

      {phase === "idle" && !task && (
        <div className="flex flex-wrap gap-1.5 px-3 pb-3 pl-14">
          {IDEAS.map(([idea, ideaMode]) => (
            <button key={idea} type="button" onClick={() => { setTask(idea); setMode(ideaMode); box.current?.focus(); }} className="rounded-full bg-sunken/60 px-3 py-1 text-xs text-mute transition-colors duration-120 hover:bg-raised hover:text-ink">{idea}</button>
          ))}
        </div>
      )}

      {card && (
        <div className="hw-pilot-in border-t border-line px-3 py-3 pl-14">
          {card.kind === "yes" && (
            <section aria-labelledby="pilot-yes">
              <h2 id="pilot-yes" className="text-[15px] font-semibold">Allow Pilot to {card.text}?</h2>
              <p className="mt-0.5 text-[13px] text-mute">{card.say ? `${card.say}. ` : ""}This may send, change or delete something, so Pilot waits for you. Check the screen first.</p>
              <div className="mt-2.5 flex gap-2">
                <button type="button" onClick={() => answerCard(true)} className="h-9 rounded-full bg-accent px-4 text-[13px] font-semibold text-on-accent hover:bg-accent-hover">Allow</button>
                <button type="button" onClick={() => answerCard(false)} className="h-9 rounded-full bg-raised px-4 text-[13px] font-semibold hover:bg-line">Stop</button>
              </div>
            </section>
          )}
          {card.kind === "paused" && (
            <section aria-labelledby="pilot-paused">
              <h2 id="pilot-paused" className="text-[15px] font-semibold">You have the mouse</h2>
              <p className="mt-0.5 text-[13px] text-mute">Pilot is paused while you use the computer. Do what you need, then press Resume and it carries on from what is on the screen.</p>
              <div className="mt-2.5 flex gap-2">
                <button type="button" autoFocus onClick={() => answerCard(true)} className="flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-[13px] font-semibold text-on-accent hover:bg-accent-hover"><Icon name="Play" size={12} weight="fill" />Resume</button>
                <button type="button" onClick={() => stop("button")} className="h-9 rounded-full bg-raised px-4 text-[13px] font-semibold hover:bg-line">Stop</button>
              </div>
            </section>
          )}
          {card.kind === "ask" && (
            <form onSubmit={(event) => { event.preventDefault(); if (answer.trim()) { answerCard(answer.trim()); setAnswer(""); } }}>
              <p className="text-[15px] font-semibold">{card.text}</p>
              <p className="mt-0.5 text-[12px] text-mute">Never type a password or card number here. Type those on the screen yourself, then answer “done”.</p>
              <div className="mt-2.5 flex items-center gap-2 rounded-full bg-sunken/70 p-1 pl-4">
                <input aria-label="Your answer" autoFocus value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={400} className="h-8 min-w-0 flex-1 bg-transparent text-sm" placeholder="Your answer" />
                <button type="submit" disabled={!answer.trim()} className="h-8 rounded-full bg-accent px-4 text-[13px] font-semibold text-on-accent disabled:opacity-50">Answer</button>
              </div>
            </form>
          )}
          {card.kind === "turn" && (
            <section>
              <p className="text-[15px] font-semibold"><span className="text-accent-text">Your turn.</span> {card.text}</p>
              <p className="mt-0.5 text-[12px] text-mute">The purple circle on your screen shows where.</p>
              <button type="button" onClick={() => answerCard(true)} className="mt-2.5 flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-[13px] font-semibold text-on-accent hover:bg-accent-hover">Done, next step<Icon name="ArrowRight" size={13} /></button>
            </section>
          )}
        </div>
      )}

      {ended && phase !== "stopped" && say && phase === "done" && (
        <div className="hw-pilot-in border-t border-line px-3 py-3 pl-14">
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{say}</p>
          <button type="button" onClick={() => { navigator.clipboard?.writeText(say).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {}); }} className="mt-2 flex items-center gap-1.5 text-xs text-mute hover:text-ink">
            <Icon name={copied ? "Check" : "Copy"} size={12} />{copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {phase === "error" && (
        <div className="hw-pilot-in flex items-center gap-2 border-t border-line px-3 py-2.5 pl-14 text-[13px]">
          <span className="min-w-0 flex-1 text-mute">Pilot stopped here.</span>
          <button type="button" onClick={() => run(null, task)} className="flex h-8 items-center gap-1.5 rounded-full bg-raised px-3 font-semibold hover:bg-line"><Icon name="RotateCcw" size={12} />Try again</button>
        </div>
      )}

      {steps.length > 0 && (phase !== "idle") && (
        <div className="border-t border-line px-3 py-2 pl-14">
          <button type="button" aria-expanded={open} onClick={() => setOpen((was) => !was)} className="flex items-center gap-1 text-xs text-mute hover:text-ink">
            <Icon name="ChevronDown" size={12} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />{open ? "Hide steps" : `See ${steps.length} step${steps.length === 1 ? "" : "s"}`}
          </button>
          {open && (
            <ol className="mt-2 max-h-44 space-y-1.5 overflow-auto pb-1">
              {steps.map((step, index) => (
                <li key={index} className="flex items-start gap-2 text-[13px]">
                  <span className={`mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full ${step.result.startsWith("failed") || step.result.startsWith("refused") ? "bg-error/15 text-error" : "bg-accent-subtle text-accent-text"}`}><Icon name={KIND_ICON[step.action.action] ?? "Check"} size={11} /></span>
                  <span className="min-w-0 flex-1 truncate">{stepWords(step)}</span>
                  {(step.result.startsWith("failed") || step.result.startsWith("refused")) && <span className="shrink-0 text-[11px] text-error">{step.result.split(":")[0]}</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </main>
  );
}
