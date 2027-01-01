# DECISIONS.md: Hushwork decision log

> **What this file is for:** every important choice about Hushwork, *why* it was made, and what happens next. Any AI tool (ChatGPT, Gemini, Claude) can read this, so nobody has to re-explain past choices.
> **Partner file:** [`PROJECT.md`](PROJECT.md) (what Hushwork is and how it works today).
> **This repository is public:** no secrets, keys or private details here.

Last updated: 2026-12-29

## How to use this log

1. Made a decision in any chat? Add it at the **bottom** with the next number (`D-027`, `D-028` ...).
2. **Never delete** an old decision. If you change your mind, set its status to `Replaced by D-0xx` and write a new one.
3. Add one row to the summary table too.

**Status words:**

| Status | Meaning |
|---|---|
| ✅ Approved | Decided, and in use or being built |
| 🟡 Proposed | Suggested, not confirmed yet |
| ❓ Open | A question that still needs an answer |
| 🔁 Replaced | No longer true, see the newer decision |

**Template (copy for a new decision):**

```markdown
### D-0xx: <short title>
- **Date:** YYYY-MM-DD
- **Status:** ✅ Approved / 🟡 Proposed / ❓ Open / 🔁 Replaced by D-0xx
- **Decision:** <what we chose, in one sentence>
- **Reason:** <why>
- **Options considered:** <what else we looked at>
- **Decided with:** <ChatGPT / Gemini / Claude / me>
- **Research:** <key findings or links, optional>
- **Next action:** <the next concrete step>
- **Where in code/docs:** <files>
```

---

## Summary table

