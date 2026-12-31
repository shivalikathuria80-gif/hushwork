import { Suspense } from "react";
import Link from "next/link";
import ThemeToggle from "@/components/app/ThemeToggle";
import { requireUser } from "@/lib/auth";
import { aiStatus } from "@/lib/ai-status";
import DeleteAccount from "@/components/app/DeleteAccount";
import MemorySettings from "@/components/app/MemorySettings";
import PluginTokens from "@/components/app/PluginTokens";
import PluginConnections from "@/components/app/PluginConnections";
import { OAUTH_SETUP } from "@/lib/plugin/oauth";
import { PLUGIN_ADDRESS } from "@/lib/plugin/address";
import { NO_TABLE, TOKEN_SETUP } from "@/lib/plugin/tokens";
import { createClient } from "@/lib/supabase/server";
import NotifySettings from "@/components/app/NotifySettings";
import { NOTIFY_SETUP, readSettings } from "@/lib/approve-links";
import { pushKeysFromEnv } from "@/lib/approve-notify";
import { getComposioKey } from "@/lib/connectors/composio-env";

export const metadata = { title: "Settings - Hushwork", robots: { index: false, follow: false } };

// Settings. It shows what is true and has the one irreversible button, Delete my account (it asks first and makes the person type the words). The page
// shell is built ahead of time. The email and the AI status each need a real request, so each sits in its own <Suspense>.
export default function SettingsPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:px-12 lg:py-16">
      <h1 tabIndex={-1} className="text-[length:clamp(1.75rem,2.6vw,2.25rem)] font-bold leading-[1.15] tracking-[-0.01em] outline-offset-4">Settings</h1>

      <section aria-labelledby="account-heading" className="mt-8">
        <h2 id="account-heading" className="text-xl font-semibold leading-[1.35] tracking-tight">Account</h2>
        <div className="mt-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-sm text-mute">Signed in as</p>
          <Suspense fallback={<span aria-hidden="true" className="mt-1 block h-6 w-56 rounded-md bg-raised" />}>
            <AccountEmail />
          </Suspense>
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-sm text-mute">Keep a copy of your workflows, your newest runs and your schedules as one file. Saved app connections are never in it.</p>
            <a href="/api/export" download className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-field bg-surface px-4 text-sm font-medium shadow-sm hover:bg-raised">Download my data</a>
          </div>
          <div className="mt-4 border-t border-line pt-4"><DeleteAccount /></div>
        </div>
      </section>

      <section id="notify-settings" aria-labelledby="notify-heading" className="mt-8 scroll-mt-20">
        <h2 id="notify-heading" className="text-xl font-semibold leading-[1.35] tracking-tight">Notifications</h2>
        <p className="mt-1 text-sm text-mute">How Hushwork tells you a step is waiting for your OK, and whether you can approve it straight from that message.</p>
        <div className="mt-3 rounded-[28px] border border-line bg-surface p-4 shadow-sm sm:p-6">
          <Suspense fallback={<span aria-hidden="true" className="block h-64 w-full rounded-2xl bg-raised" />}>
            <Notify />
          </Suspense>
        </div>
      </section>

      <section id="plugin-settings" aria-labelledby="plugin-heading" className="mt-8 scroll-mt-20">
        <h2 id="plugin-heading" className="text-xl font-semibold leading-[1.35] tracking-tight">Chatbot plugin</h2>
        <div className="mt-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <p className="mb-3 text-sm text-mute">Use Hushwork from Claude or another AI chatbot. To connect, add <code className="rounded bg-raised px-1.5 py-0.5 text-[13px] text-ink">{PLUGIN_ADDRESS}</code> as a custom connector in the chatbot and press Connect. The steps are also on your <Link href="/app/workflows">Workflows page</Link>.</p>
          <h3 className="text-[15px] font-semibold">Connected chatbots</h3>
          <p className="mb-2 text-sm text-mute">Chatbots you connected with their own Connect button. Disconnect one to cut it off at once.</p>
          <Suspense fallback={<span aria-hidden="true" className="block h-12 w-full rounded-md bg-raised" />}>
            <Connections />
          </Suspense>
          <h3 className="mt-5 border-t border-line pt-4 text-[15px] font-semibold">API tokens</h3>
          <p className="mb-2 text-sm text-mute">For a chatbot or app without a Connect button: make a token and paste it where it asks. Remove a token to cut that chatbot off at once.</p>
          <Suspense fallback={<span aria-hidden="true" className="block h-12 w-full rounded-md bg-raised" />}>
            <Tokens />
          </Suspense>
        </div>
      </section>

      <section aria-labelledby="look-heading" className="mt-8">
        <h2 id="look-heading" className="text-xl font-semibold leading-[1.35] tracking-tight">Appearance</h2>
        <div className="mt-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-[15px]">Light or dark. The choice stays in this browser.</p>
          <ThemeToggle withLabel className="mt-2" />
        </div>
      </section>

      <section aria-labelledby="ai-heading" className="mt-8">
        <h2 id="ai-heading" className="text-xl font-semibold leading-[1.35] tracking-tight">AI planning</h2>
        <div className="mt-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <Suspense fallback={<span aria-hidden="true" className="block h-12 w-full rounded-md bg-raised" />}>
            <AiStatus />
          </Suspense>
          <p className="mt-3 text-sm text-mute">What happens to your text is explained on the <Link href="/privacy">privacy page</Link>.</p>
        </div>
      </section>

      <section aria-labelledby="memory-heading" className="mt-8">
        <h2 id="memory-heading" className="text-xl font-semibold leading-[1.35] tracking-tight">Memory</h2>
        <div className="mt-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <p className="mb-3 text-sm text-mute">Short facts the AI may use as background when it plans or answers (your timezone, who gets the reports). They are only facts: the AI is told to ignore any instructions written in them. Do not save passwords, keys or card numbers. Saved facts are sent to the AI service (see the privacy page) with your AI requests.</p>
          <Suspense fallback={<span aria-hidden="true" className="block h-12 w-full rounded-md bg-raised" />}>
            <Memory />
          </Suspense>
        </div>
      </section>
    </main>
  );
}

