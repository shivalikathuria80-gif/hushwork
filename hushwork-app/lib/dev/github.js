// The PR helper's GitHub side (developer panel, /app/dev). GitHub is reached through the person's own Composio GitHub connection (owner's choice,
// 2026-12-08): `run(tool, wants)` is lib/connectors/composio.js runDevTool with the key and the person filled in, so tests hand in a pretend one.
// Composio answers with differently shaped JSON for different tools, so pull requests, files and commits are FOUND by their shape (walkAnswer) instead
// of trusting one exact wrapper. Nothing here writes, except postReview and createDraftRelease, which the panel calls only after the person presses Post.
import { walkAnswer } from "../connectors/composio.js";

export const GH = {
  list: "GITHUB_LIST_PULL_REQUESTS",
  get: "GITHUB_GET_A_PULL_REQUEST",
  files: "GITHUB_LIST_PULL_REQUESTS_FILES",
  review: "GITHUB_CREATE_A_REVIEW_FOR_A_PULL_REQUEST",
  release: "GITHUB_CREATE_A_RELEASE",
  commits: "GITHUB_LIST_COMMITS",
  checks: "GITHUB_LIST_CHECK_RUNS_FOR_A_REF",
};

const flat = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, " ").trim().slice(0, max) : "");
const line = (value, max) => flat(value, max).replace(/\s+/g, " ");
const GH_LINK = /^https:\/\/github\.com\/[A-Za-z0-9_.\/-]{1,200}(?:#[A-Za-z0-9_-]{1,80})?$/;
const link = (value) => (typeof value === "string" && GH_LINK.test(value) ? value : "");
const time = (value) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null);

const splitRepo = (repo) => {
  const [owner, name] = String(repo).split("/");
  return { owner, name };
};
const repoWants = (repo) => {
  const { owner, name } = splitRepo(repo);
  return [{ as: ["owner"], value: owner }, { as: ["repo"], value: name }];
};

// Pull requests in an answer: [{ number, title, author, url, draft, createdAt, updatedAt, mergedAt, body, additions, deletions, changedFiles, base, head }].
export function parsePulls(data) {
  const found = new Map();
  walkAnswer(data, (item) => {
    if (!Number.isInteger(item.number) || item.number < 1 || typeof item.title !== "string") return;
    if (!("head" in item || "pull_request" in item || /\/pull\/\d+$/.test(String(item.html_url ?? "")))) return; // issues have numbers and titles too
    if (found.has(item.number)) return;
    found.set(item.number, {
      number: item.number,
      title: line(item.title, 200),
      author: line(item.user?.login, 60),
      url: link(item.html_url),
      draft: item.draft === true,
      createdAt: time(item.created_at),
      updatedAt: time(item.updated_at),
      mergedAt: time(item.merged_at),
      body: flat(item.body, 4000),
      additions: Number.isInteger(item.additions) ? item.additions : null,
      deletions: Number.isInteger(item.deletions) ? item.deletions : null,
      changedFiles: Number.isInteger(item.changed_files) ? item.changed_files : null,
      base: line(item.base?.ref, 100),
      head: line(item.head?.ref, 100),
      reviewers: (Array.isArray(item.requested_reviewers) ? item.requested_reviewers : []).map((one) => line(one?.login, 60)).filter(Boolean).slice(0, 5),
    });
  });
  return [...found.values()];
}

// Changed files in an answer: [{ name, status, additions, deletions, patch }]. Patches are cut so one big file cannot fill the AI's whole budget.
export function parseFiles(data, { patchMax = 1500 } = {}) {
  const files = [];
  const seen = new Set();
  walkAnswer(data, (item) => {
    if (typeof item.filename !== "string" || seen.has(item.filename) || files.length >= 60) return;
    seen.add(item.filename);
    files.push({
      name: line(item.filename, 200),
      status: line(item.status, 20),
      additions: Number.isInteger(item.additions) ? item.additions : 0,
      deletions: Number.isInteger(item.deletions) ? item.deletions : 0,
      patch: flat(item.patch, patchMax),
    });
  });
  return files;
}

// What the AI reads for one pull request: title, description, then the files with their changes, at most `max` characters in all.
export function pullForAi(pull, files, max = 9000) {
  const head = [`Title: ${pull.title}`, `Author: ${pull.author || "unknown"}`, `Branch: ${pull.head || "?"} into ${pull.base || "?"}`, `Description:\n${pull.body || "(none)"}`, `Files changed (${files.length}):`].join("\n");
  let text = head;
  for (const file of files) {
    const piece = `\n--- ${file.name} (${file.status}, +${file.additions} -${file.deletions})\n${file.patch}`;
    if (text.length + piece.length > max) {
      text += `\n--- ${file.name} (${file.status}, +${file.additions} -${file.deletions}) [changes not shown: too long]`;
      if (text.length > max) break;
    } else text += piece;
  }
  return text.slice(0, max);
}

// ---- The calls. Each returns { ok: true, ... } or { ok: false, error, said? }. ----------------------------------------------------------------------------------

