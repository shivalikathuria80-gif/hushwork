"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Btn } from "../../ui";
import { Icon } from "../../icons";
import { useMotionPause } from "../../MotionProvider";
import { usePrefersReducedMotion } from "../../usePrefersReducedMotion";
import { explainDevError, listDevErrors, postErrorIssue } from "@/lib/actions/dev";
import ErrorMap from "./ErrorMap";
import { Dot, Panel, PanelHead, Problem, ago, call, field, mono } from "./bits";

// The Errors tab (developer panel, phase 3): the person's unresolved Sentry errors of the last 24 hours as an interactive map (ErrorMap) and a list,
// grouped by kind. Picking one shows its stack; "Explain" asks the AI for the likely cause and the recent commit most likely behind it, and drafts a
// GitHub issue. The issue is created only after the person reads it, ticks the box and presses Create issue. Hushwork never changes anything in Sentry.

const pulse = (kind) => window.dispatchEvent(new CustomEvent("hw:pulse", { detail: { kind } }));
const LEVEL = { fatal: "bad", error: "bad", warning: "warn", info: "accent", debug: "mute" };
const SURE = { low: "Low confidence", medium: "Medium confidence", high: "High confidence" };

// Shown, clearly labelled, before a Sentry key is saved: what the map looks like.
const hoursAgo = (h) => new Date(Date.now() - h * 3_600_000).toISOString();
const EXAMPLE = [
  ["TypeError", "Cannot read properties of undefined (reading 'map')", "app/app/runs/page.js", 412, 38, "error"],
  ["TypeError", "x.toFixed is not a function", "lib/ai-cost.js", 96, 12, "error"],
  ["TypeError", "Failed to fetch", "components/app/Composer.js", 51, 30, "warning"],
  ["ChunkLoadError", "Loading chunk 812 failed", "webpack/runtime", 140, 61, "error"],
  ["ChunkLoadError", "Loading CSS chunk 3 failed", "webpack/runtime", 22, 9, "warning"],
  ["PostgrestError", "permission denied for table runs", "lib/run-core.js", 64, 4, "error"],
  ["AbortError", "The operation was aborted", "lib/connectors/composio.js", 33, 15, "info"],
  ["AbortError", "signal timed out", "lib/ai/groq.js", 18, 7, "info"],
  ["RangeError", "Invalid time value", "lib/calendar.js", 27, 11, "error"],
  ["TypeError", "Cannot destructure property 'id' of null", "components/app/CalendarBoard.js", 9, 3, "error"],
].map(([kind, message, where, count, users, level], i) => ({ id: String(900 + i), org: "example", shortId: `EXAMPLE-${i + 1}`, title: `${kind}: ${message}`, kind, message, where, level, count, users, firstSeen: hoursAgo(30 - i), lastSeen: hoursAgo(i * 0.4 + 0.1), project: "hushwork-app", link: "" }));

function Metric({ label, value, tone }) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 px-3 py-2 backdrop-blur">
      <p className={mono}>{label}</p>
      <p className="mt-0.5 flex items-center gap-2 text-[20px] font-semibold tabular-nums tracking-tight"><Dot tone={tone} />{value}</p>
    </div>
  );
}

