// Hushwork Pilot, the Windows side. The page (hushwork.in/pilot, components/pilot/Pilot.js) decides each step with the AI; this file only does
// what one step says: take a picture of the screen, glide the mouse and click, type, press keys, scroll, or point at something to teach.
//
// What keeps it safe:
//   - Only the Pilot page of the Hushwork site, shown in Pilot's own bar, can ask for any of this (Ours() below). Nothing runs when the bar is closed.
//   - Moving the mouse yourself, clicking, or pressing Esc twice stops it at once (low-level hooks that ignore Pilot's own synthetic input).
//   - Pilot's bar and cursor are left out of the screenshots, so the AI never sees, or clicks, its own controls.
//   - It reads no files and starts nothing but apps from the Start menu, web addresses and Windows settings pages (PilotApps in PilotSight.cs),
//     and only while a task runs. It reads the names of on-screen controls (PilotSight) so the AI can click the right one.
// C# 5, built by build.ps1 together with Hushwork.cs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class PilotBar : Form
{
    readonly WebView2 view = new WebView2();
    readonly Uri page;
    readonly PilotCursor cursor = new PilotCursor();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly float scale;
    bool started, hiddenFromShots;
    IntPtr target = IntPtr.Zero; // the window Pilot works in: the one in front before the bar opened, then the one it last clicked
    static readonly Color Ink = Color.FromArgb(28, 25, 38);

    public PilotBar(Uri page)
    {
        this.page = page;
        json.MaxJsonLength = 16 * 1024 * 1024;
        using (Graphics g = CreateGraphics()) scale = g.DpiX / 96f;
        Text = "Hushwork Pilot";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Ink;
        Rectangle screen = Screen.PrimaryScreen.WorkingArea;
        int width = Math.Min(Px(660), screen.Width - Px(24));
        Bounds = new Rectangle(screen.Left + (screen.Width - width) / 2, screen.Top + Px(14), width, Px(60));
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = Ink;
        Controls.Add(view);
        Watch.Stopped += delegate(string why) { if (!IsDisposed) BeginInvoke((Action)delegate { cursor.Clear(); Tell("stop", why); }); };
        FormClosed += delegate { Watch.On = false; Watch.Remove(); cursor.Close(); };
    }

    int Px(float points) { return (int)Math.Round(points * scale); }

    protected override CreateParams CreateParams
    {
        get { CreateParams p = base.CreateParams; p.ClassStyle |= 0x20000; return p; } // CS_DROPSHADOW: a soft shadow under the bar
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        hiddenFromShots = Native.SetWindowDisplayAffinity(Handle, Native.WDA_EXCLUDEFROMCAPTURE);
        int round = 2; // Windows 11: rounded corners (ignored on Windows 10)
        Native.DwmSetWindowAttribute(Handle, 33, ref round, 4);
    }

    public void Toggle()
    {
        if (Visible && Native.GetForegroundWindow() == Handle) { Hide(); Watch.On = false; cursor.Clear(); Tell("stop", "hidden"); return; }
        IntPtr front = Native.GetForegroundWindow();
        if (front != IntPtr.Zero && front != Handle && !Ours(front)) target = front;
        Show();
        Activate();
        if (!started) { started = true; Start(); } else Tell("focus", null);
    }

    static bool Ours(IntPtr window)
    {
        uint process;
        Native.GetWindowThreadProcessId(window, out process);
        return process == (uint)Process.GetCurrentProcess().Id;
    }

    async void Start()
    {
        await view.EnsureCoreWebView2Async(Program.Web);
        CoreWebView2 web = view.CoreWebView2;
        web.Settings.AreDevToolsEnabled = page.Host == "localhost";
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.Settings.AreDefaultContextMenusEnabled = page.Host == "localhost";
        web.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs go)
        {
            if (!IsPilotPage(go.Uri)) { go.Cancel = true; Open(go.Uri); }
        };
        web.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs open) { open.Handled = true; Open(open.Uri); };
        web.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs ask) { ask.State = CoreWebView2PermissionState.Deny; };
        web.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs said)
        {
            if (!IsPilotPage(said.Source)) return; // only the Pilot page may drive the screen
            Dictionary<string, object> message;
            try { message = json.DeserializeObject(said.WebMessageAsJson) as Dictionary<string, object>; } catch (ArgumentException) { return; }
            if (message != null) Heard(message);
        };
        web.Navigate(page.AbsoluteUri);
    }

    bool IsPilotPage(string address)
    {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && uri.GetLeftPart(UriPartial.Authority) == page.GetLeftPart(UriPartial.Authority) && uri.AbsolutePath == page.AbsolutePath;
    }

    static void Open(string address)
    {
        Uri uri;
        if (Uri.TryCreate(address, UriKind.Absolute, out uri) && (uri.Scheme == "https" || uri.Scheme == "http")) Process.Start(uri.AbsoluteUri);
    }

    void Tell(string kind, string why)
    {
        if (view.CoreWebView2 == null) return;
        Dictionary<string, object> said = new Dictionary<string, object>();
        said["pilot"] = kind;
        if (why != null) said["why"] = why;
        view.CoreWebView2.PostWebMessageAsJson(json.Serialize(said));
    }

    void Reply(object id, string problem, Dictionary<string, object> extra)
    {
        if (view.CoreWebView2 == null || IsDisposed) return;
        Dictionary<string, object> said = extra ?? new Dictionary<string, object>();
        said["pilot"] = "reply";
        said["id"] = id;
        said["ok"] = problem == null;
        if (problem != null) said["error"] = problem;
        view.CoreWebView2.PostWebMessageAsJson(json.Serialize(said));
    }

    async void Heard(Dictionary<string, object> message)
    {
        string kind = Str(message, "pilot");
        object id = message.ContainsKey("id") ? message["id"] : 0;
        try
        {
            switch (kind)
            {
                case "hello": Watch.Install(); Reply(id, null, null); break;
                case "size":
                    int height = Math.Max(Px(56), Math.Min(Px(620), Px(Number(message, "height"))));
                    if (Height != height) Height = height;
                    Reply(id, null, null); break;
                case "hide": Watch.On = false; cursor.Clear(); Hide(); Reply(id, null, null); break;
                case "arm": Watch.Arm(); Reply(id, null, null); break;
                case "disarm": Watch.On = false; Reply(id, null, null); break;
                case "clear": cursor.Clear(); Reply(id, null, null); break;
                case "shot": Reply(id, null, await Shot()); break;
                case "act":
                    Dictionary<string, object> action = message.ContainsKey("action") ? message["action"] as Dictionary<string, object> : null;
                    Reply(id, action == null ? "no action" : await Act(action), null); break;
                default: Reply(id, "unknown request", null); break;
            }
        }
        catch (Exception problem) { Reply(id, problem.Message, null); }
    }

    static string Str(Dictionary<string, object> from, string key) { return from.ContainsKey(key) && from[key] is string ? (string)from[key] : ""; }
    static int Number(Dictionary<string, object> from, string key)
    {
        if (!from.ContainsKey(key) || from[key] == null) return 0;
        try { return Convert.ToInt32(from[key]); } catch (FormatException) { return 0; } catch (InvalidCastException) { return 0; } catch (OverflowException) { return 0; }
    }

    // A picture of the main screen, about 1366 px wide, as a JPEG data address. Pilot's own bar and cursor are not in it.
    async Task<Dictionary<string, object>> Shot()
    {
        Rectangle area = Screen.PrimaryScreen.Bounds;
        // The controls of the window Pilot works in are read while the picture is taken (at most 900 ms; without them the AI uses the picture).
        IntPtr front = Native.GetForegroundWindow();
        if (front == Handle || Ours(front)) front = target;
        Task<Dictionary<string, object>> sight = PilotSight.Read(front, area, 900);
        bool hide = !hiddenFromShots && Visible;
        if (hide) { Opacity = 0; cursor.Visible = false; await Task.Delay(80); }
        Bitmap full = new Bitmap(area.Width, area.Height, PixelFormat.Format24bppRgb);
        try
        {
            using (Graphics g = Graphics.FromImage(full)) g.CopyFromScreen(area.Location, Point.Empty, area.Size);
        }
        finally
        {
            if (hide) { Opacity = 1; cursor.Visible = true; }
        }
        int width = Math.Min(1366, area.Width);
        int height = (int)Math.Round(area.Height * (width / (double)area.Width));
        using (full)
        using (Bitmap small = new Bitmap(width, height, PixelFormat.Format24bppRgb))
        using (MemoryStream bytes = new MemoryStream())
        {
            using (Graphics g = Graphics.FromImage(small))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.DrawImage(full, 0, 0, width, height);
            }
            ImageCodecInfo jpeg = Array.Find(ImageCodecInfo.GetImageEncoders(), delegate(ImageCodecInfo codec) { return codec.FormatID == ImageFormat.Jpeg.Guid; });
            EncoderParameters quality = new EncoderParameters(1);
            quality.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 72L);
            small.Save(bytes, jpeg, quality);
            Dictionary<string, object> shot = new Dictionary<string, object>();
            shot["image"] = "data:image/jpeg;base64," + Convert.ToBase64String(bytes.ToArray());
            shot["width"] = area.Width;
            shot["height"] = area.Height;
            Dictionary<string, object> look = await sight;
            if (look != null) foreach (KeyValuePair<string, object> part in look) shot[part.Key] = part.Value;
            return shot;
        }
    }

    // Where 0-1000 on the picture is on the screen.
    static Point Spot(Dictionary<string, object> action)
    {
        Rectangle area = Screen.PrimaryScreen.Bounds;
        int x = Math.Max(0, Math.Min(1000, Number(action, "x")));
        int y = Math.Max(0, Math.Min(1000, Number(action, "y")));
        return new Point(area.Left + (int)Math.Round(x * (area.Width - 1) / 1000.0), area.Top + (int)Math.Round(y * (area.Height - 1) / 1000.0));
    }

    // Does one step. Returns null when it went, or what went wrong.
    async Task<string> Act(Dictionary<string, object> action)
    {
        string kind = Str(action, "action");
        string say = Str(action, "say");
        if (kind == "point") { cursor.Mark(Spot(action), say); return null; }
        if (!Watch.On) return "stopped";
        switch (kind)
        {
            case "click":
            case "double_click":
            case "right_click":
            {
                Point at = Spot(action);
                await Glide(at, say);
                if (!Watch.On) return "stopped";
                IntPtr under = Native.GetAncestor(Native.WindowFromPoint(new Native.POINT { X = at.X, Y = at.Y }), Native.GA_ROOT);
                bool overBar = Visible && Bounds.Contains(at);
                if (overBar) { Native.ShowWindow(Handle, Native.SW_HIDE); await Task.Delay(60); }
                cursor.Pulse(at);
                Hands.Click(kind == "right_click", kind == "double_click" ? 2 : 1);
                if (overBar) { await Task.Delay(120); Native.ShowWindow(Handle, Native.SW_SHOWNOACTIVATE); }
                if (under != IntPtr.Zero && under != Handle && !Ours(under)) target = under;
                return null;
            }
            case "type":
            {
                string words = Str(action, "text");
                if (words.Length == 0 || words.Length > 2000) return "nothing to type";
                await FrontTarget();
                cursor.Say(say);
                for (int i = 0; i < words.Length; i++)
                {
                    if (!Watch.On) return "stopped";
                    if (words[i] == '\r') continue;
                    if (words[i] == '\n') Hands.Keys("enter"); else Hands.Char(words[i]);
                    if (i % 4 == 3) await Task.Delay(12);
                }
                if (action.ContainsKey("enter") && action["enter"] is bool && (bool)action["enter"]) { await Task.Delay(60); Hands.Keys("enter"); }
                return null;
            }
            case "key":
            {
                string keys = Str(action, "keys");
                if (keys == "ctrl+alt+delete" || keys == "win+l") return "Pilot does not press that";
                await FrontTarget();
                cursor.Say(say);
                return Hands.Keys(keys) ? null : "unknown key";
            }
            case "open":
            {
                cursor.Say(say);
                IntPtr before = Native.GetForegroundWindow();
                string problem = PilotApps.Open(Str(action, "text"));
                if (problem != null) return problem;
                // Wait (up to 5 s) for the new window to come to the front, and work in it from now on.
                for (int waited = 0; waited < 5000; waited += 100)
                {
                    await Task.Delay(100);
                    if (!Watch.On) return "stopped";
                    IntPtr now = Native.GetForegroundWindow();
                    if (now != IntPtr.Zero && now != before && now != Handle && !Ours(now)) { target = now; await Task.Delay(300); return null; }
                }
                return null;
            }
            case "scroll":
            {
                await Glide(Spot(action), say);
                if (!Watch.On) return "stopped";
                Hands.Wheel(-Math.Max(-15, Math.Min(15, Number(action, "amount"))) * 120);
                return null;
            }
            default: return "unknown action";
        }
    }

    // Typing and keys go to the window Pilot works in, not to its own bar (the person may just have pressed "Allow this step" in it).
    async Task FrontTarget()
    {
        if (Native.GetForegroundWindow() != Handle || target == IntPtr.Zero) return;
        Native.SetForegroundWindow(target);
        await Task.Delay(100);
    }

    // The real mouse slides to the spot (so the person sees where it goes), with Pilot's purple ring and words around it.
    async Task Glide(Point to, string say)
    {
        Point from = Cursor.Position;
        int steps = Math.Max(6, Math.Min(16, (int)(Math.Sqrt((to.X - from.X) * (to.X - from.X) + (to.Y - from.Y) * (to.Y - from.Y)) / 60)));
        for (int i = 1; i <= steps; i++)
        {
            if (!Watch.On) return;
            double t = i / (double)steps;
            double ease = t < 0.5 ? 4 * t * t * t : 1 - Math.Pow(-2 * t + 2, 3) / 2;
            Point now = new Point(from.X + (int)Math.Round((to.X - from.X) * ease), from.Y + (int)Math.Round((to.Y - from.Y) * ease));
            Hands.Move(now);
            cursor.Follow(now, say);
            await Task.Delay(10);
        }
        await Task.Delay(40);
    }
}

