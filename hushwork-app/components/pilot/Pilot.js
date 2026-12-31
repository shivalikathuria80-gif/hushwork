"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Btn } from "../ui";
import { Icon } from "../icons";

// Hushwork Pilot: the small bar at the top of the screen in the Hushwork app for Windows (Ctrl+Alt+H opens it). The person types a task;
// Pilot looks at the screen, decides ONE step (app/api/pilot/route.js), and the Windows app does it with its own purple cursor (desktop/Hushwork.cs).
// Then it looks again. "Show me" points at the next thing instead of doing it, so the person learns.
//
// Stops: the Stop button, Esc twice, or moving the mouse while Pilot is working (the Windows app watches for that). Sending, deleting, paying,
// posting and the like always wait for "Allow this step". The loop lives here; the server only answers one step at a time and keeps nothing.
const STEPS = 40;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const STOP_WORDS = { mouse: "You moved the mouse, so Pilot stopped.", esc: "You pressed Esc twice, so Pilot stopped.", button: "Stopped.", hidden: "Pilot was closed, so it stopped." };
const noChange = () => () => {};
const IDEAS = ["Open Notepad and write a shopping list: eggs, milk, bread", "Find the Wi-Fi settings", "Show me how to change my desktop background"];

export default function Pilot() {
  // The Windows app's bridge: undefined while the server draws the page, null when this is not the Windows app.
  const bridge = useSyncExternalStore(noChange, () => window.chrome?.webview ?? null, () => undefined);
  const [task, setTask] = useState("");
  const [mode, setMode] = useState("do");
  const [phase, setPhase] = useState("idle"); // idle | running | yes | ask | turn | done | stopped | error
  const [say, setSay] = useState("");
  const [card, setCard] = useState(null);
  const [answer, setAnswer] = useState("");
  const [steps, setSteps] = useState([]);
  const [showSteps, setShowSteps] = useState(false);
  const now = useRef({ stopped: false, waiting: new Map(), next: 1, resolve: null });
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

  const stop = useCallback((why = "button") => {
    if (now.current.stopped) return;
    now.current.stopped = true;
    now.current.resolve?.(null);
    window.chrome?.webview?.postMessage({ pilot: "disarm", id: 0 });
    window.chrome?.webview?.postMessage({ pilot: "clear", id: 0 });
    setCard(null);
    setSay(STOP_WORDS[why] ?? STOP_WORDS.button);
    setPhase((was) => (was === "done" || was === "error" ? was : "stopped"));
  }, []);

  useEffect(() => {
    const view = bridge;
    if (!view) return undefined;
    const heard = (event) => {
      const said = event.data;
      if (!said || typeof said !== "object") return;
      if (said.pilot === "reply") { const resolve = now.current.waiting.get(said.id); now.current.waiting.delete(said.id); resolve?.(said); }
      if (said.pilot === "stop") stop(said.why);
      if (said.pilot === "focus") box.current?.focus();
    };
    view.addEventListener("message", heard);
    view.postMessage({ pilot: "hello", id: 0 });
    return () => view.removeEventListener("message", heard);
  }, [bridge, stop]);

  // The window is as tall as what it shows.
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

  const run = async (event) => {
    event?.preventDefault();
    const job = task.trim();
    if (!job || phase === "running") return;
    now.current.stopped = false;
    const history = [];
    let note = "";
    setSteps([]);
    setSay(mode === "show" ? "Looking at your screen…" : "Looking at your screen. Move the mouse or press Esc twice to stop.");
    setPhase("running");
    const arm = () => (mode === "do" ? native("arm") : Promise.resolve());
    const add = (action, result) => { history.push({ action, result }); setSteps((list) => [...list, { action, result }]); };
    await arm();
    for (let i = 0; i < STEPS; i++) {
      if (now.current.stopped) return;
      const shot = await native("shot");
      if (now.current.stopped) return;
      if (!shot.ok) { setSay(`Pilot could not see the screen (${shot.error}).`); setPhase("error"); native("disarm"); return; }
      let data;
      try {
        const response = await fetch("/api/pilot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task: job, mode, history, note, screen: { image: shot.image, width: shot.width, height: shot.height } }) });
        data = await response.json().catch(() => ({ error: "The server's answer could not be read." }));
      } catch {
        data = { error: "No internet connection." };
      }
      note = "";
      if (now.current.stopped) return;
      if (data.error) { native("disarm"); setSay(data.error); setPhase("error"); return; }
      const { action, ask } = data;
      setSay(action.say || action.text || "");
      if (action.action === "done") { native("disarm"); native("clear"); setSay(action.text); setPhase("done"); return; }
      if (action.action === "ask") {
        native("disarm");
        const said = await waitFor({ kind: "ask", text: action.text }, "ask");
        if (said === null) return;
        note = said;
        add(action, "asked the person");
        setPhase("running"); await arm(); continue;
      }
      if (ask === "blocked") { add(action, "refused: that looks like a password, card number or key; ask the person to type it"); continue; }
      if (ask) {
        native("disarm");
        const yes = await waitFor({ kind: "yes", text: ask, say: action.say }, "yes");
        if (!yes) { if (!now.current.stopped) stop("button"); return; }
        setPhase("running"); await arm();
      }
      if (action.action === "wait") { add(action, "waited"); await sleep(action.seconds * 1000); continue; }
      const done = await native("act", { action });
      if (now.current.stopped) return;
      if (action.action === "point" && mode === "show") {
        const went = await waitFor({ kind: "turn", text: action.say }, "turn");
        native("clear");
        if (went === null) return;
        add(action, "the person did it");
        setPhase("running"); setSay("Looking again…"); await sleep(500);
        continue;
      }
      add(action, done.ok ? "done" : `failed: ${done.error ?? "unknown"}`);
      await sleep(action.action === "type" ? 500 : 900); // let the screen catch up
    }
    native("disarm");
    setSay(`That took ${STEPS} steps, so Pilot stopped. Try a smaller task.`);
    setPhase("error");
  };

  const answerCard = (value) => now.current.resolve?.(value);
  const busy = ["running", "yes", "ask", "turn"].includes(phase);

  useEffect(() => {
    if (!busy) return undefined;
    const key = (event) => { if (event.key === "Escape") stop("esc"); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [busy, stop]);

  return (
    <main ref={frame} className="select-none bg-surface text-ink">
      {bridge === null ? (
        <div className="space-y-2 p-5">
          <p className="font-semibold">Pilot works in the Hushwork app for Windows.</p>
          <p className="text-sm text-mute">It looks at your screen and uses the mouse and keyboard for you, so it needs the desktop app. Open the app and press Ctrl+Alt+H.</p>
          <Btn size="sm" href="/download/Hushwork.exe" icon="Download">Get the Windows app</Btn>
        </div>
      ) : (
        <>
          <form onSubmit={run} className="flex items-center gap-2 p-2.5">
            <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-sm font-bold text-on-accent ${busy ? "hw-pulse-dot" : ""}`}>H</span>
            <label htmlFor="pilot-task" className="sr-only">What should Pilot do?</label>
            <input id="pilot-task" ref={box} autoFocus value={task} disabled={busy} onChange={(event) => setTask(event.target.value)} maxLength={600} autoComplete="off" placeholder={mode === "show" ? "Hushwork Pilot: what should I show you?" : "Hushwork Pilot: what should I do on your screen?"} className="h-10 min-w-0 flex-1 rounded-xl bg-transparent px-2 text-[15px] outline-none placeholder:text-mute disabled:opacity-70" />
            {!busy && (
              <div role="radiogroup" aria-label="Mode" className="flex shrink-0 rounded-xl bg-raised p-0.5 text-sm">
                {[["do", "Do it"], ["show", "Show me"]].map(([value, label]) => (
                  <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)} className={`h-9 rounded-[9px] px-3 font-medium transition-colors ${mode === value ? "bg-surface text-ink shadow-sm" : "text-mute hover:text-ink"}`}>{label}</button>
                ))}
              </div>
            )}
            {busy ? (
              <Btn size="sm" variant="secondary" icon="Stop" onClick={() => stop("button")}>Stop <kbd className="ml-1 hidden font-mono text-xs text-mute sm:inline">Esc Esc</kbd></Btn>
            ) : (
              <Btn size="sm" type="submit" icon="ArrowUp" disabled={!task.trim()} aria-label="Start">Go</Btn>
            )}
            <button type="button" aria-label="Hide Pilot" onClick={() => { stop("hidden"); native("hide"); }} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-mute hover:bg-raised hover:text-ink"><Icon name="X" size={16} /></button>
          </form>

          {phase === "idle" && (
            <div className="flex flex-wrap gap-1.5 px-3 pb-3">
              {IDEAS.map((idea) => <button key={idea} type="button" onClick={() => { setTask(idea); if (idea.startsWith("Show me")) setMode("show"); box.current?.focus(); }} className="rounded-full border border-line px-3 py-1 text-xs text-mute hover:border-accent-edge hover:text-ink">{idea}</button>)}
            </div>
          )}

          {phase !== "idle" && (
            <div className="space-y-2 border-t border-line px-3 py-2.5 text-sm" aria-live="polite">
              {(phase === "running" || phase === "done" || phase === "stopped" || phase === "error") && say && (
                <p className="flex items-start gap-2">
                  {phase === "running" ? <Icon name="Loader2" size={16} className="hw-spin mt-0.5 shrink-0 text-accent-text" /> : <Icon name={phase === "done" ? "CircleCheck" : phase === "error" ? "CircleAlert" : "Stop"} size={16} className={`mt-0.5 shrink-0 ${phase === "done" ? "text-success" : phase === "error" ? "text-error" : "text-mute"}`} />}
                  <span className="min-w-0 whitespace-pre-wrap break-words">{say}</span>
                </p>
              )}

              {card?.kind === "yes" && (
                <section aria-labelledby="pilot-yes" className="rounded-xl border border-accent-edge bg-accent-subtle p-3">
                  <h2 id="pilot-yes" className="font-semibold">Pilot wants to {card.text}.</h2>
                  {card.say && <p className="mt-1 text-mute">{card.say}</p>}
                  <p className="mt-1 text-xs text-mute">Check the screen first. This step may send, change or delete something.</p>
                  <div className="mt-2.5 flex gap-2"><Btn size="sm" onClick={() => answerCard(true)}>Allow this step</Btn><Btn size="sm" variant="ghost" onClick={() => answerCard(false)}>Stop</Btn></div>
                </section>
              )}

              {card?.kind === "ask" && (
                <form onSubmit={(event) => { event.preventDefault(); if (answer.trim()) { answerCard(answer.trim()); setAnswer(""); } }} className="rounded-xl border border-accent-edge bg-accent-subtle p-3">
                  <p className="font-semibold">{card.text}</p>
                  <p className="mt-1 text-xs text-mute">Never type a password or card number here. Type those on the screen yourself, then answer “done”.</p>
                  <div className="mt-2 flex gap-2">
                    <input aria-label="Your answer" autoFocus value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={400} className="h-10 min-w-0 flex-1 rounded-xl border border-field bg-surface px-3 outline-none focus:border-accent" />
                    <Btn size="sm" type="submit" disabled={!answer.trim()}>Answer</Btn><Btn size="sm" variant="ghost" onClick={() => stop("button")}>Stop</Btn>
                  </div>
                </form>
              )}

              {card?.kind === "turn" && (
                <section className="rounded-xl border border-accent-edge bg-accent-subtle p-3">
                  <p className="font-semibold"><span className="text-accent-text">Your turn:</span> {card.text}</p>
                  <div className="mt-2.5 flex gap-2"><Btn size="sm" onClick={() => answerCard(true)} iconRight="ArrowRight">I did it, next</Btn><Btn size="sm" variant="ghost" onClick={() => stop("button")}>Stop</Btn></div>
                </section>
              )}

              {steps.length > 0 && (
                <div>
                  <button type="button" aria-expanded={showSteps} onClick={() => setShowSteps((open) => !open)} className="flex items-center gap-1 text-xs text-mute hover:text-ink">
                    <Icon name="ChevronDown" size={12} className={showSteps ? "rotate-180" : ""} /> {steps.length} step{steps.length === 1 ? "" : "s"}
                  </button>
                  {showSteps && (
                    <ol className="mt-1.5 max-h-40 space-y-0.5 overflow-auto font-mono text-xs text-mute">
                      {steps.map((step, index) => <li key={index} className="truncate">{index + 1}. {step.action.action}{step.action.target ? ` “${step.action.target}”` : ""}{step.action.action === "type" ? ` “${step.action.text.slice(0, 40)}”` : ""}{step.action.keys ? ` ${step.action.keys}` : ""} · {step.result}</li>)}
                    </ol>
                  )}
                </div>
              )}

              {!busy && (
                <div className="flex gap-2 pt-0.5">
                  <Btn size="sm" variant="secondary" icon="Plus" onClick={() => { setPhase("idle"); setSay(""); setSteps([]); setTask(""); box.current?.focus(); }}>New task</Btn>
                  {phase !== "done" && task.trim() && <Btn size="sm" variant="ghost" icon="RotateCcw" onClick={() => run()}>Try again</Btn>}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}
