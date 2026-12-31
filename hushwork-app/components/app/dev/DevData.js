import { Icon } from "../../icons";
import DevPanel from "./DevPanel";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { aiStatus } from "@/lib/ai-status";
import { listConnected } from "@/lib/connectors/composio";
import { PLUGIN_ADDRESS } from "@/lib/plugin/address";
import { NO_TABLE, SERVICES } from "@/lib/dev/keys";
import { linearAuthorization } from "@/lib/run-core";

// The developer panel's server half: the person's watched repositories, service keys (only service, last 4 and date), the panel's log, their Hushwork
// API tokens and whether GitHub is connected through Composio. Hands plain values to DevPanel. The page wraps this in <Suspense>.

export function DevFallback() {
  return (
    <div aria-busy="true" className="mt-8 space-y-4">
      <p role="status" className="sr-only">Loading the developer panel</p>
      <div aria-hidden="true" className="h-24 rounded-2xl border border-line bg-raised" />
      <div aria-hidden="true" className="h-[420px] rounded-2xl border border-line bg-raised" />
    </div>
  );
}

const clock = () => Date.now(); // read once per request
const text = (value) => (typeof value === "string" ? value : "");

async function githubState(userId) {
  const key = getComposioKey();
  if (!key) return "off";
  const listed = await listConnected({ key, userId });
  if (listed.error) return "unknown";
  return listed.accounts.some((account) => account.toolkit === "github") ? "connected" : "missing";
}

export default async function DevData() {
  const user = await requireUser(); // outside try/catch on purpose: a signed-out visitor is redirected
  const now = clock();
  const supabase = await createClient();
  const [repos, keys, log, tokens, github, ai, standup, notes, linearLinked, alerts, browsers] = await Promise.all([
    supabase.from("dev_repos").select("id, repo, created_at").eq("user_id", user.id).order("created_at", { ascending: true }).limit(20),
    supabase.from("dev_keys").select("service, last4, created_at").eq("user_id", user.id).limit(10),
    supabase.from("dev_log").select("id, kind, repo, ref, title, url, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(40),
    supabase.from("api_tokens").select("id, name, prefix, created_at, last_used_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(10),
    githubState(user.id).catch(() => "unknown"),
    aiStatus(),
    supabase.from("dev_standup").select("enabled, hour, email, tz_offset, next_at").eq("user_id", user.id).limit(1),
    supabase.from("dev_standup_notes").select("id, headline, note, counts, source, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(7),
    linearAuthorization(supabase, user.id).then(Boolean).catch(() => false),
    supabase.from("dev_alerts").select("enabled, sentry, vercel, project_id, team_id, project_name, paths, push, email, recent, next_at").eq("user_id", user.id).limit(1),
    supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);
  const standupSetup = [standup, notes].some((one) => one.error && NO_TABLE.has(one.error.code));
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : null);
  const setup = [repos, keys, log].some((one) => one.error && NO_TABLE.has(one.error.code));
  const broken = [repos, keys, log].find((one) => one.error && !NO_TABLE.has(one.error.code));
  if (broken) {
    console.error("dev panel read failed:", broken.error.code);
    return (
      <div className="mt-8 rounded-2xl border border-line bg-surface p-5">
        <Icon name="CircleAlert" className="text-error" />
        <p className="mt-2 font-semibold">The developer panel could not be shown</p>
        <p className="mt-1 text-sm text-mute">The database did not answer. Reload the page in a minute.</p>
      </div>
    );
  }
  return (
    <DevPanel
      setup={setup}
      github={github}
      aiOn={ai.enabled}
      aiName={ai.name}
      endpoint={PLUGIN_ADDRESS}
      repos={(repos.data ?? []).map((row) => ({ id: String(row.id), repo: text(row.repo) }))}
      keys={SERVICES.map((service) => {
        const row = (keys.data ?? []).find((one) => one.service === service.id);
        return { id: service.id, name: service.name, icon: service.icon, phase: service.phase, help: service.help, makeUrl: service.makeUrl, last4: row ? text(row.last4) : "", savedAt: row?.created_at ?? null };
      })}
      log={(log.data ?? []).map((row) => ({ id: String(row.id), kind: text(row.kind), repo: text(row.repo), ref: text(row.ref), title: text(row.title), url: text(row.url).startsWith("https://github.com/") ? text(row.url) : "", at: row.created_at }))}
      standup={{
        setup: standupSetup,
        settings: standup.data?.[0] ? { enabled: standup.data[0].enabled === true, hour: Number(standup.data[0].hour) || 9, email: standup.data[0].email === true, nextAt: standup.data[0].next_at ?? null } : null,
        notes: (notes.data ?? []).map((row) => ({ id: String(row.id), headline: text(row.headline), note: text(row.note), source: text(row.source), at: row.created_at, counts: { commits: count(row.counts?.commits), pulls: count(row.counts?.pulls), failing: count(row.counts?.failing), linear: count(row.counts?.linear) } })),
        linear: linearLinked ? "connected" : (keys.data ?? []).some((row) => row.service === "linear") ? "key" : "none",
      }}
      alerts={{
        setup: Boolean(alerts.error && NO_TABLE.has(alerts.error.code)),
        settings: alerts.data?.[0] ? { enabled: alerts.data[0].enabled === true, sentry: alerts.data[0].sentry === true, vercel: alerts.data[0].vercel === true, projectId: text(alerts.data[0].project_id), teamId: text(alerts.data[0].team_id), projectName: text(alerts.data[0].project_name), paths: text(alerts.data[0].paths) || "/", push: alerts.data[0].push === true, email: alerts.data[0].email === true, nextAt: alerts.data[0].next_at ?? null } : null,
        recent: (Array.isArray(alerts.data?.[0]?.recent) ? alerts.data[0].recent : []).slice(0, 20).map((one) => ({ kind: text(one?.kind), title: text(one?.title), text: text(one?.text), link: /^https:\/\//.test(text(one?.link)) ? text(one.link) : "", tab: text(one?.tab), at: text(one?.at) })),
        browsers: browsers.count ?? 0,
      }}
      week={(log.data ?? []).filter((row) => now - Date.parse(row.created_at) < 7 * 86_400_000).length}
      tokens={tokens.error ? null : (tokens.data ?? []).map((row) => ({ id: String(row.id), name: text(row.name), prefix: text(row.prefix), createdAt: row.created_at, lastUsedAt: row.last_used_at }))}
    />
  );
}
