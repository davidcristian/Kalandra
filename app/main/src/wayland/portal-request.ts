import type { DbusClient } from "./dbus-client";
import {
  type DbusDict,
  dbusDict,
  dbusString,
  type DbusValue,
  type DbusVariant,
  variant,
} from "./dbus-wire";

export const PORTAL_DEST = "org.freedesktop.portal.Desktop";
export const PORTAL_PATH = "/org/freedesktop/portal/desktop";
export const PORTAL_REQUEST_IFACE = "org.freedesktop.portal.Request";
export const PORTAL_SESSION_IFACE = "org.freedesktop.portal.Session";
export const PORTAL_REGISTRY_IFACE = "org.freedesktop.host.portal.Registry";

export const KALANDRA_APP_ID = "io.github.davidcristian.kalandra";

export interface PortalResponse {
  code: number;
  results: DbusDict;
}

/** Formats a D-Bus unique name (`:1.42`) into the sender segment used in XDG portal request paths. */
export function portalSenderSegment(uniqueName: string): string {
  return uniqueName.replace(/^:/, "").replaceAll(".", "_");
}

/** Returns the expected XDG portal request path for a given handle token. */
export function portalRequestPath(uniqueName: string, token: string): string {
  return `/org/freedesktop/portal/desktop/request/${portalSenderSegment(uniqueName)}/${token}`;
}

/** Extracts the inner value of a `DbusVariant` entry from a portal `a{sv}` dictionary. */
export function variantField(
  dict: DbusDict,
  key: string,
): DbusValue | undefined {
  const entry = dict[key];
  if (
    entry &&
    typeof entry === "object" &&
    "signature" in entry &&
    "value" in entry
  ) {
    return (entry as DbusVariant).value;
  }
  return entry;
}

async function callPortal(
  dbus: DbusClient,
  iface: string,
  method: string,
  sig: string,
  args: DbusValue[],
): Promise<DbusValue[]> {
  return await dbus.call(PORTAL_DEST, PORTAL_PATH, iface, method, sig, args);
}

/**
 * Registers Kalandra's application ID with the XDG host portal registry when available, so AppImages and dev runs
 * keep their own portal identity instead of inheriting their launcher's desktop ID.
 */
