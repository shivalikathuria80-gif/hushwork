"use client";

import { useEffect, useRef, useState } from "react";
import { animate, createTimer, remove, stagger } from "animejs";
import { brand, fit, withAlpha } from "./canvasKit";

// The Alerts tab's scene: an HTML canvas radar. The sweep turns while watch alerts are on (still when off); each alert sent in the past week is a
// blip, closer to the middle the more recent (rings at 1 hour, 6 hours, 1 day and 1 week), errors on the right half and deploys on the left. A blip
// flares as the sweep passes it. Hover for what it said, click to open it. anime.js: blips pop in one after another, the picked blip pulses, and a
// ping rolls out of the middle when the settings are saved. Reduce motion or the motion pause: drawn once, still.

const RINGS = [{ h: 1, label: "1H" }, { h: 6, label: "6H" }, { h: 24, label: "1D" }, { h: 168, label: "7D" }];
const ageHours = (iso) => Math.max(0.02, (Date.now() - Date.parse(iso ?? "")) / 3_600_000);
const radiusFor = (hours, max) => (Math.log(1 + Math.min(hours, 168)) / Math.log(169)) * max;
const TONE = { error_new: "error", error_spike: "warning", build_failed: "error", page_down: "warning" };

export default function AlertRadar({ alerts, on, ping, still = false, onOpen }) {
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
    const s = { w: 1, h: 1, blips: [], sweep: { a: -Math.PI / 2 }, pings: [], t: 0, still: true, on: false, hover: null, colors: brand(), list: [] };
    const centre = () => ({ x: s.w / 2, y: s.h / 2, r: Math.min(s.w, s.h) / 2 - 22 });

    const draw = () => {
      const { colors } = s;
      const c = centre();
      ctx.clearRect(0, 0, s.w, s.h);
      // rings and cross hairs
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "left";
      for (const ring of RINGS) {
        const r = radiusFor(ring.h, c.r);
        ctx.strokeStyle = withAlpha(colors.mute, 0.28);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = withAlpha(colors.mute, 0.8);
        ctx.fillText(ring.label, c.x + 4, c.y - r + 12);
      }
      ctx.strokeStyle = withAlpha(colors.mute, 0.18);
      ctx.beginPath(); ctx.moveTo(c.x - c.r, c.y); ctx.lineTo(c.x + c.r, c.y); ctx.moveTo(c.x, c.y - c.r); ctx.lineTo(c.x, c.y + c.r); ctx.stroke();
      ctx.fillStyle = withAlpha(colors.mute, 0.9);
      ctx.textAlign = "right"; ctx.fillText("DEPLOYS", c.x - c.r * 0.55, c.y + c.r + 14);
      ctx.textAlign = "left"; ctx.fillText("ERRORS", c.x + c.r * 0.55, c.y + c.r + 14);
      // the sweep: a fading wedge behind a bright arm
      if (s.on) {
        for (let i = 0; i < 24; i += 1) {
          const a0 = s.sweep.a - (i + 1) * 0.035;
          ctx.fillStyle = withAlpha(colors.accent, 0.16 * (1 - i / 24));
          ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, c.r, a0, a0 + 0.036); ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = withAlpha(colors.accent, 0.85);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + Math.cos(s.sweep.a) * c.r, c.y + Math.sin(s.sweep.a) * c.r); ctx.stroke();
      }
      // pings rolling out of the middle
      for (const p of s.pings) {
        if (p.v <= 0 || p.v >= 1) continue;
        ctx.strokeStyle = withAlpha(colors.accent, 0.6 * (1 - p.v));
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(c.x, c.y, p.v * c.r, 0, Math.PI * 2); ctx.stroke();
      }
      // the middle
      ctx.fillStyle = withAlpha(s.on ? colors.success : colors.mute, 0.9);
      ctx.beginPath(); ctx.arc(c.x, c.y, 4, 0, Math.PI * 2); ctx.fill();
      // blips
      for (const blip of s.blips) {
        if (blip.k <= 0.01) continue;
        const r = radiusFor(blip.hours, c.r);
        const x = c.x + Math.cos(blip.angle) * r;
        const y = c.y + Math.sin(blip.angle) * r;
        blip.x = x; blip.y = y;
        const behind = ((s.sweep.a - blip.angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        const flare = s.on && !s.still ? Math.max(0, 1 - behind / 1.4) : 0.5;
        const color = colors[TONE[blip.alert.kind]] ?? colors.accent;
        const size = (4 + blip.hover * 2.5) * blip.k * (1 + blip.pulse * 0.8);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 4);
        glow.addColorStop(0, withAlpha(color, 0.25 + 0.45 * flare));
        glow.addColorStop(1, withAlpha(color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(x, y, size * 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = withAlpha(color, 0.55 + 0.45 * Math.max(flare, blip.hover));
        ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
      }
    };

    const place = (list) => {
      s.list = list;
      remove(s.blips);
      const recent = list.filter((alert) => ageHours(alert.at) <= 168);
      s.blips = recent.map((alert, i) => {
        const deploy = alert.tab === "deploys";
        const spread = ((i * 0.618) % 1) * 2.4 - 1.2; // golden-ratio spread inside the half
        return { alert, hours: ageHours(alert.at), angle: (deploy ? Math.PI : 0) + spread, k: 0, hover: 0, pulse: 0 };
      });
      if (s.still) { for (const blip of s.blips) blip.k = 1; return draw(); }
      animate(s.blips, { k: 1, duration: 900, delay: stagger(70, { start: 200 }), ease: "outElastic(1, .5)" });
    };
    const loop = createTimer({ autoplay: false, onUpdate: (timer) => { s.t = timer.currentTime / 1000; if (s.on) s.sweep.a = -Math.PI / 2 + s.t * 1.1; draw(); } });
    const setState = (still, on) => {
      s.still = still;
      s.on = on;
      if (still || !on) { loop.pause(); for (const blip of s.blips) blip.k = 1; draw(); } else loop.play();
    };
    const doPing = () => {
      if (s.still) return;
      remove(s.pings);
      s.pings = [{ v: 0 }, { v: 0 }];
      animate(s.pings, { v: [0, 1], duration: 1400, delay: stagger(220), ease: "outExpo", onUpdate: () => { if (!s.on) draw(); } });
    };
    const resize = () => { const { w, h } = fit(canvas, ctx, host); s.w = w; s.h = h; draw(); };

    const at = (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      let best = null;
      for (const blip of s.blips) if (blip.x !== undefined && Math.hypot(blip.x - x, blip.y - y) < 12) best = blip;
      return { blip: best, x, y };
    };
    const onMove = (event) => {
      const { blip, x, y } = at(event);
      canvas.style.cursor = blip ? "pointer" : "default";
      if (tip.current) tip.current.style.transform = `translate(${Math.min(x + 14, s.w - 250)}px, ${Math.max(0, y - 12)}px)`;
      if (blip === s.hover) return;
      if (s.hover) { const was = s.hover; if (s.still) was.hover = 0; else animate(was, { hover: 0, duration: 200 }); }
      s.hover = blip;
      if (blip) {
        if (s.still) blip.hover = 1;
        else { animate(blip, { hover: 1, duration: 240, ease: "outBack(2)" }); animate(blip, { pulse: [1, 0], duration: 800, ease: "outExpo" }); }
      }
      if (s.still || !s.on) draw();
      setHovered(blip ? blip.alert : null);
    };
    const onLeave = () => { if (s.hover) s.hover.hover = 0; s.hover = null; setHovered(null); if (s.still || !s.on) draw(); };
    const onClick = (event) => { const { blip } = at(event); if (blip) s.onOpen?.(blip.alert); };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const themeWatch = new MutationObserver(() => { s.colors = brand(); draw(); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("click", onClick);
    resize();
    scene.current = { place, setState, doPing, s };
    return () => {
      loop.cancel();
      remove(s.blips);
      remove(s.pings);
      ro.disconnect();
      themeWatch.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("click", onClick);
      scene.current = null;
    };
  }, []);

  useEffect(() => { if (scene.current) scene.current.s.onOpen = onOpen; }, [onOpen]);
  useEffect(() => { scene.current?.setState(still, on); }, [still, on]);
  useEffect(() => { scene.current?.place(alerts); }, [alerts]);
  useEffect(() => { if (ping) scene.current?.doPing(); }, [ping]);

  return (
    <div ref={box} className="relative h-[320px] w-full overflow-hidden">
      <canvas ref={canvasRef} role="img" aria-label={`${alerts.length} alerts in the past week. The list beside it has the same alerts.`} className="absolute inset-0 h-full w-full" />
      <div ref={tip} aria-hidden="true" className={`pointer-events-none absolute left-0 top-0 w-60 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur transition-opacity duration-150 ${hovered ? "opacity-100" : "opacity-0"}`}>
        {hovered && (
          <>
            <p className="text-[13px] font-medium leading-snug text-ink">{hovered.title}</p>
            <p className="mt-1 line-clamp-3 text-[12px] text-mute">{hovered.text}</p>
          </>
        )}
      </div>
    </div>
  );
}
