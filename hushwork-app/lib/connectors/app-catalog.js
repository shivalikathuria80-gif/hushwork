// THE CONNECTIONS CATALOG: which shelf each app sits on, on the Connections page. Plain data (no secrets, no requests), shared by the page and its
// search box. The apps themselves live in composio-apps.js (through Composio) and app-list.js (Linear and Google, with their own Connect button).
// An app missing here still shows, on the "More" shelf, so adding an app never needs this file.
import { COMPOSIO_APPS } from "./composio-apps.js";

export const SHELVES = [
  { id: "google", name: "Google Workspace", about: "Gmail, Calendar, Sheets, Docs, Slides, Drive and more." },
  { id: "files", name: "Files and storage", about: "Where your files live." },
  { id: "docs", name: "Docs and notes", about: "Pages, wikis and knowledge." },
  { id: "tasks", name: "Tasks and projects", about: "To-dos, boards and sprints." },
  { id: "chat", name: "Messages and chat", about: "Team chat and messengers." },
  { id: "meetings", name: "Email and meetings", about: "Inboxes, calls and bookings." },
  { id: "sales", name: "Customers and sales", about: "Deals, leads and contacts." },
  { id: "support", name: "Customer support", about: "Tickets and conversations." },
  { id: "money", name: "Money and time", about: "Payments, invoices and hours." },
  { id: "design", name: "Design and forms", about: "Designs, boards, forms and events." },
  { id: "social", name: "Social, video and marketing", about: "Channels, audiences and campaigns." },
  { id: "code", name: "Code and shipping", about: "Repositories, deploys and errors." },
  { id: "ai", name: "AI voice and video", about: "Voices, avatars and generated video." },
  { id: "more", name: "More", about: "Everything else." },
];

const SHELF_OF = {
  // Google (through Composio)
  gmailsend: "google", gcalwrite: "google", gsheets: "google", gdocs: "google", gslides: "google", gdrivewrite: "google", googletasks: "google", googlemeet: "google", googleanalytics: "google",
  dropbox: "files", box: "files", onedrive: "files", sharepoint: "files", excel: "files",
  notion: "docs", confluence: "docs", coda: "docs", airtable: "docs", smartsheet: "docs",
  todoist: "tasks", jira: "tasks", trello: "tasks", asana: "tasks", clickup: "tasks", monday: "tasks", basecamp: "tasks", wrike: "tasks", mstodo: "tasks", ticktick: "tasks", productboard: "tasks",
  slack: "chat", teams: "chat", discord: "chat", telegram: "chat", whatsapp: "chat",
  outlook: "meetings", zoom: "meetings", calendly: "meetings", cal: "meetings", gong: "meetings",
  hubspot: "sales", salesforce: "sales", pipedrive: "sales", attio: "sales", zoho: "sales", close: "sales",
  zendesk: "support", intercom: "support", freshdesk: "support",
  stripe: "money", quickbooks: "money", square: "money", xero: "money", harvest: "money", shopify: "money", docusign: "money",
  figma: "design", canva: "design", miro: "design", typeform: "design", eventbrite: "design", webflow: "design",
  youtube: "social", instagram: "social", facebook: "social", linkedin: "social", reddit: "social", twitter: "social", spotify: "social", mailchimp: "social", posthog: "social", sendgrid: "social", klaviyo: "social",
  github: "code", gitlab: "code", bitbucket: "code", vercel: "code", sentry: "code", cloudflare: "code", pagerduty: "code", supabase: "code",
  elevenlabs: "ai", heygen: "ai",
};

export const shelfOf = (id) => (typeof id === "string" && Object.hasOwn(SHELF_OF, id) ? SHELF_OF[id] : "more");

// The apps that get a box of their own: every Composio app except the second lookups that share another app's sign-in (`lookupOf`).
export const CATALOG_APPS = COMPOSIO_APPS.filter((app) => !app.lookupOf);

// Words a person might search with that are not in the app's name ("atlassian" finds Jira and Confluence).
export const SEARCH_WORDS = {
  jira: "atlassian tickets issues sprint", confluence: "atlassian wiki", trello: "atlassian boards cards", bitbucket: "atlassian git",
  teams: "microsoft office 365", outlook: "microsoft office 365 email mail", onedrive: "microsoft office 365", sharepoint: "microsoft office 365", excel: "microsoft office 365 spreadsheet", mstodo: "microsoft tasks",
  gmailsend: "google email mail", gcalwrite: "google calendar", gsheets: "google spreadsheet", gdocs: "google document", gslides: "google presentation", gdrivewrite: "google drive",
  elevenlabs: "voice speech audio ai", heygen: "avatar video ai", zoom: "video call", googlemeet: "video call", twitter: "x", facebook: "meta", instagram: "meta", whatsapp: "meta",
  stripe: "payments", quickbooks: "accounting intuit", hubspot: "crm", salesforce: "crm", pipedrive: "crm", attio: "crm", zoho: "crm", close: "crm",
};
