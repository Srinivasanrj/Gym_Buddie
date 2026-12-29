param([string]$Notes)
# Started by mixer.ts, on the user's own Windows computer only. It turns the other sounds down while the buddy talks, and back up afterwards.
# It reads one order per line, and stops when the server does.
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Globalization; using System.IO; using System.Runtime.InteropServices; using System.Threading;
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevices { int All(int flow, int mask, out IntPtr list); int Default(int flow, int role, out IDevice device); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDevice { int Activate(ref Guid id, int context, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object result); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IManager { int A(IntPtr g, int f, out IntPtr p); int B(IntPtr g, int f, out IntPtr p); int Sessions(out ISessions list); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessions { int Count(out int n); int Get(int i, [MarshalAs(UnmanagedType.IUnknown)] out object session); }
[Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IControl { int A(out int s); int B(out IntPtr p); int C(IntPtr a, IntPtr b); int D(out IntPtr p); int E(IntPtr a, IntPtr b); int F(out Guid g); int G(IntPtr a, IntPtr b); int H(IntPtr a); int I(IntPtr a); int Id([MarshalAs(UnmanagedType.LPWStr)] out string s); int Instance([MarshalAs(UnmanagedType.LPWStr)] out string s); int Process(out int pid); }
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVolume { int Set(float v, ref Guid context); int Get(out float v); }
[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMeter { int Peak(out float p); }

public static class Mixer {
  const float Quiet = 0.15f, Audible = 0.002f;
  const int Recent = 3000, Forgotten = 10000; // milliseconds: still counts as playing; the page has gone away without a word
  class Lowered { public float Was, Last; }
  static readonly object gate = new object();
  static readonly Dictionary<string, long> heard = new Dictionary<string, long>();
  static readonly Dictionary<string, Lowered> lowered = new Dictionary<string, Lowered>();
  static readonly Dictionary<int, string> names = new Dictionary<int, string>();
  static readonly Dictionary<string, float> normal = new Dictionary<string, float>(); // how loud each program was before
  static readonly HashSet<string> seen = new HashSet<string>();
  static readonly Stopwatch clock = Stopwatch.StartNew();
  static string notes, page = ""; static bool talking, outside; static long renewed, ended = -10000; static Guid none = Guid.Empty;
  static System.Media.SoundPlayer player;
  static int me = Process.GetCurrentProcess().Id;

  [DllImport("iphlpapi.dll")] static extern int GetExtendedTcpTable(IntPtr table, ref int size, bool order, int family, int kind, int reserved);
  static int Port(byte[] b, int at) { return (b[at] << 8) + b[at + 1]; }
  // Which program the page runs in, from the connection it asks through.
  static string Program(int port) {
    foreach (int family in new int[] { 2, 23 }) {
      int size = 0; GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, 5, 0);
      size += 4096; IntPtr p = Marshal.AllocHGlobal(size);
      try {
        if (GetExtendedTcpTable(p, ref size, false, family, 5, 0) != 0) continue;
        byte[] b = new byte[size]; Marshal.Copy(p, b, 0, size);
        int rows = BitConverter.ToInt32(b, 0), row = family == 2 ? 24 : 56, local = family == 2 ? 8 : 20, pid = family == 2 ? 20 : 52;
        for (int i = 0; i < rows; i++) { int at = 4 + i * row; if (Port(b, at + local) == port) { string n = Name(BitConverter.ToInt32(b, at + pid)); if (n != "") return n; } }
      } finally { Marshal.FreeHGlobal(p); }
    }
    return "";
  }
  static string Name(int pid) { string n; if (pid == 0) return ""; if (names.TryGetValue(pid, out n)) return n; try { n = Process.GetProcessById(pid).ProcessName; } catch { n = ""; } if (names.Count > 500) names.Clear(); names[pid] = n; return n; }

  static void Look() {
    IDevice device; if (((IDevices)(object)new Devices()).Default(0, 1, out device) != 0) return;
    Guid id = typeof(IManager).GUID; object manager; if (device.Activate(ref id, 23, IntPtr.Zero, out manager) != 0) return;
    ISessions all; ((IManager)manager).Sessions(out all); int n; all.Count(out n); long now = clock.ElapsedMilliseconds; bool changed = false;
    for (int i = 0; i < n; i++) {
      object s; if (all.Get(i, out s) != 0) continue;
      IControl c = (IControl)s; IVolume v = (IVolume)s; int pid; c.Process(out pid);
      if (pid == 0 || pid == me) continue; // the system's own sounds, and the buddy
      string key, kind, name = Name(pid); c.Instance(out key); c.Id(out kind); float at, peak; v.Get(out at); ((IMeter)s).Peak(out peak);
      float was; if (seen.Add(key) && normal.TryGetValue(kind, out was) && Math.Abs(at - was * Quiet) < 0.02f) { v.Set(was, ref none); at = was; } // a new sound that began at the low volume
      bool buddy = name == page && !outside && (talking || now - ended < 500); // that is the voice, not music
      if (peak > Audible && !buddy) heard[key] = now;
      Lowered l; bool known = lowered.TryGetValue(key, out l); long last;
      if (!known && talking && !(name == page && !outside) && heard.TryGetValue(key, out last) && now - last < Recent && at > 0) { l = new Lowered(); l.Was = l.Last = at; lowered[key] = l; known = true; if (!normal.TryGetValue(kind, out was) || was != at) { normal[kind] = at; changed = true; } }
      if (!known) continue;
      if (Math.Abs(at - l.Last) > 0.02f) { lowered.Remove(key); continue; } // the user moved it, so it stays there
      bool down = talking && !(name == page && !outside); float goal = down ? l.Was * Quiet : l.Was, step = l.Was * (down ? 0.2f : 0.06f);
      float next = Math.Abs(goal - at) <= step ? goal : at + (goal > at ? step : -step);
      if (next != at) v.Set(next, ref none);
      l.Last = next; if (!down && next == l.Was) lowered.Remove(key);
    }
    if (heard.Count > 500) heard.Clear(); if (seen.Count > 5000) seen.Clear();
    if (changed) Remember();
  }
  // Windows keeps a program's volume, also for its next sound. So what it was before is written down, in case this is stopped while the music is low.
  static void Remember() {
    List<string> lines = new List<string>(); foreach (KeyValuePair<string, float> l in normal) lines.Add(l.Key + "\t" + l.Value.ToString("R", CultureInfo.InvariantCulture));
    try { File.WriteAllLines(notes, lines.ToArray()); } catch { }
  }
  static void Watch() {
    while (true) {
      bool busy;
      lock (gate) {
        if (talking && clock.ElapsedMilliseconds - renewed > Forgotten) Up();
        try { Look(); } catch { } // a program closed at this moment
        busy = talking || lowered.Count > 0;
      }
      Thread.Sleep(busy ? 25 : 100);
    }
  }
  static void Up() { if (talking) ended = clock.ElapsedMilliseconds; talking = false; }
  static bool Down(int port, bool inside) {
    long now = clock.ElapsedMilliseconds; renewed = now;
    if (!talking) {
      page = Program(port); outside = false;
      if (!inside && page != "") { Playing(now); }
      talking = true;
    } else if (inside) outside = false;
    try { Look(); } catch { }
    return outside;
  }
  // Whether music comes from the program the page is in. Then the page cannot speak up without the music, so the buddy speaks from here.
  static void Playing(long now) {
    foreach (KeyValuePair<string, long> h in heard) if (now - h.Value < Recent && h.Key.IndexOf("\\" + page + ".exe", StringComparison.OrdinalIgnoreCase) >= 0) outside = true;
  }
  static void Hush() { if (player != null) { player.Stop(); player.Dispose(); player = null; } }
  public static void Run(string file) {
    notes = file;
    try { foreach (string line in File.ReadAllLines(notes)) { string[] p = line.Split('\t'); normal[p[0]] = float.Parse(p[1], CultureInfo.InvariantCulture); } } catch { }
    Thread t = new Thread(Watch); t.IsBackground = true; t.SetApartmentState(ApartmentState.MTA); t.Start();
    TextReader orders = new StreamReader(Console.OpenStandardInput(), System.Text.Encoding.ASCII, false, 65536);
    Console.WriteLine("ready"); string order;
    while ((order = orders.ReadLine()) != null) {
      string answer = "ok";
      try {
        string[] p = order.Split(' ');
        if (p[0] == "down") lock (gate) answer = Down(int.Parse(p[1]), p[2] == "1") ? "outside" : "here";
        else if (p[0] == "up") lock (gate) Up();
        else if (p[0] == "hush") Hush();
        else if (p[0] == "say") { Hush(); player = new System.Media.SoundPlayer(new MemoryStream(Convert.FromBase64String(p[1]))); player.Load(); player.Play(); }
      } catch (Exception e) { answer = "error " + e.GetType().Name; }
      Console.WriteLine(answer);
    }
    Hush(); lock (gate) Up();
    for (int i = 0; i < 80; i++) { lock (gate) if (lowered.Count == 0) break; Thread.Sleep(25); }
  }
}
'@
[Mixer]::Run($Notes)
