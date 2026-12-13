"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { checkId } from "@/lib/validate";
import { createClient } from "@/lib/supabase/server";
import { getGroqKey } from "@/lib/ai/key";
import { getComposioKey } from "@/lib/connectors/composio-env";
import { getConnectionsKey } from "@/lib/connectors/oauth-env";
import { parseKey } from "@/lib/connections/crypto";
import { runActionTool, runDevTool } from "@/lib/connectors/composio";
import { checkTarget, findAction } from "@/lib/connectors/composio-actions";
import { takeDbSlot } from "@/lib/db-limits";
import { looksSensitive } from "@/lib/ai/plan";
import { DEV_AI_LIMITS, draftReleaseNotes, explainBuild, explainError, summarizePull, writeChangelog } from "@/lib/ai/dev";
import { KEYS_SETUP, MAX_REPOS, NO_TABLE, checkKey, checkRepo, findService, openKey, sealKey } from "@/lib/dev/keys";
import { errorFacts, issueBody, listSentryIssues, loadSentryIssue } from "@/lib/dev/sentry";
import { ALERTS_SETUP } from "@/lib/dev/alerts";
import { changelogFacts, checkPages, checkPaths, listVercelProjects, loadBuildLog, loadVercelProject } from "@/lib/dev/vercel";
import { makeStandup, emailStandup } from "@/lib/dev/standup-run";
import { STANDUP_SETUP, cleanHour, nextStandupAt } from "@/lib/dev/standup";
import { cleanOffset } from "@/lib/agent/brain";
import { checkTag, createDraftRelease, listMergedSince, listOpenPulls, listRecentCommits, loadPull, postReview, pullForAi } from "@/lib/dev/github";

// The developer panel's Server Actions (/app/dev). Same habits as every action: requireUser first, validate, the person's own database client (user_id is
// filled in by the database), small answers. Reading GitHub and drafting with AI happen when asked; posting to GitHub (a comment review, a draft
// release) happens ONLY in postPullReview / postRelease, which the panel calls when the person presses Post after reading the exact words.

const PAGE = "/app/dev";
const SAY = {
  off: "AI is off on this server: the Groq key setting is missing.",
  limit_minute: "That is a lot of drafts in a minute. Wait a moment and try again.",
  limit_day: "You have used today's developer panel drafts. They come back tomorrow.",
  busy: "Groq is busy right now. Try again in a minute.",
  timeout: "Groq took too long to answer. Try again.",
  auth: "The Groq key was refused. Check the Groq key on Vercel and redeploy.",
  empty: "Nothing was merged in that time, so there is nothing to write about.",
};
const NO_COMPOSIO = "GitHub is reached through Composio, which is not switched on for this server (the Composio key setting is missing).";
const RECONNECT = " If you connected GitHub before the developer panel was added, open Connections, press Disconnect for GitHub and Connect once more: the panel needs a few more GitHub permissions.";

async function watched(supabase, userId, repoInput) {
  const repo = checkRepo(repoInput);
  if (repo.error) return { error: repo.error };
  const { data, error } = await supabase.from("dev_repos").select("repo").eq("user_id", userId).eq("repo", repo.value).limit(1);
  if (error) return { error: NO_TABLE.has(error.code) ? KEYS_SETUP : "Could not read your repositories. Try again." };
  if (!data?.length) return { error: "Add that repository to the PR helper first." };
  return { repo: repo.value };
}

function github(userId) {
  const key = getComposioKey();
  if (!key) return null;
  return (tool, wants) => runDevTool({ key, userId, tool, wants });
}
const failed = (result) => ({ error: `${result.error}${result.error?.includes("not connected") || result.error?.includes("Composio asks") ? RECONNECT : ""}`, said: result.said || undefined });
const number = (value) => (Number.isInteger(value) && value > 0 && value < 1e9 ? value : null);

// ---- Repositories -----------------------------------------------------------------------------------------------------------------------------------------------

