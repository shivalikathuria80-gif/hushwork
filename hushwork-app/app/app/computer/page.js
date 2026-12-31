import ComputerUse from "@/components/app/computer/ComputerUse";

export const metadata = { title: "Computer use - Hushwork", robots: { index: false, follow: false } };

// Pilot (screen control in the Windows app) and Hushwork for Chrome, in one place: what is set up, a task box, and Chrome agents.
export default function ComputerPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 lg:px-12 lg:py-14">
      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-mute">Computer use · Pilot and Chrome</p>
      <h1 tabIndex={-1} className="mt-2 text-[length:clamp(2.25rem,4.6vw,3.75rem)] font-semibold leading-[1.04] tracking-[-0.035em] outline-offset-4">
        Hand over the clicking. <span className="text-accent-text">Keep the final say.</span>
      </h1>
      <p className="mt-3 max-w-[62ch] text-[15px] text-mute">Hushwork can work in your own Chrome and, with the Windows app, in any app on your PC. You watch every step, you can stop it at any time, and nothing is sent, bought, posted or deleted without your OK.</p>
      <ComputerUse />
    </main>
  );
}
