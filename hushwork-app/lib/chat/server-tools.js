// The chat's tools that run on our server: reading connected apps and web pages, and PREPARING one action in an app. `who` = { user, supabase } comes from
// the session (lib/actions/chat.js), never from the page or the AI.
//
// THE SAFETY RULE IS THE APP'S RULE (PROJECT.md section 6). Reading happens by itself. do_in_app never sends anything: it saves an ordinary practice run
// whose one writing step waits, and gives back `will_do`, the exact words. Only decideStep(), behind the Approve button the person presses, does it, through
// the same approveStep as the Runs page: same gates, limits, pause switch, "changed since you read it", and never twice.
import { checkRequestUrl, fetchPublic } from "../connectors/http.js";
import { runInbox, runMailSearch, runReadTool, runRecentFiles } from "../connectors/composio.js";
import { findComposioApp } from "../connectors/composio-apps.js";
import { MY_EMAIL, findAction } from "../connectors/composio-actions.js";
import { fetchUpcomingEvents } from "../connectors/google-calendar.js";
import { fetchLinearIssues, issueLine } from "../connectors/linear.js";
import { looksSensitive } from "../ai/plan.js";
import { checkSteps } from "../validate.js";
import { practiceRun } from "../run-engine.js";
import { callTool, readRun } from "../plugin/tools.js";
import { checkMemory } from "../ai/memory.js";
import { checkInvoice } from "../get-paid.js";
import { ACTION_IDS, CHAT_LIMITS, READABLE_APPS } from "./brain.js";
import { findSkill } from "./skills.js";

const CONNECT = "It is not connected. The person can connect it on the Connections page (/app/connections).";
const lines = (items, empty) => (items.length ? items.join("\n") : empty);
const cut = (value, max) => String(value ?? "").slice(0, max);

async function readApp({ app, query }, who, deps) {
  const { user, supabase } = who;
  if (!READABLE_APPS.includes(app)) return { error: `There is no app called ${cut(app, 30)}. Use one of: ${READABLE_APPS.join(", ")}.` };
  if (app === "calendar") {
    const authorization = await deps.googleAuthorization(supabase, user.id).catch(() => null);
    if (!authorization) return { error: `Google Calendar: ${CONNECT}` };
    const read = await fetchUpcomingEvents({ authorization });
    return read.ok ? { text: lines(read.events.map((event) => `${event.start}  ${event.title}`), "No events in the next 7 days.") } : { error: read.error };
  }
  if (app === "linear") {
    const authorization = await deps.linearAuthorization(supabase, user.id).catch(() => null);
    if (!authorization) return { error: `Linear: ${CONNECT}` };
    const read = await fetchLinearIssues({ authorization });
    return read.ok ? { text: lines(read.issues.map(issueLine), "No open tasks.") } : { error: read.error };
  }
  const key = deps.composioKey;
  if (!key) return { error: "Connected apps are switched off on this server." };
  if (app === "inbox") {
    const read = await runInbox({ key, userId: user.id, withText: true });
    return read.ok ? { text: lines(read.mails.map((mail) => `${mail.time}  ${mail.from}: ${mail.subject}${mail.text ? ` | ${mail.text}` : ""}`), "The inbox is empty.") } : { error: read.error };
  }
  if (app === "drive") {
    const read = await runRecentFiles({ key, userId: user.id });
    return read.ok ? { text: lines(read.files.map((file) => `${file.time}  ${file.kind}: ${file.name}`), "There are no files.") } : { error: read.error };
  }
  if (app === "mail_search") {
    const words = cut(query, 100).trim();
    if (!words) return { error: "Give Gmail search words in `query`, like from:ana@example.com newer_than:14d." };
    const read = await runMailSearch({ key, userId: user.id, app: findComposioApp("gmailsearch"), query: words });
    return read.ok ? { text: read.text } : { error: read.error };
  }
  const read = await runReadTool({ key, userId: user.id, app: findComposioApp(app) });
  return read.ok ? { text: read.text } : { error: read.error };
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
export const pageText = (html) => String(html)
  .replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ")
  .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (one) => ENTITIES[one]).replace(/\s+/g, " ").trim();

// The page asks the person first when the address is not one they typed (a file or an email could otherwise make the AI put private words in an address).
async function readWeb({ url }, typed, approved) {
  const checked = checkRequestUrl(String(url ?? ""));
  if (checked.error) return { error: checked.error };
  if (looksSensitive(checked.value)) return { error: "That address looks like it holds a secret, so it was not opened." };
  if (!approved && !typed.includes(String(url).replace(/\/$/, ""))) return { ask: { title: "Open this web page?", body: checked.value } };
  const page = await fetchPublic(checked.value, { excerptChars: 400_000 });
  if (!page.ok) return { error: page.error };
  return { text: `Status ${page.status}. ${cut(pageText(page.excerpt), CHAT_LIMITS.toolChars) || "(no readable text)"}` };
}

