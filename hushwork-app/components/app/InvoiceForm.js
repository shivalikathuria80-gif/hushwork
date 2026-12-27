"use client";

import { useId, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Btn } from "../ui";
import { Icon } from "../icons";
import { CURRENCIES, INVOICE_LIMITS, checkInvoice } from "@/lib/get-paid";
import { saveInvoice } from "@/lib/actions/get-paid";

// Add or edit one invoice. The same check runs here (so a mistake is shown next to its box at once) and again on the server.
// `remembered`: the newest invoice, whose name, payment words and currency are filled in so they are typed only once.
const box = "mt-1 h-11 w-full rounded-xl border bg-surface px-3 text-[15px] outline-offset-2";

function Field({ name, label, hint, note, error, className = "", children }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="text-sm font-medium">{label}{hint && <span className="font-normal text-mute"> {hint}</span>}</label>
      {children({ id, name, "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id}-error` : note ? `${id}-note` : undefined, className: `${box} ${error ? "border-error" : "border-field"}` })}
      {note && !error && <p id={`${id}-note`} className="mt-1 text-sm text-mute">{note}</p>}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-error">{error}</p>}
    </div>
  );
}

export default function InvoiceForm({ invoice, remembered, onDone, canCancel = true }) {
  const from = invoice ?? remembered;
  const copied = invoice ? "" : remembered?.pay_how ?? "";
  const [values, setValues] = useState({
    client_name: invoice?.client_name ?? "", client_email: invoice?.client_email ?? "", number: invoice?.number ?? "", amount: invoice ? String(invoice.amount) : "",
    currency: from?.currency ?? CURRENCIES[0], due_on: invoice?.due_on ?? "", from_name: from?.from_name ?? "", pay_how: from?.pay_how ?? "",
  });
  const [problem, setProblem] = useState(null);
  const [pending, startTransition] = useTransition();
  const form = useRef(null);
  const at = (name) => ({ error: problem?.field === name ? problem.error : "" });
  const bind = (name) => ({ value: values[name], disabled: pending, onChange: (event) => { setValues({ ...values, [name]: event.target.value }); if (problem?.field === name) setProblem(null); } });

  function refuse(result) {
    setProblem(result);
    if (result.field) form.current?.elements.namedItem(result.field)?.focus();
  }
  function save(event) {
    event.preventDefault();
    const checked = checkInvoice(values);
    if (checked.error) return refuse(checked);
    setProblem(null);
    startTransition(async () => {
      let result;
      try {
        result = await saveInvoice({ ...values, ...(invoice ? { id: invoice.id } : {}) });
      } catch (failure) {
        unstable_rethrow(failure);
        result = { error: "Could not reach Hushwork. Check your connection and try again." };
      }
      if (result.error) refuse(result);
      else onDone(invoice ? "Invoice saved." : `Invoice for ${checked.value.client_name} added.`);
    });
  }

  return (
    <form ref={form} onSubmit={save} noValidate className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-6">
      <Field name="client_name" label="Client" className="col-span-2 sm:col-span-3" {...at("client_name")}>{(props) => <input {...props} {...bind("client_name")} maxLength={INVOICE_LIMITS.name} autoComplete="off" />}</Field>
      <Field name="client_email" label="Client's email" className="col-span-2 sm:col-span-3" {...at("client_email")}>{(props) => <input {...props} {...bind("client_email")} type="email" maxLength={254} autoComplete="off" spellCheck={false} />}</Field>
      <Field name="amount" label="Amount" className="sm:col-span-2" {...at("amount")}>{(props) => <input {...props} {...bind("amount")} inputMode="decimal" autoComplete="off" placeholder="1,200" />}</Field>
      <Field name="currency" label="Currency" className="sm:col-span-2" {...at("currency")}>
        {(props) => (
          <span className="relative block">
            <select {...props} {...bind("currency")} className={`${props.className} appearance-none pr-9`}>{CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}</select>
            <Icon name="ChevronDown" className="pointer-events-none absolute bottom-[14px] right-3 text-mute" />
          </span>
        )}
      </Field>
      <Field name="due_on" label="Due date" className="col-span-2 sm:col-span-2" {...at("due_on")}>{(props) => <input {...props} {...bind("due_on")} type="date" />}</Field>
      <Field name="number" label="Invoice number" hint="(optional)" className="col-span-2 sm:col-span-3" {...at("number")}>{(props) => <input {...props} {...bind("number")} maxLength={INVOICE_LIMITS.number} autoComplete="off" />}</Field>
      <Field name="from_name" label="Your name" hint="as you sign it" className="col-span-2 sm:col-span-3" {...at("from_name")}>{(props) => <input {...props} {...bind("from_name")} maxLength={INVOICE_LIMITS.name} autoComplete="name" />}</Field>
      <Field name="pay_how" label="How to pay you" hint="(optional, goes in the email)" className="col-span-2 sm:col-span-6" note={copied && values.pay_how === copied ? "Copied from your last invoice. If it is a link for that invoice only, change it." : ""} {...at("pay_how")}>{(props) => <textarea {...props} {...bind("pay_how")} rows={2} maxLength={INVOICE_LIMITS.payHow} placeholder="A payment link, a UPI ID or your bank details" className={`${props.className} h-auto! py-2.5`} />}</Field>
      <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-6">
        <Btn type="submit" loading={pending}>{invoice ? "Save invoice" : "Add invoice"}</Btn>
        {canCancel && <Btn variant="ghost" disabled={pending} onClick={() => onDone("")}>Cancel</Btn>}
        {problem && !problem.field && <p role="alert" className="flex w-full items-start gap-2 text-sm"><Icon name="CircleAlert" className="mt-0.5 shrink-0 text-error" />{problem.error}</p>}
      </div>
    </form>
  );
}
