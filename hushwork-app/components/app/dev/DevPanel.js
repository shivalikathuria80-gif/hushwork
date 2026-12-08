"use client";

import { useEffect, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Btn } from "../../ui";
import { Icon } from "../../icons";
import PluginTokens from "../PluginTokens";
import { addDevRepo, clearDevLog, draftPullNotes, draftRelease, listDevPulls, postPullReview, postRelease, removeDevRepo, removeServiceKey, saveServiceKey } from "@/lib/actions/dev";

// The developer panel (/app/dev), laid out like the developer tools people already know (GitHub, Linear, Vercel): a status strip, tabs along the top,
// dense lists with mono labels and status dots, and a detail pane. All in Hushwork's own colours. Phase 1: PR helper, release notes, keys. The later
// tools show what they will do and what they need, so the layout is final from day one.

const TABS = [
  { id: "overview", label: "Overview", icon: "FileBarChart" },
  { id: "pulls", label: "Pull requests", icon: "Branch" },
  { id: "releases", label: "Release notes", icon: "Tags" },
  { id: "standup", label: "Standup", icon: "Sunrise", phase: 2 },
  { id: "errors", label: "Errors", icon: "CircleAlert", phase: 3 },
  { id: "deploys", label: "Deploys", icon: "Zap", phase: 4 },
  { id: "keys", label: "API keys", icon: "Key" },
];
const SOON = {
  standup: { title: "Daily dev standup", body: "Every weekday morning: yesterday's commits, open pull requests and who they wait on, failing checks, and your Linear tasks due soon, in one short note. Emailing it to you waits for your Approve.", needs: "Your GitHub connection (done) and a Linear key in API keys." },
  errors: { title: "Error watcher", body: "Reads new errors from Sentry (and later Vercel logs), groups them by kind, explains the likely cause and points at the recent commit most likely behind it, then drafts a GitHub issue you approve.", needs: "A Sentry key in API keys." },
  deploys: { title: "Deploy watch", body: "After each Vercel deploy, opens your site's key pages and checks they load, flags a failed build or a broken page, and writes a changelog from the commits since the last deploy.", needs: "A Vercel key in API keys." },
};
const field = "h-10 w-full rounded-xl border border-field bg-surface px-3 text-[14px] outline-offset-2";
const mono = "font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-mute";
const ago = (value) => {
  const ms = Date.now() - Date.parse(value ?? "");
  if (!Number.isFinite(ms)) return "";
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
};
const RISK = { low: "bg-success", medium: "bg-warning", high: "bg-error" };

async function call(run) {
  try {
    return await run();
  } catch (problem) {
    unstable_rethrow(problem);
    return { error: "Could not reach Hushwork. Check your connection and try again." };
  }
}

function Dot({ tone = "mute", pulse = false }) {
  const color = { good: "bg-success", warn: "bg-warning", bad: "bg-error", mute: "bg-mute/50", accent: "bg-accent" }[tone];
  return (
    <span aria-hidden="true" className="relative inline-flex h-2 w-2 shrink-0">
      {pulse && <span className={`absolute inset-0 animate-ping rounded-full opacity-60 ${color}`} />}
      <span className={`relative h-2 w-2 rounded-full ${color}`} />
    </span>
  );
}

function Problem({ children, said }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 flex gap-2 rounded-xl border border-error/30 bg-error/5 px-3 py-2 text-sm text-ink">
      <Icon name="CircleAlert" className="mt-0.5 shrink-0 text-error" />
      <span>{children}{said ? <span className="mt-1 block text-mute">GitHub said: &ldquo;{said}&rdquo;</span> : null}</span>
    </p>
  );
}

function Panel({ className = "", children }) {
  return <section className={`rounded-2xl border border-line bg-surface ${className}`}>{children}</section>;
}

