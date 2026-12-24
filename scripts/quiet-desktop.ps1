# Windows side of scripts/quiet-run.mjs and scripts/window-watch.mjs. Do not call directly.
# ASCII only: Windows PowerShell 5.1 reads this as Shift_JIS, and a Japanese comment can swallow its line break.
param([Parameter(Mandatory)][ValidateSet('run', 'watch')][string]$Mode, [int]$Seconds = 60, [int]$Parent = 0)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class QuietDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct STARTUPINFO {
    public int cb; public string reserved; public string desktop; public string title;
    public int x, y, xSize, ySize, xChars, yChars, fill, flags;
    public short showWindow, reserved2; public IntPtr reserved3, stdIn, stdOut, stdErr;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct PROCESS_INFORMATION { public IntPtr process, thread; public int processId, threadId; }
  [StructLayout(LayoutKind.Sequential)]
  struct JOB_LIMITS {
    public long perProcessTime, perJobTime; public uint flags; public UIntPtr minSet, maxSet;
    public uint activeProcesses; public UIntPtr affinity; public uint priority, scheduling;
    public ulong io1, io2, io3, io4, io5, io6; public UIntPtr processMemory, jobMemory, peakProcess, peakJob;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct PROCESSENTRY {
    public uint size, usage, pid; public UIntPtr heap; public uint module, threads, parent; public int priority; public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe;
  }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int left, top, right, bottom; }
  delegate bool EnumProc(IntPtr window, IntPtr arg);

  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CreateProcessW(string app, StringBuilder command, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
  [DllImport("kernel32.dll")] static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObjectW(IntPtr security, IntPtr name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref JOB_LIMITS info, int size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll", SetLastError = true)] static extern uint WaitForMultipleObjects(uint count, IntPtr[] handles, bool all, uint ms);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Ansi)] static extern bool Process32First(IntPtr snapshot, ref PROCESSENTRY entry);
  [DllImport("kernel32.dll", CharSet = CharSet.Ansi)] static extern bool Process32Next(IntPtr snapshot, ref PROCESSENTRY entry);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr arg);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out RECT rect);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int kind, out int value, int size);

  static IntPtr OpenParent(int pid) {
    IntPtr handle = OpenProcess(0x100000, false, pid); // SYNCHRONIZE
    if (handle == IntPtr.Zero) throw new Win32Exception();
    return handle;
  }

  public static int Run(string command, int parentPid) {
    IntPtr parent = OpenParent(parentPid);
    IntPtr desktop = CreateDesktopW("kirameki-quiet", IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
    if (desktop == IntPtr.Zero) throw new Win32Exception();
    IntPtr job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
    if (job == IntPtr.Zero) throw new Win32Exception();
    JOB_LIMITS limits = new JOB_LIMITS(); limits.flags = 0x2000; // KILL_ON_JOB_CLOSE
    if (!SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(JOB_LIMITS)))) throw new Win32Exception();

    STARTUPINFO si = new STARTUPINFO();
    si.cb = Marshal.SizeOf(typeof(STARTUPINFO)); si.desktop = "kirameki-quiet"; si.flags = 0x100; // USESTDHANDLES
    si.stdIn = GetStdHandle(-10); si.stdOut = GetStdHandle(-11); si.stdErr = GetStdHandle(-12);
    foreach (IntPtr h in new IntPtr[] { si.stdIn, si.stdOut, si.stdErr }) SetHandleInformation(h, 1, 1);
    PROCESS_INFORMATION pi;
    // SUSPENDED | CREATE_NO_WINDOW
    if (!CreateProcessW(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, true, 0x4 | 0x08000000, IntPtr.Zero, null, ref si, out pi)) throw new Win32Exception();
    if (!AssignProcessToJobObject(job, pi.process)) { int e = Marshal.GetLastWin32Error(); TerminateProcess(pi.process, 1); throw new Win32Exception(e); }
    ResumeThread(pi.thread);
    // The caller may be killed first: then close the job so nothing is left behind.
    uint done = WaitForMultipleObjects(2, new IntPtr[] { pi.process, parent }, false, 0xFFFFFFFF);
    if (done == 0xFFFFFFFF) throw new Win32Exception();
    uint code = 1;
    if (done == 0 && !GetExitCodeProcess(pi.process, out code)) throw new Win32Exception();
    CloseHandle(job);
    return unchecked((int)code);
  }

  static Dictionary<uint, PROCESSENTRY> Processes() {
    Dictionary<uint, PROCESSENTRY> all = new Dictionary<uint, PROCESSENTRY>();
    IntPtr snapshot = CreateToolhelp32Snapshot(2, 0);
    PROCESSENTRY e = new PROCESSENTRY(); e.size = (uint)Marshal.SizeOf(typeof(PROCESSENTRY));
    for (bool ok = Process32First(snapshot, ref e); ok; ok = Process32Next(snapshot, ref e)) all[e.pid] = e;
    CloseHandle(snapshot);
    return all;
  }

  static string Chain(uint pid, Dictionary<uint, PROCESSENTRY> all) {
    List<string> names = new List<string>();
    PROCESSENTRY e;
    for (int i = 0; i < 12 && pid != 0 && all.TryGetValue(pid, out e); i++) { names.Add(e.exe + ":" + pid); pid = e.parent; }
    return string.Join(" < ", names.ToArray());
  }

  // Window titles are never read: they can hold private text.
  public static void Watch(int seconds, int parentPid) {
    IntPtr parent = OpenParent(parentPid);
    HashSet<IntPtr> seen = new HashSet<IntPtr>();
    IntPtr front = IntPtr.Zero; bool first = true;
    DateTime end = DateTime.UtcNow.AddSeconds(seconds);
    while (DateTime.UtcNow < end && WaitForSingleObject(parent, 0) != 0) {
      List<string> rows = new List<string>();
      Dictionary<uint, PROCESSENTRY> all = null;
      List<IntPtr> open = new List<IntPtr>();
      EnumWindows(delegate(IntPtr w, IntPtr a) {
        int cloaked; RECT r;
        if (IsWindowVisible(w) && GetWindowRect(w, out r) && r.right > r.left && r.bottom > r.top
          && !(DwmGetWindowAttribute(w, 14, out cloaked, 4) == 0 && cloaked != 0)) open.Add(w);
        return true;
      }, IntPtr.Zero);
      IntPtr now = GetForegroundWindow();
      foreach (IntPtr w in open) {
        if (!seen.Add(w)) continue;
        if (all == null) all = Processes();
        rows.Add(Row(first ? "already" : "opened", w, all));
      }
      if (now != front && now != IntPtr.Zero) {
        if (all == null) all = Processes();
        rows.Add(Row("front", now, all)); front = now;
      }
      foreach (string row in rows) Console.Out.WriteLine(row);
      if (first) Console.Out.WriteLine("ready");
      Console.Out.Flush();
      first = false;
      System.Threading.Thread.Sleep(50);
    }
  }
  static string Row(string kind, IntPtr w, Dictionary<uint, PROCESSENTRY> all) {
    uint pid; RECT r; GetWindowThreadProcessId(w, out pid); GetWindowRect(w, out r);
    return string.Join("\t", new string[] { kind, DateTime.Now.ToString("HH:mm:ss.fff"), r.left + "," + r.top + "," + (r.right - r.left) + "x" + (r.bottom - r.top), Chain(pid, all) });
  }
}
'@
if ($Mode -eq 'run') { exit [QuietDesktop]::Run($env:NL_QUIET_COMMAND, $Parent) }
[QuietDesktop]::Watch($Seconds, $Parent)