export async function addDevRepo(input) {
  const user = await requireUser();
  const repo = checkRepo(input?.repo);
  if (repo.error) return { error: repo.error };
  const supabase = await createClient();
  const { count, error: countError } = await supabase.from("dev_repos").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  if (countError) return { error: NO_TABLE.has(countError.code) ? KEYS_SETUP : "Could not add it. Try again." };
  if ((count ?? 0) >= MAX_REPOS) return { error: `You can watch up to ${MAX_REPOS} repositories. Remove one first.` };
  const { error } = await supabase.from("dev_repos").insert({ repo: repo.value });
  if (error) {
    if (error.code === "23505") return { error: "You already watch that repository." };
    console.error("adding a dev repo failed:", error.code);
    return { error: NO_TABLE.has(error.code) ? KEYS_SETUP : "Could not add it. Try again." };
  }
  revalidatePath(PAGE);
  return { ok: true, repo: repo.value };
}

export async function removeDevRepo(input) {
  const user = await requireUser();
  const id = checkId(input?.id);
  if (id.error) return { error: "That repository is no longer watched." };
  const { error } = await (await createClient()).from("dev_repos").delete().eq("id", id.value).eq("user_id", user.id);
  if (error) return { error: "Could not remove it. Try again." };
  revalidatePath(PAGE);
  return { ok: true };
}

// ---- Pull requests ----------------------------------------------------------------------------------------------------------------------------------------------

export async function listDevPulls(input) {
  const user = await requireUser();
  const supabase = await createClient();
  const found = await watched(supabase, user.id, input?.repo);
  if (found.error) return { error: found.error };
  const run = github(user.id);
  if (!run) return { error: NO_COMPOSIO };
  const result = await listOpenPulls({ run, repo: found.repo });
  if (!result.ok) return failed(result);
  return { ok: true, pulls: result.pulls.map(({ body: _body, ...rest }) => rest) };
}

// Reads one pull request with its changes and asks the AI for a summary and draft review notes. Nothing is posted.
export async function draftPullNotes(input) {
  const user = await requireUser();
  const pullNumber = number(input?.number);
  if (!pullNumber) return { error: "Pick a pull request first." };
  const supabase = await createClient();
  const found = await watched(supabase, user.id, input?.repo);
  if (found.error) return { error: found.error };
  const groqKey = getGroqKey();
  if (!groqKey) return { error: SAY.off };
  const run = github(user.id);
  if (!run) return { error: NO_COMPOSIO };
  const loaded = await loadPull({ run, repo: found.repo, number: pullNumber });
  if (!loaded.ok) return failed(loaded);
  const text = pullForAi(loaded.pull, loaded.files);
  if (looksSensitive(text)) return { error: "This pull request looks like it holds a password, key or card number, so it was not sent to the AI. Check it on GitHub: a secret in a pull request should be removed and replaced." };
  const slot = await takeDbSlot(supabase, "ai_dev", DEV_AI_LIMITS.perUserMinute, DEV_AI_LIMITS.perUserDay);
  if (!slot.ok) return { error: SAY[slot.why] };
  const notes = await summarizePull({ text, groqKey });
  console.log(`dev-pull ${notes.ok ? "ok" : `failed why=${notes.why}`}`);
  if (!notes.ok) return { error: SAY[notes.why] ?? "The AI could not read this pull request. Try again." };
  const { pull, files } = loaded;
  return {
    ok: true,
    pull: { number: pull.number, title: pull.title, author: pull.author, url: pull.url, base: pull.base, head: pull.head, additions: pull.additions, deletions: pull.deletions },
    files: files.map((file) => ({ name: file.name, status: file.status, additions: file.additions, deletions: file.deletions })),
    notes: { summary: notes.summary, risk: notes.risk, riskWhy: notes.riskWhy, checks: notes.checks, review: notes.review },
  };
}

