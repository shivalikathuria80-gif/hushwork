"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Btn } from "../../ui";
import { Icon } from "../../icons";
import { useMotionPause } from "../../MotionProvider";
import { usePrefersReducedMotion } from "../../usePrefersReducedMotion";
import { checkDeployPages, deployChangelog, explainDeployFailure, listDeployProjects, loadDeploys } from "@/lib/actions/dev";
import DeployMap from "./DeployMap";
import { Dot, NoteText, Panel, PanelHead, Problem, ago, call, field, mono } from "./bits";

// The Deploys tab (developer panel, phase 4): the person's Vercel deploys as a release river (DeployMap) and a list. While the tab is open it looks
// again every 30 seconds; when a production deploy goes live it opens the site's key pages and checks they load, and when a build fails the panel
// says so. "Explain" reads a failed build's log; "Write changelog" turns the commits a deploy shipped into notes to copy. Hushwork only reads
// Vercel. The project and the pages to check are remembered in this browser only (no database table needed).

const pulse = (kind) => window.dispatchEvent(new CustomEvent("hw:pulse", { detail: { kind } }));
const STATE = { READY: ["good", "Live"], ERROR: ["bad", "Failed"], CANCELED: ["mute", "Cancelled"], BUILDING: ["accent", "Building"], QUEUED: ["accent", "Queued"], INITIALIZING: ["accent", "Starting"] };
const busy = (state) => state === "BUILDING" || state === "QUEUED" || state === "INITIALIZING";
const REMEMBER = "hw-dev-deploys";
const POLL_MS = 30000;

const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
const EXAMPLE = [
  ["BUILDING", true, "Error watcher: Sentry map and issue drafts", "main", null, 2],
  ["READY", true, "Standup: weekday schedule and email to self", "main", 74, 95],
  ["READY", false, "Try a softer glow on the map", "glow-tweak", 61, 160],
  ["ERROR", false, "Move chart colours to tokens", "tokens", null, 240],
  ["READY", true, "Release notes: draft only", "main", 81, 320],
  ["CANCELED", false, "wip", "wip", null, 400],
  ["READY", false, "Calendar: week view", "calendar", 58, 700],
  ["READY", true, "Builder canvas undo", "main", 70, 1100],
  ["ERROR", true, "Upgrade three.js", "main", null, 1500],
  ["READY", true, "Your week page", "main", 66, 2000],
].map(([state, production, message, branch, seconds, mins], i) => ({ id: `example${i}`, url: "", state, production, created: minutesAgo(mins), ready: null, seconds, sha: (`${i}abcdef`.repeat(6)).slice(0, 40), message, branch, author: "you", repo: "", inspect: "" }));

function Metric({ label, value, tone }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2">
      <p className={mono}>{label}</p>
      <p className="mt-0.5 flex items-center gap-2 text-[18px] font-semibold tabular-nums tracking-tight">{tone && <Dot tone={tone} />}{value}</p>
    </div>
  );
}

