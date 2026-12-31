import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { connectorStatus } from "@/lib/connector-status";
import { APP_LIST } from "@/lib/connectors/app-list";
import { CATALOG_APPS, SEARCH_WORDS, SHELVES, shelfOf } from "@/lib/connectors/app-catalog";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { listConnected } from "@/lib/connectors/composio";
import DisconnectApp from "@/components/app/DisconnectApp";
import ConnectionsCatalog from "@/components/app/ConnectionsCatalog";
import { GOOGLE_SOON, googleOpenFor } from "@/lib/connectors/google-gate";

export const metadata = { title: "Connections - Hushwork", robots: { index: false, follow: false } };

// How many apps a person can connect here: the two with their own sign-in, and every catalog app that is not marked unavailable.
const CONNECTABLE = APP_LIST.length + CATALOG_APPS.filter((app) => !app.unavailable).length;

// What the short message in the address means (Connect sends the person back with ?linear=..., ?google=... or ?composio=...).
const RESULTS = {
  connected: ["ok", "Connected."],
  denied: ["problem", "Sign-in was cancelled. Nothing was connected."],
  expired: ["problem", "The sign-in expired or was opened in another window. Select Connect again."],
  failed: ["problem", "The sign-in was not accepted. Select Connect again."],
  save: ["problem", "The app approved access, but the connection could not be saved. Try again in a minute."],
  setup: ["problem", "This integration is not available yet."],
  soon: ["problem", GOOGLE_SOON],
};
const COMPOSIO_RESULTS = {
  done: ["ok", "Sign-in finished. Apps you authorized now show as Connected."],
  setup: ["problem", "These integrations are not available yet."],
  failed: ["problem", "The sign-in could not be started. Try again in a minute."],
  unavailable: ["problem", "This app cannot be connected yet."],
  slow: ["problem", "Too many requests. Wait a minute and try again."],
};

// The integrations that come with Hushwork and need no sign-in.
const BUILT_IN = [
  { id: "web", name: "Web pages", about: "Reads a public https page when a workflow step asks for it." },
  { id: "mcp", name: "MCP servers", about: "Gives AI steps read-only tools from an MCP server you add to a workflow." },
];

// The shelf (category) each app with its own sign-in sits on.
const NATIVE_SHELF = { linear: "tasks", google: "google" };

const connectLook = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-field bg-surface px-4 text-sm font-semibold text-ink shadow-sm transition-[background-color,border-color] duration-120 ease-standard hover:border-accent-edge hover:bg-raised active:bg-line";

export default function ConnectionsPage({ searchParams }) {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 lg:px-12 lg:py-14">
      <header className="flex flex-col gap-1 border-b border-line pb-6">
        <h1 tabIndex={-1} className="text-[length:clamp(1.75rem,2.6vw,2.25rem)] font-bold leading-[1.15] tracking-[-0.01em] outline-offset-4">Connections</h1>
        <p className="max-w-[65ch] text-[15px] text-mute">Connect the tools your team uses. {CONNECTABLE} integrations are available. Workflows read from connected apps, and every write waits for your approval.</p>
      </header>
      <Suspense fallback={<Loading />}><Integrations searchParams={searchParams} /></Suspense>
      <footer className="mt-12 border-t border-line pt-6 text-[13px] text-mute">
        <p className="max-w-[80ch]">
          Hushwork{"’"}s use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" className="underline">Google API Services User Data Policy</a>, including the Limited Use requirements. It is never used to train AI models. <a href="/privacy#google-user-data" className="underline">How Hushwork uses Google data</a>.
        </p>
        <p className="mt-2 max-w-[80ch]">Most integrations are provided through Composio, which stores each sign-in. For apps that use an API key, the key is entered on Composio{"’"}s page and never reaches Hushwork.</p>
      </footer>
    </main>
  );
}

function Loading() {
  return (
    <div aria-hidden="true" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((n) => <span key={n} className="block h-44 rounded-xl border border-line bg-raised" />)}
    </div>
  );
}

