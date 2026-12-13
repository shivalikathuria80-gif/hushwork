// Deploy watch's Vercel half (developer panel, phase 4). Plain code (no Next.js), so tests can hand in a pretend fetch. It only READS Vercel with
// the person's own Vercel key (saved in the panel's API keys, dev_keys): their projects, the newest deployments, a failed build's log, and the
// project's own domains. The page check then opens a few pages of the person's OWN site (only hosts that Vercel says belong to that project, https
// only, no redirects to anywhere else) and reports how each answered. Nothing is ever changed in Vercel.

export const VERCEL_API = "https://api.vercel.com";
const TIMEOUT_MS = 12000;
const PAGE_TIMEOUT_MS = 10000;
export const MAX_PATHS = 6;

const line = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const ms = (value) => (Number.isFinite(value) && value > 0 ? new Date(value).toISOString() : null);
const idOk = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(value);
const HOST = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const hostOk = (value) => typeof value === "string" && HOST.test(value.toLowerCase());

const team = (teamId) => (idOk(teamId) ? `teamId=${encodeURIComponent(teamId)}` : "");
const join = (path, ...query) => {
  const q = query.filter(Boolean).join("&");
  return `${VERCEL_API}${path}${q ? (path.includes("?") ? "&" : "?") + q : ""}`;
};