// Posts the words the person read and pressed Post on, as a COMMENT review (never an approval). `body` is exactly what was shown.
export async function postPullReview(input) {
  const user = await requireUser();
  const pullNumber = number(input?.number);
  if (!pullNumber) return { error: "Pick a pull request first." };
  const body = typeof input?.body === "string" ? input.body.replace(/\r/g, "").trim() : "";
  if (!body) return { error: "The review is empty. Write something first." };
  if (body.length > 6000) return { error: "Keep the review under 6,000 characters." };
  if (looksSensitive(body)) return { error: "The review looks like it holds a password, key or card number. Take it out and try again." };
  const supabase = await createClient();
  const found = await watched(supabase, user.id, input?.repo);
  if (found.error) return { error: found.error };
  const run = github(user.id);
  if (!run) return { error: NO_COMPOSIO };
  const posted = await postReview({ run, repo: found.repo, number: pullNumber, body });
  if (!posted.ok) return failed(posted);
  const title = typeof input?.title === "string" ? input.title.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  const logged = await supabase.from("dev_log").insert({ kind: "review", repo: found.repo, ref: `#${pullNumber}`, title, url: posted.url });
  if (logged.error) console.error("dev log failed:", logged.error.code);
  console.log("dev-review posted");
  revalidatePath(PAGE);
  return { ok: true, url: posted.url };
}

// ---- Release notes ----------------------------------------------------------------------------------------------------------------------------------------------

export async function draftRelease(input) {
  const user = await requireUser();
  const days = [1, 3, 7, 14, 30].includes(input?.days) ? input.days : 7;
  const supabase = await createClient();
  const found = await watched(supabase, user.id, input?.repo);
  if (found.error) return { error: found.error };
  const groqKey = getGroqKey();
  if (!groqKey) return { error: SAY.off };
  const run = github(user.id);
  if (!run) return { error: NO_COMPOSIO };
  const merged = await listMergedSince({ run, repo: found.repo, sinceMs: Date.now() - days * 86_400_000 });
  if (!merged.ok) return failed(merged);
  if (!merged.pulls.length) return { error: SAY.empty };
  const slot = await takeDbSlot(supabase, "ai_dev", DEV_AI_LIMITS.perUserMinute, DEV_AI_LIMITS.perUserDay);
  if (!slot.ok) return { error: SAY[slot.why] };
  const notes = await draftReleaseNotes({ pulls: merged.pulls, groqKey });
  console.log(`dev-release ${notes.ok ? "ok" : `failed why=${notes.why}`}`);
  if (!notes.ok) return { error: SAY[notes.why] ?? "The AI could not write release notes. Try again." };
  return { ok: true, notes: notes.notes, title: notes.title, pulls: merged.pulls.map((pull) => ({ number: pull.number, title: pull.title, url: pull.url, mergedAt: pull.mergedAt })) };
}

// Creates a DRAFT release with exactly the words shown. Nobody sees it until the person publishes it on GitHub.
export async function postRelease(input) {
  const user = await requireUser();
  const tag = checkTag(input?.tag);
  if (tag.error) return { error: tag.error };
  const body = typeof input?.body === "string" ? input.body.replace(/\r/g, "").trim() : "";
  if (!body) return { error: "The notes are empty." };
  if (body.length > 8000) return { error: "Keep the notes under 8,000 characters." };
  if (looksSensitive(body)) return { error: "The notes look like they hold a password, key or card number. Take it out and try again." };
  const name = typeof input?.name === "string" ? input.name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const supabase = await createClient();
  const found = await watched(supabase, user.id, input?.repo);
  if (found.error) return { error: found.error };
  const run = github(user.id);
  if (!run) return { error: NO_COMPOSIO };
  const made = await createDraftRelease({ run, repo: found.repo, tag: tag.value, name: name || tag.value, body });
  if (!made.ok) return failed(made);
  const logged = await supabase.from("dev_log").insert({ kind: "release", repo: found.repo, ref: tag.value, title: name || tag.value, url: made.url });
  if (logged.error) console.error("dev log failed:", logged.error.code);
  console.log("dev-release posted");
  revalidatePath(PAGE);
  return { ok: true, url: made.url };
}

