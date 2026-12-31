# Hushwork for Chrome

The Chrome extension that lets the Hushwork agent work in the person's own Chrome: read pages, click, type, choose from lists, scroll and move between tabs. Help page for people: `hushwork-app/content/docs/chrome.md` (docs.hushwork.in/chrome).

## How it fits together

| File | What it does |
| --- | --- |
| `worker.js` | The runner (service worker). One task at a time: read the tab, ask Hushwork for ONE step, check it, wait for a yes if needed, do it, repeat. Holds the state every screen shows. |
| `page.js` | Put into a page only while a task runs, only on sites the person allowed. Reads the page as text (numbered elements + visible words), does a step, shows the purple edge and the Stop bar, and pauses the task when the person clicks or types in the tab. |
| `safety.js` | The last check on the real element before a step runs (send, buy, post, submit, delete wait for a yes; secrets are never typed). |
| `panel.html/.css/.js` | The side panel: task box, steps, approval cards, result, settings (allowed sites, Hushwork address, optional API token). |
| `hushwork-app/app/api/browser/route.js` + `lib/ai/browser.js` | The server step: who is asking, limits (bucket `browser`, 30 a minute, 800 a day), the AI call (text model through `lib/ai/target.js`), and the same safety check. |
| `hushwork-app/lib/chat/chrome.js` | The chat's `use_chrome` tool: hands a job to the extension (through `externally_connectable`) and turns each risky step into a chat approval card. |

Sign-in: the extension may reach `https://hushwork.in`, so the person's Hushwork cookies go with its requests. Without them, an API token (`hw_...`, Settings > Chatbot plugin) pasted in the panel's Settings works too.

Permissions, kept small: `sidePanel`, `scripting`, `storage`, the Hushwork site, and websites only as optional permissions, asked one site at a time (or "all sites" if the person chooses). No `tabs`, `history`, `cookies`, `debugger` or `<all_urls>` at install.

## Load it (development, or until it is in the Web Store)

chrome://extensions > Developer mode on > Load unpacked > choose this folder. The `key` in `manifest.json` keeps the id at `okochdmlkafnfknenkicklipnjopafnh`, which is the id the Hushwork chat looks for (`lib/chat/chrome.js`). To use a local Hushwork (`npm run dev`, port 3100), set the address to `http://localhost:3100` in the panel's Settings.

## Publish to the Chrome Web Store (owner's account)

1. Make a Chrome Web Store developer account (one-time US$5 fee) at https://chrome.google.com/webstore/devconsole.
2. Remove the `"key"` line from `manifest.json` in a copy of this folder, zip the folder's contents, and upload the zip as a new item.
3. Listing: name, the description from `manifest.json`, the 128 px icon, at least one 1280x800 screenshot, privacy policy https://hushwork.in/privacy. Single purpose: "Lets the user's Hushwork assistant carry out tasks they ask for on web pages, with their approval for every consequential step." Explain each permission (sidePanel: the task panel; scripting: read and act on the page the user is working on; storage: settings; host permissions: only sites the user allows, asked at run time). Data: website content is sent to Hushwork's AI service for the task and not kept.
4. When the store gives the item its own id, add it on Vercel as `NEXT_PUBLIC_CHROME_EXTENSION_IDS=<id>` and redeploy, so the chat can reach the published extension too.

## Download zip for the web app

The **Computer use** page (/app/computer) offers `hushwork-app/public/download/hushwork-chrome.zip`. After changing this folder, rebuild it from the repository root:

```
rm -rf /tmp/hw-zip && mkdir -p /tmp/hw-zip/hushwork-chrome && cp -r chrome-extension/* /tmp/hw-zip/hushwork-chrome/ && (cd /tmp/hw-zip && zip -qr - hushwork-chrome) > hushwork-app/public/download/hushwork-chrome.zip
```