function Explained({ result, repos, onCreated }) {
  const [repo, setRepo] = useState(result.draft.repo || repos[0] || "");
  const [title, setTitle] = useState(result.draft.title);
  const [body, setBody] = useState(result.draft.body);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState(null);
  const [made, setMade] = useState("");
  const [posting, startPost] = useTransition();
  const { explained, suspect } = result;
  const post = () => startPost(async () => {
    setError(null);
    const done = await call(() => postErrorIssue({ repo, title, body }));
    if (done.error) { pulse("bad"); return setError(done); }
    pulse("good");
    setMade(done.url);
    onCreated?.(done.url);
  });
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="mt-5 space-y-4">
      <div>
        <p className={mono}>Likely cause · {SURE[explained.confidence]}</p>
        <p className="mt-1.5 text-[14px] leading-relaxed">{explained.cause}</p>
      </div>
      <div className="rounded-xl border border-line bg-raised/50 px-3 py-2.5 text-[13px]">
        <p className={mono}>Likely commit</p>
        {suspect ? (
          <p className="mt-1">
            <a href={suspect.url} target="_blank" rel="noreferrer" className="font-mono text-accent-text underline">{suspect.repo}@{suspect.sha.slice(0, 7)}</a>
            <span className="ml-2">{suspect.message}</span>
            {suspect.author && <span className="text-mute"> · {suspect.author}</span>}
            {explained.suspectWhy && <span className="mt-1 block text-mute">{explained.suspectWhy}</span>}
          </p>
        ) : (
          <p className="mt-1 text-mute">{result.commitsLooked ? `None of the ${result.commitsLooked} commits made just before it fits clearly.` : repos.length ? "No commits were found in the days before it first appeared." : "Watch a repository on the Pull requests tab so Hushwork can look for the commit behind it."}</p>
        )}
      </div>
      {explained.steps.length > 0 && (
        <div>
          <p className={mono}>Steps to fix</p>
          <ol className="mt-1.5 space-y-1 text-[14px]">
            {explained.steps.map((step, i) => <li key={step} className="flex gap-2"><span className="mt-0.5 font-mono text-[12px] text-accent-text">{i + 1}.</span>{step}</li>)}
          </ol>
        </div>
      )}
      <div className="rounded-xl border border-line p-3">
        <p className={mono}>GitHub issue · edit before creating</p>
        {repos.length ? (
          <>
            <div className="mt-2 grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
              <select aria-label="Repository" value={repo} onChange={(event) => { setRepo(event.target.value); setSure(false); }} className={field}>
                {repos.map((one) => <option key={one} value={one}>{one}</option>)}
              </select>
              <input aria-label="Issue title" value={title} maxLength={120} onChange={(event) => { setTitle(event.target.value); setSure(false); }} className={field} />
            </div>
            <textarea aria-label="Issue text" value={body} rows={9} onChange={(event) => { setBody(event.target.value); setSure(false); }} className="mt-2 w-full rounded-xl border border-field bg-surface p-3 font-mono text-[12.5px] leading-relaxed outline-offset-2" />
            {made ? (
              <p role="status" className="mt-2 flex items-center gap-2 text-[14px] text-success"><Icon name="CircleCheck" />Issue created.<a href={made} target="_blank" rel="noreferrer" className="text-accent-text underline">View on GitHub</a></p>
            ) : (
              <div className="mt-2 rounded-xl border border-accent-edge bg-accent-subtle/60 p-3">
                <p className="text-[13px]"><strong>Will do:</strong> create one issue in {repo}, with exactly the title and text above. Nothing changes in Sentry.</p>
                <label className="mt-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />I read the issue and want to create it</label>
                <Btn className="mt-2" size="sm" icon="Send" loading={posting} disabled={!sure || !title.trim() || !body.trim() || !repo} onClick={post}>Create GitHub issue</Btn>
              </div>
            )}
            <Problem said={error?.said}>{error?.error}</Problem>
          </>
        ) : (
          <p className="mt-1.5 text-[13px] text-mute">Watch a repository on the Pull requests tab to turn this into a GitHub issue.</p>
        )}
      </div>
    </motion.div>
  );
}