export async function registerPortalAppId(
  dbus: DbusClient,
  appId: string = KALANDRA_APP_ID,
): Promise<boolean> {
  try {
    await callPortal(dbus, PORTAL_REGISTRY_IFACE, "Register", "sa{sv}", [
      appId,
      {},
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Invokes an XDG portal method that returns a Request object path and resolves with its `Response` signal.
 * Subscribes before sending the call so fast responses are never missed.
 */
export async function callPortalRequest(
  dbus: DbusClient,
  token: string,
  timeoutMs: number,
  invoke: () => Promise<DbusValue[]>,
): Promise<PortalResponse> {
  const expectedPath = portalRequestPath(dbus.uniqueName, token);
  let activePath = expectedPath;

  return await new Promise<PortalResponse>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsub();
      fn();
    };

    const timer = setTimeout(() => {
      finish(() => {
        reject(new Error(`XDG portal request timed out (${token})`));
      });
    }, timeoutMs);

    const unsub = dbus.onSignal(PORTAL_REQUEST_IFACE, "Response", (msg) => {
      if (msg.path !== activePath) return;
      const code = Number(msg.body[0] ?? 2);
      const results = dbusDict(msg.body[1]);
      finish(() => {
        resolve({ code, results });
      });
    });

    void invoke()
      .then((reply) => {
        if (reply.length > 0 && typeof reply[0] === "string") {
          activePath = reply[0];
        }
      })
      .catch((error: unknown) => {
        finish(() => {
          reject(error instanceof Error ? error : new Error(String(error)));
        });
      });
  });
}

/** Closes an open XDG portal session, ignoring errors if already closed. */
export async function closePortalSession(
  dbus: DbusClient,
  sessionHandle: string,
): Promise<boolean> {
  try {
    await dbus.call(PORTAL_DEST, sessionHandle, PORTAL_SESSION_IFACE, "Close");
    return true;
  } catch {
    return false;
  }
}

let waylandDebugEnabled = false;

/** Turns detailed `debug [Wayland]` entries in Settings, Debug on or off (driven by `HostConfig.logKeys`). */
export function setWaylandDebug(enabled: boolean): void {
  waylandDebugEnabled = enabled;
}

/** Writes a `debug [Wayland]` line when debug logging (`logKeys`) is enabled. */
export function waylandDebug(
  logger: { write: (msg: string) => void },
  message: string,
): void {
  if (waylandDebugEnabled) {
    logger.write(`debug [Wayland] ${message}`);
  }
}

/** Opens a portal session on `iface` via `CreateSession` and returns its `session_handle`. */
export async function createPortalSession(
  dbus: DbusClient,
  iface: string,
  createToken: string,
  sessToken: string,
  timeoutMs: number,
  label: string,
): Promise<string> {
  const opts = {
    handle_token: variant("s", createToken),
    session_handle_token: variant("s", sessToken),
  };
  const created = await callPortalRequest(
    dbus,
    createToken,
    timeoutMs,
    async () => await callPortal(dbus, iface, "CreateSession", "a{sv}", [opts]),
  );
  if (created.code !== 0) {
    throw new Error(`${label} CreateSession failed (${created.code})`);
  }
  const handle = dbusString(variantField(created.results, "session_handle"));
  if (!handle) throw new Error(`${label} returned no session handle`);
  return handle;
}

/** Calls `onPrompt(true)` only if `fn` stays pending past `delayMs`, avoiding overlay flicker on silent portal calls. */
export async function withDelayedPrompt<T>(
  onPrompt: (active: boolean) => void,
  fn: () => Promise<T>,
  delayMs = 200,
): Promise<T> {
  let shown = false;
  const timer = setTimeout(() => {
    shown = true;
    onPrompt(true);
  }, delayMs);
  timer.unref();
  try {
    return await fn();
  } finally {
    clearTimeout(timer);
    if (shown) onPrompt(false);
  }
}

const RD_IFACE = "org.freedesktop.portal.RemoteDesktop";

/** Requests keyboard-only `RemoteDesktop` device selection and starts the portal session. */
export async function startRemoteDesktopKeyboard(
  dbus: DbusClient,
  handle: string,
  seq: number,
  restoreToken: string | undefined,
  onPrompt: (active: boolean) => void,
): Promise<PortalResponse> {
  const selectToken = `kalandra_rd_sel_${seq}`;
  const selectOpts: Record<string, DbusVariant> = {
    handle_token: variant("s", selectToken),
    types: variant("u", 1),
    persist_mode: variant("u", 2),
  };
  if (restoreToken) selectOpts.restore_token = variant("s", restoreToken);

  const selected = await callPortalRequest(
    dbus,
    selectToken,
    10_000,
    async () =>
      await callPortal(dbus, RD_IFACE, "SelectDevices", "oa{sv}", [
        handle,
        selectOpts,
      ]),
  );
  if (selected.code !== 0) {
    await closePortalSession(dbus, handle);
    throw new Error(`RemoteDesktop SelectDevices failed (${selected.code})`);
  }

  const startToken = `kalandra_rd_st_${seq}`;
  return await withDelayedPrompt(
    onPrompt,
    async () =>
      await callPortalRequest(
        dbus,
        startToken,
        600_000,
        async () =>
          await callPortal(dbus, RD_IFACE, "Start", "osa{sv}", [
            handle,
            "",
            { handle_token: variant("s", startToken) },
          ]),
      ),
  );
}

/** Creates a `RemoteDesktop` portal session and returns its `session_handle`. */
export async function createRemoteDesktopSession(
  dbus: DbusClient,
  seq: number,
  timeoutMs = 10_000,
): Promise<string> {
  return await createPortalSession(
    dbus,
    RD_IFACE,
    `kalandra_rd_c_${seq}`,
    `kalandra_rd_s_${seq}`,
    timeoutMs,
    "RemoteDesktop",
  );
}

/** Sends a single evdev key press (`state = 1`) or release (`state = 0`) on a `RemoteDesktop` session. */
export async function notifyRemoteDesktopKey(
  dbus: DbusClient,
  handle: string,
  evdevKeycode: number,
  state: number,
): Promise<void> {
  await dbus.call(
    PORTAL_DEST,
    PORTAL_PATH,
    RD_IFACE,
    "NotifyKeyboardKeycode",
    "oa{sv}iu",
    [handle, {}, evdevKeycode, state],
  );
}
