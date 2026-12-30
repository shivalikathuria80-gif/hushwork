"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { call } from "../dev/bits";
import { chatDecide, chatStep, chatTool } from "@/lib/actions/chat";
import { CHAT_LIMITS, cardFor, findTool, needsYes, unfinished, unproven } from "@/lib/chat/brain";
import { makeFolder, openScratch } from "@/lib/chat/folder";
import { ATTACHED, runPageTool } from "@/lib/chat/page-tools";
import { openStore } from "@/lib/chat/store";

// The engine of the chat. One message from the person starts a loop: ask the AI for the next step, run the tools it wants, show the results to it, again,
// until it answers without asking for a tool. Everything that changes the person's folder or sends something stops at a card and waits for them.
const STEPS_MAX = 24; // then it pauses and offers Continue, so a confused AI cannot use up the whole day's allowance
const WAITS_MAX = 8;
// mode: "standard" (you lead) or "proactive" (the always-on agent leads: it looks across the apps first and offers next moves).
const fresh = (mode = "standard") => ({ id: crypto.randomUUID(), title: "", at: 0, messages: [], plan: [], folder: null, skill: "", mode });
// What a tool call would put in front of other people, and what the numbers in it are checked against.
const wordsOf = ({ name, args }) => (name === "write_file" ? args.content : name === "edit_file" ? args.replace : name === "do_in_app" ? `${args.title ?? ""}\n${args.details ?? ""}` : "");
const evidence = (messages) => messages.filter((one) => one.role !== "assistant").map((one) => one.content);
const tooMuch = "This is a long job, so it paused. Press Continue to go on.";

