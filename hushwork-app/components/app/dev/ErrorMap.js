"use client";

import { useEffect, useRef, useState } from "react";
import { animate, createTimer, remove, spring, stagger } from "animejs";

// The Errors tab's interactive scene: an HTML canvas "constellation" of the person's Sentry errors. Each kind of error (TypeError, ChunkLoadError...)
// is a star hub; each error is a dot around its hub, bigger the more often it happened, coloured by level (red error, amber warning, violet info).
// Hover a dot for its details (an HTML tooltip over the canvas), click it to open it. anime.js moves everything: dots spring out of their hub when
// data arrives, a shock ring rolls out of each hub, the picked dot pulses, hovering lifts a dot, and picking a kind dims the others.
// All colours come from the page's own brand colour settings (so light and dark follow the theme). Reduce motion or the motion pause: no drifting,
// no entrance, drawn once on each change. The list beside it does the same job with a keyboard, so the canvas itself is only a picture for readers.

const css = (name, fallback) => {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
};
const withAlpha = (color, alpha) => {
  const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (!hex) return color;
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  const n = Number.parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};
const sizeOf = (count) => Math.max(4, Math.min(22, 4 + 3.1 * Math.log2(1 + count)));
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));

// Hub positions: an ellipse around the middle (one hub sits in the middle), busiest kind first, at the top.
// `left`: room kept free on the left for the numbers that sit over the map on wide screens.
function layout(issues, fullW, h) {
  const left = fullW >= 700 ? 200 : 0;
  const w = fullW - left;
  const kinds = [];
  for (const issue of issues) if (!kinds.includes(issue.kind)) kinds.push(issue.kind);
  const hubs = kinds.slice(0, 9).map((kind, i, all) => {
    if (all.length === 1) return { kind, x: left + w / 2, y: h / 2 };
    const angle = -Math.PI / 2 + (i / all.length) * Math.PI * 2;
    return { kind, x: left + w / 2 + Math.cos(angle) * w * 0.34, y: h / 2 + Math.sin(angle) * h * 0.3 };
  });
  const byKind = new Map(hubs.map((hub) => [hub.kind, { hub, n: 0, total: 0 }]));
  const other = hubs[hubs.length - 1];
  const nodes = issues.map((issue) => {
    const slot = byKind.get(issue.kind) ?? byKind.get(other.kind);
    const j = slot.n++;
    slot.total += issue.count;
    slot.extent = Math.max(slot.extent ?? 0, (26 + 15 * Math.sqrt(j)) * 0.8 + sizeOf(issue.count));
    const angle = j * 2.39996 + 0.6; // golden angle: dots spread evenly around the hub
    const dist = 26 + 15 * Math.sqrt(j);
    return { issue, hub: slot.hub, tx: slot.hub.x + Math.cos(angle) * dist, ty: slot.hub.y + Math.sin(angle) * dist * 0.8, tr: sizeOf(issue.count), r: 0, k: 0, hover: 0, dim: 1, phase: (j * 1.37) % 6.283 };
  });
  for (const hub of hubs) { hub.total = byKind.get(hub.kind).total; hub.extent = byKind.get(hub.kind).extent ?? 10; }
  return { hubs, nodes };
}

