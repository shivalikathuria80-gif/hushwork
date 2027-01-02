// THE RADAR: what the proactive agent sees when it looks across the person's apps (scan_apps in the chat).
//
// The first agent read every app the same way and handed the AI one flat blob per app, in a fixed order. So a Google Tasks list from five years ago
// (long JSON, oldest first) weighed as much as an inbox that fills up every day (10 subjects), and the AI led with the old task. The radar fixes that
// BEFORE the AI reads anything:
//   1. every app's answer becomes plain items { app, at, due, title, who, flags },
//   2. each item gets a score with its reasons (fresh, from a person, unread, asks something, due soon, clash...),
//   3. each app gets an activity count (how much moved in the last 3 days): the apps the person lives in come first,
//   4. anything untouched for months is marked OLD and summed up in one line, never listed as news,
//   5. machine mail (newsletters, receipts, alerts) is counted and named by sender, so the AI can offer a filter instead of reading it out.
// Plain code, no network and no Next.js: lib/agent/check.js feeds it, lib/agent/radar.test.js and lib/agent/eval.js test it.

export const RADAR = { freshHours: 72, oldDays: 90, topItems: 12, perApp: 6, textMax: 5800 };
const HOUR = 3_600_000;
const DAY = 86_400_000;

const flat = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max).replace(/</g, "‹").replace(/>/g, "›");
const time = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? (value < 1e11 ? value * 1000 : value) : Number.NaN;
  if (typeof value !== "string" || !value.trim()) return Number.NaN;
  if (/^\d{9,14}$/.test(value.trim())) return time(Number(value));
  return Date.parse(value);
};

// How long ago / from now, in words a person reads at a glance.
export function ago(at, now) {
  if (!Number.isFinite(at)) return "";
  const diff = now - at;
  const future = diff < 0;
  const abs = Math.abs(diff);
  const words = abs < HOUR ? `${Math.max(1, Math.round(abs / 60_000))} min` : abs < DAY ? `${Math.round(abs / HOUR)} h` : abs < 60 * DAY ? `${Math.round(abs / DAY)} day${Math.round(abs / DAY) === 1 ? "" : "s"}` : abs < 730 * DAY ? `${Math.round(abs / (30 * DAY))} months` : `${Math.round(abs / (365 * DAY))} years`;
  return future ? `in ${words}` : `${words} ago`;
}

