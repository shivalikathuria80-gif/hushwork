# Google (Calendar, Sheets)

Press Connect Google once to let Hushwork read your calendar and add rows to a sheet you name. Your inbox and Drive file names are read through your Composio sign-ins instead (see below).

**Coming soon.** Google is still reviewing Hushwork, so this connection is switched off for now and the Connections page shows "Coming soon". Sending email and making Docs, Sheets, Slides and Calendar events work now through Composio: see [Google Workspace through Composio](/docs/connect-google-workspace). The rest of this page describes how it will work.

## What happens when you connect

On the **Connections** page, find the box called **Google (Calendar and Sheets)** and press **Connect Google**. Google shows you two permissions. You press **Allow**. Hushwork then keeps the permission Google gives it, scrambled (encrypted), until you press **Disconnect**.

## Exactly what is read

- **Calendar:** the next events in the coming 7 days, up to 10. Hushwork gets the start time and title. It cannot add, change or delete events.
- **Sheets:** nothing is read. See the next part.

Connect Google does not ask for Gmail or Drive at all.

## Your inbox and Drive files

A step that looks at your inbox, the Hushwork Agent and "When an email arrives" read your mail through **Gmail (send)**, which you connect under Composio on the Connections page. A step that looks at your files reads them through **Google Drive (folders)**, also under Composio. Both are read-only lookups:

- **Inbox:** the latest 10 messages. Hushwork keeps only who sent it, the subject and the time. It does not keep the text of an email.
- **Drive:** the name, kind (Doc, Sheet, PDF and so on) and time of the 10 files you changed most recently. It never opens a file.

## What it can write

Only one thing: an **Add a row** step puts one new row at the bottom of a Google Sheet whose web address you wrote in the step. Hushwork's code sends one request, "add a row", and nothing else. You read the exact boxes on the approval card and press **Approve and add the row**. Each box is written as plain text, so something like `=1+1` is never run as a formula. A row can have up to 20 boxes of up to 100 characters each.

> **Note:** Google's own permission screen says "spreadsheets". That is the narrowest permission Google offers for writing into an existing sheet, and it is wider than what Hushwork does. Hushwork's code only ever sends "add a row".

## The Gmail text opt-in

By default the AI sees only senders, subjects and times. In an **Ask the AI** step you can pick **My Gmail inbox, with the text of each email**. Then Hushwork also passes on Gmail's short preview of your 5 newest emails (their opening words, up to 300 characters each), read through your Composio Gmail sign-in. That text is sent to Groq, the company that runs the AI, together with your request. The email text is not kept. Only the AI's answer is saved in your runs.

Nothing reads email text unless a step you wrote asks for it. In Manual mode you also press Approve on that step first.

## What it can never do

- Send, change or delete an email through Connect Google.
- Open, change or delete a Drive file.
- Add, change or delete a calendar event. (Adding events goes through a different connection. See [Google Workspace through Composio](/docs/connect-google-workspace).)
- Read or change other cells in your sheets.

## Google's review and the warning screen

Until Google has reviewed Hushwork, only people the owner added as test users can connect Google. Google may also show "Google hasn't verified this app". If you are a test user, press **Advanced**, then **Go to Hushwork**. While the app is in Testing, Google asks you to connect again every 7 days.

If you want to use Hushwork without that, you can skip Connect Google and use only the apps that go through Composio.

## If you connected before December 2026

Your old Google permission also covered Gmail and Drive. Hushwork no longer uses that part. To remove it, press **Disconnect** under Google, then **Connect Google** again.

## Related pages

- [Connections overview](/docs/connections)
- [Privacy and what the AI sees](/docs/privacy)
- [Troubleshooting and FAQ](/docs/troubleshooting)
