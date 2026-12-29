"use client";

import { useEffect, useRef } from "react";
import { Btn } from "../../ui";
import { Icon } from "../../icons";

// The one card that stands between the AI and the person's things. It shows exactly what will happen; nothing happens until a button is pressed.
// The buttons are real buttons and none of them has the keyboard cursor, so an Enter meant for the message box can never approve something.
const LOOK = {
  write: ["PenLine", (card) => (card.items.length > 1 ? `Save ${card.items.length} files?` : card.items[0].before !== undefined ? `Change ${card.items[0].path}?` : `${card.items[0].replaces ? "Replace" : "Save"} ${card.items[0].path}?`), "Save"],
  move: ["FolderInput", (card) => `Move ${card.moves.length} file${card.moves.length === 1 ? "" : "s"}?`, "Move"],
  delete: ["Trash", (card) => `Move ${card.paths.length} file${card.paths.length === 1 ? "" : "s"} to the Hushwork bin?`, "Move to bin"],
  send: ["Send", (card) => card.title, "Approve"],
  ask: ["CircleAlert", (card) => card.title, "Yes"],
};
const words = "max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-sunken p-3 text-sm leading-relaxed";
const cut = (text) => (text.length > 20_000 ? `${text.slice(0, 20_000)}\n\n(${text.length - 20_000} more characters)` : text);

export default function Approval({ card, onAnswer }) {
  const [icon, title, yes] = LOOK[card.kind];
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []); // read out loud; the buttons are the next Tab stops
  return (
    <section aria-labelledby="approval-heading" className="rounded-2xl border border-accent-edge bg-surface p-4 shadow-md sm:p-5">
      <h2 id="approval-heading" ref={heading} tabIndex={-1} className="flex items-center gap-2.5 font-semibold outline-none">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent-subtle text-accent-text"><Icon name={icon} size={16} /></span><span className="min-w-0 break-words">{title(card)}</span>
      </h2>
      <div className="mt-3 space-y-3">
        {card.kind === "write" && card.items.map((item) => (
          <div key={item.path}>
            {card.items.length > 1 && <p className="mb-1 text-sm font-medium">{item.path}</p>}
            {item.before !== undefined && <><p className="text-xs text-mute">Now</p><pre tabIndex={0} className={`${words} mb-2 mt-1 font-sans text-mute`}>{cut(item.before)}</pre><p className="mb-1 text-xs text-mute">After</p></>}
            <pre tabIndex={0} className={`${words} font-sans`}>{cut(item.text) || "(nothing)"}</pre>
            {item.replaces && <p className="mt-1.5 text-xs text-mute">The version you have now is kept in .hushwork/backup.</p>}
          </div>
        ))}
        {card.kind === "move" && <ul tabIndex={0} className={words}>{card.moves.map((one, i) => <li key={i}>{one.from} <span className="text-mute">to</span> {one.to}</li>)}</ul>}
        {card.kind === "delete" && <><ul tabIndex={0} className={words}>{card.paths.map((path) => <li key={path}>{path}</li>)}</ul><p className="text-xs text-mute">They go to .hushwork/trash in this folder, so you can take them back.</p></>}
        {(card.kind === "send" || card.kind === "ask") && <pre tabIndex={0} className={`${words} font-sans`}>{card.body}</pre>}
      </div>
      {card.doubt && <p className="mt-3 flex gap-2 text-sm"><Icon name="CircleAlert" size={16} className="mt-0.5 shrink-0 text-warning" /><span>Check these numbers yourself. They are not in your files and Hushwork did not calculate them: {card.doubt.join(", ")}</span></p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Btn onClick={() => onAnswer(true)}>{yes}</Btn>
        {["write", "move", "delete"].includes(card.kind) && !card.always && <Btn variant="secondary" onClick={() => onAnswer("all")}>Allow all changes in this chat</Btn>}
        <Btn variant="ghost" onClick={() => onAnswer(false)}>No</Btn>
      </div>
    </section>
  );
}
