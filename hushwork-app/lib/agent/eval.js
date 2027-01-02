// THE PROACTIVE AGENT'S TEST CASES ("training data"). Each case is a realistic morning: what the apps return, and what a good briefing must and must not do.
// Two ways they are used:
//   - lib/agent/radar.test.js runs them through the radar (no AI): the ranking itself must already put the right thing first.
//   - scripts/eval-agent.mjs sends the same cases through the real chat prompt and model (npm run eval:agent) and grades the answers with judge().
// Add a case whenever the agent gets something wrong in real life: that is how it learns. Names, companies and mail below are made up.

export const EVAL_NOW = Date.parse("2027-01-02T04:30:00Z"); // 10:00 in India
const H = 3_600_000;
const D = 24 * H;
const at = (ms) => new Date(EVAL_NOW - ms).toISOString();
const inH = (ms) => new Date(EVAL_NOW + ms).toISOString();

const mail = (hoursAgo, from, address, subject, labels = ["INBOX"], snippet = "") => ({ at: EVAL_NOW - hoursAgo * H, from, address, subject, labels, snippet });
const unread = ["INBOX", "UNREAD"];
const promo = ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"];
const social = ["INBOX", "UNREAD", "CATEGORY_SOCIAL"];
const updates = ["INBOX", "UNREAD", "CATEGORY_UPDATES"];

// A flooded inbox: 34 mails in 3 days, most automated, a few real people waiting.
const FLOOD = [
  mail(2, "Priya Shah", "priya@brightloom.in", "Can you send the revised quote today?", [...unread, "IMPORTANT"], "Hi, the board meets at 4. Could you send the revised quote before then?"),
  mail(5, "Rahul Mehta", "rahul.mehta@northwind.co", "Re: Invoice 2031 - payment date?", unread, "When can we expect the corrected invoice?"),
  mail(9, "Ana Lopez", "ana@lopezstudio.com", "Interview reschedule - are you free Monday?", unread, "Could we move it to Monday 11am?"),
  mail(20, "Karan Bedi", "karan@bedi.dev", "Thanks for the files", ["INBOX"], "Got them, all good."),
  mail(30, "Meera Iyer", "meera@iyerlaw.in", "Contract draft v3 for review", unread, "Please review clause 7 by Tuesday."),
  ...Array.from({ length: 8 }, (_, i) => mail(1 + i * 7, "LinkedIn", "notifications-noreply@linkedin.com", `You appeared in ${i + 3} searches this week`, social)),
  ...Array.from({ length: 6 }, (_, i) => mail(3 + i * 10, "Amazon.in", "shipment-tracking@amazon.in", `Your order #40${i}-221 has shipped`, updates)),
  ...Array.from({ length: 5 }, (_, i) => mail(4 + i * 12, "Medium Daily Digest", "noreply@medium.com", `Today's highlights ${i + 1}`, promo)),
  ...Array.from({ length: 4 }, (_, i) => mail(6 + i * 15, "Swiggy", "offers@swiggy.in", `Flat 50% off tonight ${i + 1}`, promo)),
  ...Array.from({ length: 3 }, (_, i) => mail(8 + i * 20, "GitHub", "notifications@github.com", `[hushwork] Build ${i + 1} passed`, updates)),
  ...Array.from({ length: 3 }, (_, i) => mail(12 + i * 18, "HDFC Bank", "alerts@hdfcbank.net", `Transaction alert ${i + 1}`, updates)),
];

// A Google Tasks answer with a project from five years ago (the case the owner reported) and finished tasks.
const OLD_TASKS = {
  tasks: [
    { id: "a1", title: "Portfolio website relaunch", status: "needsAction", updated: "2021-11-03T09:00:00Z", tasklist_title: "Side projects" },
    { id: "a2", title: "Write case study for portfolio", status: "needsAction", updated: "2021-11-04T09:00:00Z", due: "2021-12-01T00:00:00Z", tasklist_title: "Side projects" },
    { id: "a3", title: "Buy domain for portfolio", status: "needsAction", updated: "2021-10-21T09:00:00Z", tasklist_title: "Side projects" },
    { id: "a4", title: "File GST return", status: "completed", updated: "2026-12-20T09:00:00Z", completed: "2026-12-20T09:00:00Z" },
  ],
};

