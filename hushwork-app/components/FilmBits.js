"use client";

import { motion, useTransform } from "motion/react";

// Small parts shared by the landing page's full-screen photo scenes (HowItWorks.js, BeforeAfter.js), styled like a cinema title card:
// black stage, very thin oversized type, one italic serif word, white hairlines, and a credit-roll strip along the bottom.

// The bottom strip: one cell per chapter, a hairline above, and a thin line that fills under the chapter being shown.
// `progress` is a motion value from 0 to 1 across the whole scene.
// With `track` (the pinned track's ref) each cell is a button that jumps the film to that chapter; `starts` gives each chapter's
// start (0 to 1), else the chapters are equal.
export function FilmReel({ items, progress, active, track = null, starts = null }) {
  const jump = track ? (i) => {
    const el = track.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const span = el.offsetHeight - window.innerHeight;
    const at = (starts ? starts[i] : i / items.length) + 0.02;
    window.scrollTo({ top: top + span * at, behavior: "smooth" });
  } : null;
  return (
    <div aria-hidden={jump ? undefined : "true"} className="absolute inset-x-0 bottom-0 z-20 border-t border-white/25 bg-black/55 backdrop-blur-[2px]">
      <ol className="mx-auto grid max-w-6xl px-5" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map(([num, label], i) => (
          <ReelCell key={label} num={num} label={label} index={i} count={items.length} progress={progress} on={i === active} onJump={jump} />
        ))}
      </ol>
    </div>
  );
}

function ReelCell({ num, label, index, count, progress, on, onJump }) {
  const fill = useTransform(progress, [index / count, (index + 1) / count], [0, 1], { clamp: true });
  return (
    <li className="relative py-4 pr-3">
      <motion.span className="absolute inset-x-0 top-0 h-px origin-left bg-white" style={{ scaleX: fill }} />
      {onJump ? (
        <button type="button" onClick={() => onJump(index)} aria-label={`Go to ${num}: ${label}`} aria-current={on ? "step" : undefined}
          className={`-my-2 block min-h-11 w-full text-left text-xs font-medium uppercase leading-none tracking-[0.18em] transition-colors duration-300 hover:text-white focus-visible:outline-2 focus-visible:outline-white sm:text-sm ${on ? "text-white" : "text-white/75"}`}>
          <span className="tabular-nums">{num}</span><span className="ml-3 hidden sm:inline">{label}</span>
        </button>
      ) : (
        <span className={`block text-xs font-medium uppercase leading-none tracking-[0.18em] transition-colors duration-300 sm:text-sm ${on ? "text-white" : "text-white/75"}`}>
          <span className="tabular-nums">{num}</span><span className="ml-3 hidden sm:inline">{label}</span>
        </span>
      )}
    </li>
  );
}

// A huge, very thin headline with one word in italic serif (written *like this*).
// A quiet "Skip" link in the top right of a pinned film, so nobody has to scrub through every shot to reach the next section.
export function SkipFilm({ to, label = "Skip film" }) {
  return (
    <a href={to} className="absolute right-5 top-24 z-30 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/30 bg-black/55 px-4 text-sm font-medium text-white backdrop-blur-md transition-colors duration-120 hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-white sm:right-[6%]">
      {label}<span aria-hidden="true">↓</span>
    </a>
  );
}

export function FilmTitle({ text, className = "" }) {
  return (
    <span className={`block text-[length:clamp(2.75rem,8.5vw,8rem)] font-light leading-[0.92] tracking-[-0.045em] ${className}`}>
      {text.split(/(\*[^*]+\*)/).filter(Boolean).map((part, i) => (part.startsWith("*")
        ? <span key={i} className="font-serif italic tracking-[-0.02em]">{part.slice(1, -1)}</span>
        : <span key={i}>{part}</span>))}
    </span>
  );
}
