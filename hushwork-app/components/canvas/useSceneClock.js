"use client";

import { useEffect, useRef } from "react";
import { useMotionPause } from "../MotionProvider";
import { usePrefersReducedMotion } from "../usePrefersReducedMotion";

// The clock behind the canvas scenes. It calls draw(dt, still) on every frame while the element is on screen, the tab
// is visible, motion is not paused and the visitor has not asked for reduced motion. In any of those cases it draws
// one still frame instead (still = true), so the scene is always there, just not moving.
// draw must return nothing; `redraw()` (returned) asks for one more frame, for example after a resize.
export function useSceneClock(ref, draw) {
  const { paused } = useMotionPause();
  const reduce = usePrefersReducedMotion();
  const drawRef = useRef(draw);
  const kickRef = useRef(() => {});
  useEffect(() => { drawRef.current = draw; });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let last = 0;
    let onScreen = false;
    const still = paused || reduce;

    const frame = (now) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      drawRef.current(dt, false);
      raf = requestAnimationFrame(frame);
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };
    const update = () => {
      stop();
      if (!onScreen) return;
      if (still || document.hidden) {
        raf = requestAnimationFrame(() => { raf = 0; drawRef.current(0, true); });
      } else {
        raf = requestAnimationFrame(frame);
      }
    };
    kickRef.current = () => { if (!raf) update(); };

    const io = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; update(); }, { rootMargin: "120px 0px" });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
      kickRef.current = () => {};
    };
  }, [ref, paused, reduce]);

  return { redraw: () => kickRef.current(), still: paused || reduce };
}

// The pointer, shared by every scene: where it is and how fast it moves (CSS pixels, and pixels a second).
const pointer = { x: -1, y: -1, vx: 0, vy: 0, t: 0, seen: false };
let listening = false;
export function usePointer() {
  useEffect(() => {
    if (listening) return;
    listening = true;
    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const now = performance.now();
      const dt = Math.max(8, now - pointer.t) / 1000;
      if (pointer.seen) {
        pointer.vx = pointer.vx * 0.6 + ((e.clientX - pointer.x) / dt) * 0.4;
        pointer.vy = pointer.vy * 0.6 + ((e.clientY - pointer.y) / dt) * 0.4;
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.t = now;
      pointer.seen = true;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
  }, []);
  return pointer;
}

// The pointer's speed fades out on its own once the hand stops.
export function pointerSpeed(p) {
  const idle = (performance.now() - p.t) / 1000;
  const fade = Math.exp(-idle * 6);
  return { vx: p.vx * fade, vy: p.vy * fade };
}
