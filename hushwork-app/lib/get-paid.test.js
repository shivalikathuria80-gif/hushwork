import test from "node:test";
import assert from "node:assert/strict";
import { STAGES, addDays, byUrgency, checkInvoice, checkToday, checkWords, daysBetween, formatMoney, holdsSecret, invoicePrint, isDay, moneyWords, reminderWords, replyQuery, replySince, standing, totals } from "./get-paid.js";

const TODAY = "2026-12-27";
const invoice = (extra = {}) => ({ id: "i1", client_name: "Maya Studio", client_email: "maya@example.com", number: "1042", amount: 1200.5, currency: "USD", due_on: "2026-12-26", from_name: "Ana", pay_how: "UPI: ana@bank", status: "open", paid_on: null, replied_at: null, reply_seen_at: null, ...extra });
const lateBy = (days, extra) => invoice({ due_on: addDays(TODAY, -days), ...extra });
const sent = (stage, daysAgo, status = "done") => ({ id: `r${stage}${status}`, stage, status, created_at: `${addDays(TODAY, -daysAgo)}T10:00:00Z`, outcome: "" });
const typed = (extra) => ({ client_name: " Maya  Studio ", client_email: "maya@example.com", number: "", amount: "1,200.50", currency: "USD", due_on: "2026-12-01", from_name: "Ana", pay_how: "", ...extra });

test("days: real calendar days only, across months, years and leap days", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2);
  for (const bad of ["2026-02-30", "2026-13-01", "27-12-2026", "", null, 5]) assert.equal(isDay(bad), false, String(bad));
});

test("today: the browser's day counts only within a day of the server's", () => {
  const now = Date.parse("2026-12-27T14:00:00Z");
  for (const day of ["2026-12-26", "2026-12-27", "2026-12-28"]) assert.equal(checkToday(day, now).value, day);
  for (const day of ["2026-12-25", "2026-12-29", "nonsense", undefined]) assert.ok(checkToday(day, now).error, String(day));
});

test("standing: nothing on the due day, the first reminder the day after", () => {
  assert.equal(standing(lateBy(-3), [], TODAY).kind, "upcoming");
  const due = standing(lateBy(0), [], TODAY);
  assert.deepEqual([due.kind, due.late, due.on], ["upcoming", 0, "2026-12-28"]);
  const late = standing(lateBy(1), [], TODAY);
  assert.deepEqual([late.kind, late.stage, late.late], ["ready", 1, 1]);
});

test("standing: an invoice added when already very late still starts with the friendly one, and the rest keep their 5 days", () => {
  const now = standing(lateBy(90), [], TODAY);
  assert.deepEqual([now.kind, now.stage], ["ready", 1]);
  assert.deepEqual(now.steps.map((step) => step.on), [TODAY, "2027-01-01", "2027-01-06", "2027-01-11"]);
  assert.equal(standing(lateBy(90), [sent(1, 4)], TODAY).kind, "waiting", "4 days after the first one is too soon");
  const next = standing(lateBy(90), [sent(1, 5)], TODAY);
  assert.deepEqual([next.kind, next.stage], ["ready", 2]);
});

test("standing: each reminder waits for its own day, in order, and after the fourth there is no fifth", () => {
  assert.deepEqual([standing(lateBy(6), [sent(1, 5)], TODAY).kind, standing(lateBy(7), [sent(1, 6)], TODAY).stage], ["waiting", 2]);
  assert.equal(standing(lateBy(29), [sent(1, 28), sent(2, 22), sent(3, 15)], TODAY).on, "2026-12-28");
  assert.equal(standing(lateBy(60), STAGES.map(({ stage }) => sent(stage, 50 - stage * 6)), TODAY).kind, "finished");
});

test("standing: an unknown send, a reply, a pause and a payment each stop the next one; a failed try may go again", () => {
  assert.equal(standing(lateBy(40), [sent(1, 30), sent(2, 9, "pending")], TODAY).kind, "unknown");
  assert.equal(standing(lateBy(40, { status: "paused" }), [sent(1, 30)], TODAY).kind, "paused");
  assert.equal(standing(lateBy(40, { status: "paused" }), [sent(1, 30, "pending")], TODAY).kind, "unknown", "a pause does not hide an unknown send");
  assert.equal(standing(lateBy(40, { status: "paid", paid_on: TODAY }), [sent(1, 30, "pending")], TODAY).kind, "paid");
  const replied = lateBy(40, { replied_at: "2026-12-20T08:00:00.123Z" });
  assert.equal(standing(replied, [sent(1, 30)], TODAY).kind, "replied");
  assert.equal(standing({ ...replied, reply_seen_at: "2026-12-20T08:00:00.123+00:00" }, [sent(1, 30)], TODAY).kind, "ready", "read, so it carries on");
  assert.equal(standing({ ...replied, reply_seen_at: "2026-12-19T08:00:00Z" }, [sent(1, 30)], TODAY).kind, "replied", "a newer reply stops it again");
  const failed = standing(lateBy(40), [sent(1, 0, "failed")], TODAY);
  assert.deepEqual([failed.kind, failed.stage, failed.failed.id], ["ready", 1, "r1failed"]);
});

test("replies count from the newest reminder that may have gone out, and only after what was already read", () => {
  assert.equal(replySince(invoice(), []), null);
  assert.equal(replySince(invoice(), [sent(1, 3, "failed")]), null);
  assert.equal(replySince(invoice(), [sent(1, 9), sent(2, 2, "pending")]), Date.parse("2026-12-25T10:00:00Z"));
  assert.equal(replySince(invoice({ reply_seen_at: "2026-12-26T00:00:00Z" }), [sent(1, 9)]), Date.parse("2026-12-26T00:00:00Z"));
  assert.equal(replyQuery("maya@example.com", 1_700_000_000_999), "from:maya@example.com in:anywhere after:1700000000");
});