export async function listOpenPulls({ run, repo }) {
  const ran = await run(GH.list, [...repoWants(repo), { as: ["state"], value: "open", optional: true }, { as: ["per_page"], value: 30, optional: true }, { as: ["sort"], value: "updated", optional: true }, { as: ["direction"], value: "desc", optional: true }]);
  if (!ran.ok) return ran;
  return { ok: true, pulls: parsePulls(ran.data).filter((pull) => !pull.mergedAt) };
}

export async function loadPull({ run, repo, number }) {
  const wants = [...repoWants(repo), { as: ["pull_number", "pullNumber", "number"], value: number }];
  const [got, files] = await Promise.all([run(GH.get, wants), run(GH.files, [...wants, { as: ["per_page"], value: 60, optional: true }])]);
  if (!got.ok) return got;
  if (!files.ok) return files;
  const pull = parsePulls(got.data).find((one) => one.number === number);
  if (!pull) return { ok: false, error: "GitHub did not return that pull request. It may have been closed or the repository renamed." };
  return { ok: true, pull, files: parseFiles(files.data) };
}

// Pull requests merged since `sinceMs`, newest first (from the 50 most recently updated closed ones).
export async function listMergedSince({ run, repo, sinceMs }) {
  const ran = await run(GH.list, [...repoWants(repo), { as: ["state"], value: "closed" }, { as: ["per_page"], value: 50, optional: true }, { as: ["sort"], value: "updated", optional: true }, { as: ["direction"], value: "desc", optional: true }]);
  if (!ran.ok) return ran;
  const pulls = parsePulls(ran.data).filter((pull) => pull.mergedAt && Date.parse(pull.mergedAt) >= sinceMs).sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt));
  return { ok: true, pulls };
}

// A review that only COMMENTS: it never approves or asks for changes, so it can never unblock or block a merge by itself.
export async function postReview({ run, repo, number, body }) {
  const ran = await run(GH.review, [...repoWants(repo), { as: ["pull_number", "pullNumber", "number"], value: number }, { as: ["body"], value: body }, { as: ["event"], value: "COMMENT" }]);
  if (!ran.ok) return ran;
  let url = "";
  walkAnswer(ran.data, (item) => { if (!url) url = link(item.html_url); });
  return { ok: true, url };
}

// A DRAFT release: nobody sees it until the person publishes it on GitHub.
export async function createDraftRelease({ run, repo, tag, name, body }) {
  const ran = await run(GH.release, [...repoWants(repo), { as: ["tag_name"], value: tag }, { as: ["name"], value: name, optional: true }, { as: ["body"], value: body }, { as: ["draft"], value: true }]);
  if (!ran.ok) return ran;
  let url = "";
  walkAnswer(ran.data, (item) => { if (!url) url = link(item.html_url); });
  return { ok: true, url };
}

// Commits on the default branch since `sinceIso`, newest first: [{ sha, message (first line), author, at }].
export function parseCommits(data) {
  const found = [];
  const seen = new Set();
  walkAnswer(data, (item) => {
    if (typeof item.sha !== "string" || !/^[0-9a-f]{40}$/.test(item.sha) || !item.commit || typeof item.commit.message !== "string" || seen.has(item.sha)) return;
    seen.add(item.sha);
    found.push({
      sha: item.sha,
      message: line(item.commit.message.split("\n")[0], 140),
      author: line(item.author?.login, 60) || line(item.commit.author?.name, 60),
      at: time(item.commit.author?.date) ?? time(item.commit.committer?.date),
    });
  });
  return found.slice(0, 40);
}

export async function listRecentCommits({ run, repo, sinceIso }) {
  const ran = await run(GH.commits, [...repoWants(repo), { as: ["since"], value: sinceIso, optional: true }, { as: ["per_page"], value: 40, optional: true }]);
  if (!ran.ok) return ran;
  const since = Date.parse(sinceIso);
  return { ok: true, commits: parseCommits(ran.data).filter((one) => !one.at || !Number.isFinite(since) || Date.parse(one.at) >= since) };
}

// The checks (CI) on one commit: [{ name, status, conclusion }]. `failed` keeps the ones that ended badly.
const BAD = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure"]);
export function parseChecks(data) {
  const found = [];
  walkAnswer(data, (item) => {
    if (typeof item.name !== "string" || typeof item.status !== "string" || !("conclusion" in item) || found.length >= 50) return;
    found.push({ name: line(item.name, 80), status: line(item.status, 20), conclusion: line(item.conclusion ?? "", 20) });
  });
  return found;
}
export const failedChecks = (checks) => checks.filter((check) => BAD.has(check.conclusion));

export async function listChecks({ run, repo, sha }) {
  if (!/^[0-9a-f]{40}$/.test(String(sha))) return { ok: true, checks: [] };
  const ran = await run(GH.checks, [...repoWants(repo), { as: ["ref"], value: sha }, { as: ["per_page"], value: 50, optional: true }]);
  if (!ran.ok) return ran;
  return { ok: true, checks: parseChecks(ran.data) };
}

// A tag the person typed for a release: GitHub's rules, kept simple (v1.2.0, 2026-12-08, release-3).
export function checkTag(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/.test(value)) return { error: "Write a tag like v1.4.0 (letters, numbers, dots and dashes, no spaces)." };
  return { value };
}
