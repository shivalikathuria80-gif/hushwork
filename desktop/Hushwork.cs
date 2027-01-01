// Hushwork for Windows: one small window around https://hushwork.in/app, so the chat can work in a folder like any desktop program. It uses WebView2 (the Edge
// engine Windows already has), so the file is about 1 MB. It adds three things a browser tab does not have: its own window, folder permission that is not asked
// again and again, and opening with a folder (drag a folder onto Hushwork.exe). It never runs commands.
// Ctrl+Alt+H (or the tray icon, or the Pilot button in the app) opens Hushwork Pilot (Pilot.cs): a small bar at the top of the screen that looks at the screen and uses the mouse and keyboard
// for the person, one step at a time, with its own visible cursor. Only the Pilot page (hushwork.in/pilot) can ask for that, and only while the
// bar is open; moving the mouse or pressing Esc twice stops it.
// Built with the C# compiler inside Windows (C# 5, so no newer syntax): see build.ps1.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Hushwork")]
[assembly: AssemblyProduct("Hushwork")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Program
{
    public static CoreWebView2Environment Web; // shared by the main window and Pilot, so both use the same sign-in
    public static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Hushwork");

    [STAThread]
    static void Main(string[] args)
    {
        // The two WebView2 libraries travel inside this .exe.
        AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs wanted)
        {
            byte[] bytes = Resource(new AssemblyName(wanted.Name).Name + ".dll");
            return bytes == null ? null : Assembly.Load(bytes);
        };
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        // One Hushwork at a time (it lives by the clock, so opening it again just brings the window forward). A developer's --url copy is separate.
        bool developer = Array.Exists(args, delegate(string arg) { return arg.StartsWith("--url="); });
        bool first = true;
        Mutex one = developer ? null : new Mutex(true, "Local\\Hushwork.Desktop", out first);
        if (!first)
        {
            if (!Array.Exists(args, delegate(string arg) { return arg == "--tray"; })) Native.PostMessage(Native.HWND_BROADCAST, Window.ShowMessage, IntPtr.Zero, IntPtr.Zero);
            return;
        }
        Start(args);
        GC.KeepAlive(one);
    }

    [MethodImpl(MethodImplOptions.NoInlining)] // so the libraries are looked for only after AssemblyResolve is set
    static void Start(string[] args) { Application.Run(new Window(args)); }

    public static byte[] Resource(string name)
    {
        using (Stream from = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        {
            if (from == null) return null;
            MemoryStream to = new MemoryStream();
            from.CopyTo(to);
            return to.ToArray();
        }
    }
}

class Window : Form
{
    readonly WebView2 view = new WebView2();
    Uri site = new Uri("https://hushwork.in/app");
    string folder;
    bool startHidden, opened, quitting, toldTray;
    static Task<CoreWebView2Environment> web;
    public static readonly int ShowMessage = Native.RegisterWindowMessage("Hushwork.ShowWindow");
    const string RunKey = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const string OwnKey = "Software\\Hushwork";

    public Window(string[] args)
    {
        foreach (string arg in args)
        {
            Uri other;
            if (arg.StartsWith("--url=") && Uri.TryCreate(arg.Substring(6), UriKind.Absolute, out other) && other.Scheme == "http" && other.Host == "localhost") site = other; // for developers: this computer only
            else if (arg == "--tray") startHidden = true; // started with Windows: wait by the clock, window hidden
            else if (Directory.Exists(arg)) folder = Path.GetFullPath(arg);
        }
        Text = "Hushwork";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(18, 16, 24);
        Rectangle screen = Screen.PrimaryScreen.WorkingArea;
        ClientSize = new Size(Math.Min(1240, screen.Width - 80), Math.Min(860, screen.Height - 80));
        MinimumSize = new Size(420, 520);
        StartPosition = FormStartPosition.CenterScreen;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Load += delegate { Open(); };
    }

    // The browser engine both the window and Pilot use (same sign-in). Made once; Pilot can use it while the window is still hidden.
    static Task<CoreWebView2Environment> WebEngine()
    {
        if (web == null || web.IsFaulted) web = MakeWebEngine();
        return web;
    }

    static async Task<CoreWebView2Environment> MakeWebEngine()
    {
        string loader = Path.Combine(Program.Home, "WebView2Loader.dll");
        Directory.CreateDirectory(Program.Home);
        byte[] wanted = Program.Resource("WebView2Loader.dll");
        try { File.WriteAllBytes(loader, wanted); } catch (IOException) { } // another Hushwork window is using it: it is the same file
        CoreWebView2Environment.SetLoaderDllFolderPath(Program.Home);
        CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Home, "WebView"));
        Program.Web = environment;
        return environment;
    }

    // Started with Windows: no window, only the icon by the clock and Pilot's shortcut. The window loads the first time it is shown.
    protected override void SetVisibleCore(bool value)
    {
        if (startHidden)
        {
            startHidden = false;
            if (!IsHandleCreated) CreateHandle();
            base.SetVisibleCore(false);
            WarmUp();
            return;
        }
        base.SetVisibleCore(value);
    }

    async void WarmUp()
    {
        try { await WebEngine(); } catch (Exception) { } // tried again when the window or Pilot opens
    }

    void ShowWindow()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    async void Open()
    {
        if (opened) return;
        opened = true;
        try
        {
            CoreWebView2Environment environment = await WebEngine();
            await view.EnsureCoreWebView2Async(environment);
        }
        catch (Exception problem)
        {
            if (!IsDisposed)
            {
                bool missing = problem is WebView2RuntimeNotFoundException;
                MessageBox.Show(this, missing ? "Hushwork needs Microsoft Edge WebView2, which is missing on this computer. Press OK to get it from Microsoft, then open Hushwork again." : "Hushwork could not start: " + problem.Message, "Hushwork");
                if (missing) Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
                quitting = true;
                Close();
            }
            return;
        }
        CoreWebView2 page = view.CoreWebView2;
        page.Settings.AreDevToolsEnabled = site.Host == "localhost";
        page.Settings.IsStatusBarEnabled = false;
        page.Settings.IsPasswordAutosaveEnabled = false;
        page.DocumentTitleChanged += delegate { Text = string.IsNullOrEmpty(page.DocumentTitle) ? "Hushwork" : page.DocumentTitle; };
        page.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs go)
        {
            if (!Ours(go.Uri)) { go.Cancel = true; InBrowser(go.Uri); return; }
            // Google and others refuse to sign people in inside an app window, so apps are connected in the normal browser.
            string path = new Uri(go.Uri).AbsolutePath;
            if (path.StartsWith("/api/connect/") || path.StartsWith("/api/composio/")) { go.Cancel = true; InBrowser(new Uri(site, "/app/connections").AbsoluteUri); }
        };
        page.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs open)
        {
            open.Handled = true;
            if (Ours(open.Uri)) page.Navigate(open.Uri); else InBrowser(open.Uri);
        };
        page.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs ask)
        {
            // Files: only for our own pages, and only in a folder the person picked in the Windows folder window (or dropped here). Everything else keeps its usual question.
            if (!Ours(ask.Uri)) ask.State = CoreWebView2PermissionState.Deny;
            else if (ask.PermissionKind == CoreWebView2PermissionKind.FileReadWrite) ask.State = CoreWebView2PermissionState.Allow;
        };
        page.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs said)
        {
            if (Ours(said.Source) && said.WebMessageAsJson == "\"hushwork:pilot\"") { TogglePilot(); return; }
            // The app's Pilot button asks whether this version has Pilot, and which shortcut it got ("" when another program holds them all).
            if (Ours(said.Source) && said.WebMessageAsJson == "\"hushwork:pilot-key\"") { page.PostWebMessageAsJson("{\"hushwork\":\"pilot\",\"key\":\"" + (PilotKeyName ?? "") + "\"}"); return; }
            if (folder == null || !Ours(said.Source) || said.WebMessageAsJson != "\"hushwork:ready\"") return;
            CoreWebView2FileSystemHandle handle = page.Environment.CreateWebFileSystemDirectoryHandle(folder, CoreWebView2FileSystemHandlePermission.ReadWrite);
            page.PostWebMessageAsJson("{\"hushwork\":\"folder\"}", new List<object> { handle });
            folder = null; // handed over once
        };
        page.Navigate(site.AbsoluteUri);
    }

    PilotBar pilot;
    const int PilotHotkey = 7;
    public static string PilotKeyName; // the shortcut that worked, or null
    NotifyIcon tray;

    // Shortcuts to try, in order. Ctrl+Alt+Space is NOT one of them: the Claude app uses it. Alt+Space and Ctrl+Space belong to Windows and typing.
    static readonly object[][] PilotKeys = {
        new object[] { "Ctrl+Alt+H", Native.MOD_CONTROL | Native.MOD_ALT, Keys.H },
        new object[] { "Ctrl+Shift+Alt+H", Native.MOD_CONTROL | Native.MOD_SHIFT | Native.MOD_ALT, Keys.H },
        new object[] { "Ctrl+Alt+P", Native.MOD_CONTROL | Native.MOD_ALT, Keys.P },
    };

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        KeepStartWithWindows();
        foreach (object[] key in PilotKeys)
        {
            if (Native.RegisterHotKey(Handle, PilotHotkey, (uint)key[1] | Native.MOD_NOREPEAT, (uint)(Keys)key[2])) { PilotKeyName = (string)key[0]; break; }
        }
        // The Hushwork icon by the clock: always a way to open Pilot, even when every shortcut is taken.
        tray = new NotifyIcon();
        tray.Icon = Icon;
        tray.Text = PilotKeyName == null ? "Hushwork" : "Hushwork (Pilot: " + PilotKeyName + ")";
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("Open Pilot" + (PilotKeyName == null ? "" : "   " + PilotKeyName), null, delegate { TogglePilot(); });
        menu.Items.Add("Show Hushwork", null, delegate { ShowWindow(); });
        ToolStripMenuItem withWindows = new ToolStripMenuItem("Start with Windows");
        withWindows.Checked = StartsWithWindows();
        withWindows.Click += delegate { SetStartWithWindows(!withWindows.Checked); withWindows.Checked = StartsWithWindows(); };
        menu.Items.Add(withWindows);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Quit Hushwork", null, delegate { quitting = true; Close(); });
        tray.ContextMenuStrip = menu;
        tray.MouseClick += delegate(object sender, MouseEventArgs click) { if (click.Button == MouseButtons.Left) TogglePilot(); };
        tray.MouseDoubleClick += delegate(object sender, MouseEventArgs click) { if (click.Button == MouseButtons.Left) ShowWindow(); };
        tray.Visible = true;
        tray.BalloonTipTitle = "Hushwork Pilot";
        tray.BalloonTipText = PilotKeyName == null
            ? "Another program uses Pilot's shortcuts. Click this Hushwork icon to open Pilot."
            : "Press " + PilotKeyName + " to open Pilot, or click this Hushwork icon.";
        tray.ShowBalloonTip(6000);
    }

    // Closing the window keeps Hushwork by the clock, so Pilot's shortcut still works. "Quit Hushwork" in the icon's menu really quits.
    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!quitting && e.CloseReason == CloseReason.UserClosing && tray != null)
        {
            e.Cancel = true;
            Hide();
            if (!toldTray)
            {
                toldTray = true;
                tray.BalloonTipTitle = "Hushwork is still here";
                tray.BalloonTipText = (PilotKeyName == null ? "Click this icon to open Pilot." : "Press " + PilotKeyName + " for Pilot any time.") + " To quit, right-click this icon.";
                tray.ShowBalloonTip(5000);
            }
            return;
        }
        base.OnFormClosing(e);
    }

    // Start with Windows: on unless the person turned it off (remembered under HKCU\Software\Hushwork). Starts hidden, by the clock.
    static bool StartsWithWindows()
    {
        using (RegistryKey run = Registry.CurrentUser.OpenSubKey(RunKey)) return run != null && run.GetValue("Hushwork") != null;
    }

    static void SetStartWithWindows(bool on)
    {
        using (RegistryKey own = Registry.CurrentUser.CreateSubKey(OwnKey)) own.SetValue("StartWithWindows", on ? 1 : 0, RegistryValueKind.DWord);
        using (RegistryKey run = Registry.CurrentUser.CreateSubKey(RunKey))
        {
            if (on) run.SetValue("Hushwork", "\"" + Application.ExecutablePath + "\" --tray");
            else if (run.GetValue("Hushwork") != null) run.DeleteValue("Hushwork");
        }
    }

    // First start: turn it on. Later starts: keep the saved choice, and point it at wherever this copy of Hushwork now is.
    static void KeepStartWithWindows()
    {
        try
        {
            object chosen;
            using (RegistryKey own = Registry.CurrentUser.OpenSubKey(OwnKey)) chosen = own == null ? null : own.GetValue("StartWithWindows");
            SetStartWithWindows(chosen == null || !(chosen is int) || (int)chosen != 0);
        }
        catch (Exception) { } // a locked-down computer: Hushwork still works, it just will not start by itself
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        Native.UnregisterHotKey(Handle, PilotHotkey);
        if (tray != null) { tray.Visible = false; tray.Dispose(); }
        if (pilot != null && !pilot.IsDisposed) pilot.Close();
        base.OnFormClosed(e);
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == Native.WM_HOTKEY && m.WParam.ToInt32() == PilotHotkey) { TogglePilot(); return; }
        if (m.Msg == ShowMessage && ShowMessage != 0) { ShowWindow(); return; } // Hushwork was opened again
        base.WndProc(ref m);
    }

    async void TogglePilot()
    {
        if (Program.Web == null)
        {
            try { await WebEngine(); } catch (Exception) { return; } // still starting, or the engine is missing (the window says so)
        }
        if (pilot == null || pilot.IsDisposed) pilot = new PilotBar(new Uri(site, "/pilot"));
        pilot.Toggle();
    }

    bool Ours(string address)
    {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && uri.GetLeftPart(UriPartial.Authority) == site.GetLeftPart(UriPartial.Authority);
    }

    static void InBrowser(string address)
    {
        Uri uri;
        if (Uri.TryCreate(address, UriKind.Absolute, out uri) && (uri.Scheme == "https" || uri.Scheme == "http" || uri.Scheme == "mailto")) Process.Start(uri.AbsoluteUri); // never file: or a program
    }
}
