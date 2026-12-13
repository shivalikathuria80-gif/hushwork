"use client";

import { useEffect, useRef, useState } from "react";
import { animate, createTimer, remove, stagger } from "animejs";
import { brand, fit, withAlpha } from "./canvasKit";

// The Deploys tab's interactive scene: an HTML canvas "release river". Two lanes, Production on top and Preview below; each deploy is a dot on its
// lane, oldest left and newest right, coloured by how it went (green live, red failed, violet still building, grey cancelled). Dashes flow along the
// lanes toward the newest deploy, a building deploy has a spinning arc, the live production deploy wears a halo and a LIVE tag, and a failed one
// shakes when it lands. Hover for the commit, click to open it. anime.js moves everything (lanes draw in, dots drop in one after another with a
// bounce, failed dots shake, the picked dot pulses). Reduce motion or the motion pause: drawn once, still. The list beside it does the same job
// with a keyboard.

const TONE = { READY: "success", ERROR: "error", CANCELED: "mute", BUILDING: "accent", QUEUED: "accent", INITIALIZING: "accent" };
const busy = (state) => state === "BUILDING" || state === "QUEUED" || state === "INITIALIZING";
const ago = (iso) => {
  const m = Math.round((Date.now() - Date.parse(iso ?? "")) / 60000);
  if (!Number.isFinite(m)) return "";
  return m < 60 ? `${Math.max(1, m)}m` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

export default function DeployMap({ deployments, selected, onSelect, still = false, label }) {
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
    const s = { w: 1, h: 1, nodes: [], lanes: { draw: 1 }, ring: { v: 0 }, t: 0, still: true, selected: null, hover: null, colors: brand(), list: [] };
    const laneY = (production) => (production ? s.h * 0.36 : s.h * 0.72);
    const left = 70;
    const right = () => s.w - 40;

    const draw = () => {
      const { w, h, colors } = s;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = withAlpha(colors.mute, 0.14);
      for (let x = 12; x < w; x += 24) for (let y = 12; y < h; y += 24) ctx.fillRect(x, y, 1, 1);
      // lanes: a hairline that draws in, with dashes flowing toward the newest deploy
      ctx.font = "500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      for (const production of [true, false]) {
        const y = laneY(production);
        const end = left + (right() - left) * s.lanes.draw;
        ctx.strokeStyle = withAlpha(colors.mute, 0.3);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(end, y); ctx.stroke();
        ctx.setLineDash([3, 9]);
        ctx.lineDashOffset = s.still ? 0 : -s.t * 22;
        ctx.strokeStyle = withAlpha(colors.accent, production ? 0.55 : 0.35);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(end, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.textAlign = "left";
        ctx.fillStyle = withAlpha(colors.mute, 0.95);
        ctx.fillText(production ? "PRODUCTION" : "PREVIEW", 16, y - 14);
      }
      // dots
      for (const node of s.nodes) {
        if (node.r <= 0.1) continue;
        const d = node.deploy;
        const color = colors[TONE[d.state]] ?? colors.mute;
        const x = node.x + node.shake;
        const y = node.y + node.drop;
        const r = node.r * (1 + node.hover * 0.3);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
        glow.addColorStop(0, withAlpha(color, 0.35));
        glow.addColorStop(1, withAlpha(color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, r * 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = withAlpha(color, 0.65 + 0.35 * node.hover);
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = withAlpha("#ffffff", 0.5);
        ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, Math.max(1, r * 0.22), 0, Math.PI * 2); ctx.fill();
        if (busy(d.state)) {
          const a = s.still ? 0 : s.t * 4;
          ctx.strokeStyle = withAlpha(colors.accent, 0.9);
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, r + 5, a, a + Math.PI * 1.2); ctx.stroke();
        }
        if (node.live) {
          ctx.strokeStyle = withAlpha(colors.success, 0.45 + (s.still ? 0 : Math.sin(s.t * 2) * 0.15));
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y, r + 7, 0, Math.PI * 2); ctx.stroke();
          ctx.textAlign = "center";
          ctx.fillStyle = withAlpha(colors.success, 1);
          ctx.fillText("LIVE", x, y - r - 14);
        }
        if (s.selected === d.id) {
          ctx.strokeStyle = withAlpha(colors.ink, 0.9);
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = withAlpha(color, 0.7 * (1 - s.ring.v));
          ctx.beginPath(); ctx.arc(x, y, r + 4 + s.ring.v * 20, 0, Math.PI * 2); ctx.stroke();
        }
        if (node.tick) {
          ctx.textAlign = "center";
          ctx.fillStyle = withAlpha(colors.mute, 0.8);
          ctx.fillText(ago(d.created), x, laneY(d.production) + (d.production ? 34 : 34));
        }
      }
    };

    const place = (list, entrance) => {
      s.list = list;
      remove(s.nodes);
      const ordered = [...list].reverse(); // oldest first, left to right
      const step = ordered.length > 1 ? (right() - left - 20) / (ordered.length - 1) : 0;
      const liveId = list.find((one) => one.production && one.state === "READY")?.id;
      s.nodes = ordered.map((deploy, i) => ({
        deploy,
        x: ordered.length > 1 ? left + 10 + i * step : (left + right()) / 2,
        y: laneY(deploy.production),
        tr: Math.max(6, Math.min(12, 6 + (deploy.seconds ?? 30) / 40)),
        r: 0, drop: 0, shake: 0, hover: 0,
        live: deploy.id === liveId,
        tick: i % Math.max(1, Math.ceil(ordered.length / 8)) === 0 || i === ordered.length - 1,
      }));
      if (!entrance || s.still) {
        for (const node of s.nodes) node.r = node.tr;
        s.lanes.draw = 1;
        return draw();
      }
      s.lanes.draw = 0;
      animate(s.lanes, { draw: 1, duration: 900, ease: "outExpo" });
      for (const node of s.nodes) node.drop = -28;
      animate(s.nodes, { r: (node) => node.tr, drop: 0, duration: 900, delay: stagger(45, { start: 250 }), ease: "outBack(2.2)" });
      const failed = s.nodes.filter((node) => node.deploy.state === "ERROR");
      animate(failed, { shake: [{ to: -5, duration: 70 }, { to: 5, duration: 70 }, { to: -3, duration: 70 }, { to: 0, duration: 260, ease: "outElastic(1, .4)" }], delay: stagger(45, { start: 900 }) });
    };

    const loop = createTimer({ autoplay: false, onUpdate: (timer) => { s.t = timer.currentTime / 1000; draw(); } });
    const setStill = (value) => {
      s.still = value;
      if (value) {
        loop.pause();
        remove(s.ring);
        for (const node of s.nodes) { node.r = node.tr; node.drop = 0; node.shake = 0; }
        s.lanes.draw = 1;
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
        const node = s.nodes.find((one) => one.deploy.id === id);
        if (node) animate(node, { r: [node.tr * 1.6, node.tr], duration: 900, ease: "outElastic(1, .5)" });
      }
      draw();
    };
    const resize = () => {
      const { w, h } = fit(canvas, ctx, host);
      s.w = w;
      s.h = h;
      place(s.list, false);
    };

    const at = (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      let best = null;
      let bestD = Infinity;
      for (const node of s.nodes) {
        const d = Math.hypot(node.x - x, node.y - y);
        if (d < node.tr + 9 && d < bestD) { best = node; bestD = d; }
      }
      return { node: best, x, y };
    };
    const onMove = (event) => {
      const { node, x, y } = at(event);
      canvas.style.cursor = node ? "pointer" : "default";
      if (tip.current) tip.current.style.transform = `translate(${Math.min(x + 14, s.w - 270)}px, ${Math.max(0, y - 12)}px)`;
      if (node === s.hover) return;
      if (s.hover) { if (s.still) s.hover.hover = 0; else animate(s.hover, { hover: 0, duration: 220, ease: "outQuad" }); }
      s.hover = node;
      if (node) { if (s.still) node.hover = 1; else animate(node, { hover: 1, duration: 260, ease: "outBack(2)" }); }
      if (s.still) draw();
      setHovered(node ? node.deploy : null);
    };
    const onLeave = () => {
      if (s.hover) { if (s.still) s.hover.hover = 0; else animate(s.hover, { hover: 0, duration: 220 }); }
      s.hover = null;
      setHovered(null);
      if (s.still) draw();
    };
    const onClick = (event) => {
      const { node } = at(event);
      if (node) s.onSelect?.(node.deploy.id);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const themeWatch = new MutationObserver(() => { s.colors = brand(); draw(); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("click", onClick);
    resize();
    scene.current = { place, setStill, setSelected, s };
    return () => {
      loop.cancel();
      remove(s.nodes);
      remove(s.lanes);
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
  useEffect(() => { scene.current?.place(deployments, true); }, [deployments]);
  useEffect(() => { scene.current?.setSelected(selected ?? null); }, [selected]);

  return (
    <div ref={box} className="relative h-[260px] w-full overflow-hidden sm:h-[280px]">
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 h-full w-full" />
      <div ref={tip} aria-hidden="true" className={`pointer-events-none absolute left-0 top-0 w-64 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur transition-opacity duration-150 ${hovered ? "opacity-100" : "opacity-0"}`}>
        {hovered && (
          <>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-mute">{hovered.production ? "Production" : "Preview"} · {hovered.state.toLowerCase()} · {ago(hovered.created)} ago</p>
            <p className="mt-1 line-clamp-2 text-[13px] font-medium leading-snug text-ink">{hovered.message || "No commit message"}</p>
            <p className="mt-1.5 truncate font-mono text-[11.5px] text-mute">{hovered.branch || "no branch"}{hovered.sha ? ` · ${hovered.sha.slice(0, 7)}` : ""}{hovered.author ? ` · ${hovered.author}` : ""}</p>
            {hovered.seconds !== null && <p className="mt-0.5 font-mono text-[11px] text-mute">Built in {hovered.seconds}s</p>}
          </>
        )}
      </div>
    </div>
  );
}