function Detail({ issue, example, repos }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [working, startWork] = useTransition();
  const explain = () => startWork(async () => {
    setError("");
    pulse("think");
    const got = await call(() => explainDevError({ org: issue.org, id: issue.id }));
    if (got.error) { pulse("bad"); return setError(got.error); }
    pulse("rest");
    setResult(got);
  });
  const frames = result?.event?.frames ?? [];
  return (
    <div className="p-4">
      <p className="flex items-center gap-2 font-mono text-[12px] text-mute"><Dot tone={LEVEL[issue.level]} />{issue.kind} · {issue.project || issue.shortId} · last {ago(issue.lastSeen)} ago</p>
      <h3 className="mt-1 break-words text-[17px] font-semibold leading-snug">{issue.title}</h3>
      {issue.where && <p className="mt-1 truncate font-mono text-[12px] text-mute">{issue.where}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
        <div className="rounded-lg bg-raised/60 px-2.5 py-1.5"><span className={mono}>Events</span><p className="font-semibold tabular-nums">{issue.count.toLocaleString()}</p></div>
        <div className="rounded-lg bg-raised/60 px-2.5 py-1.5"><span className={mono}>People</span><p className="font-semibold tabular-nums">{issue.users.toLocaleString()}</p></div>
        <div className="rounded-lg bg-raised/60 px-2.5 py-1.5"><span className={mono}>First seen</span><p className="font-semibold">{ago(issue.firstSeen)} ago</p></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {example ? <span className="text-[13px] text-mute">This is example data. Add your Sentry key to explain your own errors.</span> : <Btn size="sm" icon="Sparkles" loading={working} onClick={explain}>{result ? "Explain again" : "Explain and draft an issue"}</Btn>}
        {issue.link && <Btn size="sm" variant="secondary" href={issue.link} target="_blank" rel="noreferrer" iconRight="ArrowRight">Open in Sentry</Btn>}
      </div>
      <Problem who="Sentry">{error}</Problem>
      {working && <div aria-hidden="true" className="mt-5 space-y-2">{[88, 70, 80, 55].map((w) => <div key={w} className="h-3 animate-pulse rounded bg-raised" style={{ width: `${w}%` }} />)}</div>}
      {frames.length > 0 && (
        <details className="mt-4 rounded-xl border border-line" open>
          <summary className="cursor-pointer px-3 py-2 text-[13px] text-mute">Stack, newest call first ({frames.length})</summary>
          <ol className="border-t border-line font-mono text-[12px]">
            {frames.map((frame, i) => (
              <li key={`${frame.file}${frame.line}${i}`} className={`flex gap-3 px-3 py-1.5 ${i === 0 ? "bg-error/5" : ""}`}>
                <span className="w-5 shrink-0 text-mute">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{frame.file}{frame.line ? `:${frame.line}` : ""}</span>
                {frame.fn && <span className="truncate text-mute">{frame.fn}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
      {result && <Explained key={`${issue.id}-${result.draft.title}`} result={result} repos={result.repos?.length ? result.repos : repos} />}
      {!result && !working && !error && !example && <p className="mt-8 text-center text-[13px] text-mute">Hushwork reads the newest event&apos;s stack (file, function and line only) and the commits made just before the error first appeared, then explains it. Nothing is posted.</p>}
    </div>
  );
}

export default function ErrorWatch({ keys, repos, setTab }) {
  const sentry = keys.find((key) => key.id === "sentry");
  const hasKey = Boolean(sentry?.last4);
  const { paused } = useMotionPause();
  const reduce = usePrefersReducedMotion();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [focus, setFocus] = useState(null);
  const [loading, startLoad] = useTransition();

  const load = useCallback(() => startLoad(async () => {
    setError("");
    const got = await call(() => listDevErrors());
    if (got.error) return setError(got.error);
    setData(got);
    if (got.issues.some((one) => LEVEL[one.level] === "bad")) pulse("alert");
  }), []);
  useEffect(() => { if (hasKey) load(); }, [hasKey, load]);

  const example = !hasKey;
  const issues = useMemo(() => (example ? EXAMPLE : data?.issues ?? []), [example, data]);
  const groups = useMemo(() => {
    const map = new Map();
    for (const issue of issues) {
      const group = map.get(issue.kind) ?? { kind: issue.kind, count: 0, users: 0, issues: [] };
      group.count += issue.count;
      group.users += issue.users;
      group.issues.push(issue);
      map.set(issue.kind, group);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [issues]);
  const current = issues.find((one) => one.id === selected) ?? null;
  const total = issues.reduce((sum, one) => sum + one.count, 0);
  const people = issues.reduce((sum, one) => sum + one.users, 0);
  const pick = useCallback((id) => setSelected((was) => (was === id ? was : id)), []);
  const shown = focus ? groups.filter((group) => group.kind === focus) : groups;

  return (
    <div className="space-y-4">
      <Panel className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-accent opacity-10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4">
          <div className="min-w-0">
            <p className={mono}>{example ? "Error watcher · example data" : `Sentry · unresolved · last 24 hours${data?.orgs?.length ? ` · ${data.orgs.map((org) => org.name).join(", ")}` : ""}`}</p>
            <h2 className="mt-1 text-[20px] font-semibold leading-snug tracking-tight">
              {example ? "See every error at a glance, grouped by kind" : issues.length ? `${groups.length} kind${groups.length === 1 ? "" : "s"} of error, ${total.toLocaleString()} events` : data ? "No unresolved errors in the last 24 hours" : "Reading Sentry…"}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {hasKey ? <Btn size="sm" variant="secondary" icon="RefreshCw" loading={loading} onClick={load}>Refresh</Btn> : <Btn size="sm" icon="Key" onClick={() => setTab("keys")}>Add your Sentry key</Btn>}
          </div>
        </div>
        {error && <div className="relative px-4"><Problem who="Sentry">{error}</Problem></div>}
        <div className="relative">
          <ErrorMap issues={issues} selected={selected} focusKind={focus} onSelect={pick} still={paused || reduce} label={`${issues.length} errors in ${groups.length} kinds. The list below has the same errors.`} />
          <div className="pointer-events-none absolute left-4 top-4 hidden w-44 space-y-2 md:block">
            <Metric label="Events · 24h" value={total.toLocaleString()} tone={total ? "bad" : "good"} />
            <Metric label="People hit" value={people.toLocaleString()} tone={people ? "warn" : "good"} />
            <Metric label="Kinds" value={groups.length} tone="accent" />
          </div>
          {example && <p className="absolute bottom-3 right-4 rounded-full border border-line bg-surface/90 px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-mute">Example · not your data</p>}
        </div>
        {groups.length > 1 && (
          <div className="relative flex flex-wrap gap-1.5 border-t border-line px-4 py-3">
            <button type="button" onClick={() => setFocus(null)} aria-pressed={!focus} className={`rounded-full border px-3 py-1 text-[13px] ${!focus ? "border-accent-edge bg-accent-subtle text-accent-text" : "border-line text-mute hover:text-ink"}`}>All kinds</button>
            {groups.map((group) => (
              <button key={group.kind} type="button" onClick={() => setFocus((was) => (was === group.kind ? null : group.kind))} aria-pressed={focus === group.kind} className={`rounded-full border px-3 py-1 font-mono text-[12px] ${focus === group.kind ? "border-accent-edge bg-accent-subtle text-accent-text" : "border-line text-mute hover:text-ink"}`}>
                {group.kind} <span className="opacity-70">{group.count.toLocaleString()}</span>
              </button>
            ))}
          </div>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel>
          <PanelHead title="Errors by kind" sub={example ? "Example list" : "Most events first"} />
          {issues.length === 0 ? (
            <p className="px-4 py-10 text-center text-[14px] text-mute">{loading ? "Reading Sentry…" : "Nothing to show. When Sentry sees a new error it will appear here."}</p>
          ) : (
            <ul className="max-h-[520px] overflow-y-auto">
              {shown.map((group) => (
                <li key={group.kind}>
                  <p className="sticky top-0 z-[1] flex items-center gap-2 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur"><span className={mono}>{group.kind}</span><span className="ml-auto font-mono text-[11px] text-mute">{group.issues.length} · {group.count.toLocaleString()} events</span></p>
                  <ul className="divide-y divide-line">
                    {group.issues.map((issue) => (
                      <li key={issue.id}>
                        <button type="button" onClick={() => pick(issue.id)} aria-current={selected === issue.id || undefined} className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] ${selected === issue.id ? "bg-accent-subtle" : "hover:bg-raised"}`}>
                          <Dot tone={LEVEL[issue.level]} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{issue.message || issue.title}</span>
                            <span className="block truncate font-mono text-[11.5px] text-mute">{issue.where}</span>
                          </span>
                          <span className="shrink-0 text-right font-mono text-[12px] tabular-nums text-mute">{issue.count.toLocaleString()}<span className="block text-[11px]">{ago(issue.lastSeen)}</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <AnimatePresence mode="wait">
            {current ? (
              <motion.div key={current.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                <Detail issue={current} example={example} repos={repos.map((one) => one.repo)} />
              </motion.div>
            ) : (
              <div className="px-6 py-14 text-center text-[14px] text-mute">
                <Icon name="CircleAlert" size={22} className="mx-auto text-accent-text" />
                <p className="mt-3">Pick an error on the map or in the list.</p>
                <p className="mt-1">Hushwork explains the likely cause, points at the recent commit most likely behind it, and drafts a GitHub issue you approve.</p>
                {!hasKey && <p className="mt-3"><button type="button" onClick={() => setTab("keys")} className="text-accent-text underline">Add a Sentry key</button> (scopes project:read and event:read). Hushwork only reads Sentry.</p>}
              </div>
            )}
          </AnimatePresence>
        </Panel>
      </div>
    </div>
  );
}
