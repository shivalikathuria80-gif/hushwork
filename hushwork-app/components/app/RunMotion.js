"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Parts for the signed-in pages (Runs, Home, Your week). They used to fade, count up, pop and pulse; on 2026-12-25 the owner
// found the app too busy, so they now stand still. The names stay so the pages that use them did not need rewriting.

// Motion-only props that callers may still pass; dropped so they do not land on the HTML element.
const strip = ({ whileHover, whileTap, initial, animate, exit, transition, variants, layout, layoutId, ...rest }) => rest;

export function Reveal({ children, as = "div", delay, className = "", ...rest }) {
  const Tag = as;
  return <Tag className={className} {...strip(rest)}>{children}</Tag>;
}
export function RevealItem({ children, as = "div", className = "", ...rest }) {
  const Tag = as;
  return <Tag className={className} {...strip(rest)}>{children}</Tag>;
}

export function CountUp({ value, className = "" }) {
  return <span className={`tabular-nums ${className}`}>{value}</span>;
}

// A bar filled to done/total, with the words beside it.
export function StepProgress({ done, total, tone = "good" }) {
  const share = total > 0 ? done / total : 0;
  const fill = tone === "you" ? "bg-accent" : tone === "bad" ? "bg-error" : "bg-success";
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between text-xs text-mute">
        <span>{done} of {total} {total === 1 ? "step" : "steps"} done</span>
        <span className="tabular-nums">{Math.round(share * 100)}%</span>
      </div>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Steps done" className="mt-1.5 h-2 overflow-hidden rounded-full bg-raised">
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

// The line between two steps.
export function StepLine({ className = "" }) {
  return <span aria-hidden="true" className={className} />;
}

// The round step marker. A step waiting for you gets a still accent ring.
export function StepDot({ state, number, className, children }) {
  return (
    <span aria-hidden="true" className={className}>
      {state === "waiting" && <span className="absolute inset-0 rounded-full border-2 border-accent" />}
      {children ?? number}
    </span>
  );
}

// Move between runs with J and K (or the arrow keys while the list has focus), the way mail apps do.
export function RunsKeys({ ids, current }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      const inList = e.target?.closest?.("[data-runs-list]");
      const next = e.key === "j" || (inList && e.key === "ArrowDown");
      const prev = e.key === "k" || (inList && e.key === "ArrowUp");
      if (!next && !prev) return;
      const at = ids.indexOf(current);
      const to = ids[Math.min(ids.length - 1, Math.max(0, at + (next ? 1 : -1)))];
      if (!to || to === current) return;
      e.preventDefault();
      router.push(`/app/runs?run=${to}`, { scroll: false });
      requestAnimationFrame(() => document.querySelector(`[data-run-id="${to}"]`)?.focus({ preventScroll: true }));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, current, router]);
  return null;
}