// Reads the session, the saved sign-ins and Composio's list of connected apps, then hands plain data to the client grid
// (components/app/ConnectionsCatalog.js). Buttons for the two apps with their own sign-in are made here, so their Connect links
// and Disconnect stay server-built.
async function Integrations({ searchParams }) {
  const user = await requireUser();
  const params = await searchParams;
  const statuses = await connectorStatus(await createClient(), user.id);
  const key = getComposioKey();
  const listed = key ? await listConnected({ key, userId: user.id }) : null;
  const linked = new Set((listed?.accounts ?? []).map((account) => account.toolkit));
  const mode = !key ? "off" : listed?.error ? "error" : "ready";

  const notes = [];
  for (const entry of APP_LIST) {
    const result = params[entry.id];
    if (typeof result === "string" && Object.hasOwn(RESULTS, result)) notes.push({ tone: RESULTS[result][0], text: `${entry.name}: ${RESULTS[result][1]}` });
  }
  if (typeof params.composio === "string" && Object.hasOwn(COMPOSIO_RESULTS, params.composio)) notes.push({ tone: COMPOSIO_RESULTS[params.composio][0], text: COMPOSIO_RESULTS[params.composio][1] });
  if (mode === "error") notes.push({ tone: "problem", text: listed.error });

  const native = APP_LIST.map((entry) => nativeTile(entry, statuses[entry.id], user));
  const builtIn = BUILT_IN.map((entry) => ({ ...entry, shelf: "builtin", words: "built in", status: "builtin" }));
  const catalog = CATALOG_APPS.map((app) => {
    const connected = mode === "ready" && !app.unavailable && linked.has(app.toolkit);
    return {
      id: app.id,
      name: app.name,
      about: app.about ?? "",
      words: [app.what ?? "", Object.hasOwn(SEARCH_WORDS, app.id) ? SEARCH_WORDS[app.id] : ""].join(" "),
      shelf: shelfOf(app.id),
      status: app.unavailable || mode === "off" ? "soon" : connected ? "connected" : "available",
      key: app.auth === "key",
    };
  });
  const shelves = [{ id: "builtin", name: "Built in", about: "Included with Hushwork. No sign-in required." }, ...SHELVES.map(({ id, name, about }) => ({ id, name, about }))];

  return (
    <>
      {notes.map((note, index) => (
        <p key={index} role={note.tone === "ok" ? "status" : "alert"} className="mt-6 flex items-start gap-2 rounded-xl border border-line bg-raised px-4 py-3 text-sm">
          <Icon name={note.tone === "ok" ? "CircleCheck" : "CircleAlert"} className={`mt-0.5 shrink-0 ${note.tone === "ok" ? "text-success" : "text-error"}`} />{note.text}
        </p>
      ))}
      <ConnectionsCatalog shelves={shelves} apps={[...builtIn, ...native, ...catalog]} />
    </>
  );
}

// One app with its own sign-in (lib/connectors/app-list.js), as a tile: its status and the button that goes with it.
function nativeTile(entry, status, user) {
  const app = entry.id;
  const name = entry.name;
  const soon = app === "google" && !googleOpenFor(user.id); // paused for this account until Google approves Hushwork (lib/connectors/google-gate.js)
  const ready = status.hasApp && status.hasKey && !status.tableMissing && !soon; // the one-time setup is done
  const tile = { id: app, name: entry.heading, about: entry.about, shelf: NATIVE_SHELF[app] ?? "more", words: app };
  if (status.connected) return { ...tile, status: "connected", action: <DisconnectApp app={app} label={name} /> };
  if (status.personalKey) return { ...tile, status: "connected", detail: "Using a local developer key." };
  if (!ready) return { ...tile, status: "soon" };
  // A plain link on purpose: it must not be pre-loaded in the background, because opening it starts the sign-in.
  return { ...tile, status: "available", action: <a href={`/api/connect/${app}`} aria-label={`Connect ${name}`} className={connectLook}>Connect</a> };
}
