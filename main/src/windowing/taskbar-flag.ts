import type { BrowserWindow } from "electron";
import type { Logger } from "../RemoteLogger";
import { startLineProgram } from "./line-program";
import { powerShellPath } from "./TextReader";

const TIMEOUT_MS = 15_000;

/**
 * Sets the flag of Windows for a window that is not full screen, on the window whose handle it reads:
 * https://learn.microsoft.com/windows/win32/api/shobjidl_core/nf-shobjidl_core-itaskbarlist2-markfullscreenwindow
 */
export const FLAG_SCRIPT = `
$ErrorActionPreference = 'Stop'
$user32 = Add-Type -PassThru -Name User32 -Namespace Kalandra -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern bool SetPropW(IntPtr window, string name, IntPtr value);
'@
$window = [IntPtr][long][Console]::In.ReadLine()
[Console]::Out.WriteLine($user32::SetPropW($window, 'NonRudeHWND', [IntPtr]1))
`;

/**
 * Lets Windows show the taskbar while the user is in another program. The overlay stays open there, and Windows keeps
 * the taskbar behind every program while a window that counts as full screen is open.
 */
export async function showTaskbarBeside(
  overlay: Pick<BrowserWindow, "getNativeWindowHandle">,
  logger: Pick<Logger, "write">,
  start: typeof startLineProgram = startLineProgram,
): Promise<void> {
  if (process.platform !== "win32") return;
  const shell = start(powerShellPath(process.env.SystemRoot), [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    FLAG_SCRIPT,
  ]);
  try {
    const handle = overlay.getNativeWindowHandle().readBigUInt64LE();
    const answer = await shell.ask(`${handle}`, TIMEOUT_MS);
    if (answer !== "True") throw new Error("Windows did not set the flag");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    logger.write(
      `warn [Overlay] The taskbar can stay behind the game: ${reason}`,
    );
  } finally {
    shell.stop();
  }
}
