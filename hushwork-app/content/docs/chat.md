# The chat: give it a whole job

The chat is the home page of Hushwork. You describe a job, and it does all the steps: it plans, reads your files and apps, does the work, checks it and hands you the result.

## The desk

The chat page has three parts.

- **Left: Agent, Channels and Bots.** The **Agent** channel is your proactive agent and opens first. Press **Brief me now** and it looks across all your connected apps, tells you what needs you, and prepares the work. Each answer ends with up to 3 next moves as buttons. Every other job gets its own **channel**. **Bots** are your own helpers (see below).
- **Middle:** the conversation.
- **Right: Needs you and Tasks.** **Needs you** shows a question or approval waiting in the chat, tasks that wait on you, and every step of your agents and workflows that waits for **Approve** on the Runs page. **Tasks** is the list the agent keeps for work that cannot finish at once. You can add your own, change a status or tick one off.

On a smaller screen, the buttons at the top of the chat open the left and right parts.

## Bots

A bot is Hushwork with your own instructions and only the tools you pick, like a small GPT. Press **+** next to **Bots**, give it a name, instructions and tools, and press **Make bot**. You can also ask the agent: "Make me a bot that writes release notes from my GitHub." A bot still asks before it changes or sends anything. Every bot can also plan, keep tasks and use playbooks.

Channels, tasks and bots are kept in this browser only.

## Making things in Hushwork

The chat can make things in your Hushwork account, each after you say yes on a card:

- **A workflow** from one sentence. Open it in the Builder, check the steps and press Run.
- **An agent** that repeats a job on a schedule.
- **A fact to remember** (Settings > Memory), which every AI step can use.
- **An invoice in Get Paid**, which then reminds the client. It only uses a client email address you typed in the chat.
- **A task** on your task list, and **a bot**.

## What you can ask

Whole jobs, not only questions. For example:

- "Reconcile the bank statement with my ledger, list what does not match, and save an Excel report."
- "Review this contract for us and write a Word memo with the risky clauses and what to ask for."
- "Tidy this folder into subfolders."
- "Look at my calendar and inbox and tell me what to prepare for tomorrow."

You see the plan, each step it takes, and the files it makes. Click a step to see exactly what it read or worked out. Press **Stop** at any time.

## Work in a folder

Press **Open folder** and pick a folder on your computer. Hushwork can then list, search, read, write, rename and move files in that folder, and nowhere else.

- It reads Word, Excel, PowerPoint, PDF, CSV, text and code. It makes Word, Excel, CSV and text files.
- It asks before every change. **Allow all changes in this chat** stops the questions until you close the page.
- A file it replaces is first copied to `.hushwork/backup` in your folder (the newest 30 copies are kept). A file it "deletes" goes to `.hushwork/trash`.
- It never reads hidden files, `.env` files or key files.

Folders work in Chrome and Edge on a computer, and in the Hushwork app for Windows. In other browsers you can attach files and download the results.

## The Windows app

**Get the Windows app** on the chat page downloads one small file, `Hushwork.exe`. Open it and sign in. You can also drag a folder onto the file to start in that folder. Windows may say the publisher is unknown, because the file is not signed yet: press **More info**, then **Run anyway**, only if you downloaded it from hushwork.in. To connect an app like Gmail, it opens your normal browser. The app also has [Pilot](/docs/pilot), which uses your screen for you (Ctrl+Alt+H).

## Playbooks

A playbook is how an expert does a job, step by step, with the checks they never skip. There are 50, in 20 kinds of work: finance, legal, software, engineering, data, sales, marketing, hiring, operations, support, research, product, admin, procurement, IT, education, healthcare admin, property, nonprofit and strategy. Hushwork picks the right one by itself. Press **Playbooks** to choose one.

You can teach it your own way: put a `.md` file with your steps in `.hushwork/skills` inside your folder.

## Apps

The chat can read your connected apps by itself. Sending or creating something shows you a card with the exact words first, and nothing happens until you press **Approve**. It writes emails only to you, or to an address you typed in the chat.

## Numbers

AI models are bad at adding up in their head. So Hushwork does maths with real code, and checks that each number it writes came from your files, from that code or from you. If it cannot trace a number, the card tells you which one to check.

> **Note:** Hushwork can still be wrong. Read legal, tax and money work before you use it, and ask a professional when it matters.

## Limits

- 250 steps a day for each person. A job uses about 5 to 15 steps.
- The free AI plan behind Hushwork is shared and small. When it is used up for a moment, the chat waits and goes on by itself.
- One job pauses after 24 steps. Press **Continue**.
- It cannot read scans and photos, and it cannot make PDF or PowerPoint files.
- Chats are kept in your browser only. They do not follow you to another computer.

## Jobs on websites

When a job happens on a website Hushwork has no connection for, the chat can hand it to **Hushwork for Chrome**, which works in a new tab of your own Chrome and asks you in the chat before any step that sends, buys, posts or deletes. See [Hushwork for Chrome](/docs/chrome).