export async function clearDevLog() {
  const user = await requireUser();
  const { error } = await (await createClient()).from("dev_log").delete().eq("user_id", user.id);
  if (error) return { error: "Could not clear it. Try again." };
  revalidatePath(PAGE);
  return { ok: true };
}

// ---- Service keys -----------------------------------------------------------------------------------------------------------------------------------------------

export async function saveServiceKey(input) {
  await requireUser();
  const service = findService(input?.service);
  if (!service) return { error: "Pick which service this key is for." };
  const key = checkKey(service.id, input?.key);
  if (key.error) return { error: key.error };
  const secret = getConnectionsKey();
  if (!parseKey(secret)) return { error: "Keys cannot be saved yet: the server's connections key setting is missing (make one with npm run secret)." };
  const supabase = await createClient();
  // One key per service: saving again replaces the old one (delete, then add; the database rules keep both to the person's own rows).
  const removed = await supabase.from("dev_keys").delete().eq("service", service.id);
  if (removed.error) return { error: NO_TABLE.has(removed.error.code) ? KEYS_SETUP : "Could not save it. Try again." };
  const { error } = await supabase.from("dev_keys").insert(sealKey({ service: service.id, key: key.value, secret }));
  if (error) {
    console.error("saving a service key failed:", error.code);
    return { error: NO_TABLE.has(error.code) ? KEYS_SETUP : "Could not save it. Try again." };
  }
  revalidatePath(PAGE);
  return { ok: true };
}

export async function removeServiceKey(input) {
  const user = await requireUser();
  const service = findService(input?.service);
  if (!service) return { error: "That key no longer exists." };
  const { error } = await (await createClient()).from("dev_keys").delete().eq("service", service.id).eq("user_id", user.id);
  if (error) return { error: "Could not remove it. Try again." };
  revalidatePath(PAGE);
  return { ok: true };
}

// ---- Daily dev standup (phase 2) --------------------------------------------------------------------------------------------------------------------------------

// Makes today's standup now (reads GitHub and Linear, asks the AI once, saves it). Nothing is sent.
export async function makeStandupNow(input) {
  const user = await requireUser();
  const supabase = await createClient();
  const table = await supabase.from("dev_standup_notes").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  if (table.error) return { error: NO_TABLE.has(table.error.code) ? STANDUP_SETUP : "Could not make the standup. Try again." };
  const slot = await takeDbSlot(supabase, "ai_dev", DEV_AI_LIMITS.perUserMinute, DEV_AI_LIMITS.perUserDay);
  const made = await makeStandup({ supabase, userId: user.id, tzOffset: cleanOffset(input?.tzOffset), source: "button", aiAllowed: slot.ok });
  if (!made.ok) return { error: made.error };
  revalidatePath(PAGE);
  return { ok: true, id: made.id, headline: made.headline, note: made.note, counts: made.counts, ai: made.ai, problems: made.problems, ...(slot.ok ? {} : { notice: "You used today's AI drafts, so this one is the plain version." }) };
}

// The standup's schedule: on or off, the hour (6 to 11, the person's own time), and whether a copy is emailed to them.
export async function saveStandup(input) {
  const user = await requireUser();
  const enabled = input?.enabled === true;
  const email = input?.email === true;
  const hour = cleanHour(input?.hour);
  const tzOffset = cleanOffset(input?.tzOffset);
  const next = enabled ? new Date(nextStandupAt(Date.now(), hour, tzOffset)).toISOString() : null;
  const supabase = await createClient();
  const found = await supabase.from("dev_standup").select("id").eq("user_id", user.id).limit(1);
  if (found.error) return { error: NO_TABLE.has(found.error.code) ? STANDUP_SETUP : "Could not save it. Try again." };
  const values = { enabled, email, hour, tz_offset: tzOffset, next_at: next };
  const { error } = found.data?.length
    ? await supabase.from("dev_standup").update(values).eq("user_id", user.id)
    : await supabase.from("dev_standup").insert(values);
  if (error) {
    console.error("saving the standup failed:", error.code);
    return { error: "Could not save it. Try again." };
  }
  revalidatePath(PAGE);
  return { ok: true, nextAt: next };
}

