"use server";

import { requireUser } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { getChatAi, getGroqKey } from "@/lib/ai/key";
import { makePreview } from "@/lib/ai/preview";
import { keywordPlan } from "@/lib/ai/keyword-plan";
import { cleanDraft } from "@/lib/validate";
import { gatherData } from "@/lib/agent/check";
import { listWaiting } from "@/lib/plugin/tools";
import { listConnected } from "@/lib/connectors/composio";
import { COMPOSIO_APPS } from "@/lib/connectors/composio-apps";
import { AI_LIMITS, looksSensitive } from "@/lib/ai/plan";
import { loadMemory } from "@/lib/ai/memory";
import { PAUSED_MESSAGE, isPaused } from "@/lib/app-controls";
import { takeDbSlot } from "@/lib/db-limits";
import { createClient } from "@/lib/supabase/server";
import { createAgent } from "@/lib/agents/create";
import { approveStep, googleAuthorization, linearAuthorization, rejectStep, startPracticeRun } from "@/lib/run-core";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { CHAT_LIMITS, TASK_STATES, askChat, cleanBot, cleanMessages, findTool, fit, needsYes, systemText } from "@/lib/chat/brain";
import { decideStep, runServerTool } from "@/lib/chat/server-tools";

// The Server Actions behind the Hushwork chat (/app). The page sends the chat so far; these work out WHO is asking from the session. Nothing about a chat is
// saved here: it lives in the person's own browser. Each returns a small object, { error } in plain words when something is wrong.
const SAY = {
  off: "AI is off on this server: the AI key setting is missing.",
  auth: "The AI key was refused. Check the AI key on Vercel and redeploy.",
  timeout: "The AI took too long. Press Continue to try again.",
  too_long: "That step was too big for the AI. Ask for a smaller part first.",
  unusable: "The AI's answer could not be used. Press Continue to try again.",
  limit_minute: "That was a lot of steps in a minute. It goes on by itself in a moment.",
  limit_day: "You have used today's chat steps. They come back at midnight UTC.",
  sensitive: "That looks like it has a password, key or card number in it, so it was not sent to the AI. Take it out and try again.",
};
const words = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
const typedBy = (messages) => messages.filter((one) => one.role === "user").map((one) => one.content).join("\n");
const names = (value, count) => (Array.isArray(value) ? value.filter((one) => typeof one === "string").slice(0, count).map((one) => one.slice(0, 100)) : []);

// One step: the AI answers or asks for tools. Returns { content, calls, cutOff? } or { error, why, retryAfter? }.
export async function chatStep(input) {
  const user = await requireUser();
  const messages = cleanMessages(input?.messages);
  const asked = messages.findLast((one) => one.role === "user")?.content ?? "";
  if (!asked) return { error: "Write a message first.", why: "empty" };
  if (looksSensitive(asked)) return { error: SAY.sensitive, why: "sensitive" };
  const ai = getChatAi();
  if (!ai) return { error: SAY.off, why: "off" };
  const supabase = await createClient();
  if (await isPaused(supabase)) return { error: PAUSED_MESSAGE, why: "paused" };
  const mode = input?.mode === "proactive" ? "proactive" : "standard";
  const slot = await takeDbSlot(supabase, "chat", CHAT_LIMITS.perMinute, CHAT_LIMITS.perDay);
  if (!slot.ok) return { error: SAY[slot.why], why: slot.why, ...(slot.why === "limit_minute" ? { retryAfter: 20 } : {}) };

  const bot = cleanBot(input?.bot);
  const tasks = (Array.isArray(input?.tasks) ? input.tasks : []).filter((one) => one?.status !== "done").slice(0, 8).map((one) => ({ id: words(one?.id, 8), title: words(one?.title, 60), status: TASK_STATES.includes(one?.status) ? one.status : "todo" }));
  const system = systemText({
    mode, bot, tasks, asked, skill: words(input?.skill, 40), now: words(input?.now, 60), memory: await loadMemory(supabase, user.id), ownSkills: names(input?.ownSkills, 10), missing: names(input?.missing, 5),
    folder: input?.folder ? { name: words(input.folder.name, 100), files: names(input.folder.files, 40) } : null,
    plan: Array.isArray(input?.plan) ? input.plan.slice(0, 15) : null,
  });
  const answer = await askChat({ ai, system, messages: fit(messages), only: bot?.tools ?? null });
  if (!answer.ok) {
    console.log(`ai-chat failed why=${answer.why}`);
    return { error: SAY[answer.why] ?? "The free AI allowance is used up for the moment.", why: answer.why, ...(answer.retryAfter ? { retryAfter: answer.retryAfter } : {}) };
  }
  console.log(`ai-chat ok calls=${answer.calls.length}${answer.cutOff ? " cut" : ""}`);
  return { content: answer.content, calls: answer.calls, ...(answer.cutOff ? { cutOff: true } : {}) };
}

