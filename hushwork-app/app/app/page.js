import { Suspense } from "react";
import AgentPanel from "@/components/app/AgentPanel";
import Chat from "@/components/app/chat/Chat";
import { requireUser } from "@/lib/auth";
import { chatAiName } from "@/lib/ai-status";

export const metadata = { title: "Hushwork", robots: { index: false, follow: false } };

// Home is the chat. The session is read inside <Suspense>, so the frame of the app shows at once. The id only names the person's own storage in this
// browser (lib/chat/store.js); every server call works out who is asking from the session again.
async function Mine() {
  const user = await requireUser();
  return <Chat userId={user.id} aiName={chatAiName()}><Suspense fallback={null}><AgentPanel /></Suspense></Chat>;
}

export default function AppPage() {
  return <Suspense fallback={<main id="main" className="min-h-[calc(100dvh-3.5rem)] lg:min-h-dvh" />}><Mine /></Suspense>;
}
