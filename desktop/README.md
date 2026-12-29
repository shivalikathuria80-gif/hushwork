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

It contains Microsoft's WebView2 libraries; their licence is inside the .exe as `WebView2-LICENSE.txt`.
