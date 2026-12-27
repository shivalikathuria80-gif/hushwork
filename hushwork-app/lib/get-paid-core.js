// GET PAID, the server half: sending an approved reminder, looking for replies, and saying what happened to a reminder whose end was never seen. Every
// function takes `who` = { user: { id }, supabase } from lib/actions/get-paid.js, which works it out from the session. This file is NOT a "use server"
// file on purpose (like lib/run-core.js): a browser could otherwise hand in a `who` of its own.
//
// SENDING, in this order: load the person's own invoice, the pause switch, nothing changed since they read it, the reminder is really due, the words are
// safe, no reply has come in, the limits, SAVE the reminder as started (the database refuses a second one), and only then ask Gmail.
import { PAUSED_MESSAGE, isPaused } from "@/lib/app-controls";
import { makeLimiter } from "@/lib/ai/limits";
import { COMPOSIO_FAILED, runActionTool, runNewMail } from "@/lib/connectors/composio";
import { findAction } from "@/lib/connectors/composio-actions";
import { findComposioApp } from "@/lib/connectors/composio-apps";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { INVOICE_SETUP, checkToday, checkWords, invoicePrint, replyQuery, replySince, standing } from "@/lib/get-paid";
import { isUnsure, takeActionSlot } from "@/lib/run-core";
import { checkId } from "@/lib/validate";

export const INVOICE_COLUMNS = "id, client_name, client_email, number, amount, currency, due_on, from_name, pay_how, status, paid_on, replied_at, reply_seen_at, created_at";
export const REMINDER_COLUMNS = "id, invoice_id, stage, status, recipient, subject, body, outcome, created_at";
const NO_TABLE = new Set(["42P01", "PGRST205"]);
export const saveFailed = (error, words) => (NO_TABLE.has(error?.code) ? INVOICE_SETUP : words);

export const GET_PAID_SAYS = {
  gone: "That invoice no longer exists. Reload the page.",
  load: "Could not read the invoice, so nothing was sent. Check your connection and try again.",
  changed: "This invoice changed after you opened the page, so nothing was sent. Reload the page, read the reminder again, and approve it then.",
  notOpen: "This invoice is not open any more, so nothing was sent.",
  notDue: "This reminder is not due now, so nothing was sent. Reload the page to see what is next.",
  unknown: "The last reminder was started, but Hushwork never saw whether it went out. Say what happened to it first.",
  replied: "Your client wrote back, so this reminder was not sent. Read their email first.",
  twice: "This reminder was already sent or is being sent right now, so it was not sent again. Reload the page.",
  record: "Hushwork could not record that this reminder was starting, so it was not sent. Try again in a moment.",
  off: "Sending email is not switched on for this Hushwork yet, so nothing was sent.",
  gmail: "Hushwork cannot use your Gmail. Open Connections and connect Gmail (send), then try again.",
  tooSoon: "This reminder was started less than a minute ago and may still be on its way. Wait a minute, then look in your Gmail Sent folder.",
  minute: "Hushwork sends at most 3 emails a minute, so this one was not sent yet. Wait a minute, then approve it again.",
  checks: "You checked for replies many times just now. Try again in a minute.",
};
const NOT_CONNECTED = new Set([COMPOSIO_FAILED.notConnected, COMPOSIO_FAILED.key, COMPOSIO_FAILED.wrongKey]);
const plain = (error) => (NOT_CONNECTED.has(error) ? { error: GET_PAID_SAYS.gmail, connect: true } : { error });

const MINUTE = 60_000;
const SENDING_MS = MINUTE; // the longest a send can still be running (two requests of 15 seconds each, and some room)
const checkLimits = () => (globalThis.__hushworkReplyChecks ??= { minute: makeLimiter({ max: 6, windowMs: MINUTE }), day: makeLimiter({ max: 60, windowMs: 1440 * MINUTE, calendar: true }) });
function takeCheck(userId) {
  const { minute, day } = checkLimits();
  const now = Date.now();
  if (minute.left(userId, now) < 1 || day.left(userId, now) < 1) return false;
  return minute.take(userId, now) && day.take(userId, now);
}

