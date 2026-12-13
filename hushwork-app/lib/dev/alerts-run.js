import "server-only";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { getConnectionsKey } from "@/lib/connectors/oauth-env";
import { runActionTool } from "@/lib/connectors/composio";
import { checkTarget, findAction } from "@/lib/connectors/composio-actions";
import { sendPush } from "@/lib/web-push";
import { pushKeysFromEnv } from "@/lib/approve-notify";
import { isPaused } from "@/lib/app-controls";
import { openKey } from "./keys.js";
import { listSentryIssues } from "./sentry.js";
import { checkPages, checkPaths, loadVercelProject } from "./vercel.js";
import { ALERT_EVERY_MS, MAX_ALERTS, addRecent, alertMessage, diffDeploys, diffSentry, pageAlert } from "./alerts.js";

// The clock half of watch alerts (lib/dev/alerts.js has the rules). Called every minute from lib/schedule-tick.js; each person's row is looked at
// every 5 minutes (claimed by moving next_at, so two clock calls never do it twice). It only READS Sentry and Vercel with the person's own keys,
// and only ever tells the person THEMSELF: a push notification to their own browsers and/or an email to their own address. Never throws.

async function keysFor(admin, userId) {
  const secret = getConnectionsKey();
  if (!secret) return {};
  const { data } = await admin.from("dev_keys").select("service, key_enc").eq("user_id", userId).in("service", ["sentry", "vercel"]);
  return Object.fromEntries((data ?? []).map((row) => [row.service, openKey(row, secret)]).filter(([, key]) => key));
}

// One person: look, compare, tell. Returns { alerts, seen }.
export async function watchOnce({ row, keys, fetchImpl, now = Date.now() }) {
  const seen = row.seen && typeof row.seen === "object" ? row.seen : {};
  const next = { ...seen };
  const alerts = [];
  if (row.sentry && keys.sentry) {
    const listed = await listSentryIssues({ key: keys.sentry, fetchImpl });
    if (listed.ok) {
      const diff = diffSentry(seen.sentry, listed.issues);
      alerts.push(...diff.alerts);
      next.sentry = diff.seen;
    }
  }
  if (row.vercel && keys.vercel && row.project_id) {
    const loaded = await loadVercelProject({ key: keys.vercel, projectId: row.project_id, teamId: row.team_id || "", fetchImpl });
    if (loaded.ok) {
      const diff = diffDeploys(seen.vercel?.project === row.project_id ? seen.vercel : null, loaded.deployments, now);
      alerts.push(...diff.alerts);
      next.vercel = { ...diff.seen, project: row.project_id };
      if (diff.checkLive) {
        const paths = checkPaths(row.paths);
        const host = loaded.domains[0] || diff.checkLive.url;
        if (!paths.error && host) {
          const checked = await checkPages({ host, allowed: [...loaded.domains, ...loaded.deployments.map((one) => one.url).filter(Boolean)], paths: paths.value, fetchImpl });
          const alert = checked.ok ? pageAlert(checked, diff.checkLive) : null;
          if (alert) alerts.push(alert);
        }
      }
    }
  }
  return { alerts: alerts.slice(0, MAX_ALERTS), seen: next };
}

async function tell({ admin, row, alerts, siteUrl, pushKeys, send, fetchImpl, now }) {
  const message = alertMessage(alerts, siteUrl);
  let told = false;
  if (row.push && pushKeys?.publicKey && pushKeys?.privateKey) {
    const { data } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", row.user_id).limit(10);
    for (const subscription of data ?? []) {
      const sent = await sendPush({ subscription, payload: { title: message.title, body: message.body, url: message.url, tag: message.tag }, keys: pushKeys, fetchImpl, now }).catch(() => ({ ok: false }));
      if (sent.ok) told = true;
      if (sent.gone) await admin.from("push_subscriptions").delete().eq("user_id", row.user_id).eq("id", subscription.id);
    }
  }
  const key = getComposioKey();
  if (row.email && key) {
    const { data: found } = await admin.auth.admin.getUserById(row.user_id);
    const action = findAction("gmail_send");
    const target = checkTarget(action, found?.user?.email ?? "");
    if (!target.error) {
      const sent = await send({ key, userId: row.user_id, action, values: { target: target.value, title: `Hushwork alert: ${message.title}`, details: message.email } }).catch(() => ({ ok: false }));
      if (sent.ok) told = true;
    }
  }
  return told;
}

export async function runDueAlerts({ admin, now = Date.now(), limit = 5, deadline = Infinity, clock = Date.now, siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "", pushKeys = pushKeysFromEnv(), send = runActionTool, fetchImpl }) {
  const summary = { looked: 0, alerts: 0, told: 0 };
  if (await isPaused(admin).catch(() => false)) return summary;
  const { data: due, error } = await admin.from("dev_alerts").select("user_id, sentry, vercel, project_id, team_id, paths, push, email, seen, recent, next_at")
    .eq("enabled", true).lte("next_at", new Date(now).toISOString()).order("next_at", { ascending: true }).limit(limit);
  if (error) return summary; // for example the table is not set up yet
  for (const row of due ?? []) {
    if (clock() >= deadline) break;
    const claimed = await admin.from("dev_alerts").update({ next_at: new Date(now + ALERT_EVERY_MS).toISOString() }).eq("user_id", row.user_id).eq("next_at", row.next_at).select("user_id");
    if (claimed.error || !claimed.data?.length) continue;
    try {
      summary.looked += 1;
      const keys = await keysFor(admin, row.user_id);
      const { alerts, seen } = await watchOnce({ row, keys, fetchImpl, now });
      const update = { seen };
      if (alerts.length) {
        summary.alerts += alerts.length;
        update.recent = addRecent(row.recent, alerts, now);
        if (await tell({ admin, row, alerts, siteUrl, pushKeys, send, fetchImpl, now })) summary.told += 1;
      }
      await admin.from("dev_alerts").update(update).eq("user_id", row.user_id);
    } catch {
      // one person's problem never stops the others
    }
  }
  return summary;
}
