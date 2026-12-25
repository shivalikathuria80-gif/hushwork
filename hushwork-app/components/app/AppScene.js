// The signed-in app used to have a moving three.js dot cloud behind every page that reacted to these pulses. It was removed
// (2026-12-25) because the app felt too busy. Components still call pulse() at the same moments (AI planning, a step approved,
// something stopped), so a future quiet signal can listen for the "hw:pulse" window event without touching them.
export const pulse = (kind) => { try { window.dispatchEvent(new CustomEvent("hw:pulse", { detail: { kind } })); } catch {} };
