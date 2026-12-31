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
using System.Windows.Forms;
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
        Start(args);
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

    public Window(string[] args)
    {
        foreach (string arg in args)
        {
            Uri other;
            if (arg.StartsWith("--url=") && Uri.TryCreate(arg.Substring(6), UriKind.Absolute, out other) && other.Scheme == "http" && other.Host == "localhost") site = other; // for developers: this computer only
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

    async void Open()
    {
        try
        {
            string loader = Path.Combine(Program.Home, "WebView2Loader.dll");
            Directory.CreateDirectory(Program.Home);
            byte[] wanted = Program.Resource("WebView2Loader.dll");
            try { File.WriteAllBytes(loader, wanted); } catch (IOException) { } // another Hushwork window is using it: it is the same file
            CoreWebView2Environment.SetLoaderDllFolderPath(Program.Home);
            CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Home, "WebView"));
            await view.EnsureCoreWebView2Async(environment);
            Program.Web = environment;
        }
        catch (Exception problem)
        {
            if (!IsDisposed)
            {
                bool missing = problem is WebView2RuntimeNotFoundException;
                MessageBox.Show(this, missing ? "Hushwork needs Microsoft Edge WebView2, which is missing on this computer. Press OK to get it from Microsoft, then open Hushwork again." : "Hushwork could not start: " + problem.Message, "Hushwork");
                if (missing) Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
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
        menu.Items.Add("Show Hushwork", null, delegate { WindowState = FormWindowState.Normal; Show(); Activate(); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Quit", null, delegate { Close(); });
        tray.ContextMenuStrip = menu;
        tray.MouseClick += delegate(object sender, MouseEventArgs click) { if (click.Button == MouseButtons.Left) TogglePilot(); };
        tray.Visible = true;
        tray.BalloonTipTitle = "Hushwork Pilot";
        tray.BalloonTipText = PilotKeyName == null
            ? "Another program uses Pilot's shortcuts. Click this Hushwork icon to open Pilot."
            : "Press " + PilotKeyName + " to open Pilot, or click this Hushwork icon.";
        tray.ShowBalloonTip(6000);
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
        base.WndProc(ref m);
    }

    void TogglePilot()
    {
        if (Program.Web == null) return; // still starting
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
