"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Btn } from "../../ui";
import { Icon } from "../../icons";
import { FillContext } from "../Workspace";
import { CATEGORIES, SKILLS, findSkill } from "@/lib/chat/skills";
import { CHAT_LIMITS, nextMoves } from "@/lib/chat/brain";
import Markdown from "./Markdown";
import Approval from "./Approval";
import { BotEditor, DeskPanel, DeskRail } from "./Desk";
import { useChat } from "./useChat";

// The agent desk (/app). useChat.js does the work; this file only shows it. Three columns: channels and bots (Desk.js), the conversation, and
// "Needs you" with the task list (Desk.js). The Agent channel is the focus: it goes first, looks across the connected apps and prepares the work.
// Below 1024px the left column, and below 1536px the right one, open as drawers from the top bar. `aiName` = which AI company reads the chat.
const IDEAS = ["bank-reconcile", "contract-review", "tidy-folder", "presentation"];
const base = (path) => String(path ?? "").split("/").at(-1);
const many = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

// One tool call in plain words: [icon, words].
function describe({ name, args = {} }) {
  switch (name) {
    case "update_plan": return ["ListChecks", "Updated the plan"];
    case "list_files": return ["Folder", `Looked in ${args.path ? args.path : "the folder"}`];
    case "search_files": return ["Search", `Searched for "${args.query ?? ""}"`];
    case "read_file": return ["FileText", `Read ${base(args.path)}${args.from ? " (next part)" : ""}`];
    case "write_file": return ["PenLine", `${args.append ? "Added to" : "Wrote"} ${base(args.path)}`];
    case "edit_file": return ["Pencil", `Edited ${base(args.path)}`];
    case "move_files": return ["FolderInput", `Moved ${many(args.moves?.length ?? 0, "file")}`];
    case "delete_files": return ["Trash", `Moved ${many(args.paths?.length ?? 0, "file")} to the bin`];
    case "run_code": return ["Code", args.files?.length ? `Worked out numbers from ${args.files.map(base).slice(0, 3).join(", ")}` : "Did the maths"];
    case "use_skill": return ["Brain", `Opened the playbook: ${findSkill(args.id)?.name ?? args.id}`];
    case "read_app": return ["Eye", `Looked in ${String(args.app ?? "an app").replace("_", " ")}`];
    case "read_web": return ["Search", `Read ${URL.canParse(args.url) ? new URL(args.url).host : "a web page"}`];
    case "do_in_app": return ["Send", String(args.title ?? "Prepared a step in an app").slice(0, 80)];
    case "create_agent": return ["Bot", "Made an agent"];
    case "scan_apps": return ["Radar", "Looked across your connected apps"];
    case "create_workflow": return ["Workflow", "Saved a workflow"];
    case "remember": return ["Brain", `Remembered: ${String(args.name ?? "a fact").slice(0, 60)}`];
    case "add_invoice": return ["Receipt", `Added an invoice for ${String(args.client_name ?? "a client").slice(0, 50)} to Get Paid`];
    case "add_task": return ["ListChecks", `Added a task: ${String(args.title ?? "").slice(0, 60)}`];
    case "update_task": return ["ListChecks", `Updated a task${args.status ? `: ${String(args.status).replace("_", " ")}` : ""}`];
    case "create_bot": return ["Bot", `Made the bot ${String(args.name ?? "").slice(0, 40)}`];
    default: return ["Workflow", "Looked at your agents and runs"];
  }
}

// The flat list of messages → turns: what the person said, then text, groups of steps, and the files that came out.
function toTurns(messages) {
  const turns = []; const answers = new Map(messages.filter((one) => one.role === "tool").map((one) => [one.tool_call_id, one]));
  for (const one of messages) {
    if (one.role === "user") { turns.push({ said: one.content, parts: [], files: [] }); continue; }
    const turn = turns.at(-1);
    if (one.role !== "assistant" || !turn) continue;
    if (one.content) turn.parts.push({ text: one.content });
    for (const call of one.tool_calls ?? []) {
      if (!turn.parts.at(-1)?.steps) turn.parts.push({ steps: [] });
      let args = {};
      try { args = JSON.parse(call.function.arguments); } catch { /* shown without its details */ }
      const answer = answers.get(call.id);
      turn.parts.at(-1).steps.push({ id: call.id, name: call.function.name, args, answer });
      if (answer?.moved) for (const one of turns) one.files = one.files.map((file) => answer.moved[file] ?? file); // the card follows a file that was moved
      for (const file of answer?.files ?? []) if (!turn.files.includes(file)) turn.files.push(file);
    }
  }
  return turns;
}