// Pilot's own cursor: a small see-through window that follows the spot Pilot works on. It draws a soft purple halo, a ripple when it
// clicks, a pill with what it is doing and, in Show me mode, a pulsing ring around the thing to use. Drawn with real transparency
// (UpdateLayeredWindow), so the edges are smooth on any background. Clicks go through it, and it is left out of Pilot's screenshots.
class PilotCursor : Form
{
    static readonly Color Accent = Color.FromArgb(124, 58, 237);
    static readonly Color Light = Color.FromArgb(195, 165, 255);
    readonly Timer beat = new Timer();
    readonly float scale;
    Point at;              // the spot, in screen pixels
    string words = "";
    bool marking, shown;
    DateTime clicked = DateTime.MinValue, markedAt = DateTime.MinValue;

    public PilotCursor()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        using (Graphics g = CreateGraphics()) scale = g.DpiX / 96f;
        Size = new Size(Px(480), Px(220));
        beat.Interval = 16;
        beat.Tick += delegate { Draw(); };
    }

    int Px(float points) { return (int)Math.Round(points * scale); }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams p = base.CreateParams;
            p.ExStyle |= 0x80000 | 0x20 | 0x80 | 0x8 | 0x08000000; // layered, click-through, no taskbar button, on top, never takes the keyboard
            return p;
        }
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        Native.SetWindowDisplayAffinity(Handle, Native.WDA_EXCLUDEFROMCAPTURE);
    }

    void Appear()
    {
        if (!shown) { shown = true; Show(); }
        beat.Start();
        Draw();
    }

    public void Follow(Point where, string say) { at = where; if (say != null) words = say; marking = false; Appear(); }
    public void Pulse(Point where) { at = where; clicked = DateTime.UtcNow; Appear(); }
    public void Say(string say) { words = say ?? ""; at = Cursor.Position; marking = false; Appear(); }
    public void Mark(Point where, string say) { at = where; words = say ?? ""; marking = true; markedAt = DateTime.UtcNow; Appear(); }
    public void Clear() { marking = false; words = ""; beat.Stop(); if (shown) { shown = false; Hide(); } }

    static GraphicsPath Pill(RectangleF r)
    {
        GraphicsPath path = new GraphicsPath();
        float d = r.Height;
        path.AddArc(r.Left, r.Top, d, d, 90, 180);
        path.AddArc(r.Right - d, r.Top, d, d, 270, 180);
        path.CloseFigure();
        return path;
    }

    // One frame: draws into a bitmap with an alpha channel and hands it to Windows in one go.
    void Draw()
    {
        if (!shown || IsDisposed) return;
        int w = Width, h = Height, pad = Px(40);
        Point origin = new Point(at.X - pad, at.Y - pad);   // the spot sits at (pad, pad) inside the window
        double t = (DateTime.UtcNow - markedAt).TotalSeconds;
        double sinceClick = (DateTime.UtcNow - clicked).TotalSeconds;
        using (Bitmap frame = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
        {
            using (Graphics g = Graphics.FromImage(frame))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                g.Clear(Color.Transparent);
                float cx = pad, cy = pad;
                if (marking)
                {
                    // Show me: a ring that breathes around the spot, over a faint fill.
                    float r = Px(24) + (float)(Px(5) * Math.Sin(t * 3.2));
                    using (SolidBrush fill = new SolidBrush(Color.FromArgb(46, Accent))) g.FillEllipse(fill, cx - r, cy - r, 2 * r, 2 * r);
                    using (Pen glow = new Pen(Color.FromArgb(70, Light), Px(8))) g.DrawEllipse(glow, cx - r, cy - r, 2 * r, 2 * r);
                    using (Pen ring = new Pen(Accent, Px(3))) g.DrawEllipse(ring, cx - r, cy - r, 2 * r, 2 * r);
                    using (SolidBrush dot = new SolidBrush(Color.White)) g.FillEllipse(dot, cx - Px(3), cy - Px(3), Px(6), Px(6));
                }
                else
                {
                    // Do it: a soft halo at the tip of the mouse, and a ripple for a moment after each click.
                    for (int i = 4; i >= 1; i--)
                    {
                        float r = Px(5 + 4 * i);
                        using (SolidBrush halo = new SolidBrush(Color.FromArgb(18 + 6 * (4 - i), Accent))) g.FillEllipse(halo, cx - r, cy - r, 2 * r, 2 * r);
                    }
                    using (Pen edge = new Pen(Color.FromArgb(210, Light), Px(1.5f))) g.DrawEllipse(edge, cx - Px(9), cy - Px(9), Px(18), Px(18));
                    if (sinceClick < 0.45)
                    {
                        float k = (float)(sinceClick / 0.45);
                        float r = Px(10) + Px(26) * k;
                        using (Pen ripple = new Pen(Color.FromArgb((int)(220 * (1 - k)), Accent), Px(3) * (1 - k) + 1)) g.DrawEllipse(ripple, cx - r, cy - r, 2 * r, 2 * r);
                    }
                }
                if (!string.IsNullOrEmpty(words))
                {
                    string text = words.Length > 80 ? words.Substring(0, 78) + "…" : words;
                    using (Font font = new Font("Segoe UI Semibold", 10f))
                    {
                        SizeF size = g.MeasureString(text, font, Px(340));
                        float lw = size.Width + Px(26), lh = Math.Max(Px(30), size.Height + Px(10));
                        float lx = cx + Px(marking ? 34 : 22), ly = cy + Px(marking ? 6 : 14);
                        if (origin.X + lx + lw > Screen.PrimaryScreen.Bounds.Right) lx = cx - Px(22) - lw;
                        RectangleF box = new RectangleF(lx, ly, lw, lh);
                        using (GraphicsPath shadow = Pill(new RectangleF(lx, ly + Px(3), lw, lh)))
                        using (SolidBrush soft = new SolidBrush(Color.FromArgb(60, 0, 0, 0))) g.FillPath(soft, shadow);
                        using (GraphicsPath pill = lh > Px(34) ? Rounded(box, Px(12)) : Pill(box))
                        {
                            using (LinearGradientBrush fill = new LinearGradientBrush(box, Color.FromArgb(250, 139, 79, 245), Color.FromArgb(250, 109, 40, 217), LinearGradientMode.Vertical)) g.FillPath(fill, pill);
                            using (Pen rim = new Pen(Color.FromArgb(60, 255, 255, 255), 1)) g.DrawPath(rim, pill);
                        }
                        g.DrawString(text, font, Brushes.White, new RectangleF(lx + Px(13), ly + (lh - size.Height) / 2, lw - Px(26), size.Height + 2));
                    }
                }
            }
            Native.Paint(Handle, frame, origin);
        }
        if (!marking && (DateTime.UtcNow - clicked).TotalSeconds > 0.5 && string.IsNullOrEmpty(words)) beat.Stop();
    }

    static GraphicsPath Rounded(RectangleF r, float radius)
    {
        GraphicsPath path = new GraphicsPath();
        float d = radius * 2;
        path.AddArc(r.Left, r.Top, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Top, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }
}

