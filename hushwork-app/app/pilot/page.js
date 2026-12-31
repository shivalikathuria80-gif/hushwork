import { Suspense } from "react";
import Pilot from "@/components/pilot/Pilot";
import { currentUser } from "@/lib/auth";

export const metadata = { title: "Hushwork Pilot", robots: { index: false, follow: false } };

// The page inside Pilot's small bar at the top of the screen (the Hushwork app for Windows opens it with Ctrl+Alt+Space). No app frame around it.
// Signed out: the bar says to sign in in the main Hushwork window, which shares the same sign-in.
async function Mine() {
  const user = await currentUser();
  if (!user) {
    return (
      <main className="bg-surface p-5 text-ink">
        <p className="font-semibold">Sign in first</p>
        <p className="mt-1 text-sm text-mute">Sign in in the main Hushwork window, then press Ctrl+Alt+Space again.</p>
      </main>
    );
  }
  return <Pilot />;
}

export default function PilotPage() {
  return <Suspense fallback={<main className="h-16 bg-surface" />}><Mine /></Suspense>;
}
