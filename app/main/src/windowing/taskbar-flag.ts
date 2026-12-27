import type { BrowserWindow } from "electron";
import type { Logger } from "../RemoteLogger";
import { openUser32, type User32 } from "./user32";

/**
 * The flag of Windows for a window that is not full screen:
 * https://learn.microsoft.com/windows/win32/api/shobjidl_core/nf-shobjidl_core-itaskbarlist2-markfullscreenwindow
 */
const NOT_FULL_SCREEN = "NonRudeHWND";

/**
 * Lets Windows show the taskbar while the user is in another program. The overlay stays open there, and Windows keeps
 * the taskbar behind every program while a window that counts as full screen is open.
 */
export async function showTaskbarBeside(
  overlay: Pick<BrowserWindow, "getNativeWindowHandle">,
  logger: Pick<Logger, "write">,
  open: () => Promise<Pick<User32, "setProp">> = openUser32,
): Promise<void> {
  if (process.platform !== "win32") return;
  try {
    const handle = overlay.getNativeWindowHandle().readBigInt64LE();
    const { setProp } = await open();
    if (!setProp(handle, NOT_FULL_SCREEN, 1)) {
      throw new Error("Windows did not set the flag");
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    logger.write(
      `warn [Overlay] The taskbar can stay behind the game: ${reason}`,
    );
  }
}
