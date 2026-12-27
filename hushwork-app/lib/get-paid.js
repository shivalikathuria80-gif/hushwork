// GET PAID: the rules of the /app/get-paid page as plain code (no database, no browser, no AI), so the page, the server and the tests all use the same
// ones. Which reminder is due, what it says, how the list is sorted, and what a typed invoice must look like. The sending is in lib/get-paid-core.js.
//
// The four reminders go out in order, each firmer than the last, and never closer together than GAP_DAYS. An invoice added when it is already very late
// still starts with the friendly one: the client has not heard from the person through Hushwork yet.
import { checkTarget, findAction } from "./connectors/composio-actions.js";
import { looksSensitive } from "./ai/plan.js";
import { tidyText } from "./validate.js";

export const STAGES = [
  { stage: 1, after: 1, name: "Friendly nudge" },
  { stage: 2, after: 7, name: "Follow-up" },
  { stage: 3, after: 14, name: "Firm reminder" },
  { stage: 4, after: 30, name: "Final reminder" },
];
export const GAP_DAYS = 5;
export const INVOICE_LIMITS = { name: 80, number: 40, payHow: 500, subject: 200, body: 4000, invoices: 200 };
export const CURRENCIES = ["USD", "INR", "EUR", "GBP", "AUD", "CAD", "AED", "BRL", "CHF", "DKK", "HKD", "JPY", "MXN", "NOK", "NZD", "PHP", "PLN", "SAR", "SEK", "SGD", "ZAR"];
export const INVOICE_SETUP = "Get Paid needs one setup step: paste supabase/invoices.sql into the Supabase SQL Editor and press Run.";

