// Service keys for the developer panel (/app/dev): the person's own Linear, Sentry and Vercel tokens (GitHub goes through the person's
// Composio GitHub connection instead, owner's choice 2026-12-08). Plain code (no Next.js),
// so tests can load it. A key is scrambled with lib/connections/crypto.js (the same connections key setting as app connections) before it is
// saved in dev_keys (supabase/dev-panel.sql), and only its last 4 characters are ever shown again.
import { decryptText, encryptText } from "../connections/crypto.js";

// `shape`: a loose check that catches pasting the wrong thing (an email, a URL, a key for another service). `ready`: used by a tool
// in this phase. `phase`: the phase of the plan that first uses it. `help`: where to make one, and the smallest permissions it needs.
export const SERVICES = [
  {
    id: "linear", name: "Linear", icon: "ListTodo", ready: true, phase: 2,
    shape: /^lin_api_[A-Za-z0-9]{20,100}$/,
    help: "Linear > Settings > Security and access > Personal API keys. Read access is enough. Used by the daily standup when Linear is not already connected on the Connections page.",
    makeUrl: "https://linear.app/settings/account/security",
  },
  {
    id: "sentry", name: "Sentry", icon: "CircleAlert", ready: true, phase: 3,
    shape: /^(sntrys_[A-Za-z0-9_=+/.-]{20,400}|sntryu_[A-Za-z0-9]{20,200}|[a-f0-9]{64})$/,
    help: "Sentry > Settings > Auth Tokens (a user or organization token). Scopes: project:read, event:read. Used by the Errors tab: Hushwork only reads, it never changes anything in Sentry.",
    makeUrl: "https://sentry.io/settings/account/api/auth-tokens/",
  },
  {
    id: "vercel", name: "Vercel", icon: "Zap", ready: true, phase: 4,
    shape: /^[A-Za-z0-9_-]{20,100}$/,
    help: "Vercel > Account settings > Tokens, scoped to the team that owns the site. Used by the Deploys tab: Hushwork only reads, it never changes anything in Vercel.",
    makeUrl: "https://vercel.com/account/settings/tokens",
  },
];
export const SERVICE_IDS = SERVICES.map((service) => service.id);
export const findService = (id) => SERVICES.find((service) => service.id === id) ?? null;
export const KEYS_SETUP = "The developer panel needs one setup step that is not done yet. Open supabase/dev-panel.sql and run it in Supabase.";
export const NO_TABLE = new Set(["42P01", "PGRST205"]);

// What the person pasted for `service`. Returns { value } or { error }. Spaces and a pasted "Bearer " are taken off.
export function checkKey(service, raw) {
  const entry = findService(service);
  if (!entry) return { error: "Pick which service this key is for." };
  const value = typeof raw === "string" ? raw.trim().replace(/^Bearer\s+/i, "") : "";
  if (!value) return { error: `Paste your ${entry.name} key first.` };
  if (/\s/.test(value)) return { error: "A key has no spaces in it. Copy it again from the page that made it." };
  if (!entry.shape.test(value)) return { error: `That does not look like a ${entry.name} key. Check you copied the whole key, for the right service.` };
  return { value };
}

// The last 4 characters, the only part ever shown again.
export const lastFour = (key) => String(key ?? "").slice(-4);

// A row ready to insert into dev_keys. `secret` is the connections key setting (lib/connectors/oauth-env.js).
export function sealKey({ service, key, secret }) {
  return { service, key_enc: encryptText(key, secret), last4: lastFour(key) };
}

// The key back from a row, or "" when it cannot be read (wrong setting, changed text).
export function openKey(row, secret) {
  try {
    return typeof row?.key_enc === "string" ? decryptText(row.key_enc, secret) : "";
  } catch {
    return "";
  }
}

// Repositories the PR helper watches: "owner/name", GitHub's own rules for both parts.
export const MAX_REPOS = 10;
const REPO_SHAPE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
export function checkRepo(raw) {
  let value = typeof raw === "string" ? raw.trim() : "";
  value = value.replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/i, "");
  if (!value) return { error: "Write the repository as owner/name, like acme/website." };
  if (!REPO_SHAPE.test(value) || value.endsWith("/.") || value.endsWith("/..")) return { error: "Write the repository as owner/name, like acme/website." };
  return { value };
}
