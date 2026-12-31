// Hushwork Pilot, what it knows besides the picture. C# 5, built by build.ps1 with Hushwork.cs and Pilot.cs.
//
// PilotSight: the buttons, fields, links and list items Windows itself reports for the window in front (UI Automation), with their names
// and where they are. The AI clicks one of those by number, so it hits the real control instead of guessing a spot on a shrunken picture.
// Only names, kinds and places are read; nothing is clicked or changed here. When a window reports nothing in time, Pilot uses the picture.
//
// PilotApps: starts an app by its Start menu name ("Google Chrome", "Settings"), or opens a web address (http, https) or a Windows settings
// page (ms-settings:) the normal Windows way. That is all it starts: no command lines, no files, no paths.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Automation;

static class PilotSight
{
    const int Most = 150;
    static Task<Dictionary<string, object>> running;

    static readonly Dictionary<ControlType, string> Kinds = new Dictionary<ControlType, string>
    {
        { ControlType.Button, "button" }, { ControlType.SplitButton, "button" }, { ControlType.MenuItem, "menu item" },
        { ControlType.TabItem, "tab" }, { ControlType.ListItem, "list item" }, { ControlType.TreeItem, "tree item" },
        { ControlType.DataItem, "row" }, { ControlType.Edit, "text field" }, { ControlType.ComboBox, "dropdown" },
        { ControlType.Hyperlink, "link" }, { ControlType.CheckBox, "checkbox" }, { ControlType.RadioButton, "option" },
        { ControlType.Slider, "slider" },
    };

    // { window, app, elements: [{ id, role, name, x, y }] } for the window, x and y on 0-1000 of the screen; null when it took too long.
    public static async Task<Dictionary<string, object>> Read(IntPtr window, Rectangle screen, int waitMs)
    {
        if (window == IntPtr.Zero) return null;
        if (running != null && !running.IsCompleted) return null; // a slow window is still being read: do not pile up
        Task<Dictionary<string, object>> job = Task.Run(delegate { return Walk(window, screen); });
        running = job;
        if (await Task.WhenAny(job, Task.Delay(waitMs)) != job) return null;
        try { return job.Result; } catch (AggregateException) { return null; }
    }

    static Dictionary<string, object> Walk(IntPtr window, Rectangle screen)
    {
        Dictionary<string, object> look = new Dictionary<string, object>();
        List<object> found = new List<object>();
        try
        {
            AutomationElement root = AutomationElement.FromHandle(window);
            look["window"] = Clip(root.Current.Name, 120);
            uint process;
            Native.GetWindowThreadProcessId(window, out process);
            try { look["app"] = Process.GetProcessById((int)process).ProcessName; } catch (ArgumentException) { } catch (InvalidOperationException) { }

            CacheRequest cache = new CacheRequest();
            cache.Add(AutomationElement.NameProperty);
            cache.Add(AutomationElement.ControlTypeProperty);
            cache.Add(AutomationElement.BoundingRectangleProperty);
            cache.AutomationElementMode = AutomationElementMode.None;
            List<Condition> kinds = new List<Condition>();
            foreach (ControlType kind in Kinds.Keys) kinds.Add(new PropertyCondition(AutomationElement.ControlTypeProperty, kind));
            Condition wanted = new AndCondition(new PropertyCondition(AutomationElement.IsOffscreenProperty, false), new OrCondition(kinds.ToArray()));
            AutomationElementCollection all;
            using (cache.Activate()) all = root.FindAll(TreeScope.Descendants, wanted);

            int id = 0;
            foreach (AutomationElement one in all)
            {
                if (found.Count >= Most) break;
                System.Windows.Rect box = one.Cached.BoundingRectangle;
                if (box.IsEmpty || box.Width < 3 || box.Height < 3) continue;
                double cx = box.X + box.Width / 2, cy = box.Y + box.Height / 2;
                if (cx < screen.Left || cy < screen.Top || cx >= screen.Right || cy >= screen.Bottom) continue;
                string role;
                if (!Kinds.TryGetValue(one.Cached.ControlType, out role)) continue;
                string name = Clip(one.Cached.Name, 80);
                if (name.Length == 0 && role != "text field") continue;
                Dictionary<string, object> item = new Dictionary<string, object>();
                item["id"] = ++id;
                item["role"] = role;
                item["name"] = name.Length == 0 ? "(empty)" : name;
                item["x"] = (int)Math.Round((cx - screen.Left) * 1000.0 / Math.Max(1, screen.Width - 1));
                item["y"] = (int)Math.Round((cy - screen.Top) * 1000.0 / Math.Max(1, screen.Height - 1));
                found.Add(item);
            }
        }
        catch (ElementNotAvailableException) { }
        catch (InvalidOperationException) { }
        catch (ArgumentException) { }
        catch (System.Runtime.InteropServices.COMException) { }
        look["elements"] = found;
        return look;
    }

