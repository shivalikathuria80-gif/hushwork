"use client";

import { unstable_rethrow } from "next/navigation";
import { Icon } from "../../icons";

// Small pieces the developer panel's tabs share (DevPanel.js, ErrorWatch.js).

export const field = "h-10 w-full rounded-xl border border-field bg-surface px-3 text-[14px] outline-offset-2";
export const mono = "font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-mute";
export const ago = (value) => {
  const ms = Date.now() - Date.parse(value ?? "");
  if (!Number.isFinite(ms)) return "";
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
};
export async function call(run) {
  try {
    return await run();
  } catch (problem) {
    unstable_rethrow(problem);
    return { error: "Could not reach Hushwork. Check your connection and try again." };
  }
}

export function Dot({ tone = "mute", pulse = false }) {
  const color = { good: "bg-success", warn: "bg-warning", bad: "bg-error", mute: "bg-mute/50", accent: "bg-accent" }[tone];
  return (
    <span aria-hidden="true" className="relative inline-flex h-2 w-2 shrink-0">
      {pulse && <span className={`absolute inset-0 animate-ping rounded-full opacity-60 ${color}`} />}
      <span className={`relative h-2 w-2 rounded-full ${color}`} />
    </span>
  );
}

export function Problem({ children, said, who = "GitHub" }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 flex gap-2 rounded-xl border border-error/30 bg-error/5 px-3 py-2 text-sm text-ink">
      <Icon name="CircleAlert" className="mt-0.5 shrink-0 text-error" />
      <span>{children}{said ? <span className="mt-1 block text-mute">{who} said: &ldquo;{said}&rdquo;</span> : null}</span>
    </p>
  );
}

export function Panel({ className = "", children }) {
  return <section className={`rounded-2xl border border-line bg-surface ${className}`}>{children}</section>;
}

export function PanelHead({ title, right, sub }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {sub && <p className="text-[13px] text-mute">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

