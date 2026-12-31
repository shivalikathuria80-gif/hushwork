"use client";

import { useActionState, useRef, useState } from "react";
import PilotButton from "./PilotButton";
import Link from "next/link";
import { usePathname, unstable_rethrow } from "next/navigation";
import { Btn, Logo } from "../ui";
import { Icon } from "../icons";
import ThemeToggle from "./ThemeToggle";
import { openPalette } from "./CommandPalette";
import { signOut } from "@/lib/actions/auth";

// The app's frame. At 1024px and wider it is a sticky sidebar. Below that it is a 56px top bar whose menu button
// opens a dropdown with the same links. It is one block of HTML, restyled by CSS, so the links exist only once.
// `userBadge` is a server-rendered piece (the signed-in email) handed in by app/app/layout.js.

// `exact`: only the page itself counts as active (the Workspace is /app, and every other page lives under /app too).
function NavLink({ href, icon, children, onNavigate, exact = false }) {
  const pathname = usePathname();
  const active = pathname === href || (!exact && pathname.startsWith(href + "/"));
  return (
    <Link
      href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
      className={`group relative flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors duration-120 ease-standard ${active ? "font-medium text-ink" : "text-mute hover:bg-raised hover:text-ink active:bg-line"}`}
    >
      {active && <span aria-hidden="true" className="absolute inset-0 -z-10 rounded-xl bg-accent-subtle" />}
      {active && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-text" />}
      <span><Icon name={icon} size={18} /></span>{children}
    </Link>
  );
}

function SignOutButton() {
  const [message, action, pending] = useActionState(async () => {
    try {
      await signOut();
    } catch (problem) {
      unstable_rethrow(problem); // signing out ends in a redirect, which Next.js delivers as an error
      return "Could not sign out. Try again.";
    }
    return null;
  }, null);
  return (
    <form action={action}>
      <Btn type="submit" variant="ghost" icon="SignOut" loading={pending} className="w-full justify-start!">Sign out</Btn>
      <p role="status" className="px-3 text-sm text-mute">{message}</p>
    </form>
  );
}

// The pages folded under "More" in the sidebar.
const MORE = [
  ["/app/calendar", "Calendar", "Calendar"],
  ["/app/week", "FileBarChart", "Your week"],
  ["/app/links", "Link", "Start links"],
  ["/app/dev", "Code", "Developer"],
];

export default function AppNav({ userBadge }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const moreActive = MORE.some(([href]) => pathname === href || pathname.startsWith(href + "/"));
  const menuButtonRef = useRef(null);
  const close = () => setOpen(false);
  // Escape closes the phone menu and puts the keyboard cursor back on the menu button, so it is not lost.
  const closeWithEscape = () => { if (open) { setOpen(false); menuButtonRef.current?.focus(); } };
  // No "New workflow" button here any more: a new workflow starts in Hushwork AI, in the Builder (and the box on Home).

  return (
    <header
      onKeyDown={(event) => { if (event.key === "Escape") closeWithEscape(); }}
      className="relative z-30 border-b border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r"
    >
      <div className="flex h-14 items-center justify-between px-5 sm:px-8 lg:h-auto lg:px-4 lg:pt-3">
        <Logo href="/app" />
        <button
          type="button" ref={menuButtonRef} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="app-menu" aria-label={open ? "Close menu" : "Open menu"}
          className="grid h-11 w-11 place-items-center rounded-xl text-mute transition-colors duration-120 ease-standard hover:bg-raised hover:text-ink active:bg-line lg:hidden"
        >
          <Icon name={open ? "X" : "Menu"} size={18} />
        </button>
      </div>

      <div id="app-menu" className={`${open ? "flex animate-[hw-fade_200ms_var(--ease)_both]" : "hidden"} hw-glass absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] flex-col gap-6 overflow-y-auto rounded-b-2xl border-t-0 p-3 shadow-lg sm:px-6 lg:static lg:flex lg:max-h-none lg:flex-1 lg:justify-between lg:rounded-none lg:border-0 lg:bg-transparent lg:p-4 lg:shadow-none lg:backdrop-blur-none`}>
        <nav aria-label="Workspace" className="flex flex-col gap-1">
          <button
            type="button" onClick={() => { close(); openPalette(); }}
            className="mb-2 flex h-10 w-full items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 text-sm text-mute transition-colors duration-120 hover:border-accent-edge hover:text-ink"
          >
            <Icon name="Search" size={16} /><span className="flex-1 text-left">Search or run…</span>
            <kbd className="rounded-md border border-line px-1.5 text-[11px]">Ctrl K</kbd>
          </button>
          <PilotButton onOpen={close} />
          {/* Make: home (your workflows), agents, templates. Run: what they did and the apps they can use. The Builder is a page of its own too. */}
          <NavLink href="/app" icon="Sparkles" onNavigate={close} exact>Chat</NavLink>
          <NavLink href="/app/computer" icon="Mouse" onNavigate={close}>Computer use</NavLink>
          <NavLink href="/app/workflows" icon="Workflow" onNavigate={close}>Workflows</NavLink>
          <NavLink href="/app/get-paid" icon="Receipt" onNavigate={close}>Get paid</NavLink>
          <NavLink href="/app/agents" icon="Bot" onNavigate={close}>Agents</NavLink>
          <NavLink href="/app/templates" icon="ListTodo" onNavigate={close}>Templates</NavLink>
          <NavLink href="/app/builder" icon="PenLine" onNavigate={close}>Builder</NavLink>
          <div aria-hidden="true" className="my-2 border-t border-line" />
          <NavLink href="/app/runs" icon="History" onNavigate={close}>Runs</NavLink>
          <NavLink href="/app/connections" icon="Plug" onNavigate={close}>Connections</NavLink>
          {/* Fewer links on show (2026-12-25): the less-used pages fold away under More, which opens by itself on one of them. */}
          <details open={moreActive || undefined} className="group/more">
            <summary className="flex h-11 cursor-pointer list-none items-center gap-3 rounded-xl px-3 text-[15px] text-mute transition-colors duration-120 hover:bg-raised hover:text-ink [&::-webkit-details-marker]:hidden">
              <Icon name="ChevronDown" size={18} className="-rotate-90 group-open/more:rotate-0" />More
            </summary>
            <div className="flex flex-col gap-1 pl-3">
              {MORE.map(([href, icon, label]) => <NavLink key={href} href={href} icon={icon} onNavigate={close}>{label}</NavLink>)}
            </div>
          </details>
        </nav>
        <div className="flex flex-col gap-1">
          <NavLink href="/docs" icon="FileText" onNavigate={close}>Docs</NavLink>
          <NavLink href="/app/settings" icon="Settings" onNavigate={close}>Settings</NavLink>
          <div className="min-w-0 px-3 pb-2">
            <p className="sr-only">Signed in as</p>
            {userBadge}
          </div>
          <ThemeToggle withLabel className="w-full justify-start!" />
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