// Watches for the person taking back control while Pilot works: any real mouse move, click or wheel, or Esc pressed twice.
static class Watch
{
    public static bool On;
    public static event Action<string> Stopped;
    static IntPtr mouseHook = IntPtr.Zero, keyHook = IntPtr.Zero;
    static Native.HookProc mouseProc, keyProc; // kept so the garbage collector does not take them
    static Point from;
    static DateTime lastEsc = DateTime.MinValue;

    public static void Install()
    {
        if (mouseHook != IntPtr.Zero) return;
        mouseProc = Mouse;
        keyProc = Key;
        IntPtr module = Native.GetModuleHandle(null);
        mouseHook = Native.SetWindowsHookEx(Native.WH_MOUSE_LL, mouseProc, module, 0);
        keyHook = Native.SetWindowsHookEx(Native.WH_KEYBOARD_LL, keyProc, module, 0);
    }

    public static void Remove()
    {
        if (mouseHook != IntPtr.Zero) Native.UnhookWindowsHookEx(mouseHook);
        if (keyHook != IntPtr.Zero) Native.UnhookWindowsHookEx(keyHook);
        mouseHook = keyHook = IntPtr.Zero;
    }

    public static void Arm() { Install(); from = Cursor.Position; On = true; }

    static void Stop(string why)
    {
        if (!On) return;
        On = false;
        Action<string> heard = Stopped;
        if (heard != null) heard(why);
    }

