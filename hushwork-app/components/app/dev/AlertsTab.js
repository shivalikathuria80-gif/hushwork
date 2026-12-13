"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Btn } from "../../ui";
import { Icon } from "../../icons";
import { useMotionPause } from "../../MotionProvider";
import { usePrefersReducedMotion } from "../../usePrefersReducedMotion";
import { listDeployProjects, saveAlerts } from "@/lib/actions/dev";
import AlertRadar from "./AlertRadar";
import { Dot, Panel, PanelHead, Problem, ago, call, field, mono } from "./bits";

// The Alerts tab: watch alerts keep an eye on Sentry and Vercel while the panel is closed (every 5 minutes, lib/dev/alerts-run.js) and tell the
// person themself by push notification and/or email when something NEW goes wrong. The radar shows the alerts of the past week.

const KIND = { error_new: ["bad", "New error"], error_spike: ["warn", "Error spike"], build_failed: ["bad", "Build failed"], page_down: ["warn", "Page down"] };

function Toggle({ checked, onChange, children, disabled = false, hint }) {
  return (
    <label className={`flex items-start gap-3 py-2 text-[14px] ${disabled ? "opacity-50" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--accent)]" />
      <span>{children}{hint && <span className="block text-[12.5px] text-mute">{hint}</span>}</span>
    </label>
  );
}

export default function AlertsTab({ alerts, keys, setTab }) {
  const router = useRouter();
  const { paused } = useMotionPause();
  const reduce = usePrefersReducedMotion();
  const saved = alerts.settings;
  const sentryKey = keys.some((key) => key.id === "sentry" && key.last4);
  const vercelKey = keys.some((key) => key.id === "vercel" && key.last4);
  const [form, setForm] = useState(() => ({
    enabled: saved?.enabled ?? false, sentry: saved?.sentry ?? sentryKey, vercel: saved?.vercel ?? vercelKey,
    projectId: saved?.projectId ?? "", teamId: saved?.teamId ?? "", projectName: saved?.projectName ?? "", paths: saved?.paths ?? "/",
    push: saved?.push ?? true, email: saved?.email ?? false,
  }));
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [ping, setPing] = useState(0);
  const [saving, startSave] = useTransition();
  const set = (part) => { setForm((was) => ({ ...was, ...part })); setDone(""); };

  useEffect(() => {
    if (!vercelKey) return;
    call(() => listDeployProjects()).then((got) => {
      if (!got.projects) return;
      setProjects(got.projects);
      setForm((was) => (was.projectId || !got.projects[0] ? was : { ...was, projectId: got.projects[0].id, teamId: got.projects[0].teamId, projectName: got.projects[0].name }));
    });
  }, [vercelKey]);

  const save = () => startSave(async () => {
    setError("");
    const result = await call(() => saveAlerts(form));
    if (result.error) return setError(result.error);
    setDone(form.enabled ? "Saved. The first look happens within a few minutes; it only takes note, so you will only hear about what goes wrong after that." : "Saved. Watch alerts are off.");
    setPing((n) => n + 1);
    router.refresh();
  });
  const open = useCallback((alert) => { if (alert.link) window.open(alert.link, "_blank", "noopener"); else setTab(alert.tab === "deploys" ? "deploys" : "errors"); }, [setTab]);

  if (alerts.setup) {
    return <Panel className="p-5"><p className="text-[14px]"><strong>One small setup step first.</strong> Open <code className="rounded bg-raised px-1.5 py-0.5 text-[13px]">supabase/dev-alerts.sql</code> (one small table) and run it in Supabase. Then reload this page.</p></Panel>;
  }
  const on = saved?.enabled === true;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="space-y-4">
        <Panel className="relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-accent opacity-10 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4">
            <div>
              <p className={mono}>Watch alerts · {on ? "on, every 5 minutes" : "off"}</p>
              <h2 className="mt-1 text-[20px] font-semibold leading-snug tracking-tight">{on ? (alerts.recent.length ? `Last alert ${ago(alerts.recent[0].at)} ago` : "All quiet so far") : "Hear about trouble while the panel is closed"}</h2>
            </div>
            <span className="flex items-center gap-2 text-[13px] text-mute"><Dot tone={on ? "good" : "mute"} pulse={on} />{on ? "Watching" : "Not watching"}</span>
          </div>
          <AlertRadar alerts={alerts.recent} on={on} ping={ping} still={paused || reduce} onOpen={open} />
        </Panel>
        <Panel>
          <PanelHead title="Recent alerts" sub="Only what went wrong after the first look" />
          {alerts.recent.length ? (
            <ul className="divide-y divide-line">
              {alerts.recent.map((alert, i) => {
                const [tone, label] = KIND[alert.kind] ?? ["mute", "Alert"];
                return (
                  <li key={`${alert.at}${i}`} className="flex items-center gap-3 px-4 py-2.5 text-[14px]">
                    <Dot tone={tone} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{alert.title}</span>
                      <span className="block truncate text-[12.5px] text-mute">{alert.text}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11.5px] text-mute">{label} · {ago(alert.at)}</span>
                    {alert.link && <a href={alert.link} target="_blank" rel="noreferrer" className="text-[13px] text-accent-text hover:underline">Open</a>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-8 text-center text-[14px] text-mute">No alerts yet. When a new kind of error shows up, an error spikes, a build fails or a page stops loading after a deploy, it lands here and on your phone or inbox.</p>
          )}
        </Panel>
      </div>
      <Panel>
        <PanelHead title="What to watch" />
        <div className="p-4">
          <Toggle checked={form.enabled} onChange={(value) => set({ enabled: value })} hint="Every 5 minutes, even when this page is closed. Hushwork only reads Sentry and Vercel.">Watch while I&apos;m away</Toggle>
          <div className="mt-2 border-t border-line pt-2">
            <p className={mono}>Sources</p>
            <Toggle checked={form.sentry} disabled={!sentryKey} onChange={(value) => set({ sentry: value })} hint={sentryKey ? "A new kind of error, or an error that at least doubles." : <button type="button" onClick={() => setTab("keys")} className="text-accent-text underline">Add a Sentry key first</button>}>Sentry errors</Toggle>
            <Toggle checked={form.vercel} disabled={!vercelKey} onChange={(value) => set({ vercel: value })} hint={vercelKey ? "A failed build, or pages that stop loading after a production deploy." : <button type="button" onClick={() => setTab("keys")} className="text-accent-text underline">Add a Vercel key first</button>}>Vercel deploys</Toggle>
            {vercelKey && form.vercel && (
              <div className="mb-2 ml-7 space-y-2">
                <select aria-label="Project to watch" value={form.projectId} onChange={(event) => { const project = projects.find((one) => one.id === event.target.value); set({ projectId: event.target.value, teamId: project?.teamId ?? "", projectName: project?.name ?? "" }); }} className={field}>
                  {!projects.length && <option value={form.projectId}>{form.projectName || "Loading projects…"}</option>}
                  {projects.map((one) => <option key={one.id} value={one.id}>{one.name} · {one.team}</option>)}
                </select>
                <input aria-label="Pages to check" value={form.paths} onChange={(event) => set({ paths: event.target.value })} placeholder="/ /pricing" className={`${field} font-mono`} />
              </div>
            )}
          </div>
          <div className="mt-2 border-t border-line pt-2">
            <p className={mono}>Tell me by</p>
            <Toggle checked={form.push} onChange={(value) => set({ push: value })} hint={alerts.browsers ? `${alerts.browsers} browser${alerts.browsers === 1 ? "" : "s"} ready for notifications.` : <>No browser is set up yet. <a href="/app/settings" className="text-accent-text underline">Turn on notifications in Settings</a>.</>}>Push notification</Toggle>
            <Toggle checked={form.email} onChange={(value) => set({ email: value })} hint="To your own address only, through Gmail (send) on Connections.">Email to me</Toggle>
          </div>
          <Btn className="mt-3" size="sm" icon="Bell" loading={saving} onClick={save}>Save</Btn>
          <Problem>{error}</Problem>
          {done && <p role="status" className="mt-3 flex gap-2 text-[13px] text-success"><Icon name="CircleCheck" className="mt-0.5 shrink-0" />{done}</p>}
        </div>
      </Panel>
    </div>
  );
}
