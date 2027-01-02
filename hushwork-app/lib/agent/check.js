import "server-only";
import { getAiKey } from "@/lib/ai/key";
import { loadMemory } from "@/lib/ai/memory";
import { takeDbSlot } from "@/lib/db-limits";
import { PAUSED_MESSAGE, isPaused } from "@/lib/app-controls";
import { googleAuthorization, linearAuthorization } from "@/lib/run-core";
import { fetchUpcomingEvents } from "@/lib/connectors/google-calendar";
import { fetchLinearIssues } from "@/lib/connectors/linear";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { listConnected, runInboxRadar, runReadTool } from "@/lib/connectors/composio";
import { findComposioApp } from "@/lib/connectors/composio-apps";
import { niceTime } from "@/lib/connectors/time-format";
import { cleanNotes, hasNewNote, thinkAgent } from "./brain.js";
import { buildRadar, radarText, workItems } from "./radar.js";

// ONE LOOK by the Hushwork Agent (see brain.js): read every connected app, ask the AI once, save the notes. Used by the clock (with the all-access
// client) and by the "Look now" button (with the person's own client). Read-only everywhere. Returns { ok, status, notes, fresh } or { ok: false, error }.
export const AGENT_SETUP = "The agent needs one setup step: run supabase/agent.sql in Supabase.";
const NO_TABLE = new Set(["42P01", "PGRST205"]);

// The connected apps the radar reads through Composio (each one's read-only list), in this order, at most 5 per look. An app's `radarArgs` (in the apps
// list) narrow the answer to what is still open, so an old finished list never fills the room (Google Tasks once sent every task ever made, oldest first).
const AGENT_APPS = [
  { id: "googletasks" }, { id: "todoist" }, { id: "jira" }, { id: "github" }, { id: "stripeinvoices" }, { id: "hubspot" }, { id: "trello" }, { id: "sentry" },
];
const GMAIL_MISSING = "not connected. Connect Google covers Calendar only; connect Gmail on /app/connections so the agent can read your inbox.";

// What the person's apps show right now, ranked (lib/agent/radar.js). A failing app never stops the look: it is named in `failed`, so the agent can say so.
export async function gatherRadar(supabase, userId, now = Date.now()) {
  const input = { now, work: [], raw: [], failed: [] };
  const key = getComposioKey();
  const [google, linear, listed] = await Promise.all([
    googleAuthorization(supabase, userId).catch(() => null),
    linearAuthorization(supabase, userId).catch(() => null),
    key ? listConnected({ key, userId }).catch(() => null) : null,
  ]);
  const toolkits = new Set(listed && !listed.error ? listed.accounts.map((account) => account.toolkit) : []);
  const jobs = [];
  if (google) jobs.push(fetchUpcomingEvents({ authorization: google }).catch(() => null).then((events) => { if (events?.ok) input.events = events.events; else input.failed.push({ app: "Google Calendar", why: events?.error ?? "could not be read just now" }); }));
  if (linear) jobs.push(fetchLinearIssues({ authorization: linear }).catch(() => null).then((issues) => { if (issues?.ok) input.linear = issues.issues; else input.failed.push({ app: "Linear", why: issues?.error ?? "could not be read just now" }); }));
  if (key && toolkits.has("gmail")) {
    // Through the person's Composio Gmail sign-in: senders, subjects and labels go to the AI, never the text of an email.
    jobs.push(runInboxRadar({ key, userId }).catch(() => null).then((inbox) => { if (inbox?.ok) input.mails = inbox.mails; else input.failed.push({ app: "Gmail", why: inbox?.error ?? "could not be read just now" }); }));
  } else input.failed.push({ app: "Gmail", why: GMAIL_MISSING });
  if (key) {
    const apps = AGENT_APPS.map((one) => findComposioApp(one.id)).filter((app) => app && toolkits.has(app.toolkit)).slice(0, 5);
    for (const app of apps) {
      jobs.push(runReadTool({ key, userId, app, narrow: true, withData: true }).catch(() => null).then((answer) => {
        if (!answer?.ok) { input.failed.push({ app: app.name, why: answer?.error ?? "could not be read just now" }); return; }
        if (workItems(app.name, answer.data).length) input.work.push({ app: app.name, data: answer.data });
        else input.raw.push({ name: app.name, text: answer.text });
      }));
    }
  }
  await Promise.all(jobs);
  return buildRadar(input);
}

// The same look as parts [{ name, text }], for the chat's scan_apps and the old agent look.
export async function gatherData(supabase, userId) {
  const radar = await gatherRadar(supabase, userId);
  return radar.apps.length || radar.raw.length || radar.failed.length ? [{ name: "Radar", text: radarText(radar) }] : [];
}

const save = (supabase, userId, values) => supabase.from("agent_state").update({ ...values, updated_at: new Date().toISOString() }).eq("user_id", userId);

export async function checkAgent({ supabase, userId, tzOffset = 0, now = Date.now() }) {
  if (await isPaused(supabase)) return { ok: false, error: PAUSED_MESSAGE };
  const groqKey = getAiKey();
  if (!groqKey) return { ok: false, error: "AI is switched off (there is no AI key), so the agent cannot look." };
  const { data, error } = await supabase.from("agent_state").select("notes").eq("user_id", userId).limit(1);
  if (error) return { ok: false, error: NO_TABLE.has(error.code) ? AGENT_SETUP : "Could not read the agent. Try again." };
  if (!data?.[0]) return { ok: false, error: "Turn the agent on first." };
  const shown = cleanNotes(data[0].notes);
  const checkedAt = new Date(now).toISOString();

  const parts = await gatherData(supabase, userId);
  if (!parts.length) {
    await save(supabase, userId, { checked_at: checkedAt, status: "nothing_connected", notes: [] });
    return { ok: true, status: "nothing_connected", notes: [], fresh: false };
  }
  const slot = await takeDbSlot(supabase, "ai_step", 3, 15); // a look is one of the person's 15 AI steps a day (the clock's client skips this count)
  if (!slot.ok) return { ok: false, error: slot.why === "limit_minute" ? "You did that a moment ago. Try again in a minute." : "You have used today's 15 AI steps. The agent looks again tomorrow." };

  const answer = await thinkAgent({ parts, shown, nowText: niceTime(now, { offset: tzOffset, suffix: "" }), groqKey, memory: await loadMemory(supabase, userId) });
  if (!answer.ok) {
    await save(supabase, userId, { checked_at: checkedAt, status: "failed" }); // the old notes stay on screen
    return { ok: false, error: answer.error };
  }
  const status = answer.notes.length ? "ok" : "quiet";
  const saved = await save(supabase, userId, { checked_at: checkedAt, status, notes: answer.notes });
  if (saved.error) return { ok: false, error: "The agent looked, but could not save what it found. Try again." };
  return { ok: true, status, notes: answer.notes, fresh: hasNewNote(shown, answer.notes) };
}
