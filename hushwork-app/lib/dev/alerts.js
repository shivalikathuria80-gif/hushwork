// Watch alerts (developer panel): the rules for what counts as NEW trouble, kept apart from the server so tests can check them. The clock
// (lib/dev/alerts-run.js) hands in what Sentry and Vercel say now and what it saw last time (`seen`), and gets back the alerts to send and
// the new `seen`. The very first look only takes note (no alerts), so turning alerts on never sends a flood of old problems.

export const ALERT_EVERY_MS = 5 * 60_000;
export const MAX_ALERTS = 5;
export const KEEP_RECENT = 20;
export const ALERTS_SETUP = "Alerts need one setup step that is not done yet. Open supabase/dev-alerts.sql and run it in Supabase.";
const DAY = 86_400_000;
const one = (text, max) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Sentry: a kind of error never seen before, or an error whose count at least doubled (and grew by 50 or more) since the last look.
export function diffSentry(seen, issues) {
  const before = seen && typeof seen.issues === "object" && seen.issues ? seen.issues : null;
  const kinds = new Set(Array.isArray(seen?.kinds) ? seen.kinds : []);
  const alerts = [];
  if (before) {
    const told = new Set();
    for (const issue of issues) {
      if (!kinds.has(issue.kind) && !told.has(issue.kind)) {
        told.add(issue.kind);
        alerts.push({ kind: "error_new", title: `New kind of error: ${one(issue.kind, 60)}`, text: one(issue.title, 140), link: issue.link || "", tab: "errors" });
      } else if (issue.id in before && issue.count - before[issue.id] >= Math.max(50, before[issue.id])) {
        alerts.push({ kind: "error_spike", title: `Error spike: ${one(issue.kind, 60)}`, text: `${one(issue.title, 110)} (${before[issue.id]} to ${issue.count} events)`, link: issue.link || "", tab: "errors" });
      }
    }
  }
  for (const issue of issues) kinds.add(issue.kind);
  return { alerts, seen: { issues: Object.fromEntries(issues.slice(0, 40).map((issue) => [issue.id, issue.count])), kinds: [...kinds].slice(-60) } };
}

// Vercel: a build that failed since the last look (made in the last day), and whether a NEW production deploy went live (then pages are checked).
export function diffDeploys(seen, deployments, now = Date.now()) {
  const before = seen && typeof seen.ids === "object" && seen.ids ? seen.ids : null;
  const live = deployments.find((one) => one.production && one.state === "READY") ?? null;
  const alerts = [];
  let checkLive = null;
  if (before) {
    for (const deploy of deployments) {
      if (deploy.state !== "ERROR" || before[deploy.id] === "ERROR") continue;
      if (deploy.created && now - Date.parse(deploy.created) > DAY) continue;
      alerts.push({ kind: "build_failed", title: `${deploy.production ? "Production" : "Preview"} build failed`, text: one(`${deploy.message || "No commit message"}${deploy.branch ? ` (${deploy.branch})` : ""}`, 140), link: deploy.inspect || "", tab: "deploys" });
    }
    if (live && live.id !== seen.live) checkLive = live;
  }
  return { alerts, checkLive, seen: { ids: Object.fromEntries(deployments.slice(0, 20).map((one) => [one.id, one.state])), live: live?.id ?? seen?.live ?? "" } };
}

// After a production deploy went live: one alert if any checked page did not load.
export function pageAlert(check, deploy) {
  const bad = (check?.results ?? []).filter((one) => !one.ok);
  if (!bad.length) return null;
  return { kind: "page_down", title: `${bad.length} page${bad.length === 1 ? "" : "s"} not loading after a deploy`, text: one(`${bad.map((one) => `${one.path} ${one.status || one.note}`).join(", ")} on ${check.host} (${deploy.message || "new deploy"})`, 160), link: `https://${check.host}${bad[0].path}`, tab: "deploys" };
}

export function addRecent(recent, alerts, now = Date.now()) {
  const list = Array.isArray(recent) ? recent : [];
  return [...alerts.map((alert) => ({ ...alert, at: new Date(now).toISOString() })), ...list].slice(0, KEEP_RECENT);
}

// What one notification says (push and email): the first alert, then how many more.
export function alertMessage(alerts, siteUrl = "") {
  const first = alerts[0];
  const more = alerts.length - 1;
  const site = String(siteUrl).replace(/\/$/, "");
  return {
    title: one(first.title, 80),
    body: one(`${first.text}${more > 0 ? ` (and ${more} more)` : ""}`, 200),
    url: `${site}/app/dev?tab=${first.tab}`,
    tag: `hw-dev-${first.kind}`,
    email: [...alerts.map((alert) => `- ${alert.title}: ${alert.text}${alert.link ? `\n  ${alert.link}` : ""}`), "", `Open the developer panel: ${site}/app/dev?tab=${first.tab}`, "", "Sent by Hushwork's watch alerts. Turn them off in the developer panel."].join("\n"),
  };
}
