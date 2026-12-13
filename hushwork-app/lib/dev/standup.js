// The daily dev standup (developer panel, phase 2). Plain code (no Next.js, no database): what gets gathered, when the next one is due, and the note
// without AI. The server half is lib/dev/standup-run.js. GitHub is read through the person's Composio connection (`run`, see lib/dev/github.js), Linear
// through their Linear connection or saved Linear key (`linear`, an Authorization value). Everything here only READS.
import { failedChecks, listChecks, listOpenPulls, listRecentCommits } from "./github.js";
import { dueNote } from "../connectors/linear.js";
import { localDayStartMs } from "../watch-rules.js";

const HOUR = 3_600_000;
const DAY = 86_400_000;
export const STANDUP_LIMITS = { repos: 5, hours: [6, 7, 8, 9, 10, 11], defaultHour: 9 };
export const STANDUP_SETUP = "The standup needs one setup step that is not done yet. Open supabase/dev-standup.sql and run it in Supabase.";

// The person's local weekday (0 Sunday ... 6 Saturday) at `ms`.
const localWeekday = (ms, tzOffset) => new Date(ms + (Number.isFinite(tzOffset) ? tzOffset : 0) * 60_000).getUTCDay();

// The next weekday (Monday to Friday) at `hour` o'clock the person's time, after `now`.
export function nextStandupAt(now, hour, tzOffset) {
  const start = localDayStartMs(now, tzOffset);
  for (let day = 0; day < 8; day++) {
    const at = start + day * DAY + hour * HOUR;
    const weekday = localWeekday(at, tzOffset);
    if (at > now && weekday >= 1 && weekday <= 5) return at;
  }
  return start + 7 * DAY + hour * HOUR; // never reached
}

// What "since yesterday" means: the last 24 hours, or since Friday morning on a Monday (the weekend's work counts too).
export function standupSince(now, tzOffset) {
  return new Date(now - (localWeekday(now, tzOffset) === 1 ? 72 : 24) * HOUR).toISOString();
}

export const cleanHour = (value) => (STANDUP_LIMITS.hours.includes(value) ? value : STANDUP_LIMITS.defaultHour);

// Reads everything for one standup. `repos`: ["owner/name"]. `fetchLinear(dueBy)` returns fetchLinearIssues' answer, or null when Linear is not set up.
// Returns { repos: [{ repo, commits, pulls, failing, error }], linear: { issues, error } | null, since, today }. A failing source is noted, never fatal.
export async function gatherStandup({ run, repos, fetchLinear, now = Date.now(), tzOffset = 0 }) {
  const since = standupSince(now, tzOffset);
  const today = new Date(now + tzOffset * 60_000).toISOString().slice(0, 10);
  const parts = await Promise.all(repos.slice(0, STANDUP_LIMITS.repos).map(async (repo) => {
    if (!run) return { repo, commits: [], pulls: [], failing: [], error: "GitHub is not reachable (Composio is off on this server)." };
    const [commits, pulls] = await Promise.all([listRecentCommits({ run, repo, sinceIso: since }), listOpenPulls({ run, repo })]);
    if (!commits.ok && !pulls.ok) return { repo, commits: [], pulls: [], failing: [], error: commits.error };
    let failing = [];
    // The checks of the newest commit on the main branch (the one a deploy would take). A repository with no new commits keeps its old result.
    const newest = commits.ok ? commits.commits[0] : null;
    if (newest) {
      const checks = await listChecks({ run, repo, sha: newest.sha });
      if (checks.ok) failing = failedChecks(checks.checks).map((check) => check.name);
    }
    return {
      repo,
      commits: commits.ok ? commits.commits : [],
      pulls: pulls.ok ? pulls.pulls.map(({ body: _body, ...pull }) => pull) : [],
      failing,
      error: !commits.ok ? commits.error : !pulls.ok ? pulls.error : "",
    };
  }));
  let linear = null;
  if (fetchLinear) {
    const soon = new Date(now + 3 * DAY).toISOString().slice(0, 10);
    const answer = await fetchLinear(soon).catch(() => null);
    linear = answer?.ok ? { issues: answer.issues.map((issue) => ({ ...issue, note: dueNote(issue.due, today) })), error: "" } : { issues: [], error: answer?.error ?? "Linear did not answer." };
  }
  return { repos: parts, linear, since, today };
}

