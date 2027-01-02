// Run with: npm test   (or: node --test lib/secrets.test.js)
// Reads the project's source files as plain text and checks the rules that keep the AI key secret. It never opens
// .env.local (the file that holds the real key) and never needs one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set(["node_modules", ".next", ".build-check", "public", ".git"]);
const CODE = /\.(js|mjs|cjs|jsx|ts|tsx|css|json|md)$/;

// Every source file in the project (not dependencies, builds or images). `.env.example` is included on purpose.
function sourceFiles(dir = root, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) sourceFiles(path.join(dir, entry.name), found);
    } else if (CODE.test(entry.name) || entry.name === ".env.example") {
      found.push(path.join(dir, entry.name));
    }
  }
  return found;
}
const relative = (file) => path.relative(root, file).split(path.sep).join("/");
const files = sourceFiles().map((file) => ({ name: relative(file), text: fs.readFileSync(file, "utf8") }));
const withText = (needle) => files.filter((file) => file.text.includes(needle)).map((file) => file.name);

// Built from pieces so this test file does not contain the words it forbids elsewhere.
const KEY_NAME = "GROQ" + "_API_KEY";

test("the key's name appears in code only in lib/ai/key.js (and docs, the settings example and this test)", () => {
  // scripts/eval-agent.mjs is a local test script (npm run eval:agent, reads .env.local on the owner's PC); it is never part of the app or the browser.
  const allowed = new Set(["lib/ai/key.js", "lib/secrets.test.js", ".env.example", "README.md", "scripts/eval-agent.mjs"]);
  const unexpected = withText(KEY_NAME).filter((name) => !allowed.has(name));
  assert.deepEqual(unexpected, []);
  assert.ok(withText(KEY_NAME).includes("lib/ai/key.js"), "key.js reads it");
});

