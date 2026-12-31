"use client";

import { useId, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import AppLogo from "@/components/AppLogo";
import DisconnectApp from "@/components/app/DisconnectApp";

// The catalog of apps reached through Composio on the Connections page (app/app/connections/page.js): a search box, one chip per shelf,
// a "Connected" chip and a grid of small app cards. Everything it gets is plain data read on the server (no functions, no RegExps):
//   shelves  [{ id, name, about }] in the order they show (lib/connectors/app-catalog.js)
//   apps     [{ id, name, about, what, words, shelf, connected, unavailable, key }] (`key`: signs in with the person's own API key)
//   mode     "ready" (Connect buttons work), "off" (no Composio key: nothing can be connected yet) or "error" (Composio could not be asked)
const buttonLook = "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-transparent bg-accent px-5 text-[15px] font-semibold text-on-accent transition-[background-color] duration-120 ease-standard hover:bg-accent-hover active:bg-accent-active md:h-9 md:text-sm";
const chipLook = (on) => `inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] transition-colors duration-120 ${on ? "border-accent-edge bg-accent-subtle text-accent-text" : "border-line text-mute hover:text-ink"}`;

// Lower case, accents dropped, so "Notión" and "notion" match.
const plain = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Connected apps first, then by name.
const byConnectedThenName = (a, b) => (a.connected === b.connected ? a.name.localeCompare(b.name) : a.connected ? -1 : 1);

export default function ConnectionsCatalog({ shelves, apps, mode }) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [shelf, setShelf] = useState("all");
  const [onlyConnected, setOnlyConnected] = useState(false);

  const haystacks = useMemo(() => new Map(apps.map((app) => [app.id, plain([app.name, app.id, app.about, app.what, app.words].join(" "))])), [apps]);
  const shelfCounts = useMemo(() => {
    const counts = new Map();
    for (const app of apps) counts.set(app.shelf, (counts.get(app.shelf) ?? 0) + 1);
    return counts;
  }, [apps]);
  const usedShelves = shelves.filter((entry) => shelfCounts.get(entry.id));
  const connectedCount = apps.filter((app) => app.connected).length;

  const words = plain(query).split(/\s+/).filter(Boolean);
  const shown = apps.filter((app) =>
    (shelf === "all" || app.shelf === shelf) &&
    (!onlyConnected || app.connected) &&
    words.every((word) => haystacks.get(app.id).includes(word)));
  const groups = usedShelves
    .map((entry) => ({ ...entry, apps: shown.filter((app) => app.shelf === entry.id).sort(byConnectedThenName) }))
    .filter((group) => group.apps.length);

  const filtered = shown.length !== apps.length;
  const total = `${apps.length} ${apps.length === 1 ? "app" : "apps"}`;
  const countLine = `${filtered ? `${shown.length} of ${total} shown` : total} · ${connectedCount} connected`;

  return (
    <div>
      <label htmlFor={searchId} className="block text-sm font-medium">Find an app</label>
      <div className="relative mt-1">
        <Icon name="Search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <input
          id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Escape" && query) { event.preventDefault(); setQuery(""); } }}
          placeholder="Search by name, like Dropbox or Atlassian" autoComplete="off" spellCheck={false} maxLength={80}
          className="h-11 w-full rounded-xl border border-field bg-surface pl-10 pr-3 text-[15px] focus-visible:border-accent"
        />
      </div>

      <div role="group" aria-label="Show apps by kind" className="mt-3 flex flex-wrap gap-2">
        <button type="button" aria-pressed={shelf === "all"} onClick={() => setShelf("all")} className={chipLook(shelf === "all")}>All <span className="tabular-nums">{apps.length}</span></button>
        {usedShelves.map((entry) => (
          <button key={entry.id} type="button" aria-pressed={shelf === entry.id} onClick={() => setShelf(shelf === entry.id ? "all" : entry.id)} className={chipLook(shelf === entry.id)}>
            {entry.name} <span className="tabular-nums">{shelfCounts.get(entry.id)}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p aria-live="polite" className="text-sm text-mute">{countLine}</p>
        <button type="button" aria-pressed={onlyConnected} onClick={() => setOnlyConnected(!onlyConnected)} className={chipLook(onlyConnected)}>
          <Icon name="CircleCheck" size={14} className={onlyConnected ? "" : "text-success"} />Connected <span className="tabular-nums">{connectedCount}</span>
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="mt-6 rounded-xl bg-raised px-4 py-6 text-center">
          <p className="font-medium">No app matches</p>
          <p className="mt-1 text-sm text-mute">
            {onlyConnected && !connectedCount ? "You have not connected an app yet." : "Try another word, or show all apps."}
          </p>
          <button type="button" onClick={() => { setQuery(""); setShelf("all"); setOnlyConnected(false); }} className={`${chipLook(false)} mt-3`}>Show all apps</button>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.id} aria-labelledby={`shelf-${group.id}`} className="mt-6">
            <h3 id={`shelf-${group.id}`} className="text-base font-semibold">{group.name}</h3>
            <p className="text-sm text-mute">{group.about}</p>
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {group.apps.map((app) => <AppTile key={app.id} app={app} mode={mode} />)}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

// One app's small card: logo, name, one line on what it does, and its status or button.
function AppTile({ app, mode }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 shadow-sm">
      <div className="flex min-w-0 items-start gap-3">
        <AppLogo id={app.id} label={app.name} size={40} />
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug">{app.name}</p>
          <p className="text-sm text-mute">{app.unavailable ?? app.about}</p>
          {app.key && !app.unavailable && (
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-mute">
              <Icon name="Key" size={14} className="shrink-0" />
              <span>Uses your API key, typed on Composio{"’"}s page. Hushwork never sees it.</span>
            </p>
          )}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-3">
        {app.unavailable ? (
          <p className="text-sm text-mute">Not available yet</p>
        ) : app.connected ? (
          <>
            <p className="flex items-center gap-2 text-sm font-medium"><Icon name="CircleCheck" className="text-success" />Connected</p>
            <DisconnectApp app={app.id} label={app.name} through="composio" />
          </>
        ) : mode === "ready" ? (
          /* A plain link on purpose: it must not be pre-loaded in the background, because opening it starts the sign-in. */
          <a href={`/api/composio/${app.id}`} aria-label={`Connect ${app.name}`} className={buttonLook}>Connect</a>
        ) : mode === "off" ? (
          <p className="text-sm text-mute">Not available yet</p>
        ) : null}
      </div>
    </li>
  );
}
