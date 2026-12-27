// Runs the real server code of Get Paid (lib/get-paid-core.js) with a pretend database and a pretend Composio: what is sent, how often, and what stops it.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { GMAIL_TOOL, fakeComposio, makeFakeSupabase } from "./test-server-support.js";
import { addDays, invoicePrint, reminderWords } from "./get-paid.js";

process.env["COMPOSIO" + "_API_KEY"] = "ak_test_key_not_real";
const { GET_PAID_SAYS, checkReplies, sendReminder, settleReminder } = await import("./get-paid-core.js");

const TODAY = new Date().toISOString().slice(0, 10);
const DAY = 86_400_000;
const FETCH_TOOL = (mails = []) => ({ inputs: { query: {}, max_results: {} }, answer: { successful: true, data: { messages: mails } } });
const mail = (daysAgo, extra = {}) => ({ messageId: `m${daysAgo}abcdef`, threadId: "thread123", sender: "Maya <maya@example.com>", subject: "Re: your invoice", messageTimestamp: new Date(Date.now() - daysAgo * DAY).toISOString(), ...extra });

function setup({ late = 40, stages = [], invoice = {}, rpc } = {}) {
  const user = randomUUID();
  const supabase = makeFakeSupabase({ asUser: user, extra: ["invoices", "invoice_reminders"], ...(rpc ? { rpc } : {}) });
  supabase.now = () => Date.now();
  supabase.defaults = { invoice_reminders: { status: "pending", outcome: "" } };
  // the two rules of supabase/invoices.sql that matter for sending: once per stage, and only on an open invoice
  supabase.refuse = { invoice_reminders: (row, table) => (table.some((one) => one.invoice_id === row.invoice_id && one.stage === row.stage && one.status !== "failed") ? "23505" : supabase.tables.invoices.find((one) => one.id === row.invoice_id)?.status !== "open" ? "42501" : "") };
  const one = { id: randomUUID(), user_id: user, client_name: "Maya", client_email: "maya@example.com", number: "7", amount: 100, currency: "USD", due_on: addDays(TODAY, -late), from_name: "Ana", pay_how: "", status: "open", paid_on: null, replied_at: null, reply_seen_at: null, created_at: new Date().toISOString(), ...invoice };
  supabase.tables.invoices.push(one);
  for (const [stage, daysAgo, status = "done", outcome = "x"] of stages) supabase.tables.invoice_reminders.push({ id: randomUUID(), user_id: user, invoice_id: one.id, stage, status, outcome, created_at: new Date(Date.now() - daysAgo * DAY).toISOString() });
  const who = { user: { id: user }, supabase };
  const press = (stage, extra = {}) => sendReminder({ id: one.id, stage, today: TODAY, seen: invoicePrint(one), ...reminderWords(one, stage, TODAY), ...extra }, who);
  return { who, one, press, rows: supabase.tables.invoice_reminders, supabase };
}
async function withApps(tools, run) {
  const apps = fakeComposio({ GMAIL_SEND_EMAIL: GMAIL_TOOL, GMAIL_FETCH_EMAILS: FETCH_TOOL(), ...tools }, { connected: ["gmail"] });
  const log = console.error;
  console.error = () => {};
  try { await run(apps, () => apps.calls.filter((call) => call.path === "/tools/execute/GMAIL_SEND_EMAIL")); } finally { apps.restore(); console.error = log; }
}

test("Approve and send: exactly the words approved, once, to the address on the invoice, and the started record is there before Gmail is asked", async () => {
  await withApps({}, async (apps, sends) => {
    const { press, rows, who, one } = setup();
    let before = "";
    const real = globalThis.fetch;
    globalThis.fetch = (url, init) => { if (String(url).includes("/execute/GMAIL_SEND")) before = rows[0]?.status; return real(url, init); };
    const result = await press(1, { subject: "My subject", body: "Hello\n\nMy own words" });
    globalThis.fetch = real;
    assert.deepEqual(result, { ok: true, to: "maya@example.com" });
    assert.equal(before, "pending");
    assert.deepEqual(sends().map((call) => [call.body.user_id, call.body.arguments]), [[who.user.id, { recipient_email: "maya@example.com", subject: "My subject", body: "Hello\n\nMy own words" }]]);
    assert.deepEqual(rows.map((row) => [row.stage, row.status, row.recipient, row.invoice_id]), [[1, "done", "maya@example.com", one.id]]);
    assert.ok(!apps.calls.some((call) => call.path.includes("FETCH")), "nothing was sent before, so there is no reply to look for");
    assert.equal((await press(1)).error, GET_PAID_SAYS.notDue, "the same one cannot go again");
    assert.equal((await press(2)).error, GET_PAID_SAYS.notDue, "and the next one waits 5 days");
    assert.equal(sends().length, 1);
  });
});

