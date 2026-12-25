"use client";

import { MotionConfig } from "motion/react";

// The signed-in app stays still (2026-12-25: the owner found it too busy and puzzling). Inside /app, motion's springs, slides,
// pops and layout moves are off for everyone, as if "reduce motion" were on; only quick fades and colour changes remain.
// The looping CSS effects (pings, pulsing dots, running borders, shimmer) are stopped by [data-calm] in globals.css.
// Loading spinners keep turning, because they tell you something is happening.
export default function CalmMotion({ children }) {
  return <MotionConfig reducedMotion="always">{children}</MotionConfig>;
}
