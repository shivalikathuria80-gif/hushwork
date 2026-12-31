// Ready-made jobs for the Computer use page (/app/computer): Chrome agents (run by Hushwork for Chrome, /chrome-extension) and Pilot
// tasks (run by Pilot in the Windows app). Plain data and plain functions, so tests can run them.
//
// A Chrome agent: { id, name, about, icon, fields: [{ key, label, placeholder, url? }], task: "words with {key}" }
// fillTask() puts the person's answers into the words. A field marked url also becomes the address the job starts on.

export const CHROME_AGENTS = [
  {
    id: "research", name: "Research a topic", icon: "Telescope",
    about: "Searches the web, reads the best sources and returns a short brief with links.",
    fields: [{ key: "topic", label: "Topic", placeholder: "AI tools for small accounting firms" }],
    task: "Search the web for {topic}. Open the three most useful results, read them, and give me a short brief: five key points and the links you used.",
  },
  {
    id: "prices", name: "Compare prices", icon: "Receipt",
    about: "Checks several shops for one product and lists price, delivery and link. Never buys.",
    fields: [{ key: "product", label: "Product", placeholder: "Logitech MX Master 3S" }],
    task: "Find {product} on three different online shops. For each, list the shop, the price including delivery, the delivery time and the link. Do not add anything to a cart and do not buy.",
  },
  {
    id: "summary", name: "Summarize a page", icon: "FileText",
    about: "Opens a page and gives you the main points in plain words.",
    fields: [{ key: "url", label: "Page address", placeholder: "https://…", url: true }],
    task: "Read the page at {url} (scroll to the end) and summarize it in five short bullet points, then one line on what action, if any, it asks of the reader.",
  },
  {
    id: "collect", name: "Collect into a table", icon: "Table",
    about: "Pulls a list from a page (people, products, jobs, listings) into a table you can copy.",
    fields: [
      { key: "url", label: "Page address", placeholder: "https://…", url: true },
      { key: "what", label: "What to collect", placeholder: "each company's name, city and website" },
    ],
    task: "On {url}, collect {what}. Go through the next pages too if there are any, up to 50 rows. Return the result as a table, one row each.",
  },
  {
    id: "form", name: "Fill in a form", icon: "PenLine",
    about: "Fills a web form from the details you give. Hushwork asks before it is submitted.",
    fields: [
      { key: "url", label: "Form address", placeholder: "https://…", url: true },
      { key: "details", label: "Details to use", placeholder: "Name: Arjun Shivali, Company: Hushwork, Message: …" },
    ],
    task: "Open the form at {url} and fill it in with these details: {details}. Leave any field you have no detail for empty. Ask me before you submit it.",
  },
  {
    id: "flights", name: "Find flights", icon: "Send",
    about: "Searches for flights and lists the best options with times. Never books.",
    fields: [
      { key: "from", label: "From", placeholder: "Delhi" },
      { key: "to", label: "To", placeholder: "Lisbon" },
      { key: "date", label: "Date", placeholder: "14 March" },
    ],
    task: "Search for flights from {from} to {to} on {date}. List the three cheapest and the fastest option, with airline, times, stops and price. Do not book anything.",
  },
  {
    id: "watch", name: "Check a page for news", icon: "Eye",
    about: "Looks at a page and tells you what changed or what is new.",
    fields: [
      { key: "url", label: "Page address", placeholder: "https://…", url: true },
      { key: "what", label: "What to look for", placeholder: "new job openings for designers" },
    ],
    task: "Open {url} and look for {what}. Tell me what you found, with dates if the page shows them, and the links.",
  },
  {
    id: "post", name: "Draft a social post", icon: "Share",
    about: "Writes a post in the site's own editor and stops for you to review before it goes out.",
    fields: [
      { key: "site", label: "Site", placeholder: "LinkedIn" },
      { key: "about", label: "What the post says", placeholder: "We just launched Hushwork for Chrome…" },
    ],
    task: "Open {site}, start a new post and write a clear, professional post about: {about}. Do not publish it: ask me first.",
  },
];

export const PILOT_TASKS = [
  { text: "Open Chrome and go to my Gmail inbox", mode: "do" },
  { text: "Open Excel and start a new blank workbook", mode: "do" },
  { text: "Put my two front windows side by side", mode: "do" },
  { text: "Show me where to change my display brightness", mode: "show" },
  { text: "Show me how to turn on dark mode in Windows", mode: "show" },
];

const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function agentById(id) {
  return CHROME_AGENTS.find((agent) => agent.id === id) ?? null;
}

// Missing answers say so in the words, so the AI does not invent them. Returns { task, url }.
export function fillTask(agent, values = {}) {
  let url = "";
  for (const field of agent.fields) {
    if (!field.url) continue;
    const typed = clean(values[field.key], 500);
    if (/^https?:\/\//i.test(typed)) url = typed;
    else if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(typed)) url = `https://${typed}`;
  }
  const task = agent.task.replace(/\{(\w+)\}/g, (all, key) => {
    const field = agent.fields.find((one) => one.key === key);
    if (field?.url && url) return url;
    return clean(values[key], 400) || "(not given: ask me)";
  });
  return { task: task.slice(0, 1000), url };
}

// The person's own saved Chrome agents (kept in this browser). Only well-formed ones are kept.
export const MY_AGENTS_KEY = "hw-chrome-agents";
export function readMyAgents(raw) {
  let list;
  try { list = JSON.parse(raw ?? "[]"); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list
    .filter((one) => one && typeof one.id === "string" && typeof one.task === "string" && one.task.trim())
    .map((one) => ({ id: one.id.slice(0, 40), name: clean(one.name, 60) || clean(one.task, 60), task: clean(one.task, 1000), url: /^https?:\/\//i.test(one.url ?? "") ? clean(one.url, 500) : "" }))
    .slice(0, 24);
}

// The hand-off from this page to Pilot's bar in the Windows app. Both pages share one browser profile there, so the bar hears the write
// (a "storage" event) or finds it when it first loads. Old hand-offs are ignored, so a task never starts by surprise later.
export const PILOT_HANDOFF_KEY = "hw-pilot-handoff";
export const HANDOFF_MAX_AGE_MS = 30_000;
export function readHandoff(raw, now = Date.now()) {
  let value;
  try { value = JSON.parse(raw ?? "null"); } catch { return null; }
  if (!value || typeof value.task !== "string" || !value.task.trim() || typeof value.at !== "number") return null;
  if (now - value.at > HANDOFF_MAX_AGE_MS || value.at - now > 5_000) return null;
  return { task: clean(value.task, 600), mode: value.mode === "show" ? "show" : "do" };
}