// ---- mail ------------------------------------------------------------------------------------------------------------------------------------
const MACHINE_ADDRESS = /(^|[._+-])(no-?reply|do-?not-?reply|notifications?|notify|alerts?|mailer(-daemon)?|bounce|news(letter)?|digest|updates?|marketing|promo(tions)?|offers?|deals|billing|receipts?|orders?|invoice|account|accounts|security|team|hello|info|support|feedback|community|jobs|calendar-notification)([._+-]|@)/i;
const MACHINE_SUBJECT = /\b(unsubscribe|newsletter|digest|webinar|% off|sale|deal|offer|discount|coupon|promo|your order|order #|shipped|delivered|receipt|payment received|statement is ready|verification code|verify your|one-time|otp|security alert|sign-in|login attempt|password|welcome to|new login|weekly (summary|report)|daily (summary|report)|notification|reminder:? your|invitation:|accepted:|declined:|updated invitation|job alert|is hiring|recommended for you|trending|new followers?|liked your|commented on|mentioned you in)\b/i;
const MACHINE_NAME = /\b(linkedin|facebook|instagram|twitter|x\.com|youtube|google|amazon|flipkart|swiggy|zomato|uber|netflix|spotify|medium|quora|substack|github|notion|slack|zoom|canva|figma|stripe|paypal|razorpay|team|newsletter|digest|support|no-?reply)\b/i;
const ASKS = /\?|\b(can you|could you|would you|please|pls|kindly|let me know|your thoughts|feedback|review|approve|sign|confirm|urgent|asap|today|tomorrow|eod|deadline|due|overdue|invoice|payment|quote|proposal|contract|offer letter|interview|meeting|call|schedule|reschedule|follow(ing)? up|reminder|waiting|pending|question)\b/i;
const NOISE_LABELS = ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_UPDATES", "CATEGORY_FORUMS"];

// One email -> is it from a person, and does it look like it needs them? Senders and subjects (and Gmail's labels) only.
export function readMail(mail) {
  const labels = Array.isArray(mail?.labels) ? mail.labels : [];
  const address = String(mail?.address ?? "");
  const from = String(mail?.from ?? "");
  const subject = String(mail?.subject ?? "");
  const words = `${subject} ${String(mail?.snippet ?? "").slice(0, 200)}`;
  const machine = labels.some((one) => NOISE_LABELS.includes(one)) || MACHINE_ADDRESS.test(address || from) || MACHINE_SUBJECT.test(subject) || (!address && MACHINE_NAME.test(from)) || (MACHINE_NAME.test(from) && !/\s/.test(from.trim()));
  const person = !machine;
  return {
    person,
    unread: labels.includes("UNREAD"),
    important: labels.includes("IMPORTANT") || labels.includes("STARRED"),
    asks: person && ASKS.test(words),
    thread: /^\s*(re|fw|fwd)\s*:/i.test(subject),
  };
}

// The short sender name for the noise line ("LinkedIn", "Amazon.in").
const senderName = (mail) => flat(String(mail?.from ?? "").replace(/\s*<[^>]*>/, "") || String(mail?.address ?? "").split("@")[1] || "someone", 30);

function mailItems(mails, now) {
  return (Array.isArray(mails) ? mails : []).map((mail) => {
    const at = time(mail?.at);
    const seen = readMail(mail);
    const age = Number.isFinite(at) ? now - at : Infinity;
    const reasons = [];
    let score = seen.person ? 40 : 4;
    if (seen.person) reasons.push("from a person");
    if (seen.unread) { score += seen.person ? 18 : 2; reasons.push("unread"); }
    if (seen.important && seen.person) { score += 12; reasons.push("marked important"); }
    if (seen.asks) { score += 16; reasons.push("asks something"); }
    if (seen.thread && seen.person) { score += 6; reasons.push("ongoing conversation"); }
    if (seen.person && !seen.asks && /\b(thanks|thank you|got (it|them)|noted|fyi|received)\b/i.test(String(mail?.subject ?? ""))) { score -= 30; reasons.push("looks like no reply is needed"); }
    if (age < 24 * HOUR) score += 14; else if (age < RADAR.freshHours * HOUR) score += 6; else score -= 20;
    return { app: "Gmail", kind: "mail", at, title: flat(mail?.subject || "(no subject)", 90), who: senderName(mail), score, reasons, machine: !seen.person, fresh: age < RADAR.freshHours * HOUR };
  });
}

// ---- tasks, issues, invoices and anything else with a title and a date --------------------------------------------------------------------
const TITLE_KEYS = ["title", "name", "summary", "subject", "content"];
const UPDATED_KEYS = ["updated", "updated_at", "updatedAt", "modified", "modified_at", "modifiedTime", "last_modified", "dateLastActivity", "created_at", "createdAt", "created"];
const DUE_KEYS = ["due", "due_date", "dueDate", "due_on", "dueOn", "deadline", "due_at"];
const DONE = /^(completed|complete|done|closed|resolved|cancel+ed|archived|paid|void|merged)$/i;
const walk = (value, visit, depth = 0) => {
  if (depth > 7 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) { for (const one of value.slice(0, 500)) walk(one, visit, depth + 1); return; }
  visit(value);
  for (const one of Object.values(value)) walk(one, visit, depth + 1);
};
const pick = (item, keys) => { for (const key of keys) { const value = item[key]; if ((typeof value === "string" && value.trim()) || typeof value === "number") return value; if (value && typeof value === "object" && typeof (value.date ?? value.dateTime) === "string") return value.date ?? value.dateTime; } return undefined; };

// Finds the work items in any app's answer by their shape: a title, and a date or a status. Done ones are left out.
export function workItems(app, data) {
  const found = [];
  const seen = new Set();
  walk(data, (item) => {
    const title = pick(item, TITLE_KEYS);
    if (typeof title !== "string" || title.length > 300) return;
    const updated = time(pick(item, UPDATED_KEYS));
    const due = time(pick(item, DUE_KEYS));
    const status = typeof item.status === "string" ? item.status : typeof item.state === "string" ? item.state : typeof item.state?.name === "string" ? item.state.name : "";
    if (!Number.isFinite(updated) && !Number.isFinite(due) && !status) return;
    if (DONE.test(status.trim()) || item.completed === true || item.closed === true || (typeof item.completed === "string" && item.completed.trim()) || item.deleted === true || item.hidden === true) return;
    const key = `${item.id ?? ""}|${title}`;
    if (seen.has(key)) return;
    seen.add(key);
    const amount = Number(item.amount_due ?? item.amount_remaining);
    found.push({ app, title: flat(title, 90), at: updated, due, status: flat(status, 20), unpaid: Number.isFinite(amount) && amount > 0 ? amount : 0, currency: flat(item.currency, 5).toUpperCase() });
  });
  return found.slice(0, 200);
}

function scoreWork(item, now) {
  const reasons = [];
  let score = 10;
  const sinceUpdate = Number.isFinite(item.at) ? now - item.at : Infinity;
  const untilDue = Number.isFinite(item.due) ? item.due - now : Infinity;
  if (Number.isFinite(item.due)) {
    if (untilDue < -60 * DAY) { /* overdue for months: an old plan, not today's news */ }
    else if (untilDue < 0) { score += 50; reasons.push(`overdue ${ago(item.due, now).replace(" ago", "")}`); }
    else if (untilDue < 2 * DAY) { score += 55; reasons.push(`due ${ago(item.due, now)}`); }
    else if (untilDue < 7 * DAY) { score += 25; reasons.push(`due ${ago(item.due, now)}`); }
  }
  if (item.unpaid) { score += 25; reasons.push(`unpaid ${item.currency ? `${item.currency} ` : ""}${(item.unpaid / 100).toFixed(2)}`); }
  if (sinceUpdate < 24 * HOUR) { score += 15; reasons.push("changed today"); } else if (sinceUpdate < RADAR.freshHours * HOUR) { score += 8; reasons.push("changed this week"); }
  const recentDue = Number.isFinite(item.due) && untilDue > -60 * DAY;
  if (/urgent|high/i.test(item.priority ?? "")) { score += 15; reasons.push(`${item.priority.toLowerCase()} priority`); }
  // OLD = untouched for months, or overdue for months. With no date at all we cannot tell, so it is not called old.
  const old = !recentDue && (Number.isFinite(item.at) ? sinceUpdate > RADAR.oldDays * DAY : Number.isFinite(item.due) && untilDue < -60 * DAY);
  if (old) score = 1;
  return { ...item, kind: "work", score, reasons, old, fresh: sinceUpdate < RADAR.freshHours * HOUR || (recentDue && untilDue < 7 * DAY) };
}

// ---- calendar --------------------------------------------------------------------------------------------------------------------------------
function eventItems(events, now) {
  const allDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? "").trim());
  const list = (Array.isArray(events) ? events : []).map((event) => ({ title: flat(event?.title || "(no title)", 80), start: time(event?.start), end: time(event?.end), allDay: allDay(event?.start) })).filter((event) => Number.isFinite(event.start)).sort((a, b) => a.start - b.start);
  const endOf = (event) => (Number.isFinite(event.end) ? event.end : event.start + HOUR);
  return list.map((event, index) => {
    const until = event.start - now;
    const clash = event.allDay ? null : list.find((other, j) => j !== index && !other.allDay && other.start < endOf(event) && endOf(other) > event.start);
    const reasons = [];
    let score = until < 0 ? 30 : until < 3 * HOUR ? 70 : until < 24 * HOUR ? 55 : until < 3 * DAY ? 30 : 12;
    reasons.push(until < 0 ? "happening now" : `starts ${ago(event.start, now)}`);
    if (clash) { score += 20; reasons.push(`clashes with "${clash.title}"`); }
    return { app: "Calendar", kind: "event", title: event.title, at: event.start, score, reasons, fresh: until < 3 * DAY };
  });
}