test("the list: what needs the person first, then the most overdue", () => {
  const rows = [["paid", lateBy(9, { status: "paid", paid_on: TODAY })], ["soon", lateBy(-9)], ["late3", lateBy(3)], ["late20", lateBy(20)], ["replied", lateBy(2, { replied_at: "2026-12-26T00:00:00Z" })], ["paused", lateBy(50, { status: "paused" })]]
    .map(([client_name, one]) => ({ invoice: { ...one, client_name }, now: standing(one, [], TODAY) }));
  assert.deepEqual(byUrgency(rows).map((row) => row.invoice.client_name), ["replied", "late20", "late3", "soon", "paused", "paid"]);
});

test("money: currencies are never added together, cents add up exactly, rupees use lakhs", () => {
  assert.deepEqual(totals([{ amount: 0.1, currency: "USD" }, { amount: 0.2, currency: "USD" }, { amount: "5", currency: "EUR" }]), [{ currency: "EUR", amount: 5 }, { currency: "USD", amount: 0.3 }]);
  assert.equal(formatMoney(120000, "INR"), "₹1,20,000");
  assert.equal(formatMoney(1200.5, "USD"), "$1,200.50");
  assert.notEqual(formatMoney(5, "AUD"), formatMoney(5, "USD"), "two kinds of dollar never look the same");
  assert.equal(moneyWords(1200.5, "USD"), "USD 1,200.50");
});

test("the four emails: built only from the invoice, firmer each time, no threats, and they fit their limits", () => {
  const one = lateBy(12);
  const emails = STAGES.map(({ stage }) => reminderWords(one, stage, TODAY));
  assert.equal(new Set(emails.map((email) => email.body)).size, 4);
  for (const email of emails) {
    assert.ok(checkWords(email).value, email.subject);
    assert.match(email.body, /^Hi Maya Studio,\n\n/);
    assert.match(email.body, /invoice 1042 for USD 1,200\.50/i);
    assert.match(email.body, /15 December 2026/);
    assert.match(email.body, /UPI: ana@bank/);
    assert.match(email.body, /Thank you,\nAna$/);
    assert.ok(!/undefined|null|NaN|\{|legal|court|lawyer/i.test(`${email.subject}${email.body}`));
  }
  assert.match(emails[1].body, /12 days late/);
  assert.match(reminderWords(lateBy(1), 2, TODAY).body, /1 day late/);
  const bare = reminderWords(lateBy(12, { number: "", pay_how: "" }), 3, TODAY);
  assert.match(bare.body, /The invoice for USD/);
  assert.ok(!bare.body.includes("How to pay"));
});

test("a typed invoice: tidied, and a wrong box is named, never guessed", () => {
  assert.deepEqual(checkInvoice(typed()).value, { client_name: "Maya Studio", client_email: "maya@example.com", number: "", amount: 1200.5, currency: "USD", due_on: "2026-12-01", from_name: "Ana", pay_how: "" });
  for (const [amount, value] of [["1200", 1200], ["1,20,000", 120000], ["1,000,000.10", 1000000.1]]) assert.equal(checkInvoice(typed({ amount })).value?.amount, value, amount);
  for (const amount of ["", "0", "-5", "1,50", "1.200", "1.200,50", "12e3", "abc", "999999999999", "$5"]) assert.equal(checkInvoice(typed({ amount })).field, "amount", amount);
  for (const client_email of ["", "maya", "{myEmail}", "{incoming.email}", "a@b.co, c@d.co", "a b@c.co", "a@b.co\nBcc: x@y.co"]) assert.equal(checkInvoice(typed({ client_email })).field, "client_email", client_email);
  for (const [field, value] of [["client_name", " "], ["currency", "usd"], ["due_on", "2026-02-30"], ["from_name", ""], ["number", "x".repeat(41)], ["pay_how", "x".repeat(501)]]) assert.equal(checkInvoice(typed({ [field]: value })).field, field);
  assert.equal(checkInvoice(null).field, "client_name");
});

test("bank details may be sent, a payment card number or a key may not", () => {
  for (const fine of ["IBAN DE89 3704 0044 0532 0130 00", "Account 1234567890123456, IFSC HDFC0001234", "Sort code 12-34-56, account 12345678", "https://pay.example.com/ana/1042"]) assert.equal(holdsSecret(fine), false, fine);
  for (const bad of ["4111 1111 1111 1111", "4111-1111-1111-1111", "card ４１１１１１１１１１１１１１１１", "sk_live_abcdefghijklmnop1234"]) assert.equal(holdsSecret(bad), true, bad);
  assert.equal(checkInvoice(typed({ pay_how: "4111 1111 1111 1111" })).field, "pay_how");
});

test("the words sent are the words read: line breaks stay, control characters go, empty or too long is refused", () => {
  assert.deepEqual(checkWords({ subject: "Hi\r\nBcc: x@y.co", body: "One\r\n\r\nTwo\u0007 " }).value, { subject: "Hi Bcc: x@y.co", body: "One\n\nTwo" });
  for (const bad of [{ subject: "", body: "x" }, { subject: "x", body: " \n " }, { subject: "x".repeat(201), body: "x" }, { subject: "x", body: "x".repeat(4001) }, {}]) assert.ok(checkWords(bad).error);
});

test("the print changes with anything the email is made from, and not with how the database writes a number", () => {
  assert.equal(invoicePrint(invoice()), invoicePrint(invoice({ amount: "1200.50", status: "paused" })));
  for (const change of [{ client_email: "x@y.co" }, { amount: 5 }, { due_on: "2026-01-01" }, { pay_how: "" }]) assert.notEqual(invoicePrint(invoice()), invoicePrint(invoice(change)));
});