// Emails one saved standup to the person themself, when they press "Email it to me" after reading it.
export async function emailStandupNow(input) {
  const user = await requireUser();
  const id = checkId(input?.id);
  if (id.error) return { error: "That standup no longer exists." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("dev_standup_notes").select("headline, note").eq("id", id.value).eq("user_id", user.id).limit(1);
  if (error || !data?.[0]) return { error: "That standup no longer exists." };
  const sent = await emailStandup({ userId: user.id, email: user.email, headline: data[0].headline, note: data[0].note });
  if (!sent.ok) return { error: sent.error };
  console.log("dev-standup emailed");
  return { ok: true };
}

// ---- Error watcher (phase 3) ------------------------------------------------------------------------------------------------------------------------------------
// Reads Sentry with the person's own Sentry key (API keys tab). Explaining asks the AI once. A GitHub issue is created ONLY by postErrorIssue, when the
// person presses Create issue after reading the exact title and text (through the same "Create a GitHub issue" action workflows use).

const NO_SENTRY = "Save a Sentry key on the API keys tab first (scopes project:read and event:read).";
const NO_VERCEL = "Save a Vercel key on the API keys tab first (made for the team that owns the site).";
// The person's own saved key for `service`, opened. Returns { key } or { error }.
async function serviceKey(supabase, userId, service, missing) {
  const secret = getConnectionsKey();
  if (!parseKey(secret)) return { error: "Keys cannot be read yet: the server's connections key setting is missing." };
  const { data, error } = await supabase.from("dev_keys").select("key_enc").eq("user_id", userId).eq("service", service).limit(1);
  if (error) return { error: NO_TABLE.has(error.code) ? KEYS_SETUP : "Could not read your keys. Try again." };
  const key = data?.[0] ? openKey(data[0], secret) : "";
  return key ? { key } : { error: missing };
}
const sentryKey = (supabase, userId) => serviceKey(supabase, userId, "sentry", NO_SENTRY);

export async function listDevErrors() {
  const user = await requireUser();
  const supabase = await createClient();
  const found = await sentryKey(supabase, user.id);
  if (found.error) return { error: found.error, needsKey: found.error === NO_SENTRY };
  const listed = await listSentryIssues({ key: found.key });
  console.log(`dev-errors ${listed.ok ? `ok n=${listed.issues.length}` : "failed"}`);
  if (!listed.ok) return { error: listed.error };
  return { ok: true, issues: listed.issues, groups: listed.groups.map(({ kind, count, users, issues }) => ({ kind, count, users, ids: issues.map((issue) => issue.id) })), orgs: listed.orgs, problems: listed.problems, at: new Date().toISOString() };
}

const SHA_DAYS = 3;
export async function explainDevError(input) {
  const user = await requireUser();
  const supabase = await createClient();
  const found = await sentryKey(supabase, user.id);
  if (found.error) return { error: found.error };
  const groqKey = getGroqKey();
  if (!groqKey) return { error: SAY.off };
  const loaded = await loadSentryIssue({ key: found.key, org: input?.org, id: typeof input?.id === "string" ? input.id : "" });
  if (!loaded.ok) return { error: loaded.error };
  const { issue, event } = loaded;

  // Commits from the watched repositories in the days before the error first showed up (read-only, at most 3 repositories).
  const commits = [];
  const run = github(user.id);
  const { data: repoRows } = await supabase.from("dev_repos").select("repo").eq("user_id", user.id).order("created_at", { ascending: true }).limit(3);
  const first = Date.parse(issue.firstSeen ?? "") || Date.now();
  if (run) {
    for (const row of repoRows ?? []) {
      const got = await listRecentCommits({ run, repo: String(row.repo), sinceIso: new Date(first - SHA_DAYS * 86_400_000).toISOString() });
      if (got.ok) commits.push(...got.commits.filter((one) => !one.at || Date.parse(one.at) <= first + 3_600_000).map((one) => ({ ...one, repo: String(row.repo) })));
    }
  }
  let facts = errorFacts({ issue, event, commits });
  if (looksSensitive(facts)) facts = errorFacts({ issue: { ...issue, message: "", title: issue.kind }, event: event && { ...event, url: "" }, commits });
  if (looksSensitive(facts)) return { error: "This error's details look like they hold a password, key or card number, so they were not sent to the AI. Open it in Sentry instead, and scrub that data in Sentry's settings." };
  const slot = await takeDbSlot(supabase, "ai_dev", DEV_AI_LIMITS.perUserMinute, DEV_AI_LIMITS.perUserDay);
  if (!slot.ok) return { error: SAY[slot.why] };
  const explained = await explainError({ facts, shas: commits.map((one) => one.sha.slice(0, 7)), groqKey });
  console.log(`dev-error-explain ${explained.ok ? "ok" : `failed why=${explained.why}`}`);
  if (!explained.ok) return { error: SAY[explained.why] ?? "The AI could not read this error. Try again." };
  const suspect = explained.suspect ? commits.find((one) => one.sha.startsWith(explained.suspect)) : null;
  return {
    ok: true,
    issue,
    event,
    explained,
    suspect: suspect ? { sha: suspect.sha, repo: suspect.repo, message: suspect.message, author: suspect.author, url: `https://github.com/${suspect.repo}/commit/${suspect.sha}` } : null,
    commitsLooked: commits.length,
    repos: (repoRows ?? []).map((row) => String(row.repo)),
    draft: { repo: suspect?.repo ?? String(repoRows?.[0]?.repo ?? ""), title: explained.issueTitle || `${issue.kind}: ${issue.title}`.slice(0, 80), body: issueBody({ issue, event, explained: { ...explained, suspect: suspect ? `${suspect.repo}@${suspect.sha.slice(0, 7)} (${suspect.message})` : "" } }) },
  };
}

// Creates the GitHub issue with exactly the title and text the person read and ticked.
export async function postErrorIssue(input) {
  const user = await requireUser();
  const title = typeof input?.title === "string" ? input.title.replace(/\s+/g, " ").trim() : "";
  const body = typeof input?.body === "string" ? input.body.replace(/\r/g, "").trim() : "";
  if (!title) return { error: "Give the issue a title." };
  if (title.length > 120) return { error: "Keep the title under 120 characters." };
  if (!body) return { error: "The issue text is empty." };
  if (body.length > 6000) return { error: "Keep the issue under 6,000 characters." };
  if (looksSensitive(`${title}\n${body}`)) return { error: "The issue looks like it holds a password, key or card number. Take it out and try again." };
  const supabase = await createClient();
  const found = await watched(supabase, user.id, input?.repo);
  if (found.error) return { error: found.error };
  const key = getComposioKey();
  if (!key) return { error: NO_COMPOSIO };
  const action = findAction("github_issue");
  const target = checkTarget(action, found.repo);
  if (target.error) return { error: target.error };
  const made = await runActionTool({ key, userId: user.id, action, values: { target: target.value, title, details: body } });
  if (!made.ok) return failed(made);
  const url = String(made.link || made.text || "").match(/https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/issues\/\d+/)?.[0] ?? `https://github.com/${found.repo}/issues`;
  console.log("dev-error-issue posted");
  return { ok: true, url };
}

// ---- Deploy watch (phase 4) -------------------------------------------------------------------------------------------------------------------------------------
// Reads Vercel with the person's own Vercel key. Checking pages opens only hosts Vercel lists for that project. Explaining a failed build and writing
// a changelog ask the AI once each. Nothing is posted anywhere and nothing changes in Vercel.

const idText = (value) => (typeof value === "string" ? value : "");
export async function listDeployProjects() {
  const user = await requireUser();
  const found = await serviceKey(await createClient(), user.id, "vercel", NO_VERCEL);
  if (found.error) return { error: found.error, needsKey: found.error === NO_VERCEL };
  const listed = await listVercelProjects({ key: found.key });
  console.log(`dev-deploy-projects ${listed.ok ? `ok n=${listed.projects.length}` : "failed"}`);
  return listed.ok ? { ok: true, projects: listed.projects } : { error: listed.error };
}

export async function loadDeploys(input) {
  const user = await requireUser();
  const found = await serviceKey(await createClient(), user.id, "vercel", NO_VERCEL);
  if (found.error) return { error: found.error };
  const loaded = await loadVercelProject({ key: found.key, projectId: idText(input?.projectId), teamId: idText(input?.teamId) });
  if (!loaded.ok) return { error: loaded.error };
  return { ok: true, deployments: loaded.deployments, domains: loaded.domains, at: new Date().toISOString() };
}

export async function explainDeployFailure(input) {
  const user = await requireUser();
  const supabase = await createClient();
  const found = await serviceKey(supabase, user.id, "vercel", NO_VERCEL);
  if (found.error) return { error: found.error };
  const groqKey = getGroqKey();
  if (!groqKey) return { error: SAY.off };
  const teamId = idText(input?.teamId);
  const log = await loadBuildLog({ key: found.key, deploymentId: idText(input?.deploymentId), teamId });
  if (!log.ok) return { error: log.error };
  const lines = log.lines.filter((one) => !looksSensitive(one));
  if (!lines.length) return { error: "The build log was empty, so there is nothing to explain. Open it on Vercel." };
  const slot = await takeDbSlot(supabase, "ai_dev", DEV_AI_LIMITS.perUserMinute, DEV_AI_LIMITS.perUserDay);
  if (!slot.ok) return { error: SAY[slot.why] };
  const commit = typeof input?.commit === "string" ? input.commit.replace(/\s+/g, " ").slice(0, 160) : "";
  const explained = await explainBuild({ lines, commit, groqKey });
  console.log(`dev-build-explain ${explained.ok ? "ok" : `failed why=${explained.why}`}`);
  if (!explained.ok) return { error: SAY[explained.why] ?? "The AI could not read this build log. Try again." };
  return { ok: true, lines, cause: explained.cause, fix: explained.fix, headline: explained.headline };
}

export async function checkDeployPages(input) {
  const user = await requireUser();
  const supabase = await createClient();
  const found = await serviceKey(supabase, user.id, "vercel", NO_VERCEL);
  if (found.error) return { error: found.error };
  const paths = checkPaths(input?.paths);
  if (paths.error) return { error: paths.error };
  const slot = await takeDbSlot(supabase, "dev_check", 6, 200);
  if (!slot.ok) return { error: "That is a lot of page checks. Wait a minute and try again." };
  const loaded = await loadVercelProject({ key: found.key, projectId: idText(input?.projectId), teamId: idText(input?.teamId) });
  if (!loaded.ok) return { error: loaded.error };
  const allowed = [...loaded.domains, ...loaded.deployments.map((one) => one.url).filter(Boolean)];
  const host = idText(input?.host).toLowerCase() || loaded.domains[0] || loaded.deployments.find((one) => one.production && one.state === "READY")?.url || "";
  if (!host) return { error: "This project has no live site to check yet." };
  const checked = await checkPages({ host, allowed, paths: paths.value });
  console.log(`dev-page-check ${checked.ok ? `ok bad=${checked.results.filter((one) => !one.ok).length}` : "refused"}`);
  return checked.ok ? { ok: true, host, results: checked.results, at: new Date().toISOString() } : { error: checked.error };
}

export async function deployChangelog(input) {
  const user = await requireUser();
  const supabase = await createClient();
  const found = await serviceKey(supabase, user.id, "vercel", NO_VERCEL);
  if (found.error) return { error: found.error };
  const groqKey = getGroqKey();
  if (!groqKey) return { error: SAY.off };
  const loaded = await loadVercelProject({ key: found.key, projectId: idText(input?.projectId), teamId: idText(input?.teamId) });
  if (!loaded.ok) return { error: loaded.error };
  const list = loaded.deployments;
  const at = list.findIndex((one) => one.id === idText(input?.deploymentId));
  if (at === -1) return { error: "That deploy is no longer in the newest 20." };
  const deploy = list[at];
  const previous = list.slice(at + 1).find((one) => one.production === deploy.production && one.state === "READY") ?? null;
  // Commits: from GitHub when the repository is watched, else the commits of the deploys in between.
  let commits = [];
  const run = github(user.id);
  const repo = checkRepo(deploy.repo);
  if (run && repo.value && previous?.created) {
    const watchedRow = await supabase.from("dev_repos").select("repo").eq("user_id", user.id).eq("repo", repo.value).limit(1);
    if (watchedRow.data?.length) {
      const got = await listRecentCommits({ run, repo: repo.value, sinceIso: previous.created });
      if (got.ok) commits = got.commits.filter((one) => !one.at || Date.parse(one.at) <= Date.parse(deploy.created ?? "") + 60_000);
    }
  }
  if (!commits.length) {
    const until = previous ? list.indexOf(previous) : list.length;
    commits = list.slice(at, until).filter((one) => one.sha && one.message).map((one) => ({ sha: one.sha, message: one.message, author: one.author }));
  }
  const facts = changelogFacts({ deploy, previous, commits });
  if (looksSensitive(facts)) return { error: "These commit messages look like they hold a password or key, so they were not sent to the AI." };
  const slot = await takeDbSlot(supabase, "ai_dev", DEV_AI_LIMITS.perUserMinute, DEV_AI_LIMITS.perUserDay);
  if (!slot.ok) return { error: SAY[slot.why] };
  const written = await writeChangelog({ facts, groqKey });
  console.log(`dev-changelog ${written.ok ? "ok" : `failed why=${written.why}`}`);
  if (!written.ok) return { error: SAY[written.why] ?? "The AI could not write the changelog. Try again." };
  return { ok: true, changelog: written.changelog, title: written.title, commits: commits.length };
}

// ---- Watch alerts -----------------------------------------------------------------------------------------------------------------------------------------------
// What the clock watches while the panel is closed (lib/dev/alerts-run.js), and how the person is told: a push to their own browsers and/or an
// email to their own address. Saving turns the first look on at the next clock tick; that first look only takes note, it never alerts.

const plainId = (value) => (typeof value === "string" && /^[A-Za-z0-9_-]{0,64}$/.test(value) ? value : null);
export async function saveAlerts(input) {
  const user = await requireUser();
  const projectId = plainId(input?.projectId ?? "");
  const teamId = plainId(input?.teamId ?? "");
  if (projectId === null || teamId === null) return { error: "Pick the project again." };
  const paths = checkPaths(input?.paths);
  if (paths.error) return { error: paths.error };
  const values = {
    enabled: input?.enabled === true,
    sentry: input?.sentry === true,
    vercel: input?.vercel === true && Boolean(projectId),
    project_id: projectId,
    team_id: teamId,
    project_name: typeof input?.projectName === "string" ? input.projectName.replace(/\s+/g, " ").trim().slice(0, 100) : "",
    paths: paths.value.join(" "),
    push: input?.push === true,
    email: input?.email === true,
    next_at: input?.enabled === true ? new Date().toISOString() : null,
  };
  if (values.enabled && !values.sentry && !values.vercel) return { error: "Pick at least one thing to watch: Sentry errors or Vercel deploys (with a project)." };
  if (values.enabled && !values.push && !values.email) return { error: "Pick how to tell you: a push notification, an email, or both." };
  const supabase = await createClient();
  const found = await supabase.from("dev_alerts").select("id").eq("user_id", user.id).limit(1);
  if (found.error) return { error: NO_TABLE.has(found.error.code) ? ALERTS_SETUP : "Could not save it. Try again." };
  const { error } = found.data?.length
    ? await supabase.from("dev_alerts").update(values).eq("user_id", user.id)
    : await supabase.from("dev_alerts").insert(values);
  if (error) {
    console.error("saving alerts failed:", error.code);
    return { error: "Could not save it. Try again." };
  }
  revalidatePath(PAGE);
  return { ok: true };
}
