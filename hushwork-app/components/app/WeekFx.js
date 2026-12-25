"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { minutesText } from "@/lib/week-time";

// The parts of "Your week" (app/app/week/page.js). They used to glow, count up, grow and draw 3D towers; on 2026-12-25 the
// owner found the app too busy, so they are plain and still now.

export function SpotlightCard({ children, className = "", beam, as = "div", ...rest }) {
  const Tag = as;
  return <Tag className={`relative rounded-2xl border border-line bg-surface shadow-sm ${className}`} {...rest}>{children}</Tag>;
}

// A number of minutes: "1 h 25 min".
export function TimeUp({ minutes, className = "" }) {
  return <span className={`tabular-nums ${className}`}>{minutesText(minutes)}</span>;
}

const DOT = { good: "bg-success", you: "bg-accent", bad: "bg-error", quiet: "bg-line-strong", preview: "bg-accent-edge" };
const WORDS = { good: "done", you: "waiting for you", bad: "stopped", quiet: "quiet checks", preview: "practice only" };
const ORDER = ["good", "you", "bad", "preview", "quiet"];

// The 7 days, oldest first, in the visitor's own time zone (the server cannot know it). Each day: { label, long, tones[] }.
function bucket(dots, now) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() - (6 - i));
    return { from: d.getTime(), label: i === 6 ? "Today" : d.toLocaleDateString(undefined, { weekday: "short" }), long: d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }), tones: [] };
  });
  for (const dot of dots) {
    const t = Date.parse(dot.t);
    if (!Number.isFinite(t)) continue;
    for (let i = 6; i >= 0; i--) if (t >= days[i].from) { days[i].tones.push(dot.tone); break; }
  }
  return days;
}

let openedAt = null;
const browserNow = () => (openedAt ??= Date.now());
const subscribeToNothing = () => () => {};

// The towers and the day strip under them. Hovering (or focusing) a day lights its tower.
export function WeekChart({ dots }) {
  const now = useSyncExternalStore(subscribeToNothing, browserNow, () => null); // the browser only, so the server and browser HTML match
  const days = useMemo(() => (now ? bucket(dots, now) : null), [dots, now]);
  const [focus, setFocus] = useState(-1);
  const most = days ? Math.max(1, ...days.map((day) => day.tones.length)) : 1;

  return (
    <div>
      <ol aria-label="Runs per day" className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {(days ?? Array.from({ length: 7 }, () => null)).map((day, i) => {
          const counts = day ? ORDER.map((tone) => [tone, day.tones.filter((t) => t === tone).length]).filter(([, n]) => n > 0) : [];
          const total = day?.tones.length ?? 0;
          return (
            <li
              key={i} tabIndex={day ? 0 : -1}
              onPointerEnter={() => setFocus(i)} onPointerLeave={() => setFocus(-1)} onFocus={() => setFocus(i)} onBlur={() => setFocus(-1)}
              className={`group relative flex min-w-0 flex-col items-center rounded-xl border px-1 py-2 text-center outline-offset-2 transition-colors duration-200 ${focus === i ? "border-accent-edge bg-accent-subtle" : "border-line bg-surface/80"}`}
            >
              <span className="text-[11px] font-medium text-mute sm:text-xs">{day?.label ?? " "}</span>
              <span className="mt-0.5 text-base font-semibold tabular-nums sm:text-lg">{day ? total : " "}</span>
              {/* A bar for each day, so the shape of the week reads at a glance. */}
              <span aria-hidden="true" className="mt-2 flex h-24 w-3 flex-col-reverse sm:h-32 overflow-hidden rounded-full bg-raised">
                {counts.map(([tone, n]) => (
                  <span key={tone} className={`${DOT[tone]} w-full`} style={{ height: `${(n / most) * 100}%` }} />
                ))}
              </span>
              {day && <span className="sr-only">{`${day.long}: ${total} ${total === 1 ? "run" : "runs"}${counts.length ? `, ${counts.map(([tone, n]) => `${n} ${WORDS[tone]}`).join(", ")}` : ""}`}</span>}
            </li>
          );
        })}
      </ol>
      <ul aria-label="What the colours mean" className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-mute">
        {ORDER.map((tone) => (
          <li key={tone} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[tone]}`} />{WORDS[tone][0].toUpperCase() + WORDS[tone].slice(1)}</li>
        ))}
      </ul>
    </div>
  );
}

// A bar showing each workflow's share (the "By workflow" list).
export function GrowBar({ parts, total, most }) {
  return (
    <span aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-raised" style={{ width: `${Math.max(12, (total / Math.max(1, most)) * 100)}%` }}>
      {ORDER.map((tone) => (parts[tone] ? (
        <span key={tone} className={`${DOT[tone]} h-full`} style={{ width: `${(parts[tone] / total) * 100}%` }} />
      ) : null))}
    </span>
  );
}