    static IntPtr Mouse(int code, IntPtr kind, IntPtr data)
    {
        if (code >= 0 && On)
        {
            Native.MSLLHOOKSTRUCT m = (Native.MSLLHOOKSTRUCT)Marshal.PtrToStructure(data, typeof(Native.MSLLHOOKSTRUCT));
            bool pilots = (m.flags & 1) != 0; // LLMHF_INJECTED: Pilot's own move or click
            if (pilots) from = new Point(m.pt.X, m.pt.Y);
            else if (kind.ToInt32() != Native.WM_MOUSEMOVE || Math.Abs(m.pt.X - from.X) + Math.Abs(m.pt.Y - from.Y) > 14) Stop("mouse");
        }
        return Native.CallNextHookEx(IntPtr.Zero, code, kind, data);
    }

    static IntPtr Key(int code, IntPtr kind, IntPtr data)
    {
        if (code >= 0 && On && (kind.ToInt32() == Native.WM_KEYDOWN || kind.ToInt32() == Native.WM_SYSKEYDOWN))
        {
            Native.KBDLLHOOKSTRUCT k = (Native.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(data, typeof(Native.KBDLLHOOKSTRUCT));
            if ((k.flags & 0x10) == 0 && k.vkCode == 0x1B) // a real Esc (not injected)
            {
                if ((DateTime.UtcNow - lastEsc).TotalMilliseconds < 800) Stop("esc"); else lastEsc = DateTime.UtcNow;
            }
        }
        return Native.CallNextHookEx(IntPtr.Zero, code, kind, data);
    }
}

// Pilot's hands: synthetic mouse and keyboard input through SendInput (Windows marks it as injected, which is how Watch tells it apart).
static class Hands
{
    const uint MOVE = 0x1, LEFTDOWN = 0x2, LEFTUP = 0x4, RIGHTDOWN = 0x8, RIGHTUP = 0x10, WHEEL = 0x800, VIRTUALDESK = 0x4000, ABSOLUTE = 0x8000;
    const uint KEYUP = 0x2, UNICODE = 0x4, EXTENDED = 0x1;

