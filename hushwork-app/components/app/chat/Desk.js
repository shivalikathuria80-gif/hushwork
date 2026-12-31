"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Btn } from "../../ui";
import { Icon } from "../../icons";
import { call } from "../dev/bits";
import { chatWaiting } from "@/lib/actions/chat";
import { ALWAYS_TOOLS, BOT_LIMITS, CHAT_TOOLS } from "@/lib/chat/brain";

// The two side columns of the agent desk (/app). Left: the Agent channel, the other channels and the person's bots. Right: "Needs you" (what waits on
// them) and the task list the agent keeps. Both are plain lists over what useChat.js holds; nothing here talks to the AI.
const row = "flex min-h-10 w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 text-left text-sm transition-colors duration-120";
const heading = "flex items-center justify-between px-2.5 pb-1 pt-4 text-xs font-semibold uppercase tracking-[0.06em] text-mute";
const plus = "grid h-8 w-8 place-items-center rounded-lg text-mute hover:bg-raised hover:text-ink disabled:opacity-40";

export function DeskRail({ work, onPick, onNewBot, onEditBot }) {
  const { chat, chats, bots, busy } = work;
  const channels = chats.filter((one) => !one.main && !one.botId);
  const go = (fn) => () => { if (busy) return; fn(); onPick?.(); };
  const active = (on) => (on ? "bg-accent-subtle font-medium text-accent-text" : "text-ink hover:bg-raised");
  const waiting = work.tasks.filter((one) => one.status === "needs_you").length;
  return (
    <nav aria-label="Channels and bots" className="flex h-full flex-col overflow-y-auto px-2 py-3">
      <button type="button" disabled={busy} onClick={go(work.openMain)} className={`${row} min-h-12 ${active(chat?.main)}`}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent text-on-accent"><Icon name="Radar" size={16} /></span>
        <span className="min-w-0 flex-1"><span className="block font-semibold">Agent</span><span className="block truncate text-xs text-mute">Looks across your apps first</span></span>
        {waiting > 0 && <span className="rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-on-accent" aria-label={`${waiting} need you`}>{waiting}</span>}
      </button>

      <p className={heading}><span>Channels</span><button type="button" disabled={busy} onClick={go(() => work.newChat("standard"))} aria-label="New channel" title="New channel" className={plus}><Icon name="Plus" size={14} /></button></p>
      <ul className="space-y-0.5">
        {channels.length === 0 && <li className="px-2.5 py-1.5 text-xs text-mute">Each job you start gets its own channel.</li>}
        {channels.slice(0, 30).map((one) => (
          <li key={one.id} className="group flex items-center">
            <button type="button" disabled={busy} onClick={go(() => work.openChat(one))} className={`${row} flex-1 ${active(one.id === chat?.id)}`}><span className="text-mute" aria-hidden="true">#</span><span className="truncate">{one.title || "New channel"}</span></button>
            <button type="button" onClick={() => work.removeChat(one.id)} aria-label={`Delete the channel ${one.title}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-mute opacity-0 hover:text-error focus:opacity-100 group-hover:opacity-100"><Icon name="Trash" size={14} /></button>
          </li>
        ))}
      </ul>

      <p className={heading}><span>Bots</span><button type="button" onClick={onNewBot} aria-label="New bot" title="New bot" className={plus}><Icon name="Plus" size={14} /></button></p>
      <ul className="space-y-0.5">
        {bots.length === 0 && <li className="px-2.5 py-1.5 text-xs text-mute">Make a bot for a job you give often: its own instructions and tools.</li>}
        {bots.map((bot) => (
          <li key={bot.id} className="group flex items-center">
            <button type="button" disabled={busy} onClick={go(() => work.openBot(bot))} className={`${row} flex-1 ${active(chat?.botId === bot.id)}`}>
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-raised text-xs font-semibold text-accent-text" aria-hidden="true">{bot.name.slice(0, 1).toUpperCase()}</span><span className="truncate">{bot.name}</span>
            </button>
            <button type="button" onClick={() => onEditBot(bot)} aria-label={`Edit the bot ${bot.name}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-mute opacity-0 hover:text-ink focus:opacity-100 group-hover:opacity-100"><Icon name="Pencil" size={14} /></button>
          </li>
        ))}
      </ul>
      <p className="mt-auto px-2.5 pt-6 text-xs text-mute">Channels, tasks and bots are kept in this browser.</p>
    </nav>
  );
}

const STATES = [["needs_you", "Needs you"], ["doing", "Doing"], ["todo", "To do"], ["done", "Done"]];
const DOT = { needs_you: "bg-accent", doing: "bg-warning", todo: "border border-field", done: "bg-success" };

function TaskRow({ task, work }) {
  return (
    <li className="group rounded-xl border border-line bg-surface p-3">
      <div className="flex items-start gap-2.5">
        <button type="button" onClick={() => work.saveTask({ ...task, status: task.status === "done" ? "todo" : "done" })} aria-label={task.status === "done" ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`} className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full ${DOT[task.status] ?? DOT.todo}`}>
          {task.status === "done" && <Icon name="Check" size={10} className="text-bg" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={`break-words text-sm ${task.status === "done" ? "text-mute line-through" : "font-medium"}`}>{task.title}</p>
          {task.details && <p className="mt-0.5 line-clamp-2 text-xs text-mute">{task.details}</p>}
          {task.notes?.length > 0 && <p className="mt-1 line-clamp-2 text-xs text-mute">{task.notes.at(-1)}</p>}
          <div className="mt-2 flex items-center gap-2">
            <label className="sr-only" htmlFor={`task-${task.id}`}>Status of {task.title}</label>
            <select id={`task-${task.id}`} value={task.status} onChange={(event) => work.saveTask({ ...task, status: event.target.value })} className="h-8 rounded-lg border border-field bg-surface px-2 text-xs">
              {STATES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
            {task.chatId && <button type="button" disabled={work.busy} onClick={() => { const from = work.chats.find((one) => one.id === task.chatId); if (from) work.openChat(from); }} className="text-xs font-medium text-accent-text hover:underline disabled:opacity-50">Open chat</button>}
            <button type="button" onClick={() => work.removeTask(task.id)} aria-label={`Delete the task ${task.title}`} className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-mute opacity-0 hover:text-error focus:opacity-100 group-hover:opacity-100"><Icon name="Trash" size={14} /></button>
          </div>
        </div>
      </div>
    </li>
  );
}

export function DeskPanel({ work, onAddTask }) {
  const [waiting, setWaiting] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const { tasks, card, busy } = work;
  // Steps that wait for an Approve on the Runs page: read when the page opens and each time the agent stops working.
  useEffect(() => {
    if (busy) return;
    let gone = false;
    call(() => chatWaiting()).then((answer) => { if (!gone) setWaiting(answer?.waiting ?? []); });
    return () => { gone = true; };
  }, [busy]);
  const needs = tasks.filter((one) => one.status === "needs_you");
  const open = tasks.filter((one) => one.status === "doing" || one.status === "todo").sort((a, b) => (a.status === b.status ? 0 : a.status === "doing" ? -1 : 1));
  const done = tasks.filter((one) => one.status === "done");
  const count = (card ? 1 : 0) + needs.length + (waiting?.length ?? 0);
  return (
    <aside aria-label="Needs you and tasks" className="flex h-full flex-col gap-6 overflow-y-auto px-4 py-4">
      <section aria-labelledby="needs-heading">
        <h2 id="needs-heading" className="flex items-center gap-2 text-sm font-semibold">Needs you{count > 0 && <span className="rounded-full bg-accent px-1.5 text-xs tabular-nums text-on-accent">{count}</span>}</h2>
        <ul className="mt-3 space-y-2">
          {card && <li><button type="button" onClick={() => document.getElementById("approval-heading")?.scrollIntoView({ block: "center" })} className="flex w-full items-start gap-2.5 rounded-xl border border-accent-edge bg-accent-subtle p-3 text-left text-sm"><Icon name="CircleAlert" size={16} className="mt-0.5 shrink-0 text-accent-text" /><span className="min-w-0"><span className="block font-medium">Waiting for your answer</span><span className="block truncate text-xs text-mute">{card.title ?? "A change in your folder"}</span></span></button></li>}
          {needs.map((task) => <TaskRow key={task.id} task={task} work={work} />)}
          {(waiting ?? []).map((one) => (
            <li key={`${one.runId}-${one.title}`}><Link href={`/app/runs?run=${one.runId}`} className="flex items-start gap-2.5 rounded-xl border border-line bg-surface p-3 text-sm hover:border-line-strong"><Icon name={one.writes ? "Send" : "Eye"} size={16} className="mt-0.5 shrink-0 text-accent-text" /><span className="min-w-0"><span className="block font-medium">{one.title}</span><span className="block truncate text-xs text-mute">{one.name}: waits for your Approve</span></span></Link></li>
          ))}
          {count === 0 && <li className="rounded-xl border border-dashed border-line p-3 text-sm text-mute">{waiting === null ? "Checking..." : "Nothing waits on you."}</li>}
        </ul>
      </section>

      <section aria-labelledby="tasks-heading">
        <h2 id="tasks-heading" className="flex items-center justify-between text-sm font-semibold"><span>Tasks <span className="font-normal tabular-nums text-mute">{open.length}</span></span><button type="button" onClick={() => setAdding(true)} aria-label="Add a task" title="Add a task" className={plus}><Icon name="Plus" size={14} /></button></h2>
        {adding && (
          <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); const title = String(new FormData(event.currentTarget).get("title") ?? "").trim(); if (title) onAddTask(title); setAdding(false); }}>
            <label htmlFor="new-task" className="sr-only">New task</label>
            <input id="new-task" name="title" autoFocus maxLength={120} placeholder="What needs doing?" onKeyDown={(event) => { if (event.key === "Escape") setAdding(false); }} className="h-10 min-w-0 flex-1 rounded-xl border border-field bg-surface px-3 text-sm outline-none focus:border-accent" />
            <Btn size="sm" type="submit">Add</Btn>
          </form>
        )}
        <ul className="mt-3 space-y-2">
          {open.length === 0 && <li className="rounded-xl border border-dashed border-line p-3 text-sm text-mute">The agent adds tasks here when work cannot finish at once. You can add your own.</li>}
          {open.map((task) => <TaskRow key={task.id} task={task} work={work} />)}
        </ul>
        {done.length > 0 && (
          <>
            <button type="button" onClick={() => setShowDone(!showDone)} aria-expanded={showDone} className="mt-3 flex min-h-9 items-center gap-1.5 text-xs font-medium text-mute hover:text-ink"><Icon name="ChevronDown" size={14} className={showDone ? "" : "-rotate-90"} />Done ({done.length})</button>
            {showDone && <ul className="mt-2 space-y-2">{done.slice(0, 30).map((task) => <TaskRow key={task.id} task={task} work={work} />)}</ul>}
          </>
        )}
      </section>
    </aside>
  );
}