const ageDays = (iso, now) => { const days = Math.floor((now - Date.parse(iso ?? "")) / DAY); return Number.isFinite(days) ? Math.max(0, days) : "?"; };

// The numbers shown on the Standup tab and kept with each note.
export function standupCounts(facts) {
  return {
    commits: facts.repos.reduce((sum, one) => sum + one.commits.length, 0),
    pulls: facts.repos.reduce((sum, one) => sum + one.pulls.length, 0),
    failing: facts.repos.reduce((sum, one) => sum + one.failing.length, 0),
    linear: facts.linear ? facts.linear.issues.length : null,
  };
}

// What the AI reads: plain lines, each source labelled. Everything from GitHub and Linear is data written by other people.
export function standupFacts(facts, now = Date.now()) {
  const lines = [`Today: ${facts.today}. Work since: ${facts.since.slice(0, 16).replace("T", " ")} UTC.`];
  for (const one of facts.repos) {
    lines.push(`\nRepository ${one.repo}${one.error ? ` (could not read everything: ${one.error})` : ""}`);
    lines.push(`Commits (${one.commits.length}):`);
    for (const commit of one.commits.slice(0, 15)) lines.push(`- ${commit.message} (${commit.author || "someone"})`);
    lines.push(`Open pull requests (${one.pulls.length}):`);
    for (const pull of one.pulls.slice(0, 12)) lines.push(`- #${pull.number} ${pull.title} by ${pull.author || "someone"}, open ${ageDays(pull.createdAt, now)} days${pull.draft ? ", draft" : ""}${pull.reviewers?.length ? `, waiting on ${pull.reviewers.join(", ")}` : ", no reviewer asked"}`);
    lines.push(one.failing.length ? `Failing checks on the newest commit: ${one.failing.join(", ")}` : "Checks on the newest commit: none failing");
  }
  if (facts.linear) {
    lines.push(`\nLinear tasks due within 3 days or overdue (${facts.linear.issues.length})${facts.linear.error ? `: could not read (${facts.linear.error})` : ":"}`);
    for (const issue of facts.linear.issues) lines.push(`- ${issue.id} ${issue.title}${issue.note ? `, ${issue.note}` : ""}${issue.priority ? `, ${issue.priority}` : ""}`);
  } else lines.push("\nLinear: not connected.");
  return lines.join("\n").slice(0, 9000);
}

// The note without AI (AI off, busy or over the limit): the same sections, plain.
export function plainStandup(facts, now = Date.now()) {
  const out = [`Standup for ${facts.today}`];
  const commits = facts.repos.flatMap((one) => one.commits.map((commit) => `${one.repo}: ${commit.message}`));
  out.push("", "Shipped since yesterday", ...(commits.length ? commits.slice(0, 12).map((one) => `- ${one}`) : ["- No new commits."]));
  const pulls = facts.repos.flatMap((one) => one.pulls.map((pull) => `${one.repo} #${pull.number} ${pull.title} (${ageDays(pull.createdAt, now)}d${pull.reviewers?.length ? `, waiting on ${pull.reviewers.join(", ")}` : ""})`));
  out.push("", "Open pull requests", ...(pulls.length ? pulls.slice(0, 12).map((one) => `- ${one}`) : ["- None open."]));
  const failing = facts.repos.filter((one) => one.failing.length).map((one) => `${one.repo}: ${one.failing.join(", ")}`);
  out.push("", "Builds", ...(failing.length ? failing.map((one) => `- FAILING ${one}`) : ["- Nothing failing."]));
  if (facts.linear) out.push("", "Linear, due soon", ...(facts.linear.issues.length ? facts.linear.issues.map((issue) => `- ${issue.id} ${issue.title}${issue.note ? ` (${issue.note})` : ""}`) : ["- Nothing due in the next 3 days."]));
  return out.join("\n");
}