    static void Send(params Native.INPUT[] inputs) { Native.SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(Native.INPUT))); }

    static Native.INPUT Mouse(uint flags, int dx, int dy, int data)
    {
        Native.INPUT input = new Native.INPUT { type = 0 };
        input.u.mi = new Native.MOUSEINPUT { dx = dx, dy = dy, mouseData = data, dwFlags = flags };
        return input;
    }

    static Native.INPUT Keyboard(ushort vk, ushort scan, uint flags)
    {
        Native.INPUT input = new Native.INPUT { type = 1 };
        input.u.ki = new Native.KEYBDINPUT { wVk = vk, wScan = scan, dwFlags = flags };
        return input;
    }

    public static void Move(Point to)
    {
        Rectangle desk = SystemInformation.VirtualScreen;
        int x = (int)Math.Round((to.X - desk.Left) * 65535.0 / Math.Max(1, desk.Width - 1));
        int y = (int)Math.Round((to.Y - desk.Top) * 65535.0 / Math.Max(1, desk.Height - 1));
        Send(Mouse(MOVE | ABSOLUTE | VIRTUALDESK, x, y, 0));
    }

    public static void Click(bool right, int times)
    {
        for (int i = 0; i < times; i++)
        {
            Send(Mouse(right ? RIGHTDOWN : LEFTDOWN, 0, 0, 0), Mouse(right ? RIGHTUP : LEFTUP, 0, 0, 0));
            if (i + 1 < times) System.Threading.Thread.Sleep(70);
        }
    }

    public static void Wheel(int delta) { Send(Mouse(WHEEL, 0, 0, delta)); }

    public static void Char(char c) { Send(Keyboard(0, c, UNICODE), Keyboard(0, c, UNICODE | KEYUP)); }

    static readonly Dictionary<string, ushort> Names = new Dictionary<string, ushort>
    {
        { "ctrl", 0x11 }, { "alt", 0x12 }, { "shift", 0x10 }, { "win", 0x5B }, { "enter", 0x0D }, { "tab", 0x09 }, { "esc", 0x1B },
        { "backspace", 0x08 }, { "delete", 0x2E }, { "space", 0x20 }, { "up", 0x26 }, { "down", 0x28 }, { "left", 0x25 }, { "right", 0x27 },
        { "home", 0x24 }, { "end", 0x23 }, { "pageup", 0x21 }, { "pagedown", 0x22 }, { "insert", 0x2D },
    };
    static readonly HashSet<ushort> Extended = new HashSet<ushort> { 0x2E, 0x26, 0x28, 0x25, 0x27, 0x24, 0x23, 0x21, 0x22, 0x2D, 0x5B };

    static ushort Vk(string name)
    {
        ushort vk;
        if (Names.TryGetValue(name, out vk)) return vk;
        if (name.Length >= 2 && name.Length <= 3 && name[0] == 'f')
        {
            int n;
            if (int.TryParse(name.Substring(1), out n) && n >= 1 && n <= 12) return (ushort)(0x6F + n);
        }
        if (name.Length == 1)
        {
            char c = name[0];
            if (c >= 'a' && c <= 'z') return (ushort)char.ToUpperInvariant(c);
            if (c >= '0' && c <= '9') return c;
            short scan = Native.VkKeyScan(c);
            if (scan != -1) return (ushort)(scan & 0xFF);
        }
        return 0;
    }

    // "ctrl+shift+t": holds the first keys, presses the last, lets go in reverse. False when a name is unknown (nothing is pressed then).
    public static bool Keys(string combo)
    {
        string[] names = (combo ?? "").ToLowerInvariant().Split('+');
        List<ushort> keys = new List<ushort>();
        foreach (string name in names)
        {
            ushort vk = Vk(name.Trim());
            if (vk == 0) return false;
            keys.Add(vk);
        }
        if (keys.Count == 0 || keys.Count > 4) return false;
        List<Native.INPUT> inputs = new List<Native.INPUT>();
        foreach (ushort vk in keys) inputs.Add(Keyboard(vk, 0, Extended.Contains(vk) ? EXTENDED : 0));
        for (int i = keys.Count - 1; i >= 0; i--) inputs.Add(Keyboard(keys[i], 0, KEYUP | (Extended.Contains(keys[i]) ? EXTENDED : 0)));
        Send(inputs.ToArray());
        return true;
    }
}