// All chat actions belong to one ordinary workflow, made the first time, so the Runs page shows them like any other run.
const CHAT_WORKFLOW = "Hushwork chat";
async function chatWorkflow({ user, supabase }) {
  const found = await supabase.from("workflows").select("id").eq("user_id", user.id).eq("name", CHAT_WORKFLOW).limit(1);
  if (found.data?.[0]) return String(found.data[0].id);
  const plan = checkSteps([{ kind: "trigger", fields: { how: "manual", when: "" } }]).value;
  const made = await supabase.from("workflows").insert({ name: CHAT_WORKFLOW, prompt: "Things you approved in the Hushwork chat.", plan }).select("id");
  return made.data?.[0] ? String(made.data[0].id) : "";
}

async function doInApp(args, who, typed) {
  const action = cut(args.action, 40);
  if (!ACTION_IDS.includes(action)) return { error: `There is no action called ${action}. Use one of: ${ACTION_IDS.join(", ")}.` };
  const title = cut(args.title, 400).trim();
  const details = cut(args.details, 6000).trim();
  if (!title) return { error: "Give a title (for an email, the subject; for Slack, the message)." };
  if (details.length > 2800) return { error: `details is ${details.length} characters; the most is 2800. Shorten it.` };
  if (looksSensitive(title) || looksSensitive(details)) return { error: "That text looks like it holds a card number, password or key, so it cannot be sent." };
  let target = cut(args.target, 200).trim();
  const email = action === "gmail_send" || action === "gmail_draft";
  if (email) {
    if (/^(me|myself|\{myemail\})$/i.test(target) || (who.user.email && target.toLowerCase() === who.user.email.toLowerCase())) target = MY_EMAIL;
    else if (!typed.toLowerCase().includes(target.toLowerCase()) || !target) return { error: "Hushwork only writes to 'me' or an address the person typed in this chat. Ask them to type the address." }; // PROJECT.md rule 15
  }
  const known = findAction(action);
  const last = action === "linear_task"
    ? { kind: "issue", fields: { title, details: details ? "{answer}" : "", team: target } }
    : { kind: "action", fields: { action, target: known.needsTarget ? target : "", title, details: details && !known.noDetails ? "{answer}" : "" } };
  // The text itself is kept as the answer of an Ask the AI step, which is how every workflow hands a long text to the step that sends it.
  const steps = checkSteps([{ kind: "trigger", fields: { how: "manual", when: "" } }, { kind: "ai", fields: { task: "Write the text in the Hushwork chat", uses: "nothing", address: "" } }, last]);
  if (steps.error) return { error: steps.error.replace(/^Step 3: /, "") };
  const { user, supabase } = who;
  const workflowId = await chatWorkflow(who);
  if (!workflowId) return { error: "Hushwork could not prepare that. Try again." };
  const { results } = practiceRun(steps.value);
  const base = { workflow_id: workflowId, workflow_name: CHAT_WORKFLOW, status: "done" };
  const saved = await supabase.from("runs").insert({ ...base, mode: "practice", results }).select("id");
  const runId = saved.data?.[0]?.id ? String(saved.data[0].id) : "";
  if (!runId) return { error: "Hushwork could not prepare that. Try again." };
  const wrote = await supabase.from("runs").insert({ ...base, mode: "live", results: [{ ...steps.value[1], status: "done", outcome: "Written in the chat.", answer: details || title, from: runId, fromStep: 1 }] }).select("id");
  if (!wrote.data?.[0]) return { error: "Hushwork could not prepare that. Try again." };
  const read = await readRun({ user, supabase }, runId);
  const willDo = read.run?.steps?.[2]?.will_do;
  if (!willDo) return { error: read.error ?? "Hushwork could not prepare that. Try again." };
  return { approve: { runId, step: 2, title: known?.name ?? "Create a Linear task", willDo } };
}

// ---- making things in the workspace. Each one only runs after the person's yes on a card (lib/actions/chat.js refuses it otherwise), uses the
// person's own database client (so the database rules keep them to their own rows), and says where to find what it made.
async function createWorkflow({ sentence }, who, deps) {
  const said = cut(sentence, 2000).trim();
  if (said.length < 8) return { error: "Say in one sentence what the workflow should do." };
  const made = await deps.makeWorkflow({ sentence: said, who });
  if (made.error) return { error: made.error };
  return { text: `Saved the workflow "${made.name}" with ${made.steps} steps${made.ai ? "" : " (a simple keyword plan, because the AI planner was busy)"}. The person can open it at /app/builder?draft=${made.id}, check the steps and press Run.` };
}

