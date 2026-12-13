// The drawing side of the landing page's sunlight scenes: no React here, only plain canvas 2D.
//
// The idea comes from "HTML in canvas" pages: the real HTML (headings, buttons) stays in the page, and a canvas reads
// where that HTML sits and paints light around it, as if the page were a sheet of paper on a desk by a window.
// Two pieces use this file:
// - DappledLight: the shadow of a branch and a window frame falling across a section, swaying in a breeze.
// - LitText: a heading pressed into that paper, with a soft shadow that turns away from the light (your pointer).
//
// Everything is drawn small (a quarter of the size, or less) and the browser scales it up, which is also what makes
// the shadows soft. Nothing here starts a loop: the components decide when to draw.

// A small seeded random generator, so the same branch grows on every visit (and on the server and the browser alike).
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Grows a branch that reaches into the frame from one side, in units of the frame (0..1 across, 0..1 down).
// Leaves sit in three layers: near (sharp, sways most), middle, and far (soft, sways least).
// `from` is "right" or "left". `aspect` is width / height, so leaves stay leaf-shaped on wide frames.
export function growCanopy({ seed = 7, from = "right", aspect = 1.6, leaves: count = 150 } = {}) {
  const rand = seeded(seed);
  const side = from === "left" ? -1 : 1;
  const edgeX = from === "left" ? -0.08 : 1.08;
  const branches = [];
  // Three or four boughs leave the edge near the top and bend down across the frame.
  const boughs = 3 + Math.floor(rand() * 2);
  for (let b = 0; b < boughs; b++) {
    const y0 = -0.05 + rand() * 0.35;
    const reach = 0.38 + rand() * 0.3;
    const droop = 0.1 + rand() * 0.35;
    branches.push({
      p0: [edgeX, y0],
      p1: [edgeX - side * reach * 0.55, y0 + droop * 0.2 - 0.05],
      p2: [edgeX - side * reach, y0 + droop],
      width: 0.012 + rand() * 0.01,
      layer: b % 3,
    });
  }
  const at = (br, t) => {
    const u = 1 - t;
    return [
      u * u * br.p0[0] + 2 * u * t * br.p1[0] + t * t * br.p2[0],
      u * u * br.p0[1] + 2 * u * t * br.p1[1] + t * t * br.p2[1],
    ];
  };
  const leaves = [];
  for (let i = 0; i < count; i++) {
    const br = branches[i % branches.length];
    const t = Math.pow(rand(), 0.7);
    const [bx, by] = at(br, t);
    // Leaves fan out around the bough, thicker toward its tip.
    const spread = 0.04 + t * 0.12;
    const layer = rand() < 0.45 ? 0 : rand() < 0.6 ? 1 : 2;
    leaves.push({
      x: bx + (rand() - 0.5) * spread * 2 / Math.max(aspect, 1) * 1.6,
      y: by + (rand() - 0.5) * spread * 1.6,
      len: (0.03 + rand() * 0.035) * (layer === 2 ? 1.35 : 1),
      wid: 0.38 + rand() * 0.2,
      angle: (rand() - 0.5) * Math.PI * 1.4 + (side > 0 ? Math.PI : 0),
      phase: rand() * Math.PI * 2,
      flutter: 0.6 + rand() * 0.9,
      t,
      layer,
    });
  }
  return { branches, leaves, from, aspect, at };
}

// One leaf: a pointed oval drawn with two curves, centred on (0, 0), pointing along +x.
function leafPath(ctx, len, wid) {
  const h = len * wid * 0.5;
  ctx.moveTo(-len * 0.5, 0);
  ctx.quadraticCurveTo(0, -h * 1.6, len * 0.5, 0);
  ctx.quadraticCurveTo(0, h * 1.6, -len * 0.5, 0);
}

// Where the window frame's shadow falls: two bars, slanted like late-morning sun.
const FRAME = [
  { x: 0.28, w: 0.035 },
  { x: 0.66, w: 0.03 },
];

