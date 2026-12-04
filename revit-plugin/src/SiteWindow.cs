using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ContoursToRevit
{
    /// <summary>
    /// Modeless window hosting the live web app. Closing only hides it, so the site and design stay in memory.
    /// Web ⇄ Revit messages: the page posts { id, type, ... }; the window replies { type:"reply", id, ok, result|error }.
    ///
    /// The window runs on its own UI thread that is "per-monitor DPI aware (v2)". Revit itself is only system-DPI aware,
    /// so a window on Revit's thread gets stretched by Windows on monitors whose scale differs from the main display's
    /// (e.g. a 100% external monitor with a 150% laptop screen), while the browser (a separate, per-monitor aware
    /// process) draws at the real scale: the page came out shrunk inside the window and clicks landed in the wrong place.
    /// Model work still goes through Jobs (ExternalEvent), which may be raised from any thread.
    /// </summary>
    internal class SiteWindow
    {
        public const string DefaultUrl = "https://amrjacob.github.io/Contours-to-Revit/?host=revit";
        private readonly IntPtr _owner;
        private Form _form;
        private WebView2 _web;
        private Label _message;
        private bool _ready;
        private bool _started;
        private bool _shuttingDown;
        private readonly Files _files = new Files();
        private readonly ManualResetEventSlim _created = new ManualResetEventSlim();
        private Exception _createError;

        [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr dpiContext);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr value);
        [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
        private static readonly IntPtr PerMonitorAwareV2 = new IntPtr(-4), PerMonitorAware = new IntPtr(-3);
        private const int GWLP_HWNDPARENT = -8;

        public SiteWindow(IntPtr owner)
        {
            _owner = owner;
            var t = new Thread(ThreadMain) { IsBackground = true, Name = "Contours to Revit window" };
            t.SetApartmentState(ApartmentState.STA);
            t.Start();
            _created.Wait(TimeSpan.FromSeconds(20));
            if (_createError != null) throw new InvalidOperationException("The Contours to Revit window could not be created: " + _createError.Message, _createError);
            if (_form == null) throw new InvalidOperationException("The Contours to Revit window did not start.");
        }

        private void ThreadMain()
        {
            try
            {
                // Must be set before any window is created on this thread.
                try { if (SetThreadDpiAwarenessContext(PerMonitorAwareV2) == IntPtr.Zero) SetThreadDpiAwarenessContext(PerMonitorAware); } catch { /* older Windows */ }
                BuildForm();
            }
            catch (Exception ex) { _createError = ex; _created.Set(); return; }
            _created.Set();
            Application.Run();
        }

        private void BuildForm()
        {
            var s = Settings.Load();
            _form = new Form
            {
                Text = "Contours to Revit",
                BackColor = Color.FromArgb(0x1c, 0x22, 0x26),
                ShowInTaskbar = true,
                AutoScaleMode = AutoScaleMode.None,
                StartPosition = FormStartPosition.CenterScreen,
                Size = new Size(s.Width > 400 ? (int)s.Width : 1400, s.Height > 300 ? (int)s.Height : 900),
            };
            try
            {
                var ico = System.Drawing.Icon.ExtractAssociatedIcon(System.Diagnostics.Process.GetCurrentProcess().MainModule?.FileName ?? "");
                if (ico != null) _form.Icon = ico;
            }
            catch { /* default icon */ }
            if (s.Left.HasValue && s.Top.HasValue && OnScreen(new Rectangle((int)s.Left.Value, (int)s.Top.Value, _form.Width, _form.Height)))
            {
                _form.StartPosition = FormStartPosition.Manual;
                _form.Location = new Point((int)s.Left.Value, (int)s.Top.Value);
            }
            if (s.Maximized) _form.WindowState = FormWindowState.Maximized;
            _message = new Label
            {
                Dock = DockStyle.Fill,
                ForeColor = Color.White,
                BackColor = Color.Transparent,
                Font = new Font("Segoe UI", 11f),
                Padding = new Padding(24),
                Text = "Loading Contours to Revit…",
            };
            _form.Controls.Add(_message);
            _form.FormClosing += (o, e) =>
            {
                if (_shuttingDown) return;
                e.Cancel = true;
                SaveBounds();
                _form.Hide();
            };
            _form.Shown += async (o, e) =>
            {
                if (_started) return;
                _started = true;
                await InitWebView();
            };
            var h = _form.Handle; // create the window (on this thread) now
            // Keep it above Revit like a Revit dialog, without being a child window.
            if (_owner != IntPtr.Zero) { try { SetWindowLongPtr(h, GWLP_HWNDPARENT, _owner); } catch { /* ignore */ } }
        }

        private static bool OnScreen(Rectangle r) =>
            Screen.AllScreens.Any(sc => { var a = Rectangle.Intersect(sc.WorkingArea, r); return a.Width > 100 && a.Height > 50; });

        private void OnUi(Action a)
        {
            var f = _form;
            if (f == null || f.IsDisposed) return;
            try { if (f.InvokeRequired) f.BeginInvoke(a); else a(); } catch (Exception ex) { Debug.WriteLine(ex); }
        }

        public void ShowAndActivate() => OnUi(() =>
        {
            if (!_form.Visible) _form.Show();
            if (_form.WindowState == FormWindowState.Minimized) _form.WindowState = FormWindowState.Normal;
            _form.Activate();
            try { SetForegroundWindow(_form.Handle); } catch { /* ignore */ }
        });

        public void Shutdown() => OnUi(() =>
        {
            _shuttingDown = true;
            SaveBounds();
            try { _web?.Dispose(); } catch { /* ignore */ }
            try { _form.Close(); } catch { /* ignore */ }
            Application.ExitThread();
        });

        private void SaveBounds()
        {
            try
            {
                var s = Settings.Load();
                s.Maximized = _form.WindowState == FormWindowState.Maximized;
                var b = _form.WindowState == FormWindowState.Normal ? _form.Bounds : _form.RestoreBounds;
                if (b.Width > 0 && b.Height > 0) { s.Left = b.Left; s.Top = b.Top; s.Width = b.Width; s.Height = b.Height; }
                s.Save();
            }
            catch { /* ignore */ }
        }

        private void ShowMessage(string text)
        {
            _message.Text = text;
            _message.Visible = true;
            if (_web != null) _web.Visible = false;
            _message.BringToFront();
        }

        private async Task InitWebView()
        {
            try
            {
                // Our copy of WebView2.Core needs our WebView2Loader.dll (Revit's copy finds Revit's loader itself).
                if (WebView2Assemblies.UsingOurCopy)
                {
                    try { CoreWebView2Environment.SetLoaderDllFolderPath(WebView2Assemblies.OurFolder); } catch { /* already set */ }
                }
                var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ContoursToRevit", "WebView2");
                Directory.CreateDirectory(data);
                // "Compatible rendering" (Settings) turns off GPU drawing in case a graphics driver garbles the map.
                var opts = new CoreWebView2EnvironmentOptions();
                if (Settings.Load().CompatibleRendering) opts.AdditionalBrowserArguments = "--disable-gpu --disable-gpu-compositing";
                var env = await CoreWebView2Environment.CreateAsync(null, data, opts);
                _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = _form.BackColor };
                _form.Controls.Add(_web);
                _web.BringToFront();
                await _web.EnsureCoreWebView2Async(env);
                var core = _web.CoreWebView2;
                core.Settings.AreDevToolsEnabled = true;
                core.Settings.IsStatusBarEnabled = false;
                core.WebMessageReceived += OnMessage;
                core.NewWindowRequested += (o, e) =>
                {
                    // Links that open a new tab (GitHub, data sources) go to the default browser.
                    e.Handled = true;
                    OpenExternal(e.Uri);
                };
                core.NavigationCompleted += (o, e) =>
                {
                    _ready = true;
                    if (e.IsSuccess) { _message.Visible = false; _web.Visible = true; _web.BringToFront(); }
                    else ShowMessage("Couldn't load the Contours to Revit web app (" + e.WebErrorStatus + "). Check the internet connection, then close and reopen this window.\n\n" + Url);
                };
                _web.Source = new Uri(Url);
            }
            catch (Exception ex)
            {
                ShowMessage("The built-in browser (Microsoft Edge WebView2) could not start:\n\n" + ex.Message +
                    "\n\nWindows 10/11 normally includes it. If it is missing, install the \"WebView2 Runtime\" from Microsoft, or open https://amrjacob.github.io/Contours-to-Revit/ in a browser and use the DXF/CSV downloads.");
            }
        }

        private static string Url
        {
            get
            {
                var u = Settings.Load().Url;
                return string.IsNullOrWhiteSpace(u) ? DefaultUrl : u;
            }
        }

        internal static void OpenExternal(string uri)
        {
            try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); } catch { /* ignore */ }
        }

        /// <summary>Called from Revit's thread.</summary>
        public void NotifyDocumentChanged() => OnUi(() =>
        {
            if (!_ready || _web?.CoreWebView2 == null) return;
            Post(new Dictionary<string, object> { ["type"] = "event", ["event"] = "documentChanged" });
        });

        private void Post(object msg)
        {
            try { _web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(msg, Json.Options)); }
            catch (Exception ex) { Debug.WriteLine(ex); }
        }

        private async void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            JsonElement msg;
            try { using var d = JsonDocument.Parse(e.WebMessageAsJson); msg = d.RootElement.Clone(); }
            catch { return; }
            var id = msg.TryGetProperty("id", out var idEl) ? idEl.Clone() : default;
            var type = msg.Str("type");
            try
            {
                object result = await Handle(type, msg);
                Post(new Dictionary<string, object> { ["type"] = "reply", ["id"] = id.ValueKind == JsonValueKind.Undefined ? null : id, ["ok"] = true, ["result"] = result });
            }
            catch (Exception ex)
            {
                Post(new Dictionary<string, object> { ["type"] = "reply", ["id"] = id.ValueKind == JsonValueKind.Undefined ? null : id, ["ok"] = false, ["error"] = Describe(ex) });
            }
        }

        private static string Describe(Exception ex)
        {
            while (ex is AggregateException a && a.InnerException != null) ex = a.InnerException;
            while (ex is System.Reflection.TargetInvocationException t && t.InnerException != null) ex = t.InnerException;
            return ex.Message;
        }

        private async Task<object> Handle(string type, JsonElement msg)
        {
            switch (type)
            {
                case "hello":
                    return new Dictionary<string, object>
                    {
                        ["host"] = "revit",
                        ["version"] = App.Version,
                        ["revit"] = App.RevitVersion,
                        ["webview2"] = WebView2Assemblies.LoadedFrom,
                        ["browser"] = _web?.CoreWebView2?.Environment?.BrowserVersionString,
                        ["url"] = Url,
                        ["compatibleRendering"] = Settings.Load().CompatibleRendering,
                        ["update"] = Updater.Status(),
                        ["features"] = new[] { "drape", "masses", "shapes", "building", "adjust" },
                    };
                case "getModel":
                    return await App.Instance.Jobs.Run(app => ModelInfo.Get(app));
                case "chunk":
                    return _files.Chunk(msg);
                case "pickFolder":
                    {
                        using var dlg = new FolderBrowserDialog { Description = "Folder for the site files (aerial, DXF)", UseDescriptionForTitle = true, ShowNewFolderButton = true };
                        var start = msg.Str("start");
                        if (!string.IsNullOrEmpty(start) && Directory.Exists(start)) dlg.InitialDirectory = start;
                        return dlg.ShowDialog(_form) == DialogResult.OK ? dlg.SelectedPath : null;
                    }
                case "openFolder":
                    {
                        var f = msg.Str("path");
                        if (!string.IsNullOrEmpty(f) && Directory.Exists(f)) OpenExternal(f);
                        return true;
                    }
                case "openUrl":
                    OpenExternal(msg.Str("url"));
                    return true;
                case "import":
                    {
                        var files = _files;
                        var result = await App.Instance.Jobs.Run(app => Importer.Run(app, msg, files));
                        _files.Clear();
                        return result;
                    }
                case "getBuilding":
                    return await App.Instance.Jobs.Run(app => BuildingExport.Get(app, msg));
                case "select":
                    return await App.Instance.Jobs.Run(app => ModelInfo.Select(app, msg));
                case "checkUpdate":
                    return await Updater.Check(force: true);
                case "installUpdate":
                    return await Updater.Install();
                case "setRendering":
                    {
                        var s = Settings.Load(); s.CompatibleRendering = msg.Bool("compatible"); s.Save();
                        return new Dictionary<string, object> { ["compatibleRendering"] = s.CompatibleRendering, ["restart"] = true };
                    }
                case "setUrl":
                    {
                        // Developer option: point the window at another copy of the web app (blank = default).
                        var s = Settings.Load(); s.Url = msg.Str("url"); s.Save();
                        _web.Source = new Uri(Url);
                        return true;
                    }
                default:
                    throw new InvalidOperationException("Unknown request: " + type);
            }
        }
    }

    /// <summary>Binary files from the page arrive base64-encoded in chunks and are kept in a temp folder until imported.</summary>
    internal class Files
    {
        private readonly Dictionary<string, string> _paths = new();
        private readonly string _dir = Path.Combine(Path.GetTempPath(), "ContoursToRevit");

        public object Chunk(JsonElement msg)
        {
            var fid = msg.Str("fid");
            if (string.IsNullOrEmpty(fid) || fid.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) throw new ArgumentException("bad file id");
            var index = msg.Int("i");
            Directory.CreateDirectory(_dir);
            var path = Path.Combine(_dir, fid);
            var bytes = Convert.FromBase64String(msg.Str("b64") ?? "");
            using (var fs = new FileStream(path, index == 0 ? FileMode.Create : FileMode.Append, FileAccess.Write))
                fs.Write(bytes, 0, bytes.Length);
            _paths[fid] = path;
            return new Dictionary<string, object> { ["fid"] = fid, ["bytes"] = new FileInfo(path).Length };
        }

        public string Get(string fid) => fid != null && _paths.TryGetValue(fid, out var p) && File.Exists(p) ? p : throw new FileNotFoundException("file not received: " + fid);

        public void Clear()
        {
            foreach (var p in _paths.Values) { try { File.Delete(p); } catch { /* ignore */ } }
            _paths.Clear();
        }
    }
}