test("a double click sends one email", async () => {
  await withApps({}, async (_, sends) => {
    const { press, rows } = setup();
    const results = await Promise.all([press(1), press(1)]);
    assert.equal(results.filter((one) => one.ok).length, 1);
    assert.equal(results.find((one) => !one.ok).error, GET_PAID_SAYS.twice);
    assert.deepEqual([sends().length, rows.length], [1, 1]);
  });
});

test("nothing is sent when: paused switch, not the person's invoice, changed since read, wrong stage, wrong day, paid, paused, a card number in the text", async () => {
  await withApps({}, async (_, sends) => {
    const base = setup();
    assert.equal((await base.press(1, { seen: "old" })).changed, true);
    assert.equal((await base.press(2)).error, GET_PAID_SAYS.notDue);
    assert.ok((await base.press(1, { today: addDays(TODAY, 5) })).error);
    assert.match((await base.press(1, { body: "4111 1111 1111 1111" })).error, /card number/);
    assert.equal((await sendReminder({ id: base.one.id, stage: 1 }, { ...base.who, user: { id: randomUUID() } })).error, GET_PAID_SAYS.gone);
    assert.equal((await sendReminder(null, base.who)).error, GET_PAID_SAYS.gone);
    for (const invoice of [{ status: "paid", paid_on: TODAY }, { status: "paused" }]) assert.equal((await setup({ invoice }).press(1)).error, GET_PAID_SAYS.notOpen);
    assert.equal((await setup({ late: 0 }).press(1)).error, GET_PAID_SAYS.notDue);
    base.supabase.tables.app_controls = [{ name: "paused", value: true }];
    assert.match((await base.press(1)).error, /paused/);
    assert.equal(sends().length, 0);
  });
});

test("a reply since the last reminder stops the follow-up, even with Send anyway, and is remembered; after 'I read it' the same reply no longer counts", async () => {
  await withApps({ GMAIL_FETCH_EMAILS: FETCH_TOOL([mail(2)]) }, async (apps, sends) => {
    const { press, one, supabase } = setup({ stages: [[1, 10]] });
    const result = await press(2, { sendAnyway: true });
    assert.deepEqual([result.replied, result.reply.subject], [true, "Re: your invoice"]);
    assert.ok(one.replied_at && supabase.tables.invoices[0].replied_at);
    assert.match(apps.calls.find((call) => call.path.includes("execute/GMAIL_FETCH")).body.arguments.query, /^from:maya@example\.com in:anywhere after:\d+$/);
    assert.equal((await press(2)).error, GET_PAID_SAYS.replied);
    assert.equal(sends().length, 0);
    one.reply_seen_at = one.replied_at;
    assert.equal((await press(2)).ok, true);
  });
});

test("an old email, or one the person sent themself, is not a reply", async () => {
  await withApps({ GMAIL_FETCH_EMAILS: FETCH_TOOL([mail(11), mail(1, { labelIds: ["SENT"] })]) }, async () => assert.equal((await setup({ stages: [[1, 10]] }).press(2)).ok, true));
});

test("when the look for a reply fails nothing is sent, unless the person says to send without checking", async () => {
  for (const answer of [500, "drop", { successful: true, data: { messages: [mail(1, { messageTimestamp: undefined })] } }]) {
    await withApps({ GMAIL_FETCH_EMAILS: { ...FETCH_TOOL(), answer } }, async (_, sends) => {
      const { press } = setup({ stages: [[1, 10]] });
      assert.equal((await press(2)).unchecked, true);
      assert.equal((await press(2, { sendAnyway: "yes" })).unchecked, true, "only a real yes counts");
      assert.equal(sends().length, 0);
      assert.equal((await press(2, { sendAnyway: true })).ok, true);
    });
  }
});

