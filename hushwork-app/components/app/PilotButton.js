"use client";

import { useEffect, useState } from "react";
import { Icon } from "../icons";

// "Pilot" in the sidebar, only inside a Hushwork app for Windows that has Pilot (desktop/Pilot.cs). The app answers "hushwork:pilot-key" with
// the shortcut it got; older apps and browsers never answer, so the button never shows there. Pressing it opens Pilot's bar.
export default function PilotButton({ onOpen }) {
  const [key, setKey] = useState(null); // null = no Pilot here, "" = Pilot without a shortcut
  useEffect(() => {
    const view = window.chrome?.webview;
    if (!view) return undefined;
    const heard = (event) => { if (event.data?.hushwork === "pilot") setKey(typeof event.data.key === "string" ? event.data.key : ""); };
    view.addEventListener("message", heard);
    view.postMessage("hushwork:pilot-key");
    return () => view.removeEventListener("message", heard);
  }, []);
  if (key === null) return null;
  return (
    <button
      type="button" onClick={() => { onOpen?.(); window.chrome?.webview?.postMessage("hushwork:pilot"); }}
      className="mb-2 flex h-10 w-full items-center gap-2 rounded-xl border border-accent-edge bg-accent-subtle px-3 text-sm font-medium text-ink transition-colors duration-120 hover:border-accent"
    >
      <Icon name="Sparkles" size={16} className="text-accent-text" /><span className="flex-1 text-left">Pilot: use my screen</span>
      {key && <kbd className="rounded-md border border-line px-1.5 text-[11px] text-mute">{key.replace(/\+/g, " ")}</kbd>}
    </button>
  );
}
