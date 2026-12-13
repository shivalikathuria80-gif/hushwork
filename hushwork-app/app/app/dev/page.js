import { Suspense } from "react";
import DevData, { DevFallback } from "@/components/app/dev/DevData";

export const metadata = { title: "Developer - Hushwork", robots: { index: false, follow: false } };

// The developer panel: PR helper, release notes, API keys, and the tools that come in the next phases. The shell is built ahead of time; the panel
// reads the session and the database, so it streams in behind <Suspense>.
export default function DevPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 lg:px-12 lg:py-14">
      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-mute">Developer · pull requests, releases, standup, errors, deploys, alerts, keys</p>
      <h1 tabIndex={-1} className="mt-2 text-[length:clamp(2.25rem,4.6vw,3.75rem)] font-semibold leading-[1.04] tracking-[-0.035em] outline-offset-4">
        Ship code. <span className="text-accent-text">Skip the busywork.</span>
      </h1>
      <p className="mt-3 max-w-[62ch] text-[15px] text-mute">Hushwork reads your pull requests, commits and checks, drafts summaries, review notes and release notes, writes your morning standup, explains errors from Sentry and watches your Vercel deploys. Nothing is posted to GitHub until you read it and press Post.</p>
      <Suspense fallback={<DevFallback />}>
        <DevData />
      </Suspense>
    </main>
  );
}