// ---- days (always "2026-12-27" text, the person's own calendar day; counted in UTC so daylight saving never adds or loses one) ----
const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
export const isDay = (day) => typeof day === "string" && DAY.test(day) && Number.isFinite(dayNumber(day)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;
export const addDays = (day, count) => new Date((dayNumber(day) + count) * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const longDay = (day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
export const shortDay = (day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3)}`;

// "Today" comes from the browser (only it knows the person's calendar day), so it is believed only when it is within a day of the server's clock.
export function checkToday(raw, now = Date.now()) {
  const server = new Date(now).toISOString().slice(0, 10);
  return isDay(raw) && Math.abs(daysBetween(server, raw)) <= 1 ? { value: raw } : { error: "Your device's date looks wrong, so Hushwork cannot tell how late this is. Check the date on your device, then reload the page." };
}

// ---- money (counted in whole cents; two currencies are never added together) ----
export function formatMoney(amount, currency) {
  const value = Number(amount);
  const whole = Number.isInteger(value);
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }).format(value);
}
// In an email a bare "$" could be five different currencies, so the code is written out: "USD 1,200.50".
export function moneyWords(amount, currency) {
  const whole = Number.isInteger(Number(amount));
  return `${currency} ${new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(Number(amount))}`;
}
export function totals(invoices) {
  const cents = new Map();
  for (const one of invoices) cents.set(one.currency, (cents.get(one.currency) ?? 0) + Math.round(Number(one.amount) * 100));
  return [...cents.entries()].map(([currency, sum]) => ({ currency, amount: sum / 100 })).sort((a, b) => a.currency.localeCompare(b.currency));
}

// Text that must not go into an email. Bank details are the point of an invoice reminder, so account numbers and IBANs are allowed; what is refused is a
// number that passes the check-digit test of a real payment card (Luhn), and anything that looks like a secret key.
const LONG_NUMBER = /\d(?:[\s.\-/\u00a0]{0,2}\d){12,}/gu;
const IBAN = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g;
function isCard(text) {
  const digits = text.replace(/\D/g, "");
  if (digits.length > 19) return true; // more than an account number: refuse rather than guess
  let sum = 0;
  [...digits].reverse().forEach((digit, index) => { const n = Number(digit) * (index % 2 ? 2 : 1); sum += n > 9 ? n - 9 : n; });
  return sum % 10 === 0;
}
export const holdsSecret = (text) => looksSensitive(String(text ?? "").normalize("NFKC").replace(IBAN, "bank account").replace(LONG_NUMBER, (found) => (isCard(found) ? found : "account number")));

// ---- a typed invoice -> { value } (what is saved) or { error, field } ----
const AMOUNT = /^(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.\d{1,2})?$/; // 1200, 1200.50, 1,200.50 or 1,20,000. "1,50" and "1.200" are refused, not guessed.
const multiline = (raw) => String(raw ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]+/g, " ").split("\n").map((line) => line.trimEnd()).join("\n").replace(/\n{4,}/g, "\n\n\n").trim();

export function checkInvoice(input) {
  const no = (field, error) => ({ field, error });
  const name = tidyText(input?.client_name);
  if (!name) return no("client_name", "Write who owes you, a person or a company.");
  if (name.length > INVOICE_LIMITS.name) return no("client_name", `Use ${INVOICE_LIMITS.name} characters or fewer for the client's name.`);
  const email = checkTarget({ ...findAction("gmail_send"), selfAllowed: false }, input?.client_email);
  if (email.error) return no("client_email", "Write the client's email address, like name@example.com.");
  const number = tidyText(input?.number);
  if (number.length > INVOICE_LIMITS.number) return no("number", `Use ${INVOICE_LIMITS.number} characters or fewer for the invoice number.`);
  const typed = String(input?.amount ?? "").trim();
  const amount = Number(typed.replaceAll(",", ""));
  if (!AMOUNT.test(typed) || !(amount > 0)) return no("amount", "Write the amount as a number, like 1200 or 1,200.50.");
  if (amount >= 1e11) return no("amount", "That amount is too big for Hushwork to keep.");
  if (!CURRENCIES.includes(input?.currency)) return no("currency", "Pick a currency from the list.");
  if (!isDay(input?.due_on) || input.due_on < "2000-01-01" || input.due_on > "2100-12-31") return no("due_on", "Pick the day the invoice was due.");
  const from = tidyText(input?.from_name);
  if (!from) return no("from_name", "Write your name, the way you sign an email.");
  if (from.length > INVOICE_LIMITS.name) return no("from_name", `Use ${INVOICE_LIMITS.name} characters or fewer for your name.`);
  const payHow = multiline(input?.pay_how);
  if (payHow.length > INVOICE_LIMITS.payHow) return no("pay_how", `Use ${INVOICE_LIMITS.payHow} characters or fewer for how to pay you.`);
  if (holdsSecret(payHow)) return no("pay_how", "That looks like it holds a payment card number or a secret key. Use a bank account, a payment link or a UPI ID instead.");
  return { value: { client_name: name, client_email: email.value, number, amount, currency: input.currency, due_on: input.due_on, from_name: from, pay_how: payHow } };
}

// The words the person approved, exactly as they read them (only tidied line ends). Returns { value: { subject, body } } or { error }.
export function checkWords(input) {
  const subject = tidyText(input?.subject);
  const body = multiline(input?.body);
  if (!subject) return { error: "Write a subject for the email." };
  if (subject.length > INVOICE_LIMITS.subject) return { error: `Use ${INVOICE_LIMITS.subject} characters or fewer for the subject.` };
  if (!body) return { error: "The email is empty. Write something first." };
  if (body.length > INVOICE_LIMITS.body) return { error: `Use ${INVOICE_LIMITS.body} characters or fewer for the email.` };
  if (holdsSecret(subject) || holdsSecret(body)) return { error: "That looks like it holds a payment card number or a secret key, so it was not sent. Remove it and try again." };
  return { value: { subject, body } };
}

// Everything on the invoice that the email or its address is made from. The page hands back the one it showed; if the saved invoice says something else
// now (changed in another tab), nothing is sent.
export const invoicePrint = (one) => JSON.stringify([one.client_name, one.client_email, one.number, Number(one.amount), one.currency, one.due_on, one.from_name, one.pay_how]);

// ---- where an invoice stands today ----
// reminders: this invoice's rows, any order. Returns { kind, late, stage?, on?, sent, steps, pending?, failed? }
//   paid | paused
//   unknown   a reminder was started and its end was never seen: the person says whether it was sent
//   replied   the client wrote back after a reminder: reminders stop until the person says carry on
//   ready     reminder `stage` can go out now
//   waiting   late, the next one is not due before `on`
//   finished  all four were sent
//   upcoming  not late yet
export function standing(invoice, reminders, today) {
  const late = daysBetween(invoice.due_on, today);
  const newest = [...reminders].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const done = newest.filter((one) => one.status === "done");
  const pending = newest.find((one) => one.status === "pending");
  const sent = done.length;
  const stage = done.reduce((top, one) => Math.max(top, one.stage), 0) + 1;
  // The planned day of every step: the real day for a sent one; otherwise its own day, or GAP_DAYS after the one before it.
  let previous = "";
  const steps = STAGES.map((step) => {
    const gone = done.find((one) => one.stage === step.stage);
    let on = gone ? String(gone.created_at).slice(0, 10) : addDays(invoice.due_on, step.after);
    if (!gone && previous && daysBetween(previous, on) < GAP_DAYS) on = addDays(previous, GAP_DAYS);
    if (!gone && step.stage >= stage && on < today) on = today; // it cannot go out in the past
    previous = on;
    return { ...step, on, sent: Boolean(gone) };
  });
  const base = { late, sent, steps };
  if (invoice.status === "paid") return { ...base, kind: "paid" };
  if (pending) return { ...base, kind: "unknown", stage: pending.stage, pending };
  if (invoice.status === "paused") return { ...base, kind: "paused" };
  if (invoice.replied_at && (!invoice.reply_seen_at || Date.parse(invoice.replied_at) > Date.parse(invoice.reply_seen_at))) return { ...base, kind: "replied", stage };
  if (stage > STAGES.length) return { ...base, kind: "finished" };
  const next = steps[stage - 1];
  const last = newest[0]?.status === "failed" && newest[0].stage === stage ? { failed: newest[0] } : {};
  if (next.on <= today && late >= next.after) return { ...base, ...last, kind: "ready", stage, on: next.on };
  return { ...base, kind: late > 0 ? "waiting" : "upcoming", stage, on: next.on };
}

// Replies count from the last reminder that may have gone out, and only after what the person already read. Milliseconds, or null when nothing was sent.
export function replySince(invoice, reminders) {
  const sent = reminders.filter((one) => one.status !== "failed").map((one) => Date.parse(one.created_at)).filter(Number.isFinite);
  if (!sent.length) return null;
  return Math.max(...sent, invoice.reply_seen_at ? Date.parse(invoice.reply_seen_at) : 0);
}

const URGENCY = ["unknown", "replied", "ready", "finished", "waiting", "upcoming", "paused", "paid"];
export const NEEDS_YOU = new Set(["unknown", "replied", "ready"]);
// rows: [{ invoice, now }]. What needs the person first; inside each group the latest-to-be-paid first (paid ones: newest first).
export const byUrgency = (rows) => [...rows].sort((a, b) => URGENCY.indexOf(a.now.kind) - URGENCY.indexOf(b.now.kind)
  || (a.now.kind === "paid" ? String(b.invoice.paid_on).localeCompare(String(a.invoice.paid_on)) : a.invoice.due_on.localeCompare(b.invoice.due_on))
  || a.invoice.client_name.localeCompare(b.invoice.client_name));

// ---- the words of the four reminders: fixed templates filled in from the invoice, nothing invented, all of it editable before it is sent ----
export function reminderWords(invoice, stage, today) {
  const what = invoice.number ? `invoice ${invoice.number}` : "the invoice";
  const money = moneyWords(invoice.amount, invoice.currency);
  const due = longDay(invoice.due_on);
  const late = Math.max(1, daysBetween(invoice.due_on, today));
  const lateWords = `${late} ${late === 1 ? "day" : "days"} late`;
  const What = what[0].toUpperCase() + what.slice(1);
  const middle = {
    1: [`A quick note that ${what} for ${money} was due on ${due}. It may simply have slipped through.`, "If you have already paid, thank you, and please ignore this email."],
    2: [`I am following up on ${what} for ${money}. It was due on ${due} and is now ${lateWords}.`, "Could you let me know when I can expect the payment?"],
    3: [`${What} for ${money} was due on ${due} and is now ${lateWords}. I have not received the payment yet.`, "Please pay it this week, or reply with the date it will be paid. If something about the invoice is not right, tell me and I will sort it out."],
    4: [`This is my final email reminder about ${what} for ${money}. It was due on ${due} and is now ${lateWords}.`, "Please pay it within 7 days. If there is a reason you cannot, reply to this email so we can agree on what happens next."],
  }[stage];
  const subject = {
    1: `Quick reminder: ${what} for ${money}`,
    2: `Following up: ${what} for ${money}`,
    3: `Payment overdue: ${what} for ${money}`,
    4: `Final reminder: ${what} for ${money}`,
  }[stage];
  return { subject, body: [`Hi ${invoice.client_name},`, middle[0], ...(invoice.pay_how ? [`How to pay:\n${invoice.pay_how}`] : []), middle[1], `Thank you,\n${invoice.from_name}`].join("\n\n") };
}

// The Gmail search for a reply from one client since `sinceMs` (the addresses were checked when they were typed: no spaces or quotes). Spam is searched
// too, because a reply that landed there is still a reply.
export const replyQuery = (email, sinceMs) => `from:${email} in:anywhere after:${Math.floor(sinceMs / 1000)}`;
