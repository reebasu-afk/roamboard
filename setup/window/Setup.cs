// The setup window: shows setup.html in the Edge engine that Windows already has, and does what the page asks for.
// The installing itself is done by the installer file that started this program: it is run once more, silently, with the
// chosen folder. Exit code 0: finished or closed. 3: this window cannot be shown here, so the installer shows its plain pages.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

static class Program {
  [STAThread]
  static int Main(string[] a) {
    // Setup.exe <installer> <version> <bytes written by a full install> <bytes needed on disk>
    if (a.Length < 4) return 3;
    try {
      if (CoreWebView2Environment.GetAvailableBrowserVersionString() == null) return 3;
      Application.EnableVisualStyles();
      using (var w = new SetupWindow(a[0], a[1], long.Parse(a[2]), long.Parse(a[3]))) { Application.Run(w); return w.Code; }
    } catch (Exception e) { Debug.WriteLine(e); return 3; }
  }
}

// What is known about folders and the copy that is already installed. No window needed.
static class Place {
  public const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Roamboard";
  public static readonly string Usual = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Roamboard");
  public static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Roamboard");
  public static readonly string Shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Roamboard.lnk");

  public static string Installed() {
    using (var k = Registry.CurrentUser.OpenSubKey(Key)) {
      if (k == null) return null;
      var d = k.GetValue("InstallLocation") as string; if (string.IsNullOrEmpty(d)) d = Usual; // versions up to 0.8.3 did not note it
      return File.Exists(Path.Combine(d, "Roamboard.exe")) ? d : null;
    }
  }

  // Always a folder of its own, so that removing the app can never touch anything else.
  public static string Own(string picked) {
    var d = picked.TrimEnd('\\', '/');
    return string.Equals(Path.GetFileName(d), "Roamboard", StringComparison.OrdinalIgnoreCase) ? d : Path.Combine(d + "\\", "Roamboard");
  }

  // Null when the folder can be used, otherwise a sentence for the person.
  public static string Problem(string dir, long need) {
    try {
      if (!Path.IsPathRooted(dir) || dir.Length < 4 || dir.Length > 150) return "Please choose a folder with a shorter, full path.";
      if (Directory.Exists(dir) && !File.Exists(Path.Combine(dir, "Roamboard.exe")) && Directory.EnumerateFileSystemEntries(dir).Any()) return "That Roamboard folder already holds other files. Please choose another one.";
      var up = dir; while (up != null && !Directory.Exists(up)) { if (File.Exists(up)) return "There is already a file with that name. Please choose another folder."; up = Path.GetDirectoryName(up); }
      if (up == null) return "That drive is not there. Please choose another folder.";
      var probe = Path.Combine(up, "roamboard-" + Guid.NewGuid().ToString("N") + ".tmp");
      using (new FileStream(probe, FileMode.CreateNew, FileAccess.Write, FileShare.None, 16, FileOptions.DeleteOnClose)) { }
      if (Free(dir) is long f && f < need) return "There is not enough space there. Roamboard needs " + Size(need) + ".";
      return null;
    } catch (UnauthorizedAccessException) { return "Windows does not let your account write there. Please choose another folder."; }
    catch (Exception) { return "That folder cannot be used. Please choose another one."; }
  }

  static long? Free(string dir) { try { return new DriveInfo(Path.GetPathRoot(dir)).AvailableFreeSpace; } catch { return null; } } // a network folder has no drive
  public static string Size(long b) => b >= 1L << 30 ? Math.Round(b / (double)(1L << 30)) + " GB" : Math.Round(b / (double)(1L << 20)) + " MB";

  public static List<string[]> Offers(string installed, long need) {
    var l = new List<string[]>();
    if (installed != null && !Same(installed, Usual)) l.Add(new[] { installed, "Where it is now" });
    l.Add(new[] { Usual, installed != null && Same(installed, Usual) ? "Where it is now" : "Recommended, for your account only" });
    if (l.Count == 1) foreach (var d in DriveInfo.GetDrives()) try {
      if (d.DriveType != DriveType.Fixed || !d.IsReady || Same(d.Name, Path.GetPathRoot(Usual)) || d.AvailableFreeSpace < need * 4) continue;
      var p = d.Name + @"Apps\Roamboard"; if (Problem(p, need) != null) continue;
      l.Add(new[] { p, Size(d.AvailableFreeSpace) + " free" }); break;
    } catch (Exception) { /* a drive that went away */ }
    return l;
  }
  public static bool Same(string a, string b) => string.Equals(a.TrimEnd('\\'), b.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
}

sealed class SetupWindow : Form {
  const int W = 860, H = 556;
  readonly string installer, version; readonly long writes, need;
  readonly WebView2 web = new WebView2(); readonly JavaScriptSerializer json = new JavaScriptSerializer();
  readonly string temp = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web"), trial = Environment.GetEnvironmentVariable("ROAMBOARD_SETUP_TRIAL");
  readonly Stopwatch clock = Stopwatch.StartNew();
  readonly bool glass = Environment.OSVersion.Version.Build >= 22621;
  bool busy, shown; string installed, target;
  public int Code = 3;

