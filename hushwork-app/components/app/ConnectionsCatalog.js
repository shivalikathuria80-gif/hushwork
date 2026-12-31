"use client";

import { useId, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import AppLogo from "@/components/AppLogo";
import DisconnectApp from "@/components/app/DisconnectApp";

// The integrations directory on the Connections page (app/app/connections/page.js): a category list on the left, a search box and a
// grid of app tiles. It gets plain data read on the server:
//   shelves  [{ id, name, about }] in the order they show (lib/connectors/app-catalog.js, plus "builtin")
//   apps     [{ id, name, about, words, shelf, status, key?, detail?, action? }]
//            status: "connected" | "available" | "soon" | "builtin". `action` is a ready-made button from the server (apps with their
//            own sign-in); without it, a Composio app gets its Connect link or Disconnect here. `key`: signs in with an API key.
const connectLook = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-field bg-surface px-4 text-sm font-semibold text-ink shadow-sm transition-[background-color,border-color] duration-120 ease-standard hover:border-accent-edge hover:bg-raised active:bg-line";

// Lower case, accents dropped, so "Notión" and "notion" match.
const plain = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const STATUS_ORDER = { connected: 0, builtin: 1, available: 2, soon: 3 };
const byStatusThenName = (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name);

export default function ConnectionsCatalog({ shelves, apps }) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [view, setView] = useState("all"); // "all", "connected" or a shelf id

  const haystacks = useMemo(() => new Map(apps.map((app) => [app.id, plain([app.name, app.id, app.about, app.words].join(" "))])), [apps]);
  const counts = useMemo(() => {
    const map = new Map();
    for (const app of apps) map.set(app.shelf, (map.get(app.shelf) ?? 0) + 1);
    return map;
  }, [apps]);
  const usedShelves = shelves.filter((entry) => counts.get(entry.id));
  const shelfName = new Map(shelves.map((entry) => [entry.id, entry.name]));
  const connectedCount = apps.filter((app) => app.status === "connected").length;

  const words = plain(query).split(/\s+/).filter(Boolean);
  const shown = apps.filter((app) =>
    (view === "all" || (view === "connected" ? app.status === "connected" : app.shelf === view)) &&
    words.every((word) => haystacks.get(app.id).includes(word)));
  // With no search and no filter, the grid is split by category; otherwise it is one list.
  const grouped = view === "all" && !words.length;
  const groups = grouped
    ? usedShelves.map((entry) => ({ ...entry, apps: shown.filter((app) => app.shelf === entry.id).sort(byStatusThenName) })).filter((group) => group.apps.length)
    : [{ id: "results", apps: [...shown].sort(byStatusThenName) }];
  const current = view === "all" ? "All integrations" : view === "connected" ? "Connected" : shelfName.get(view);
  const countLine = `${shown.length} ${shown.length === 1 ? "integration" : "integrations"}`;

  const views = [
    { id: "all", name: "All integrations", count: apps.length, icon: "LayoutGrid" },
    { id: "connected", name: "Connected", count: connectedCount, icon: "CircleCheck" },
  ];

  return (
    <div className="mt-8 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
      <nav aria-label="Integration categories" className="lg:sticky lg:top-6 lg:self-start">
        <ul className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-2 sm:-mx-8 sm:px-8 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
          {views.map((entry) => <ViewButton key={entry.id} entry={entry} on={view === entry.id} onPick={setView} />)}
          <li aria-hidden="true" className="hidden lg:my-3 lg:block lg:border-t lg:border-line" />
          <li className="hidden px-3 pb-1 text-xs font-medium uppercase tracking-wide text-hint lg:block">Categories</li>
          {usedShelves.map((entry) => <ViewButton key={entry.id} entry={{ ...entry, count: counts.get(entry.id) }} on={view === entry.id} onPick={setView} />)}
        </ul>
      </nav>

      <div className="mt-6 min-w-0 lg:mt-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold leading-tight">{current}</h2>
            <p aria-live="polite" className="text-sm text-mute">{countLine}</p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <label htmlFor={searchId} className="sr-only">Search integrations</label>
            <Icon name="Search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input
              id={searchId} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Escape" && query) { event.preventDefault(); setQuery(""); } }}
              placeholder="Search integrations" autoComplete="off" spellCheck={false} maxLength={80}
              className="h-10 w-full rounded-lg border border-field bg-surface pl-10 pr-3 text-sm focus-visible:border-accent"
            />
          </div>
        </div>

        {!shown.length ? (
          <div className="mt-6 rounded-xl border border-dashed border-line px-4 py-10 text-center">
            <p className="font-medium">{view === "connected" && !words.length ? "No connected integrations" : "No integrations found"}</p>
            <p className="mt-1 text-sm text-mute">{view === "connected" && !words.length ? "Connect an app to use it in workflows." : "Try a different search term or category."}</p>
            <button type="button" onClick={() => { setQuery(""); setView("all"); }} className="mt-4 text-sm font-medium text-accent-text underline-offset-4 hover:underline">View all integrations</button>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.id} aria-labelledby={grouped ? `shelf-${group.id}` : undefined} aria-label={grouped ? undefined : current} className="mt-6 first-of-type:mt-6">
              {grouped && (
                <div className="mb-3 flex items-baseline gap-2">
                  <h3 id={`shelf-${group.id}`} className="text-sm font-semibold">{group.name}</h3>
                  <span className="text-[13px] text-mute">{group.about}</span>
                </div>
              )}
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {group.apps.map((app) => <AppTile key={app.id} app={app} category={shelfName.get(app.shelf)} />)}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function ViewButton({ entry, on, onPick }) {
  return (
    <li className="shrink-0">
      <button
        type="button" aria-pressed={on} onClick={() => onPick(entry.id)}
        className={`flex min-h-9 w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-left text-sm transition-colors duration-120 max-lg:border ${on ? "bg-accent-subtle font-medium text-accent-text max-lg:border-accent-edge" : "text-mute hover:bg-raised hover:text-ink max-lg:border-line"}`}
      >
        {entry.icon && <Icon name={entry.icon} size={16} className="shrink-0" />}
        <span className="flex-1">{entry.name}</span>
        <span className="tabular-nums text-xs">{entry.count}</span>
      </button>
    </li>
  );
}

function StatusBadge({ status }) {
  const look = {
    connected: ["Connected", "border-success/30 bg-success/10 text-success", true],
    builtin: ["Built in", "border-line bg-raised text-mute", false],
    soon: ["Coming soon", "border-line bg-raised text-mute", false],
  }[status];
  if (!look) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${look[1]}`}>
      {look[2] && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}{look[0]}
    </span>
  );
}

// One integration: logo and status, name and category, a short description, and its button.
function AppTile({ app, category }) {
  let action = app.action ?? null;
  if (!action && !app.detail) {
    if (app.status === "connected") action = <DisconnectApp app={app.id} label={app.name} through="composio" />;
    /* A plain link on purpose: it must not be pre-loaded in the background, because opening it starts the sign-in. */
    else if (app.status === "available") action = <a href={`/api/composio/${app.id}`} aria-label={`Connect ${app.name}`} className={connectLook}>Connect</a>;
  }
  return (
    <li className="flex min-h-44 flex-col rounded-xl border border-line bg-surface p-4 shadow-sm transition-colors duration-120 hover:border-line-strong">
      <div className="flex items-start justify-between gap-3">
        <AppLogo id={app.id} label={app.name} size={40} />
        <StatusBadge status={app.status} />
      </div>
      <p className="mt-3 font-semibold leading-snug">{app.name}</p>
      {category && <p className="text-xs text-hint">{category}</p>}
      <p className="mt-2 line-clamp-2 text-sm text-mute">{app.about}</p>
      {app.key && app.status !== "soon" && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-mute"><Icon name="Key" size={13} className="shrink-0" />API key, entered securely on Composio</p>
      )}
      {app.detail && <p className="mt-2 text-xs text-mute">{app.detail}</p>}
      {action && <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">{action}</div>}
    </li>
  );
}