// A workflow draft from one sentence: the AI planner when it has room, else the keyword plan. Saved like the Builder's Save.
async function makeWorkflow({ sentence, who }) {
  const { user, supabase } = who;
  const preview = await makePreview({ prompt: sentence, userId: user.id, groqKey: getGroqKey(), memory: await loadMemory(supabase, user.id), dbTake: () => takeDbSlot(supabase, "ai_plan", AI_LIMITS.perUserMinute, AI_LIMITS.perUserDay) });
  const ai = preview.source === "ai";
  const draft = cleanDraft({ prompt: sentence, plan: ai ? preview.steps : keywordPlan(sentence) });
  if (draft.error) return { error: draft.error };
  const { data, error } = await supabase.from("workflows").insert(draft.value).select("id, name");
  if (error || !data?.[0]) return { error: "Could not save the workflow. Try again." };
  revalidatePath("/app", "layout");
  return { id: String(data[0].id), name: String(data[0].name), steps: draft.value.plan.length, ai };
}

// Every app the person has connected (Google and Linear by our own sign-in, the rest through Composio), and the ones they could add.
async function connectedApps({ user, supabase }) {
  const connected = [];
  if (await googleAuthorization(supabase, user.id).catch(() => null)) connected.push("Google Calendar");
  if (await linearAuthorization(supabase, user.id).catch(() => null)) connected.push("Linear");
  const key = getComposioKey();
  const listed = key ? await listConnected({ key, userId: user.id }).catch(() => null) : null;
  const toolkits = new Set(listed && !listed.error ? listed.accounts.map((account) => account.toolkit) : []);
  const apps = COMPOSIO_APPS.filter((app) => !app.unavailable && !app.lookupOf && !app.watchOnly);
  for (const app of apps) if (toolkits.has(app.toolkit) && !connected.includes(app.name)) connected.push(app.name);
  return { connected, more: apps.filter((app) => !toolkits.has(app.toolkit)).map((app) => app.name).slice(0, 40) };
}

const asDeps = () => ({
  scanApps: ({ user, supabase }) => gatherData(supabase, user.id), connectedApps, makeWorkflow,
  startRun: startPracticeRun, approveStep, rejectStep, googleAuthorization, linearAuthorization, composioKey: getComposioKey(),
  createAgent: async (request) => createAgent({ ...request, groqKey: getGroqKey(), memory: await loadMemory(request.supabase, request.user.id), dbTake: () => takeDbSlot(request.supabase, "ai_plan", AI_LIMITS.perUserMinute, AI_LIMITS.perUserDay) }),
});

// One tool that runs on the server. Returns { text }, { ask }, { approve } or { error }.
export async function chatTool(input) {
  const user = await requireUser();
  const tool = findTool(input?.name);
  if (tool?.where !== "server") return { error: "There is no such tool." };
  const args = input?.args && typeof input.args === "object" ? input.args : {};
  if (needsYes(tool, args) && input?.approved !== true) return { error: "The person has not said yes to this." };
  const supabase = await createClient();
  if (await isPaused(supabase)) return { error: PAUSED_MESSAGE };
  const slot = await takeDbSlot(supabase, "chat_tool", CHAT_LIMITS.toolsPerMinute, CHAT_LIMITS.toolsPerDay);
  if (!slot.ok) return { error: slot.why === "limit_day" ? "Today's limit for app look-ups is used up." : "Too many look-ups in a minute. Try again shortly." };
  const tzOffset = Number.isInteger(input?.tzOffset) && Math.abs(input.tzOffset) <= 840 ? input.tzOffset : 0;
  try {
    return await runServerTool({ name: tool.name, args, typed: typedBy(cleanMessages(input?.messages)), approved: input?.approved === true, tzOffset }, { user, supabase }, asDeps());
  } catch {
    console.error(`chat tool ${tool.name} crashed`); // no detail: it could hold something private
    return { error: "Something went wrong in Hushwork. Try again." };
  }
}

// The person pressed Approve or No on a card.
export async function chatDecide(input) {
  const user = await requireUser();
  const supabase = await createClient();
  return decideStep({ runId: input?.runId, step: input?.step, seen: words(input?.seen, 5000), yes: input?.yes === true }, { user, supabase }, asDeps());
}

// The "Needs you" panel: every step of the person's runs that waits for their Approve (from agents, workflows and the chat). Small: names and titles only.
export async function chatWaiting() {
  const user = await requireUser();
  const supabase = await createClient();
  const listed = await listWaiting({}, { user, supabase }).catch(() => null);
  if (!listed || listed.error) return { waiting: [] };
  return { waiting: listed.waiting.slice(0, 20).map((one) => ({ runId: String(one.run_id), name: String(one.agent ?? "").slice(0, 80), title: String(one.title ?? "").slice(0, 120), writes: one.writes === true })) };
}