// The person's own invoice and its reminders. Returns { invoice, reminders } or { error }.
async function load(supabase, userId, rawId) {
  const id = checkId(rawId);
  if (id.error) return { error: GET_PAID_SAYS.gone };
  const [found, sent] = await Promise.all([
    supabase.from("invoices").select(INVOICE_COLUMNS).eq("id", id.value).eq("user_id", userId),
    supabase.from("invoice_reminders").select(REMINDER_COLUMNS).eq("invoice_id", id.value).eq("user_id", userId),
  ]);
  const error = found.error ?? sent.error;
  if (error) {
    console.error("loading an invoice failed:", error.code);
    return { error: saveFailed(error, GET_PAID_SAYS.load) };
  }
  return found.data?.[0] ? { invoice: found.data[0], reminders: sent.data ?? [] } : { error: GET_PAID_SAYS.gone };
}

// Has this client written since the last reminder? Returns { reply: { at, subject } | null } or { error }. A found reply is saved on the invoice, which
// stops its reminders. Only the sender, subject and time are used, and nothing goes to an AI.
async function lookForReply({ supabase, userId, key, invoice, reminders }) {
  const since = replySince(invoice, reminders);
  if (since === null) return { reply: null };
  const read = await runNewMail({ key, userId, app: findComposioApp("gmailsearch"), query: replyQuery(invoice.client_email, since) });
  if (!read.ok) return plain(read.error);
  if (read.mails.some((mail) => !Number.isFinite(mail.at))) return { error: "Gmail answered in a way Hushwork could not read." }; // a mail with no time: not known to be old, so not called "no reply"
  const newest = read.mails.filter((mail) => mail.at > since).sort((a, b) => b.at - a.at)[0];
  if (!newest) return { reply: null };
  const { error } = await supabase.from("invoices").update({ replied_at: new Date(newest.at).toISOString() }).eq("id", invoice.id).eq("user_id", userId);
  if (error) console.error("saving a reply failed:", error.code);
  return { reply: { at: new Date(newest.at).toISOString(), subject: newest.subject } };
}

// "Approve and send". input: { id, stage, today, seen, subject, body, sendAnyway }. `seen` is the print of the invoice the person was looking at.
// `sendAnyway` matters only when the look for a reply FAILED; a reply that was found always stops the reminder.
export async function sendReminder(input, who) {
  const { user, supabase } = who;
  const loaded = await load(supabase, user.id, input?.id);
  if (loaded.error) return loaded;
  const { invoice, reminders } = loaded;
  if (await isPaused(supabase)) return { error: PAUSED_MESSAGE };
  if (invoice.status !== "open") return { error: GET_PAID_SAYS.notOpen };
  if (input?.seen !== invoicePrint(invoice)) return { error: GET_PAID_SAYS.changed, changed: true };
  const today = checkToday(input?.today);
  if (today.error) return today;
  const now = standing(invoice, reminders, today.value);
  if (now.kind === "unknown") return { error: GET_PAID_SAYS.unknown };
  if (now.kind === "replied") return { error: GET_PAID_SAYS.replied, replied: true };
  if (now.kind !== "ready" || now.stage !== input?.stage) return { error: GET_PAID_SAYS.notDue };
  const words = checkWords(input);
  if (words.error) return words;
  const key = getComposioKey();
  if (!key) return { error: GET_PAID_SAYS.off };

  if (now.stage > 1) {
    if (!takeCheck(user.id)) return { error: GET_PAID_SAYS.checks };
    const looked = await lookForReply({ supabase, userId: user.id, key, invoice, reminders });
    if (looked.reply) return { error: GET_PAID_SAYS.replied, replied: true, reply: looked.reply };
    if (looked.error && input?.sendAnyway !== true) return { ...looked, error: `Hushwork could not check whether your client replied, so nothing was sent. ${looked.error}`, unchecked: true };
  }
  const full = await takeActionSlot(supabase, user.id);
  if (full) return { error: /in a minute/.test(full) ? GET_PAID_SAYS.minute : full };

  // The atomic claim: the database allows one started-or-sent row per invoice and stage, and only on an open invoice.
  const claim = await supabase.from("invoice_reminders").insert({ invoice_id: invoice.id, stage: now.stage, recipient: invoice.client_email, ...words.value }).select("id");
  if (claim.error || !claim.data?.[0]?.id) {
    console.error("starting a reminder failed:", claim.error?.code);
    const code = claim.error?.code;
    return { error: code === "23505" ? GET_PAID_SAYS.twice : code === "42501" ? GET_PAID_SAYS.notOpen : code === "54000" ? "This reminder was tried too many times, so it was not sent. Delete the invoice and add it again to start over." : GET_PAID_SAYS.record };
  }
  const settle = async (values) => {
    const { error } = await supabase.from("invoice_reminders").update(values).eq("id", claim.data[0].id).eq("user_id", user.id);
    if (error) console.error("settling a reminder failed:", error.code);
    return !error;
  };
  const sent = await runActionTool({ key, userId: user.id, action: findAction("gmail_send"), values: { target: invoice.client_email, title: words.value.subject, details: words.value.body } });
  if (sent.ok) {
    await settle({ status: "done", outcome: `Sent to ${invoice.client_email}` }); // if this fails the row stays "started": the person is asked, and it is never sent again by itself
    return { ok: true, to: invoice.client_email };
  }
  if (isUnsure(sent)) {
    await settle({ outcome: "Hushwork did not see whether this email went out." });
    return { error: `Hushwork could not tell whether the email to ${invoice.client_email} went out. Look in your Gmail Sent folder, then say what happened.`, unknown: true };
  }
  const refused = plain(sent.error);
  await settle({ status: "failed", outcome: refused.error.slice(0, 400) });
  return { ...refused, error: `The reminder was not sent. ${refused.error}` };
}