// One GET to Vercel. Returns { ok: true, body } or { ok: false, error, status }.
export async function vercelGet({ key, url, fetchImpl }) {
  let response;
  try {
    response = await (fetchImpl ?? globalThis.fetch)(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { ok: false, error: "Vercel did not answer. Try again in a minute." };
  }
  if (response.status === 401) return { ok: false, status: 401, error: "Vercel refused the key. Make a new one and save it on the API keys tab." };
  if (response.status === 403) return { ok: false, status: 403, error: "The Vercel key cannot see that. Make the key for the team that owns the site." };
  if (response.status === 404) return { ok: false, status: 404, error: "Vercel could not find that. It may have been removed." };
  if (response.status === 429) return { ok: false, status: 429, error: "Vercel says to slow down. Try again in a minute." };
  if (!response.ok) return { ok: false, status: response.status, error: "Vercel had a problem answering. Try again in a minute." };
  try {
    return { ok: true, body: await response.json() };
  } catch {
    return { ok: false, error: "Vercel sent an answer Hushwork could not read." };
  }
}

// [{ id, name, slug }] from GET /v2/teams, with the personal account first (id "").
export function parseTeams(body) {
  const teams = (Array.isArray(body?.teams) ? body.teams : []).filter((one) => idOk(one?.id)).slice(0, 5).map((one) => ({ id: one.id, name: line(one.name, 60) || line(one.slug, 60) || "Team" }));
  return [{ id: "", name: "Personal" }, ...teams];
}

// [{ id, name, teamId, framework, repo }] from GET /v9/projects.
export function parseProjects(body, teamId = "") {
  return (Array.isArray(body?.projects) ? body.projects : [])
    .filter((one) => idOk(one?.id))
    .slice(0, 30)
    .map((one) => ({
      id: one.id,
      name: line(one.name, 80) || one.id,
      teamId,
      framework: line(one.framework, 30),
      repo: one.link?.type === "github" && line(one.link.org, 40) && line(one.link.repo, 100) ? `${line(one.link.org, 40)}/${line(one.link.repo, 100)}` : "",
      updatedAt: ms(one.updatedAt),
    }));
}

const STATES = new Set(["READY", "ERROR", "BUILDING", "QUEUED", "INITIALIZING", "CANCELED"]);
// One deployment from GET /v6/deployments: what it is, how it went, and the commit behind it.
export function parseDeployments(body) {
  return (Array.isArray(body?.deployments) ? body.deployments : [])
    .filter((one) => idOk(one?.uid))
    .slice(0, 30)
    .map((one) => {
      const state = String(one.state ?? one.readyState ?? "").toUpperCase();
      const created = ms(one.created ?? one.createdAt);
      const ready = ms(one.ready);
      const building = ms(one.buildingAt);
      const meta = one.meta ?? {};
      return {
        id: one.uid,
        url: hostOk(String(one.url ?? "")) ? String(one.url).toLowerCase() : "",
        state: STATES.has(state) ? state : "QUEUED",
        production: one.target === "production",
        created,
        ready,
        seconds: building && ready ? Math.max(0, Math.round((Date.parse(ready) - Date.parse(building)) / 1000)) : null,
        sha: /^[0-9a-f]{40}$/.test(String(meta.githubCommitSha ?? "")) ? meta.githubCommitSha : "",
        message: line(String(meta.githubCommitMessage ?? "").split("\n")[0], 140),
        branch: line(meta.githubCommitRef, 80),
        author: line(meta.githubCommitAuthorLogin, 40) || line(one.creator?.username, 40),
        repo: line(meta.githubOrg, 40) && line(meta.githubRepo, 100) ? `${line(meta.githubOrg, 40)}/${line(meta.githubRepo, 100)}` : "",
        inspect: /^https:\/\/vercel\.com\/[^\s"'<>]{1,300}$/.test(String(one.inspectorUrl ?? "")) ? one.inspectorUrl : "",
      };
    });
}

// The project's own host names (GET /v9/projects/{id}/domains), plus the deployment's own *.vercel.app host. Only these are ever opened.
export function parseDomains(body) {
  return (Array.isArray(body?.domains) ? body.domains : [])
    .filter((one) => hostOk(String(one?.name ?? "")) && one?.verified !== false && !one?.redirect)
    .map((one) => String(one.name).toLowerCase())
    .slice(0, 10);
}

// A failed build's log, last lines first trimmed to what matters: errors and the lines just before them. Lines that look like they hold a
// secret are dropped by the caller (lib/actions/dev.js uses looksSensitive).
export function parseBuildLog(body) {
  const events = Array.isArray(body) ? body : Array.isArray(body?.events) ? body.events : [];
  const lines = events
    .map((event) => ({ text: line(event?.payload?.text ?? event?.text, 300), bad: event?.type === "stderr" || event?.payload?.info?.type === "stderr" || /error|failed|cannot|not found|exit code/i.test(String(event?.payload?.text ?? event?.text ?? "")) }))
    .filter((one) => one.text);
  const firstBad = lines.findIndex((one) => one.bad);
  const from = firstBad === -1 ? Math.max(0, lines.length - 30) : Math.max(0, firstBad - 8);
  return lines.slice(from, from + 40).map((one) => one.text);
}

// Projects across the personal account and up to 5 teams. Returns { ok: true, projects } or { ok: false, error }.
export async function listVercelProjects({ key, fetchImpl }) {
  const teams = await vercelGet({ key, url: join("/v2/teams", "limit=5"), fetchImpl });
  const list = teams.ok ? parseTeams(teams.body) : [{ id: "", name: "Personal" }];
  const projects = [];
  let firstError = teams.ok ? null : teams;
  for (const one of list) {
    const got = await vercelGet({ key, url: join("/v9/projects", "limit=20", team(one.id)), fetchImpl });
    if (!got.ok) { firstError ??= got; continue; }
    projects.push(...parseProjects(got.body, one.id).map((project) => ({ ...project, team: one.name })));
  }
  if (!projects.length && firstError) return { ok: false, error: firstError.error };
  return { ok: true, projects: projects.slice(0, 30) };
}

// The newest deployments of one project, and the domains that belong to it.
export async function loadVercelProject({ key, projectId, teamId = "", fetchImpl }) {
  if (!idOk(projectId) || (teamId && !idOk(teamId))) return { ok: false, error: "Pick a project first." };
  const deployments = await vercelGet({ key, url: join("/v6/deployments", `projectId=${encodeURIComponent(projectId)}`, "limit=20", team(teamId)), fetchImpl });
  if (!deployments.ok) return deployments;
  const domains = await vercelGet({ key, url: join(`/v9/projects/${encodeURIComponent(projectId)}/domains`, team(teamId)), fetchImpl });
  return { ok: true, deployments: parseDeployments(deployments.body), domains: domains.ok ? parseDomains(domains.body) : [] };
}

export async function loadBuildLog({ key, deploymentId, teamId = "", fetchImpl }) {
  if (!idOk(deploymentId) || (teamId && !idOk(teamId))) return { ok: false, error: "That deploy no longer exists." };
  const got = await vercelGet({ key, url: join(`/v3/deployments/${encodeURIComponent(deploymentId)}/events`, "builds=1", "limit=400", team(teamId)), fetchImpl });
  return got.ok ? { ok: true, lines: parseBuildLog(got.body) } : got;
}

// The pages the person wants checked: "/", "/pricing"... at most 6, plain paths only.
export function checkPaths(raw) {
  const list = (Array.isArray(raw) ? raw : String(raw ?? "").split(/[\s,]+/)).map((one) => String(one ?? "").trim()).filter(Boolean);
  const paths = [];
  for (const one of list) {
    const path = one.startsWith("/") ? one : `/${one}`;
    if (!/^\/[A-Za-z0-9._~\-/]{0,120}$/.test(path) || path.includes("..") || path.startsWith("//")) return { error: `"${one.slice(0, 40)}" is not a page path. Write paths like /pricing.` };
    if (!paths.includes(path)) paths.push(path);
  }
  if (!paths.length) paths.push("/");
  if (paths.length > MAX_PATHS) return { error: `Check at most ${MAX_PATHS} pages.` };
  return { value: paths };
}

// Opens each page on `host` (which must be one of `allowed`) and reports { path, status, ms, ok, note }. Redirects are followed only on the
// same set of hosts, at most 3 times. Nothing is sent except a plain GET.
export async function checkPages({ host, allowed, paths, fetchImpl, now = () => performance.now() }) {
  const hosts = new Set(allowed.map((one) => one.toLowerCase()));
  if (!hosts.has(String(host).toLowerCase())) return { ok: false, error: "That site does not belong to this project." };
  const results = [];
  for (const path of paths) {
    let url = `https://${host}${path}`;
    const started = now();
    let result = null;
    for (let hop = 0; hop < 4 && !result; hop += 1) {
      let response;
      try {
        response = await (fetchImpl ?? globalThis.fetch)(url, { redirect: "manual", headers: { "User-Agent": "Hushwork deploy watch", Accept: "text/html" }, signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
      } catch (problem) {
        result = { status: 0, note: problem?.name === "TimeoutError" ? "No answer in 10 seconds" : "Could not connect" };
        break;
      }
      if (response.status >= 300 && response.status < 400 && response.headers?.get?.("location")) {
        let next;
        try { next = new URL(response.headers.get("location"), url); } catch { next = null; }
        if (!next || next.protocol !== "https:" || !hosts.has(next.hostname.toLowerCase())) { result = { status: response.status, note: "Sends visitors to another site" }; break; }
        url = next.toString();
        continue;
      }
      result = { status: response.status, note: response.status >= 500 ? "Server error" : response.status === 404 ? "Page not found" : response.status >= 400 ? "Refused" : "" };
    }
    result ??= { status: 0, note: "Too many redirects" };
    results.push({ path, ...result, ms: Math.max(0, Math.round(now() - started)), ok: result.status >= 200 && result.status < 300 });
  }
  return { ok: true, host, results };
}

// The facts the AI reads to write a changelog: the commits shipped by this production deploy since the one before it.
export function changelogFacts({ deploy, previous, commits }) {
  const lines = [`Deploy of ${deploy.repo || "the project"} at ${deploy.created ?? "unknown time"}${previous ? `, the one before it at ${previous.created}` : ""}.`];
  if (commits.length) {
    lines.push("Commits shipped (short sha, author, message):");
    for (const one of commits.slice(0, 50)) lines.push(`- ${one.sha.slice(0, 7)} ${one.author || "someone"}: ${one.message}`);
  } else if (deploy.message) {
    lines.push(`Only the deploy's own commit is known: ${deploy.sha.slice(0, 7)} ${deploy.message}`);
  }
  return lines.join("\n");
}
