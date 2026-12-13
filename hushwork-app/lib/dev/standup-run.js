import "server-only";
import { getGroqKey } from "@/lib/ai/key";
import { writeStandup } from "@/lib/ai/dev";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { getConnectionsKey } from "@/lib/connectors/oauth-env";
import { runActionTool, runDevTool } from "@/lib/connectors/composio";
import { checkTarget, findAction } from "@/lib/connectors/composio-actions";
import { fetchLinearIssues } from "@/lib/connectors/linear";
import { linearAuthorization } from "@/lib/run-core";
import { isPaused } from "@/lib/app-controls";
import { openKey } from "./keys.js";
import { gatherStandup, nextStandupAt, plainStandup, standupCounts, standupFacts } from "./standup.js";

// The server half of the daily dev standup (lib/dev/standup.js has the rules). makeStandup is used by the "Make today's standup" button (with the
// person's own client) and by the clock (with the all-access client, through runDueStandups, called every minute from lib/schedule-tick.js).
// Everything it reads is read-only. The only thing it ever sends is the standup emailed to the person THEMSELF, and only when they turned
// "Email it to me" on (the same kind of opt-in as the daily digest of waiting steps).

const KEEP_NOTES = 30;

// Linear: the person's Linear connection (Connect button), else the Linear key saved in the panel's API keys.
async function linearFor(supabase, userId) {
  const connected = await linearAuthorization(supabase, userId).catch(() => null);
  if (connected) return connected;
  const secret = getConnectionsKey();
  if (!secret) return null;
  const { data } = await supabase.from("dev_keys").select("key_enc").eq("user_id", userId).eq("service", "linear").limit(1);
  const key = data?.[0] ? openKey(data[0], secret) : "";
  return key || null;
}

// Makes one standup for `userId`, saves it, and returns { ok: true, id, headline, note, counts, ai } or { ok: false, error }.
export async function makeStandup({ supabase, userId, tzOffset = 0, source = "button", now = Date.now(), aiAllowed = true }) {
  const { data: repoRows, error } = await supabase.from("dev_repos").select("repo").eq("user_id", userId).order("created_at", { ascending: true }).limit(10);
  if (error) return { ok: false, error: "Could not read your repositories. Try again." };
  const repos = (repoRows ?? []).map((row) => String(row.repo));
  const linear = await linearFor(supabase, userId);
  if (!repos.length && !linear) return { ok: false, error: "Watch a repository on the Pull requests tab (or connect Linear) first: there is nothing to write about yet." };
  const key = getComposioKey();
  const run = key ? (tool, wants) => runDevTool({ key, userId, tool, wants }) : null;
  const facts = await gatherStandup({ run, repos, fetchLinear: linear ? (dueBy) => fetchLinearIssues({ authorization: linear, dueBy }) : null, now, tzOffset });
  const counts = standupCounts(facts);

  let headline = "";
  let note = "";
  const groqKey = aiAllowed ? getGroqKey() : null;
  if (groqKey) {
    const written = await writeStandup({ facts: standupFacts(facts, now), groqKey });
    console.log(`dev-standup ${written.ok ? "ok" : `failed why=${written.why}`}`);
    if (written.ok) ({ headline, note } = written);
  }
  const ai = Boolean(note);
  if (!note) note = plainStandup(facts, now);
  if (!headline) headline = counts.failing ? `${counts.failing} failing check${counts.failing === 1 ? "" : "s"} to look at first.` : counts.pulls ? `${counts.pulls} open pull request${counts.pulls === 1 ? "" : "s"}.` : "A quiet morning.";

  // The person's own client has user_id filled in by the database; the clock's all-access client has no signed-in person, so it says whose note it is.
  const owner = supabase?.__hushworkAdmin === true ? { user_id: userId } : {};
  const saved = await supabase.from("dev_standup_notes").insert({ ...owner, headline: headline.slice(0, 300), note: note.slice(0, 6000), counts, source }).select("id").limit(1);
  if (saved.error) return { ok: false, error: "The standup was written but could not be saved. Try again." };
  // Keep the last 30.
  const old = await supabase.from("dev_standup_notes").select("id").eq("user_id", userId).order("created_at", { ascending: false }).range(KEEP_NOTES, KEEP_NOTES + 50);
  if (!old.error && old.data?.length) await supabase.from("dev_standup_notes").delete().eq("user_id", userId).in("id", old.data.map((row) => row.id));
  return { ok: true, id: saved.data?.[0]?.id ?? null, headline, note, counts, ai, problems: facts.repos.filter((one) => one.error).map((one) => `${one.repo}: ${one.error}`) };
}

// Emails a standup to the person themself. Returns { ok: true } or { ok: false, error }.
export async function emailStandup({ userId, email, headline, note, send = runActionTool }) {
  const key = getComposioKey();
  if (!key) return { ok: false, error: "Email goes through Composio, which is off on this server." };
  const action = findAction("gmail_send");
  const target = checkTarget(action, email);
  if (target.error) return { ok: false, error: "Your account has no email address Hushwork can send to." };
  const sent = await send({ key, userId, action, values: { target: target.value, title: `Standup: ${headline}`.slice(0, 120), details: `${note}\n\nMade by Hushwork's developer panel.` } });
  return sent.ok ? { ok: true } : { ok: false, error: sent.error ?? "The email could not be sent. Check Gmail (send) on Connections." };
}

// The clock: makes the standups that are due (weekdays at the person's hour), at most `limit` per call. Claims each row first by moving next_at,
// so two clock calls never make the same standup twice. Never throws.
export async function runDueStandups({ admin, now = Date.now(), limit = 3, deadline = Infinity, clock = Date.now }) {
  const summary = { made: 0, emailed: 0, failed: 0 };
  if (await isPaused(admin).catch(() => false)) return summary;
  const { data: due, error } = await admin.from("dev_standup").select("user_id, hour, tz_offset, email, next_at")
    .eq("enabled", true).lte("next_at", new Date(now).toISOString()).order("next_at", { ascending: true }).limit(limit);
  if (error) return summary; // for example the table is not set up yet
  for (const row of due ?? []) {
    if (clock() >= deadline) break;
    const claimed = await admin.from("dev_standup").update({ next_at: new Date(nextStandupAt(now, row.hour, row.tz_offset)).toISOString() })
      .eq("user_id", row.user_id).eq("next_at", row.next_at).select("user_id");
    if (claimed.error || !claimed.data?.length) continue;
    try {
      const made = await makeStandup({ supabase: admin, userId: row.user_id, tzOffset: row.tz_offset, source: "clock", now });
      if (!made.ok) { summary.failed += 1; continue; }
      summary.made += 1;
      if (row.email) {
        const { data: found } = await admin.auth.admin.getUserById(row.user_id);
        const sent = await emailStandup({ userId: row.user_id, email: found?.user?.email ?? "", headline: made.headline, note: made.note });
        if (sent.ok) summary.emailed += 1;
      }
    } catch {
      summary.failed += 1;
      console.error("a standup crashed"); // no detail: it could hold something private
    }
  }
  return summary;
}