// Tools a bot can be given, in plain words. The ones every bot gets (plan, tasks, playbooks) are not offered.
const TOOL_WORDS = {
  list_files: "Look in your folder", search_files: "Search your folder", read_file: "Read files", write_file: "Write files", edit_file: "Edit files", move_files: "Move files", delete_files: "Move files to the bin",
  run_code: "Do maths and data work", read_app: "Read a connected app", scan_apps: "Read all connected apps", read_web: "Read web pages", do_in_app: "Prepare emails, messages and tasks in apps (you approve)",
  hushwork: "See your agents and runs", create_agent: "Save agents", create_workflow: "Save workflows", remember: "Remember facts", add_invoice: "Add Get Paid invoices",
};
const OFFERED = CHAT_TOOLS.map((one) => one.name).filter((name) => TOOL_WORDS[name] && !ALWAYS_TOOLS.includes(name));
const STARTER = ["read_file", "read_app", "scan_apps", "read_web", "run_code", "write_file"];

export function BotEditor({ dialog, bot, onSave, onDelete }) {
  const [problem, setProblem] = useState(""); // the editor is remounted (key) for each bot, so this starts empty
  async function save(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const wrong = await onSave({ id: bot?.id, name: data.get("name"), about: data.get("about"), instructions: data.get("instructions"), tools: data.getAll("tools") });
    if (wrong) setProblem(wrong); else dialog.current?.close();
  }
  const chosen = new Set(bot?.tools?.length ? bot.tools : STARTER);
  const field = "mt-1.5 block w-full rounded-xl border border-field bg-surface px-3 text-[15px] outline-none focus:border-accent";
  return (
    <dialog ref={dialog} aria-labelledby="bot-heading" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }} className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-3xl border border-line bg-surface p-0 text-ink shadow-lg backdrop:bg-black/40">
      <form onSubmit={save} className="flex max-h-[min(44rem,90dvh)] flex-col">
        <div className="flex items-start justify-between gap-4 p-5 pb-0 sm:p-6 sm:pb-0">
          <div><h2 id="bot-heading" className="text-xl font-semibold tracking-tight">{bot ? `Edit ${bot.name}` : "New bot"}</h2><p className="mt-1 text-sm text-mute">A bot is Hushwork with your own instructions and only the tools you pick. It still asks before it changes or sends anything.</p></div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-mute hover:bg-raised hover:text-ink"><Icon name="X" size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          <label className="block text-sm font-medium">Name<input name="name" required maxLength={BOT_LIMITS.name} defaultValue={bot?.name ?? ""} placeholder="Release notes bot" className={`${field} h-11`} /></label>
          <label className="block text-sm font-medium">What it is for <span className="font-normal text-mute">(optional)</span><input name="about" maxLength={BOT_LIMITS.about} defaultValue={bot?.about ?? ""} placeholder="Turns my GitHub notifications into weekly release notes" className={`${field} h-11`} /></label>
          <label className="block text-sm font-medium">Instructions<textarea name="instructions" required maxLength={BOT_LIMITS.instructions} rows={6} defaultValue={bot?.instructions ?? ""} placeholder="You write short, friendly release notes. Read my GitHub, group changes by feature, and save a .docx." className={`${field} py-2.5`} /></label>
          <fieldset>
            <legend className="text-sm font-medium">Tools</legend>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {OFFERED.map((name) => (
                <label key={name} className="flex min-h-10 items-center gap-2.5 rounded-xl border border-line px-3 text-sm has-[:checked]:border-accent-edge has-[:checked]:bg-accent-subtle">
                  <input type="checkbox" name="tools" value={name} defaultChecked={chosen.has(name)} className="h-4 w-4 accent-[var(--color-accent)]" />{TOOL_WORDS[name]}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-mute">Every bot can also plan, keep tasks and use playbooks.</p>
          </fieldset>
          {problem && <p role="alert" className="text-sm text-error">{problem}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-4 sm:px-6">
          <Btn type="submit">{bot ? "Save bot" : "Make bot"}</Btn>
          <Btn variant="ghost" onClick={() => dialog.current?.close()}>Cancel</Btn>
          {bot && <Btn variant="ghost" icon="Trash" className="ml-auto hover:text-error" onClick={() => { onDelete(bot.id); dialog.current?.close(); }}>Delete</Btn>}
        </div>
      </form>
    </dialog>
  );
}