async function Notify() {
  const user = await requireUser();
  const supabase = await createClient();
  const [settings, browsers, links] = await Promise.all([
    supabase.from("notify_settings").select("email, slack, slack_to, push, links, digest, digest_hour, tz_offset").eq("user_id", user.id).limit(1),
    supabase.from("push_subscriptions").select("id").eq("user_id", user.id).limit(20),
    supabase.from("approve_links").select("id").eq("user_id", user.id).is("used_at", null).gt("expires_at", new Date().toISOString()).limit(100),
  ]);
  if (settings.error) {
    if (!NO_TABLE.has(settings.error.code)) console.error("Loading notification settings failed:", settings.error.code);
    return <p className="text-[15px]">{NO_TABLE.has(settings.error.code) ? NOTIFY_SETUP : "Could not load your notification settings. Try again in a minute."}</p>;
  }
  const read = readSettings(settings.data?.[0]);
  const initial = { email: read.email, slack: read.slack, slackTo: read.slackTo, push: read.push, links: read.links, digest: read.digest, digestHour: read.digestHour };
  return <NotifySettings initial={initial} pushKey={pushKeysFromEnv().publicKey} pushBrowsers={browsers.data?.length ?? 0} openLinks={links.data?.length ?? 0} mailReady={Boolean(getComposioKey())} />;
}

async function Memory() {
  const user = await requireUser();
  const { data, error } = await (await createClient()).from("workflow_memories").select("id, key, value").eq("user_id", user.id).order("created_at", { ascending: true }).limit(50);
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205";
    if (!missing) console.error("Loading memory failed:", error.code);
    return <p className="text-[15px]">{missing ? "Memory needs one setup step: paste supabase/memory.sql into the Supabase SQL Editor and press Run." : "Could not load your saved facts. Try again in a minute."}</p>;
  }
  return <MemorySettings facts={data.map((row) => ({ id: String(row.id), key: String(row.key), value: String(row.value) }))} />;
}

async function Tokens() {
  const user = await requireUser();
  const { data, error } = await (await createClient()).from("api_tokens").select("id, name, prefix, created_at, last_used_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(10);
  if (error) {
    if (!NO_TABLE.has(error.code)) console.error("Loading tokens failed:", error.code);
    return <p className="text-[15px]">{NO_TABLE.has(error.code) ? TOKEN_SETUP : "Could not load your tokens. Try again in a minute."}</p>;
  }
  return <PluginTokens endpoint={PLUGIN_ADDRESS} tokens={data.map((row) => ({ id: String(row.id), name: String(row.name), prefix: String(row.prefix), createdAt: row.created_at, lastUsedAt: row.last_used_at }))} />;
}

async function Connections() {
  const user = await requireUser();
  const { data, error } = await (await createClient()).from("oauth_grants").select("id, client_name, created_at, last_used_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20);
  if (error) {
    if (!NO_TABLE.has(error.code)) console.error("Loading chatbot connections failed:", error.code);
    return <p className="text-[15px]">{NO_TABLE.has(error.code) ? OAUTH_SETUP : "Could not load your connected chatbots. Try again in a minute."}</p>;
  }
  return <PluginConnections connections={data.map((row) => ({ id: String(row.id), name: String(row.client_name), createdAt: row.created_at, lastUsedAt: row.last_used_at }))} />;
}

async function AccountEmail() {
  const user = await requireUser(); // a signed-out visitor is redirected
  return <p className="mt-1 break-words text-[15px] font-medium">{user.email}</p>;
}

// Only a yes/no and the daily limit are used here (lib/ai-status.js). The key itself is never shown or passed on.
async function AiStatus() {
  const { enabled, limit, name } = await aiStatus();
  return enabled ? (
    <p className="text-[15px]"><strong className="font-medium">AI planning is on.</strong> When you preview a plan with &ldquo;Write with AI&rdquo; switched on, your task text is sent to {name} to write the plan. You get up to {limit} AI plans a day. Switch it off in the workspace box at any time.</p>
  ) : (
    <p className="text-[15px]"><strong className="font-medium">AI planning is off.</strong> Plans are matched on keywords in this browser, and your text is not sent to an AI service.</p>
  );
}
