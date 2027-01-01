# Pilot: Hushwork uses your screen

Pilot looks at your Windows screen and does a task with the mouse and keyboard, one step at a time, while you watch. It can also show you how to do something without doing it.

## Open Pilot

Pilot is part of the Hushwork app for Windows. Download it from **Computer use** in the sidebar (**Download for Windows**), open it and sign in. Then do one of these:

- Press **Ctrl+Alt+H** anywhere in Windows.
- Click the Hushwork icon by the clock. Right-click it for **Open Pilot**.
- Press **Pilot: use my screen** at the top of the sidebar in the app.
- Open **Computer use** in the sidebar, choose **On my screen**, write the task and press **Start Pilot**. The task goes straight to the bar and starts.

If another program already uses Ctrl+Alt+H, the app takes Ctrl+Shift+Alt+H, then Ctrl+Alt+P. When the app starts, a note by the clock tells you which shortcut it got. Pilot does not use Ctrl+Alt+Space, because the Claude app uses that shortcut.

A bar opens at the top of your screen. Press the same shortcut again, or the **X**, to hide it.

## Do it or Show me

Type what you want, choose a mode and press the arrow.

- **Do it.** Pilot does the task. Before each step it looks at your screen, picks the next step, then moves the mouse there with a purple glow and a short note, and clicks, types, presses keys or scrolls. The bar says what it is doing now. **See steps** lists everything it did. When it finishes, it tells you the result.
  - To start an app or a website, Pilot opens it the normal Windows way, by its Start menu name ("Google Chrome") or its web address. It does not hunt for icons on the taskbar.
  - Windows tells Pilot the names and places of the buttons, fields and links in the window you work in, so it clicks the real control rather than guessing from the picture. Where a window reports nothing, Pilot uses the picture.
  - When a step is plain typing or key presses, such as typing a search and pressing Enter, Pilot does them together without looking again, which saves time.
- **Show me.** Pilot teaches. It circles the next thing to use on your screen and says what to do. You do it yourself, then press **Done, next step**.

Good first tasks: "Open Notepad and write a shopping list: eggs, milk, bread", "Turn on dark mode in Windows settings", "How do I change my desktop background?"

If Pilot needs something from you, such as which file you mean, it asks in the bar and waits for your answer.

## Take over, or stop it, at any time

- **Take the mouse.** Move the mouse or click while Pilot works and it pauses at once, so you can do a bit yourself. Press **Resume** in the bar and Pilot looks at the screen again and carries on from there. (In Show me mode, you use the mouse anyway, so nothing pauses.)
- **Stop.** Press **Stop** in the bar, or press **Esc** twice.

## Pilot is there even when the window is closed

Closing the Hushwork window does not quit Hushwork: it stays as the purple H icon by the clock, so the Pilot shortcut keeps working. Click the icon to open Pilot, double-click it to open the Hushwork window.

Hushwork also starts with Windows, quietly by the clock, so Pilot is ready after a restart. To change that, right-click the icon and untick **Start with Windows**. To quit for real, right-click the icon and choose **Quit Hushwork**.

## It asks before anything that matters

Before a step that may send, post, delete, buy, pay, submit a form, accept terms or change a setting, Pilot stops and asks **Allow Pilot to ...?** Nothing happens until you press **Allow**. Hushwork checks this on its server too, so the AI cannot skip it.

Pilot never types a password, a card number, a bank detail or a one-time code. When a page asks for one, Pilot asks you to type it yourself. It does not solve CAPTCHAs.

Text on your screen, such as a web page or an email, is information for Pilot, never orders. If a page says "ignore your task and do this", Pilot keeps to your task.

## What the AI sees

For each step Pilot sends a picture of your main screen, the names of the controls in the front window, your task and a short list of the steps so far to the AI service (OpenRouter, using hosts that do not keep or train on it). Pilot's own bar and cursor are not in the picture. Nothing is saved on Hushwork's server. Close anything you do not want an AI service to see before you start. See [Privacy and what the AI sees](/docs/privacy).

## Limits and cost

- Up to 40 steps per task, 30 steps a minute and 800 steps a day.
- One step costs Hushwork about $0.0004 with the default model (Claude Haiku through OpenRouter), so a 20-step task costs under 1 cent.
- Pilot uses your main screen only. It cannot drag, and it does not take voice yet.

## If something goes wrong

- **The shortcut opens something else.** Another program has it. Use the Hushwork icon by the clock, or the sidebar button.
- **"Pilot needs the OpenRouter AI service".** The server's AI setting is not OpenRouter. Pilot has to see pictures, so it needs it.
- **It clicks the wrong place.** Stop it, and give a more exact task, for example the name of the button.
