import { type Logger, logRejection } from "../RemoteLogger";
import type { ServerEvents } from "../server";

/** What `GetCurrentProcessToken()` of the Windows headers returns, which stands for the rights of this process. */
const CURRENT_PROCESS_TOKEN = -4;
/** `TokenElevation`: https://learn.microsoft.com/windows/win32/api/winnt/ne-winnt-token_information_class */
const TOKEN_ELEVATION = 20;

/** Returns whether Kalandra runs as administrator, on Windows only. It rejects when Windows or koffi cannot tell. */
export async function readIsAdministrator(): Promise<boolean> {
  const { default: koffi } = await import("koffi");
  const getTokenInformation = koffi
    .load("advapi32.dll")
    .func(
      "int __stdcall GetTokenInformation(intptr_t, int, _Out_ uint32_t *, uint32_t, _Out_ uint32_t *)",
    );
  const isElevated = [0];
  const size = [0];
  const isRead = getTokenInformation(
    CURRENT_PROCESS_TOKEN,
    TOKEN_ELEVATION,
    isElevated,
    4,
    size,
  );
  if (isRead === 0) throw new Error("Windows did not return its rights");
  return isElevated[0] !== 0;
}

/**
 * Tells the page when Kalandra runs as administrator, since the capture of a window then fails:
 * https://github.com/electron/electron/issues/42882
 */
export function reportAdministrator(
  server: ServerEvents,
  logger: Pick<Logger, "write">,
  read: () => Promise<boolean> = readIsAdministrator,
): void {
  if (process.platform !== "win32") return;
  const reading = read().then(
    (isAdministrator) => {
      if (isAdministrator) {
        logger.write(
          "warn [GameCapture] Kalandra runs as administrator, so Windows can fail to give it a picture of the game window",
        );
      }
      return isAdministrator;
    },
    (error: unknown) => {
      logRejection(logger, "GameCapture", "read the rights of Kalandra")(error);
      return false;
    },
  );
  // Every page sends it when it loads
  server.onEventAnyClient("CLIENT->MAIN::update-host-config", () => {
    void reading.then((isAdministrator) => {
      if (!isAdministrator) return;
      server.sendEventTo("broadcast", {
        name: "MAIN->OVERLAY::runs-as-administrator",
        payload: undefined,
      });
    });
  });
}
