// THE LIST OF APPS reached through Composio (composio.dev), a service that already holds the sign-in for hundreds of apps. To add an
// app, add ONE entry here. Nothing in this file is secret and nothing else needs to change: the Connections page, the Connect
// button, the step block and the AI all read this list.
//
//   id        short lowercase name (also the ?app= in addresses and the saved choice in a step)
//   name      what people see
//   toolkit   Composio's own name for the app (see https://docs.composio.dev/toolkits/<toolkit>)
//   tool      the ONE read-only Composio tool this app is allowed to use, written exactly as Composio writes it.
//             It is the only thing Hushwork ever asks Composio to run for this app, and Hushwork also tells Composio to
//             refuse every other tool for the sign-in it creates. Choose a tool that only LISTS or READS (never create, update,
//             delete or send), and that needs no input from a person (it is always called with nothing to fill in).
//   what      what the lookup returns, in plain words ("your open tasks")
//   about     one plain sentence on the Connections page
//   input     (optional) { label, pattern, example, rule }: this lookup needs one thing typed by the person (a channel, a Gmail search). `example` is a value
//             that works ("general"), and `rule` says in plain words what may be typed. Such a lookup is never offered to the AI plan writer and is not
//             tried by Test all my connections.
//   threadTool (optional) a second read-only tool this lookup also runs (Gmail search reads each conversation it finds, to see who wrote last). It is
//             allowed on the app's sign-in like the lookup itself.
//   lookupOf  (optional) the id of the app whose sign-in this lookup shares (a second read-only tool of the same app). It has no Connect button or box of its own.
//   noLookup  (optional) true when the app has no read-only tool that works with nothing typed (then `tool` is null): the app only holds the sign-in for its actions.
//             It is never offered as a lookup (not in "Look in another app", not to the AI plan writer, and not tried by Test all my connections).
//   watchOnly (optional) true for a tool only a watched Start step uses (lib/app-events.js): never offered as a lookup anywhere.
//   devTools  (optional) more Composio tools of this app used ONLY by the developer panel (/app/dev, lib/dev/github.js), never by a workflow step or the AI
//             plan writer. They are allowed on the app's sign-in like its lookup, so a person who connected the app before they were added presses Disconnect
//             and Connect once more. The ones that write (a review comment, a draft release) run only when the person presses Post in the panel.
//   unavailable  (optional) a plain sentence saying why this app cannot be connected yet. Such an app shows that sentence instead of a Connect
//             button, and the server refuses to start its sign-in. Checked against Composio's toolkit pages on 2026-10-23.
export const COMPOSIO_APPS = [
  { id: "todoist", name: "Todoist", toolkit: "todoist", tool: "TODOIST_GET_ALL_TASKS", what: "your open tasks", about: "Reads your open Todoist tasks, and adds a task when you approve it." },
  { id: "gmailsend", name: "Gmail (send)", toolkit: "gmail", tool: "GMAIL_LIST_LABELS", what: "your Gmail label names", about: "Sends an email or saves a draft when you approve it." },
  // A second read-only tool on the Google Calendar (events) sign-in, used ONLY by "When a calendar event is added" (lib/app-event-read.js): `watchOnly`
  // keeps it out of every lookup list. If Google Calendar (events) was connected before it was added, press Disconnect and Connect once more.
  { id: "gcalevents", name: "Google Calendar (new events)", toolkit: "googlecalendar", tool: "GOOGLECALENDAR_EVENTS_LIST", lookupOf: "gcalwrite", watchOnly: true, what: "your newest calendar events", about: "Notices new calendar events, so a workflow can start from one." },
  { id: "gcalwrite", name: "Google Calendar (events)", toolkit: "googlecalendar", tool: "GOOGLECALENDAR_LIST_CALENDARS", what: "the names of your calendars", about: "Adds a calendar event when you approve it." },
  { id: "notion", name: "Notion", toolkit: "notion", tool: "NOTION_SEARCH_NOTION_PAGE", what: "your recent pages", about: "Finds your Notion pages, and creates a new page when you approve it." },
  { id: "airtable", name: "Airtable", toolkit: "airtable", tool: "AIRTABLE_LIST_BASES", what: "your bases", about: "Lists your Airtable bases." },
  { id: "hubspot", name: "HubSpot", toolkit: "hubspot", tool: "HUBSPOT_LIST_DEALS", what: "your deals", about: "Reads your HubSpot deals." },
  { id: "jira", name: "Jira", toolkit: "jira", tool: "JIRA_GET_ALL_PROJECTS", what: "your projects", about: "Lists your Jira projects." },
  // Code and shipping
  { id: "github", name: "GitHub", toolkit: "github", tool: "GITHUB_LIST_NOTIFICATIONS_FOR_THE_AUTHENTICATED_USER", what: "your latest notifications (review requests, mentions, issues)", about: "Reads your GitHub notifications, and creates an issue when you approve it.",
    devTools: ["GITHUB_LIST_PULL_REQUESTS", "GITHUB_GET_A_PULL_REQUEST", "GITHUB_LIST_PULL_REQUESTS_FILES", "GITHUB_CREATE_A_REVIEW_FOR_A_PULL_REQUEST", "GITHUB_CREATE_A_RELEASE", "GITHUB_LIST_COMMITS", "GITHUB_LIST_CHECK_RUNS_FOR_A_REF"] },
  { id: "vercel", name: "Vercel", toolkit: "vercel", tool: "VERCEL_LIST_PROJECTS", what: "your projects", about: "Lists your Vercel projects.", unavailable: "Composio cannot lend its sign-in for Vercel, so it needs a Vercel access token set up by hand. Not available yet." },
  { id: "sentry", name: "Sentry", toolkit: "sentry", tool: "SENTRY_LIST_ORGANIZATIONS", what: "your organizations", about: "Lists your Sentry organizations." },
  { id: "cloudflare", name: "Cloudflare", toolkit: "cloudflare", tool: "CLOUDFLARE_LIST_ACCOUNTS", what: "your accounts", about: "Lists your Cloudflare accounts.", unavailable: "Cloudflare only works with an API key, and Hushwork never collects keys. Not available yet." },
  { id: "pagerduty", name: "PagerDuty", toolkit: "pagerduty", tool: "PAGERDUTY_FETCH_INCIDENT_LIST", what: "your latest incidents", about: "Reads your PagerDuty incidents." },
  // Talking and money
  { id: "slack", name: "Slack", toolkit: "slack", tool: "SLACK_LIST_ALL_CHANNELS", what: "your channels", about: "Reads your channels, and sends a message when you approve it." },
  // A lookup that needs ONE thing typed by the person (`input`): Slack messages need the channel. It is written after a colon in the step's address box, for example slackmessages:general.
  { id: "slackmessages", name: "Slack messages", toolkit: "slack", tool: "SLACK_FETCH_CONVERSATION_HISTORY", lookupOf: "slack", input: { label: "channel", pattern: /^#?[A-Za-z0-9._-]{1,80}$/, example: "general", rule: "letters, numbers, dots and dashes only", mark: "#" }, what: "the latest messages in one channel", about: "Reads the latest messages of ONE channel you name in the step." },
  { id: "stripe", name: "Stripe", toolkit: "stripe", tool: "STRIPE_LIST_CHARGES", what: "your latest payments", about: "Reads your latest Stripe payments and invoices." },
  // A second lookup on the SAME sign-in as Stripe (`lookupOf`): it has no Connect button of its own, Connecting Stripe allows both tools. If Stripe was connected before invoices were added, press Disconnect and Connect once more.
  { id: "stripeinvoices", name: "Stripe invoices", toolkit: "stripe", tool: "STRIPE_LIST_INVOICES", lookupOf: "stripe", what: "your latest invoices (paid, open and overdue)", about: "Reads your latest Stripe invoices." },
  // A Gmail SEARCH on the same sign-in as Gmail (send) (`lookupOf`). It works for everyone (it is Composio's Gmail, not "Connect Google"). The step names the search
  // after a colon, written the way Gmail's own search box takes it: gmailsearch:in:sent newer_than:14d. It finds up to 10 messages, then reads each conversation
  // (up to 8) to say whether someone answered after you, using only the sender, subject, time and labels (never the text of an email). Tool names checked against
  // composio.dev/tools/gmail on 2026-11-06. If Gmail (send) was connected before this was added, press Disconnect and Connect once more.
  { id: "gmailsearch", name: "Gmail search", toolkit: "gmail", tool: "GMAIL_FETCH_EMAILS", threadTool: "GMAIL_FETCH_MESSAGE_BY_THREAD_ID", lookupOf: "gmailsend",
    input: { label: "search", pattern: /^(?=.*\S)[^\u0000-\u001f\u007f<>\\]{1,88}$/, example: "in:sent newer_than:14d", rule: "written like Gmail's own search box, at most 88 characters", mark: "" },
    what: "the conversations a Gmail search finds, and whether each one got a reply", about: "Searches your Gmail and tells you which conversations got a reply." },
  { id: "xero", name: "Xero", toolkit: "xero", tool: "XERO_GET_CONTACTS", what: "your contacts", about: "Reads your Xero contacts.", unavailable: "Composio cannot lend its sign-in for Xero, so it needs a Xero developer app set up by hand. Not available yet." },
  { id: "mailchimp", name: "Mailchimp", toolkit: "mailchimp", tool: "MAILCHIMP_LIST_CAMPAIGNS", what: "your email campaigns", about: "Lists your Mailchimp campaigns." },
  // Personal
  { id: "googletasks", name: "Google Tasks", toolkit: "googletasks", tool: "GOOGLETASKS_LIST_ALL_TASKS", what: "your tasks", about: "Reads your Google Tasks.", radarArgs: { showCompleted: false, showHidden: false, max_tasks_total: 100 } },
  { id: "trello", name: "Trello", toolkit: "trello", tool: "TRELLO_GET_MEMBERS_ME_BOARDS", what: "your boards", about: "Lists your Trello boards." },
  // Google files made through Composio (tool names checked against docs.composio.dev/toolkits/<toolkit>.md on 2026-10-27). Each is its own sign-in at Composio,
  // separate from "Connect Google" (which only reads). The lookup only lists names; the create action is in composio-actions.js and waits for Approve.
  { id: "gsheets", name: "Google Sheets (create)", toolkit: "googlesheets", tool: "GOOGLESHEETS_SEARCH_SPREADSHEETS", what: "the names of your spreadsheets", about: "Creates a new spreadsheet when you approve it." },
  { id: "gdocs", name: "Google Docs (create)", toolkit: "googledocs", tool: "GOOGLEDOCS_SEARCH_DOCUMENTS", what: "the names of your documents", about: "Creates a new document when you approve it." },
  // Google Slides has NO tool that lists anything without being told which presentation (checked in the toolkit's list), so it has no lookup (`noLookup`):
  // the entry exists to hold the sign-in for the create action. It cannot be a `lookupOf` another app: Composio keeps one sign-in per toolkit, and a lookupOf has no Connect button.
  { id: "gslides", name: "Google Slides (create)", toolkit: "googleslides", tool: null, noLookup: true, what: "nothing (it only creates)", about: "Creates a new presentation when you approve it." },
  { id: "gdrivewrite", name: "Google Drive (folders)", toolkit: "googledrive", tool: "GOOGLEDRIVE_GET_ABOUT", what: "your Drive details (your name and how much space is used)", about: "Creates a new Drive folder when you approve it." },
  // ---- The wider catalog (added 2026-12-31). Tool names checked one by one against docs.composio.dev/toolkits/<toolkit>.md on 2026-12-31: each is a read
  // that needs nothing typed. `auth: "key"` marks an app that only signs in with the person's own API key: the key is typed on Composio's own Connect page
  // (Hushwork never sees it, see ensureAuthConfig in composio.js). Every other app here has Composio's ready-made sign-in (managed OAuth).
  // Files and storage
  { id: "dropbox", name: "Dropbox", toolkit: "dropbox", tool: "DROPBOX_LIST_FILES_IN_FOLDER", what: "the files and folders at the top of your Dropbox", about: "Reads your Dropbox file names, and creates a folder when you approve it." },
  { id: "box", name: "Box", toolkit: "box", tool: "BOX_LIST_RECENTLY_ACCESSED_ITEMS", what: "the files you opened lately", about: "Reads the Box files you opened lately." },
  { id: "onedrive", name: "OneDrive", toolkit: "one_drive", tool: "ONE_DRIVE_ONEDRIVE_LIST_ITEMS", what: "the files and folders at the top of your OneDrive", about: "Reads your OneDrive file names." },
  { id: "sharepoint", name: "SharePoint", toolkit: "share_point", tool: "SHARE_POINT_LIST_SITES", what: "the SharePoint sites you can open", about: "Lists your SharePoint sites." },
  { id: "excel", name: "Microsoft Excel", toolkit: "excel", tool: "EXCEL_LIST_FILES", what: "the files in your OneDrive, workbooks included", about: "Lists your Excel workbooks." },
  // Docs and knowledge
  { id: "confluence", name: "Confluence", toolkit: "confluence", tool: "CONFLUENCE_GET_PAGES", what: "your latest Confluence pages", about: "Reads your Confluence pages, and creates a page when you approve it." },
  { id: "coda", name: "Coda", toolkit: "coda", tool: "CODA_LIST_AVAILABLE_DOCS", auth: "key", what: "your Coda docs", about: "Lists your Coda docs." },
  // Tasks and projects
  { id: "asana", name: "Asana", toolkit: "asana", tool: "ASANA_GET_MULTIPLE_WORKSPACES", what: "your workspaces", about: "Lists your Asana workspaces." },
  { id: "clickup", name: "ClickUp", toolkit: "clickup", tool: "CLICKUP_GET_AUTHORIZED_TEAMS_WORKSPACES", what: "your workspaces", about: "Lists your ClickUp workspaces, and adds a task when you approve it." },
  { id: "monday", name: "monday.com", toolkit: "monday", tool: "MONDAY_BOARDS", what: "your boards", about: "Reads your monday.com boards, and adds an item when you approve it." },
  { id: "basecamp", name: "Basecamp", toolkit: "basecamp", tool: "BASECAMP_GET_PROJECTS", what: "your projects", about: "Lists your Basecamp projects." },
  { id: "wrike", name: "Wrike", toolkit: "wrike", tool: "WRIKE_FETCH_ALL_TASKS", what: "your tasks", about: "Reads your Wrike tasks." },
  { id: "mstodo", name: "Microsoft To Do", toolkit: "microsoft_todo", tool: "MICROSOFT_TODO_LIST_TASK_LISTS", what: "your task lists", about: "Lists your To Do lists, and adds a task when you approve it." },
  { id: "ticktick", name: "TickTick", toolkit: "ticktick", tool: "TICKTICK_LIST_ALL_TASKS", what: "your open tasks", about: "Reads your open TickTick tasks, and adds a task when you approve it." },
  { id: "productboard", name: "Productboard", toolkit: "productboard", tool: "PRODUCTBOARD_LIST_NOTES_V2", what: "your latest notes (customer feedback)", about: "Reads your Productboard notes." },
  // Talking
  { id: "teams", name: "Microsoft Teams", toolkit: "microsoft_teams", tool: "MICROSOFT_TEAMS_CHATS_GET_ALL_CHATS", what: "your chats", about: "Lists your Teams chats, and sends a note to yourself when you approve it." },
  { id: "discord", name: "Discord", toolkit: "discord", tool: "DISCORD_LIST_MY_GUILDS", what: "the servers you are in", about: "Lists your Discord servers." },
  { id: "telegram", name: "Telegram (bot)", toolkit: "telegram", tool: "TELEGRAM_GET_ME", auth: "key", what: "your bot's name", about: "Sends a message from your Telegram bot when you approve it. You paste the bot token on Composio's page." },
  { id: "whatsapp", name: "WhatsApp Business", toolkit: "whatsapp", tool: "WHATSAPP_GET_PHONE_NUMBERS", what: "your business phone numbers", about: "Lists your WhatsApp Business numbers." },
  // Email and meetings
  { id: "outlook", name: "Outlook", toolkit: "outlook", tool: "OUTLOOK_LIST_MESSAGES", what: "your newest emails", about: "Reads your newest Outlook emails, and sends an email when you approve it." },
  { id: "zoom", name: "Zoom", toolkit: "zoom", tool: "ZOOM_LIST_USERS", what: "the people on your Zoom account", about: "Lists the people on your Zoom account." },
  { id: "googlemeet", name: "Google Meet", toolkit: "googlemeet", tool: "GOOGLEMEET_LIST_CONFERENCE_RECORDS", what: "your past meetings", about: "Lists your past Google Meet calls." },
  { id: "calendly", name: "Calendly", toolkit: "calendly", tool: "CALENDLY_LIST_SCHEDULED_EVENTS", what: "your booked meetings", about: "Reads your Calendly bookings." },
  { id: "cal", name: "Cal.com", toolkit: "cal", tool: "CAL_FETCH_ALL_BOOKINGS", what: "your bookings", about: "Reads your Cal.com bookings." },
  { id: "gong", name: "Gong", toolkit: "gong", tool: "GONG_RETRIEVE_FILTERED_CALL_DETAILS", what: "your recorded calls", about: "Reads your Gong call details." },
  // Customers and sales
  { id: "salesforce", name: "Salesforce", toolkit: "salesforce", tool: "SALESFORCE_LIST_OPPORTUNITIES", what: "your opportunities", about: "Reads your Salesforce opportunities." },
  { id: "pipedrive", name: "Pipedrive", toolkit: "pipedrive", tool: "PIPEDRIVE_GET_ALL_DEALS", what: "your deals", about: "Reads your Pipedrive deals." },
  { id: "attio", name: "Attio", toolkit: "attio", tool: "ATTIO_LIST_DEAL_RECORDS", what: "your deals", about: "Reads your Attio deals." },
  { id: "zoho", name: "Zoho CRM", toolkit: "zoho", tool: "ZOHO_LIST_DEALS", what: "your deals", about: "Reads your Zoho CRM deals." },
  { id: "close", name: "Close", toolkit: "close", tool: "CLOSE_LIST_LEADS", auth: "key", what: "your leads", about: "Reads your Close leads." },
  // Support
  { id: "zendesk", name: "Zendesk", toolkit: "zendesk", tool: "ZENDESK_LIST_ZENDESK_TICKETS", what: "your tickets", about: "Reads your Zendesk tickets." },
  { id: "intercom", name: "Intercom", toolkit: "intercom", tool: "INTERCOM_LIST_CONVERSATIONS", what: "your conversations", about: "Reads your Intercom conversations." },
  { id: "freshdesk", name: "Freshdesk", toolkit: "freshdesk", tool: "FRESHDESK_GET_TICKETS", auth: "key", what: "your tickets", about: "Reads your Freshdesk tickets." },
  // Money
  { id: "quickbooks", name: "QuickBooks", toolkit: "quickbooks", tool: "QUICKBOOKS_LIST_INVOICES", what: "your invoices", about: "Reads your QuickBooks invoices." },
  { id: "square", name: "Square", toolkit: "square", tool: "SQUARE_LIST_PAYMENTS", what: "your latest payments", about: "Reads your latest Square payments." },
  { id: "harvest", name: "Harvest", toolkit: "harvest", tool: "HARVEST_LIST_TIME_ENTRIES", what: "your tracked time", about: "Reads your Harvest time entries." },
  // Design and forms
  { id: "figma", name: "Figma", toolkit: "figma", tool: "FIGMA_GET_CURRENT_USER", what: "your Figma account", about: "Connects your Figma account." },
  { id: "canva", name: "Canva", toolkit: "canva", tool: "CANVA_LIST_USER_DESIGNS", what: "your designs", about: "Lists your Canva designs." },
  { id: "miro", name: "Miro", toolkit: "miro", tool: "MIRO_GET_BOARDS2", what: "your boards", about: "Lists your Miro boards." },
  { id: "typeform", name: "Typeform", toolkit: "typeform", tool: "TYPEFORM_LIST_FORMS", what: "your forms", about: "Lists your Typeform forms." },
  { id: "eventbrite", name: "Eventbrite", toolkit: "eventbrite", tool: "EVENTBRITE_LIST_USER_ORGANIZATIONS", what: "your organizations", about: "Lists your Eventbrite organizations." },
  // Social and video
  { id: "youtube", name: "YouTube", toolkit: "youtube", tool: "YOUTUBE_LIST_USER_PLAYLISTS", what: "your playlists", about: "Lists your YouTube playlists." },
  { id: "instagram", name: "Instagram", toolkit: "instagram", tool: "INSTAGRAM_GET_USER_INFO", what: "your account and its numbers", about: "Reads your Instagram business account details." },
  { id: "facebook", name: "Facebook Pages", toolkit: "facebook", tool: "FACEBOOK_LIST_MANAGED_PAGES", what: "the Pages you manage", about: "Lists the Facebook Pages you manage." },
  { id: "linkedin", name: "LinkedIn", toolkit: "linkedin", tool: "LINKEDIN_GET_MY_INFO", what: "your profile", about: "Reads your LinkedIn profile." },
  { id: "reddit", name: "Reddit", toolkit: "reddit", tool: "REDDIT_LIST_INBOX_MESSAGES", what: "your inbox", about: "Reads your Reddit inbox." },
  { id: "googleanalytics", name: "Google Analytics", toolkit: "google_analytics", tool: "GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES", what: "your accounts and properties", about: "Lists your Google Analytics properties." },
  { id: "posthog", name: "PostHog", toolkit: "posthog", tool: "POSTHOG_LIST_ALL_PROJECTS_ACROSS_ORGANIZATIONS", auth: "key", what: "your projects", about: "Lists your PostHog projects." },
  { id: "sendgrid", name: "SendGrid", toolkit: "sendgrid", tool: "SENDGRID_RETRIEVE_ALL_LISTS", auth: "key", what: "your contact lists", about: "Lists your SendGrid contact lists." },
  // Code
  { id: "gitlab", name: "GitLab", toolkit: "gitlab", tool: "GITLAB_GET_PROJECTS", what: "your projects", about: "Lists your GitLab projects." },
  { id: "bitbucket", name: "Bitbucket", toolkit: "bitbucket", tool: "BITBUCKET_LIST_WORKSPACES", what: "your workspaces", about: "Lists your Bitbucket workspaces." },
  { id: "supabase", name: "Supabase", toolkit: "supabase", tool: "SUPABASE_LIST_ALL_PROJECTS", what: "your projects", about: "Lists your Supabase projects." },
  // AI voices and video
  { id: "elevenlabs", name: "ElevenLabs", toolkit: "elevenlabs", tool: "ELEVENLABS_GET_VOICES", auth: "key", what: "your voices", about: "Lists your ElevenLabs voices." },
  { id: "heygen", name: "HeyGen", toolkit: "heygen", tool: "HEYGEN_LIST_VIDEOS", auth: "key", what: "your videos", about: "Lists your HeyGen videos." },
  // Popular apps Composio cannot lend a sign-in for yet (no ready-made sign-in at Composio, checked 2026-12-31): shown so people know they are coming.
  { id: "shopify", name: "Shopify", toolkit: "shopify", tool: "SHOPIFY_GET_APP", what: "your shop", about: "Reads your Shopify shop.", unavailable: "Shopify needs its own developer app set up by hand. Not available yet." },
  { id: "twitter", name: "X (Twitter)", toolkit: "twitter", tool: "TWITTER_GET_RECENT_DM_EVENTS", what: "your messages", about: "Reads your X messages.", unavailable: "X needs its own paid developer app set up by hand. Not available yet." },
  { id: "spotify", name: "Spotify", toolkit: "spotify", tool: "SPOTIFY_GET_CURRENT_USER_S_PLAYLISTS", what: "your playlists", about: "Lists your Spotify playlists.", unavailable: "Spotify needs its own developer app set up by hand. Not available yet." },
  { id: "docusign", name: "DocuSign", toolkit: "docusign", tool: "DOCUSIGN_GET_GROUPS_INFORMATION_FOR_ACCOUNT", what: "your account", about: "Reads your DocuSign account.", unavailable: "DocuSign needs its own developer app set up by hand. Not available yet." },
  { id: "smartsheet", name: "Smartsheet", toolkit: "smartsheet", tool: "SMARTSHEET_LIST_HOME_CONTENTS", what: "your sheets", about: "Lists your Smartsheet sheets.", unavailable: "Smartsheet needs its own developer app set up by hand. Not available yet." },
  { id: "webflow", name: "Webflow", toolkit: "webflow", tool: "WEBFLOW_LIST_WEBFLOW_SITES", what: "your sites", about: "Lists your Webflow sites.", unavailable: "Webflow needs its own developer app set up by hand. Not available yet." },
  { id: "klaviyo", name: "Klaviyo", toolkit: "klaviyo", tool: "KLAVIYO_GET_CAMPAIGNS", what: "your campaigns", about: "Lists your Klaviyo campaigns.", unavailable: "Klaviyo needs its own developer app set up by hand. Not available yet." },
];

// The step's address box for an app lookup: "stripe", or "slackmessages:general" for a lookup that needs one typed thing. Returns { app, input } or null
// ("stripe:x" and "slackmessages" with nothing after it are refused: nothing is guessed). Channel ids keep their capital letters.
export function parseAppAddress(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  const colon = text.indexOf(":");
  const app = findComposioApp((colon === -1 ? text : text.slice(0, colon)).toLowerCase());
  if (!app || app.noLookup || app.watchOnly) return null;
  const input = colon === -1 ? "" : text.slice(colon + 1).trim().replace(/^#/, "");
  if (!app.input) return input ? null : { app, input: "" };
  return input && app.input.pattern.test(input) ? { app, input } : null;
}

// How a lookup with a typed thing is shown: "#general" for a Slack channel, "\"in:sent newer_than:14d\"" for a Gmail search.
export const showInput = (app, input) => (!input ? "" : app?.input?.mark === "" ? `"${input}"` : `${app?.input?.mark ?? "#"}${input}`);

// Finds one app by its id, or null. Only a real id from the list works ("__proto__" or a made-up name is just "not found").
export const findComposioApp = (id) => (typeof id === "string" ? COMPOSIO_APPS.find((app) => app.id === id) ?? null : null);
export const COMPOSIO_IDS = COMPOSIO_APPS.map((app) => app.id);