test("a dropped connection leaves the reminder unknown: it is not sent again until the person says it was not sent", async () => {
  await withApps({ GMAIL_SEND_EMAIL: { ...GMAIL_TOOL, answer: ["drop", { successful: true, data: {} }] } }, async (_, sends) => {
    const { press, rows, who } = setup();
    assert.equal((await press(1)).unknown, true);
    assert.equal(rows[0].status, "pending");
    assert.equal((await press(1)).error, GET_PAID_SAYS.unknown);
    assert.equal(sends().length, 1);
    assert.deepEqual(await settleReminder({ id: rows[0].id, sent: false }, who), { ok: true });
    assert.equal((await press(1)).ok, true);
    assert.equal(sends().length, 2);
  });
});

test("'It was sent' counts it as sent; an answer is refused while the email may still be on its way, and for someone else's reminder", async () => {
  const { rows, who } = setup({ stages: [[1, 0, "pending", ""]] });
  assert.equal((await settleReminder({ id: rows[0].id, sent: false }, who)).error, GET_PAID_SAYS.tooSoon);
  rows[0].created_at = new Date(Date.now() - 61_000).toISOString();
  assert.ok((await settleReminder({ id: rows[0].id }, who)).error, "sent must be said");
  assert.ok((await settleReminder({ id: rows[0].id, sent: true }, { ...who, user: { id: randomUUID() } })).error);
  assert.deepEqual(await settleReminder({ id: rows[0].id, sent: true }, who), { ok: true });
  assert.equal(rows[0].status, "done");
});

test("a clear no from Gmail is marked failed and can be tried again; a missing sign-in says to connect Gmail", async () => {
  await withApps({ GMAIL_SEND_EMAIL: { ...GMAIL_TOOL, answer: [{ successful: false, error: "No connected account found" }, { successful: true }] } }, async () => {
    const { press, rows } = setup();
    const result = await press(1);
    assert.equal(result.connect, true);
    assert.deepEqual([rows[0].status, rows[0].outcome], ["failed", GET_PAID_SAYS.gmail]);
    assert.equal((await press(1)).ok, true);
  });
});

test("reminders share the 3 a minute allowance of all sent actions, in memory and in the database", async () => {
  await withApps({}, async (_, sends) => {
    const asked = [];
    const { press, rows } = setup({ rpc: (name, args) => { asked.push([name, args.p_bucket, args.p_per_minute, args.p_per_day]); return { data: asked.length > 1 ? "limit_day" : "ok", error: null }; } });
    assert.equal((await press(1)).ok, true);
    rows.length = 0;
    assert.match((await press(1)).error, /today's limit for sent actions/);
    assert.deepEqual(asked[0], ["take_usage", "action", 3, 15]);
    const memory = setup();
    for (let turn = 0; turn < 3; turn += 1) { assert.equal((await memory.press(1)).ok, true); memory.rows.length = 0; }
    assert.equal((await memory.press(1)).error, GET_PAID_SAYS.minute);
    assert.equal(sends().length, 4);
  });
});

test("Check for replies: only invoices that had a reminder, and it says who wrote", async () => {
  await withApps({ GMAIL_FETCH_EMAILS: FETCH_TOOL([mail(2)]) }, async (apps) => {
    assert.deepEqual(await checkReplies(setup().who), { ok: true, checked: 0, replied: [], left: 0 });
    assert.equal(apps.calls.length, 0);
    const { who, one } = setup({ stages: [[1, 10]] });
    assert.deepEqual((await checkReplies(who)).replied, ["Maya"]);
    assert.ok(one.replied_at);
  });
  await withApps({ GMAIL_FETCH_EMAILS: { ...FETCH_TOOL(), answer: 500 } }, async () => assert.match((await checkReplies(setup({ stages: [[1, 10]] }).who)).error, /Could not check/));
});