export function useChat(userId) {
  const store = useMemo(() => openStore(userId), [userId]);
  const [chat, setChat] = useState(null); // null until the browser is ready
  const [chats, setChats] = useState([]);
  const [folder, setFolder] = useState(null); // the opened folder's tools, or null
  const [locked, setLocked] = useState(null); // a folder from before that the browser wants a click for
  const [status, setStatus] = useState(null); // { text, until? } while it works
  const [problem, setProblem] = useState(null); // { text, more } more = Continue makes sense
  const [card, setCard] = useState(null); // the approval that is waiting
  const now = useRef({ chat: null, folder: null, scratch: null, stop: null, allowAll: false, answer: null });

  const show = useCallback((change) => { now.current.chat = { ...now.current.chat, ...change }; setChat(now.current.chat); }, []);
  const keep = useCallback(async () => {
    try { await store.save({ ...now.current.chat, at: Date.now() }); setChats(await store.list()); } catch { /* private window: the chat still works, it is just not kept */ }
  }, [store]);

  const takeFolder = useCallback((handle) => {
    now.current.folder = handle ? makeFolder(handle) : null;
    now.current.allowAll = false;
    setFolder(now.current.folder); setLocked(null);
    if (now.current.chat) show({ folder: handle });
  }, [show]);

  const open = useCallback(async (next) => {
    now.current.stop?.abort(); now.current.answer?.(false);
    try { localStorage.setItem("hushwork-chat-mode", next.mode === "proactive" ? "proactive" : "standard"); } catch { /* private window */ }
    now.current.chat = next; now.current.folder = null; now.current.scratch = null; now.current.allowAll = false;
    setChat(next); setFolder(null); setLocked(null); setProblem(null); setStatus(null); setCard(null);
    if (!next.folder) return;
    const allowed = await next.folder.queryPermission?.({ mode: "readwrite" }).catch(() => "denied");
    if (now.current.chat?.id !== next.id) return;
    if (allowed === "granted") takeFolder(next.folder); else setLocked(next.folder);
  }, [takeFolder]);

  useEffect(() => {
    let gone = false;
    // The mode last used in this browser, or the one a link asks for (/app?mode=agent).
    const asked = new URL(window.location.href).searchParams.get("mode");
    let last = null; try { last = localStorage.getItem("hushwork-chat-mode"); } catch { /* private window */ }
    queueMicrotask(() => { if (!gone) open(fresh(asked === "agent" ? "proactive" : asked === "chat" ? "standard" : last === "proactive" ? "proactive" : "standard")); });
    store.list().then((list) => { if (!gone) setChats(list); }).catch(() => {});
    // The Windows app hands over a folder that was dropped on it or opened with it (desktop/Hushwork.cs).
    const bridge = window.chrome?.webview;
    const handed = (event) => { const handle = event.additionalObjects?.[0]; if (handle?.kind === "directory") takeFolder(handle); };
    bridge?.addEventListener("message", handed);
    bridge?.postMessage("hushwork:ready");
    const state = now.current;
    return () => { gone = true; state.stop?.abort(); bridge?.removeEventListener("message", handed); };
  }, [open, store, takeFolder]);

  const pickFolder = useCallback(async () => {
    if (!window.showDirectoryPicker) { setProblem({ text: "This browser cannot open folders. Use Chrome or Edge on a computer, or the Hushwork app for Windows. You can still attach files here." }); return; }
    try { takeFolder(await window.showDirectoryPicker({ id: "hushwork", mode: "readwrite" })); await keep(); } catch { /* they closed the window */ }
  }, [keep, takeFolder]);
  const unlockFolder = useCallback(async (handle = now.current.chat?.folder) => {
    if ((await handle?.requestPermission?.({ mode: "readwrite" }).catch(() => "denied")) === "granted") takeFolder(handle);
  }, [takeFolder]);

  // Shows a card and waits for the person. "all" means: do not ask again for changes in this folder, in this chat, until the page is closed.
  const ask = useCallback((next) => {
    if (now.current.stop?.signal.aborted) return Promise.resolve(false);
    if (now.current.allowAll && ["write", "move", "delete"].includes(next.kind) && !next.always) return Promise.resolve(true);
    return new Promise((resolve) => {
      now.current.answer = (answer) => { now.current.answer = null; setCard(null); if (answer === "all") now.current.allowAll = true; resolve(answer === "all" || answer === true); };
      setCard(next);
    });
  }, []);

  const runTool = useCallback(async ({ name, args }, messages, signal, doubt) => {
    const askAbout = (next) => ask(doubt.length ? { ...next, doubt } : next);
    const tool = findTool(name);
    if (tool.where === "page") {
      now.current.scratch ??= await openScratch(now.current.chat.id);
      return runPageTool(name, args, { folder: now.current.folder, scratch: now.current.scratch, plan: (plan) => show({ plan }) }, askAbout, signal);
    }
    const input = { name, args, messages, tzOffset: -new Date().getTimezoneOffset() };
    const yesFirst = needsYes(tool, args);
    if (yesFirst && !(await ask({ kind: "ask", ...cardFor(tool, args) }))) return { text: "The person said no.", refused: true };
    let result = await call(() => chatTool({ ...input, approved: yesFirst }));
    if (result?.ask) {
      if (!(await ask({ kind: "ask", ...result.ask }))) return { text: "The person said no.", refused: true };
      result = await call(() => chatTool({ ...input, approved: true }));
    }
    if (result?.approve) {
      const { runId, step, title, willDo } = result.approve;
      const yes = await askAbout({ kind: "send", title, body: willDo });
      if (signal.aborted) return { text: "Stopped by the person before they answered. It was NOT done; it still waits on the Runs page.", refused: true };
      const done = await call(() => chatDecide({ runId, step, seen: willDo, yes }));
      if (!yes) return { text: "The person said no, so it was not done. Ask what they want changed.", refused: true };
      return done?.error ? { text: `It was not done: ${done.error}`, failed: true } : { text: `Done. ${done?.result ?? ""} ${done?.note ?? ""}`.trim() };
    }
    return result?.error ? { text: result.error, failed: true } : { text: result?.text || "Done." };
  }, [ask, show]);

  const work = useCallback(async () => {
    const stop = new AbortController();
    now.current.stop = stop;
    const here = now.current.chat.id;
    const mine = () => !stop.signal.aborted && now.current.chat.id === here;
    const add = (message) => show({ messages: [...now.current.chat.messages, message] });
    const pause = (seconds) => new Promise((resolve) => { const timer = setTimeout(resolve, seconds * 1000); stop.signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true }); });
    let ended = null; let waits = 0; let step = 0; let missing = []; let checked = false; let sums = 0;
    setProblem(null);
    for (; step < STEPS_MAX && mine(); step += 1) {
      setStatus({ text: "Thinking" });
      const { messages, plan, skill } = now.current.chat;
      const at = now.current.folder;
      const top = at ? await at.list("").catch(() => []) : [];
      const answer = await call(async () => chatStep({
        mode: now.current.chat.mode === "proactive" ? "proactive" : "standard", missing, messages: messages.map(({ role, content, tool_calls, tool_call_id }) => ({ role, content, tool_calls, tool_call_id })), plan, skill,
        now: `${new Date().toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" })}, ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
        folder: at ? { name: at.name, files: top.map((row) => row.split("  ")[0]) } : null, ownSkills: at ? await at.playbooks() : [],
      }));
      if (!mine()) break;
      if (answer?.error) {
        if (answer.retryAfter && answer.retryAfter <= 90 && waits < WAITS_MAX) { waits += 1; step -= 1; setStatus({ text: "Waiting for the AI's free allowance", until: Date.now() + answer.retryAfter * 1000 }); await pause(answer.retryAfter + 1); continue; }
        ended = { text: answer.retryAfter > 90 ? `${answer.error} It has room again in about ${Math.ceil(answer.retryAfter / 60)} minutes.` : answer.error, more: !["sensitive", "off", "auth", "paused", "limit_day", "empty"].includes(answer.why) };
        break;
      }
      const calls = answer.calls ?? [];
      if (!calls.length && !answer.cutOff && !checked) { // done? check it against what was asked, once
        checked = true;
        const start = messages.findLastIndex((one) => one.role === "user");
        const worked = messages.slice(start + 1);
        missing = worked.length ? [...unfinished({ asked: messages[start].content, files: worked.flatMap((one) => one.files ?? []), plan }), ...(unproven(answer.content, evidence(messages)).length ? ["numbers"] : [])] : [];
        if (missing.length) continue;
      }
      missing = [];
      add({ role: "assistant", content: answer.content ?? "", ...(calls.length ? { tool_calls: calls.map((one) => ({ id: one.id, type: "function", function: { name: one.name, arguments: JSON.stringify(one.args) } })) } : {}) });
      if (!calls.length) { if (answer.cutOff) ended = { text: "The answer was cut short.", more: true }; break; }
      const last = now.current.chat.messages.slice(0, -1).findLast((one) => one.role === "assistant" && one.tool_calls)?.tool_calls.at(-1)?.function;
      for (const one of calls) { // one after another, so cards come one at a time and a later step sees what an earlier one wrote
        if (!mine()) break;
        setStatus({ tool: one });
        const doubt = unproven(wordsOf(one), evidence(now.current.chat.messages));
        // An answer that hit its length limit has half a file in its last call: never write that.
        const result = answer.cutOff && one === calls.at(-1)
          ? { text: "Not done: your request was cut off because it was too long. Do it again in smaller parts (write_file with append).", failed: true }
          : one === calls[0] && last?.name === one.name && last.arguments === JSON.stringify(one.args)
          ? { text: "You just did exactly this. Doing it again gives the same answer: do it another way.", failed: true }
          : doubt.length && sums < 2 && ++sums
          ? { text: `Not done: no tool returned these numbers: ${doubt.join(", ")}. Work them out with run_code (files[path].records), then do this again with its results. If one is an assumption of yours, say so next to it.`, failed: true }
          : await runTool(one, now.current.chat.messages, stop.signal, doubt);
        if (now.current.chat.id !== here) return;
        add({ role: "tool", tool_call_id: one.id, content: result.text.slice(0, CHAT_LIMITS.toolChars + 400), ...(result.files ? { files: result.files } : {}), ...(result.moved ? { moved: result.moved } : {}), ...(result.failed ? { failed: true } : {}), ...(result.refused ? { refused: true } : {}) });
      }
      await keep();
    }
    if (now.current.chat.id !== here || now.current.stop !== stop) return;
    now.current.stop = null;
    setStatus(null);
    setProblem(stop.signal.aborted ? { text: "Stopped.", more: true } : step >= STEPS_MAX ? { text: tooMuch, more: true } : ended);
    await keep();
  }, [keep, runTool, show]);

  const send = useCallback(async (text, files = []) => {
    if (now.current.stop || !now.current.chat) return false;
    const names = [];
    try {
      if (files.length) {
        now.current.scratch ??= await openScratch(now.current.chat.id);
        for (const file of files) { const name = `${ATTACHED}${file.name.replace(/[<>:"/\\|?*]/g, "-").replace(/^\.+|[. ]+$/g, "")}`; await now.current.scratch.write(name, file); names.push(name); }
      }
    } catch (problem) { setProblem({ text: problem?.message || "That file could not be attached." }); return false; }
    const content = `${text.trim()}${names.length ? `\n\n(Attached files: ${names.join(", ")})` : ""}`;
    show({ title: now.current.chat.title || text.trim().slice(0, 70) || "Files", plan: [], messages: [...now.current.chat.messages, { role: "user", content }] });
    keep();
    work();
    return true;
  }, [keep, show, work]);

  const getFile = useCallback(async (path) => {
    now.current.scratch ??= await openScratch(now.current.chat.id);
    return (now.current.folder && !path.startsWith(ATTACHED) ? now.current.folder : now.current.scratch).file(path);
  }, []);

  return {
    chat, chats, folder, locked, status, problem, card, busy: status !== null,
    send, getFile, pickFolder, unlockFolder: () => unlockFolder(), dropFolder: unlockFolder, setProblem,
    closeFolder: () => { takeFolder(null); keep(); },
    stop: () => { now.current.stop?.abort(); now.current.answer?.(false); },
    more: () => { if (!now.current.stop) work(); },
    decide: (answer) => now.current.answer?.(answer),
    setSkill: (skill) => show({ skill }),
    newChat: (mode = now.current.chat?.mode) => open({ ...fresh(mode), folder: now.current.folder ? now.current.chat.folder : null }),
    openChat: (one) => open(one),
    async removeChat(id) { await store.remove(id).catch(() => {}); setChats(await store.list().catch(() => [])); if (now.current.chat.id === id) open(fresh()); },
  };
}
