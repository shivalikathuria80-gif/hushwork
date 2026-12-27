"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { checkId } from "@/lib/validate";
import { INVOICE_LIMITS, checkInvoice, checkToday } from "@/lib/get-paid";
import * as core from "@/lib/get-paid-core";

// Server Actions for the Get Paid page. Same steps as every action here: work out who is asking from the session, check the input ourselves, act on the
// person's OWN rows, and return a SMALL object: { ok: true } or { error }. Sending and reading mail live in lib/get-paid-core.js.
const asUser = async () => ({ user: await requireUser(), supabase: await createClient() });
const TRY_AGAIN = "Could not save that. Check your connection and try again.";
const done = (result) => { revalidatePath("/app/get-paid"); return result; };

export async function sendReminder(input) { return done(await core.sendReminder(input, await asUser())); }
export async function settleReminder(input) { return done(await core.settleReminder(input, await asUser())); }
export async function checkReplies() { return done(await core.checkReplies(await asUser())); }

export async function saveInvoice(input) {
  const { user, supabase } = await asUser();
  const checked = checkInvoice(input);
  if (checked.error) return { error: checked.error, field: checked.field };
  let error;
  if (input?.id !== undefined) {
    const id = checkId(input.id);
    if (id.error) return { error: core.GET_PAID_SAYS.gone };
    const saved = await supabase.from("invoices").update(checked.value).eq("id", id.value).eq("user_id", user.id).select("id");
    error = saved.error;
    if (!error && !saved.data?.length) return { error: core.GET_PAID_SAYS.gone };
  } else {
    ({ error } = await supabase.from("invoices").insert(checked.value));
  }
  if (error) {
    console.error("saveInvoice failed:", error.code);
    return { error: error.code === "54000" ? `You can keep up to ${INVOICE_LIMITS.invoices} invoices. Delete some paid ones first.` : core.saveFailed(error, TRY_AGAIN) };
  }
  return done({ ok: true });
}

// The one-press changes. Each says exactly which columns it writes; anything else is refused.
export async function changeInvoice(input) {
  const { user, supabase } = await asUser();
  const id = checkId(input?.id);
  if (id.error) return { error: core.GET_PAID_SAYS.gone };
  let values = null;
  if (input.change === "paid") {
    const today = checkToday(input.today);
    if (today.error) return today;
    values = { status: "paid", paid_on: today.value };
  } else if (input.change === "open") values = { status: "open", paid_on: null };
  else if (input.change === "pause") values = { status: "paused", paid_on: null };
  else if (input.change === "carry-on") {
    // "I read it, carry on": the replies found up to now are read; a newer one stops the reminders again
    const { data, error } = await supabase.from("invoices").select("replied_at").eq("id", id.value).eq("user_id", user.id);
    if (error || !data?.[0]?.replied_at) return { error: TRY_AGAIN };
    values = { reply_seen_at: data[0].replied_at };
  }
  if (!values) return { error: TRY_AGAIN };
  const { data, error } = await supabase.from("invoices").update(values).eq("id", id.value).eq("user_id", user.id).select("id");
  if (error) {
    console.error("changeInvoice failed:", error.code);
    return { error: core.saveFailed(error, TRY_AGAIN) };
  }
  return done(data?.length ? { ok: true } : { error: core.GET_PAID_SAYS.gone });
}

export async function deleteInvoice(input) {
  const { user, supabase } = await asUser();
  const id = checkId(input?.id);
  if (id.error) return { error: core.GET_PAID_SAYS.gone };
  const { error } = await supabase.from("invoices").delete().eq("id", id.value).eq("user_id", user.id);
  if (error) {
    console.error("deleteInvoice failed:", error.code);
    return { error: core.saveFailed(error, "Could not delete. Try again.") };
  }
  return done({ ok: true });
}
