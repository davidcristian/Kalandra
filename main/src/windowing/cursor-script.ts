/**
 * The Windows PowerShell script that keeps the mouse at its place and its clicks from every window. For the line `hold`
 * it does so until the line `free`, or for 2 seconds, and it answers each line. It ends when its input closes. `~`
 * stands for a double quote, which Windows would need escaped on the command line. The place is looked at every 2 ms,
 * since Windows drops it when another window gets the focus. At the end the mouse goes to where the user moved it
 * meanwhile: Windows names the place that each move would have led to.
 */
export const CURSOR_SCRIPT = `
$ErrorActionPreference = 'Stop'
$source = @'
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class CursorHold {
  [StructLayout(LayoutKind.Sequential)] struct Area { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct Place { public int X, Y; }
  [DllImport(~user32.dll~)] static extern bool ClipCursor(ref Area area);
  [DllImport(~user32.dll~)] static extern bool GetClipCursor(out Area area);
  [DllImport(~user32.dll~, EntryPoint = ~ClipCursor~)] static extern bool FreeCursor(IntPtr none);
  [DllImport(~user32.dll~)] static extern bool GetCursorPos(out Place place);
  [DllImport(~user32.dll~)] static extern bool SetCursorPos(int x, int y);
  [DllImport(~user32.dll~)] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  delegate IntPtr Handler(int code, IntPtr message, IntPtr data);
  [DllImport(~user32.dll~)] static extern IntPtr SetWindowsHookEx(int kind, Handler handler, IntPtr module, uint thread);
  [DllImport(~user32.dll~)] static extern bool UnhookWindowsHookEx(IntPtr hook);
  [DllImport(~user32.dll~)] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);
  [DllImport(~kernel32.dll~, CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
  [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr Window; public uint Kind; public IntPtr A, B; public uint Time; public Place At; }
  [DllImport(~user32.dll~)] static extern bool PeekMessage(out Message message, IntPtr window, uint first, uint last, uint remove);
  const int MouseHook = 14, MouseMove = 0x200;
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
  static Thread thread;
  static volatile bool held;
  public static void Hold() {
    Free();
    held = true;
    var ready = new ManualResetEvent(false);
    thread = new Thread(() => {
      SetThreadDpiAwarenessContext(new IntPtr(-4));
      GetCursorPos(out at);
      right = down = 0;
      var area = new Area { Left = at.X, Top = at.Y, Right = at.X + 1, Bottom = at.Y + 1 };
      var end = DateTime.UtcNow.AddSeconds(2);
      var hook = SetWindowsHookEx(MouseHook, Drop, GetModuleHandle(null), 0);
      Message next;
      while (held && DateTime.UtcNow < end) {
        Area now;
        GetClipCursor(out now);
        if (now.Left != area.Left || now.Top != area.Top || now.Right != area.Right || now.Bottom != area.Bottom) ClipCursor(ref area);
        while (PeekMessage(out next, IntPtr.Zero, 0, 0, 1)) { }
        ready.Set();
        Thread.Sleep(2);
      }
      if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook);
      FreeCursor(IntPtr.Zero);
      if (right != 0 || down != 0) SetCursorPos(at.X + right, at.Y + down);
    });
    thread.IsBackground = true;
    thread.Start();
    ready.WaitOne();
  }
  public static void Free() {
    held = false;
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
