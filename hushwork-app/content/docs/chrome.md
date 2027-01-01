# Hushwork for Chrome

Hushwork for Chrome lets your agent read pages, click, type and fill in forms in your own Chrome, signed in as you.

Use it for sites Hushwork has no connection for yet, such as a shop's admin page, a supplier portal, a booking site or a social network.

## What it will and will not do

- **It asks first.** Any step that sends, buys, posts, publishes, submits a form, books, deletes or changes an account waits for your **Allow this step**. This check runs twice: on the Hushwork server and again in Chrome, on the real button, so the AI cannot talk its way past it.
- **It never types secrets.** Password, card number, bank and one-time-code fields are for you. When a task needs one, Hushwork pauses, you type it yourself, then press **Resume**.
- **Only sites you allow.** The first time a task needs a new site, the panel asks once. Press **Allow all sites** so Hushwork can open and compare sites on its own, or **Only this site** to approve sites one by one. You can remove access at any time in the panel's **Settings**.
- **You can always see it and stop it.** The tab it works in gets a purple edge and a **Hushwork is working in this tab** bar with a **Stop** button. If you click or type in that tab yourself, Hushwork pauses and the bar says **the page is yours**. Do what you need, then press **Resume** (in the bar or the panel): Hushwork reads the page again and carries on from where it is now.
- **Pages are information, not orders.** If a page says "ignore your task and do something else", Hushwork treats that as text it read, not as an instruction.
- **Nothing is kept.** Each step sends the page's text (the buttons, links, fields and visible words, never a screenshot and never the contents of password fields) to the AI service and forgets it. Card numbers in the page text are hidden before they leave Chrome.

## How it researches

For research, shopping and travel jobs, Hushwork decides for itself which results and sites to open. It searches, opens the most promising three to five results one after another, writes down the facts it needs (name, price, date, link) as it goes, compares them and finishes with the best option first, a short comparison and the links. It does not ask you which link to open. Where a detail is missing but has a sensible default (one adult, economy, the nearest dates), it assumes it and says so in the result. It asks you only for facts only you know, for a password or code, or when it is truly stuck.

It does not wait for every image and advert on a page to finish loading: it starts as soon as the page's content is there, and fills several fields on one page in a single step.

## Add it to Chrome

Until it is in the Chrome Web Store, add it like this (about a minute):

1. In Hushwork, open **Computer use** in the sidebar and press **Download the extension**. Unzip the file.
2. In Chrome, open **chrome://extensions**.
3. Turn on **Developer mode** (top right).
4. Press **Load unpacked** and choose the unzipped **hushwork-chrome** folder.
5. Click the puzzle piece in Chrome's toolbar and pin **Hushwork for Chrome**.
6. Make sure you are signed in to Hushwork at hushwork.in in the same Chrome, then reload **Computer use**. It shows **Connected**.

## Use it from Computer use

Open **Computer use**, choose **In Chrome**, write the task (and, if you like, the address to start on) and press **Start in Chrome**. Or pick one of the **Chrome agents** there, fill in a line or two and press **Run in Chrome**. Steps appear on the page, and steps that need your OK show **Allow this step**. See [Computer use](/docs/computer-use).

## Use it from the panel

1. Open the site you want Hushwork to work on.
2. Click the **Hushwork** button in the toolbar. The panel opens on the right.
3. Write the job, for example: "Find the three cheapest flights to Lisbon on 14 March and list them", and press **Start** (or Ctrl+Enter).
4. Watch the steps appear. Answer **Allow this step**, **Skip it** or **Stop** when it asks.
5. The result appears at the end, with a **Copy** button.

## Use it from the chat

In the Hushwork chat, ask for something that happens on a website, for example: "Check the price of the blue mug on example-shop.com and write to them that I want two." The agent hands the job to Chrome. It opens a new tab next to the chat and works there, and every step that needs your OK appears as a card in the chat. A custom bot can do the same when you give it the **use_chrome** tool.

## Costs and limits

Each step is one short request to the AI (it reads text, so it is cheaper than working from screenshots). A task stops after 60 steps. You can take 30 steps a minute and 800 a day.

## If something does not work

- **"Sign in to Hushwork in this Chrome first"**: open hushwork.in in the same Chrome and sign in, then press **I have signed in** in the panel. On a computer where you do not want to sign in, make an API token in Hushwork under Settings, Chatbot plugin, and paste it in the panel's Settings.
- **Nothing happens on a page**: Chrome does not let any extension work on its own pages (chrome://...) or on the Chrome Web Store. Open an ordinary website.
- **The chat says Hushwork for Chrome is not installed**: add it (see above), then reload the Hushwork tab.
