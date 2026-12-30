import { NoAccessError } from "./background/no-access";
import { takeKey } from "./background/own-server";

/** Gets the key of a page in a browser, runs the startup steps, and logs and shows an error in place of the app. */
export async function startApp(
  steps: () => Promise<void>,
  showError: (message: string) => void,
): Promise<void> {
  try {
    await takeKey();
    await steps();
  } catch (error) {
    console.error("[startup] Kalandra cannot start:", error);
    showError(startupErrorMessage(error));
  }
}

// English only, because app_i18n.json is one of the files whose load can fail
function startupErrorMessage(error: unknown): string {
  if (error instanceof NoAccessError) {
    return "This browser has no access to Kalandra. To get it, use Open in Browser or Copy Link in Kalandra's tray menu.";
  }
  const reason = error instanceof Error ? error.message : String(error);
  return [
    `Kalandra cannot start: ${reason}`,
    "Restart Kalandra. If this message shows again, install the latest version over this one. Your settings are kept.",
  ].join("\n\n");
}