function PanelHead({ title, right, sub }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {sub && <p className="text-[13px] text-mute">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

function StatusStrip({ github, aiOn, repos, week, keys }) {
  const ghTone = github === "connected" ? "good" : github === "missing" ? "warn" : "bad";
  const ghText = { connected: "Connected via Composio", missing: "Not connected", off: "Composio is off on this server", unknown: "Could not check" }[github];
  const cells = [
    { label: "GitHub", value: ghText, tone: ghTone, href: github === "connected" ? null : "/app/connections" },
    { label: "Repositories", value: `${repos.length} watched`, tone: repos.length ? "good" : "mute" },
    { label: "AI drafts", value: aiOn ? "On · Groq" : "Off", tone: aiOn ? "good" : "bad" },
    { label: "Posted · 7 days", value: String(week), tone: week ? "accent" : "mute" },
    { label: "Service keys", value: `${keys.filter((key) => key.last4).length} of ${keys.length}`, tone: keys.some((key) => key.last4) ? "good" : "mute" },
  ];
  return (
    <div className="mt-8 grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-surface sm:grid-cols-3 lg:grid-cols-5">
      {cells.map((cell, index) => (
        <div key={cell.label} className={`flex flex-col gap-1 px-4 py-3 ${index ? "border-l border-line" : ""} max-lg:[&:nth-child(n+4)]:border-t max-sm:[&:nth-child(n+3)]:border-t`}>
          <span className={mono}>{cell.label}</span>
          <span className="flex items-center gap-2 text-[14px] font-medium">
            <Dot tone={cell.tone} pulse={cell.tone === "good" && index === 0} />
            {cell.href ? <a href={cell.href} className="underline decoration-line underline-offset-4 hover:decoration-ink">{cell.value}</a> : cell.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function Tabs({ tab, setTab, counts }) {
  return (
    <div role="tablist" aria-label="Developer tools" className="mt-6 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map((one) => {
        const active = tab === one.id;
        return (
          <button
            key={one.id} type="button" role="tab" aria-selected={active} aria-controls={`dev-${one.id}`} id={`dev-tab-${one.id}`} onClick={() => setTab(one.id)}
            className={`relative flex h-11 shrink-0 items-center gap-2 px-3 text-[14px] transition-colors duration-120 ${active ? "font-medium text-ink" : "text-mute hover:text-ink"}`}
          >
            <Icon name={one.icon} size={15} />{one.label}
            {one.phase && <span className="rounded-md border border-line px-1.5 font-mono text-[10px] uppercase text-mute">Soon</span>}
            {counts[one.id] ? <span className="rounded-md bg-raised px-1.5 font-mono text-[11px] text-mute">{counts[one.id]}</span> : null}
            {active && <motion.span layoutId="dev-tab-line" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          </button>
        );
      })}
    </div>
  );
}

// ---- Overview ---------------------------------------------------------------------------------------------------------------------------------------------------

function Overview({ log, setTab, github, repos, setup }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const steps = [
    { done: !setup, text: "Run supabase/dev-panel.sql in Supabase (one time)", tab: null },
    { done: github === "connected", text: "Connect GitHub on the Connections page", href: "/app/connections" },
    { done: repos.length > 0, text: "Add a repository to watch", tab: "pulls" },
    { done: log.length > 0, text: "Draft and post your first review notes", tab: "pulls" },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
      <Panel>
        <PanelHead title="Getting started" sub={`${steps.filter((one) => one.done).length} of ${steps.length} done`} />
        <ol className="divide-y divide-line">
          {steps.map((step) => (
            <li key={step.text} className="flex items-center gap-3 px-4 py-3 text-[14px]">
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${step.done ? "border-success bg-success text-bg" : "border-field"}`}>{step.done && <Icon name="Check" size={12} weight="bold" />}</span>
              <span className={step.done ? "text-mute line-through decoration-line" : ""}>{step.text}</span>
              {!step.done && step.tab && <button type="button" onClick={() => setTab(step.tab)} className="ml-auto text-[13px] text-accent-text hover:underline">Open</button>}
              {!step.done && step.href && <a href={step.href} className="ml-auto text-[13px] text-accent-text hover:underline">Open</a>}
            </li>
          ))}
        </ol>
        <div className="border-t border-line px-4 py-3">
          <p className={mono}>Coming next</p>
          <ul className="mt-2 space-y-1.5 text-[13px] text-mute">
            {TABS.filter((one) => one.phase).map((one) => (
              <li key={one.id} className="flex items-center gap-2"><Icon name={one.icon} size={14} /> Phase {one.phase}: {SOON[one.id].title}</li>
            ))}
          </ul>
        </div>
      </Panel>
      <Panel>
        <PanelHead
          title="Activity"
          sub="Everything the panel posted to GitHub for you"
          right={log.length ? <Btn variant="ghost" size="sm" loading={pending} onClick={() => start(async () => { const result = await call(() => clearDevLog()); setError(result.error ?? ""); router.refresh(); })}>Clear</Btn> : null}
        />
        <Problem>{error}</Problem>
        {log.length ? (
          <ul className="divide-y divide-line">
            {log.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-4 py-2.5 text-[14px]">
                <Icon name={row.kind === "review" ? "MessageSquareText" : "Tags"} size={15} className="shrink-0 text-mute" />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-mono text-[12px] text-mute">{row.repo} {row.ref}</span> <span>{row.kind === "review" ? "Review notes posted" : "Draft release created"}{row.title ? `: ${row.title}` : ""}</span>
                </span>
                <span className="font-mono text-[12px] text-mute">{ago(row.at)}</span>
                {row.url && <a href={row.url} target="_blank" rel="noreferrer" className="text-[13px] text-accent-text hover:underline">View</a>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-10 text-center text-[14px] text-mute">Nothing posted yet. Drafts you post show up here, with a link to GitHub.</p>
        )}
      </Panel>
    </div>
  );
}

// ---- Repositories bar (shared by Pull requests and Release notes) -----------------------------------------------------------------------------------------------

function RepoBar({ repos, repo, setRepo }) {
  const router = useRouter();
  const [adding, setAdding] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const add = () => start(async () => {
    const result = await call(() => addDevRepo({ repo: adding }));
    if (result.error) return setError(result.error);
    setError("");
    setAdding("");
    setRepo(result.repo);
    router.refresh();
  });
  const remove = (id) => start(async () => {
    const result = await call(() => removeDevRepo({ id }));
    setError(result.error ?? "");
    router.refresh();
  });
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        {repos.map((one) => (
          <span key={one.id} className={`group inline-flex h-9 items-center gap-1 rounded-xl border pl-3 pr-1 font-mono text-[13px] transition-colors ${repo === one.repo ? "border-accent-edge bg-accent-subtle text-ink" : "border-line bg-surface text-mute hover:text-ink"}`}>
            <button type="button" onClick={() => setRepo(one.repo)} aria-pressed={repo === one.repo} className="flex items-center gap-1.5"><Icon name="Branch" size={14} />{one.repo}</button>
            <button type="button" onClick={() => remove(one.id)} aria-label={`Stop watching ${one.repo}`} className="grid h-7 w-7 place-items-center rounded-lg text-mute opacity-60 hover:bg-raised hover:opacity-100"><Icon name="X" size={12} /></button>
          </span>
        ))}
        <form onSubmit={(event) => { event.preventDefault(); add(); }} className="flex items-center gap-2">
          <label htmlFor="dev-add-repo" className="sr-only">Repository to watch, as owner/name</label>
          <input id="dev-add-repo" value={adding} onChange={(event) => setAdding(event.target.value)} placeholder="owner/name" className={`${field} h-9! w-44 font-mono`} autoComplete="off" spellCheck={false} />
          <Btn type="submit" variant="secondary" size="sm" icon="Plus" loading={pending} disabled={!adding.trim()}>Watch</Btn>
        </form>
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}

// ---- Pull requests ----------------------------------------------------------------------------------------------------------------------------------------------

function PullDetail({ repo, pull, onPosted }) {
  const [draft, setDraft] = useState(null);
  const [review, setReview] = useState("");
  const [error, setError] = useState(null);
  const [posted, setPosted] = useState("");
  const [drafting, startDraft] = useTransition();
  const [posting, startPost] = useTransition();
  const [sure, setSure] = useState(false);

  const make = () => startDraft(async () => {
    setError(null);
    setPosted("");
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("hw:pulse", { detail: { kind: "think" } }));
    const result = await call(() => draftPullNotes({ repo, number: pull.number }));
    if (result.error) {
      setError(result);
      window.dispatchEvent(new CustomEvent("hw:pulse", { detail: { kind: "bad" } }));
      return;
    }
    setDraft(result);
    setReview(result.notes.review);
    setSure(false);
    window.dispatchEvent(new CustomEvent("hw:pulse", { detail: { kind: "rest" } }));
  });
  const post = () => startPost(async () => {
    setError(null);
    const result = await call(() => postPullReview({ repo, number: pull.number, body: review, title: pull.title }));
    if (result.error) return setError(result);
    setPosted(result.url || pull.url || "posted");
    setSure(false);
    window.dispatchEvent(new CustomEvent("hw:pulse", { detail: { kind: "good" } }));
    onPosted?.();
  });

  return (
    <div className="p-4">
      <p className="font-mono text-[12px] text-mute">{repo} #{pull.number} · {pull.head ? `${pull.head} → ${pull.base}` : `by ${pull.author}`}</p>
      <h3 className="mt-1 text-[17px] font-semibold leading-snug">{pull.title}</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn size="sm" icon="Sparkles" loading={drafting} onClick={make}>{draft ? "Draft again" : "Summarize and draft review"}</Btn>
        {pull.url && <Btn size="sm" variant="secondary" href={pull.url} target="_blank" rel="noreferrer" iconRight="ArrowRight">Open on GitHub</Btn>}
      </div>
      <Problem said={error?.said}>{error?.error}</Problem>

      <AnimatePresence mode="wait">
        {draft && (
          <motion.div key={draft.pull.number + draft.notes.summary.length} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="mt-5 space-y-4">
            <div>
              <p className={mono}>Summary</p>
              <p className="mt-1.5 text-[14px] leading-relaxed">{draft.notes.summary}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-raised/50 px-3 py-2 text-[13px]">
              <span className="flex items-center gap-2 font-medium"><span className={`h-2 w-2 rounded-full ${RISK[draft.notes.risk]}`} />Risk: {draft.notes.risk}</span>
              <span className="text-mute">{draft.notes.riskWhy}</span>
              <span className="ml-auto font-mono text-[12px] text-mute">
                {draft.files.length} files{draft.pull.additions !== null ? <> · <span className="text-success">+{draft.pull.additions}</span> <span className="text-error">−{draft.pull.deletions}</span></> : null}
              </span>
            </div>
            {draft.notes.checks.length > 0 && (
              <div>
                <p className={mono}>Worth checking</p>
                <ul className="mt-1.5 space-y-1 text-[14px]">
                  {draft.notes.checks.map((check) => <li key={check} className="flex gap-2"><Icon name="ListChecks" size={15} className="mt-0.5 shrink-0 text-accent-text" />{check}</li>)}
                </ul>
              </div>
            )}
            <details className="rounded-xl border border-line">
              <summary className="cursor-pointer px-3 py-2 text-[13px] text-mute">Files changed ({draft.files.length})</summary>
              <ul className="max-h-48 overflow-y-auto border-t border-line font-mono text-[12px]">
                {draft.files.map((file) => (
                  <li key={file.name} className="flex gap-3 px-3 py-1.5"><span className="min-w-0 flex-1 truncate">{file.name}</span><span className="text-success">+{file.additions}</span><span className="text-error">−{file.deletions}</span></li>
                ))}
              </ul>
            </details>
            <div>
              <label htmlFor="dev-review" className={mono}>Review notes · edit before posting</label>
              <textarea id="dev-review" value={review} onChange={(event) => { setReview(event.target.value); setSure(false); }} rows={9} className="mt-1.5 w-full rounded-xl border border-field bg-surface p-3 font-mono text-[13px] leading-relaxed outline-offset-2" />
              {posted ? (
                <p role="status" className="mt-2 flex items-center gap-2 text-[14px] text-success"><Icon name="CircleCheck" />Posted as a comment review.{posted.startsWith("https://") && <a href={posted} target="_blank" rel="noreferrer" className="text-accent-text underline">View on GitHub</a>}</p>
              ) : (
                <div className="mt-2 rounded-xl border border-accent-edge bg-accent-subtle/60 p-3">
                  <p className="text-[13px]"><strong>Will do:</strong> post the notes above, exactly as written, as a comment review on {repo} #{pull.number}. It never approves or blocks the pull request.</p>
                  <label className="mt-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />I read the notes and want to post them</label>
                  <Btn className="mt-2" size="sm" icon="Send" loading={posting} disabled={!sure || !review.trim()} onClick={post}>Post to GitHub</Btn>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!draft && !drafting && !error && <p className="mt-8 text-center text-[13px] text-mute">Hushwork reads the description and the changed files, then drafts a summary, the risk, what to test and review notes. Nothing is posted.</p>}
      {drafting && <div aria-hidden="true" className="mt-5 space-y-2">{[90, 75, 82, 60].map((w) => <div key={w} className="animate-pulse h-3 rounded bg-raised" style={{ width: `${w}%` }} />)}</div>}
    </div>
  );
}

function PullRequests({ repos, setup, github, repo, setRepo }) {
  const router = useRouter();
  const [pulls, setPulls] = useState(null);
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState(null);
  const [loading, start] = useTransition();
  const load = (name) => start(async () => {
    setError(null);
    setPicked(null);
    const result = await call(() => listDevPulls({ repo: name }));
    if (result.error) { setPulls([]); return setError(result); }
    setPulls(result.pulls);
  });
  useEffect(() => { if (repo && !setup) load(repo); }, [repo, setup]);

  if (setup) return <SetupNote />;
  return (
    <div>
      <RepoBar repos={repos} repo={repo} setRepo={setRepo} />
      {github === "missing" && <Problem>GitHub is not connected yet. Open <a href="/app/connections" className="underline">Connections</a> and press Connect for GitHub.</Problem>}
      {!repos.length ? (
        <Panel className="px-4 py-12 text-center">
          <Icon name="Branch" size={22} className="mx-auto text-mute" />
          <p className="mt-2 font-medium">Watch your first repository</p>
          <p className="mt-1 text-[14px] text-mute">Type it as owner/name above, like acme/website. Its open pull requests show up here.</p>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <Panel className="overflow-hidden">
            <PanelHead title="Open pull requests" sub={repo} right={<Btn variant="ghost" size="sm" icon="RefreshCw" loading={loading} onClick={() => load(repo)}>Refresh</Btn>} />
            <Problem said={error?.said}>{error?.error}</Problem>
            {loading && !pulls ? <div className="space-y-2 p-4">{[1, 2, 3].map((n) => <div key={n} className="animate-pulse h-10 rounded-lg bg-raised" />)}</div> : null}
            {pulls && !pulls.length && !error && <p className="px-4 py-10 text-center text-[14px] text-mute">No open pull requests in {repo}.</p>}
            <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
              {(pulls ?? []).map((pull) => (
                <li key={pull.number}>
                  <button type="button" onClick={() => setPicked(pull)} aria-current={picked?.number === pull.number || undefined} className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-120 ${picked?.number === pull.number ? "bg-accent-subtle" : "hover:bg-raised"}`}>
                    <span className="mt-1.5"><Dot tone={pull.draft ? "mute" : "good"} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{pull.title}</span>
                      <span className="mt-0.5 block font-mono text-[12px] text-mute">#{pull.number} · {pull.author || "someone"} · updated {ago(pull.updatedAt)} ago{pull.draft ? " · draft" : ""}</span>
                    </span>
                    <Icon name="ArrowRight" size={14} className="mt-1.5 text-mute" />
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel className="min-h-[320px]">
            {picked ? <PullDetail key={`${repo}#${picked.number}`} repo={repo} pull={picked} onPosted={() => router.refresh()} /> : (
              <div className="grid h-full place-items-center px-6 py-16 text-center">
                <div>
                  <Icon name="MessageSquareText" size={22} className="mx-auto text-mute" />
                  <p className="mt-2 font-medium">Pick a pull request</p>
                  <p className="mt-1 text-[14px] text-mute">Its summary and draft review notes appear here.</p>
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

// ---- Release notes ----------------------------------------------------------------------------------------------------------------------------------------------

function Releases({ repos, setup, repo, setRepo }) {
  const router = useRouter();
  const [days, setDays] = useState(7);
  const [draft, setDraft] = useState(null);
  const [notes, setNotes] = useState("");
  const [tag, setTag] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState(null);
  const [made, setMade] = useState("");
  const [sure, setSure] = useState(false);
  const [drafting, startDraft] = useTransition();
  const [posting, startPost] = useTransition();
  if (setup) return <SetupNote />;
  const write = () => startDraft(async () => {
    setError(null);
    setMade("");
    const result = await call(() => draftRelease({ repo, days }));
    if (result.error) return setError(result);
    setDraft(result);
    setNotes(result.notes);
    setName(result.title);
    setSure(false);
  });
  const post = () => startPost(async () => {
    setError(null);
    const result = await call(() => postRelease({ repo, tag, name, body: notes }));
    if (result.error) return setError(result);
    setMade(result.url || "made");
    setSure(false);
    router.refresh();
  });
  return (
    <div>
      <RepoBar repos={repos} repo={repo} setRepo={setRepo} />
      <Panel>
        <PanelHead
          title="Release notes"
          sub={repo ? `From pull requests merged into ${repo}` : "Watch a repository first"}
          right={repo ? (
            <div className="flex items-center gap-2">
              <label htmlFor="dev-days" className="sr-only">Merged in the last</label>
              <select id="dev-days" value={days} onChange={(event) => setDays(Number(event.target.value))} className={`${field} h-9! w-auto`}>
                {[1, 3, 7, 14, 30].map((n) => <option key={n} value={n}>Last {n} day{n === 1 ? "" : "s"}</option>)}
              </select>
              <Btn size="sm" icon="Sparkles" loading={drafting} onClick={write}>Draft notes</Btn>
            </div>
          ) : null}
        />
        <div className="p-4">
          <Problem said={error?.said}>{error?.error}</Problem>
          {!draft && !drafting && <p className="py-8 text-center text-[14px] text-mute">Pick a time span and press Draft notes. Hushwork reads the merged pull requests and writes notes your users understand.</p>}
          {drafting && <div aria-hidden="true" className="space-y-2">{[70, 90, 80, 65, 85].map((w) => <div key={w} className="animate-pulse h-3 rounded bg-raised" style={{ width: `${w}%` }} />)}</div>}
          {draft && (
            <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
              <div>
                <label htmlFor="dev-notes" className={mono}>Notes · edit before posting</label>
                <textarea id="dev-notes" value={notes} onChange={(event) => { setNotes(event.target.value); setSure(false); }} rows={14} className="mt-1.5 w-full rounded-xl border border-field bg-surface p-3 font-mono text-[13px] leading-relaxed outline-offset-2" />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Btn size="sm" variant="secondary" icon="Copy" onClick={() => navigator.clipboard?.writeText(notes)}>Copy</Btn>
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <p className={mono}>Included ({draft.pulls.length})</p>
                  <ul className="mt-1.5 max-h-48 space-y-1 overflow-y-auto text-[13px]">
                    {draft.pulls.map((pull) => <li key={pull.number} className="truncate"><span className="font-mono text-mute">#{pull.number}</span> {pull.title}</li>)}
                  </ul>
                </div>
                <div className="rounded-xl border border-accent-edge bg-accent-subtle/60 p-3">
                  <label htmlFor="dev-tag" className={mono}>Tag</label>
                  <input id="dev-tag" value={tag} onChange={(event) => { setTag(event.target.value); setSure(false); }} placeholder="v1.4.0" className={`${field} mt-1 font-mono`} />
                  <label htmlFor="dev-rname" className={`${mono} mt-2 block`}>Title</label>
                  <input id="dev-rname" value={name} onChange={(event) => { setName(event.target.value); setSure(false); }} className={`${field} mt-1`} />
                  {made ? (
                    <p role="status" className="mt-2 text-[13px] text-success">Draft release created.{made.startsWith("https://") && <> <a href={made} target="_blank" rel="noreferrer" className="text-accent-text underline">Open it on GitHub</a> to publish.</>}</p>
                  ) : (
                    <>
                      <p className="mt-2 text-[13px]"><strong>Will do:</strong> create a DRAFT release {tag || "(tag)"} on {repo} with the notes as written. Nobody sees it until you publish it on GitHub.</p>
                      <label className="mt-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />I read the notes</label>
                      <Btn className="mt-2 w-full" size="sm" icon="Send" loading={posting} disabled={!sure || !tag.trim() || !notes.trim()} onClick={post}>Create draft release</Btn>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

// ---- Coming next, keys ------------------------------------------------------------------------------------------------------------------------------------------

function Soon({ id, keys, setTab }) {
  const soon = SOON[id];
  const phase = TABS.find((one) => one.id === id).phase;
  const key = keys.find((one) => one.phase === phase);
  return (
    <Panel className="relative overflow-hidden p-6">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-accent opacity-15 blur-3xl" />
      <p className={mono}>Phase {phase} · coming next</p>
      <h2 className="mt-2 text-[22px] font-semibold tracking-tight">{soon.title}</h2>
      <p className="mt-2 max-w-[62ch] text-[15px] text-mute">{soon.body}</p>
      <p className="mt-4 flex items-center gap-2 text-[14px]"><Icon name="Key" size={15} className="text-accent-text" />Needs: {soon.needs}</p>
      {key && <p className="mt-1 flex items-center gap-2 text-[14px]"><Dot tone={key.last4 ? "good" : "mute"} />{key.last4 ? `${key.name} key saved (ends in ${key.last4})` : `No ${key.name} key yet`} <button type="button" onClick={() => setTab("keys")} className="text-accent-text hover:underline">API keys</button></p>}
    </Panel>
  );
}

function ServiceKey({ entry }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const result = await call(() => saveServiceKey({ service: entry.id, key: value }));
    if (result.error) return setError(result.error);
    setError("");
    setValue("");
    setOpen(false);
    router.refresh();
  });
  const remove = () => start(async () => {
    const result = await call(() => removeServiceKey({ service: entry.id }));
    setError(result.error ?? "");
    router.refresh();
  });
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-raised"><Icon name={entry.icon} size={15} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium">{entry.name} <span className="ml-1 rounded-md border border-line px-1.5 font-mono text-[10px] uppercase text-mute">Phase {entry.phase}</span></span>
          <span className="block font-mono text-[12px] text-mute">{entry.last4 ? `••••••••${entry.last4} · saved ${ago(entry.savedAt)} ago` : "not set"}</span>
        </span>
        {entry.last4 && <Btn variant="ghost" size="sm" icon="Trash" loading={pending && !open} onClick={remove}>Remove</Btn>}
        <Btn variant="secondary" size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>{entry.last4 ? "Replace" : "Add key"}</Btn>
      </div>
      {open && (
        <form onSubmit={(event) => { event.preventDefault(); save(); }} className="mt-3 rounded-xl border border-line bg-raised/40 p-3">
          <p className="text-[13px] text-mute">{entry.help} <a href={entry.makeUrl} target="_blank" rel="noreferrer" className="text-accent-text underline">Make one</a></p>
          <label htmlFor={`key-${entry.id}`} className="sr-only">{entry.name} key</label>
          <div className="mt-2 flex gap-2">
            <input id={`key-${entry.id}`} type="password" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} placeholder="Paste the key" className={`${field} font-mono`} />
            <Btn type="submit" size="sm" loading={pending} disabled={!value.trim()}>Save</Btn>
          </div>
          <p className="mt-2 text-[12px] text-mute">Scrambled on the server before it is saved. Only the last 4 characters are ever shown again.</p>
        </form>
      )}
      {error && <Problem>{error}</Problem>}
    </li>
  );
}

function Keys({ keys, tokens, endpoint, setup }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel>
        <PanelHead title="Hushwork keys" sub="Let Claude, another chatbot or your own scripts use Hushwork (MCP endpoint)" />
        <div className="p-4">
          {tokens ? <PluginTokens tokens={tokens} endpoint={endpoint} /> : <p className="text-[14px] text-mute">Hushwork keys need supabase/api-tokens.sql to be run in Supabase.</p>}
        </div>
      </Panel>
      <Panel>
        <PanelHead title="Service keys" sub="Your own keys for the tools in the next phases. GitHub uses your Composio connection instead." />
        {setup ? <div className="p-4"><SetupNote inline /></div> : <ul className="divide-y divide-line">{keys.map((entry) => <ServiceKey key={entry.id} entry={entry} />)}</ul>}
      </Panel>
    </div>
  );
}

function SetupNote({ inline = false }) {
  const body = <p className="text-[14px]"><strong>One setup step first.</strong> Open <code className="rounded bg-raised px-1.5 py-0.5 text-[13px]">supabase/dev-panel.sql</code> and run it in Supabase (Dashboard, SQL Editor, New query, paste, Run). Then reload this page.</p>;
  return inline ? body : <Panel className="p-5">{body}</Panel>;
}

export default function DevPanel({ setup, github, aiOn, endpoint, repos, keys, log, tokens, week = 0 }) {
  const [tab, setTabState] = useState("overview");
  const [repo, setRepo] = useState(repos[0]?.repo ?? "");
  useEffect(() => {
    const fromHash = window.location.hash.replace("#", "");
    if (TABS.some((one) => one.id === fromHash)) setTabState(fromHash); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  useEffect(() => { if (!repos.some((one) => one.repo === repo)) setRepo(repos[0]?.repo ?? ""); }, [repos, repo]); // eslint-disable-line react-hooks/set-state-in-effect
  const setTab = (id) => {
    setTabState(id);
    window.history.replaceState(null, "", `#${id}`);
  };
  return (
    <div>
      <StatusStrip github={github} aiOn={aiOn} repos={repos} week={week} keys={keys} />
      <Tabs tab={tab} setTab={setTab} counts={{ overview: log.length || 0, pulls: repos.length || 0 }} />
      <div role="tabpanel" id={`dev-${tab}`} aria-labelledby={`dev-tab-${tab}`} className="mt-5">
        {tab === "overview" && <Overview log={log} setTab={setTab} github={github} repos={repos} setup={setup} />}
        {tab === "pulls" && <PullRequests repos={repos} setup={setup} github={github} repo={repo} setRepo={setRepo} />}
        {tab === "releases" && <Releases repos={repos} setup={setup} repo={repo} setRepo={setRepo} />}
        {SOON[tab] && <Soon id={tab} keys={keys} setTab={setTab} />}
        {tab === "keys" && <Keys keys={keys} tokens={tokens} endpoint={endpoint} setup={setup} />}
      </div>
    </div>
  );
}
