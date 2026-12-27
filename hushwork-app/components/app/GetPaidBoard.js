"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Icon } from "../icons";
import { Btn } from "../ui";
import { GetPaidFallback } from "./GetPaidFallback";
import InvoiceForm from "./InvoiceForm";
import { NEEDS_YOU, byUrgency, formatMoney, invoicePrint, longDay, reminderWords, shortDay, standing, totals } from "@/lib/get-paid";
import { changeInvoice, checkReplies, deleteInvoice, sendReminder, settleReminder } from "@/lib/actions/get-paid";

// "Get paid": the browser half. One list, the most urgent invoice first and already open, showing the exact email that will be sent. The rules (what is
// due, what it says) are in lib/get-paid.js; the server checks every one of them again before anything leaves.

// The person's own calendar day. null on the server and on the first paint, so both render the same HTML.
const readDay = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
const watchDay = (notify) => {
  const id = setInterval(notify, 60_000);
  document.addEventListener("visibilitychange", notify);
  return () => { clearInterval(id); document.removeEventListener("visibilitychange", notify); };
};
const useToday = () => useSyncExternalStore(watchDay, readDay, () => null);

async function call(run) {
  try {
    return await run();
  } catch (problem) {
    unstable_rethrow(problem);
    return { error: "Could not reach Hushwork. Check your connection, then reload the page to see what happened." };
  }
}

const days = (count) => `${count} ${count === 1 ? "day" : "days"}`;
const gmailSearch = (email) => `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(`from:${email}`)}`;

// What each standing says in the list: [words, colour].
function chip(now, invoice) {
  switch (now.kind) {
    case "unknown": return ["Did it go out?", "border-warning/60 text-warning"];
    case "replied": return ["Client replied", "border-accent-edge bg-accent-subtle text-accent-text"];
    case "ready": return ["Reminder ready", "border-accent-edge bg-accent-subtle text-accent-text"];
    case "finished": return ["All 4 sent", "border-line-strong text-mute"];
    case "waiting": return [`Next on ${shortDay(now.on)}`, "border-line-strong text-mute"];
    case "paused": return ["Paused", "border-line-strong text-mute"];
    case "paid": return [`Paid ${shortDay(invoice.paid_on)}`, "border-success/50 text-success"];
    default: return ["Not due yet", "border-line-strong text-mute"];
  }
}
const lateWords = (late) => (late > 0 ? `${days(late)} late` : late === 0 ? "Due today" : `Due in ${days(-late)}`);

function Alert({ children }) {
  return <p role="alert" className="flex items-start gap-2 rounded-xl border border-error px-3 py-2 text-sm"><Icon name="CircleAlert" className="mt-0.5 shrink-0 text-error" /><span>{children}</span></p>;
}