function PageCheck({ project, domains, example, paths, setPaths, auto }) {
  const [host, setHost] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [checking, startCheck] = useTransition();
  const run = useCallback(() => startCheck(async () => {
    setError("");
    const got = await call(() => checkDeployPages({ projectId: project.id, teamId: project.teamId, host, paths }));
    if (got.error) return setError(got.error);
    setResult(got);
    pulse(got.results.every((one) => one.ok) ? "good" : "alert");
  }), [project, host, paths]);
  useEffect(() => { if (auto && !example) run(); }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = example ? { host: "hushwork.in", at: null, results: [{ path: "/", status: 200, ms: 182, ok: true, note: "" }, { path: "/agents", status: 200, ms: 240, ok: true, note: "" }, { path: "/pricing", status: 404, ms: 95, ok: false, note: "Page not found" }] } : result;
  return (
    <Panel>
      <PanelHead title="Page check" sub={auto ? "Runs by itself when a production deploy goes live" : "Opens your site's key pages and checks they load"} />
      <div className="space-y-2 p-4">
        {domains.length > 1 && (
          <select aria-label="Site" value={host} onChange={(event) => setHost(event.target.value)} className={field}>
            {domains.map((one, i) => <option key={one} value={i ? one : ""}>{one}</option>)}
          </select>
        )}
        <label className="block">
          <span className={mono}>Pages · separated by spaces</span>
          <input value={paths} onChange={(event) => setPaths(event.target.value)} placeholder="/ /pricing /agents" className={`${field} mt-1 font-mono`} />
        </label>
        {!example && <Btn size="sm" icon="ListChecks" loading={checking} onClick={run} disabled={!project}>Check pages now</Btn>}
        <Problem>{error}</Problem>
        {shown && (
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line font-mono text-[12.5px]">
            {shown.results.map((one) => (
              <li key={one.path} className="flex items-center gap-3 px-3 py-2">
                <Dot tone={one.ok ? "good" : "bad"} />
                <span className="min-w-0 flex-1 truncate">{one.path}</span>
                <span className={one.ok ? "text-mute" : "text-error"}>{one.status || "—"}{one.note ? ` · ${one.note}` : ""}</span>
                <span className="w-14 text-right text-mute">{one.ms}ms</span>
              </li>
            ))}
          </ul>
        )}
        {shown && <p className="text-[12px] text-mute">{example ? "Example result." : `On ${shown.host}, ${ago(shown.at)} ago.`} Only this project&apos;s own domains are opened.</p>}
      </div>
    </Panel>
  );
}

function Detail({ deploy, project, example }) {
  const [explained, setExplained] = useState(null);
  const [changelog, setChangelog] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [working, startWork] = useTransition();
  const [tone, label] = STATE[deploy.state] ?? ["mute", deploy.state];
  const explain = () => startWork(async () => {
    setError("");
    pulse("think");
    const got = await call(() => explainDeployFailure({ deploymentId: deploy.id, teamId: project.teamId, commit: deploy.sha ? `${deploy.sha.slice(0, 7)} ${deploy.message}` : "" }));
    if (got.error) { pulse("bad"); return setError(got.error); }
    pulse("rest");
    setExplained(got);
  });
  const write = () => startWork(async () => {
    setError("");
    pulse("think");
    const got = await call(() => deployChangelog({ projectId: project.id, teamId: project.teamId, deploymentId: deploy.id }));
    if (got.error) { pulse("bad"); return setError(got.error); }
    pulse("good");
    setChangelog(got);
  });
  return (
    <div className="p-4">
      <p className="flex items-center gap-2 font-mono text-[12px] text-mute"><Dot tone={tone} pulse={busy(deploy.state)} />{label} · {deploy.production ? "production" : "preview"} · {ago(deploy.created)} ago{deploy.seconds !== null ? ` · built in ${deploy.seconds}s` : ""}</p>
      <h3 className="mt-1 break-words text-[17px] font-semibold leading-snug">{deploy.message || "No commit message"}</h3>
      <p className="mt-1 font-mono text-[12px] text-mute">{deploy.branch || "no branch"}{deploy.sha ? ` · ${deploy.sha.slice(0, 7)}` : ""}{deploy.author ? ` · ${deploy.author}` : ""}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!example && deploy.state === "ERROR" && <Btn size="sm" icon="Sparkles" loading={working} onClick={explain}>Explain the failure</Btn>}
        {!example && deploy.state === "READY" && <Btn size="sm" icon="Sparkles" loading={working} onClick={write}>Write changelog</Btn>}
        {deploy.url && <Btn size="sm" variant="secondary" href={`https://${deploy.url}`} target="_blank" rel="noreferrer" iconRight="ArrowRight">Open this deploy</Btn>}
        {deploy.inspect && <Btn size="sm" variant="secondary" href={deploy.inspect} target="_blank" rel="noreferrer" iconRight="ArrowRight">Inspect on Vercel</Btn>}
        {deploy.repo && deploy.sha && <Btn size="sm" variant="ghost" href={`https://github.com/${deploy.repo}/commit/${deploy.sha}`} target="_blank" rel="noreferrer">Commit</Btn>}
      </div>
      {example && <p className="mt-3 text-[13px] text-mute">This is example data. Add your Vercel key to watch your own deploys.</p>}
      <Problem who="Vercel">{error}</Problem>
      {working && <div aria-hidden="true" className="mt-5 space-y-2">{[86, 72, 80, 50].map((w) => <div key={w} className="h-3 animate-pulse rounded bg-raised" style={{ width: `${w}%` }} />)}</div>}
      <AnimatePresence>
        {explained && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-5 space-y-4">
            <div>
              <p className={mono}>Why it failed</p>
              <p className="mt-1.5 text-[14px] leading-relaxed">{explained.cause}</p>
            </div>
            {explained.fix.length > 0 && (
              <ol className="space-y-1 text-[14px]">{explained.fix.map((step, i) => <li key={step} className="flex gap-2"><span className="mt-0.5 font-mono text-[12px] text-accent-text">{i + 1}.</span>{step}</li>)}</ol>
            )}
            <details className="rounded-xl border border-line">
              <summary className="cursor-pointer px-3 py-2 text-[13px] text-mute">Build log, the part that matters ({explained.lines.length} lines)</summary>
              <pre className="max-h-64 overflow-auto border-t border-line p-3 font-mono text-[11.5px] leading-relaxed">{explained.lines.join("\n")}</pre>
            </details>
          </motion.div>
        )}
        {changelog && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-5 rounded-xl border border-line p-3">
            <p className={mono}>Changelog · from {changelog.commits} commit{changelog.commits === 1 ? "" : "s"}</p>
            {changelog.title && <p className="mt-1 text-[15px] font-semibold">{changelog.title}</p>}
            <div className="mt-2"><NoteText text={changelog.changelog} /></div>
            <Btn className="mt-3" size="sm" variant="secondary" icon={copied ? "Check" : "Copy"} onClick={() => { navigator.clipboard?.writeText(`${changelog.title ? `## ${changelog.title}\n\n` : ""}${changelog.changelog}`); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy"}</Btn>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function DeployWatch({ keys, setTab }) {
  const hasKey = Boolean(keys.find((key) => key.id === "vercel")?.last4);
  const example = !hasKey;
  const { paused } = useMotionPause();
  const reduce = usePrefersReducedMotion();
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [paths, setPathsState] = useState("/");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [liveCheck, setLiveCheck] = useState(0);
  const [news, setNews] = useState("");
  const [loading, startLoad] = useTransition();
  const seen = useRef(new Map());

  // Remembered in this browser: the project and the pages to check.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(REMEMBER) ?? "{}");
      if (typeof saved.projectId === "string") setProjectId(saved.projectId); // eslint-disable-line react-hooks/set-state-in-effect
      if (typeof saved.paths === "string") setPathsState(saved.paths);
    } catch { /* nothing saved */ }
  }, []);
  const remember = (next) => { try { localStorage.setItem(REMEMBER, JSON.stringify({ projectId, paths, ...next })); } catch { /* private mode */ } };
  const setPaths = (value) => { setPathsState(value); remember({ paths: value }); };

  useEffect(() => {
    if (!hasKey) return;
    startLoad(async () => {
      const got = await call(() => listDeployProjects());
      if (got.error) return setError(got.error);
      setProjects(got.projects);
      setProjectId((was) => (got.projects.some((one) => one.id === was) ? was : got.projects[0]?.id ?? ""));
    });
  }, [hasKey]);
  const project = projects.find((one) => one.id === projectId) ?? null;

  const refresh = useCallback(async () => {
    if (!project) return;
    const got = await call(() => loadDeploys({ projectId: project.id, teamId: project.teamId }));
    if (got.error) return setError(got.error);
    setError("");
    // What changed since the last look: a deploy that finished building.
    const before = seen.current;
    for (const deploy of got.deployments) {
      const was = before.get(deploy.id);
      if (was && busy(was) && deploy.state === "READY" && deploy.production) { setNews(`New production deploy is live: ${deploy.message || deploy.sha.slice(0, 7)}. Checking your pages…`); setLiveCheck((n) => n + 1); pulse("good"); }
      if (was && busy(was) && deploy.state === "ERROR") { setNews(`A build just failed: ${deploy.message || deploy.branch}. Pick it to see why.`); pulse("alert"); }
    }
    seen.current = new Map(got.deployments.map((one) => [one.id, one.state]));
    setData(got);
  }, [project]);
  useEffect(() => {
    if (!project) return;
    seen.current = new Map();
    startLoad(refresh);
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [project, refresh]);

  const deployments = useMemo(() => (example ? EXAMPLE : data?.deployments ?? []), [example, data]);
  const current = deployments.find((one) => one.id === selected) ?? null;
  const live = deployments.find((one) => one.production && one.state === "READY");
  const done = deployments.filter((one) => one.state === "READY" || one.state === "ERROR");
  const rate = done.length ? Math.round((done.filter((one) => one.state === "READY").length / done.length) * 100) : null;
  const times = deployments.map((one) => one.seconds).filter((one) => one !== null);
  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
  const building = deployments.filter((one) => busy(one.state)).length;
  const pick = useCallback((id) => setSelected(id), []);

  return (
    <div className="space-y-4">
      <Panel className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-28 h-72 w-72 rounded-full bg-accent opacity-10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4">
          <div className="min-w-0">
            <p className={mono}>{example ? "Deploy watch · example data" : `Vercel${project ? ` · ${project.team} · ${project.name}` : ""} · looks again every 30s`}</p>
            <h2 className="mt-1 text-[20px] font-semibold leading-snug tracking-tight">
              {example ? "Every deploy, from build to live, at a glance" : live ? `Live: ${live.message || live.sha.slice(0, 7)}` : data ? "No live production deploy yet" : "Reading Vercel…"}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {projects.length > 1 && (
              <select aria-label="Project" value={projectId} onChange={(event) => { setProjectId(event.target.value); setSelected(null); remember({ projectId: event.target.value }); }} className={`${field} h-9 w-auto`}>
                {projects.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
              </select>
            )}
            {hasKey ? <Btn size="sm" variant="secondary" icon="RefreshCw" loading={loading} onClick={() => startLoad(refresh)} disabled={!project}>Refresh</Btn> : <Btn size="sm" icon="Key" onClick={() => setTab("keys")}>Add your Vercel key</Btn>}
          </div>
        </div>
        {(error || news) && <div className="relative px-4">{error ? <Problem who="Vercel">{error}</Problem> : <p role="status" className="mt-3 flex items-center gap-2 rounded-xl border border-accent-edge bg-accent-subtle/60 px-3 py-2 text-[13px]"><Icon name="Zap" size={14} className="text-accent-text" />{news}</p>}</div>}
        <div className="relative grid grid-cols-2 gap-2 px-4 pt-4 sm:grid-cols-4">
          <Metric label="Live since" value={live ? `${ago(live.created)} ago` : "—"} tone={live ? "good" : "mute"} />
          <Metric label="Success rate" value={rate === null ? "—" : `${rate}%`} tone={rate === null ? null : rate >= 90 ? "good" : rate >= 70 ? "warn" : "bad"} />
          <Metric label="Avg build" value={avg === null ? "—" : `${avg}s`} />
          <Metric label="Building now" value={building} tone={building ? "accent" : null} />
        </div>
        <div className="relative">
          <DeployMap deployments={deployments} selected={selected} onSelect={pick} still={paused || reduce} label={`${deployments.length} deploys, newest on the right. The list below has the same deploys.`} />
          {example && <p className="absolute bottom-3 right-4 rounded-full border border-line bg-surface/90 px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-mute">Example · not your data</p>}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-4">
          <Panel>
            <PanelHead title="Deploys" sub={example ? "Example list" : "Newest first, the last 20"} />
            {deployments.length === 0 ? (
              <p className="px-4 py-10 text-center text-[14px] text-mute">{loading ? "Reading Vercel…" : "No deploys yet for this project."}</p>
            ) : (
              <ul className="max-h-[440px] divide-y divide-line overflow-y-auto">
                {deployments.map((deploy) => {
                  const [tone, label] = STATE[deploy.state] ?? ["mute", deploy.state];
                  return (
                    <li key={deploy.id}>
                      <button type="button" onClick={() => pick(deploy.id)} aria-current={selected === deploy.id || undefined} className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] ${selected === deploy.id ? "bg-accent-subtle" : "hover:bg-raised"}`}>
                        <Dot tone={tone} pulse={busy(deploy.state)} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{deploy.message || "No commit message"}</span>
                          <span className="block truncate font-mono text-[11.5px] text-mute">{label} · {deploy.production ? "production" : deploy.branch || "preview"}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[12px] text-mute">{ago(deploy.created)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <PageCheck project={project} domains={data?.domains ?? []} example={example} paths={paths} setPaths={setPaths} auto={liveCheck} />
        </div>
        <Panel>
          <AnimatePresence mode="wait">
            {current ? (
              <motion.div key={current.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                <Detail deploy={current} project={project} example={example} />
              </motion.div>
            ) : (
              <div className="px-6 py-14 text-center text-[14px] text-mute">
                <Icon name="Zap" size={22} className="mx-auto text-accent-text" />
                <p className="mt-3">Pick a deploy on the river or in the list.</p>
                <p className="mt-1">A failed build gets explained from its log; a live one gets a changelog from the commits it shipped.</p>
                {!hasKey && <p className="mt-3"><button type="button" onClick={() => setTab("keys")} className="text-accent-text underline">Add a Vercel key</button> for the team that owns the site. Hushwork only reads Vercel.</p>}
              </div>
            )}
          </AnimatePresence>
        </Panel>
      </div>
    </div>
  );
}
