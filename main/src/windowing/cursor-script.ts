/**
 * The Windows PowerShell script that keeps the mouse at its place and its clicks from every window. For the line `hold`
 * it does so until the line `free`, or for 2 seconds, and then puts the mouse where the user moved it meanwhile. It
 * answers each line, and ends when its input closes. `~` stands for a double quote, which Windows would need escaped on
 * the command line. The thread waits for messages, not for a time, since Windows holds each move of the mouse back
 * until the hook has seen the one before: with a sleep, the moves came late and went on after the end.
 */
export const CURSOR_SCRIPT = `
$ErrorActionPreference = 'Stop'
$source = @'
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class CursorHold {
  [StructLayout(LayoutKind.Sequential)] struct Place { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr Window; public uint Kind; public IntPtr A, B; public uint Time; public Place At; }
  delegate IntPtr Handler(int code, IntPtr message, IntPtr data);
  [DllImport(~user32.dll~)] static extern bool GetCursorPos(out Place place);
  [DllImport(~user32.dll~)] static extern bool SetCursorPos(int x, int y);
  [DllImport(~user32.dll~)] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport(~user32.dll~)] static extern IntPtr SetWindowsHookEx(int kind, Handler handler, IntPtr module, uint thread);
  [DllImport(~user32.dll~)] static extern bool UnhookWindowsHookEx(IntPtr hook);
  [DllImport(~user32.dll~)] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
  [DllImport(~kernel32.dll~, CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
  [DllImport(~user32.dll~)] static extern bool PeekMessage(out Message message, IntPtr window, uint first, uint last, uint remove);
  [DllImport(~user32.dll~)] static extern uint MsgWaitForMultipleObjectsEx(uint count, IntPtr[] handles, uint ms, uint kinds, uint flags);
  const int MouseHook = 14, MouseMove = 0x200;
  const uint AllInput = 0x4FF, InputAvailable = 4;
  static readonly AutoResetEvent end = new AutoResetEvent(false);
  static Thread thread;
  static Place at;
  static int right, down;
  static readonly Handler Drop = (code, message, data) => {
    if (code < 0) return CallNextHookEx(IntPtr.Zero, code, message, data);
    if (message.ToInt64() == MouseMove) {
      right += Marshal.ReadInt32(data) - at.X;
      down += Marshal.ReadInt32(data, 4) - at.Y;
    }
    return new IntPtr(1);
  };
  public static void Hold() {
    Free();
    end.Reset();
    var ready = new ManualResetEvent(false);
    thread = new Thread(() => {
      SetThreadDpiAwarenessContext(new IntPtr(-4));
      GetCursorPos(out at);
      right = down = 0;
      var hook = SetWindowsHookEx(MouseHook, Drop, GetModuleHandle(null), 0);
      ready.Set();
      var handles = new[] { end.SafeWaitHandle.DangerousGetHandle() };
      var watch = System.Diagnostics.Stopwatch.StartNew();
      Message next;
      while (watch.ElapsedMilliseconds < 2000 && MsgWaitForMultipleObjectsEx(1, handles, 100, AllInput, InputAvailable) != 0) {
        while (PeekMessage(out next, IntPtr.Zero, 0, 0, 1)) { }
      }
      if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook);
      if (right != 0 || down != 0) SetCursorPos(at.X + right, at.Y + down);
    });
    thread.IsBackground = true;
    thread.Start();
    ready.WaitOne();
  }
  public static void Free() {
    end.Set();
    if (thread != null) thread.Join();
    thread = null;
  }
}
'@
Add-Type -TypeDefinition $source.Replace('~', [string][char]34)
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line -eq 'hold') { [CursorHold]::Hold() } else { [CursorHold]::Free() }
  [Console]::Out.WriteLine('done')
}
[CursorHold]::Free()
`;
