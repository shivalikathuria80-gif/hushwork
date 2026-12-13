"use client";

import { useEffect, useRef } from "react";
import { isDarkPage, paintWordMask, softCopy, tinted } from "./sunlight";
import { usePointer, useSceneClock } from "./useSceneClock";

// A heading pressed into the page like letterpress on paper, lit from a window.
// The words stay real HTML (readable, selectable, translatable, found by search engines). A canvas reads where each
// word sits and paints, behind the words:
//   - a soft shadow cast away from the light,
//   - a thin bright edge on the side that faces the light (the rim of the pressed letters),
// and, over the words, a slow glint of violet light that drifts across the letters.
// The light comes from the top right (the window of the DappledLight scenes) and turns toward your pointer.
// With reduce motion on, or motion paused, it is drawn once with the light in its resting place.
// tone: "page" (on the page background) or "accent" (on the violet band, white letters).
export default function LitText({ as: Tag = "h2", className = "", children, depth = 1, tone = "page", glint = true, ...rest }) {
  const el = useRef(null);
  const behind = useRef(null);
  const over = useRef(null);
  const pointer = usePointer();
  const st = useRef({ mask: null, soft: null, rim: null, shade: null, key: "", lx: 0.6, ly: -0.8, time: 0, dark: false, pad: 0, scale: 1, ready: false });

  // Builds the word mask again: after the fonts load, when the heading's entrance has finished, on resize and on a theme change.
  const rebuild = () => {
    const root = el.current;
    const b = behind.current;
    const o = over.current;
    if (!root || !b || !o) return false;
    const r = root.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const s = st.current;
    // Layout size, not screen size: a parent may be scaled while it settles in (TiltIn).
    const lw = root.offsetWidth, lh = root.offsetHeight;
    const unscale = lw / r.width;
    const pad = Math.round(Math.min(48, Math.max(20, lh * 0.3)));
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round((lw + pad * 2) * scale);
    const H = Math.round((lh + pad * 2) * scale);
    for (const c of [b, o]) {
      c.width = W; c.height = H;
      Object.assign(c.style, { left: `${-pad}px`, top: `${-pad}px`, width: `${lw + pad * 2}px`, height: `${lh + pad * 2}px` });
    }
    const mask = document.createElement("canvas");
    mask.width = W; mask.height = H;
    const count = paintWordMask(mask.getContext("2d"), root, { origin: { x: r.left, y: r.top }, pad, unscale }, scale, (p) => p.tagName === "CANVAS");
    if (!count) return false;
    s.dark = isDarkPage();
    s.mask = mask;
    s.pad = pad;
    s.scale = scale;
    const shadow = tone === "accent" ? "rgba(30, 11, 75, 1)" : s.dark ? "rgba(0, 0, 0, 1)" : "rgba(76, 29, 149, 1)";
    s.soft = tinted(softCopy(mask, 7), shadow);
    s.shade = tinted(softCopy(mask, 2.5), shadow);
    s.rim = tinted(mask, tone === "accent" ? "rgba(255,255,255,1)" : s.dark ? "#c3a5ff" : "#ffffff");
    s.glow = tinted(mask, "#ffffff");
    s.ready = true;
    return true;
  };

  const { redraw, still } = useSceneClock(el, (dt, isStill) => {
    const s = st.current;
    if (!s.ready && !rebuild()) return;
    const b = behind.current;
    const o = over.current;
    const root = el.current;
    if (!b || !o || !root) return;
    const r = root.getBoundingClientRect();
    // Where the light comes from, as a direction: resting top right, turning toward the pointer when it is near.
    let tx = 0.6, ty = -0.8;
    if (!isStill && pointer.seen) {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = pointer.x - cx, dy = pointer.y - cy;
      const d = Math.hypot(dx, dy);
      const near = Math.max(0, 1 - d / 900);
      if (d > 1) { tx = tx * (1 - near) + (dx / d) * near; ty = ty * (1 - near) + (dy / d) * near; }
      const n = Math.hypot(tx, ty) || 1; tx /= n; ty /= n;
    }
    if (isStill) { s.lx = tx; s.ly = ty; } else {
      const ease = 1 - Math.exp(-dt * 4);
      s.lx += (tx - s.lx) * ease;
      s.ly += (ty - s.ly) * ease;
      s.time += dt;
    }
    const W = b.width, H = b.height;
    const k = s.scale * depth;
    // Behind the words: the cast shadow (wide, away from the light), the contact shadow (tight), the lit rim.
    const bc = b.getContext("2d");
    bc.clearRect(0, 0, W, H);
    const accent = tone === "accent";
    bc.globalAlpha = accent ? 0.38 : s.dark ? 0.7 : 0.2;
    bc.drawImage(s.soft, -s.lx * 9 * k, -s.ly * 9 * k);
    bc.globalAlpha = accent ? 0.3 : s.dark ? 0.6 : 0.22;
    bc.drawImage(s.shade, -s.lx * 2.2 * k, -s.ly * 2.2 * k);
    bc.globalAlpha = accent ? 0.35 : s.dark ? 0.35 : 0.95;
    bc.drawImage(s.rim, s.lx * 1.2 * k, s.ly * 1.2 * k);
    bc.globalAlpha = 1;

    // Over the words: a soft band of light drifting across the letters, plus a pool where the pointer is.
    const oc = o.getContext("2d");
    oc.clearRect(0, 0, W, H);
    if (!glint) return;
    oc.globalCompositeOperation = "source-over";
    oc.drawImage(s.glow, 0, 0);
    oc.globalCompositeOperation = "source-in";
    const t = isStill ? 2.2 : s.time;
    const sweep = ((t * 0.08) % 1.6) - 0.3; // 0..1 is across the heading, the rest is a pause off to the side
    const gx = sweep * W, gy = H * 0.5;
    const band = oc.createLinearGradient(gx - W * 0.25, gy - H, gx + W * 0.25, gy + H);
    const lit = accent ? "rgba(255,255,255," : s.dark ? "rgba(214,194,255," : "rgba(167,128,255,";
    band.addColorStop(0, lit + "0)");
    band.addColorStop(0.5, lit + (accent ? "0.35)" : "0.55)"));
    band.addColorStop(1, lit + "0)");
    oc.fillStyle = band;
    oc.fillRect(0, 0, W, H);
    if (!isStill && pointer.seen) {
      const px = (pointer.x - r.left + s.pad) * s.scale, py = (pointer.y - r.top + s.pad) * s.scale;
      const pool = oc.createRadialGradient(px, py, 0, px, py, 220 * s.scale);
      pool.addColorStop(0, lit + "0.5)");
      pool.addColorStop(1, lit + "0)");
      oc.globalCompositeOperation = "source-atop";
      oc.fillStyle = pool;
      oc.fillRect(0, 0, W, H);
    }
    oc.globalCompositeOperation = "source-over";
  });

  useEffect(() => {
    const root = el.current;
    if (!root) return;
    let cancelled = false;
    const again = () => { st.current.ready = false; redraw(); };
    // Wait for the fonts and for the heading's own entrance (the words rising in), then read the words.
    const settle = async () => {
      try { await document.fonts?.ready; } catch {}
      const running = root.getAnimations ? root.getAnimations({ subtree: true }) : [];
      await Promise.allSettled(running.map((a) => a.finished));
      if (!cancelled) { again(); root.dataset.lit = ""; }
    };
    settle();
    const ro = new ResizeObserver(again);
    ro.observe(root);
    const mo = new MutationObserver(again);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { cancelled = true; ro.disconnect(); mo.disconnect(); };
  }, [redraw]);

  const overBlend = tone === "accent" ? "mix-blend-soft-light" : "mix-blend-screen dark:mix-blend-overlay";
  return (
    <Tag ref={el} className={`relative isolate ${className}`} data-still={still ? "" : undefined} {...rest}>
      <canvas ref={behind} aria-hidden="true" className="hw-lit pointer-events-none absolute -z-10" />
      {children}
      <canvas ref={over} aria-hidden="true" className={`hw-lit pointer-events-none absolute ${overBlend}`} />
    </Tag>
  );
}
