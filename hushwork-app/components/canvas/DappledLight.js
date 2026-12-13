"use client";

import { useEffect, useRef } from "react";
import { growCanopy, paintLayer, stepLean, isDarkPage } from "./sunlight";
import { pointerSpeed, usePointer, useSceneClock } from "./useSceneClock";

// Morning sun through a window: the shadow of a branch and of the window frame falls across the section, and the
// leaves sway in a slow breeze. A fast pass of the pointer is a gust: the branch bends with the hand and springs back.
// Light theme: the shadows are multiplied onto the page. Dark theme: the gaps between the leaves are light (violet) and
// are screened onto the page. tone="accent" is for the violet sign-up band: deep violet shadows in both themes.
// Two canvases: the near leaves, a little sharp, and the far leaves and window frame, very soft (CSS blur on a canvas
// drawn at a quarter of the size, so it costs little). Fill the parent: the parent needs position relative/absolute.
export default function DappledLight({ from = "right", seed = 7, tone = "page", strength = 1, className = "" }) {
  const box = useRef(null);
  const nearRef = useRef(null);
  const farRef = useRef(null);
  const pointer = usePointer();
  const st = useRef({ time: 30, lean: { x: 0, y: 0, vx: 0, vy: 0 }, lookX: 0, lookY: 0, enter: 0, w: 0, h: 0, dark: false, canopy: null });

  const look = { tone, from, seed };

  const { redraw, still } = useSceneClock(box, (dt, isStill) => {
    const s = st.current;
    const el = box.current;
    const near = nearRef.current;
    const far = farRef.current;
    if (!el || !near || !far) return;
    const r = el.getBoundingClientRect();
    // Small canvases (a third and a sixth of the size): the browser's upscale and the CSS blur make the soft edges.
    const w = Math.max(32, Math.round(r.width / 3));
    const h = Math.max(32, Math.round(r.height / 3));
    const fw = Math.max(16, Math.round(w / 2));
    const fh = Math.max(16, Math.round(h / 2));
    if (w !== s.w || h !== s.h || !s.canopy) {
      s.w = w; s.h = h;
      near.width = w; near.height = h;
      far.width = fw; far.height = fh;
      s.canopy = growCanopy({ seed: look.seed, from: look.from, aspect: r.width / Math.max(1, r.height) });
    }
    // How far the section has come into view: 0 below the screen, 1 once its top half is in.
    const vh = window.innerHeight || 1;
    const enter = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.6)));
    if (isStill) {
      s.enter = 1;
      s.lookX = 0; s.lookY = 0;
      s.lean = { x: 0, y: 0, vx: 0, vy: 0 };
    } else {
      s.time += dt;
      s.enter += (enter - s.enter) * (1 - Math.exp(-dt * 3));
      const inside = pointer.seen && pointer.y >= r.top && pointer.y <= r.bottom;
      const { vx, vy } = inside ? pointerSpeed(pointer) : { vx: 0, vy: 0 };
      stepLean(s.lean, { x: Math.max(-1, Math.min(1, vx / 1400)), y: Math.max(-1, Math.min(1, vy / 1400)) }, dt);
      const tx = inside ? pointer.x / Math.max(1, r.width) - 0.5 : 0;
      const ty = inside ? (pointer.y - r.top) / Math.max(1, r.height) - 0.5 : 0;
      const ease = 1 - Math.exp(-dt * 2);
      s.lookX += (tx - s.lookX) * ease;
      s.lookY += (ty - s.lookY) * ease;
    }
    // The breeze comes and goes over about half a minute; a gust from the hand adds to it.
    const lull = 0.5 + 0.5 * Math.sin(s.time * 0.2 + 1.3 * Math.sin(s.time * 0.07));
    const gust = Math.min(1, Math.hypot(s.lean.vx, s.lean.vy) * 0.4);
    const state = { time: s.time, breeze: isStill ? 0 : 0.35 + 0.5 * lull * lull + gust, leanX: s.lean.x, leanY: s.lean.y, lookX: s.lookX, lookY: s.lookY, enter: s.enter };

    const lightMode = look.tone === "page" && s.dark;
    const color = look.tone === "accent" ? "#1e0b4b" : lightMode ? "rgba(195, 165, 255, 0.55)" : "#2b1d52";
    const opts = { mode: lightMode ? "light" : "shadow", color };
    paintLayer(near.getContext("2d"), w, h, s.canopy, [0, 1], state, { ...opts, frame: false });
    paintLayer(far.getContext("2d"), fw, fh, s.canopy, [2], state, opts);
  });

  // Follow the light/dark switch.
  useEffect(() => {
    const sync = () => { st.current.dark = isDarkPage(); redraw(); };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const ro = new ResizeObserver(() => redraw());
    if (box.current) ro.observe(box.current);
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [redraw]);

  // How strong the light is. Shadows on a light page stay faint so text keeps its contrast; in the dark theme the
  // sunlit gaps are screened on, a little stronger. `strength` scales all of it.
  const darkClasses = tone === "page" ? "dark:mix-blend-screen" : "";
  const nearO = tone === "accent" ? 0.34 : 0.13;
  const farO = tone === "accent" ? 0.26 : 0.1;
  const dark = tone === "accent" ? 1 : 2.6; // dark theme: multiplier (via a CSS variable, so the server render matches)
  return (
    <div ref={box} aria-hidden="true" data-still={still ? "" : undefined} className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      <canvas ref={farRef} className={`absolute inset-0 h-full w-full opacity-(--o) dark:opacity-(--od) mix-blend-multiply ${darkClasses} [filter:blur(10px)]`} style={{ "--o": farO * strength, "--od": Math.min(1, farO * strength * dark) }} />
      <canvas ref={nearRef} className={`absolute inset-0 h-full w-full opacity-(--o) dark:opacity-(--od) mix-blend-multiply ${darkClasses} [filter:blur(1.5px)]`} style={{ "--o": nearO * strength, "--od": Math.min(1, nearO * strength * dark) }} />
    </div>
  );
}
