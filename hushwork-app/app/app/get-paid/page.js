import { Suspense } from "react";
import GetPaidData, { GmailNote } from "@/components/app/GetPaidData";
import { GetPaidFallback } from "@/components/app/GetPaidFallback";

export const metadata = { title: "Get paid - Hushwork", robots: { index: false, follow: false } };

// The page shell is built ahead of time. The invoices read the session and the database, so they stream in behind <Suspense>; whether Gmail is
// connected is asked of Composio, so it has its own <Suspense> and never holds the invoices back.
export default function GetPaidPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 lg:px-12 lg:py-14">
      <h1 tabIndex={-1} className="text-[length:clamp(2.25rem,4.6vw,3.75rem)] font-semibold leading-[1.04] tracking-[-0.035em] outline-offset-4">
        Get <span className="text-accent-text">paid.</span>
      </h1>
      <p className="mt-3 max-w-[60ch] text-[15px] text-mute">Who owes you, how late they are, and the next reminder, already written. Nothing goes out until you approve it.</p>
      <Suspense fallback={null}><GmailNote /></Suspense>
      <Suspense fallback={<GetPaidFallback />}><GetPaidData /></Suspense>
    </main>
  );
}