test("lib/ai/key.js is marked server-only and is imported only by server code", () => {
  const key = files.find((file) => file.name === "lib/ai/key.js").text;
  assert.match(key, /^import "server-only";/m);
  const importers = files.filter((file) => /from\s+["'](?:@\/lib\/ai\/key|(?:\.\.?\/)+(?:lib\/)?(?:ai\/)?key)(?:\.js)?["']/.test(file.text)).map((file) => file.name);
  assert.deepEqual(importers.sort(), ["app/api/browser/route.js", "app/api/mcp/route.js", "app/api/pilot/route.js", "lib/actions/agents.js", "lib/actions/chat.js", "lib/actions/copilot.js", "lib/actions/dev.js", "lib/actions/plan.js", "lib/agent/check.js", "lib/ai-status.js", "lib/dev/standup-run.js", "lib/run-core.js"]); // the code that calls the AI (plans, agents, steps, the agent's look, the Builder's Hushwork AI chat, the developer panel, Pilot on the screen, Hushwork for Chrome), and the helper that tells pages only "on or off"
  for (const name of importers) {
    const text = files.find((file) => file.name === name).text;
    assert.ok(!/^\s*["']use client["']/m.test(text), `${name} is browser code and must not import the key reader`);
  }
});

test("the key is never given a NEXT_PUBLIC_ name (that prefix copies a value into the browser)", () => {
  assert.deepEqual(withText("NEXT_PUBLIC_" + "GROQ"), []);
  assert.deepEqual(withText("NEXT_PUBLIC_" + "ANTHROPIC"), []);
});

test("no real-looking Groq key is written anywhere", () => {
  const looksReal = new RegExp("gsk_" + "[A-Za-z0-9]{20,}");
  const hits = files.filter((file) => looksReal.test(file.text)).map((file) => file.name);
  assert.deepEqual(hits, []); // even the tests use obviously fake keys that do not look real
});

test("nothing from the old AI provider is left in code", () => {
  for (const word of ["ANTHROPIC", "sk-ant-"]) {
    const hits = withText(word).filter((name) => !name.startsWith("docs/") && name !== "lib/secrets.test.js");
    assert.deepEqual(hits, [], word);
  }
});

test("source files never point the key reader at a hard-coded secret", () => {
  const key = files.find((file) => file.name === "lib/ai/key.js").text;
  assert.ok(!/process\.env\.GROQ_API_KEY\s*\|\|\s*["'`]/.test(key), "no fallback value");
  const urls = files.filter((file) => /api\.groq\.com/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js") && name !== "README.md");
  assert.deepEqual(urls, ["lib/ai/groq.js"], "the Groq address is written in one place");
});

test("previewPlan: 'use server' comes first and it asks who is calling before anything else", () => {
  const action = files.find((file) => file.name === "lib/actions/plan.js").text;
  assert.match(action, /^\s*["']use server["'];?/, '"use server" is the first statement');
  const start = action.indexOf("export async function previewPlan");
  assert.ok(start > 0, "previewPlan exists");
  const body = action.slice(start);
  const order = ["checkPrompt(", "getAiKey("].map((call) => body.indexOf(call));
  assert.ok(order.every((index) => index > 0) && body.includes("makePreview("), "all four calls are inside previewPlan");
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "requireUser, then checkPrompt, then getAiKey (which is read as makePreview's argument)");
  assert.ok(!/export (?:const|let|var|default)\s/.test(action), "a 'use server' file may export only async functions");
});

test("web calls: only the Server Action imports the fetcher, the action checks who is calling first, and nothing else makes outside requests", () => {
  const importers = files.filter((file) => /from\s+["'](?:@\/lib\/connectors\/http|(?:\.\.?\/)+(?:connectors\/)?http)(?:\.js)?["']/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js"));
  assert.deepEqual(importers.sort(), ["lib/chat/server-tools.js", "lib/connectors/mcp.js", "lib/run-core.js"]); // the chat reading a page (its action checks who is asking), the Server Action, and the MCP client (which sends through the same guarded request)
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const body = action.slice(action.indexOf("export async function approveWebCall"));
  assert.ok(body.indexOf("loadPracticeStep(") < body.indexOf("fetchPublic("), "the saved step is read before the address is fetched");
  assert.ok(!/fetchPublic\(\s*input/.test(action), "the address always comes from the saved run, never straight from the browser");
  // the Node https module (the one that can reach the outside) is imported in exactly one non-test file
  const raw = files.filter((file) => /from\s+["']node:https["']/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js"));
  assert.deepEqual(raw, ["lib/connectors/http.js"]);
});

// The Linear key follows the same rules as the Groq key. Names are built from pieces so this file does not contain them.
const LINEAR_NAME = "LINEAR" + "_API_KEY";

test("the Linear key's name appears in code only in lib/connectors/linear-env.js (and docs, the example, this test and the Connections page)", () => {
  const allowed = new Set(["lib/connectors/linear-env.js", "lib/connectors/linear.js", "lib/connectors/linear.test.js", "lib/secrets.test.js", ".env.example", "README.md", "app/app/connections/page.js"]);
  assert.deepEqual(withText(LINEAR_NAME).filter((file) => !allowed.has(file)), []);
  assert.ok(withText(LINEAR_NAME).includes("lib/connectors/linear-env.js"));
});

test("linear-env.js is server-only and imported only by server code", () => {
  const env = files.find((file) => file.name === "lib/connectors/linear-env.js").text;
  assert.match(env, /^import "server-only";/m);
  const importers = files.filter((file) => /from\s+["'](?:@\/lib\/connectors\/linear-env|(?:\.\.?\/)+(?:connectors\/)?linear-env)(?:\.js)?["']/.test(file.text)).map((file) => file.name);
  assert.deepEqual(importers.sort(), ["lib/connector-status.js", "lib/run-core.js"]);
  for (const name of importers) assert.ok(!/^\s*["']use client["']/m.test(files.find((file) => file.name === name).text), `${name} must not be browser code`);
});

test("the Linear key is never NEXT_PUBLIC_, no real-looking key is written anywhere, and Linear's address is in one place", () => {
  assert.deepEqual(withText("NEXT_PUBLIC_" + "LINEAR"), []);
  const looksReal = new RegExp("lin_api_" + "[A-Za-z0-9]{30,}");
  assert.deepEqual(files.filter((file) => looksReal.test(file.text)).map((file) => file.name), []);
  const urls = files.filter((file) => /api\.linear\.app/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js") && name !== "README.md");
  assert.deepEqual(urls.sort(), ["lib/connectors/app-list.js", "lib/connectors/linear-create.js", "lib/connectors/linear.js"], "Linear's addresses are written in these three files only");
});

test("approveLinearLookup asks who is calling first, reads the saved step, finds the person's permission, then asks Linear; Linear queries never change data", () => {
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const body = action.slice(action.indexOf("export async function approveLinearLookup"));
  const order = ["loadPracticeStep(", "linearAuthorization(", "fetchLinearIssues("].map((call) => body.indexOf(call));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const linear = files.find((file) => file.name === "lib/connectors/linear.js").text;
  assert.ok(!/mutation/i.test(linear.replace(/\/\/.*$/gm, "")), "the Linear connector contains no mutation (a change request)");
});

// The Connect button's settings and its sign-in routes.
const APP_NAMES = ["LINEAR" + "_CLIENT_ID", "LINEAR" + "_CLIENT_SECRET", "GOOGLE" + "_CLIENT_ID", "GOOGLE" + "_CLIENT_SECRET", "CONNECTIONS" + "_KEY"];

test("the Connect settings' names appear in no code except one setup sentence on the Connections page (and docs, the example, the setup script and this test); oauth-env.js builds them from each app's prefix and is the only file that reads them", () => {
  const allowed = new Set(["lib/connectors/oauth-env.js", "lib/secrets.test.js", ".env.example", "README.md", "scripts/make-secret.mjs", "app/app/connections/page.js"]);
  for (const name of APP_NAMES) assert.deepEqual(withText(name).filter((file) => !allowed.has(file)), [], name);
  const env = files.find((file) => file.name === "lib/connectors/oauth-env.js").text;
  assert.ok(env.includes("`${entry.envPrefix}_CLIENT_ID`") && env.includes("`${entry.envPrefix}_CLIENT_SECRET`") && env.includes('read("CONNECTIONS_KEY")'));
  const readers = files.filter((file) => /process\.env\[/.test(file.text) && !file.name.endsWith(".test.js")).map((file) => file.name);
  assert.deepEqual(readers, ["lib/connectors/oauth-env.js", "lib/schedule-env.js"], "the only code that reads a setting by a built-up name (the two settings files)");
});

test("oauth-env.js is server-only and imported only by server code, never by browser code", () => {
  const env = files.find((file) => file.name === "lib/connectors/oauth-env.js").text;
  assert.match(env, /^import "server-only";/m);
  const importers = files.filter((file) => /from\s+["'](?:@\/lib\/connectors\/oauth-env|(?:\.\.?\/)+(?:connectors\/)?oauth-env)(?:\.js)?["']/.test(file.text)).map((file) => file.name);
  assert.deepEqual(importers.sort(), ["lib/actions/connections.js", "lib/actions/dev.js", "lib/connections/oauth-flow.js", "lib/connector-status.js", "lib/dev/alerts-run.js", "lib/dev/standup-run.js", "lib/run-core.js"]);
  for (const name of importers) assert.ok(!/^\s*["']use client["']/m.test(files.find((file) => file.name === name).text), `${name} must not be browser code`);
});

test("Connect settings are never NEXT_PUBLIC_, and no real-looking secret is written in the project", () => {
  for (const name of APP_NAMES) assert.deepEqual(withText("NEXT_PUBLIC_" + name), [], name);
  // the setup script prints a line starting with the key's name, but never contains a value
  const script = files.find((file) => file.name === "scripts/make-secret.mjs").text;
  assert.ok(!/CONNECTIONS_KEY=[A-Za-z0-9+/]{20,}/.test(script));
});

test("the sign-in flow: signed-in people only, the state is checked before the code is used, tokens are never put in an address, and every app route is a thin wrapper", () => {
  const flow = files.find((file) => file.name === "lib/connections/oauth-flow.js").text;
  assert.match(flow, /^import "server-only";/m);
  const start = flow.slice(flow.indexOf("export async function startConnect"), flow.indexOf("export async function finishConnect"));
  assert.ok(start.indexOf("requireUser(") > 0 && start.indexOf("requireUser(") < start.indexOf("authorizeUrl("));
  assert.match(start, /httpOnly: true/);
  const finish = flow.slice(flow.indexOf("export async function finishConnect"));
  const order = ["same(state, expected)", "exchangeCode(", "saveConnection("].map((call) => finish.indexOf(call));
  assert.ok(order.every((index) => index > 0) && order.join() === [...order].sort((a, b) => a - b).join(), "requireUser, then the state check, then the code swap, then saving");
  assert.ok(!/redirect\([^)]*(?:token|secret)/i.test(flow), "no token or secret goes into a redirect address");
  for (const [file, call] of [["app/api/connect/[provider]/route.js", "startConnect"], ["app/api/connect/[provider]/callback/route.js", "finishConnect"]]) {
    const text = files.find((entry) => entry.name === file).text;
    assert.ok(text.includes(`${call}((await params).provider, request)`), `${file} calls ${call} with the address's app id`);
    assert.ok(text.split("\n").filter((line) => line.trim() && !line.trim().startsWith("//")).length <= 3, `${file} stays a thin wrapper`);
  }
  assert.ok(flow.indexOf("findApp(provider)") > 0 && flow.indexOf("notFound()") > 0, "an app id that is not in the list is a 404");
  assert.ok(start.indexOf("findApp(provider)") < start.indexOf("requireUser(") && finish.indexOf("findApp(provider)") < finish.indexOf("requireUser("), "the id is checked against the list first");
  const page = files.find((file) => file.name === "app/app/connections/page.js").text;
  assert.ok(/<a href=\{`\/api\/connect\/\$\{app\}`\}/.test(page) && !/<Link[^>]*api\/connect/.test(page), "the Connect button is a plain link (a pre-loaded link would start the sign-in by itself)");
});

test("Google: exactly two permissions are asked for (calendar read and sheets, never Gmail or Drive), each address is in one file, the calendar and sheets connectors can only do their one thing, and approvals ask who is calling first", () => {
  const oauth = files.find((file) => file.name === "lib/connectors/app-list.js").text;
  const scopes = oauth.match(/https:\/\/www\.googleapis\.com\/auth\/[a-z.]+/g) ?? [];
  assert.deepEqual([...new Set(scopes)].sort(), ["https://www.googleapis.com/auth/calendar.readonly", "https://www.googleapis.com/auth/spreadsheets"]);
  const only = (pattern) => files.filter((file) => pattern.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js") && name !== "README.md");
  assert.deepEqual(only(/googleapis\.com\/calendar/), ["lib/connectors/google-calendar.js"]);
  assert.deepEqual(only(/sheets\.googleapis\.com/), ["lib/connectors/google-sheets.js"]);
  assert.deepEqual(only(/gmail\.googleapis\.com/), ["lib/connectors/google-gmail.js"]);
  assert.deepEqual(only(/googleapis\.com\/drive\/v3/), ["lib/connectors/google-drive.js"]);
  const drive = files.find((file) => file.name === "lib/connectors/google-drive.js").text.replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/method:\s*["'](?:POST|PUT|PATCH|DELETE)/.test(drive) && !/alt=media|\/export|\/copy|\/permissions/.test(drive), "the drive connector only sends GET and never asks for a file's contents");
  assert.ok(drive.includes('"files(name,mimeType,modifiedTime)"'), "only name, kind and time are asked for");
  const gmail = files.find((file) => file.name === "lib/connectors/google-gmail.js").text.replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/method:\s*["'](?:POST|PUT|PATCH|DELETE)/.test(gmail) && !/\/(?:send|modify|trash|delete|drafts|batch)/i.test(gmail), "the gmail connector only sends GET and never names a send, change or delete address");
  const [headersOnly, withText] = gmail.split("export async function fetchInboxText");
  assert.ok(headersOnly.includes('"metadata"') && !headersOnly.includes('"full"') && !gmail.includes("format=raw"), "the usual inbox lookup asks only for the headers, never the body of an email");
  assert.ok(withText && withText.includes('"full"') && !/method:\s*["'](?:POST|PUT|PATCH|DELETE)/.test(withText), "the text of an email is read in ONE place, by a read-only call that only a step set to 'with the text of each email' uses");
  const core = files.find((file) => file.name === "lib/run-core.js").text;
  const users = files.filter((file) => /from ["'](?:@\/lib\/connectors\/|\.\/)google-(?:gmail|drive)(?:\.js)?["']/.test(file.text) && !file.name.endsWith(".test.js")).map((file) => file.name).sort();
  assert.deepEqual(users, ["lib/app-event-read.js", "lib/connectors/composio.js"], "nothing reads Gmail or Drive with a Connect Google token any more (only error words and the file-kind names are borrowed)");
  assert.equal([...core.matchAll(/withText: true/g)].length, 1, "the opening words of emails are asked for in ONE place");
  assert.ok(core.includes('uses === "gmailtext"') && core.indexOf("withText: true") > core.indexOf('uses === "gmailtext"'), "only when the step says gmailtext");
  const calendar = files.find((file) => file.name === "lib/connectors/google-calendar.js").text.replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/method:\s*["'](?:POST|PUT|PATCH|DELETE)/.test(calendar), "the calendar connector only sends GET");
  const sheets = files.find((file) => file.name === "lib/connectors/google-sheets.js").text.replace(/^\s*\/\/.*$/gm, "");
  assert.deepEqual(sheets.match(/method:\s*["'][A-Z]+["']/g), ['method: "POST"'], "the sheets connector sends exactly one kind of request: an append");
  assert.ok(sheets.includes("values/A1:append") && sheets.includes('"RAW"') && !sheets.includes("USER_ENTERED"), "append only, as plain text (never formulas)");
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  for (const [fn, steps] of [["approveCalendarLookup", ["loadPracticeStep(", "googleAuthorization(", "fetchUpcomingEvents("]], ["approveGmailLookup", ["loadPracticeStep(", "composioFor(", "limitError(", "runInbox("]], ["approveDriveLookup", ["loadPracticeStep(", "composioFor(", "limitError(", "runRecentFiles("]], ["approveSheetsRow", ["loadPracticeStep(", "parseSheetUrl(", "findAnswer(", "googleAuthorization(", "appendRow("]]]) {
    const body = action.slice(action.indexOf(`export async function ${fn}`));
    const order = steps.map((call) => body.indexOf(call));
    assert.ok(order.every((index) => index > 0), fn);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), fn);
  }
  assert.ok(!/appendRow\(\{[^}]*input/.test(action), "the sheet and the boxes always come from the saved run");
});

test("approveAiStep: who is calling, then the saved step, then the secret check, then the AI; and the AI loop offers only tools with no input", () => {
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const body = action.slice(action.indexOf("export async function approveAiStep"));
  const order = ["getAiKey(", "loadPracticeStep(", "looksSensitive(", "runAgent("].map((call) => body.indexOf(call));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(!/runAgent\(\s*\{[^}]*input/.test(body), "the task always comes from the saved step");
  const agent = files.find((file) => file.name === "lib/ai/agent.js").text;
  assert.ok(agent.includes("properties: {}, additionalProperties: false"), "a tool takes no input from the model");
  assert.ok(!/api\.groq\.com/.test(agent), "the AI address comes from groq.js");
  assert.ok(!/key\.js|getGroqKey/.test(agent.replace(/\/\/.*$/gm, "")), "the agent is handed the key, it never reads it");
});

test("deleteRun asks who is calling first, checks the id, and only ever deletes the caller's own run", () => {
  const action = files.find((file) => file.name === "lib/actions/runs.js").text;
  const body = action.slice(action.indexOf("export async function deleteRun"));
  const order = ["checkId(", '.from("runs").delete()', '.eq("user_id", user.id)'].map((call) => body.indexOf(call));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("MCP: the client only POSTs through the guarded request, only read-only tools are ever offered or called, and the Server Action checks the address first", () => {
  const mcp = files.find((file) => file.name === "lib/connectors/mcp.js").text.replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/node:https|\bfetch\(/.test(mcp), "no raw network access: everything goes through publicRequest");
  assert.ok(mcp.includes("isReadOnlyTool(tool)") && mcp.includes("allowed.has(name)"), "offered and called tools are filtered");
  assert.ok(mcp.includes("destructiveHint === true"), "a destructive tool is never read-only");
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const body = action.slice(action.indexOf('} else if (uses === "mcp")'), action.indexOf('} else if (uses === "web")'));
  assert.ok(body.indexOf("checkRequestUrl(") > 0 && body.indexOf("checkRequestUrl(") < body.indexOf("openMcp("));
  assert.ok(!/openMcp\([^)]*input/.test(action), "the server address always comes from the saved step");
});

test("audit fixes stay fixed: the owner's personal Linear key never works in production, limits come before outside requests, saved steps are re-checked, the one-try cookie is cleared with its path", () => {
  const runs = files.find((file) => file.name === "lib/run-core.js").text;
  assert.match(runs, /process\.env\.NODE_ENV === "production" \? null : getLinearKey\(\)/, "the personal key is dev-only");
  const status = files.find((file) => file.name === "lib/connector-status.js").text;
  assert.match(status, /NODE_ENV !== "production" && Boolean\(getLinearKey\(\)\)/);
  const ai = runs.slice(runs.indexOf("export async function approveAiStep"), runs.indexOf("export async function deleteRun"));
  assert.ok(ai.indexOf("limitError(aiLimits()") > 0 && ai.indexOf("limitError(aiLimits()") < ai.indexOf("openMcp("), "the AI-step limit is counted before an MCP server is contacted");
  assert.ok(ai.indexOf("limitError(aiLimits()") < ai.indexOf("fetchPublic("), "...and before a web page is fetched");
  const loader = runs.slice(runs.indexOf("async function loadPracticeStep"), runs.indexOf("// Checks the person's limits"));
  assert.ok(loader.includes("checkSteps(["), "a saved step is validated again before it is acted on");
  const flow = files.find((file) => file.name === "lib/connections/oauth-flow.js").text;
  assert.ok(flow.includes("jar.delete({ name: cookieName(provider), path:"), "the state cookie is deleted with the path it was set with");
});

test("repository hygiene: .env.local is git-ignored, no Google client secret is written anywhere, and browser components never import the token code", () => {
  const ignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
  assert.match(ignore, /^\.env\*$/m); // covers .env.local (the .env.example is let through on the next line)
  assert.match(ignore, /^!\.env\.example$/m);
  const googleSecret = new RegExp("GOC" + "SPX-[A-Za-z0-9_-]{20,}");
  assert.deepEqual(files.filter((file) => googleSecret.test(file.text)).map((file) => file.name), []);
  const serverOnly = ["lib/connections/store.js", "lib/connections/crypto.js", "lib/connections/oauth-flow.js", "lib/connectors/oauth-env.js", "lib/connectors/linear-env.js", "lib/ai/key.js"];
  for (const file of files.filter((entry) => /^\s*["']use client["']/m.test(entry.text))) {
    for (const name of serverOnly) {
      const stem = name.replace(/\.js$/, "");
      assert.ok(!new RegExp(`from\\s+["'][^"']*${stem.split("/").slice(-2).join("/")}(?:\\.js)?["']`).test(file.text), `${file.name} (browser code) must not import ${name}`);
    }
  }
});

test("the {answer} lookup only reads the signed-in person's own real runs of the same workflow", () => {
  const text = files.find((file) => file.name === "lib/run-answer.js").text;
  assert.ok(text.includes('.eq("user_id", userId)') && text.includes('.eq("workflow_id", run.workflow_id)') && text.includes('.eq("mode", "live")'));
  assert.ok(!/\.(?:insert|update|delete|upsert)\(/.test(text), "it only reads");
});

test("Linear task creating: the only write is one fixed issueCreate request in its own file, the text travels as variables, and approving asks who is calling first and refuses a second copy", () => {
  const create = files.find((file) => file.name === "lib/connectors/linear-create.js").text.replace(/^\s*\/\/.*$/gm, "");
  assert.deepEqual(create.match(/mutation\s+\w+/g), ["mutation CreateTask"], "exactly one mutation");
  assert.deepEqual([...new Set(create.match(/\b(?:issue|comment|project|team|user|label|cycle)\w*(?:Create|Update|Delete|Archive)\w*|\b\w+(?:Update|Delete|Archive)\b/g) ?? [])].filter((name) => name !== "issueCreate"), [], "no other kind of change");
  assert.ok(create.includes("variables: { input }") && !/\$\{[^}]*title|\+\s*title/.test(create), "what is written is sent as variables, never glued into the request text");
  const only = files.filter((file) => /mutation\s+\w+\s*\(/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js"));
  assert.deepEqual(only, ["lib/connectors/linear-create.js"], "no other file sends a change to Linear");
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const body = action.slice(action.indexOf("export async function approveLinearCreate"));
  const order = ["loadPracticeStep(", "writeGate(", "fillAnswerText(", "looksSensitive(", "linearAuthorization(", "limitError(", "markPending(", "createIssue("].map((call) => body.indexOf(call));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("Composio: the key is read only in composio-env.js (server-only, never NEXT_PUBLIC_), the tool that runs always comes from the list with no arguments, and approving asks who is calling first", () => {
  const KEY_NAME = "COMPOSIO" + "_API_KEY";
  // runs.js and composio.js only NAME the setting inside a sentence shown to the owner; only composio-env.js reads it
  const allowed = new Set(["lib/connectors/composio-env.js", "lib/secrets.test.js", ".env.example", "README.md", "app/app/connections/page.js", "lib/run-core.js", "lib/connectors/composio.js"]);
  assert.ok(!/process\.env/.test(files.find((file) => file.name === "lib/connectors/composio.js").text) && files.find((file) => file.name === "lib/connectors/composio-env.js").text.includes("process.env"), "only the env file reads settings");
  assert.deepEqual(withText(KEY_NAME).filter((file) => !allowed.has(file)), []);
  assert.deepEqual(withText("NEXT_PUBLIC_" + KEY_NAME), []);
  const env = files.find((file) => file.name === "lib/connectors/composio-env.js").text;
  assert.match(env, /^import "server-only";/m);
  const importers = files.filter((file) => /from\s+["']@\/lib\/connectors\/composio-env["']/.test(file.text)).map((file) => file.name);
  assert.deepEqual(importers.sort(), ["app/app/connections/page.js", "app/app/settings/page.js", "components/app/GetPaidData.js", "components/app/dev/DevData.js", "lib/actions/account.js", "lib/actions/chat.js", "lib/actions/composio.js", "lib/actions/dev.js", "lib/actions/notify.js", "lib/agent/check.js", "lib/app-event-read.js", "lib/connections/composio-flow.js", "lib/dev/alerts-run.js", "lib/dev/standup-run.js", "lib/get-paid-core.js", "lib/run-core.js", "lib/schedule-notify.js", "lib/schedule-tick.js", "lib/skills/connection-status.js"]);
  for (const name of importers) assert.ok(!/^\s*["']use client["']/m.test(files.find((file) => file.name === name).text), `${name} must not be browser code`);
  const client = files.find((file) => file.name === "lib/connectors/composio.js").text.replace(/^\s*\/\/.*$/gm, "");
  assert.deepEqual(client.match(/\/tools\/execute\/[^`"']*/g), ["/tools/execute/${app.tool}", "/tools/execute/${tool}", "/tools/execute/${action.tool}", "/tools/execute/${second.tool}"], "the tools that run are the lookups in the apps list and the actions in the actions list (and the second call of an action that needs two, written in that same action's entry)");
  assert.ok(client.includes("const second = action.then?.when(values) ? action.then : null;"), "the second tool can only be the one written in the action's own `then`");
  assert.deepEqual([...client.matchAll(/execute\((\w+\.\w*[tT]ool), /g)].map((match) => match[1]), ["slack.tool", "app.tool", "app.tool", "app.threadTool"], "reading a Slack channel runs only the Slack channel list and the messages lookup, and a Gmail search runs only the search and its thread read, all from the apps list");
  assert.ok(client.includes("arguments: {}"), "always called with nothing to fill in");
  assert.ok(client.includes("restrict_to_following_tools: allowed") && client.includes("COMPOSIO_APPS.filter((one) => one.toolkit === app.toolkit).flatMap((one) => [one.tool, one.threadTool, ...(one.devTools ?? []), ...actionsForApp(one.id).flatMap((action) => [action.tool, action.then?.tool])]).filter(Boolean)"), "the sign-in is limited to the lookups, the developer panel's listed tools and the listed actions at Composio too");
  assert.deepEqual(files.filter((file) => /backend\.composio\.dev/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js") && name !== "README.md"), ["lib/connectors/composio.js"]);
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const body = action.slice(action.indexOf("export async function approveAppLookup"));
  const order = ["loadPracticeStep(", "findComposioApp(", "getComposioKey(", "limitError(", "runReadTool("].map((call) => body.indexOf(call));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const writing = action.slice(action.indexOf("export async function approveActionStep"));
  const writeOrder = ["loadPracticeStep(", "checkTarget(", "isExampleTarget(", "writeGate(", "fillAnswerText(", "looksSensitive(", "getComposioKey(", "limitError(", "markPending(", "runActionTool("].map((call) => writing.indexOf(call));
  assert.ok(writeOrder.every((index) => index > 0));
  assert.deepEqual(writeOrder, [...writeOrder].sort((a, b) => a - b), "a Composio write checks the step, the place, the once-only rule, the words and the limits before anything is sent");
  const flow = files.find((file) => file.name === "lib/connections/composio-flow.js").text;
  assert.ok(flow.indexOf("app.unavailable") > 0 && flow.indexOf("app.unavailable") < flow.indexOf("ensureAuthConfig("), "an app Composio cannot sign in for is refused before anything is asked of Composio");
  assert.ok(flow.indexOf("findComposioApp(appId)") < flow.indexOf("requireUser("), "an unknown app is a 404 before anything else");
  const catalog = files.find((file) => file.name === "components/app/ConnectionsCatalog.js").text; // the Connections page's app cards
  assert.ok(/<a href=\{`\/api\/composio\/\$\{app\.id\}`\}/.test(catalog) && !/<Link[^>]*api\/composio/.test(catalog), "the Connect button is a plain link (a pre-loaded link would start the sign-in by itself)");
});

test("when a built-in tool of an Ask the AI step fails, the person is told the real reason (not the AI's vague paraphrase) and nothing is saved as a success", () => {
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const body = action.slice(action.indexOf("export async function approveAiStep"), action.indexOf('// The "Approve and look at my calendar" button'));
  assert.ok(body.includes("failed(answer.error)") && !/return answer\.error;/.test(body.replace(/\/\/.*$/gm, "")), "every tool failure is recorded");
  assert.ok(body.indexOf("if (toolError) return { error: toolError };") > body.indexOf("await runAgent(") && body.indexOf("if (toolError) return { error: toolError };") < body.indexOf("saveLiveRun("));
});

test("every lookup result is the AI's summary followed by the app's own list; the AI is skipped (not an error) when it is off or limited, and the list is always kept", () => {
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const helper = action.slice(action.indexOf("async function withSummary"), action.indexOf("// One line per event") > 0 ? action.indexOf("// The \"Approve and ask Linear\"") : undefined);
  assert.ok(helper.includes("return plain") && helper.includes("exactly as it answered"), "the list is always part of the result");
  assert.ok(helper.indexOf("getAiKey()") < helper.indexOf("summarizeData("), "the key is checked first");
  assert.ok(helper.indexOf("aiLimits().minute.left") < helper.indexOf("summarizeData("), "the person's AI limit is checked before anything is sent");
  for (const fn of ["approveLinearLookup", "approveCalendarLookup", "approveGmailLookup", "approveDriveLookup", "approveAppLookup"]) {
    const body = action.slice(action.indexOf(`export async function ${fn}`));
    assert.ok(body.slice(0, body.indexOf("\n}\n")).includes("withSummary("), `${fn} uses the summary`);
  }
  const agent = files.find((file) => file.name === "lib/ai/agent.js").text;
  const summarize = agent.slice(agent.indexOf("export async function summarizeData"));
  assert.ok(!/tools|tool_choice/.test(summarize), "the summariser has no tools");
});

test("Auto mode: only an explicit true turns it on; it uses the very same Approve actions (so every check and limit applies), goes in order, stops at the first failure and is capped", () => {
  const action = files.find((file) => file.name === "lib/run-core.js").text;
  const start = action.slice(action.indexOf("export async function startPracticeRun"), action.indexOf("// Real actions are rare and deliberate"));
  assert.ok(start.includes("input?.auto === true"), "only a real true");
  assert.ok(start.indexOf('from("runs")') < start.indexOf("runAutomatically("), "the practice run is saved before anything real happens");
  const loop = action.slice(action.indexOf("async function runAutomatically"), action.indexOf("export async function startPracticeRun"));
  assert.ok(loop.includes("Math.min(results.length, 20)") && loop.includes("if (outcome?.error) {") && loop.includes("stoppedAt: index + 1"), "capped, and stops at the first failure");
  assert.ok(loop.includes("await action("), "one step at a time, in order");
  const table = action.slice(action.indexOf("const AUTO_ACTIONS"), action.indexOf("async function runAutomatically"));
  for (const name of ["approveAiStep", "approveLinearLookup", "approveCalendarLookup", "approveGmailLookup", "approveDriveLookup", "approveLinearCreate", "approveAppLookup", "approveActionStep", "approveSheetsRow", "approveWebCall"]) assert.ok(table.includes(`${name}(input, who, options)`), `${name} is run through its normal Approve action`);
  assert.ok(!/fetchLinearIssues|createIssue|appendRow|fetchInbox|runReadTool|fetchPublic/.test(table + loop), "Auto mode never reaches a connector without going through an Approve action");
  const mode = files.find((file) => file.name === "components/app/RunMode.js").text;
  assert.match(mode, /localStorage\.getItem\(KEY\) === "auto" \? "auto" : "manual"/, "Manual is the default and anything unexpected means Manual");
});

test("every jsonb containment lookup on saved runs is handed JSON TEXT, never a JavaScript array (the database client would turn an array into a Postgres list that matches nothing)", () => {
  for (const name of ["lib/run-state.js", "components/app/RunsViewer.js"]) {
    const text = files.find((file) => file.name === name).text;
    const calls = text.match(/\.contains\([^)]*\)/g) ?? [];
    assert.ok(calls.length > 0, name);
    for (const call of calls) assert.ok(/\.contains\("results", JSON\.stringify\(/.test(call), `${name}: ${call}`);
  }
});

test("the Server Actions for runs are thin: each works out WHO is asking from the session first and hands it to the core, which no browser can call", () => {
  const actions = files.find((file) => file.name === "lib/actions/runs.js").text;
  assert.match(actions, /^"use server";/m);
  assert.ok(actions.includes("const asUser = async () => ({ user: await requireUser(), supabase: await createClient() });"));
  for (const name of ["startPracticeRun", "approveWebCall", "approveLinearLookup", "approveAiStep", "approveCalendarLookup", "approveGmailLookup", "approveDriveLookup", "approveLinearCreate", "approveAppLookup", "approveActionStep", "approveSheetsRow"]) {
    assert.ok(actions.includes(`export async function ${name}(input) { return core.${name}(input, await asUser()); }`), `${name} is a one-line wrapper that gets who from the session`);
  }
  assert.ok(actions.indexOf("export async function deleteRun") > 0 && /export async function deleteRun[\s\S]*requireUser\(\)/.test(actions));
  const core = files.find((file) => file.name === "lib/run-core.js").text;
  assert.ok(!/^\s*["']use server["']/m.test(core), "the core is not a Server Action file: a browser could otherwise call it with a `who` of its own");
  assert.ok(!/requireUser\(|createClient\(/.test(core.replace(/\/\/.*$/gm, "")), "the core never decides who is calling; it is told");
  const importers = files.filter((file) => /from\s+["']@\/lib\/run-core["']/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js"));
  for (const name of importers) assert.ok(!/^\s*["']use client["']/m.test(files.find((file) => file.name === name).text), `${name} must not be browser code`);
});

test("scheduled runs: the two settings are read only in schedule-env.js, the all-access key has one user, the clock's password is checked before anything runs, and a person's own screens never touch the all-access key", () => {
  const CRON = "CRON" + "_SECRET";
  const ROLE = "SUPABASE_SERVICE" + "_ROLE_KEY";
  const allowed = new Set(["lib/schedule-env.js", "lib/secrets.test.js", ".env.example", "README.md", "docs/deploy.md", "lib/schedule-tick.js", "app/api/cron/tick/route.js", "supabase/schedules.sql", "scripts/make-secret.mjs", "scripts/clock.mjs"]);
  for (const name of [CRON, ROLE]) {
    assert.deepEqual(withText(name).filter((file) => !allowed.has(file)), [], name);
    assert.deepEqual(withText("NEXT_PUBLIC_" + name), [], name);
  }
  const env = files.find((file) => file.name === "lib/schedule-env.js").text;
  assert.match(env, /^import "server-only";/m);
  assert.deepEqual(files.filter((file) => /process\.env/.test(file.text) && /(?:CRON_SECRET|SERVICE_ROLE_KEY)/.test(file.text)).map((file) => file.name).filter((name) => !name.endsWith(".test.js") && name !== "README.md" && name !== ".env.example" && name !== "scripts/clock.mjs"), ["lib/schedule-env.js"], "only schedule-env.js reads them (the clock script on your own computer sends the password, it is not server code)");
  const adminImporters = files.filter((file) => /from\s+["']@\/lib\/supabase\/admin["']/.test(file.text)).map((file) => file.name);
  assert.deepEqual(adminImporters.sort(), ["app/a/[code]/page.js", "app/api/browser/route.js", "app/api/hooks/[code]/route.js", "app/api/mcp/route.js", "lib/actions/account.js", "lib/actions/app-events.js", "lib/actions/approve-link.js", "lib/plugin/oauth-server.js", "lib/schedule-tick.js"], "the all-access client has exactly these users: the clock's handler, Delete my account, the plugin endpoint (for the token's owner only), the Chrome step endpoint when it is given an API token (for the token's owner only: usage counting), the chatbot sign-in (OAuth clients and codes are nobody's own rows), a start link's address (for the link's owner only), Check now on an app watch (for the signed-in person's own watch only), and a notification's review page and its buttons (for the link's owner only)");
  // An app watch (new email or calendar event): Check now is only ever for the signed-in person, and a run it starts never writes by itself.
  const checkNow = files.find((file) => file.name === "lib/actions/app-events.js").text;
  assert.ok(/^"use server"/.test(checkNow) && checkNow.indexOf("requireUser()") < checkNow.indexOf("createAdminClient()") && checkNow.includes("onlyId: id.value, userId: user.id"), "Check now looks only at the signed-in person's own watch");
  const watchRunner = files.find((file) => file.name === "lib/app-event-runner.js").text;
  assert.ok(watchRunner.includes("allowWrites: false") && !/allowWrites:\s*true/.test(watchRunner), "a run started by a new email or event never writes by itself");
  assert.ok(watchRunner.includes('.eq("id", deps.onlyId).eq("user_id", deps.userId)'), "one watch is looked up with its owner");
  // A review link: the page only reads; a button claims the single-use link BEFORE the step is done, as the link's owner, with the words the page showed.
  const reviewPage = files.find((file) => file.name === "app/a/[code]/page.js").text;
  assert.ok(reviewPage.includes("viewLink(") && !/approveStep|rejectStep|decideLink/.test(reviewPage), "opening the page never approves anything");
  const decide = files.find((file) => file.name === "lib/approve-decide.js").text;
  const decideBody = decide.slice(decide.indexOf("export async function decideLink"));
  assert.ok(decideBody.indexOf('.is("used_at", null)') > 0 && decideBody.indexOf('.is("used_at", null)') < decideBody.indexOf("deps.approveStep("), "the link is claimed once before anything is done");
  assert.ok(decideBody.includes("seen: input.seen"), "the exact words the person read go with the approval");
  assert.ok(decide.includes("whoFor(deps, row.user_id)") && !/user_id:\s*input/.test(decide), "the link's own row says whose step it is, never the button");
  // A start link: the code in the address finds the owner before anything runs, the run is only ever the owner's, and it never writes by itself.
  const hookRoute = files.find((file) => file.name === "app/api/hooks/[code]/route.js").text;
  const receive = files.find((file) => file.name === "lib/hook-receive.js").text;
  assert.ok(hookRoute.includes("receiveArrival(") && !/allowWrites/.test(hookRoute), "the address only hands over to lib/hook-receive.js");
  assert.ok(receive.indexOf('.eq("code_hash", hashCode(arrival.code))') > 0 && receive.indexOf('.eq("code_hash", hashCode(arrival.code))') < receive.indexOf("deps.run("), "the link is found by the hash of its code before anything runs");
  assert.ok(receive.includes("allowWrites: false") && !/allowWrites:\s*true/.test(receive), "a run started by a link never writes by itself");
  assert.ok(receive.includes("user: { id: hook.user_id }") && !/user_id:\s*(?:payload|arrival|parsed)/.test(receive), "what arrived never says whose run it is");
  const mcp = files.find((file) => file.name === "app/api/mcp/route.js").text;
  assert.ok(mcp.indexOf("bearer(request") > 0 && mcp.indexOf("findGrantOwner(") > mcp.indexOf("bearer(request") && mcp.indexOf("findTokenOwner(") > mcp.indexOf("bearer(request") && mcp.indexOf("findTokenOwner(") < mcp.indexOf("createTokenClient(owner.userId)") && mcp.indexOf("createTokenClient(owner.userId)") < mcp.indexOf("handleBody("), "the plugin endpoint finds the token's owner before anything runs, and acts only as that person");
  assert.ok(mcp.includes("resource_metadata="), "the 401 points a chatbot at the OAuth sign-in");
  const consent = files.find((file) => file.name === "lib/actions/oauth.js").text;
  assert.ok(/^"use server"/.test(consent) && consent.indexOf("requireUser()") > 0 && consent.indexOf("userId: user.id") > consent.indexOf("requireUser()") && consent.indexOf("checkAuthorizeRequest(") < consent.indexOf("makeCode("), "a code is only ever made for the signed-in person, after the chatbot's request is checked again");
  assert.ok(consent.indexOf('if (checked.fatal)') < consent.indexOf("backToClient("), "an unknown chatbot or return address never redirects anywhere outside Hushwork");
  const oauth = files.find((file) => file.name === "lib/plugin/oauth.js").text;
  assert.ok(oauth.includes('code_challenge_methods_supported: ["S256"]') && oauth.includes("pkceMatches(form.code_verifier, row.code_challenge)"), "PKCE S256 is required");
  assert.ok(oauth.includes('.delete().eq("code_hash"') && oauth.includes('.eq("refresh_hash", oldHash)'), "a code works once and a refresh token is swapped only while it is current");
  assert.ok(!/userId:\s*body|body\??\.user/.test(mcp), "the request body never says who it is");
  const tools = files.find((file) => file.name === "lib/plugin/tools.js").text;
  assert.ok(tools.includes("allowWrites: false") && !/allowWrites:\s*true/.test(tools), "a chatbot's run never writes by itself");
  const account = files.find((file) => file.name === "lib/actions/account.js").text;
  assert.ok(/^"use server"/.test(account) && account.indexOf("requireUser()") > 0 && account.indexOf("userId: user.id") > account.indexOf("requireUser()"), "the account that is deleted is the signed-in person's, from the session");
  assert.ok(!/input\??\.(userId|id)\b/.test(account), "the browser never says which account to delete");
  const accountCore = files.find((file) => file.name === "lib/account-core.js").text;
  assert.ok(accountCore.indexOf("CONFIRM_WORDS") < accountCore.indexOf("admin.auth.admin.deleteUser"), "the typed words are checked before anything is deleted");
  assert.match(files.find((file) => file.name === "lib/supabase/admin.js").text, /^import "server-only";/m);
  const tick = files.find((file) => file.name === "lib/schedule-tick.js").text;
  assert.ok(tick.indexOf("timingSafeEqual") > 0 && tick.indexOf("same(sent, secret)") < tick.indexOf("runDueSchedules("), "the password is checked (in constant time) before anything runs");
  assert.ok(tick.indexOf("503") < tick.indexOf("401") && tick.indexOf("401") < tick.indexOf("runDueSchedules("));
  for (const name of ["lib/actions/schedules.js", "components/app/Drafts.js", "components/app/ScheduleEditor.js"]) assert.ok(!/supabase\/admin|createAdminClient/.test(files.find((file) => file.name === name).text), `${name} never uses the all-access client`);
  const runner = files.find((file) => file.name === "lib/schedule-runner.js").text;
  assert.ok(runner.indexOf('.eq("next_run_at", row.next_run_at)') > 0 && runner.indexOf('.eq("next_run_at", row.next_run_at)') < runner.indexOf("await run("), "a schedule is claimed (and only if still due) before it is run");
  assert.ok(runner.includes("allowWrites: row.allow_writes === true"), "writing is allowed only when the person ticked it");
  const core = files.find((file) => file.name === "lib/run-core.js").text;
  assert.ok(core.includes("if (!allowWrites && isWriteStep(step)) continue;") && core.includes("allowWrites: input?.allowWrites !== false"), "writing steps are skipped when writing is not allowed");
  assert.ok(core.includes("ownerOf(supabase,"), "rows made with the all-access client say whose they are");
  const sql = files.find((file) => file.name === "supabase/schedules.sql")?.text ?? fs.readFileSync(path.join(root, "..", "supabase", "schedules.sql"), "utf8");
  assert.match(sql, /enable row level security/);
  const grants = sql.split("\n").filter((line) => /^grant /.test(line)).join("\n");
  assert.ok(!/last_run_at|last_status|last_run_id/.test(grants), "a person can never write the runner's bookkeeping columns");
});

test("a run that stops says WHY: the reason is saved as its own small record (runs are never edited), and a scheduled run says which schedule started it", () => {
  const core = files.find((file) => file.name === "lib/run-core.js").text;
  const loop = core.slice(core.indexOf("async function runAutomatically"), core.indexOf("export async function startPracticeRun"));
  assert.ok(loop.indexOf("saveStopNote(") > 0 && loop.indexOf("saveStopNote(") < loop.indexOf("stoppedAt: index + 1", loop.indexOf("saveStopNote(")), "the reason is saved before the run reports that it stopped");
  const note = core.slice(core.indexOf("async function saveStopNote"), core.indexOf("export async function runAutomatically"));
  assert.ok(note.includes('status: "failed"') && note.includes("saveLiveRun(") && !/\.update\(/.test(note), "an added record, never an edit of the run");
  const start = core.slice(core.indexOf("export async function startPracticeRun"), core.indexOf("// The \"Approve and call the address\""));
  assert.ok(start.includes("Started by its schedule:") && start.includes("input.startedBy.slice(0, 120)"), "a scheduled run names its schedule, cut short");
  const runner = files.find((file) => file.name === "lib/schedule-runner.js").text;
  assert.ok(runner.includes("startedBy: `${describeSchedule(toSchedule(row))} (your time)`"), "the schedule runner says which schedule it is");
  const viewer = files.find((file) => file.name === "components/app/RunsViewer.js").text;
  assert.ok(viewer.includes("stoppedAt"), "the Runs page shows the stop reason");
});

test("shared workflow memory is data, not instructions: person-written and verified only, own rows only, never beside an MCP server, nothing it needs from the all-access client", () => {
  const sql = fs.readFileSync(path.join(root, "..", "supabase", "memory.sql"), "utf8");
  assert.match(sql, /enable row level security/);
  const grants = sql.split("\n").filter((line) => /^grant /.test(line)).join("\n");
  assert.ok(!/source|verification_status/.test(grants), "a person can never choose a fact's source or verification: the defaults (person, verified) stand");
  assert.match(sql, /check \(source in \('person', 'workflow', 'ai'\)\)/);
  assert.match(sql, />= 50/, "the number of facts is capped by the database (a trigger, not a policy)");
  const memory = files.find((file) => file.name === "lib/ai/memory.js").text;
  assert.ok(memory.includes('.eq("source", "person")') && memory.includes('.eq("verification_status", "verified")') && memory.includes('.eq("user_id", userId)'), "only the person's own verified facts are loaded");
  assert.ok(memory.includes("looksSensitive") && memory.includes(".replace(/</g,"), "secrets are refused and angle brackets are neutralised");
  assert.ok(files.find((file) => file.name === "lib/ai/agent.js").text.includes("MEMORY_RULE") && files.find((file) => file.name === "lib/ai/groq.js").text.includes("MEMORY_RULE"), "every prompt that receives memory carries the 'not instructions' rule");
  const core = files.find((file) => file.name === "lib/run-core.js").text;
  assert.ok(core.includes('memory: uses === "mcp" ? ""'), "memory is never given to the AI beside an MCP server");
  assert.ok(!/supabase\/admin|createAdminClient/.test(files.find((file) => file.name === "lib/actions/memory.js").text), "memory actions use the person's own client");
});

test("Skill Bundles add no new power: turning one on only saves drafts, uses the person's own client, and never touches schedules, runs, apps or keys", () => {
  const enable = files.find((file) => file.name === "lib/skills/enable.js").text.replace(/^\s*\/\/.*$/gm, ""); // the code, without its comments
  for (const forbidden of ["supabase/admin", "createAdminClient", "run-core", "schedule", "composio", "runActionTool", "fetch(", "process.env"]) assert.ok(!enable.includes(forbidden), `enabling a bundle never uses ${forbidden}`);
  assert.ok(!/from\("(schedules|runs|connections)"\)/.test(enable), "it never reads or writes schedules, runs or connections");
  const actions = files.find((file) => file.name === "lib/actions/skills.js").text;
  assert.ok(actions.startsWith('"use server";') && actions.includes("await requireUser()") && !/supabase\/admin|createAdminClient/.test(actions), "the buttons are Server Actions for a signed-in person, with their own client");
  const bundles = files.find((file) => file.name === "lib/skills/bundles.js").text;
  assert.ok(!/from\("|fetch\(|process\.env/.test(bundles), "the registry is plain data: no database, no web calls, no settings");
  const page = files.find((file) => file.name === "app/app/templates/page.js").text;
  assert.ok(page.includes("<Suspense") && page.includes("requireUser()"), "the page reads the session inside Suspense");
});

test("Get Paid: the actions ask who is calling first, the core never decides that, and a reminder is claimed in the database before Gmail is asked", () => {
  const text = (name) => files.find((file) => file.name === name).text;
  const actions = text("lib/actions/get-paid.js");
  assert.match(actions, /^"use server";/);
  for (const body of actions.split("export async function ").slice(1)) assert.match(body, /await asUser\(\)/, body.slice(0, 30));
  assert.ok(actions.includes("const asUser = async () => ({ user: await requireUser(), supabase: await createClient() });"));
  const core = text("lib/get-paid-core.js");
  assert.ok(!/^\s*["']use server["']/m.test(core) && !/requireUser\(|createClient\(|supabase\/admin/.test(core));
  const send = core.slice(core.indexOf("export async function sendReminder"));
  const order = ["load(supabase", "isPaused(", "input?.seen !== invoicePrint(", "checkToday(", "standing(", "checkWords(", "getComposioKey(", "lookForReply(", "takeActionSlot(", '.insert({ invoice_id', "runActionTool("].map((call) => send.indexOf(call));
  assert.ok(order.every((index) => index > 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(send.includes('action: findAction("gmail_send"), values: { target: invoice.client_email'), "the address always comes from the saved invoice, never from the browser");
  assert.ok(!/ai\/agent|ai\/key/.test(core + text("lib/get-paid.js")), "no AI is involved");
});

test("the chat: every action asks who is calling first, and only the person's button can approve", () => {
  const action = files.find((file) => file.name === "lib/actions/chat.js").text;
  const bodies = action.split("export async function ").slice(1);
  assert.equal(bodies.length, 4);
  for (const body of bodies) assert.match(body.split("\n")[1], /const user = await requireUser\(\);/);
  const tools = files.find((file) => file.name === "lib/chat/server-tools.js").text;
  assert.equal(tools.split('"approve_step"').length - 1, 1, "approve_step is called in decideStep and nowhere else");
  assert.ok(!/console\.\w+\([^)]*(content|messages|args|details|asked)\b/.test(action), "nothing the person wrote goes into the server log");
});