// The four reminders of one invoice: sent, ready, or the day each one can go out.
function Timeline({ now }) {
  const stopped = now.kind === "paid";
  return (
    <ol aria-label="Reminders" className="grid gap-x-3 gap-y-3 sm:grid-cols-4">
      {now.steps.map((step) => {
        const current = !stopped && step.stage === now.stage && ["ready", "unknown"].includes(now.kind);
        const words = step.sent ? `Sent ${shortDay(step.on)}` : stopped ? "Not needed" : now.kind === "unknown" && current ? "Not sure" : now.kind === "ready" && current ? "Ready now" : ["paused", "replied", "unknown"].includes(now.kind) ? "On hold" : `From ${shortDay(step.on)}`;
        return (
          <li key={step.stage} aria-current={current ? "step" : undefined} className="flex items-center gap-3 sm:block">
            <span aria-hidden="true" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums sm:mb-2 ${step.sent ? "border-accent bg-accent text-on-accent" : current ? "border-accent-text text-accent-text" : "border-line-strong text-mute"}`}>
              {step.sent ? <Icon name="Check" size={12} weight="bold" /> : step.stage}
            </span>
            <span className="flex flex-1 items-baseline justify-between gap-3 text-sm sm:block">
              <span className={`sm:block ${current ? "font-semibold" : "font-medium"}`}>{step.name}</span>
              <span className={`text-[13px] sm:block ${current ? "text-accent-text" : "text-mute"}`}>{words}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// The reminder that is ready: the real email, editable, and the one button that sends it.
function ReadyEmail({ invoice, now, today, onSent }) {
  const [words, setWords] = useState(() => reminderWords(invoice, now.stage, today));
  const [problem, setProblem] = useState(null);
  const [pending, startTransition] = useTransition();
  const id = useId();
  const original = reminderWords(invoice, now.stage, today);
  const edited = words.subject !== original.subject || words.body !== original.body;

  function send(sendAnyway) {
    setProblem(null);
    onSent("", true); // the last "sent" line is about another reminder
    startTransition(async () => {
      const result = await call(() => sendReminder({ id: invoice.id, stage: now.stage, today, seen: invoicePrint(invoice), subject: words.subject, body: words.body, sendAnyway }));
      if (result.ok) onSent(`Reminder ${now.stage} of 4 sent to ${result.to}.`);
      else setProblem(result);
    });
  }
  const shown = problem?.error ?? (now.failed ? `The last try did not go out. ${now.failed.outcome}` : "");

  return (
    <div>
      <div className="overflow-hidden rounded-2xl border border-line-strong bg-surface">
        <p className="flex gap-3 border-b border-line px-4 py-2.5 text-sm"><span className="w-14 shrink-0 text-mute">To</span><span className="min-w-0 break-all">{invoice.client_email}</span></p>
        <div className="field-focus flex items-center gap-3 border-b border-line px-4">
          <label htmlFor={`${id}-subject`} className="w-14 shrink-0 text-sm text-mute">Subject</label>
          <input id={`${id}-subject`} value={words.subject} maxLength={200} disabled={pending} onChange={(event) => setWords({ ...words, subject: event.target.value })} className="h-11 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none!" />
        </div>
        <div className="field-focus rounded-b-2xl">
          <label htmlFor={`${id}-body`} className="sr-only">Email text</label>
          <textarea id={`${id}-body`} value={words.body} maxLength={4000} rows={Math.min(18, words.body.split("\n").length + 2)} disabled={pending} onChange={(event) => setWords({ ...words, body: event.target.value })} className="block w-full resize-y bg-transparent px-4 py-3 text-[15px] leading-relaxed outline-none! [field-sizing:content] max-sm:min-h-64" />
        </div>
      </div>
      <div className="mt-3 space-y-3">
        {shown && <Alert>{shown}{problem?.connect && <> <a href="/app/connections">Open Connections</a></>}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <Btn icon="Send" loading={pending} disabled={!words.subject.trim() || !words.body.trim()} onClick={() => send(false)} className="max-sm:w-full">{problem?.unchecked ? "Check again and send" : "Approve and send"}</Btn>
          {problem?.unchecked && <Btn variant="secondary" disabled={pending} onClick={() => send(true)}>Send without checking</Btn>}
          {edited && <Btn variant="ghost" icon="Undo" disabled={pending} onClick={() => setWords(original)}>Undo my edits</Btn>}
        </div>
        <p className="text-[13px] text-mute">Sent from your Gmail, to this address only.{now.stage > 1 && " Hushwork first checks whether they already replied."}</p>
      </div>
    </div>
  );
}

function InvoicePanel({ row, today, say, onEdit }) {
  const { invoice, now } = row;
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState("");
  const [pending, startTransition] = useTransition();
  function act(name, run, words) {
    setError("");
    say("", true);
    setBusy(name);
    startTransition(async () => {
      const result = await call(run);
      setBusy("");
      if (result.error) setError(result.error);
      else if (words) say(words);
    });
  }
  const change = (name, words) => act(name, () => changeInvoice({ id: invoice.id, change: name, today }), words);
  const button = (name, props) => ({ size: "sm", loading: pending && busy === name, disabled: pending, ...props });
  const first = invoice.client_name;

  return (
    <div className="space-y-5 border-t border-line px-4 pb-5 pt-5 sm:px-6">
      <Timeline now={now} />
      {now.kind === "ready" && <ReadyEmail key={`${now.stage}:${invoicePrint(invoice)}`} invoice={invoice} now={now} today={today} onSent={say} />}
      {now.kind === "unknown" && (
        <div className="rounded-2xl border border-warning/60 p-4">
          <p className="font-semibold">Did reminder {now.stage} go out?</p>
          <p className="mt-1 max-w-[62ch] text-sm text-mute">Hushwork started it but never saw the answer from Gmail. Look in your <a href="https://mail.google.com/mail/u/0/#sent" target="_blank" rel="noopener noreferrer">Gmail Sent folder</a>, then say what you found. It will not be sent again by itself.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn {...button("sent", { variant: "secondary", icon: "Check" })} onClick={() => act("sent", () => settleReminder({ id: now.pending.id, sent: true }))}>It was sent</Btn>
            <Btn {...button("not", { variant: "secondary", icon: "X" })} onClick={() => act("not", () => settleReminder({ id: now.pending.id, sent: false }))}>It was not sent</Btn>
          </div>
        </div>
      )}
      {now.kind === "replied" && (
        <div className="rounded-2xl border border-accent-edge bg-accent-subtle p-4">
          <p className="font-semibold">{first} wrote to you after your last reminder.</p>
          <p className="mt-1 max-w-[62ch] text-sm">Reminders have stopped. Read the email first, then mark the invoice as paid or carry on.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn size="sm" href={gmailSearch(invoice.client_email)} target="_blank" rel="noopener noreferrer" icon="Mail">Read it in Gmail</Btn>
            <Btn {...button("carry-on", { variant: "secondary" })} onClick={() => change("carry-on", `Reminders to ${first} carry on.`)}>I read it, carry on</Btn>
          </div>
        </div>
      )}
      {now.kind === "finished" && <p className="max-w-[62ch] text-[15px]"><b className="font-semibold">All four reminders were sent.</b> <span className="text-mute">Another email is unlikely to help. Call {first}, and agree on a date.</span></p>}
      {now.kind === "waiting" && <p className="text-[15px] text-mute">The next reminder will be ready here on {longDay(now.on)}.</p>}
      {now.kind === "upcoming" && <p className="text-[15px] text-mute">Due on {longDay(invoice.due_on)}. If it is not paid, the first reminder will be ready here on {longDay(now.on)}.</p>}
      {now.kind === "paused" && <p className="text-[15px] text-mute">Reminders are paused for this invoice.</p>}
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {asking ? (
          <>
            <span className="text-sm">Delete this invoice and its reminder history?</span>
            <Btn {...button("delete", { variant: "dark" })} onClick={() => act("delete", () => deleteInvoice({ id: invoice.id }), `The invoice for ${first} was deleted.`)}>Delete invoice</Btn>
            <Btn size="sm" variant="secondary" disabled={pending} onClick={() => setAsking(false)}>Keep it</Btn>
          </>
        ) : (
          <>
            {now.kind !== "paid" && <Btn {...button("paid", { variant: "secondary", icon: "CircleCheck" })} onClick={() => change("paid", `${first} paid ${formatMoney(invoice.amount, invoice.currency)}. Moved to Paid.`)}>Mark as paid</Btn>}
            {now.kind === "paid" && <Btn {...button("open", { variant: "secondary", icon: "Undo" })} onClick={() => change("open", `The invoice for ${first} is open again.`)}>Not paid after all</Btn>}
            {invoice.status === "paused" && <Btn {...button("open", { variant: "secondary", icon: "Play" })} onClick={() => change("open", `Reminders to ${first} are on again.`)}>Resume</Btn>}
            {invoice.status === "open" && <Btn {...button("pause", { variant: "ghost", icon: "Pause" })} onClick={() => change("pause", `Reminders to ${first} are paused.`)}>Pause</Btn>}
            {invoice.status !== "paid" && <Btn size="sm" variant="ghost" icon="Pencil" disabled={pending} onClick={onEdit}>Edit</Btn>}
            <Btn size="sm" variant="ghost" icon="Trash" disabled={pending} onClick={() => setAsking(true)}>Delete</Btn>
          </>
        )}
      </div>
    </div>
  );
}

function InvoiceRow({ row, today, open, onToggle, say }) {
  const { invoice, now } = row;
  const [editing, setEditing] = useState(false);
  const id = useId();
  const [words, look] = chip(now, invoice);
  return (
    <li>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 rounded-[21px] px-4 py-4 text-left transition-colors duration-120 ease-standard hover:bg-raised/60 sm:grid-cols-[1fr_9rem_8.5rem_auto] sm:px-6">
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-semibold tracking-[-0.01em]">{invoice.client_name}</span>
            <span className="mt-0.5 block text-sm text-mute">
              {now.kind !== "paid" && <span className={now.late > 0 ? "font-medium text-error" : ""}>{lateWords(now.late)}</span>}
              {invoice.number && <span>{now.kind !== "paid" && " · "}Invoice {invoice.number}</span>}
            </span>
          </span>
          <span className="text-right text-[17px] font-semibold tabular-nums sm:order-3 sm:text-lg">{formatMoney(invoice.amount, invoice.currency)}</span>
          <span className={`w-fit rounded-md border px-2 py-0.5 text-[13px] font-medium sm:order-2 ${look}`}>{words}</span>
          <Icon name="ChevronDown" className={`justify-self-end text-mute sm:order-4 ${open ? "rotate-180" : ""}`} />
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {open && (editing
          ? <div className="border-t border-line p-4 sm:p-6"><InvoiceForm key={invoicePrint(invoice)} invoice={invoice} onDone={(message) => { setEditing(false); if (message) say(message, true); }} /></div>
          : <InvoicePanel row={row} today={today} say={say} onEdit={() => setEditing(true)} />)}
      </div>
    </li>
  );
}

const Money = ({ list, empty }) => (list.length ? list.map(({ currency, amount }) => <span key={currency} className="block">{formatMoney(amount, currency)}</span>) : <span>{empty}</span>);

function Summary({ rows }) {
  const unpaid = rows.filter((row) => row.now.kind !== "paid");
  const late = unpaid.filter((row) => row.now.late > 0);
  const soon = unpaid.filter((row) => row.now.late <= 0);
  const helped = rows.filter((row) => row.now.kind === "paid" && row.now.sent > 0).length;
  const count = (list) => `${list.length} ${list.length === 1 ? "invoice" : "invoices"}`;
  return (
    <div className="mt-8">
      <dl className="flex flex-wrap items-start gap-x-12 gap-y-5">
        <div>
          <dt className="text-sm text-mute">Late{late.length > 0 && `, ${count(late)}`}</dt>
          <dd className="mt-1 text-[32px] font-semibold leading-[1.15] tracking-[-0.03em] tabular-nums"><Money list={totals(late.map((row) => row.invoice))} empty="Nothing late" /></dd>
        </div>
        {soon.length > 0 && (
          <div>
            <dt className="text-sm text-mute">Not due yet, {count(soon)}</dt>
            <dd className="mt-1 text-[32px] font-semibold leading-[1.15] tracking-[-0.03em] tabular-nums text-mute"><Money list={totals(soon.map((row) => row.invoice))} /></dd>
          </div>
        )}
      </dl>
      {helped > 0 && <p className="mt-4 text-sm text-mute">{count(rows.filter((row) => row.now.kind === "paid" && row.now.sent > 0))} marked paid after a reminder went out.</p>}
    </div>
  );
}

function FirstInvoice({ say }) {
  return (
    <section aria-labelledby="first-invoice" className="mt-8 grid gap-8 rounded-3xl border border-line bg-surface p-5 sm:p-8 lg:grid-cols-[1fr_1.35fr] lg:gap-12">
      <div>
        <h2 id="first-invoice" className="text-2xl font-semibold tracking-[-0.02em]">Add an invoice you are waiting on</h2>
        <p className="mt-2 text-[15px] text-mute">If it is already late, the first reminder is ready as soon as you save. You read it, change what you like, and approve it.</p>
        <ol className="mt-6 space-y-3 text-sm">
          {[["1 day late", "A friendly nudge"], ["7 days late", "A follow-up"], ["14 days late", "A firm reminder"], ["30 days late", "A final reminder"]].map(([when, what]) => (
            <li key={when} className="flex gap-3"><span className="w-24 shrink-0 tabular-nums text-mute">{when}</span><span className="font-medium">{what}</span></li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-mute">Reminders stop when Hushwork sees a reply from your client, or when you mark the invoice as paid.</p>
      </div>
      <InvoiceForm onDone={(message) => message && say(message)} canCancel={false} />
    </section>
  );
}

export default function GetPaidBoard({ invoices, reminders }) {
  const today = useToday();
  const [picked, setPicked] = useState(undefined); // undefined = the first one that needs the person; null = all closed
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);
  const [checking, startCheck] = useTransition();
  const noteRef = useRef(null);
  const rows = useMemo(() => {
    if (!today) return [];
    const of = Map.groupBy ? Map.groupBy(reminders, (one) => one.invoice_id) : reminders.reduce((map, one) => map.set(one.invoice_id, [...(map.get(one.invoice_id) ?? []), one]), new Map());
    return byUrgency(invoices.map((invoice) => ({ invoice, now: standing(invoice, of.get(invoice.id) ?? [], today) })));
  }, [invoices, reminders, today]);
  // What was just done is said in words and gets the keyboard cursor: the button that did it is gone.
  useEffect(() => { if (!note) return; noteRef.current?.focus({ preventScroll: true }); noteRef.current?.scrollIntoView({ block: "nearest" }); }, [note]);

  if (!today) return <GetPaidFallback />;
  const say = (message, stay = false) => { setNote(message); setError(null); if (!stay) setPicked(undefined); };
  const unpaid = rows.filter((row) => row.now.kind !== "paid");
  const paid = rows.filter((row) => row.now.kind === "paid");
  const open = picked === undefined ? unpaid.find((row) => NEEDS_YOU.has(row.now.kind))?.invoice.id ?? null : picked;
  const chased = unpaid.some((row) => row.invoice.status === "open" && (row.now.sent > 0 || row.now.kind === "unknown"));
  const latest = invoices[0]; // newest first: its name, payment words and currency are filled in for the next one

  function check() {
    setNote("");
    setError(null);
    startCheck(async () => {
      const result = await call(() => checkReplies());
      if (result.error) return setError(result);
      const names = result.replied.join(", ");
      const extra = `${result.failed ? ` ${result.failed} could not be checked.` : ""}${result.left ? ` Hushwork checks 10 at a time, so ${result.left} were not checked.` : ""}`;
      say(`${result.replied.length ? `New email from ${names}. Reminders to them have stopped.` : "No new replies found."}${extra}`);
    });
  }
  const list = (some) => some.map((row) => <InvoiceRow key={row.invoice.id} row={row} today={today} open={open === row.invoice.id} onToggle={() => { setNote(""); setPicked(open === row.invoice.id ? null : row.invoice.id); }} say={say} />);

  return (
    <>
      <p ref={noteRef} tabIndex={-1} role="status" className={note ? "mt-6 scroll-my-6 flex items-start gap-2 rounded-xl border border-success/50 bg-surface px-3 py-2.5 text-sm" : "sr-only"}>{note && <Icon name="CircleCheck" className="mt-0.5 shrink-0 text-success" />}<span>{note}</span></p>
      {invoices.length === 0 ? <FirstInvoice say={say} /> : (
        <>
          <Summary rows={rows} />
          <div className="mt-8 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-lg max-sm:w-full font-semibold tracking-[-0.01em]">Waiting on</h2>
            {chased && <Btn size="sm" variant="ghost" icon="RefreshCw" loading={checking} onClick={check}>Check for replies</Btn>}
            {!adding && <Btn size="sm" variant="secondary" icon="Plus" onClick={() => setAdding(true)}>Add invoice</Btn>}
          </div>
          {error && <div className="mt-3"><Alert>{error.error}{error.connect && <> <a href="/app/connections">Open Connections</a></>}</Alert></div>}
          {adding && (
            <section aria-label="Add an invoice" className="mt-3 rounded-3xl border border-line-strong bg-surface p-5 sm:p-6">
              <InvoiceForm remembered={latest} onDone={(message) => { setAdding(false); if (message) say(message); }} />
            </section>
          )}
          {unpaid.length > 0
            ? <ul className="mt-3 divide-y divide-line rounded-3xl border border-line bg-surface">{list(unpaid)}</ul>
            : <p className="mt-3 rounded-3xl border border-line bg-surface p-6 text-[15px] text-mute">Nobody owes you anything right now.</p>}
          {paid.length > 0 && (
            <details className="group/paid mt-6">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-xl pr-3 text-[15px] font-medium text-mute hover:text-ink [&::-webkit-details-marker]:hidden"><Icon name="ChevronDown" className="-rotate-90 group-open/paid:rotate-0" />Paid ({paid.length})</summary>
              <ul className="mt-2 divide-y divide-line rounded-3xl border border-line bg-surface">{list(paid)}</ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