static class Native
{
    public const uint MOD_ALT = 0x1, MOD_CONTROL = 0x2, MOD_SHIFT = 0x4, MOD_NOREPEAT = 0x4000;
    public const int WM_HOTKEY = 0x312, WM_MOUSEMOVE = 0x200, WM_KEYDOWN = 0x100, WM_SYSKEYDOWN = 0x104, WH_MOUSE_LL = 14, WH_KEYBOARD_LL = 13;
    public const uint WDA_EXCLUDEFROMCAPTURE = 0x11, GA_ROOT = 2;
    public const int SW_HIDE = 0, SW_SHOWNOACTIVATE = 4;

    public delegate IntPtr HookProc(int code, IntPtr kind, IntPtr data);

    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential)] public struct MSLLHOOKSTRUCT { public POINT pt; public uint mouseData; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] public struct KBDLLHOOKSTRUCT { public uint vkCode; public uint scanCode; public uint flags; public uint time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public int mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)] public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion u; }

    [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr window, int id);
    [DllImport("user32.dll")] public static extern bool SetWindowDisplayAffinity(IntPtr window, uint affinity);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, int message, IntPtr w, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int RegisterWindowMessage(string name);
    public static readonly IntPtr HWND_BROADCAST = new IntPtr(0xffff);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint count, INPUT[] inputs, int size);
    [DllImport("user32.dll")] public static extern short VkKeyScan(char c);
    [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr SetWindowsHookEx(int kind, HookProc proc, IntPtr module, uint thread);
    [DllImport("user32.dll")] public static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr kind, IntPtr data);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string name);

    [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx; public int cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] public struct BLENDFUNCTION { public byte BlendOp; public byte BlendFlags; public byte SourceConstantAlpha; public byte AlphaFormat; }
    [DllImport("user32.dll", SetLastError = true)] static extern bool UpdateLayeredWindow(IntPtr window, IntPtr screenDc, ref POINT position, ref SIZE size, IntPtr sourceDc, ref POINT sourcePosition, int key, ref BLENDFUNCTION blend, int flags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr window, IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr thing);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr thing);

    // Shows a picture with its own transparency in a layered window at `where` (screen pixels).
    public static void Paint(IntPtr window, Bitmap picture, Point where)
    {
        IntPtr screen = GetDC(IntPtr.Zero), memory = CreateCompatibleDC(screen), bitmap = IntPtr.Zero, old = IntPtr.Zero;
        try
        {
            bitmap = picture.GetHbitmap(Color.FromArgb(0));
            old = SelectObject(memory, bitmap);
            SIZE size = new SIZE { cx = picture.Width, cy = picture.Height };
            POINT source = new POINT(), target = new POINT { X = where.X, Y = where.Y };
            BLENDFUNCTION blend = new BLENDFUNCTION { BlendOp = 0, BlendFlags = 0, SourceConstantAlpha = 255, AlphaFormat = 1 };
            UpdateLayeredWindow(window, screen, ref target, ref size, memory, ref source, 0, ref blend, 2);
        }
        finally
        {
            if (old != IntPtr.Zero) SelectObject(memory, old);
            if (bitmap != IntPtr.Zero) DeleteObject(bitmap);
            DeleteDC(memory);
            ReleaseDC(IntPtr.Zero, screen);
        }
    }
}