function Steps({ steps, live }) {
  const wrong = steps.filter((step) => step.answer?.failed).length;
  return (
    <details open={live || undefined} className="group/steps rounded-2xl border border-line bg-surface">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-2 text-sm text-mute hover:text-ink [&::-webkit-details-marker]:hidden">
        <Icon name="ChevronDown" size={16} className="-rotate-90 group-open/steps:rotate-0" />{many(steps.length, "step")}{wrong ? `, ${wrong} did not work the first time` : ""}
      </summary>
      <ol className="border-t border-line px-2 py-2">
        {steps.map((step) => {
          const [icon, words] = describe(step);
          const state = !step.answer ? "" : step.answer.refused ? "You said no" : step.answer.failed ? "Did not work" : "";
          return (
            <li key={step.id}>
              <details className="rounded-xl">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-raised [&::-webkit-details-marker]:hidden">
                  <Icon name={icon} size={16} fallback="Workflow" className="shrink-0 text-mute" /><span className="min-w-0 flex-1 truncate">{words}</span>
                  {state && <span className="shrink-0 text-xs text-mute">{state}</span>}
                </summary>
                {step.answer && <pre tabIndex={0} className="mx-2 mb-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-sunken p-3 font-mono text-xs leading-relaxed text-mute">{step.name === "run_code" ? `${step.args.code ?? ""}\n\n${step.answer.content}` : step.answer.content}</pre>}
              </details>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function Plan({ plan }) {
  const done = plan.filter((step) => step.done).length;
  return (
    <section aria-label="Plan" className="rounded-2xl border border-line bg-surface p-4">
      <p className="flex items-center justify-between text-sm"><span className="font-semibold">Plan</span><span className="tabular-nums text-mute">{done} of {plan.length} done</span></p>
      <ol className="mt-2 space-y-1.5 text-sm">
        {plan.map((step, i) => (
          <li key={i} className="flex items-start gap-2.5">
            <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${step.done ? "border-accent bg-accent text-on-accent" : "border-field"}`}>{step.done && <Icon name="Check" size={10} />}</span>
            <span className={step.done ? "text-mute" : ""}>{step.text}<span className="sr-only">{step.done ? " (done)" : " (not done yet)"}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FileCard({ path, getFile, onProblem }) {
  async function download() {
    try {
      const file = await getFile(path); const link = document.createElement("a");
      link.href = URL.createObjectURL(file); link.download = base(path); link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch (problem) { onProblem({ text: problem.message }); }
  }
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-subtle text-accent-text"><Icon name={/\.(xlsx|csv)$/i.test(path) ? "Table" : "FileText"} size={18} /></span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium" title={path}>{path}</span>
      <Btn size="sm" variant="ghost" icon="Download" onClick={download} aria-label={`Download ${base(path)}`}>Download</Btn>
    </li>
  );
}

function Working({ status }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!status.until) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [status.until]);
  const left = status.until ? Math.max(0, Math.ceil((status.until - now) / 1000)) : 0;
  return (
    <p className="flex items-center gap-2.5 text-sm text-mute">
      <Icon name="Loader2" size={16} className="hw-spin" />
      <span role="status">{status.tool ? describe(status.tool)[1] : status.text}</span>{left > 0 && <span className="tabular-nums">{left}s</span>}
    </p>
  );
}

// Every playbook, by kind of work. Picking one keeps it open for this chat and offers its example.
function SkillPicker({ dialog, chosen, onPick }) {
  const [cat, setCat] = useState("finance");
  return (
    <dialog ref={dialog} aria-labelledby="skills-heading" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }} className="m-auto w-[min(56rem,calc(100vw-2rem))] rounded-3xl border border-line bg-surface p-0 text-ink shadow-lg backdrop:bg-black/40">
      <div className="flex max-h-[min(40rem,85dvh)] flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div><h2 id="skills-heading" className="text-xl font-semibold tracking-tight">Playbooks</h2><p className="mt-1 text-sm text-mute">How an expert does the job, step by step. Hushwork picks the right one by itself; choose one here to be sure.</p></div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-mute hover:bg-raised hover:text-ink"><Icon name="X" size={18} /></button>
        </div>
        <div className="mt-4 grid min-h-0 flex-1 gap-4 sm:grid-cols-[14rem_1fr]">
          <label className="sm:hidden"><span className="sr-only">Kind of work</span>
            <select value={cat} onChange={(event) => setCat(event.target.value)} className="h-11 w-full rounded-xl border border-field bg-surface px-3">{Object.entries(CATEGORIES).map(([id, [name]]) => <option key={id} value={id}>{name}</option>)}</select>
          </label>
          <ul className="hidden min-h-0 overflow-y-auto pr-2 sm:block">
            {Object.entries(CATEGORIES).map(([id, [name, icon]]) => (
              <li key={id}><button type="button" aria-pressed={cat === id} onClick={() => setCat(id)} className={`flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm ${cat === id ? "bg-accent-subtle font-medium text-accent-text" : "text-mute hover:bg-raised hover:text-ink"}`}><Icon name={icon} size={16} fallback="Workflow" />{name}</button></li>
            ))}
          </ul>
          <ul className="min-h-0 space-y-2 overflow-y-auto">
            {SKILLS.filter((skill) => skill.cat === cat).map((skill) => (
              <li key={skill.id}><button type="button" onClick={() => onPick(skill)} className={`w-full rounded-2xl border p-4 text-left transition-colors hover:border-accent ${chosen === skill.id ? "border-accent" : "border-line"}`}><span className="block font-medium">{skill.name}</span><span className="mt-1 block text-sm text-mute">{skill.ask}</span></button></li>
            ))}
          </ul>
        </div>
        <p className="mt-4 text-sm text-mute">Your own: put a .md file in <code className="font-mono text-xs">.hushwork/skills</code> in your folder.</p>
      </div>
    </dialog>
  );
}

const small = "inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-mute transition-colors duration-120 hover:bg-raised hover:text-ink disabled:opacity-50 md:min-h-9";

const BRIEF = "Brief me: look across my apps and tell me what needs me today, most urgent first. Then offer to handle it.";

export default function Chat({ userId, aiName = "" }) {
  const work = useChat(userId);
  const { chat, chats, folder, locked, status, problem, card, busy } = work;
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [windows, setWindows] = useState(false);
  const [side, setSide] = useState(null); // "rail" or "panel": the drawer open on a small screen
  const [editing, setEditing] = useState(null); // the bot in the editor (null = a new one)
  const box = useRef(null); const picker = useRef(null); const skills = useRef(null); const botDialog = useRef(null);
  const bot = chat?.botId ? work.bots.find((one) => one.id === chat.botId) ?? null : null;
  const editBot = (one) => { setEditing(one); setSide(null); requestAnimationFrame(() => botDialog.current?.showModal()); };
  const addTask = (title) => work.saveTask({ id: Math.random().toString(36).slice(2, 8), title: title.slice(0, 120), details: "", status: "todo", chatId: null, made: Date.now(), notes: [] });
  const needCount = (card ? 1 : 0) + work.tasks.filter((one) => one.status === "needs_you").length;
  const messages = chat?.messages ?? [];
  const turns = toTurns(messages);
  const skill = findSkill(chat?.skill);
  const proactive = chat?.mode === "proactive" && !bot;
  // The suggested next moves of the newest answer, as buttons (the AI writes them as NEXT: lines, see lib/chat/brain.js).
  const lastText = messages.findLast((one) => one.role === "assistant" && one.content && !one.tool_calls)?.content ?? "";
  const moves = !busy && !card && messages.at(-1)?.role === "assistant" ? nextMoves(lastText).next : [];

  const fill = (words) => { setText(String(words ?? "").slice(0, CHAT_LIMITS.messageMax)); requestAnimationFrame(() => box.current?.focus()); };
  useEffect(() => { // /app?ask=... fills the box; it is never sent by itself, because anybody can write a link
    const url = new URL(window.location.href); const asked = url.searchParams.get("ask");
    const timer = setTimeout(() => {
      if (asked) { fill(asked); url.searchParams.delete("ask"); window.history.replaceState(window.history.state, "", url); }
      setWindows(navigator.userAgent.includes("Windows") && !window.chrome?.webview);
    });
    const start = () => box.current?.focus();
    window.addEventListener("hw:new-workflow", start);
    return () => { clearTimeout(timer); window.removeEventListener("hw:new-workflow", start); };
  }, []);
  useEffect(() => { if (messages.length || card) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }); }, [messages.length, card]);
  // The agent goes first: the first time the Agent channel opens on a new day, it briefs the person by itself (once a day, one look at the apps).
  // It can be switched off; the choice is kept in this browser.
  const briefKey = `hushwork-brief-${userId}`;
  const [dailyBrief, setDailyBrief] = useState(true);
  useEffect(() => { // read after the first paint, like the other browser-only settings here
    const timer = setTimeout(() => { try { setDailyBrief(localStorage.getItem(briefKey) !== "off"); } catch { /* private window */ } });
    return () => clearTimeout(timer);
  }, [briefKey]);
  useEffect(() => {
    if (!chat?.main || busy || card) return;
    let last = null;
    try { last = localStorage.getItem(briefKey); } catch { return; }
    const today = new Date().toLocaleDateString("en-CA");
    if (last === "off" || last === today) return;
    try { localStorage.setItem(briefKey, today); } catch { return; }
    work.send(BRIEF);
  }, [chat?.main, chat?.id, busy, card, briefKey, work]);
  const toggleBrief = () => { const next = !dailyBrief; setDailyBrief(next); try { localStorage.setItem(briefKey, next ? "" : "off"); } catch { /* private window */ } };

  async function submit(event) {
    event?.preventDefault();
    if (busy || (!text.trim() && !files.length)) return;
    const said = text; const attached = files;
    setText(""); setFiles([]);
    if (!(await work.send(said || "Look at the attached files.", attached))) { setText(said); setFiles(attached); }
  }
  const attach = (list) => setFiles((now) => [...now, ...list].slice(0, 10));

  return (
    <FillContext value={fill}>
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] 2xl:grid-cols-[15rem_minmax(0,1fr)_21rem]">
      <div className="sticky top-0 hidden h-dvh border-r border-line lg:block"><DeskRail work={work} onNewBot={() => editBot(null)} onEditBot={editBot} /></div>
      <main
        id="main" className="mx-auto flex min-h-[calc(100dvh-3.5rem)] w-full max-w-3xl flex-col px-5 sm:px-8 lg:min-h-dvh"
        onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
        onDrop={async (event) => { // files are attached; a folder is opened
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          const dropped = [...event.dataTransfer.files];
          const handles = await Promise.all([...event.dataTransfer.items].map((item) => item.getAsFileSystemHandle?.()));
          const directory = handles.find((one) => one?.kind === "directory");
          if (directory) { if (!busy) work.dropFolder(directory); } else attach(dropped);
        }}
      >
        <div className="sticky top-14 z-10 -mx-5 flex items-center gap-2 border-b border-line bg-bg/95 px-5 py-2.5 backdrop-blur sm:-mx-8 sm:px-8 lg:top-0">
          <button type="button" onClick={() => setSide("rail")} aria-label="Channels and bots" className={`${small} lg:hidden`}><Icon name="MessageSquare" size={18} /></button>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {chat?.main ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent text-on-accent"><Icon name="Radar" size={16} /></span>
              : bot ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-raised text-sm font-semibold text-accent-text">{bot.name.slice(0, 1).toUpperCase()}</span>
              : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-raised text-mute" aria-hidden="true">#</span>}
            <div className="min-w-0">
              <p className="truncate font-semibold">{chat?.main ? "Agent" : bot ? bot.name : chat?.title || "New channel"}</p>
              <p className="truncate text-xs text-mute">{chat?.main ? "Your proactive agent. It looks across your apps and prepares the work." : bot ? bot.about || "Your bot" : "A channel for one job"}</p>
            </div>
          </div>
          {chat?.main && messages.length > 0 && <button type="button" disabled={busy} onClick={() => work.openChat({ ...chat, messages: [], plan: [], title: "Agent" })} className={small} title="Clear the Agent channel"><Icon name="RotateCcw" size={16} /><span className="max-sm:sr-only">Fresh start</span></button>}
          {!chat?.main && <button type="button" disabled={busy} onClick={() => { work.newChat(); box.current?.focus(); }} className={small}><Icon name="Plus" size={16} /><span className="max-sm:sr-only">New channel</span></button>}
          <button type="button" onClick={() => setSide("panel")} className={`${small} relative 2xl:hidden`} aria-label={`Needs you and tasks${needCount ? `, ${needCount} need you` : ""}`}><Icon name="ListChecks" size={18} /><span className="max-sm:sr-only">Tasks</span>{needCount > 0 && <span className="rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-on-accent">{needCount}</span>}</button>
        </div>

        <div className="flex-1 pb-6">
          {messages.length === 0 && bot ? (
            <div className="pt-[8vh] text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent-subtle text-2xl font-bold text-accent-text">{bot.name.slice(0, 1).toUpperCase()}</span>
              <h1 tabIndex={-1} className="mt-4 text-[length:clamp(1.5rem,2.2vw,2rem)] font-bold tracking-[-0.01em]">{bot.name}</h1>
              {bot.about && <p className="mx-auto mt-2 max-w-[52ch] text-[15px] text-mute">{bot.about}</p>}
              <p className="mx-auto mt-4 max-w-[60ch] whitespace-pre-wrap rounded-2xl border border-line bg-surface p-4 text-left text-sm text-mute">{bot.instructions}</p>
              <Btn variant="secondary" icon="Pencil" className="mt-4" onClick={() => editBot(bot)}>Edit bot</Btn>
            </div>
          ) : messages.length === 0 && proactive ? (
            <div className="pt-[5vh]">
              <h1 tabIndex={-1} className="text-center text-[length:clamp(1.75rem,2.6vw,2.25rem)] font-bold leading-[1.15] tracking-[-0.01em]">What needs you today?</h1>
              <p className="mx-auto mt-3 max-w-[54ch] text-center text-[15px] text-mute">Your agent goes first. It looks across your connected apps, tells you what needs you, keeps a task list and prepares the replies, workflows and bots. You approve anything that sends or creates.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Btn icon="Radar" disabled={busy || !chat} onClick={() => work.send(BRIEF)}>Brief me now</Btn>
                <Btn variant="secondary" icon="Workflow" disabled={busy || !chat} onClick={() => fill("Look at my apps and find work I repeat every week. Suggest agents, workflows or bots for it, and save the ones I pick.")}>Find work to automate</Btn>
                <Btn variant="secondary" icon="Bot" disabled={busy || !chat} onClick={() => fill("Make me a bot that ")}>Make a bot</Btn>
              </div>
              <p className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-mute">
                <Link href="/app/connections" className="font-medium text-accent-text hover:underline">Connect more apps</Link>
                <Link href="/app/workflows" className="font-medium text-accent-text hover:underline">Your saved workflows</Link>
                <button type="button" onClick={toggleBrief} className="font-medium text-accent-text hover:underline">{dailyBrief ? "Daily brief: on" : "Daily brief: off"}</button>
              </p>
            </div>
          ) : messages.length === 0 ? (
            <div className="pt-[6vh]">
              <h1 tabIndex={-1} className="text-center text-[length:clamp(1.75rem,2.6vw,2.25rem)] font-bold leading-[1.15] tracking-[-0.01em]">What are we getting done?</h1>
              <p className="mx-auto mt-3 max-w-[52ch] text-center text-[15px] text-mute">Give Hushwork a whole job. It plans, reads your files and apps, does the work and checks it. It can save workflows, agents, invoices and notes for you. It asks before it changes or sends anything.</p>
              <ul className="mt-8 grid gap-3 sm:grid-cols-2">
                {IDEAS.map(findSkill).filter(Boolean).map((one) => (
                  <li key={one.id}><button type="button" onClick={() => fill(one.ask)} className="flex h-full w-full items-start gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-sm transition-colors hover:border-line-strong"><Icon name={CATEGORIES[one.cat][1]} size={18} fallback="Workflow" className="mt-0.5 shrink-0 text-accent-text" /><span className="text-sm">{one.ask}</span></button></li>
                ))}
              </ul>
              <p className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-mute">
                <button type="button" disabled={busy} onClick={work.openMain} className="font-medium text-accent-text hover:underline">Let the agent look first</button>
                <Link href="/app/workflows" className="font-medium text-accent-text hover:underline">Your saved workflows</Link>
                {windows && <a href="/download/Hushwork.exe" download className="font-medium text-accent-text hover:underline">Get the Windows app</a>}
              </p>
            </div>
          ) : (
            <>
              <h1 className="sr-only">{chat.title}</h1>
              <ol className="space-y-8 pt-4">
                {turns.map((turn, t) => (
                  <li key={t} className="space-y-4">
                    <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-raised px-4 py-2.5 text-[15px]"><span className="sr-only">You: </span>{turn.said}</p>
                    {turn.parts.map((part, p) => (part.steps ? <Steps key={p} steps={part.steps} live={busy && t === turns.length - 1 && p === turn.parts.length - 1} /> : <Markdown key={p} text={nextMoves(part.text).text} />))}
                    {turn.files.length > 0 && !(busy && t === turns.length - 1) && <ul className="grid gap-2">{turn.files.map((file) => <FileCard key={file} path={file} getFile={work.getFile} onProblem={work.setProblem} />)}</ul>}
                  </li>
                ))}
              </ol>
            </>
          )}
          <div className="mt-5 space-y-4">
            {moves.length > 0 && (
              <ul aria-label="Next moves" className="flex flex-wrap gap-2">
                {moves.map((move) => <li key={move}><button type="button" onClick={() => work.send(move)} className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 py-2 text-left text-sm shadow-sm transition-colors hover:border-accent md:min-h-9"><Icon name="ArrowRight" size={14} className="shrink-0 text-accent-text" />{move}</button></li>)}
              </ul>
            )}
            {card && <Approval key={JSON.stringify(card).length + messages.length} card={card} onAnswer={work.decide} />}
            {status && !card && <Working status={status} />}
            {problem && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-sm">
                <Icon name="CircleAlert" size={18} className="shrink-0 text-mute" /><span className="min-w-0 flex-1">{problem.text}</span>
                {problem.more && <Btn size="sm" variant="secondary" onClick={work.more}>Continue</Btn>}
                {problem.reload && <Btn size="sm" variant="secondary" onClick={() => window.location.reload()}>Reload</Btn>}
              </div>
            )}
          </div>
        </div>

        <div className="sticky bottom-0 z-10 space-y-3 bg-bg pb-4 pt-2">
          {chat?.plan?.length > 0 && busy && !card && <Plan plan={chat.plan} />}
          <form id="task" onSubmit={submit} className="rounded-3xl border border-field bg-surface p-2 shadow-md focus-within:border-accent">
            {(files.length > 0 || skill || folder || locked) && (
              <ul className="flex flex-wrap gap-2 px-2 pb-1 pt-1.5">
                {folder && <Chip icon="FolderOpen" text={folder.name} label="Close the folder" onRemove={busy ? null : work.closeFolder} />}
                {locked && <li><button type="button" onClick={work.unlockFolder} className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-accent-edge bg-accent-subtle px-2.5 text-sm font-medium text-accent-text"><Icon name="Folder" size={14} />Open {locked.name} again</button></li>}
                {skill && <Chip icon="Brain" text={skill.name} label="Remove the playbook" onRemove={() => work.setSkill("")} />}
                {files.map((file, i) => <Chip key={i} icon="Paperclip" text={file.name} label={`Remove ${file.name}`} onRemove={() => setFiles(files.filter((_, n) => n !== i))} />)}
              </ul>
            )}
            <label htmlFor="chat-box" className="sr-only">Message Hushwork</label>
            <textarea
              id="chat-box" ref={box} value={text} rows={1} maxLength={CHAT_LIMITS.messageMax} placeholder={folder ? `Ask for anything in ${folder.name}` : bot ? `Message ${bot.name}` : proactive ? "Ask your agent anything, or press Brief me now" : "Describe the job"}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) submit(event); }}
              onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); attach([...event.clipboardData.files]); } }}
              className="field-sizing-content block max-h-60 min-h-12 w-full resize-none bg-transparent px-3 py-3 text-base outline-none placeholder:text-hint"
            />
            <div className="flex items-center gap-1">
              <input ref={picker} type="file" multiple hidden onChange={(event) => { attach([...event.target.files]); event.target.value = ""; }} />
              <button type="button" onClick={() => picker.current?.click()} aria-label="Attach files" title="Attach files" className={small}><Icon name="Paperclip" size={18} /></button>
              <button type="button" onClick={work.pickFolder} disabled={busy} className={`${small} max-md:hidden`}><Icon name="FolderOpen" size={18} />{folder ? "Change folder" : "Open folder"}</button>
              <button type="button" onClick={() => skills.current?.showModal()} className={small}><Icon name="Brain" size={18} />Playbooks</button>
              <span className="flex-1" />
              {busy
                ? <button type="button" onClick={work.stop} aria-label="Stop" title="Stop" className="grid h-11 w-11 place-items-center rounded-full bg-ink text-bg md:h-10 md:w-10"><Icon name="Stop" size={18} /></button>
                : <button type="submit" disabled={!chat || (!text.trim() && !files.length)} aria-label="Send" title="Send" className="grid h-11 w-11 place-items-center rounded-full bg-accent text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-40 md:h-10 md:w-10"><Icon name="Send" size={18} /></button>}
            </div>
          </form>
          <p className="text-center text-xs text-mute">Hushwork can be wrong. Check what matters. The text of files and apps it reads goes to {aiName || "the AI service"}.</p>
        </div>
        <SkillPicker dialog={skills} chosen={chat?.skill} onPick={(one) => { work.setSkill(one.id); skills.current?.close(); if (!text.trim()) fill(one.ask); }} />
      </main>
      <div className="sticky top-0 hidden h-dvh border-l border-line 2xl:block"><DeskPanel work={work} onAddTask={addTask} /></div>
      </div>
      {side && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={side === "rail" ? "Channels and bots" : "Needs you and tasks"} onKeyDown={(event) => { if (event.key === "Escape") setSide(null); }}>
          <button type="button" aria-label="Close" onClick={() => setSide(null)} className="absolute inset-0 bg-black/40" />
          <div className={`absolute inset-y-0 flex w-[min(22rem,88vw)] flex-col bg-bg shadow-lg ${side === "rail" ? "left-0 border-r" : "right-0 border-l"} border-line`}>
            <div className="flex justify-end p-2"><button type="button" autoFocus onClick={() => setSide(null)} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-xl text-mute hover:bg-raised hover:text-ink"><Icon name="X" size={18} /></button></div>
            <div className="min-h-0 flex-1">{side === "rail" ? <DeskRail work={work} onPick={() => setSide(null)} onNewBot={() => editBot(null)} onEditBot={editBot} /> : <DeskPanel work={work} onAddTask={addTask} />}</div>
          </div>
        </div>
      )}
      <BotEditor key={editing?.id ?? "new"} dialog={botDialog} bot={editing} onSave={work.saveBot} onDelete={work.removeBot} />
    </FillContext>
  );
}

function Chip({ icon, text, label, onRemove }) {
  return (
    <li className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-xl bg-raised pl-2.5 text-sm">
      <Icon name={icon} size={14} className="shrink-0 text-mute" /><span className="truncate pr-1">{text}</span>
      {onRemove && <button type="button" onClick={onRemove} aria-label={label} className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-mute hover:text-ink"><Icon name="X" size={12} /></button>}
    </li>
  );
}