export default function ErrorMap({ issues, selected, focusKind, onSelect, still = false, label }) {
  const box = useRef(null);
  const canvasRef = useRef(null);
  const tip = useRef(null);
  const scene = useRef(null);
  const [hovered, setHovered] = useState(null);

  useEffect(() => {
    const host = box.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!host || !ctx) return;
    const s = { w: 1, h: 1, hubs: [], nodes: [], waves: [], ring: { v: 0 }, t: 0, still: true, selected: null, focus: null, hover: null, colors: {} };
    const paint = () => {
      s.colors = { accent: css("--accent", "#7c3aed"), error: css("--error", "#dc2626"), warning: css("--warning", "#d97706"), ink: css("--ink", "#18181b"), mute: css("--mute", "#71717a"), line: css("--line", "#e4e4e7") };
    };
    paint();
    const tone = (issue) => (issue.level === "fatal" || issue.level === "error" ? s.colors.error : issue.level === "warning" ? s.colors.warning : s.colors.accent);

    const draw = () => {
      const { w, h, colors } = s;
      ctx.clearRect(0, 0, w, h);
      // a hairline dot grid, like a star chart
      ctx.fillStyle = withAlpha(colors.mute, 0.16);
      for (let x = 12; x < w; x += 24) for (let y = 12; y < h; y += 24) ctx.fillRect(x, y, 1, 1);
      // constellation lines between hubs
      ctx.setLineDash([2, 5]);
      ctx.strokeStyle = withAlpha(colors.accent, 0.28);
      ctx.lineWidth = 1;
      if (s.hubs.length > 1) {
        ctx.beginPath();
        s.hubs.forEach((hub, i) => (i ? ctx.lineTo(hub.x, hub.y) : ctx.moveTo(hub.x, hub.y)));
        ctx.closePath();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // shock rings out of the hubs when new data arrives
      for (const wave of s.waves) {
        if (wave.v <= 0 || wave.v >= 1) continue;
        ctx.strokeStyle = withAlpha(colors.accent, 0.45 * (1 - wave.v));
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(wave.hub.x, wave.hub.y, 8 + wave.v * 90, 0, Math.PI * 2);
        ctx.stroke();
      }
      // spokes from each dot to its hub
      for (const node of s.nodes) {
        const x = node.hub.x + (node.tx - node.hub.x) * node.k + (s.still ? 0 : Math.sin(s.t * 0.7 + node.phase) * 2.5);
        const y = node.hub.y + (node.ty - node.hub.y) * node.k + (s.still ? 0 : Math.cos(s.t * 0.6 + node.phase) * 2.5);
        node.x = x;
        node.y = y;
        ctx.strokeStyle = withAlpha(colors.mute, 0.22 * node.dim);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(node.hub.x, node.hub.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      // hubs and their labels
      ctx.font = "500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      for (const hub of s.hubs) {
        const dim = s.focus && s.focus !== hub.kind ? 0.3 : 1;
        ctx.fillStyle = withAlpha(colors.accent, 0.9 * dim);
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = withAlpha(colors.accent, 0.35 * dim);
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 7 + (s.still ? 0 : Math.sin(s.t * 1.6) * 1.2), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = withAlpha(colors.ink, 0.75 * dim);
        const above = hub.y <= s.h / 2;
        const ly = above ? Math.max(14, hub.y - hub.extent - 10) : Math.min(s.h - 8, hub.y + hub.extent + 18);
        ctx.fillText(`${hub.kind.toUpperCase().slice(0, 28)} · ${short(hub.total)}`, Math.max(60, Math.min(s.w - 60, hub.x)), ly);
      }
      // the dots
      for (const node of s.nodes) {
        if (node.r <= 0.1) continue;
        const color = tone(node.issue);
        const r = node.r * (1 + node.hover * 0.35);
        const glow = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, r * 2.6);
        glow.addColorStop(0, withAlpha(color, 0.35 * node.dim));
        glow.addColorStop(1, withAlpha(color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(node.x, node.y, r * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = withAlpha(color, (0.55 + 0.45 * node.hover) * node.dim);
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = withAlpha("#ffffff", 0.5 * node.dim);
        ctx.beginPath();
        ctx.arc(node.x - r * 0.3, node.y - r * 0.3, Math.max(1, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
        if (s.selected === node.issue.id) {
          ctx.strokeStyle = withAlpha(colors.ink, 0.9);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(node.x, node.y, r + 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = withAlpha(color, 0.7 * (1 - s.ring.v));
          ctx.beginPath();
          ctx.arc(node.x, node.y, r + 4 + s.ring.v * 22, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    };

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      s.w = w;
      s.h = h;
      if (s.issues) place(s.issues, false);
      draw();
    };

    // New data: lay it out, then (with motion) spring every dot out of its hub, a few at a time, and roll a ring out of each hub.
    const place = (list, entrance) => {
      s.issues = list;
      const old = new Map(s.nodes.map((node) => [node.issue.id, node]));
      remove(s.nodes);
      const laid = layout(list, s.w, s.h);
      s.hubs = laid.hubs;
      s.nodes = laid.nodes;
      const moving = entrance && !s.still;
      for (const node of s.nodes) {
        const was = old.get(node.issue.id);
        node.dim = s.focus && s.focus !== node.issue.kind ? 0.22 : 1;
        if (!moving || was) { node.r = node.tr; node.k = 1; }
      }
      if (!moving) return draw();
      const fresh = s.nodes.filter((node) => node.r === 0);
      animate(fresh, { r: (node) => node.tr, duration: 1100, delay: stagger(28), ease: "outElastic(1, .55)" });
      animate(fresh, { k: 1, delay: stagger(28), ease: spring({ stiffness: 90, damping: 11 }) });
      remove(s.waves);
      s.waves = s.hubs.map((hub) => ({ hub, v: 0 }));
      animate(s.waves, { v: [0, 1], duration: 1600, delay: stagger(120), ease: "outExpo" });
    };

    const loop = createTimer({ autoplay: false, onUpdate: (timer) => { s.t = timer.currentTime / 1000; draw(); } });
    const setStill = (value) => {
      s.still = value;
      if (value) {
        loop.pause();
        remove(s.ring);
        for (const node of s.nodes) { node.r = node.tr; node.k = 1; }
        draw();
      } else {
        loop.play();
        if (s.selected) animate(s.ring, { v: [0, 1], duration: 1500, loop: true, ease: "outCubic" });
      }
    };
    const setSelected = (id) => {
      s.selected = id;
      remove(s.ring);
      s.ring.v = 0;
      if (id && !s.still) {
        animate(s.ring, { v: [0, 1], duration: 1500, loop: true, ease: "outCubic" });
        const node = s.nodes.find((one) => one.issue.id === id);
        if (node) animate(node, { r: [node.tr * 1.6, node.tr], duration: 900, ease: "outElastic(1, .5)" });
      }
      draw();
    };
    const setFocus = (kind) => {
      s.focus = kind;
      if (s.still) {
        for (const node of s.nodes) node.dim = kind && node.issue.kind !== kind ? 0.22 : 1;
        return draw();
      }
      animate(s.nodes, { dim: (node) => (kind && node.issue.kind !== kind ? 0.22 : 1), duration: 420, ease: "outQuad" });
    };

    const at = (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      let best = null;
      let bestD = Infinity;
      for (const node of s.nodes) {
        const d = Math.hypot((node.x ?? node.tx) - x, (node.y ?? node.ty) - y);
        if (d < node.tr + 8 && d < bestD) { best = node; bestD = d; }
      }
      return { node: best, x, y };
    };
    const onMove = (event) => {
      const { node, x, y } = at(event);
      canvas.style.cursor = node ? "pointer" : "default";
      if (tip.current) tip.current.style.transform = `translate(${Math.min(x + 14, s.w - 250)}px, ${Math.max(0, y - 12)}px)`;
      if (node === s.hover) return;
      if (s.hover) { const leaving = s.hover; if (s.still) leaving.hover = 0; else animate(leaving, { hover: 0, duration: 220, ease: "outQuad" }); }
      s.hover = node;
      if (node) { if (s.still) node.hover = 1; else animate(node, { hover: 1, duration: 260, ease: "outBack(2)" }); }
      if (s.still) draw();
      setHovered(node ? node.issue : null);
    };
    const onLeave = () => {
      if (s.hover) { if (s.still) s.hover.hover = 0; else animate(s.hover, { hover: 0, duration: 220 }); }
      s.hover = null;
      setHovered(null);
      if (s.still) draw();
    };
    const onClick = (event) => {
      const { node } = at(event);
      if (node) s.onSelect?.(node.issue.id);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const themeWatch = new MutationObserver(() => { paint(); draw(); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("click", onClick);
    resize();
    scene.current = { place, setStill, setSelected, setFocus, s };
    return () => {
      loop.cancel();
      remove(s.nodes);
      remove(s.waves);
      remove(s.ring);
      ro.disconnect();
      themeWatch.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("click", onClick);
      scene.current = null;
    };
  }, []);

  useEffect(() => { if (scene.current) scene.current.s.onSelect = onSelect; }, [onSelect]);
  useEffect(() => { scene.current?.setStill(still); }, [still]);
  useEffect(() => { scene.current?.place(issues, true); }, [issues]);
  useEffect(() => { scene.current?.setSelected(selected ?? null); }, [selected]);
  useEffect(() => { scene.current?.setFocus(focusKind ?? null); }, [focusKind]);

  return (
    <div ref={box} className="relative h-[340px] w-full overflow-hidden sm:h-[380px]">
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 h-full w-full" />
      <div ref={tip} aria-hidden="true" className={`pointer-events-none absolute left-0 top-0 w-60 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur transition-opacity duration-150 ${hovered ? "opacity-100" : "opacity-0"}`}>
        {hovered && (
          <>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-mute">{hovered.kind} · {hovered.project || hovered.shortId}</p>
            <p className="mt-1 line-clamp-2 text-[13px] font-medium leading-snug text-ink">{hovered.title}</p>
            <p className="mt-1.5 font-mono text-[11.5px] text-mute">{hovered.count.toLocaleString()} events · {hovered.users.toLocaleString()} people</p>
            {hovered.where && <p className="mt-0.5 truncate font-mono text-[11px] text-mute">{hovered.where}</p>}
          </>
        )}
      </div>
    </div>
  );
}