// Paints one layer of the scene into ctx (already sized w x h, in canvas pixels).
// state: { time, breeze, leanX, leanY, lookX, lookY, enter }  (lean and look are about -1..1, enter 0..1)
// mode "shadow": the leaves are drawn dark on a clear canvas (the canvas is multiplied onto a light page).
// mode "light": the canvas is filled with light and the leaves are cut out of it (screened onto a dark page).
export function paintLayer(ctx, w, h, canopy, layers, state, { mode = "shadow", color = "#2a1a55", frame = true } = {}) {
  const { time = 0, breeze = 0.5, leanX = 0, leanY = 0, lookX = 0, lookY = 0, enter = 1 } = state;
  const side = canopy.from === "left" ? -1 : 1;
  const unit = Math.min(w, h);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, w, h);
  if (mode === "light") {
    // A pool of sun, brightest on the window's side, fading across the room.
    const sun = ctx.createRadialGradient(side > 0 ? w * 0.85 : w * 0.15, h * 0.25, 0, side > 0 ? w * 0.85 : w * 0.15, h * 0.25, Math.max(w, h) * 0.75);
    sun.addColorStop(0, color);
    sun.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
  } else {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
  }
  // The whole branch slides in from its side as the section arrives, and drifts a little against the pointer
  // (it is "far above" the page, so it moves less than the hand).
  const slide = (1 - enter) * 0.18 * side;
  const ox = (slide - lookX * 0.015) * w;
  const oy = -lookY * 0.012 * h;

  if (frame && layers.includes(2)) {
    ctx.save();
    ctx.globalAlpha = 0.5; // the frame is further from the page than the branch: a fainter shadow
    ctx.translate(ox * 0.4, oy * 0.4);
    ctx.transform(1, 0, -0.32 * side, 1, 0, 0); // the slant of the sun
    for (const bar of FRAME) {
      ctx.fillRect(bar.x * w + h * 0.16 * side, -h * 0.1, bar.w * w * 0.7, h * 1.2);
    }
    ctx.fillRect(-w * 0.2, h * 0.62, w * 1.6, h * 0.02);
    ctx.restore();
  }

  ctx.lineCap = "round";
  for (const layer of layers) {
    const sway = [1, 0.62, 0.35][layer];
    // Boughs first, thin, then their leaves.
    for (const br of canopy.branches) {
      if (br.layer !== layer || mode === "light") continue;
      ctx.lineWidth = br.width * unit;
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const [bx, by] = canopy.at(br, t);
        const bend = t * t * (Math.sin(time * 0.9 * breeze + layer) * 0.008 + leanX * 0.02) * sway;
        const px = (bx + bend) * w + ox;
        const py = (by + t * t * leanY * 0.015 * sway) * h + oy;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.beginPath();
    for (const leaf of canopy.leaves) {
      if (leaf.layer !== layer) continue;
      // A leaf moves with its bough (more at the tip), and flutters on its own.
      const reach = leaf.t * leaf.t;
      const wave = Math.sin(time * (0.8 + breeze) + leaf.phase + leaf.x * 3) * 0.006 * breeze;
      const dx = (wave + leanX * 0.02 * reach) * sway;
      const dy = (Math.cos(time * 0.7 + leaf.phase) * 0.004 * breeze + leanY * 0.015 * reach) * sway;
      const turn = Math.sin(time * leaf.flutter * (1 + breeze) + leaf.phase) * 0.35 * breeze * sway + leanX * 0.3 * reach;
      const cx = (leaf.x + dx) * w + ox;
      const cy = (leaf.y + dy) * h + oy;
      const a = leaf.angle + turn;
      const len = leaf.len * unit * 1.8;
      const ca = Math.cos(a), sa = Math.sin(a);
      // leafPath, rotated by hand so all leaves of a layer go into one path (one fill per layer).
      const hw = len * leaf.wid * 0.5 * 1.6;
      const pt = (x, y) => [cx + x * ca - y * sa, cy + x * sa + y * ca];
      const [x0, y0] = pt(-len * 0.5, 0);
      const [x1, y1] = pt(0, -hw);
      const [x2, y2] = pt(len * 0.5, 0);
      const [x3, y3] = pt(0, hw);
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x1, y1, x2, y2);
      ctx.quadraticCurveTo(x3, y3, x0, y0);
    }
    ctx.fill();
  }
  ctx.restore();
}

export { leafPath };

// A damped spring for the lean of the leaves: the hand passes, the branch bends with it, then comes back.
// Stepped in small slices so it behaves the same at 30 or 144 frames a second.
export function stepLean(lean, push, dt) {
  const steps = Math.max(1, Math.ceil(dt / 0.016));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    lean.vx += (push.x * 10 - lean.x * 8 - lean.vx * 2.4) * h;
    lean.vy += (push.y * 10 - lean.y * 8 - lean.vy * 2.4) * h;
    lean.x += lean.vx * h;
    lean.y += lean.vy * h;
  }
  return lean;
}

// Reads the words of an element, and paints them as a solid mask into ctx at the place they sit on screen.
// Canvas text uses the same font, size, weight and letter spacing the page computed for each word, so the mask
// lines up with the real HTML. `origin` is the screen position of the element's top-left corner, `pad` the margin the
// canvas has around it (CSS pixels), and `unscale` undoes a scale transform on a parent (layout width / screen width).
export function paintWordMask(ctx, root, { origin, pad = 0, unscale = 1 }, scale, skip) {
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = "#000";
  ctx.textBaseline = "alphabetic";
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let drawn = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || (skip && skip(parent))) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === "hidden" || style.display === "none") continue;
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
    const text = node.textContent;
    const re = /\S+/g;
    let m;
    while ((m = re.exec(text))) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      const r = rects[0];
      const metrics = ctx.measureText(m[0]);
      const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
      const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
      const top = (r.top - origin.y) * unscale;
      const baseline = top + (r.height * unscale - (ascent + descent)) / 2 + ascent;
      ctx.fillText(m[0], (r.left - origin.x) * unscale + pad, baseline + pad);
      drawn++;
    }
  }
  ctx.restore();
  return drawn;
}

// A soft copy of a canvas: drawn down to a small size and back up, which blurs it in every browser (canvas
// `filter` is missing in some). `amount` is how many times smaller the middle step is.
export function softCopy(src, amount = 6) {
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(src.width / amount));
  small.height = Math.max(1, Math.round(src.height / amount));
  const sctx = small.getContext("2d");
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(src, 0, 0, small.width, small.height);
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const octx = out.getContext("2d");
  octx.imageSmoothingQuality = "high";
  octx.drawImage(small, 0, 0, out.width, out.height);
  return out;
}

// A copy of a canvas filled with one colour wherever it is not clear.
export function tinted(src, color) {
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const c = out.getContext("2d");
  c.drawImage(src, 0, 0);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = color;
  c.fillRect(0, 0, out.width, out.height);
  return out;
}

export const isDarkPage = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