  public SetupWindow(string installer, string version, long writes, long need) {
    this.installer = installer; this.version = version; this.writes = writes; this.need = need;
    Text = "Roamboard Setup"; Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); AutoScaleMode = AutoScaleMode.None;
    FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = ControlBox = false; StartPosition = FormStartPosition.Manual; BackColor = glass ? Color.Black : Color.FromArgb(11, 31, 42); Opacity = 0; // unseen until the page has been drawn
    web.Dock = DockStyle.Fill; web.DefaultBackgroundColor = glass ? Color.Transparent : BackColor; Controls.Add(web);
  }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    int on = 1, round = 2, acrylic = 3;
    DwmSetWindowAttribute(Handle, 20, ref on, 4); DwmSetWindowAttribute(Handle, 33, ref round, 4); // dark, rounded corners
    if (glass) { var m = new Margins { L = -1, R = -1, T = -1, B = -1 }; DwmExtendFrameIntoClientArea(Handle, ref m); DwmSetWindowAttribute(Handle, 38, ref acrylic, 4); }
    var s = Screen.FromPoint(Cursor.Position).WorkingArea; SetWindowPos(Handle, IntPtr.Zero, s.X, s.Y, 0, 0, 0x15); // go to that screen first: its scale decides the size
    int w = Scale(W), h = Scale(H); SetWindowPos(Handle, IntPtr.Zero, s.X + (s.Width - w) / 2, s.Y + (s.Height - h) / 2, w, h, 0x34);
  }
  // The page is enlarged by the scale of the screen and also by Windows' text size setting, which only the page can tell.
  double text = 1;
  int Scale(int v) => (int)Math.Round(v * text * GetDpiForWindow(Handle) / 96.0);
  void Enlarge(double page) {
    var t = Math.Max(1, Math.Min(2.25, page * 96 / GetDpiForWindow(Handle))); if (Math.Abs(t - text) < 0.01) return; text = t;
    var s = Screen.FromHandle(Handle).WorkingArea; var fit = Math.Min(1, Math.Min(s.Width / (double)Scale(W), s.Height / (double)Scale(H))); text *= fit;
    int w = Scale(W), h = Scale(H); SetWindowPos(Handle, IntPtr.Zero, s.X + (s.Width - w) / 2, s.Y + (s.Height - h) / 2, w, h, 0x14);
  }

  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x83 && m.WParam != IntPtr.Zero) { m.Result = IntPtr.Zero; return; } // no title bar or border: the page is the whole window
    if (m.Msg == 0x2E0) { var r = (Rect)Marshal.PtrToStructure(m.LParam, typeof(Rect)); SetWindowPos(Handle, IntPtr.Zero, r.L, r.T, Scale(W), Scale(H), 0x14); return; } // moved to a screen with another scale
    base.WndProc(ref m);
  }

  protected override async void OnLoad(EventArgs e) {
    base.OnLoad(e);
    try {
      installed = Place.Installed();
      var env = await CoreWebView2Environment.CreateAsync(null, temp); await web.EnsureCoreWebView2Async(env);
      var c = web.CoreWebView2; var s = c.Settings;
      s.AreDefaultContextMenusEnabled = s.AreDevToolsEnabled = s.IsZoomControlEnabled = s.IsStatusBarEnabled = s.AreBrowserAcceleratorKeysEnabled = s.IsPinchZoomEnabled = s.IsSwipeNavigationEnabled = false;
      try { s.IsNonClientRegionSupportEnabled = true; } catch (Exception) { /* an older engine: the page asks for the drag instead */ }
      c.NewWindowRequested += (_, x) => x.Handled = true; c.WebMessageReceived += Heard; c.ProcessFailed += (_, x) => { if (!busy) { Code = shown ? 0 : 3; Close(); } };
      using (var r = new StreamReader(typeof(SetupWindow).Assembly.GetManifestResourceStream("setup.html"))) web.NavigateToString(r.ReadToEnd());
      await Task.Delay(15000); if (!shown) Close(); // the plain pages take over
    } catch (Exception) { Close(); }
  }

  void Tell(object o) { if (!IsDisposed && web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(json.Serialize(o)); }

  async void Heard(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
    var m = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson); string S(string k) => m.TryGetValue(k, out var v) ? v as string : null; bool B(string k) => m.TryGetValue(k, out var v) && v is bool b && b;
    try {
      switch (S("cmd")) {
        case "scale": Enlarge(Convert.ToDouble(m["v"])); break;
        case "ready": Ready(); break;
        case "drawn": shown = true; Code = 0; Opacity = 1; Activate(); web.Focus(); if (trial != null) await Trial(); break;
        case "min": WindowState = FormWindowState.Minimized; break;
        case "close": Close(); break;
        case "drag": ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); break;
        case "check": Check(S("dir")); break;
        case "browse": BeginInvoke((Action)(() => Browse(S("dir")))); break; // not from inside the page's own message
        case "install": if (!busy) await Install(Place.Own(S("dir")), S("look"), S("side"), B("desk"), B("close")); break;
        case "open": Process.Start(new ProcessStartInfo(Path.Combine(target, "Roamboard.exe")) { WorkingDirectory = target, UseShellExecute = true }); Close(); break;
      }
    } catch (Exception x) { busy = false; Tell(new { fail = x.Message }); }
  }

  void Ready() {
    string look = "night", side = "bottom";
    try { // an update starts from what is already set in the app
      var i = new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(Place.Data, "index.json")));
      var ui = (Dictionary<string, object>)((Dictionary<string, object>)i["settings"])["ui"];
      if (ui.TryGetValue("look", out var l)) look = (string)l; if (ui.TryGetValue("dock", out var d)) side = (string)d;
    } catch (Exception) { /* a new computer */ }
    Tell(new { init = new { look, side, desk = installed == null || File.Exists(Place.Shortcut), dir = installed ?? Place.Usual, dirs = Place.Offers(installed, need), installed = installed != null, glass } });
  }

  void Check(string dir) { var p = Place.Problem(dir, need); Tell(new { ok = p == null, say = p ?? (installed != null && !Place.Same(installed, dir) ? "Roamboard moves here from its current folder." : "") }); }

  void Browse(string from) {
    var picker = new FileFolderPicker(); while (!string.IsNullOrEmpty(from) && !Directory.Exists(from)) from = Path.GetDirectoryName(from);
    var d = picker.Show(Handle, from); if (d != null) Tell(new { dir = Place.Own(d) });
  }

  async Task Install(string dir, string look, string side, bool desk, bool closeFirst) {
    busy = true; target = dir;
    try {
      var bad = Place.Problem(dir, need); if (bad != null) { Tell(new { title = "That folder does not work", fail = bad }); return; }
      var open = Process.GetProcessesByName("Roamboard").Where((p) => { try { return p.SessionId == Process.GetCurrentProcess().SessionId; } catch { return false; } }).ToList();
      if (open.Count > 0) {
        if (!closeFirst) { Tell(new { title = "Roamboard is open", fail = "It has to close for a moment. It saves your boards first.", close = true }); return; }
        foreach (var p in open) try { p.CloseMainWindow(); } catch { /* has already gone */ }
        var until = DateTime.UtcNow.AddSeconds(20); while (open.Any(Alive) && DateTime.UtcNow < until) await Task.Delay(150);
        if (open.Any(Alive)) { Tell(new { title = "Roamboard is still open", fail = "Please close it yourself, then try again.", close = true }); return; }
      }
      // /D has to come last and takes everything after it, so it must not be quoted.
      using (var p = Process.Start(new ProcessStartInfo(installer, "/S " + (desk ? "/DESK" : "/NODESK") + " /D=" + dir) { UseShellExecute = false })) {
        var h = p.Handle; // kept open, so that the numbers can still be read at the very end
        while (!p.HasExited) { if (GetProcessIoCounters(h, out var io)) Tell(new { p = Math.Min(97.0, io.WriteBytes * 100.0 / writes) }); await Task.Delay(60); }
        string got = null; try { got = FileVersionInfo.GetVersionInfo(Path.Combine(dir, "Roamboard.exe")).FileVersion; } catch (FileNotFoundException) { }
        if (p.ExitCode != 0 || got == null || !got.StartsWith(version)) { Tell(new { title = "Roamboard was not installed", fail = "Windows stopped it part way. Your boards are safe. You can try again, or choose another folder." }); return; }
      }
      Directory.CreateDirectory(Place.Data); File.WriteAllText(Path.Combine(Place.Data, "setup.json"), json.Serialize(new { look, dock = side })); // the app takes it over when it starts
      installed = dir; Tell(new { done = true });
    } finally { busy = false; }
  }
  static bool Alive(Process p) { try { return !p.HasExited; } catch { return false; } }

  protected override void OnFormClosing(FormClosingEventArgs e) { if (busy && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; base.OnFormClosing(e); }
  protected override void OnFormClosed(FormClosedEventArgs e) {
    // The engine's processes hold files in the temporary folder. Wait for them, so that nothing stays behind.
    try { var p = web.CoreWebView2 == null ? null : Process.GetProcessById((int)web.CoreWebView2.BrowserProcessId); web.Dispose(); p?.WaitForExit(4000); Directory.Delete(temp, true); } catch (Exception) { }
    base.OnFormClosed(e);
  }

  // ROAMBOARD_SETUP_TRIAL=<folder>: go through the whole setup by itself, with a picture of the page at every step.
  // Only the page itself: a picture of the screen could show other windows.
  async Task Trial() {
    Directory.CreateDirectory(trial); var log = new List<string> { "shown after " + clock.ElapsedMilliseconds + " ms, engine " + web.CoreWebView2.Environment.BrowserVersionString + ", glass " + glass + ", scale " + GetDpiForWindow(Handle) };
    async Task<string> Js(string s) => await web.CoreWebView2.ExecuteScriptAsync(s);
    async Task Shot(string n, int wait) { await Task.Delay(wait); using (var f = File.Create(Path.Combine(trial, n + ".png"))) await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, f); log.Add(clock.ElapsedMilliseconds + " " + n + " " + await Js("document.querySelector('.now').innerText")); File.WriteAllLines(Path.Combine(trial, "log.txt"), log); }
    await Js("window.fr=[];(function f(t){fr.push(t);requestAnimationFrame(f)})(performance.now())");
    await Shot("1-surface", 6000); await Js("document.querySelector('#p0 [data-to]').click()"); await Shot("2-toolbar", 3000); await Js("document.querySelector('#p1 [data-to=\"2\"]').click()"); await Shot("3-folder", 3000);
    log.Add("frames, ms, worst 5: " + await Js("(()=>{const d=fr.slice(1).map((t,i)=>t-fr[i]).slice(5).sort((a,b)=>b-a);return JSON.stringify([d[d.length>>1],...d.slice(0,5)])})()"));
    await Js("document.querySelector('#install').click()");
    for (var i = 0; i < 90; i++) { await Shot(i == 1 ? "4-drawing" : "5-later", 700); var step = await Js("document.body.dataset.step"); if (step == "\"5\"") { await Shot("problem", 500); return; } if (step == "\"4\"") break; }
    await Shot("6-done", 1500); await Js("document.querySelector('#open').click()");
  }

  [StructLayout(LayoutKind.Sequential)] struct Margins { public int L, R, T, B; }
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct IoCounters { public ulong Reads, Writes, Others, ReadBytes, WriteBytes, OtherBytes; }
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int k, ref int v, int n);
  [DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref Margins m);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint f);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("kernel32.dll")] static extern bool GetProcessIoCounters(IntPtr h, out IoCounters c);
}

