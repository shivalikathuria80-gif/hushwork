// Helpers the developer panel's canvas scenes share (ErrorMap.js, DeployMap.js): brand colours read from the page's own colour settings, so the
// scenes follow light and dark mode and never bring their own palette.

export const css = (name, fallback) => {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
};

export const withAlpha = (color, alpha) => {
  const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (!hex) return color;
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  const n = Number.parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

export const brand = () => ({
  accent: css("--accent", "#7c3aed"), error: css("--error", "#dc2626"), warning: css("--warning", "#d97706"), success: css("--success", "#16a34a"),
  ink: css("--ink", "#18181b"), mute: css("--mute", "#71717a"), line: css("--line", "#e4e4e7"),
});

// Sizes a canvas to its box at the screen's pixel ratio (at most 2). Returns { w, h }.
export function fit(canvas, ctx, host) {
  const w = host.clientWidth || 1;
  const h = host.clientHeight || 1;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { w, h };
}
