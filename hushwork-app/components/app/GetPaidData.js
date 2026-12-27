import { Icon } from "../icons";
import { Btn } from "../ui";
import GetPaidBoard from "./GetPaidBoard";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listConnected } from "@/lib/connectors/composio";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { INVOICE_LIMITS, INVOICE_SETUP } from "@/lib/get-paid";
import { INVOICE_COLUMNS } from "@/lib/get-paid-core";

// "Get paid": the server half. It reads the person's invoices and what happened to their reminders, and hands plain rows to GetPaidBoard (which knows
// the person's own calendar day, so it works out how late each one is). The page wraps this in <Suspense>.
const NO_TABLE = new Set(["42P01", "PGRST205"]);
const STEP = "id, invoice_id, stage, status, outcome, created_at"; // not the words of old emails: they are in the person's own Gmail Sent folder

function Problem({ title, children }) {
  return (
    <div className="mt-8 rounded-3xl border border-line bg-surface p-5">
      <Icon name="CircleAlert" className="text-error" />
      <p className="mt-2 font-semibold">{title}</p>
      <p className="mt-1 text-sm text-mute">{children}</p>
    </div>
  );
}

// Says so only when Gmail is really not connected. If Composio does not answer, the page says nothing: sending will tell the truth.
export async function GmailNote() {
  const user = await requireUser();
  const key = getComposioKey();
  const listed = key ? await listConnected({ key, userId: user.id }) : { accounts: [] };
  if (listed.error || listed.accounts.some((account) => account.toolkit === "gmail")) return null;
  return (
    <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-accent-edge bg-accent-subtle p-4 sm:flex-row sm:items-center">
      <p className="flex-1 text-sm">{key ? "Reminders are sent from your own Gmail. Connect Gmail (send) once, and Hushwork can also see when a client replies." : "Sending email is not switched on for this Hushwork yet. You can still add invoices and see how late they are."}</p>
      {key && <Btn size="sm" href="/app/connections" icon="Plug">Connect Gmail</Btn>}
    </div>
  );
}

export default async function GetPaidData() {
  const user = await requireUser(); // outside try/catch on purpose: a signed-out visitor is redirected
  let answers = null;
  try {
    const supabase = await createClient();
    const steps = () => supabase.from("invoice_reminders").select(STEP).eq("user_id", user.id).order("created_at", { ascending: false });
    answers = await Promise.all([
      supabase.from("invoices").select(INVOICE_COLUMNS).eq("user_id", user.id).order("created_at", { ascending: false }).limit(INVOICE_LIMITS.invoices),
      steps().in("status", ["pending", "done"]).limit(1000), // at most 4 for each of 200 invoices, so none is ever cut off
      steps().eq("status", "failed").limit(100),
    ]);
  } catch {
    // said below
  }
  const problem = answers?.find((answer) => answer.error)?.error;
  if (problem && NO_TABLE.has(problem.code)) return <Problem title="One setup step is left">{INVOICE_SETUP} Nothing else in Hushwork is affected until then.</Problem>;
  if (!answers || problem) {
    console.error("Loading invoices failed:", problem?.code ?? "exception");
    return <Problem title="Your invoices could not be shown">Check your connection and try again.</Problem>;
  }
  const [invoices, went, failed] = answers.map((answer) => answer.data);
  return <GetPaidBoard invoices={invoices} reminders={[...went, ...failed]} />;
}