async function remember({ name, fact }, who) {
  const checked = checkMemory({ scope: "general", key: name, value: fact });
  if (checked.error) return { error: checked.error };
  const { error } = await who.supabase.from("workflow_memories").insert(checked.value);
  if (error) return { error: error.code === "23505" ? "There is already a fact with that name. Use another name." : error.code === "42P01" || error.code === "PGRST205" ? "Memory is not set up on this server yet (supabase/memory.sql)." : error.code === "42501" ? "Memory is full (50 facts). The person can delete some in Settings > Memory." : "Could not save it. Try again." };
  return { text: `Remembered "${checked.value.key}". It is in Settings > Memory, and every AI step can use it from now on.` };
}

async function addInvoice(args, who, typed) {
  const checked = checkInvoice({ ...args, amount: String(args.amount ?? ""), currency: String(args.currency ?? "").toUpperCase() });
  if (checked.error) return { error: `${checked.error} (${checked.field})` };
  if (!typed.toLowerCase().includes(checked.value.client_email.toLowerCase())) return { error: "Hushwork only uses an email address the person typed in this chat. Ask them to type the client's address." }; // PROJECT.md rule 15
  const { error } = await who.supabase.from("invoices").insert(checked.value);
  if (error) return { error: error.code === "42P01" || error.code === "PGRST205" ? "Get Paid is not set up on this server yet (supabase/invoices.sql)." : "Could not add the invoice. Try again." };
  return { text: `Added invoice ${checked.value.number || ""} for ${checked.value.client_name} to Get Paid (/app/get-paid). Reminders wait there for the person's Approve.`.replace("  ", " ") };
}

async function proactiveAgent({ what }, who, deps, tzOffset) {
  if (!["look_now", "turn_on", "turn_off"].includes(what)) return { error: "Use look_now, turn_on or turn_off." };
  const done = await deps.agent(what, who, tzOffset);
  if (done.error) return { error: done.error };
  if (what === "turn_off") return { text: "The proactive agent is off." };
  const notes = (done.notes ?? []).map((note) => `- ${note.title}: ${note.why} (could ask: ${note.ask})`).join("\n");
  return { text: `${what === "turn_on" ? "The proactive agent is on: it looks at 9:00, 13:00 and 17:00. " : ""}${notes ? `What it noticed:\n${notes}` : "It found nothing that needs the person right now."}` };
}

// One tool the AI asked for. `typed` = everything the person wrote in this chat. Returns { text } for the AI, { error } in plain words, or something for the
// person: { ask } (yes or no first) or { approve } (a card with the exact words). `deps` (lib/actions/chat.js) holds what needs the server, so tests can pretend.
export async function runServerTool({ name, args, typed = "", approved = false, tzOffset = 0 }, who, deps) {
  switch (name) {
    case "use_skill": {
      const skill = findSkill(args.id);
      return skill ? { text: `PLAYBOOK ${skill.name}: ${skill.how}` } : { error: "There is no playbook with that id." };
    }
    case "read_app": return readApp(args, who, deps);
    case "read_web": return readWeb(args, typed, approved);
    case "do_in_app": return doInApp(args, who, typed);
    case "scan_apps": {
      const [parts, apps] = await Promise.all([deps.scanApps(who), deps.connectedApps(who)]);
      const head = `Connected: ${apps.connected.join(", ") || "nothing yet"}. Could be connected on /app/connections: ${apps.more.slice(0, 25).join(", ")}.`;
      return { text: cut(`${head}\n\n${parts.length ? parts.map((part) => `== ${part.name} ==\n${part.text}`).join("\n\n") : "No app returned anything to look at."}`, CHAT_LIMITS.toolChars) };
    }
    case "create_workflow": return createWorkflow(args, who, deps);
    case "remember": return remember(args, who);
    case "add_invoice": return addInvoice(args, who, typed);
    case "proactive_agent": return proactiveAgent(args, who, deps, tzOffset);
    case "create_agent": {
      const made = await callTool("create_agent", { sentence: args.sentence, tz_offset_minutes: tzOffset }, who, deps);
      return made.error ? { error: made.error } : { text: JSON.stringify(made) };
    }
    case "hushwork": {
      if (!["list_agents", "run_agent", "list_runs", "get_run", "list_waiting", "agent_notes"].includes(args.what)) return { error: "Unknown request." }; // never approve_step: only the person's button does that
      const answer = await callTool(args.what, { id: args.id, run_id: args.id }, who, deps);
      return answer.error ? { error: answer.error } : { text: cut(JSON.stringify(answer), CHAT_LIMITS.toolChars) };
    }
    default: return { error: "There is no such tool." };
  }
}

// The Approve and No buttons of a card. `seen` = the exact words on it.
export async function decideStep({ runId, step, seen, yes }, who, deps) {
  return yes === true ? callTool("approve_step", { run_id: runId, step, seen }, who, deps) : callTool("reject_step", { run_id: runId, step }, who, deps);
}
