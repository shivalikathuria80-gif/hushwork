// The error watcher's Sentry half (developer panel, phase 3). Plain code (no Next.js), so tests can hand in a pretend fetch. Everything here only
// READS Sentry with the person's own Sentry key (saved in the panel's API keys, dev_keys): their organizations, the unresolved issues of the last
// 24 hours, and the newest event of one issue (its stack). Nothing is ever changed in Sentry. Words that come back from Sentry are written by
// other people's code and users: they are cut short here and treated as data everywhere after.

export const SENTRY_URL = "https://sentry.io";
const TIMEOUT_MS = 12000;
export const MAX_ISSUES = 40;

// Sentry answers from a region (us.sentry.io, de.sentry.io). Only a Sentry address is ever called, so a strange answer cannot send the key elsewhere.
export function sentryBase(raw) {
  try {
    const url = new URL(String(raw ?? ""));
    if (url.protocol !== "https:" || url.username || url.password || url.port) return SENTRY_URL;
    if (url.hostname !== "sentry.io" && !/^[a-z0-9-]{1,40}\.sentry\.io$/.test(url.hostname)) return SENTRY_URL;
    return `https://${url.hostname}`;
  } catch {
    return SENTRY_URL;
  }
}

const line = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const whole = (value) => {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), 1e12) : 0;
};
const time = (value) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(Date.parse(value)).toISOString() : null);
const slugOk = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value);
const idOk = (value) => typeof value === "string" && /^[0-9]{1,20}$/.test(value);
const LINK = /^https:\/\/([a-z0-9-]+\.)*sentry\.io\/[^\s"'<>]{0,300}$/i;

// One GET to Sentry. Returns { ok: true, body } or { ok: false, error, status }.
export async function sentryGet({ key, url, fetchImpl }) {
  let response;
  try {
    response = await (fetchImpl ?? globalThis.fetch)(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { ok: false, error: "Sentry did not answer. Try again in a minute." };
  }
  if (response.status === 401) return { ok: false, status: 401, error: "Sentry refused the key. Make a new one (scopes project:read and event:read) and save it on the API keys tab." };
  if (response.status === 403) return { ok: false, status: 403, error: "The Sentry key is missing a permission. It needs the scopes project:read and event:read." };
  if (response.status === 404) return { ok: false, status: 404, error: "Sentry could not find that. It may have been resolved or deleted." };
  if (response.status === 429) return { ok: false, status: 429, error: "Sentry says to slow down. Try again in a minute." };
  if (!response.ok) return { ok: false, status: response.status, error: "Sentry had a problem answering. Try again in a minute." };
  try {
    return { ok: true, body: await response.json() };
  } catch {
    return { ok: false, error: "Sentry sent an answer Hushwork could not read." };
  }
}

// [{ slug, name, base }] from GET /api/0/organizations/.
export function parseOrgs(body) {
  return (Array.isArray(body) ? body : [])
    .filter((org) => slugOk(org?.slug))
    .slice(0, 10)
    .map((org) => ({ slug: org.slug, name: line(org.name, 80) || org.slug, base: sentryBase(org.links?.regionUrl ?? SENTRY_URL) }));
}

// The error's kind: "TypeError", "ChunkLoadError"... (Sentry's metadata.type), else the first word of the title, else "Error".
export function kindOf(issue) {
  const fromMeta = line(issue?.metadata?.type, 60);
  if (fromMeta) return fromMeta;
  const first = line(issue?.title, 200).match(/^([A-Za-z_$][\w$.]{1,59})(?::|\s)/)?.[1];
  return first || (issue?.level === "warning" ? "Warning" : "Error");
}

// One issue from GET /organizations/{org}/issues/ (Sentry calls a group of the same error an "issue").
export function parseIssues(body, org) {
  return (Array.isArray(body) ? body : [])
    .filter((issue) => idOk(String(issue?.id ?? "")))
    .slice(0, MAX_ISSUES)
    .map((issue) => ({
      id: String(issue.id),
      org,
      shortId: line(issue.shortId, 40),
      title: line(issue.title, 200) || "An error with no title",
      kind: kindOf(issue),
      message: line(issue.metadata?.value, 300),
      where: line(issue.culprit, 160) || line(issue.metadata?.filename, 160),
      level: ["fatal", "error", "warning", "info", "debug"].includes(issue.level) ? issue.level : "error",
      count: whole(issue.count),
      users: whole(issue.userCount),
      firstSeen: time(issue.firstSeen),
      lastSeen: time(issue.lastSeen),
      project: line(issue.project?.slug, 64) || line(issue.project?.name, 64),
      link: LINK.test(String(issue.permalink ?? "")) ? issue.permalink : "",
    }));
}

// Issues grouped by kind, busiest kind first: [{ kind, count, users, issues }].
export function groupByKind(issues) {
  const groups = new Map();
  for (const issue of issues) {
    const group = groups.get(issue.kind) ?? { kind: issue.kind, count: 0, users: 0, issues: [] };
    group.count += issue.count;
    group.users += issue.users;
    group.issues.push(issue);
    groups.set(issue.kind, group);
  }
  return [...groups.values()].map((group) => ({ ...group, issues: group.issues.sort((a, b) => b.count - a.count) })).sort((a, b) => b.count - a.count);
}

// The stack of the newest event: the frames the app's own code ran (inApp), newest call first. Code lines around each frame are NOT kept
// (they could hold anything); only file, function and line number.
export function parseEvent(body) {
  const entries = Array.isArray(body?.entries) ? body.entries : [];
  const exception = entries.find((entry) => entry?.type === "exception")?.data?.values;
  const values = Array.isArray(exception) ? exception : [];
  const last = values[values.length - 1] ?? {};
  const raw = Array.isArray(last?.stacktrace?.frames) ? last.stacktrace.frames : [];
  const frames = raw
    .map((frame) => ({
      file: line(frame?.filename, 160) || line(frame?.absPath, 160) || line(frame?.module, 160),
      fn: line(frame?.function, 80),
      line: whole(frame?.lineNo) || null,
      mine: frame?.inApp === true,
    }))
    .filter((frame) => frame.file)
    .reverse(); // Sentry lists the oldest call first
  const mine = frames.filter((frame) => frame.mine);
  const tags = Array.isArray(body?.tags) ? body.tags : [];
  const tag = (name) => line(tags.find((one) => one?.key === name)?.value, 80);
  return {
    type: line(last?.type, 80),
    value: line(last?.value, 300),
    frames: (mine.length ? mine : frames).slice(0, 10),
    release: line(body?.release?.version ?? (typeof body?.release === "string" ? body.release : ""), 80) || tag("release"),
    environment: tag("environment"),
    browser: tag("browser") || tag("runtime"),
    url: tag("url").replace(/[?#].*$/, ""),
    at: time(body?.dateCreated),
  };
}

// The organizations, then each one's unresolved issues of the last 24 hours (most events first). Returns { ok: true, orgs, issues, groups } or { ok: false, error }.
export async function listSentryIssues({ key, fetchImpl, period = "24h" }) {
  const orgs = await sentryGet({ key, url: `${SENTRY_URL}/api/0/organizations/`, fetchImpl });
  if (!orgs.ok) return orgs;
  const found = parseOrgs(orgs.body);
  if (!found.length) return { ok: false, error: "That Sentry key cannot see any organization. Make it from the organization that holds your projects." };
  const issues = [];
  const problems = [];
  for (const org of found.slice(0, 3)) {
    const query = new URLSearchParams({ query: "is:unresolved", statsPeriod: period, sort: "freq", limit: "25" });
    const got = await sentryGet({ key, url: `${org.base}/api/0/organizations/${org.slug}/issues/?${query}`, fetchImpl });
    if (!got.ok) { problems.push(`${org.name}: ${got.error}`); continue; }
    issues.push(...parseIssues(got.body, org.slug));
  }
  if (!issues.length && problems.length) return { ok: false, error: problems[0] };
  issues.sort((a, b) => b.count - a.count);
  const kept = issues.slice(0, MAX_ISSUES);
  return { ok: true, orgs: found.map(({ slug, name }) => ({ slug, name })), issues: kept, groups: groupByKind(kept), problems };
}

// One issue and its newest event. `org` and `id` are checked before anything is asked.
export async function loadSentryIssue({ key, org, id, fetchImpl }) {
  if (!slugOk(org) || !idOk(id)) return { ok: false, error: "That error no longer exists." };
  const orgs = await sentryGet({ key, url: `${SENTRY_URL}/api/0/organizations/`, fetchImpl });
  if (!orgs.ok) return orgs;
  const base = parseOrgs(orgs.body).find((one) => one.slug === org)?.base;
  if (!base) return { ok: false, error: "That Sentry organization is not reachable with this key." };
  const issue = await sentryGet({ key, url: `${base}/api/0/organizations/${org}/issues/${id}/`, fetchImpl });
  if (!issue.ok) return issue;
  const [parsed] = parseIssues([issue.body], org);
  if (!parsed) return { ok: false, error: "That error no longer exists." };
  const event = await sentryGet({ key, url: `${base}/api/0/organizations/${org}/issues/${id}/events/latest/`, fetchImpl });
  return { ok: true, issue: parsed, event: event.ok ? parseEvent(event.body) : null };
}

// The plain facts the AI reads (lib/ai/dev.js explainError), with recent commits that may have caused it.
export function errorFacts({ issue, event, commits = [] }) {
  const lines = [
    `Error: ${issue.title}`,
    `Kind: ${issue.kind}${issue.message ? ` | message: ${issue.message}` : ""}`,
    `Where: ${issue.where || "unknown"} | project ${issue.project || "unknown"}`,
    `Seen ${issue.count} times by ${issue.users} people, first ${issue.firstSeen ?? "unknown"}, last ${issue.lastSeen ?? "unknown"}`,
  ];
  if (event) {
    if (event.release || event.environment) lines.push(`Release ${event.release || "unknown"}, environment ${event.environment || "unknown"}${event.browser ? `, ${event.browser}` : ""}`);
    if (event.url) lines.push(`Page: ${event.url}`);
    if (event.frames.length) {
      lines.push("Stack (newest call first):");
      for (const frame of event.frames) lines.push(`- ${frame.file}${frame.line ? `:${frame.line}` : ""}${frame.fn ? ` in ${frame.fn}` : ""}`);
    }
  }
  if (commits.length) {
    lines.push("Commits in the 3 days before it was first seen (repo, short sha, message):");
    for (const commit of commits.slice(0, 30)) lines.push(`- ${commit.repo} ${commit.sha.slice(0, 7)} ${commit.message}`);
  } else {
    lines.push("No recent commits were found in the watched repositories.");
  }
  return lines.join("\n");
}

// The GitHub issue body the person reads before posting: the AI's words plus the facts and a link back to Sentry.
export function issueBody({ issue, event, explained }) {
  const parts = [explained.cause, ""];
  if (explained.suspect) parts.push(`**Likely commit:** ${explained.suspect}${explained.suspectWhy ? `: ${explained.suspectWhy}` : ""}`, "");
  if (explained.steps.length) parts.push("**Steps to fix**", ...explained.steps.map((step) => `- ${step}`), "");
  parts.push("**Seen in Sentry**", `- ${issue.kind}: ${issue.title}`, `- ${issue.count} events, ${issue.users} people, last seen ${issue.lastSeen ?? "unknown"}`);
  if (event?.frames?.[0]) parts.push(`- Top frame: \`${event.frames[0].file}${event.frames[0].line ? `:${event.frames[0].line}` : ""}\``);
  if (issue.link) parts.push(`- ${issue.link}`);
  parts.push("", "_Drafted by Hushwork's error watcher._");
  return parts.join("\n").slice(0, 6000);
}