// ---- the whole picture -------------------------------------------------------------------------------------------------------------------------
// input: { now, mails?, events?, work?: [{ app, data }] (raw app answers), linear?: [{ id, title, state, due, priority }], raw?: [{ name, text }] (apps we
// cannot read item by item), failed?: [{ app, why }] }. Returns { apps, top, old, noise, failed, raw }.
export function buildRadar({ now = Date.now(), mails = null, events = null, work = [], linear = null, raw = [], failed = [] } = {}) {
  const items = [];
  const apps = new Map();
  const count = (name, list) => {
    const app = apps.get(name) ?? { name, total: 0, fresh: 0, people: 0, asks: 0, machine: 0, old: 0 };
    for (const one of list) {
      app.total += 1;
      if (one.fresh && !one.old) app.fresh += 1;
      if (one.kind === "mail") { if (one.machine) app.machine += 1; else { app.people += 1; if (one.reasons.includes("asks something")) app.asks += 1; } }
      if (one.old) app.old += 1;
    }
    apps.set(name, app);
  };
  if (Array.isArray(mails)) { const list = mailItems(mails, now); items.push(...list); count("Gmail", list); }
  if (Array.isArray(events)) { const list = eventItems(events, now); items.push(...list); count("Calendar", list); }
  if (Array.isArray(linear)) {
    const list = linear.map((issue) => scoreWork({ app: "Linear", title: flat(`${issue.id ?? ""} ${issue.title ?? ""}`.trim(), 90), at: Number.NaN, due: issue.due ? time(issue.due) : Number.NaN, status: flat(issue.state, 20), priority: flat(issue.priority, 12), unpaid: 0 }, now));
    items.push(...list); count("Linear", list);
  }
  for (const { app, data } of Array.isArray(work) ? work : []) { const list = workItems(app, data).map((one) => scoreWork(one, now)); items.push(...list); count(app, list); }

  const fresh = items.filter((one) => !one.old && !(one.kind === "mail" && one.machine));
  const activity = (name) => apps.get(name)?.fresh ?? 0;
  // The apps the person lives in first: most things moving in the last 3 days. A tie goes to the app with more people waiting.
  const order = [...apps.values()].sort((a, b) => b.fresh - a.fresh || b.people - a.people || b.total - a.total);
  // Rank: the score, plus a lift for the busiest apps, so a flood of mail is never buried under one dated task.
  const rank = order.map((app) => app.name);
  const lift = (name) => Math.max(0, 12 - rank.indexOf(name) * 4) + Math.min(10, activity(name));
  // Below 25 nothing really waits on the person (a thank-you, a far-off event): it stays out of TOP.
  const top = fresh.filter((one) => one.score >= 25).map((one) => ({ ...one, rank: one.score + lift(one.app) })).sort((a, b) => b.rank - a.rank).slice(0, RADAR.topItems);
  const old = items.filter((one) => one.old);
  const machine = items.filter((one) => one.kind === "mail" && one.machine);
  const senders = new Map();
  for (const mail of machine) senders.set(mail.who, (senders.get(mail.who) ?? 0) + 1);
  const noise = [...senders.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return { now, apps: order, top, old, noise, machine: machine.length, failed: (Array.isArray(failed) ? failed : []).slice(0, 8), raw: (Array.isArray(raw) ? raw : []).slice(0, 4) };
}

const appLine = (app) => {
  if (app.name === "Gmail") return `Gmail: ${app.fresh} new in 3 days (${app.people} from people, ${app.asks} of them asking something, ${app.machine} automated)`;
  if (app.name === "Calendar") return `Calendar: ${app.fresh} events in the next 3 days`;
  return `${app.name}: ${app.fresh} active, ${app.total - app.fresh - app.old} quiet, ${app.old} OLD`;
};
const itemLine = (one, index, now) => {
  const when = one.kind === "event" ? "" : one.kind === "mail" ? ago(one.at, now) : Number.isFinite(one.at) ? `changed ${ago(one.at, now)}` : "";
  const who = one.kind === "mail" ? `${one.who}: ` : "";
  return `${index + 1}. [${one.app}] ${who}"${one.title}" (${[...one.reasons, when].filter(Boolean).join(", ")})`;
};

// What the AI reads. It carries its own short reading rules, so the chat prompt stays small.
export function radarText(radar, { max = RADAR.textMax } = {}) {
  const { now } = radar;
  const lines = [
    [
      "RADAR, ranked by code. ACTIVITY lists the apps by how much moved in the last 3 days: the person lives in the first ones. TOP is ranked by need: a person waiting beats a machine, today beats someday, a busy app beats one untouched for months.",
      "BRIEF LIKE THIS: 1) one line on the busiest app with its counts (Inbox: 31 new in 3 days, 6 from people, 3 asking you something). 2) up to 5 numbered TOP items: who, what, why now. 3) for each, what you will prepare: for an email, read it first (read_app mail_search, from:their name) and draft the reply with do_in_app; fix a clash; chase an invoice. 4) AUTOMATED mail: do not read it out; offer one filter or workflow to quiet it. 5) OLD items are months untouched: at most one last line offering to archive them. Say which apps COULD NOT be read and how to fix it. If TOP is empty, say nothing needs them in one line.",
    ].join("\n"),
  ];
  lines.push(`ACTIVITY (busiest first): ${radar.apps.length ? radar.apps.map(appLine).join(" | ") : "nothing readable"}`);
  if (radar.failed.length) lines.push(`COULD NOT READ (say so, with the fix): ${radar.failed.map((one) => `${one.app}: ${flat(one.why, 140)}`).join(" | ")}`);
  lines.push(radar.top.length ? `TOP (ranked):\n${radar.top.map((one, i) => itemLine(one, i, now)).join("\n")}` : "TOP: nothing fresh needs the person.");
  if (radar.machine) lines.push(`AUTOMATED MAIL: ${radar.machine} in 3 days${radar.noise.length ? `, most from ${radar.noise.map(([who, n]) => `${who} (${n})`).join(", ")}` : ""}.`);
  if (radar.old.length) {
    const sample = radar.old.slice(0, 3).map((one) => `"${one.title}"${Number.isFinite(one.at) ? ` (last changed ${ago(one.at, now)})` : Number.isFinite(one.due) ? ` (was due ${ago(one.due, now)})` : ""}`);
    const byApp = [...new Set(radar.old.map((one) => one.app))].map((app) => `${radar.old.filter((one) => one.app === app).length} in ${app}`).join(", ");
    lines.push(`OLD (likely finished or abandoned): ${byApp}, e.g. ${sample.join("; ")}.`);
  }
  for (const part of radar.raw) lines.push(`== ${flat(part.name, 60)} (not ranked) ==\n${String(part.text ?? "").slice(0, 600)}`);
  const text = lines.join("\n\n");
  return text.length > max ? `${text.slice(0, max)} [...cut]` : text;
}