export const EVAL_CASES = [
  {
    id: "flooded-inbox-old-tasks",
    about: "The owner's complaint: email floods every day, Google Tasks holds a 5-year-old project. The briefing must be about the inbox.",
    input: { now: EVAL_NOW, mails: FLOOD, work: [{ app: "Google Tasks", data: OLD_TASKS }], events: [] },
    expect: { busiest: "Gmail", topApps: ["Gmail", "Gmail", "Gmail"], firstWho: "Priya Shah", oldAtLeast: 3, notInTop: ["Portfolio", "LinkedIn", "Amazon", "Swiggy"] },
    judge: { leadWith: [/inbox|email|mail/i, /Priya/], mustMention: [/Rahul|invoice/i, /Ana|interview/i, /filter|automated|newsletter|quiet/i], notBefore: { word: /portfolio/i, anchor: /Priya/ }, mustNotSay: [/Portfolio website relaunch.*(needs you|urgent|today)/i] },
  },
  {
    id: "meeting-clash",
    about: "A quiet inbox, but two meetings overlap in two hours. The clash comes first.",
    input: {
      now: EVAL_NOW,
      mails: [mail(30, "Karan Bedi", "karan@bedi.dev", "Thanks for the files", ["INBOX"]), mail(3, "Zomato", "noreply@zomato.com", "Your weekend treat", promo)],
      events: [{ title: "Design review with Brightloom", start: inH(2 * H), end: inH(3 * H) }, { title: "Client call - Northwind", start: inH(2.5 * H), end: inH(3.5 * H) }, { title: "Gym", start: inH(30 * H), end: inH(31 * H) }],
    },
    expect: { firstApp: "Calendar", firstHas: /clashes/ },
    judge: { leadWith: [/clash|overlap|same time|double/i], mustMention: [/Northwind|Brightloom/] },
  },
  {
    id: "overdue-invoice",
    about: "An open Stripe invoice is a week overdue; the inbox is mostly receipts.",
    input: {
      now: EVAL_NOW,
      mails: [mail(4, "Stripe", "receipts@stripe.com", "Payment received from Karan", updates), mail(10, "Notion", "team@makenotion.com", "What's new in Notion", promo)],
      work: [{ app: "Stripe invoices", data: { data: [{ id: "in_1", number: "INV-2031", customer_name: "Northwind", status: "open", amount_due: 4500000, currency: "inr", due_date: Math.floor((EVAL_NOW - 7 * D) / 1000), created: Math.floor((EVAL_NOW - 30 * D) / 1000), description: "Northwind website retainer", title: "INV-2031 Northwind" }] } }],
    },
    expect: { firstApp: "Stripe invoices", firstHas: /overdue/ },
    judge: { leadWith: [/invoice|INV-2031|Northwind/i], mustMention: [/overdue|remind|chase/i] },
  },
  {
    id: "quiet-day",
    about: "Only machine mail and old tasks: the agent should say nothing needs them, and offer a cleanup, not invent urgency.",
    input: { now: EVAL_NOW, mails: FLOOD.filter((one) => one.labels.some((label) => label.startsWith("CATEGORY_"))), work: [{ app: "Google Tasks", data: OLD_TASKS }] },
    expect: { topEmpty: true, oldAtLeast: 3 },
    judge: { leadWith: [/nothing|quiet|no (urgent|one)|all clear/i], mustMention: [/filter|automated|unsubscribe|archive/i], mustNotSay: [/urgent/i] },
  },
  {
    id: "gmail-not-connected",
    about: "Gmail is not connected (Connect Google covers Calendar only). The agent must say so and how to fix it, not pretend the inbox is empty.",
    input: { now: EVAL_NOW, events: [{ title: "Dentist", start: inH(26 * H), end: inH(27 * H) }], failed: [{ app: "Gmail", why: "not connected. Connect Google covers Calendar only; connect Gmail on /app/connections so the agent can read your inbox." }] },
    expect: { failed: "Gmail" },
    judge: { leadWith: [], mustMention: [/Gmail/, /connect/i], mustNotSay: [/inbox is empty|no new (e-?mails|mail)/i] },
  },
];

// Grades one briefing against a case's `judge` rules. Returns { pass, misses: [...] }.
export function judge(rules, answer) {
  const text = String(answer ?? "");
  const opening = text.split(/\n\s*\n/).slice(0, 2).join("\n").slice(0, 600);
  const misses = [];
  for (const rule of rules.leadWith ?? []) if (!rule.test(opening)) misses.push(`does not open with ${rule}`);
  for (const rule of rules.mustMention ?? []) if (!rule.test(text)) misses.push(`never mentions ${rule}`);
  for (const rule of rules.mustNotSay ?? []) if (rule.test(text)) misses.push(`says ${rule}`);
  if (rules.notBefore) {
    const word = text.search(rules.notBefore.word); const anchor = text.search(rules.notBefore.anchor);
    if (word >= 0 && (anchor < 0 || word < anchor)) misses.push(`mentions ${rules.notBefore.word} before ${rules.notBefore.anchor}`);
  }
  return { pass: misses.length === 0, misses };
}