// Windows' own "Select folder" window. The framework only offers the old tree.
sealed class FileFolderPicker {
  public string Show(IntPtr owner, string from) {
    var d = (IFileOpenDialog)new FileOpenDialogClass();
    try {
      d.GetOptions(out var o); d.SetOptions(o | 0x20 | 0x40); d.SetTitle("Where should Roamboard be installed?"); // folders only, real ones
      if (!string.IsNullOrEmpty(from)) { var id = typeof(IShellItem).GUID; if (SHCreateItemFromParsingName(from, IntPtr.Zero, ref id, out var at) == 0) d.SetFolder(at); }
      if (d.Show(owner) != 0) return null;
      d.GetResult(out var r); r.GetDisplayName(0x80058000, out var p); return p;
    } finally { Marshal.ReleaseComObject(d); }
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string path, IntPtr ctx, ref Guid id, out IShellItem item);
  [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")] class FileOpenDialogClass { }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IShellItem { void BindToHandler(); void GetParent(); void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name); void GetAttributes(); void Compare(); }
  [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFileOpenDialog {
    [PreserveSig] int Show(IntPtr owner); void SetFileTypes(); void SetFileTypeIndex(); void GetFileTypeIndex(); void Advise(); void Unadvise(); void SetOptions(uint o); void GetOptions(out uint o); void SetDefaultFolder(IShellItem i); void SetFolder(IShellItem i); void GetFolder(); void GetCurrentSelection(); void SetFileName(); void GetFileName(); void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel(); void SetFileNameLabel(); void GetResult(out IShellItem i);
  }
}
