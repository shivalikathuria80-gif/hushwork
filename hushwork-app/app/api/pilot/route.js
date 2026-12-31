import { createClient } from "@/lib/supabase/server";
import { getAiKey } from "@/lib/ai/key";
import { askPilot, readPilotInput, PILOT_LIMITS, PILOT_MODELS } from "@/lib/ai/pilot";
import { takeDbSlot } from "@/lib/db-limits";

// One step of Hushwork Pilot (the screen-working AI in the Windows app, components/pilot/Pilot.js). The page sends the task, the past steps in
// words and one fresh screenshot; back comes ONE checked action and, when it must wait for the person, why. Nothing is saved: the screenshot is
// passed to the AI service (OpenRouter, hosts that keep nothing) and forgotten. Every step counts in the database (bucket "pilot").
const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

const SAY = {
  empty: "Write what you want done first.",
  too_long: `Use ${PILOT_LIMITS.taskMax} characters or fewer.`,
  sensitive: "That looks like it has a password, key or card number in it, so it was not sent to the AI. Take it out and try again.",
  bad_screen: "The screen picture did not arrive. Try again.",
  too_many_steps: `That took ${PILOT_LIMITS.steps} steps, so Pilot stopped. Try a smaller task.`,
  off: "AI is off on this server.",
  needs_openrouter: "Pilot needs the OpenRouter AI service (AI_PROVIDER=openrouter), because it has to see the screen.",
  limit_minute: "That is a lot of steps in a minute. Wait a moment and try again.",
  limit_day: "You have used today's Pilot steps. They come back tomorrow.",
  busy: "The AI service is busy right now. Try again in a minute.",
  timeout: "The AI took too long to answer. Try again.",
  auth: "The OpenRouter key was refused. Check it on Vercel and redeploy.",
  credits: "The OpenRouter account is out of credit.",
  unclear: "The AI's answer could not be read. Try again.",
};

const modelsFromEnv = () => {
  const list = (process.env.PILOT_MODELS ?? "").split(",").map((one) => one.trim()).filter(Boolean).slice(0, 5);
  return list.length ? list : PILOT_MODELS;
};

export const POST = async (request) => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data?.user) return json({ error: "Sign in first.", why: "signed_out" }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > PILOT_LIMITS.imageMax + 60_000) return json({ error: SAY.bad_screen, why: "bad_screen" }, 413);
  let body;
  try { body = await request.json(); } catch { return json({ error: SAY.bad_screen, why: "bad_screen" }, 400); }
  const checked = readPilotInput(body);
  if (!checked.ok) return json({ error: SAY[checked.why], why: checked.why }, 400);
  const ai = getAiKey();
  if (!ai) return json({ error: SAY.off, why: "off" }, 503);
  if (ai.provider !== "openrouter") return json({ error: SAY.needs_openrouter, why: "needs_openrouter" }, 503);
  const slot = await takeDbSlot(supabase, "pilot", PILOT_LIMITS.perUserMinute, PILOT_LIMITS.perUserDay);
  if (!slot.ok) return json({ error: SAY[slot.why], why: slot.why }, 429);
  const started = Date.now();
  const step = await askPilot({ ai, input: checked.input, models: modelsFromEnv() });
  const ms = Date.now() - started;
  if (!step.ok) {
    console.log(`pilot failed why=${step.why} ms=${ms}`);
    return json({ error: SAY[step.why] ?? "Pilot could not take that step. Try again.", why: step.why }, 502);
  }
  // Timing and how the step was chosen, for tuning (no screen content): model time, then-steps, controls seen, clicked by control number.
  console.log(`pilot ok action=${step.action.action} ask=${step.ask ? 1 : 0} ms=${ms} then=${step.then.length} els=${checked.input.screen.elements.length} byid=${step.action.id ? 1 : 0} model=${step.model}`);
  return json({ action: step.action, then: step.then, ask: step.ask });
};