    static string Clip(string text, int most)
    {
        string one = (text ?? "").Replace('\r', ' ').Replace('\n', ' ').Replace('\t', ' ').Trim();
        return one.Length > most ? one.Substring(0, most) : one;
    }
}

static class PilotApps
{
    static List<KeyValuePair<string, string>> apps; // Start menu name -> its AppsFolder id
    static DateTime readAt = DateTime.MinValue;

    // Starts what the AI asked for. Returns null when it went, or what went wrong (the AI reads that and tries another way).
    public static string Open(string what)
    {
        what = (what ?? "").Trim();
        if (what.Length == 0) return "nothing to open";
        Uri uri;
        bool web = Uri.TryCreate(what, UriKind.Absolute, out uri) && (uri.Scheme == "https" || uri.Scheme == "http");
        bool settings = what.StartsWith("ms-settings:", StringComparison.OrdinalIgnoreCase) && what.IndexOfAny(new[] { ' ', '&', '|', '"' }) < 0;
        if (web || settings)
        {
            Process.Start(new ProcessStartInfo(web ? uri.AbsoluteUri : what) { UseShellExecute = true });
            return null;
        }
        if (what.Length > 60 || what.IndexOfAny("\\/:*?\"<>|&;%^`$".ToCharArray()) >= 0) return "that is not an app name";
        string found = Best(what);
        if (found == null) return "no app called \"" + what + "\" in the Start menu";
        Process.Start(new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + found) { UseShellExecute = false });
        return null;
    }

    // The closest Start menu name: the same name, then one that starts with it, then one that has it as a word. Shorter names win ties.
    static string Best(string what)
    {
        string want = what.ToLowerInvariant();
        string best = null;
        int bestScore = 0, bestLength = int.MaxValue;
        foreach (KeyValuePair<string, string> app in List())
        {
            string name = app.Key.ToLowerInvariant();
            if (name.Contains("uninstall") && !want.Contains("uninstall")) continue;
            int score = name == want ? 3 : name.StartsWith(want) ? 2 : (" " + name + " ").Contains(" " + want + " ") ? 1 : 0;
            if (score == 0) continue;
            if (score > bestScore || (score == bestScore && name.Length < bestLength)) { best = app.Value; bestScore = score; bestLength = name.Length; }
        }
        return best;
    }

    // Everything in Windows' "All apps" list (desktop and Store apps alike), read through the Shell and kept for ten minutes.
    static List<KeyValuePair<string, string>> List()
    {
        if (apps != null && DateTime.UtcNow - readAt < TimeSpan.FromMinutes(10)) return apps;
        List<KeyValuePair<string, string>> list = new List<KeyValuePair<string, string>>();
        try
        {
            Type shellType = Type.GetTypeFromProgID("Shell.Application");
            object shell = Activator.CreateInstance(shellType);
            object folder = Call(shell, "NameSpace", "shell:AppsFolder");
            object items = folder == null ? null : Call(folder, "Items");
            int count = items == null ? 0 : Convert.ToInt32(Get(items, "Count"));
            for (int i = 0; i < count && i < 2000; i++)
            {
                object item = Call(items, "Item", i);
                string name = item == null ? null : Get(item, "Name") as string;
                string path = item == null ? null : Get(item, "Path") as string;
                if (!string.IsNullOrEmpty(name) && !string.IsNullOrEmpty(path)) list.Add(new KeyValuePair<string, string>(name, path));
            }
        }
        catch (Exception) { }
        apps = list;
        readAt = DateTime.UtcNow;
        return list;
    }

    static object Call(object on, string name, params object[] args) { return on.GetType().InvokeMember(name, BindingFlags.InvokeMethod, null, on, args); }
    static object Get(object on, string name) { return on.GetType().InvokeMember(name, BindingFlags.GetProperty, null, on, null); }
}
