# Hushwork for Windows

`Hushwork.exe` is one window around https://hushwork.in/app, so the chat can work in a folder like a normal program. It uses Microsoft's WebView2, which Windows 10 and 11 already have.

Build it (nothing to install):

```powershell
powershell -ExecutionPolicy Bypass -File desktop\build.ps1
```

The file goes to `hushwork-app/public/download/Hushwork.exe`. Because it only shows the site, a new version of the site needs no new .exe.

- Start in a folder: drag the folder onto `Hushwork.exe`.
- Try it with the app on your own computer: `Hushwork.exe --url=http://localhost:3100/app`
- Its data (sign-in, chats) is in `%LOCALAPPDATA%\Hushwork`.
- It is not signed. Windows SmartScreen warns until a code-signing certificate is bought and used.

## Hushwork Pilot (Ctrl+Alt+H)

Press **Ctrl+Alt+H** anywhere while the app is open, click the Hushwork icon by the clock, or press **Pilot** in the app's sidebar. If another program has Ctrl+Alt+H, the app tries Ctrl+Shift+Alt+H, then Ctrl+Alt+P, and the tray note says which one it got. (Not Ctrl+Alt+Space: the Claude app uses it.) A small bar opens at the top of the screen (the page `hushwork.in/pilot`). Type a task, choose **Do it** or **Show me**, and press Go.

- Each step: the app takes a picture of the main screen (`Pilot.cs`), the page sends it with the task to `/api/pilot`, the AI (OpenRouter, a model that can see pictures, `lib/ai/pilot.js`) answers with ONE action, and the app does it: the mouse glides there with a purple ring and a short note, then clicks, types, presses keys or scrolls.
- **Show me** never clicks: it circles the next thing to use and says what to do; you do it and press "I did it, next".
- **Stops:** the Stop button, Esc twice, or moving the mouse yourself. Sending, deleting, paying, posting and the like always wait for "Allow this step". Pilot never types passwords or card numbers.
- Pilot's bar and cursor are left out of the screenshots (Windows 10 2004 or newer). Only the main screen is used for now.
- Needs `AI_PROVIDER=openrouter` and `OPENROUTER_API_KEY` on the server. `PILOT_MODELS` (comma list) changes the models.

It contains Microsoft's WebView2 libraries; their licence is inside the .exe as `WebView2-LICENSE.txt`.
