import { createClient } from "@/lib/supabase/server";
import { createAdminClient, createTokenClient } from "@/lib/supabase/admin";
import { findTokenOwner, bearerToken } from "@/lib/plugin/tokens";
import { getAiKey } from "@/lib/ai/key";
import { askBrowser, readBrowserInput, BROWSER_LIMITS } from "@/lib/ai/browser";
import { takeDbSlot } from "@/lib/db-limits";

// One step of Hushwork for Chrome (the extension in /chrome-extension). The extension sends the task, the past steps in words and a fresh
// text reading of the page; back comes ONE checked action and, when it must wait for the person, why. Nothing is saved: the reading goes to
// the AI service (hosts that keep nothing) and is forgotten. Every step counts in the database (bucket "browser").
//
// Who is asking: the person's Hushwork sign-in in that same Chrome (the extension may send cookies to hushwork.in, which it is allowed to
// reach), or else an API token from Settings > Chatbot plugin ("Authorization: Bearer hw_..."), for a Chrome where they are not signed in.
// A web page cannot use this: a request that carries an Origin must come from Hushwork itself or from a Chrome extension.
const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

const SAY = {
  empty: "Write what you want done first.",
  too_long: `Use ${BROWSER_LIMITS.taskMax} characters or fewer.`,
  sensitive: "That looks like it has a password, key or card number in it, so it was not sent to the AI. Take it out and try again.",
  bad_page: "The page could not be read. Reload the tab and try again.",
  too_many_steps: `That took ${BROWSER_LIMITS.steps} steps, so Hushwork stopped. Try a smaller task.`,
  off: "AI is off on this server.",
  limit_minute: "That is a lot of steps in a minute. Wait a moment and try again.",
  limit_day: "You have used today's Chrome steps. They come back tomorrow.",
  busy: "The AI service is busy right now. Try again in a minute.",
  timeout: "The AI took too long to answer. Try again.",
  auth: "The AI service refused the server's key. Check it on Vercel and redeploy.",
  credits: "The AI account is out of credit.",
  unclear: "The AI's answer could not be read. Try again.",
};

function badOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin.startsWith("chrome-extension://")) return false;
  try { return new URL(origin).host !== new URL(request.url).host; } catch { return true; }
}

// The signed-in person and a database client that counts for them, or null.
async function who(request) {
  const token = bearerToken(request.headers.get("authorization"));
  if (token) {
    const owner = await findTokenOwner(createAdminClient(), token);
    return owner ? { userId: owner.userId, supabase: createTokenClient(owner.userId), email: "" } : null;
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data?.user ? { userId: data.user.id, supabase, email: data.user.email ?? "" } : null;
}

// The extension's "Am I signed in?" check.
export const GET = async (request) => {
  if (badOrigin(request)) return json({ error: "Not allowed from a web page." }, 403);
  const person = await who(request);
  if (!person) return json({ signedIn: false });
  return json({ signedIn: true, email: person.email, ai: Boolean(getAiKey()) });
};

export const POST = async (request) => {
  if (badOrigin(request)) return json({ error: "Not allowed from a web page.", why: "origin" }, 403);
  const person = await who(request);
  if (!person) return json({ error: "Sign in to Hushwork in this Chrome first.", why: "signed_out" }, 401);
  const raw = await request.text();
  if (raw.length > BROWSER_LIMITS.bodyMax) return json({ error: SAY.bad_page, why: "bad_page" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: SAY.bad_page, why: "bad_page" }, 400); }
  const checked = readBrowserInput(body);
  if (!checked.ok) return json({ error: SAY[checked.why], why: checked.why }, 400);
  const ai = getAiKey();
  if (!ai) return json({ error: SAY.off, why: "off" }, 503);
  const slot = await takeDbSlot(person.supabase, "browser", BROWSER_LIMITS.perUserMinute, BROWSER_LIMITS.perUserDay);
  if (!slot.ok) return json({ error: SAY[slot.why], why: slot.why }, 429);
  const step = await askBrowser({ ai, input: checked.input });
  if (!step.ok) {
    console.log(`browser failed why=${step.why}`);
    return json({ error: SAY[step.why] ?? "Hushwork could not take that step. Try again.", why: step.why }, 502);
  }
  console.log(`browser ok action=${step.action.action} ask=${step.ask ? 1 : 0}`);
  return json({ action: step.action, ask: step.ask });
};