// "It was sent" / "It was not sent": only the person can settle a reminder whose end was never seen. While the send could still be running, neither is taken.
export async function settleReminder(input, who) {
  const { user, supabase } = who;
  const id = checkId(input?.id);
  if (id.error || typeof input?.sent !== "boolean") return { error: GET_PAID_SAYS.gone };
  const { data, error } = await supabase.from("invoice_reminders").select(REMINDER_COLUMNS).eq("id", id.value).eq("user_id", user.id);
  if (error) return { error: saveFailed(error, "Could not save that. Check your connection and try again.") };
  const row = data?.[0];
  if (!row) return { error: GET_PAID_SAYS.gone };
  if (row.status !== "pending") return { error: "That reminder is already settled. Reload the page." };
  if (!row.outcome && Date.now() - Date.parse(row.created_at) < SENDING_MS) return { error: GET_PAID_SAYS.tooSoon };
  const saved = await supabase.from("invoice_reminders").update(input.sent ? { status: "done", outcome: "You said this one was sent" } : { status: "failed", outcome: "You said this one was not sent" }).eq("id", row.id).eq("user_id", user.id).eq("status", "pending");
  if (saved.error) {
    console.error("settleReminder failed:", saved.error.code);
    return { error: "Could not save that. Check your connection and try again." };
  }
  return { ok: true };
}

const MAX_CHECKED = 10;
// The "Check for replies" button: every open invoice that has had a reminder, at most 10 in one press (the longest overdue first).
export async function checkReplies(who) {
  const { user, supabase } = who;
  const key = getComposioKey();
  if (!key) return { error: "Reading email is not switched on for this Hushwork yet." };
  const [invoices, reminders] = await Promise.all([
    supabase.from("invoices").select(INVOICE_COLUMNS).eq("user_id", user.id).eq("status", "open").order("due_on", { ascending: true }).limit(200),
    supabase.from("invoice_reminders").select(REMINDER_COLUMNS).eq("user_id", user.id).in("status", ["pending", "done"]).order("created_at", { ascending: false }).limit(1000),
  ]);
  const problem = invoices.error ?? reminders.error;
  if (problem) return { error: saveFailed(problem, "Could not read your invoices. Check your connection and try again.") };
  const chased = invoices.data.map((invoice) => ({ invoice, reminders: reminders.data.filter((one) => one.invoice_id === invoice.id) })).filter((row) => row.reminders.length);
  if (!chased.length) return { ok: true, checked: 0, replied: [], left: 0 };
  if (!takeCheck(user.id)) return { error: GET_PAID_SAYS.checks };
  const batch = chased.slice(0, MAX_CHECKED);
  const looks = await Promise.all(batch.map((row) => lookForReply({ supabase, userId: user.id, key, ...row })));
  const broken = looks.filter((look) => look.error);
  if (broken.length === looks.length) return { ...broken[0], error: `Could not check for replies. ${broken[0].error}` };
  return { ok: true, checked: looks.length - broken.length, failed: broken.length, replied: batch.filter((row, index) => looks[index].reply).map((row) => row.invoice.client_name), left: chased.length - batch.length };
}

