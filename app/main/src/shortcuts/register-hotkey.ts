import { globalShortcut } from "electron";
import { type Logger, logRejection } from "../RemoteLogger";
import { shortcutToElectron } from "./accelerator";

/** Registers a hotkey with Electron and returns whether it did. A failure, also one that Electron throws, is logged. */
export function registerHotkey(
  shortcut: string,
  onPress: () => void,
  logger: Pick<Logger, "write">,
): boolean {
  try {
    if (globalShortcut.register(shortcutToElectron(shortcut), onPress)) {
      return true;
    }
    logger.write(
      `error [Shortcuts] Failed to register a shortcut "${shortcut}". It is already registered by another application.`,
    );
  } catch (error) {
    logRejection(
      logger,
      "Shortcuts",
      `register the hotkey "${shortcut}"`,
    )(error);
  }
  return false;
}