| # | Decision | Status | Date |
|---|---|---|---|
| D-001 | Freelancers first, agencies later | ✅ | 2026-10-14 |
| D-002 | Supabase for waitlist, sign-in and data | ✅ | 2026-10-14 |
| D-003 | Next.js 16 + React 19 + Tailwind 4 | ✅ | 2026-10-15 |
| D-004 | Geist font, violet accent, dark default | ✅ | 2026-10-15 |
| D-005 | Motion only with a reason, reduce-motion, Pause | ✅ | 2026-10-15 |
| D-006 | Run locally only, don't deploy | 🔁 by D-017 | 2026-10-15 |
| D-007 | Local dev on port 3100 | ✅ | 2026-10-15 |
| D-008 | Say only what is true today | ✅ | 2026-10-14 |
| D-009 | Approve before anything real happens | ✅ | 2026-10-15 |
| D-010 | Groq (not Anthropic) for AI plans | ✅ | 2026-10-17 |
| D-011 | AI tools take no input from the model | ✅ | 2026-10-18 |
| D-012 | Own OAuth for Linear and Google, tokens encrypted | ✅ | 2026-10-18 |
| D-013 | Composio for "more apps" | ✅ | 2026-10-19 |
| D-014 | MCP servers: read-only tools, no logins | ✅ | 2026-10-19 |
| D-015 | Results = AI summary + the app's exact answer | ✅ | 2026-10-19 |
| D-016 | Security review fixes + accepted risks | ✅ | 2026-10-19 |
| D-017 | Deploy on Vercel, open source (MIT) | ✅ | 2026-10-23 |
| D-018 | Schedules write only if ticked | ✅ | 2026-10-20 |
| D-019 | Service-role key only for the scheduler and Delete my account | ✅ | 2026-10-20 |
| D-020 | GitHub Actions as the free scheduler clock | 🔁 by D-031 | 2026-10-23 |
| D-021 | Move AI usage limits into the database | ✅ | 2026-10-23 |
| D-022 | First product slice = Invoice Chaser | ✅ built as D-062 | 2026-10-14 |
| D-023 | Domain `hushwork.in`: which registrar? | ❓ | 2026-10-19 |
| D-024 | Google verification for Gmail/Drive: when? | ❓ | 2026-10-23 |
| D-025 | Brand violet: loud or quieter ink-violet? | ❓ | 2026-10-14 |
| D-026 | Shared PROJECT.md + DECISIONS.md for all AI tools | ✅ | 2026-10-24 |
| D-027 | Real actions through Composio, each approved | ✅ | 2026-10-24 |
| D-028 | Placeholders, not real addresses, in templates | ✅ | 2026-10-24 |
| D-029 | Never let a plan pretend: label plan-only steps, teach the AI real blocks | ✅ | 2026-10-24 |
| D-030 | The Start step makes the schedule real | ✅ | 2026-10-24 |
| D-031 | Supabase pg_cron is the scheduler clock | ✅ | 2026-10-24 |
| D-032 | Delete my account, Download my data, Terms page | ✅ | 2026-10-24 |
| D-033 | Free leaked-password check at sign-up | ✅ | 2026-10-24 |
| D-034 | Say why something failed (and test every connection) | ✅ | 2026-10-24 |
| D-035 | Template packs with suggested schedules | ✅ | 2026-10-24 |
| D-036 | Tests that run the real server code | ✅ | 2026-10-24 |
| D-037 | No whole-site AI limit in the database | ✅ | 2026-10-24 |
| D-038 | Vercel, Xero and Cloudflare cannot be connected through Composio | ✅ | 2026-10-24 |
| D-039 | Shared workflow memory is data, not instructions | ✅ | 2026-10-25 |
| D-040 | Safe run recovery: started, done, failed, and never send twice | ✅ | 2026-10-25 |
| D-041 | Skills and Skill Bundles (plugins) add no new power | ✅ | 2026-10-25 |
| D-042 | Workflow Studio: one Builder, step cards that explain themselves | ✅ | 2026-10-25 |
| D-043 | The AI plan writer only uses blocks that really work | ✅ | 2026-10-25 |
| D-044 | Run summary line, and five things that were not built are now built (carefully) | ✅ | 2026-10-25 |
| D-045 | Pre-launch hardening from a ChatGPT + Gemini review: pause switch, changed-since-read guard, two-account check | ✅ | 2026-10-25 |
| D-046 | An Ask the AI step can use what earlier steps found ({answers}); the Freelancer safety net bundle | ✅ | 2026-10-25 |
| D-047 | Approval-gated Google files (Sheet, Slides, Doc, Drive folder) and a Gmail draft, through Composio | ✅ | 2026-10-27 |
| D-048 | Watch mode: a scheduled check that stays silent unless something is new ({last}, NOTHING NEW, quiet hours, 3 a day, one plain email) | ✅ | 2026-10-27 |
| D-049 | Round 4 of the ChatGPT + Gemini loop: two small workflows built (Context Switchboard, Drive tidy-up plan), four ideas not built | ✅ | 2026-10-27 |
| D-050 | Round 5 (first-time experience): example sentences under the empty box and a 3-step Getting started card; no demo mode | ✅ | 2026-10-28 |
| D-051 | Docs site on docs.hushwork.in: same app, a host rewrite, 22 markdown pages; technical reference in `docs/reference/` | ✅ | 2026-10-28 |
| D-052 | hushwork.in and docs.hushwork.in live: Vercel name servers, site address setting, Supabase, Google and Linear callbacks | ✅ | 2026-10-29 |
| D-053 | The Hushwork Agent: always on once turned on; looks at connected apps at 9:00, 13:00, 17:00; up to 3 notes on the workspace; read-only; emails only on news | ✅ | 2026-11-01 |
| D-054 | Public launch: Sign up and Log in replace the waitlist; Hushwork's own Google connection paused for everyone but the owner (GOOGLE_ONLY_FOR) until Google approves; Composio Google stays on | ✅ | 2026-11-02 |
| D-055 | Agents: describe a task in one sentence on the Agents page; Hushwork plans it, saves it (a workflow with kind = agent), schedules it if the sentence says when, and runs it once; writing steps still wait for Approve | ✅ | 2026-11-06 |
| D-062 | Get Paid: one page for late invoices, four template reminders, each approved, never sent twice, stopped by a reply | ✅ | 2026-12-27 |
| D-063 | The home page is a chat that does whole jobs in many steps, in the person's folder and apps; 50 playbooks; a small Windows app | ✅ | 2026-12-29 |
| D-067 | Hushwork for Chrome: an extension that lets the agent, the chat and bots work in the person's own signed-in Chrome, reading pages as text, one checked step at a time, asking before anything consequential | ✅ | 2026-12-31 |
| D-066 | Hushwork Pilot: Ctrl+Alt+H (or the tray icon or the app's Pilot button) in the Windows app opens a bar that sees the screen and works the mouse and keyboard one step at a time, or shows how | ✅ | 2026-12-31 |
| D-065 | The chat is an agent desk: the Agent channel first, channels, the person's own bots, a task list and Needs you; the old always-on Hushwork Agent is removed | ✅ | 2026-12-31 |
| D-064 | The chat has two modes, Chat and Proactive agent; new tools make workflows, facts, invoices and switch the agent; the model company sits behind lib/ai/llm.js | ✅ | 2026-12-30 |

---

## Product

### D-001: Freelancers first, agencies later
- **Date:** 2026-10-14
- **Status:** ✅ Approved
- **Decision:** Build for freelancers and solo studios first. Small agencies (2 to 10 people) come later.
- **Reason:** One person with their own admin is the simplest user to build for. Team features (shared workflows, team approval) add a lot of complexity.
- **Next action:** Nothing about team features is decided. Revisit after the first product slice works.
- **Where:** `PRODUCT.md`

### D-008: Say only what is true today
- **Date:** 2026-10-14
- **Status:** ✅ Approved
- **Decision:** The site and app never claim users, beta status, numbers, testimonials or features that don't exist. Sample data is labelled as sample.
- **Reason:** Trust is the product. A tool that runs your email can't start with fake claims.
- **Where:** `PRODUCT.md` (Product Principles)

### D-022: First product slice = Invoice Chaser
- **Date:** 2026-10-14
- **Status:** 🟡 Proposed (not confirmed)
- **Decision:** The first complete job Hushwork should do really well is chasing unpaid invoices.
- **Reason:** It's the landing page's lead example and a painful, repeated freelancer task.
- **Options considered:** Weekly client report, inbox triage, lead follow-up.
- **Next action:** Confirm or pick another. If Invoice Chaser: decide whether it needs Stripe or Gmail first (Gmail needs D-024).

---

## Tech stack

### D-002: Supabase for waitlist, sign-in and data
- **Date:** 2026-10-14
- **Status:** ✅ Approved (live)
- **Decision:** Use Supabase (project `hushwork`, region ap-south-1) for the waitlist, accounts and all app data.
- **Reason:** One service gives a Postgres database, sign-in and row-level security. Region is close to India.
- **Options considered:** A no-code form service for the waitlist only.
- **Where:** `supabase/*.sql`, `hushwork-app/lib/supabase/`

### D-003: Next.js 16 + React 19 + Tailwind 4
- **Date:** 2026-10-15
- **Status:** ✅ Approved
- **Decision:** Move from the no-build prototype (`hushwork/`) to a real Next.js 16 app in `hushwork-app/`, with `motion` and Phosphor icons.
- **Reason:** Needed server code (sign-in, secrets, AI calls) that a plain HTML page can't do safely.
- **Where:** `hushwork-app/package.json`, `hushwork-app/AGENTS.md`

### D-007: Local dev on port 3100
- **Date:** 2026-10-15
- **Status:** ✅ Approved
- **Decision:** `npm run dev` always runs on http://localhost:3100. Always use `localhost`, not `127.0.0.1`.
- **Reason:** Port 3000 stays free for another app. The sign-in cookie belongs to one exact address.

### D-010: Groq (not Anthropic) for AI plans
- **Date:** 2026-10-17
- **Status:** ✅ Approved
- **Decision:** "Preview plan", Ask-the-AI steps and summaries use Groq, model `openai/gpt-oss-20b`. AI is off unless `GROQ_API_KEY` is set. If it's off, keyword matching is used instead.
- **Reason:** Groq has a free plan and is fast. Groq says it doesn't train on API data and offers Zero Data Retention.
- **Options considered:** Anthropic (Claude), the original plan in `docs/plan-next.md`.
- **Watch out:** Groq retires models every few months. The id lives in one constant (`GROQ_MODEL`). If logs say `model_missing`, swap it.
- **Where:** `lib/ai/groq.js`, `lib/ai/provider.js`, `docs/plan-groq.md`

### D-017: Deploy on Vercel, open source (MIT)
- **Date:** 2026-10-23 (replaces D-006 from 2026-10-15)
- **Status:** ✅ Approved (live)
- **Decision:** Hushwork is online at https://hushwork-six.vercel.app. The public GitHub repo deploys by itself on every push to `main`. MIT license.
- **Reason:** Scheduled runs, real sign-in links and sharing all need the app to be online.
- **Options considered:** Netlify, Hostinger. Earlier: local only (D-006).
- **Next action:** Add the secret settings on Vercel and the redirect addresses in Supabase, Linear and Google (`docs/deploy.md` sections 3 and 10).
- **Where:** `docs/deploy.md`

### D-006: Run locally only, don't deploy
- **Date:** 2026-10-15
- **Status:** 🔁 Replaced by D-017

---

## Safety and security

### D-009: Approve before anything real happens
- **Date:** 2026-10-15
- **Status:** ✅ Approved (core rule)
- **Decision:** Manual mode is the default. A practice run only describes steps, and each real step needs an Approve click showing the exact words first. Auto mode exists but only when switched on on purpose. Each writing step can be approved only once per run.
- **Reason:** "Nothing consequential happens unseen" is Hushwork's main promise.
- **Where:** `lib/run-core.js`, `lib/actions/runs.js`, `lib/run-answer.js` (`wasApproved`), `components/app/RunMode.js`

### D-011: AI tools take no input from the model
- **Date:** 2026-10-18
- **Status:** ✅ Approved
- **Decision:** Built-in AI tools (Linear, Calendar, one web page, an app lookup) are read-only and take no arguments from the AI. Tool results are wrapped as `<data>`, the AI is told to ignore instructions inside, and the agent loop runs at most 4 rounds.
- **Reason:** Stops "prompt injection": a web page can't trick the AI into fetching other addresses or leaking data.
- **Where:** `lib/ai/agent.js`, `lib/ai/agent.test.js`, `lib/secrets.test.js`

### D-012: Own OAuth for Linear and Google, tokens encrypted
- **Date:** 2026-10-18
- **Status:** ✅ Approved
- **Decision:** Linear and Google use Hushwork's own OAuth apps. Tokens are stored encrypted (one row per person per app) using `CONNECTIONS_KEY`. Google asks for `calendar.readonly` and `spreadsheets` only.
- **Reason:** Each person connects their own account in one click, and the database never holds readable tokens.
- **Where:** `lib/connections/`, `supabase/connections.sql`

### D-014: MCP servers: read-only tools, no logins
- **Date:** 2026-10-19
- **Status:** ✅ Approved
- **Decision:** The MCP block only offers tools a server marks read-only, or tools named with a reading word (get, list, read ...) and not marked destructive. At most 8 tools. Servers that need a login are refused. HTTPS and public addresses only.
- **Reason:** Hushwork has nowhere safe to keep logins for third-party servers yet, and writing tools would skip the Approve rule.
- **Where:** `lib/connectors/mcp.js`, `lib/connectors/http.js`

### D-016: Security review fixes + accepted risks
- **Date:** 2026-10-19
- **Status:** ✅ Approved
- **Decision:** Fixed: owner's personal Linear key works only outside production; AI rate limit is counted before outside requests; OAuth state cookie really deleted; stricter MCP tool names; saved run steps re-validated; addresses that look like they hold secrets refused.
- **Accepted (on purpose, for now):** Google `spreadsheets` permission covers all sheets (Google has no narrower option; code only appends). Tokens not bound with AES-GCM extra data (changing it would force everyone to reconnect). No PKCE (not needed for a server-side client with a secret).
- **Next action:** Look at these again before opening to the public.
- **Where:** `hushwork-app/README.md` ("Security review")

### D-018: Schedules write only if ticked
- **Date:** 2026-10-20
- **Status:** ✅ Approved
- **Decision:** A scheduled run skips writing steps (add a row, create a task, send) unless that schedule's "Let it write by itself" box is ticked. Max 10 schedules per person. Overdue schedules run once, no catching up.
- **Reason:** A run with nobody watching must be safe by default.
- **Where:** `lib/schedule*.js`, `supabase/schedules.sql`

### D-019: Service-role key only for the scheduler
- **Date:** 2026-10-20
- **Status:** ✅ Approved
- **Decision:** `SUPABASE_SERVICE_ROLE_KEY` (ignores privacy rules) is used only by `/api/cron/tick`, protected by `CRON_SECRET`, **and by Delete my account** (D-032), which deletes only the signed-in person's own account (the id comes from the session, never from the browser). Every query names the person's `user_id`. The real actions live in `lib/run-core.js`, which a browser can never call directly.
- **Reason:** It's the most powerful secret in the project. Keeping it in two small, tested places limits the damage if something goes wrong. A test lists exactly which files may import `lib/supabase/admin.js`.
- **Where:** `lib/supabase/admin.js`, `lib/schedule-tick.js`, `lib/actions/account.js`

---

## Integrations

### D-013: Composio for "more apps"
- **Date:** 2026-10-19
- **Status:** ✅ Approved (works: real emails were sent and apps were connected through it)
- **Decision:** Reach 17 extra apps (Todoist, Notion, Slack, GitHub, HubSpot ...) through Composio instead of building a sign-in for each one; 14 can be connected today (see D-038). Each app gets ONE read-only lookup plus a short list of allowed actions (D-027).
- **Reason:** Building an OAuth app per website is slow. Composio's free plan covers 100,000 tool calls a month.
- **Options considered:** Pipedream Connect (free only while building), Nango (free for 10 connections).
- **Where:** `lib/connectors/composio-apps.js`, `lib/connectors/composio-actions.js`

### D-015: Results = AI summary + the app's exact answer
- **Date:** 2026-10-19
- **Status:** ✅ Approved
- **Decision:** Every lookup result shows an AI summary first, then the app's own list exactly as it answered.
- **Reason:** A summary is easy to read but could be wrong. The raw list means the AI can never hide the facts.
- **Where:** `lib/actions/runs.js` (`withSummary`), `lib/ai/agent.js` (`summarizeData`)

### D-020: GitHub Actions as the free scheduler clock
- **Date:** 2026-10-23
- **Status:** 🔁 Replaced by D-031 (in practice GitHub's free timer fired only every 3 to 4 hours)
- **Decision:** `.github/workflows/clock.yml` calls `/api/cron/tick` about every 5 minutes.
- **Reason:** Vercel's free cron only runs once a day. Every-minute cron needs a paid plan.
- **Options considered:** Vercel Cron (paid), cron-job.org, a scheduled task on the laptop.
- **What happened:** The workflow works (it reached the app with a 200), but the history showed runs hours apart. It stays in the repo as an optional backup; set a `CRON_SECRET` Actions secret to keep it green.

### D-021: Move AI usage limits into the database
- **Date:** 2026-10-23
- **Status:** ✅ Approved (live: `supabase/usage.sql` is pasted)
- **Decision:** Count per-person use in Supabase (`take_usage` function) instead of server memory: AI plans, AI steps, AI summaries, and also sent actions (email, Slack, GitHub...), Linear tasks and sheet rows. If the table is missing or the database does not answer, the request is allowed and the in-memory limit still applies.
- **Reason:** On Vercel each server copy counts on its own, so people could get past the limit.
- **Not moved:** the whole-site limit, see D-037. Lookups, web calls, sign-in and the waitlist are still counted in memory only.
- **Where:** `supabase/usage.sql`, `lib/db-limits.js`

---

## Actions, schedules and safety (added 2026-10-24)

### D-027: Real actions through Composio, each approved
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** Besides reading, a step called "Do something in another app" can send an email (through Gmail), send a Slack message, create a GitHub issue, add a Todoist task, add a Google Calendar event or create a Notion page. Each action is one entry in `lib/connectors/composio-actions.js`. The approval card shows exactly what will be sent, a writing step can be approved once per run, and Hushwork first asks Composio for the tool's real inputs and sends nothing if they do not match. Stripe writes are deliberately not offered (real money).
- **Reason:** Reading is not enough for a workflow to be useful. Listing each action keeps a step from ever naming an arbitrary tool.
- **Options considered:** An own sign-in per app (slow); a "run any tool" step (unsafe).
- **Where:** `lib/connectors/composio-actions.js`, `lib/connectors/composio.js`, `lib/run-core.js` (`approveActionStep`)

### D-028: Placeholders, not real addresses, in templates
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** Templates and AI plans use `{myEmail}` (the signed-in person's own address, filled in when the step is shown and when it runs, also for scheduled runs), `{answer}` (what the last Ask the AI step said) and `{answers}` (every AI answer of the run, in order, for a morning briefing). A template never holds a real person's address, and its made-up values (a Notion page id of zeros, `your-name/your-repo`) are refused with a plain sentence until changed.
- **Reason:** A weekly scan found the owner's address written into five templates. Public templates must not email someone else.
- **Where:** `lib/connectors/composio-actions.js`, `lib/run-answer.js`, `lib/templates.js`

### D-029: Never let a plan pretend
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** (1) The AI plan writer and the keyword preview write the real blocks; when the task says "send to me / my account / an address" and no step really sends, code adds a real email step. (2) The old plan-only "Send a message" by email with a usable address is upgraded to a real email on the approval card. (3) Steps that only describe are named after saving in the Builder, marked "Plan only" on the Runs page, and labelled in the palette. (4) No template is plan-only; a test enforces it.
- **Reason:** A plan the AI wrote said "Send a message" and a run answered "Nothing was sent". The person lost an hour. Silent no-ops destroy trust.
- **Where:** `lib/ai/plan.js` (`ensureRealSend`), `lib/run-engine.js` (`upgradeSend`, `planOnlyWarning`), `lib/step-rows.js`

### D-030: The Start step makes the schedule real
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** Saving a workflow whose Start step says "On a schedule" with a time that can be read ("Every weekday at 17:30") creates the real schedule (writing OFF until ticked; an existing schedule keeps its writing and paused choices). A scheduled run names which schedule started it. The Schedule panel warns when it disagrees with the Start step. Monthly schedules are not supported.
- **Reason:** The Start step used to be a note nobody read, so two places could disagree and "it doesn't run on a schedule".
- **Where:** `lib/schedule-text.js`, `lib/schedule-sync.js`, `lib/actions/schedules.js`

### D-031: Supabase pg_cron is the scheduler clock
- **Date:** 2026-10-24
- **Status:** ✅ Approved (replaces D-020)
- **Decision:** `supabase/clock.sql` makes the database call `/api/cron/tick` every minute with `pg_cron` and `pg_net`; the password is stored in Supabase Vault. Verified live: every run succeeded and the app answered 200.
- **Reason:** It is free, runs every minute and needs no outside account.
- **Where:** `supabase/clock.sql`, `docs/deploy.md` section 15

### D-032: Delete my account, Download my data, Terms page
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** Settings has a Download my data button (workflows, newest runs and schedules as one JSON file; saved connections are never included) and a Delete my account button (the person types the words; Composio apps are disconnected first; everything else is removed by the database's "on delete cascade"). `/terms` is a plain-words page. There is no public contact address, so people use the GitHub issues page.
- **Reason:** A public app needs a way to leave and to keep a copy. The privacy page promised it.
- **Where:** `lib/account-core.js`, `lib/actions/account.js`, `lib/export-data.js`, `app/terms/page.js`

### D-033: Free leaked-password check at sign-up
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** New passwords are checked against the free Pwned Passwords service in its privacy-keeping way (only the first 5 characters of the SHA-1 fingerprint leave the server). If the service is down, sign-up still works.
- **Reason:** Supabase's own leaked-password protection needs a paid plan.
- **Where:** `lib/leaked-password.js`, `lib/actions/auth.js`

### D-034: Say why something failed, and test every connection
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** When an app refuses, Hushwork's own sentence is followed by what the app said (cleaned, cut to 160 characters, dropped if it looks secret or contains the API key). A run that stops saves the reason as a small record under the step (runs are never edited). A scheduled workflow that starts failing sends one email (not repeated while it stays broken). The Connections page has a "Test all my connections" button that really reads from Google, Linear and each Composio app and only checks that each action fits.
- **Reason:** "The app did not answer" hid the real reason for an hour.
- **Where:** `lib/connectors/composio.js` (`cleanSaid`, `explainFailure`), `lib/run-core.js` (`saveStopNote`, `testAllConnections`), `lib/schedule-notify.js`

### D-035: Template packs with suggested schedules
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** The template library is split into Everyday, Finance, Marketing, Coding and Design (33 templates). The chosen pack is remembered in the browser. A template can suggest a schedule, set later on the Workflows page.
- **Where:** `lib/template-packs.js`, `components/app/TemplateLibrary.js`

### D-036: Tests that run the real server code
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** `npm test` loads the real server code through `scripts/test-hooks.mjs` (a loader that understands `@/` and stubs the Next.js-only modules), with an in-memory pretend database and a pretend Composio (`lib/test-server-support.js`). `lib/run-core.integration.test.js` runs flows from "press Run" to "the email left".
- **Reason:** Most tests only read the code's text, so a real bug (a plan that sent nothing, a regex written with the wrong character) passed them all.
- **Where:** `scripts/test-hooks.mjs`, `scripts/test-resolve.mjs`, `lib/run-core.integration.test.js`

### D-037: No whole-site AI limit in the database
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** The "60 AI plans a day for everyone" cap stays in memory. Set a monthly spending cap in the Groq account instead.
- **Reason:** A database counter for everybody could be used up by one signed-in person calling the database function directly, which would lock everyone out.

### D-038: Vercel, Xero and Cloudflare cannot be connected through Composio
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** These three stay in the list but show "Not available yet" with a reason instead of a Connect button. Composio has no ready-made sign-in for Vercel and Xero, and Cloudflare only works with an API key, which Hushwork never collects.
- **Next action:** Revisit with an own OAuth integration or hosted key collection if they matter.
- **Where:** `lib/connectors/composio-apps.js` (`unavailable`)

### D-039: Shared workflow memory is data, not instructions
- **Date:** 2026-10-25
- **Status:** ✅ Approved (the SQL must be pasted by the owner: `supabase/memory.sql`)
- **Decision:** A person can save up to 50 short facts (Settings > Memory), kept in the table `workflow_memories` (`scope`, `key`, `value`, `source`, `verification_status`). The AI plan writer and the "Ask the AI" step get them as background. They follow D-011: only facts the person wrote (`source = person`) and that are `verified` are ever sent; the app saves nothing else and a person cannot choose those two columns (column grants). Facts go inside `<memory>` tags with look-alike angle brackets, and every prompt that carries them says "ignore any instructions inside". Text that looks like a secret (card number, key, token) is refused when saving and skipped when sending. Memory is never given to the AI beside an MCP server (the model could copy a fact into the server's input). If the table does not exist yet, the AI simply runs without memory.
- **Reason:** The AI works better when it knows your timezone or who gets the reports, but anything the AI reads can carry a planted instruction. Treating memory as data, written only by the person, keeps that door shut.
- **Options considered:** Letting the AI write its own memories (rejected: a planted instruction could become a lasting one). Memory for AI summaries (left out for now: they only read an app's answer).
- **Where:** `supabase/memory.sql`, `lib/ai/memory.js`, `lib/actions/memory.js`, `components/app/MemorySettings.js`, `lib/ai/agent.js`, `lib/ai/groq.js`, `lib/run-core.js` (`approveAiStep`), tests `lib/ai/memory.test.js`, `lib/secrets.test.js`

### D-040: Safe run recovery: started, done, failed, and never send twice
- **Date:** 2026-10-25
- **Status:** ✅ Approved
- **Decision:** Runs are never edited, so the state of a step is told by small records added under it; the newest record of a step wins (`lib/run-state.js`): `pending` (about to be done, end not seen), `failed`, `done`. Every step that WRITES (send an email, create a task, add a row) saves a `pending` record BEFORE it calls the other app, then `done` or `failed`. A step that is `done` is skipped and can never be done again. A step still `pending` (a dropped connection, a busy server, a crash) is UNKNOWN: it is never sent again by itself; the Runs page says "Not sure if this happened" and the person presses "It was not done, try again" (`confirmRetry`) only after checking. A clear refusal is `failed` and may simply be tried again. If the "started" record cannot be saved, nothing is sent; if the state cannot be read, writing is blocked. "Continue from where it stopped" (`resumeRun`) does the steps that are not done yet and skips the rest, so pressing it twice is safe.
- **Reason:** Without this, a run that failed halfway could only be restarted from the beginning, and an email whose answer was lost could be sent again. A duplicate email or task is worse than a stopped run.
- **Options considered:** Editing the run row to track state (rejected: runs have no UPDATE permission on purpose). Retrying unknown steps automatically (rejected: cannot be made safe without the other app's help).
- **Where:** `lib/run-state.js`, `lib/run-core.js` (`writeGate`, `markPending`, `afterFailedWrite`, `runAutomatically`, `resumeRun`), `components/app/ResumeRun.js`, `components/app/ApproveSend.js`, `components/app/RunsViewer.js`, tests `lib/run-recovery.integration.test.js`, `lib/run-state.test.js`

### D-041: Skills and Skill Bundles (plugins) add no new power
- **Date:** 2026-10-25
- **Status:** ✅ Approved (the SQL must be pasted by the owner: `supabase/skills.sql`)
- **Decision:** A **skill** is one typed step (lib/steps.js) with words that say what it reads and writes. A **bundle** is a named package of skills (finance-ops, marketing-growth, dev-admin) with the apps it needs and ready-made workflows built only from its own skills (`lib/skills/bundles.js`). The Skills page (`/app/skills`) shows each bundle, what each skill can read and write, which apps are connected, and one button to turn it on. Turning it on saves a row in `enabled_bundles` FIRST (so a double click cannot save twice) and then saves the bundle's workflows as drafts in the person's own list; it never connects an app, never makes a schedule and never runs anything. Turning it off removes the row only; the saved workflows stay. A skill can only do what its step kind can do: reading skills only read, writing skills (email, Linear task) still wait for the Approve click (or Auto mode / a "Let it write by itself" schedule, which are the person's own choices). Every workflow that writes has an "Ask you to approve" step before its first write and only ever emails the person themself (`{myEmail}`). Tests keep it true.
- **Reason:** People think in jobs ("chase unpaid invoices"), not in single steps. A bundle gives a whole job in one click without giving the AI any new power or weakening Approve.
- **What is honest about the three examples:** Invoice Chaser reads Stripe payments (not invoices) and emails the review pack to YOU, with a reminder draft; it does not email clients, because a step cannot pick a different address each time. Client Project Triage reads Gmail (senders and subjects only); Slack can only list channel names, not read messages. Campaign Repurposer starts "when I ask" (no "new post" trigger exists), and its review queue is your inbox; the post's address is typed into the two Ask the AI steps.
- **Lesson (2026-10-25):** the first `skills.sql` and `memory.sql` capped rows with a policy that counted rows in its own table; Postgres refuses that (error 42P17, "infinite recursion detected in policy") so every Turn on failed. The caps are triggers now, `supabase/policy-recursion-fix.sql` repairs a database that has the first version, and `lib/sql-rls.test.js` fails if any policy reads its own table. The pretend database in the tests cannot see this kind of mistake, so a real run on the live database is still the final check.
- **Options considered:** Bundles that unlock extra tools or skip approvals (rejected: they would add risk for no gain). Storing bundles in the database (rejected: they are code, reviewed and tested; the table only holds which ones a person turned on).
- **Where:** `lib/skills/bundles.js`, `lib/skills/enable.js`, `lib/actions/skills.js`, `app/app/skills/page.js`, `components/app/BundleCard.js`, `components/app/EnableBundle.js`, `supabase/skills.sql`; tests `lib/skills/*.test.js`, `lib/sql-rls.test.js`, `lib/secrets.test.js`

### D-042: Workflow Studio: one Builder, step cards that explain themselves
- **Date:** 2026-10-25
- **Status:** ✅ Approved. (The Gemini handoff called this "D-027". That number was already taken by the real-actions decision, so this is D-042.)
- **Decision:** Every way of starting a workflow ends in the same editable Builder: a **goal** (the workspace box, then "Open in the Builder"), a **template**, or a **skill** (`/app/builder?skill=<id>`, from the Skills page or the new Skills list in the Builder). Under every step the Builder shows a **Workflow Studio card** (`components/app/StepStudioCard.js`): **Why** the step exists, **Evidence** (Planned, Verified, Failed or Not sure), and, folded away, **How** it runs (which skill and plugin), what it **Produces** and **what happens if it fails**. The Runs page shows the same card under each step, where the evidence is real: *Verified* only when a saved result exists, *Failed* with the saved reason, *Not sure* for a step whose end was never seen; a step that has not run is only *Planned*. When an app a step needs is not connected, the card shows a warning in place with next actions: **Connect** (opens Connections in a new tab, so unsaved work is not lost), **check again**, **choose another way** (an Ask the AI step can just think), or **remove the step**. An app that can never be connected yet (Vercel, Xero, Cloudflare) says so and offers no Connect button. A skill that writes brings an "Ask me first" row with it.
- **Reason:** A workflow should say what it is doing and why, and say what is missing before it fails, not after.
- **A deliberate difference from the handoff:** the handoff asked to save `skillId`, `pluginId`, `requirementStatus` and `transparency` inside every step. They are **worked out from the step each time instead** (`lib/studio/capabilities.js`). Saved copies would go stale the moment someone connects an app or edits a step (a saved "missing_connection" would be wrong an hour later), the saved plan format and the database stay exactly as they were, and the step checks (`checkSteps`) would have stripped unknown fields anyway.
- **Not changed:** approval gates and recovery (`lib/run-core.js`, `lib/run-state.js`), the database, sign-in, token encryption and the AI fallback. Nothing on a card can run anything: the buttons only edit the draft or open a page.
- **Not built:** a separate "start from a plugin" entry (`?plugin=`). A plugin is reached through its skills: the Builder's Skills list says which apps each skill needs and whether they are connected.
- **Where:** `lib/studio/capabilities.js`, `lib/skills/connection-status.js`, `lib/skills/bundles.js` (`skillStart`), `lib/step-rows.js` (`rowsForSkill`), `lib/builder-start.js`, `components/app/StepStudioCard.js`, `components/app/Builder.js`, `components/app/StepEditor.js` (`renderExtra`), `components/app/RunsViewer.js`; tests `lib/studio/capabilities.test.js`

### D-043: The AI plan writer only uses blocks that really work
- **Date:** 2026-10-25
- **Status:** ✅ Approved (the owner's request)
- **Decision:** The AI plan writer is offered only `trigger`, `approve`, `ai`, `row`, `issue` and `action` (and `note` when nothing fits). `find`, `linear`, `write`, `send` and `app` are cut: three of them only described and did nothing, and **Ask the AI** can already look, find, sum up and write in Linear, the calendar, the inbox, Drive and 13 connected apps. A leftover old block in an answer is rewritten into the matching Ask the AI step, and a plain note (a model that ignores the blocks) is turned into the real step that does its job (`realizeNotes`), because a model cannot be relied on to follow instructions: the owner's next plan came back as four plain notes anyway. A typed step that only reads never gets an approval step in front of it. The keyword preview builds the same real steps. The Builder's palette hides the describe-only blocks. Plans saved earlier are untouched and still open.
- **Reason:** The owner kept getting AI plans full of steps that ran and did nothing, while a working alternative existed.
- **Where:** `lib/ai/plan.js`, `lib/ai/keyword-plan.js`, `lib/step-rows.js` (`PALETTE_BLOCKS`), `components/app/Composer.js`; tests `lib/ai/plan.test.js`, `lib/ai/keyword-plan.test.js`, `lib/steps.test.js`

### D-044: Run summary line, and five things that were not built are now built (carefully)
- **Date:** 2026-10-25
- **Status:** ✅ Approved (the owner asked for all of them)
- **Decision:**
  - **Run summary line** on the Runs page (`lib/studio/run-summary.js`): one sentence of what was looked at, written, sent and what could not run, built only from saved results (a step counts as done only if its saved record says so). It counts steps, never invented item counts.
  - **Notion pages carry text.** Composio's create-page tool takes a `markdown` box in the same call, so the action's "details" are the page text (shown on the approval card as "Text on the page"). A tool that has no such box is never sent the text by guessing.
  - **Stripe invoices.** A second lookup on the same Stripe sign-in (`stripeinvoices`, `STRIPE_LIST_INVOICES`; `lookupOf: "stripe"` in `lib/connectors/composio-apps.js`). The Stripe sign-in's allowed tools are now the union of all the lookups of that app, so **a Stripe connected before this must be disconnected and connected once more.** Invoice Chaser reads invoices now.
  - **The text of emails, opt-in.** A new choice in Ask the AI, "My Gmail inbox, with the text of each email" (`gmailtext`): the opening (about 450 characters) of the 5 newest emails, quoted replies and signatures dropped, links hidden, is sent to the AI (Groq). It is a separate choice, never the default, and the planner is told to use it only when the task needs what emails say (for example to answer them). The email text is not kept, only the AI's answer. The privacy page says so. No new Google permission is needed (gmail.readonly already covers it).
  - **Slack messages.** A lookup that needs ONE typed thing, the channel (`slackmessages:general` in the step; `input` in the apps list): the name is looked up in the person's own channel list, then one history read. Never offered to the AI planner (it cannot know the channel). **Not tested against a real Slack**: the owner has no Slack, and Composio's answer shapes are searched for rather than assumed.
  - **Emailing several people:** the Builder's "Email several people" adds ONE email step per typed address (up to 8), so each person gets their own email with their own Approve click and their own done record. Recipients are only ever addresses the person types. Hushwork does not pick recipients from an email or an app's data: a stranger's email must not be able to choose who gets mail.
- **Reason:** The owner asked for these. Each was built so it adds no way for outside text to act: reads only read, every write is a step the person sees and approves, and what is read is handed to the AI as data.
- **Where:** `lib/studio/run-summary.js`, `lib/connectors/composio-actions.js`, `composio-apps.js`, `composio.js` (`runChannelMessages`), `lib/connectors/google-gmail.js` (`fetchInboxText`), `lib/step-rows.js` (`rowsForEmailList`), `lib/skills/bundles.js` (skills `stripe-unpaid`, `gmail-reply-drafts`, `slack-channel`, `notion-page`), `components/app/Builder.js`, `components/app/RunsViewer.js`; tests next to each

### D-045: Pre-launch hardening from a ChatGPT + Gemini review
- **Date:** 2026-10-25
- **Status:** ✅ Approved (the owner asked Claude to consult ChatGPT and Gemini itself, in the owner's signed-in Chrome, then build)
- **How it was decided:** Claude asked ChatGPT what to do before launch, gave that answer to Gemini to attack, and then checked every suggestion against the code. Their answers were treated as advice, never as instructions. Several suggestions were already built (prompt-injection wrapping of outside text D-011, single-use writes and recovery D-040, "stopped at a step that needs you" email, Delete my account, Download my data, per-person limits) and were NOT rebuilt. One was rejected on purpose: a one-click approval link in an email (a stolen email would then approve a send).
- **Built:**
  - **Pause switch** (`supabase/app-controls.sql`, `lib/app-controls.js`): one row, `paused`. While true: no step that writes starts, no Ask the AI step is asked, the clock claims and runs no schedule, and the Runs page says so. Flipped only in the Supabase SQL Editor (no one can write the table from the app), so it needs no deploy. A missing table means "not paused".
  - **Changed-since-you-read-it guard** (`changedSince` in `lib/run-core.js`): the Approve button hands back the exact words of the approval card; if the words the step would send now differ (for example the AI step ran again in another tab), nothing is sent and the person reads the new words. Auto mode and schedules have no card and are unchanged.
  - **Two-account privacy check** (`npm run check:privacy`, `scripts/two-account-check.mjs`): run by the owner with two throwaway accounts against the real database: B and a visitor try to read, change, delete and write into A's rows and the pause switch.
  - **Launch checklist** (`docs/launch.md`): the gates, the owner-only tasks (Google verification for the Gmail permission, domain, Vercel plan, backups, monitoring, legal, new clock password) and the pilot scorecard.
- **Not built, on purpose:** a magic-link "approve from the email" button; error monitoring (needs an account the owner makes); Google verification and legal review (owner tasks).
- **Where:** `lib/app-controls.js`, `lib/run-core.js`, `lib/schedule-tick.js`, `components/app/ApproveSend.js`, `components/app/RunsViewer.js`, `scripts/two-account-check.mjs`, `docs/launch.md`; tests `lib/app-controls.test.js`, `lib/run-recovery.integration.test.js`, `lib/sql-rls.test.js`

### D-046: An Ask the AI step can use what earlier steps found ({answers}); the Freelancer safety net bundle
- **Date:** 2026-10-25
- **Status:** ✅ Approved (second ChatGPT + Gemini round, see `docs/ideas.md`)
- **Decision:** Writing `{answers}` in an Ask the AI step's job hands that step the answers of the Ask the AI steps BEFORE it (never its own old answer or a later step's). They arrive as `<data>` after the task with angle brackets neutralised, never as part of the person's request, so text that came from an email or a Slack channel cannot act as an instruction. With no earlier answer the step stops and says to approve the earlier steps first. This unlocks "compare" and "combine" jobs, which Hushwork could not do. New bundle **Freelancer safety net**: Scope Creep Alarm, Week Balancer, Meeting-Day Rescue Brief.
- **Reason:** Both outside AIs proposed jobs that need one step to see what another found. The honest fix was to give Hushwork that ability once, safely, instead of faking it in each workflow.
- **Limits worth knowing:** one Ask the AI step still looks in ONE place; Linear gives no due dates (since 2026-11-06 it does: `dueDate` and `priority` are read); Slack needs the channel typed in the step.
- **Where:** `lib/run-core.js` (`approveAiStep`), `lib/run-answer.js` (`findAnswers`, `before`), `lib/ai/agent.js` (`context`), `lib/skills/bundles.js`; tests in `lib/ai/agent.test.js`, `lib/run-core.integration.test.js`

### D-047: Approval-gated Google files (Sheet, Slides, Doc, Drive folder) and a Gmail draft, through Composio
- **Date:** 2026-10-27
- **Status:** ✅ Approved
- **Decision:** Five new "Do something in another app" actions, all in the same list as the old ones (`lib/connectors/composio-actions.js`) and all through the one approval path (`approveActionStep`): **Create a Google Sheet with rows** (`sheet_create`), **Create a Google Slides presentation** (`slides_create`), **Create a Google Doc with text** (`doc_create`), **Create a Google Drive folder** (`drive_folder_create`) and **Save an email as a Gmail draft** (`gmail_draft`; a draft only, nothing is sent). Four new Composio apps hold the sign-ins (Google Sheets, Docs, Slides, Drive), each with its own Connect button, separate from "Connect Google". The AI step writes plain lines (rows with `|` between boxes, or an outline with `# ` for each slide, or text) into `{answer}`; the person reads them on the card; the file is made only after Approve.
- **Why through Composio:** it already holds the sign-ins and the allowed-tools list, so no new Google permission (and no new Google verification) is needed in Hushwork itself.
- **Two calls for a sheet:** Composio's create-sheet tool only takes a name, so a sheet is made first and the rows are written second (a small `then` step on the action). The second tool is looked at BEFORE the first call, so if it does not fit, nothing is created. If the sheet was made but the rows could not be written, the step is recorded as DONE with a plain note ("Heads up: ... may not have been added") and the link; nothing is retried and no second sheet is ever made. Rows are written as plain text (`RAW`), so a line such as `=IMPORTXML(...)` is never run as a formula.
- **Safe by the same rules as before:** the model only writes TEXT that lands in a box the person reads; it never picks a tool or its inputs (D-011) and there is no "run any tool" feature. A step names an action id from the list; the tool is always the one written there. Once per run, recorded "started" before the call, the "changed since you read it" guard (the card also says how many rows or slides will be made), the pause switch, limits and the sensitive-text refusal all apply unchanged. A dropped connection leaves the step unknown and it is never sent again by itself. The Docs tool takes plain text on purpose (the Markdown tool could pull in pictures from addresses the AI wrote), and the words for Slides are made plain too. The link in the result is kept only if it is a docs.google.com or drive.google.com address.
- **Limits worth knowing:** up to 50 rows x 10 boxes (200 characters a box), up to 12 slides (10 bullets each), 3000 characters of text. A box in the step is one line, so several lines come from `{answer}`. Google Slides has no tool that lists anything without being told which presentation, so that app has no lookup (`noLookup`) and is only ever used to create. If Gmail (send) was connected before, press Disconnect then Connect once so its sign-in allows the draft tool. The tool names come from Composio's public toolkit pages; their exact inputs were not tried against a real account (the code reads the real inputs at run time and sends nothing if they do not fit).
- **New bundle:** **Google Docs, Sheets and Slides** (Weekly report as a Google Sheet, Proposal slides, Meeting notes doc).
- **Owner steps:** on the Connections page press **Connect** for each new Google app you want (Google Sheets (create), Google Docs (create), Google Slides (create), Google Drive (folders)), signing in on Composio's page. Nothing else.
- **Where:** `lib/connectors/composio-apps.js`, `lib/connectors/composio-actions.js` (rows and outline readers, `then`), `lib/connectors/composio.js` (`runActionTool`, `findCreated`), `lib/run-core.js`, `lib/run-engine.js`, `lib/run-answer.js`, `lib/ai/plan.js`, `lib/skills/bundles.js`; tests in `lib/connectors/composio-actions.test.js`, `lib/google-files.integration.test.js`, `lib/skills/bundles.test.js`

### D-048: Watch mode: a scheduled check that stays silent unless something is new
- **Date:** 2026-10-27
- **Status:** ✅ Approved (design from a ChatGPT + Gemini review, see `docs/ideas.md`)
- **Decision:** A first small version of a proactive agent. It is built from parts Hushwork already had, and needs NO new table and NO new column.
  - **Start choice "Keep watching".** The Start step has a new choice `watch` ("tell me only when something new shows up"), with the time written like a schedule ("Every weekday at 9:00"). It makes the same real schedule as "On a schedule". A watch workflow is recognised when it runs, from its saved Start step.
  - **`{last}`.** Writing `{last}` in an Ask the AI job hands that step the answer THE SAME STEP gave in the previous practice run of the same workflow, as `<data>` (angle brackets made harmless, never part of the person's request), exactly like `{answers}`. The first check is not an error: the AI is told "This is the first check".
  - **NOTHING NEW.** In a watch workflow, an Ask the AI answer that starts with NOTHING NEW ends the run quietly right there: a small record says so, no later step runs, nothing is sent, and the schedule is recorded as `ok`. In any other workflow those words mean nothing special.
  - **Speaking rules** (`lib/watch-rules.js`): never between 20:00 and 08:00 the person's own time, at most 3 speak-ups per person per local day. A watch schedule that comes due at night is claimed (its next time moves on) but not run: no AI cost, no email.
  - **The nudge.** After a watch run that is not quiet and left a step waiting for the person's Approve, and only if the rules allow: ONE plain email to the person themself, through their own Gmail (send) connection: `Hushwork noticed something in "<name>". Open the Runs page to read it and approve only what you want: <site>/app/runs`. Nothing from the run is in it, and no link approves anything. Each email leaves a small "Told you" record (`spoke: true`) in the person's own runs, and the cap is counted from those records.
  - **Runs page.** Checks that found nothing new are hidden from the list and folded into one line: "N quiet checks: nothing new".
  - **Bundle "Watch for me":** Overdue invoice watch (weekdays 9:00), Unhappy email watch (weekdays 8:30), GitHub watch (every day 17:00). The default times are daily on purpose: each check uses one AI step and a person gets 15 AI steps a day. "Every hour" is possible but uses that allowance.
- **Safety, unchanged and tested:** watch mode never writes by itself (a watch schedule keeps "Let it write by itself" exactly as the person set it, off for a new one); the nudge is the only thing Hushwork does alone and it is an email to the person themself; the pause switch stops everything, nudges included; the AI still only reads, and gets earlier and last answers as data; no new permissions, no webhooks.
- **Reason:** The two outside AIs wanted an agent that "tells me when something changes". The honest small version is a check that compares with its own last answer, says nothing when nothing changed, and never acts without a click.
- **Limits worth knowing:** "nothing new" is the AI's own judgement, compared with its last answer only; a check that said NOTHING NEW becomes the "last answer" of the next one; the nudge is an email, so it needs the Gmail (send) connection (without it the run just waits on the Runs page); the Runs page list shows the newest 30 records, so a very frequent watch fills it.
- **Where:** `lib/watch-rules.js`, `lib/run-core.js` (`approveAiStep`, `runAutomatically`), `lib/run-answer.js` (`findLastAnswer`), `lib/schedule-runner.js`, `lib/schedule-notify.js` (`notifyWatch`), `lib/schedule-tick.js`, `lib/schedule-sync.js`, `lib/steps.js`, `lib/skills/bundles.js`, `components/app/RunsViewer.js`; tests `lib/watch-rules.test.js`, `lib/watch-mode.test.js`

### D-049: Round 4 of the ChatGPT + Gemini loop: two small workflows built, four ideas not built
- **Date:** 2026-10-27
- **Status:** ✅ Approved (details in `docs/ideas.md`)
- **Decision:** ChatGPT gave 6 ideas, Gemini sorted them (REAL / DUPLICATE / FAKE), and Claude checked Gemini against the real code. No new power was added: both new workflows use blocks that already exist.
  - **Built: Context Switchboard**, a workflow in the "Freelancer safety net" bundle. It reads one Slack channel and GitHub notifications, compares them with open Linear tasks, and after the person approves it creates ONE Linear task for the item that has no task. If the card says "Nothing missing", the person should not approve.
  - **Built: Drive tidy-up plan** (ChatGPT called it Digital Clutter Spotter), in the "Google Docs, Sheets and Slides" bundle. It reads the names of the 10 newest Drive files, writes a plan with clearer names and folders, and after approval makes a Google Doc. Nothing in Drive is renamed or moved.
  - **Not built, duplicate:** Meeting Memory Maker (same as Meeting-Day Rescue Brief; Gemini and Claude agreed). Revenue Pulse (Weekly Money Report and "Weekly report as a Google Sheet" already read Stripe payments; Claude disagreed with Gemini, who called it real). Content Re-Mixer (same as Campaign Repurposer; Claude disagreed with Gemini; also the Notion read only sees page titles, not the text).
  - **Not built, on purpose:** Friday Risk Radar. Gemini called it fake for a muddled reason. It is possible in principle (several Ask the AI steps feeding each other with `{answers}`), but it would use 4 AI steps of the person's 15 a day, and Linear has no due dates, so "risk" would be guesswork.
- **Reason:** Most of the ideas were already built. ChatGPT does not know what Hushwork already has, and Gemini can be wrong about code it cannot see. The real check is reading the code.
- **Limits worth knowing:** the Drive tidy-up plan only sees 10 file names; Context Switchboard is only as good as the one Slack channel and the GitHub notifications it reads.
- **Where:** `lib/skills/bundles.js`; idea log in `docs/ideas.md`

### D-050: Round 5 of the ChatGPT + Gemini loop (first-time experience): example sentences and a Getting started card
- **Date:** 2026-10-28
- **Status:** ✅ Approved (details in `docs/ideas.md`)
- **Decision:** New topic: what a brand-new person sees in their first 5 minutes. ChatGPT gave 6 fixes; Gemini sorted them; Claude checked them against the real app.
  - **Built: example sentences.** Under the empty box on `/app`, three tappable sentences fill the box. Each says which connections it needs. (`components/app/Workspace.js`)
  - **Built: Getting started card.** Three steps (say what you want, practise it, approve one step), ticked from what the person really did (saved workflows, runs, live runs). It disappears after the third step and shows nothing if the database cannot be read. (`components/app/GettingStarted.js`, `app/app/page.js`)
  - **Already existed:** the "what will happen" preview and "connect only what you need" (step cards and Skills page say which app is needed and whether it is connected) and the approval promise (Approve on the Runs page).
  - **Not built, on purpose:** a full demo mode with pretend data. It is big, and mixing pretend and real results could confuse people. Practice runs and the "Works now" template (Is my website up?) already let a new person try something with no app connected.
- **Reason:** The biggest first-time problem is the blank box and not knowing what to do first; both are cheap to fix without new power or new tables.
- **Limits worth knowing:** the card cannot tell whether an app is connected through Composio (that needs a slow lookup), so it has no "connect an app" step. Not yet looked at on the live site with a real sign-in.
- **Where:** `components/app/Workspace.js`, `components/app/GettingStarted.js`, `app/app/page.js`; idea log in `docs/ideas.md`

### D-051: A docs site on docs.hushwork.in, and a technical reference
- **Date:** 2026-10-28
- **Status:** ✅ Approved (the domain itself still has to be added in Vercel and DNS by the owner)
- **Decision:** The docs live in the SAME app, not a second project. `next.config.mjs` rewrites any request whose host starts with `docs.` to the `/docs` pages; the pages also work at `/docs` on any host.
  - **Content:** 22 plain markdown files in `hushwork-app/content/docs/`, listed in `lib/docs/pages.js` (getting started, using Hushwork, connections, safety and privacy, reference). Each was written from the real code, not from memory.
  - **Reader:** a tiny hand-written markdown reader (`lib/docs/markdown.js`) that never makes HTML (no new libraries). Raw HTML and images are not allowed; links must be `https://`, `/` or `#`.
  - **Tests:** the page list must match the files, every link and anchor must exist, nothing may look like a secret, and the host rewrite is checked.
  - **Reference:** 12 developer notes in `docs/reference/` (also in the Obsidian vault), plus the user-guide files mirrored there.
  - **Links:** "Docs" in the landing footer and in the app menu (both go to `/docs`).
- **Reason:** One app means one deploy and no extra cost; markdown files mean the same text is the website and the Obsidian notes.
- **Limits worth knowing:** no search box yet. On the docs host `/privacy` shows the docs Privacy page, not the legal one.
- **Found while writing:** the READMEs said "17 apps, 14 connectable"; the code has 22 apps, 19 connectable (fixed). A scheduled run does NOT stop at an "Ask me first" step: it skips writing steps unless "Let it write by itself" is on (documented). Some code comments are stale (`lib/ai/limits.js` header, a Notion comment in `lib/ai/plan.js`, headers in the SQL files); not changed yet.
- **Where:** `next.config.mjs`, `app/docs/`, `components/docs/`, `lib/docs/`, `content/docs/`, `docs/reference/docs-site.md`

---

## Brand and design

### D-004: Geist font, violet accent, dark default
- **Date:** 2026-10-15
- **Status:** ✅ Approved (Geist is binding; the rest is current style)
- **Decision:** Geist + Geist Mono, violet accent without gradients, dark theme by default with a working light theme, dot-matrix "hushwork" wordmark.
- **Where:** `app/globals.css`, `app/layout.js`

### D-005: Motion only with a reason
- **Date:** 2026-10-15
- **Status:** ✅ Approved
- **Decision:** Animation is welcome on the landing page, but each piece needs a reason, must stop under "reduce motion", and anything that moves by itself needs a visible Pause button. Target: WCAG 2.2 AA.

### D-025: Loud violet or quieter ink-violet?
- **Date:** 2026-10-14
- **Status:** ❓ Open
- **Question:** "Hush" suggests calm, but bright violet is loud. Keep it or move toward a darker ink-violet?

---

## Business

### D-023: Domain `hushwork.in`: which registrar?
- **Date:** 2026-10-19
- **Status:** ❓ Open
- **Question:** Buy `hushwork.in` through Hostinger or GoDaddy?
- **Next action:** Compare first-year and renewal prices, then point the domain at Vercel and update `NEXT_PUBLIC_SITE_URL` + all redirect addresses.

### D-024: Google verification for Gmail/Drive: when?
- **Date:** 2026-10-23
- **Status:** ❓ Open
- **Question:** Gmail and Drive permissions are "sensitive/restricted", so Google needs a privacy page, a demo video and sometimes a security review before the public can connect. When should Hushwork start that?
- **Depends on:** D-022 (if the first slice needs Gmail), D-023 (needs a real domain).

---

## Workflow

### D-026: Shared PROJECT.md + DECISIONS.md for all AI tools
- **Date:** 2026-10-24
- **Status:** ✅ Approved
- **Decision:** Keep `PROJECT.md` (what Hushwork is) and `DECISIONS.md` (what was decided and why) in the repo root as the one source every AI tool reads. Hand work between tools with the handoff template in `PROJECT.md` section 10.
- **Reason:** ChatGPT, Gemini and Claude don't share memory. A common file stops the copy-pasting and re-explaining.
- **Options considered:** Automating handoffs between models with an orchestration script. Postponed until the manual version proves useful.
- **Next action:** Try it on one real task: ChatGPT plans, Gemini researches, Claude Code builds. Then check whether it saved explaining.

### D-052: hushwork.in and docs.hushwork.in go live (2026-10-29)
- **Decision:** The domain `hushwork.in` (registered at Hostinger) uses Vercel's name servers, so Vercel manages its records. `hushwork.in` and `docs.hushwork.in` are attached to the Vercel project. `NEXT_PUBLIC_SITE_URL` is `https://hushwork.in`.
- **Why:** Google's review needs a real domain; the docs site needs its own host. Name servers instead of single records because Hostinger would not let the owner edit records while DNS was parked.
- **Other services:** Supabase Site URL `https://hushwork.in` plus redirect list for `hushwork.in/**` and `docs.hushwork.in/**` (the old list had only localhost). Google "Web client 1" and the Linear app now list the `hushwork.in` and `hushwork-six.vercel.app` callbacks. Callbacks are built from the request host, so each host must be registered.
- **Left alone on purpose:** the clock address in `supabase/clock.sql` and `HUSHWORK_URL` (the old address keeps answering; change them together with the new clock password). Google "Web client 2" lists only `https://hushwork-six.vercel.app` with no path and was not touched; it looks unused.

### D-053: The Hushwork Agent, always on (2026-11-01)
- **Decision:** A per-person agent the owner asked for ("not a skill: always doing, like the big AI assistants"). Turned on once on the workspace. At 09:00, 13:00 and 17:00 the person's time the clock (`lib/schedule-tick.js`) has it read every connected app (Calendar next 7 days, Gmail senders and subjects, Linear open tasks, up to 3 Composio apps), asks the AI ONCE, and saves up to 3 notes (what needs you, why, a ready request). The notes show at the top of the workspace with **Do this** (fills the request box: plan, then Approve as usual) and **Dismiss**.
- **Safety:** read-only; never sends or changes anything by itself; emails the person only when a note is new (at most 3 a day because looks are daytime-only), and the email never holds what was found; the pause switch stops it; each look is one of the 15 daily AI steps; email TEXT is never read.
- **Code:** `lib/agent/brain.js` (times, AI prompt, clean-up), `lib/agent/check.js` (one look), `lib/agent/runner.js` (the clock's part), `lib/actions/agent.js` (buttons), `components/app/AgentPanel.js` + `AgentCard.js`, `supabase/agent.sql` (table `agent_state`, one row per person, RLS). Docs: `content/docs/agent.md`.
- **Why not reuse watch mode:** a watch is one workflow that reads one place per AI step; the agent reads everything in one AI call, needs no setup and fits the daily AI allowance.
- **Next action:** the owner pastes `supabase/agent.sql` into Supabase, turns the agent on, and checks the first notes.

### D-054: Open the app to everyone, Google paused (2026-11-02)
- **Decision:** The home page asks people to **Sign up free** or **Log in** (`/login#create` opens on Create account) instead of joining the waitlist. Existing waitlist emails stay in the database. Hushwork's OWN Google connection (reading Gmail, Calendar, Drive; adding Sheet rows) is paused for everyone except the accounts in the server setting `GOOGLE_ONLY_FOR` (the owner's account id), because Google's app is still in Testing mode. The Google keys stay in place.
- **Where the gate sits:** `lib/connectors/google-gate.js`; the first line of `googleAuthorization` in `lib/run-core.js` (every Google read, the Sheets row and the agent's look pass through it), both halves of Connect in `lib/connections/oauth-flow.js`, and the Connections page ("Coming soon").
- **Why an account id, not an email:** the server reads it from the session or a saved schedule row; nothing a browser sends can change it, and it is a server setting, never in the code.
- **Not gated:** Google apps through Composio (Gmail send and drafts, Docs, Sheets, Slides, Calendar events, Drive folders) use Composio's own Google app and work for everyone.
- **Next action:** after Google approves the app, delete `GOOGLE_ONLY_FOR` on Vercel and redeploy.

### D-055: Agents, made from one sentence (2026-11-06)
- **Decision:** The owner asked for agents next to the Builder: "describe a task in plain English, and it does it. It creates a saved agent, and it runs. If you want to schedule it, you can." A new **Agents** page (`/app/agents`) has one box and a **Create agent** button. The server plans the sentence with the usual AI planner (keyword plan when AI is off), saves it, turns a time in the sentence ("every Monday at 9") into a real schedule, runs it once in Auto, and opens that run.
- **An agent is a workflow:** one row in `workflows` with the new column `kind = 'agent'` (`supabase/agents.sql`; insert-only, so an agent stays an agent). Every existing safety rule therefore applies: `cleanPlan`, the run engine and its write gates, schedules, the pause switch, limits. Its name opens it in the Builder. The Workflows page and the workspace list leave agents out; before the SQL is run they show everything as before and the Agents page names the missing step.
- **What runs by itself:** reads, look-ups and Ask the AI steps. A step that writes waits for Approve on the Runs page (`allowWrites: false`), on the first run and on **Run now**. A scheduled agent writes only when its schedule's "Let it write by itself" is ticked (new schedules start with it off, as in `lib/schedule-sync.js`).
- **Not the Hushwork Agent (D-053):** that one is always on and leaves notes; these are per-task agents the person makes. Code names keep them apart: `lib/agents/` and `lib/actions/agents.js` versus `lib/agent/` and `lib/actions/agent.js`.
- **Code:** `lib/agents/create.js` (plan, save, schedule, run), `lib/agents/kinds.js`, `lib/actions/agents.js`, `app/app/agents/page.js`, `components/app/AgentMaker.js`, the `agent` mode of `DraftCard`/`DraftList`/`Drafts`, a fixed `agent=` note on the Runs page. Docs: `content/docs/agents.md`. Tests: `lib/agents/agents.test.js`.
- **Next action:** the owner pastes `supabase/agents.sql` into Supabase, then creates a first agent.
### D-056: The developer panel, phase 1 (2026-12-08)
- **What:** a Developer page in the app (`/app/dev`, in the sidebar and Ctrl+K) that will hold four tools, shipped in phases: PR helper (phase 1, now), daily dev standup (2), error watcher with Sentry (3), deploy watch with Vercel (4), then a final check. Plan: https://claude.ai/artifact/1RPGb8Hi2gc2nnhKp3hRHu
- **GitHub through Composio (owner's choice):** the PR helper uses the person's existing Composio GitHub connection, not a personal token. The tools it needs are listed in the GitHub entry's `devTools` (`lib/connectors/composio-apps.js`) and allowed on the sign-in like its lookup, so anyone who connected GitHub before presses Disconnect and Connect once. Only `runDevTool` can run them, and only those listed.
- **Writes wait for the person:** drafting (summary, risk, checks, review notes, release notes) happens when asked. Posting happens only after the person reads the exact words, ticks "I read", and presses Post. A review is always a COMMENT (never approve or request changes); a release is always a DRAFT.
- **API keys:** Hushwork keys are the existing `hw_` tokens (shown in the panel too). Service keys (Linear, Sentry, Vercel, for later phases) are scrambled with the connections key before they are saved (`dev_keys`), and only the last 4 characters are ever shown.
- **Code:** `lib/dev/keys.js`, `lib/dev/github.js`, `lib/ai/dev.js` (Groq, bucket `ai_dev`, 6 a minute and 60 a day), `lib/actions/dev.js`, `components/app/dev/`, `app/app/dev/page.js`. Tests: `lib/dev/dev.test.js`. SQL: `supabase/dev-panel.sql`.
- **Next action:** the owner pastes `supabase/dev-panel.sql` into Supabase, then reconnects GitHub on Connections.

### D-057: Developer panel, phase 2: the daily dev standup (2026-12-13)
- **What:** a Standup tab in `/app/dev`. One note: what shipped since yesterday (since Friday on a Monday), open pull requests and who they wait on, failing checks on each watched repository's newest commit, and Linear tasks due within 3 days or overdue, then 2 or 3 things to focus on. "Make today's standup" makes one now; "Every weekday" makes one by itself at 6 to 11 AM the person's time, Monday to Friday (the existing clock, `runDueStandups` in `lib/schedule-tick.js`, claims each row by moving `next_at`).
- **Reads only.** GitHub through the person's Composio connection (two more `devTools`: `GITHUB_LIST_COMMITS`, `GITHUB_LIST_CHECK_RUNS_FOR_A_REF`, so GitHub needs Disconnect and Connect once more). Linear through the Linear connection, else the Linear key saved in API keys.
- **Email:** only ever to the person's own address. "Email it to me" sends the note shown; the weekday email goes only when the person ticks "Also email it to me" (an opt-in like the daily digest).
- **AI:** Groq (`writeStandup`), counted in `ai_dev`; with AI off or over the limit the plain note (`plainStandup`) is used instead.
- **Code:** `lib/dev/standup.js` (rules, tested), `lib/dev/standup-run.js` (server), actions in `lib/actions/dev.js`, `Standup` in `components/app/dev/DevPanel.js`. SQL: `supabase/dev-standup.sql` (keeps the last 30 notes).
- **Next action:** the owner pastes `supabase/dev-standup.sql` into Supabase and reconnects GitHub on Connections.

### D-058: Developer panel, phase 3: the error watcher (2026-12-13)
- **What:** an Errors tab in `/app/dev`. It reads the person's unresolved Sentry errors of the last 24 hours with their own Sentry key (API keys tab, scopes project:read and event:read), groups them by kind, and draws them as an interactive canvas map (hover for details, click to open, pick a kind to dim the rest). "Explain and draft an issue" reads the newest event's stack (file, function and line only, never code lines) and the commits in the watched repositories from the 3 days before the error first appeared, then the AI (Groq, `explainError`, bucket `ai_dev`) gives the likely cause, the likely commit (only one that was really listed) and steps to fix.
- **Writes wait for the person:** the GitHub issue is created only after the person reads the title and text, ticks "I read" and presses Create GitHub issue, through the existing "Create a GitHub issue" action (no GitHub reconnect needed). Nothing is ever changed in Sentry. Only Sentry's own addresses are called.
- **No new SQL (owner asked for less SQL):** the Sentry key uses the existing `dev_keys` table. Issues are not logged in `dev_log` (its kinds stay review and release).
- **Motion:** anime.js (v5) drives the error map (dots spring out of their hub, shock rings, the picked dot pulses) and the app's three.js backdrop (`AppScene.js`: an opening bloom, spring and elastic reactions, a core flash, per-dot twinkle and halo, and a new `alert` pulse with a red ring). Reduce motion and the motion pause still give one still frame. Brand colours unchanged; the map reads them from the page's colour settings.
- **Code:** `lib/dev/sentry.js` (tested in `lib/dev/sentry.test.js`), `explainError` in `lib/ai/dev.js`, `listDevErrors` / `explainDevError` / `postErrorIssue` in `lib/actions/dev.js`, `components/app/dev/ErrorWatch.js`, `ErrorMap.js`, shared `bits.js`.
- **Next action:** the owner saves a Sentry key on the API keys tab.

### D-059: Developer panel, phase 4: deploy watch (2026-12-13)
- **What:** a Deploys tab in `/app/dev`. It reads the person's Vercel projects and the newest 20 deploys with their own Vercel key, draws them as an interactive canvas "release river" (production and preview lanes, live halo, spinning arc while building, failed ones shake; anime.js), and looks again every 30 seconds while the tab is open. When a production deploy goes live it checks the site's key pages; when a build fails it says so. "Explain the failure" reads the build log (lines that look like secrets are dropped) and the AI (`explainBuild`) gives the cause and fix. "Write changelog" turns the commits a deploy shipped (from GitHub when the repo is watched, else the deploys' own commits) into notes to copy (`writeChangelog`).
- **Safety:** page checks open only the project's own verified domains and its deploy hosts, https only, plain GET, redirects followed only on those hosts; at most 6 paths; bucket `dev_check` (6 a minute, 200 a day). Nothing changes in Vercel.
- **No new SQL:** the key uses `dev_keys`; the chosen project and paths are remembered in the browser. Watching runs only while the tab is open (an always-on watch with emails would need one small table; not built).
- **Code:** `lib/dev/vercel.js` (tested in `lib/dev/vercel.test.js`), actions in `lib/actions/dev.js`, `components/app/dev/DeployWatch.js`, `DeployMap.js`, shared `canvasKit.js` and `bits.js`.

### D-060: Developer panel: watch alerts (2026-12-13)
- **What:** an Alerts tab in `/app/dev`. When "Watch while I'm away" is on, the clock (`runDueAlerts` in `lib/schedule-tick.js`) looks every 5 minutes at Sentry and the chosen Vercel project with the person's own keys and tells them THEMSELF (push notification to their own browsers and/or email to their own address) about what is new: a new kind of error, an error that at least doubles (and grows by 50+), a build that failed, or key pages that stop loading after a production deploy goes live. The first look only takes note. At most 5 alerts per look; the last 20 are shown on a canvas radar (anime.js) and in a list.
- **SQL:** one small table, `supabase/dev-alerts.sql` (`dev_alerts`, one row per person; `seen` and `recent` are written only by the server). The owner pastes it, or it is applied with their yes.
- **Code:** `lib/dev/alerts.js` (rules, tested in `lib/dev/alerts.test.js`), `lib/dev/alerts-run.js` (clock), `saveAlerts` in `lib/actions/dev.js`, `components/app/dev/AlertsTab.js`, `AlertRadar.js`. Notifications open `/app/dev?tab=...` (the panel now also reads `?tab=`).

### D-061: Google OAuth review: Connect Google asks only for Calendar and Sheets (2026-12-13)
- **Why:** the owner asked to submit Hushwork for Google's review. `gmail.readonly` and `drive.metadata.readonly` are "restricted" scopes: about 6 weeks of review plus a paid yearly CASA security assessment. `calendar.readonly` and `spreadsheets` are "sensitive": about 10 business days, no assessment. The owner chose "Drop Gmail and Drive from it".
- **What:** `lib/connectors/app-list.js` now asks Google for `calendar.readonly` and `spreadsheets` only. The inbox (Look something up: Inbox, Ask the AI: gmail / gmailtext, the Hushwork Agent, "When an email arrives" watches) is read through the person's Composio Gmail (send) sign-in (`runInbox`, GMAIL_FETCH_EMAILS with `include_payload: false`), and Drive file names through the Composio Google Drive (folders) sign-in (`runRecentFiles`, GOOGLEDRIVE_LIST_FILES, falling back to GOOGLEDRIVE_FIND_FILE; tool names unverified against live Composio). A step stops before anything else happens when that sign-in is missing (`composioFor` in run-core). The gmailtext opt-in now passes Gmail's own preview (up to 300 characters) instead of ~450 characters of body.
- **Privacy:** `/privacy#google-user-data` (Limited Use statement, access, use, sharing, storage, deletion) and an in-product notice under the Google card on Connections.
- **Left in place:** `lib/connectors/google-gmail.js` and `google-drive.js` (now unused readers, kept with their tests) in case the owner later goes through the restricted review.
- **Next action:** the owner follows the submission kit in project files (`Hushwork app/google-review/`): verify hushwork.in in Search Console, fill the consent screen, record the demo video, submit in Cloud Console. People who connected Google before keep a token with the old scopes until they Disconnect and Connect again.

### D-062: Get Paid, Hushwork's one clear job for freelancers (2026-12-27)

- **Status:** ✅ Approved (the owner chose it; it is the Invoice Chaser of D-022)
- **Decision:** `/app/get-paid` shows who owes the person, how late they are, and the next reminder ready to approve. Four reminders at 1, 7, 14 and 30 days late, always in order and at least 5 days apart.
- **Reason:** many templates but no customers yet. One page that does one job is easier to understand than a library.
- **The words are fixed templates, not AI:** nothing can be invented about money, and every word can be edited before it is sent.
- **Never twice:** the reminder is saved as started BEFORE Gmail is asked, and a partial unique index (`invoice_reminders_once`, one pending-or-done row per invoice and stage) refuses the second one, whatever the tab, click or server. A dropped connection stays unknown and only the person settles it (same idea as D-040).
- **A reply stops it:** before every reminder after the first, Gmail is searched for mail from that client since the last one. Found: not sent. Could not look: not sent, unless the person presses Send without checking. Only the time of the reply is kept.
- **Card numbers:** the general `looksSensitive` check refuses any 13 digits in a row, which would refuse most bank accounts and IBANs. Here a long number is refused only when it passes the check-digit test of a payment card (`holdsSecret` in `lib/get-paid.js`). Secret keys are refused as everywhere.
- **Not built on purpose:** automatic sending, a notice when a reminder becomes ready, reading invoices from Stripe (no Stripe), currency conversion, any claim that Hushwork caused a payment.
- **Options considered:** making it a workflow template (no list, no memory of what was sent), AI-written reminders (could invent a detail).
- **Where:** `supabase/invoices.sql`, `lib/get-paid.js` (rules and words), `lib/get-paid-core.js` (sending and replies), `lib/actions/get-paid.js`, `components/app/GetPaid*.js`, `InvoiceForm.js`, `content/docs/get-paid.md`.
- **Next action:** the owner runs `supabase/invoices.sql` and merges, then sends one real reminder to an address of their own.

### D-063: The home page is a chat that does whole jobs (2026-12-29)

- **Status:** ✅ Approved (the owner asked for it)
- **Decision:** `/app` is a chat. It plans, uses tools many times, checks its work and hands over files. The old home page is `/app/workflows`. The always-on agent's notes show at the top of an empty chat.
- **Reason:** one-step workflows could not do real office work, and nobody could tell what Hushwork was for.
- **The page runs the loop, not the server:** each AI step is one short request, so a long job never hits a server time limit, Stop works at once, and files stay on the person's computer.
- **Asking first:** every change in a folder and every action in an app shows a card with the exact content. App actions reuse practice runs and `approveStep`, so the old rules (section 6 of PROJECT.md) hold. The AI has no approve tool.
- **Code runs in a sandboxed frame with no network,** so a trick inside a file cannot send data out. A web address the person did not type is asked about first, for the same reason.
- **The number check:** in tests the AI added up in its head and was wrong. A number that no tool returned and the person did not type is now refused twice, then shown as a warning on the card.
- **"Teaching" = playbooks:** the model is not retrained. The right playbook (`lib/chat/skills.js`) is put in the request.
- **Not built on purpose:** running programs or commands on the computer, cross-device chats (would need a table), PDF and PowerPoint output, image reading.
- **Options considered:** Electron (about 100 MB; WebView2 is 1 MB), an agent framework (one loop is enough).
- **Next action:** a paid Groq plan with a cap; sign the .exe; one real email from the chat.

### D-064: Proactive agent chat, more tools, one door to the model (2026-12-30)

- **Status:** ✅ Approved (the owner asked for it: "turn the proactive agent into a full chat, a proactive agent chat and a standard chat, and give it more tools")
- **Decision:** the chat has a mode switch. **Chat** is D-063 as it was. **Proactive agent** leads: its first answer to "Brief me now" reads every connected app at once (`scan_apps`, the same reading as the always-on agent's look), says what needs the person, prepares the work, and ends with up to 3 next moves shown as buttons (`NEXT:` lines, `nextMoves()` in `lib/chat/brain.js`). The always-on agent's notes card moved into the empty proactive chat, and its newest notes go into that mode's instructions as data.
- **New tools (both modes):** `scan_apps` (all connected apps plus what could be connected), `create_workflow` (a sentence becomes a saved workflow through the AI planner, keyword plan when it is busy; opens at `/app/builder?draft=`), `remember` (a fact in Settings > Memory), `add_invoice` (a Get Paid invoice; the client's address must be one the person typed), `proactive_agent` (look now; switch on or off). Every tool that makes or switches something shows a card first (`needsYes` / `cardFor`), and the server refuses it without that yes. The AI still has no approve tool.
- **One door to the model:** `lib/ai/llm.js` (`askModel`) talks to Groq or OpenRouter; `getChatAi()` in `lib/ai/key.js` picks the company from settings (`AI_PROVIDER`, `OPENROUTER_API_KEY`, `AI_MODELS`). Switching is two Vercel settings. Only the chat uses it so far; plans, the Builder's Hushwork AI and the agent's look still call Groq directly.
- **Cost of the extra tools:** the free Groq model takes 8,000 tokens a minute, so the chat now keeps 7,000 characters of history (was 9,500). The test in `lib/chat/chat.test.js` checks the biggest request (proactive, three notes) still fits.
- **Next action:** if the owner moves to OpenRouter, update the AI section of /privacy; move plans and the agent's look onto `lib/ai/llm.js` too.

### D-066: Hushwork Pilot, screen control in the Windows app (2026-12-31)

- **Status:** ✅ Approved (the owner: "next step is computer and browser use", then "ok then we try to clone" OpenAI's screen agent; our own name, look and code)
- **Decision:** Ctrl+Alt+H opens a small bar (Ctrl+Alt+Space was dropped: the Claude app owns it; fallbacks Ctrl+Shift+Alt+H, Ctrl+Alt+P; also the Hushwork tray icon and a Pilot button in the app sidebar, shown only in a Windows app that has Pilot) at the top centre of the screen (`/pilot` in its own WebView2 window, `desktop/Pilot.cs`). The page runs the loop: the app takes a screenshot of the main screen, `/api/pilot` asks a model that can see pictures for ONE action (`lib/ai/pilot.js`: click, double or right click, type, key, scroll, wait, point, done, ask; places as 0-1000 on the picture), the app glides the real mouse there with a purple ring and note, then does it. **Show me** turns every action into a pointer and the person does it.
- **Safety:** moving the mouse, clicking, the wheel or Esc twice stops it (low-level hooks ignoring injected input); the server forces a yes for send/delete/pay/post/submit-like targets and risky keys whatever the model says, blocks typing card numbers or keys, and tells the model that screen text is information, never instructions. Bar and cursor are excluded from capture. Only the `/pilot` page in the bar can drive input.
- **Models:** `anthropic/claude-haiku-5.5` first ($0.10/$0.50 per million tokens on OpenRouter, 31 Dec 2026), then `google/gemini-3.5-flash-lite`, `qwen/qwen3.6-flash`; about $0.0004 a step. Needs `AI_PROVIDER=openrouter`. Limits: bucket `pilot`, 30 steps a minute, 800 a day, 40 steps a task. Nothing is saved.
- **Not yet:** other monitors, drag, voice, browser-only mode.

### D-065: The agent desk (2026-12-31)

- **Status:** ✅ Approved (the owner: "it does not show tasks, you cannot create smaller bots inside of it... the proactive agent is the focus. Hushwork agent is off, please remove it", and make it like a coordinator desk with channels, tasks and what needs you, in our own look)
- **Decision:** `/app` has three columns. Left: the **Agent** channel (the proactive chat, kept forever, opened first), **Channels** (one per job) and **Bots**. Middle: the conversation. Right: **Needs you** (the card waiting in this chat, tasks marked needs_you, and every run step waiting for Approve, from `chatWaiting()`) and **Tasks** (to do, doing, done). Below 1024px the left column, and below 1536px the right one, open as drawers.
- **Tasks:** the AI keeps them with `add_task` and `update_task`; the open ones (up to 8) go into every request so it tracks them. The person can add, tick, change or delete them.
- **Bots:** a name, a line on what it is for, instructions (up to 800 characters) and the tools it may use (plus plan, tasks and playbooks, always). In a bot's channel its instructions replace the proactive lines and the AI is only shown, and may only call, its tools (`askChat({ only })`). Made from the editor or by the AI with `create_bot` (a card first). Up to 30.
- **Where they live:** tasks and bots are in the browser with the chats (IndexedDB version 2), like D-063's chats, so no SQL is needed. ponytail: they do not follow the person to another computer.
- **Removed:** the always-on Hushwork Agent's card, its buttons (`lib/actions/agent.js`) and its clock looks and emails. Its reading code (`gatherData` in `lib/agent/check.js`) is what `scan_apps` uses. The `proactive_agent` tool from D-064 is gone with it.
- **Token budget:** the chat keeps 6,500 characters of history (was 7,000) to fit the task list; the size test covers it.
- **Not built on purpose:** shared channels or bots between people, bots that run on a schedule (an agent does that), tasks synced to Linear or Todoist.



### D-067: Hushwork for Chrome (2026-12-31)
The owner asked for "Chrome use" after Pilot. Built as a Chrome extension (`/chrome-extension`) rather than a browser window inside the desktop app: it uses the person's own signed-in Chrome, needs no cloud browser, and works on Mac too.
- **Text, not pictures:** the extension reads the page as numbered elements plus visible text, so a cheap text model (job `browser`, gpt-oss on OpenRouter or Groq) works it; no screenshots leave the computer. Server step: `app/api/browser/route.js` + `lib/ai/browser.js`, bucket `browser` 30/min 800/day, 40 steps a task.
- **Safety, twice:** send/buy/post/submit/delete wait for a yes on the server (`browserNeedsYes`) and again in the extension on the real element (`safety.js`). Password, card and one-time-code fields are never typed. Page text is data, never instructions. Purple edge + Stop bar in the worked tab; a real click or key press there pauses the task.
- **Permissions:** sidePanel, scripting, storage, hushwork.in; websites only as optional permissions, one site at a time.
- **Chat and bots:** the `use_chrome` page tool (`lib/chat/chrome.js`) hands a job to the extension through `externally_connectable`; it runs in a new background tab and each risky step becomes a chat approval card.
- **Not yet:** Chrome Web Store listing (owner's account), screenshots for sites that need sight, cross-origin iframes, drag and drop, file uploads.
- **2027-01-01 update (v1.1.0):** owner: it "keeps waiting for the page to load", asks "which link should I go to?", and should be faster; Chrome should pause when the person takes over, like Pilot. Now: a step no longer waits for the tab's `complete` status (adverts and endless images kept it waiting about 20 s a step); it waits for the document plus a quiet DOM (`settle` in page.js, at most 2.5 s). The AI picks results itself, opens 3 to 5, keeps `notes` across pages (sent back each step, 3,500 characters), compares and finishes; it asks only for facts only the person knows, secrets or when stuck. `next` chains up to 4 safe steps on one page (cut at the first step that needs a yes, on the server and again in Chrome). `close_tab` closes only tabs the task opened. A click or key press in the worked tab pauses with "the page is yours" and a Resume button in the tab and panel; Resume reads the page again first. The site card offers **Allow all sites** once. "Back" checks where it landed and corrects it (Chrome folds history entries on pages that never finish loading). 60 steps a task.
