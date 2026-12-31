import type { UnregisteredHotkey } from "../../../ipc/hotkeys";
import type { ShortcutAction } from "../../../ipc/types";
import type { Logger } from "../RemoteLogger";
import type { DbusClient } from "./dbus-client";
import {
  type DbusDict,
  dbusDict,
  dbusString,
  type DbusValue,
  variant,
} from "./dbus-wire";
import {
  shortcutDescription,
  shortcutPortalId,
  shortcutToXdgTrigger,
} from "./evdev-keys";
import {
  callPortalRequest,
  createPortalSession,
  PORTAL_DEST,
  PORTAL_PATH,
  PORTAL_REQUEST_IFACE,
  type PortalResponse,
  variantField,
  withDelayedPrompt,
} from "./portal-request";

export const GS_IFACE = "org.freedesktop.portal.GlobalShortcuts";
const CREATE_TIMEOUT_MS = 10_000;
const BIND_TIMEOUT_MS = 600_000;

/** Parses `a(sa{sv})` shortcut entries into a map of `id -> trigger_description`. */
export function parseShortcutEntries(raw: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(raw)) return map;
  for (const item of raw) {
    if (!Array.isArray(item) || item.length < 2) continue;
    const id = dbusString(item[0]);
    const props = dbusDict(item[1]);
    if (id) map.set(id, dbusString(variantField(props, "trigger_description")));
  }
  return map;
}

/** Extracts `id -> trigger_description` entries from a GlobalShortcuts `shortcuts` portal result. */
export function parseBoundTriggers(results: DbusDict): Map<string, string> {
  return parseShortcutEntries(variantField(results, "shortcuts"));
}

/** Maps each registered action's Kalandra shortcut string to its desktop trigger description (`""` when disabled). */
export function mapPortalBindings(
  actions: readonly ShortcutAction[],
  triggers: ReadonlyMap<string, string>,
): Record<string, string> {
  const bindings: Record<string, string> = {};
  for (const entry of actions) {
    const trigger = triggers.get(shortcutPortalId(entry));
    if (trigger !== undefined) bindings[entry.shortcut] = trigger;
  }
  return bindings;
}

/** Queries `GlobalShortcuts.ListShortcuts` for a session and returns `id -> trigger_description`, or null on error. */
export async function listPortalTriggers(
  dbus: DbusClient,
  handle: string,
  seq: number,
  timeoutMs = CREATE_TIMEOUT_MS,
): Promise<Map<string, string> | null> {
  const token = `kalandra_gs_l_${seq}`;
  try {
    const listed = await callPortalRequest(
      dbus,
      token,
      timeoutMs,
      async () =>
        await dbus.call(
          PORTAL_DEST,
          PORTAL_PATH,
          GS_IFACE,
          "ListShortcuts",
          "oa{sv}",
          [handle, { handle_token: variant("s", token) }],
        ),
    );
    return listed.code === 0 ? parseBoundTriggers(listed.results) : null;
  } catch {
    return null;
  }
}

/** Indexes actions by their semantic portal ID for `Activated` dispatch. */
export function indexPortalActions(
  actions: ShortcutAction[],
): Map<string, ShortcutAction> {
  return new Map(actions.map((entry) => [shortcutPortalId(entry), entry]));
}

/** Leaves out chat commands for now to keep initial Wayland shortcut registration simple. */
export function portalActions(actions: ShortcutAction[]): ShortcutAction[] {
  return actions.filter((entry) => entry.action.type !== "paste-in-chat");
}

/** Formats unapproved Wayland portal shortcuts for `MAIN->CLIENT::unregistered-hotkeys`. */
export function unapprovedHotkeys(
  actions: ShortcutAction[],
): UnregisteredHotkey[] {
  return actions.map((entry) => ({
    shortcut: entry.shortcut,
    reason: "desktop-unapproved",
  }));
}

/** Logs unapproved Wayland shortcuts once per distinct list and returns the new key. */
export function logUnapprovedShortcuts(
  actions: ShortcutAction[],
  lastKey: string,
  logger: Pick<Logger, "write">,
): string {
  const key = actions.map((a) => a.shortcut).join(", ");
  if (key && key !== lastKey) {
    logger.write(
      `info [Wayland] Wayland shortcuts not approved yet (open Settings, Hotkeys): ${key}`,
    );
  }
  return key;
}

export function unboundAfterBind(
  actions: ShortcutAction[],
  results: DbusDict,
): ShortcutAction[] {
  if (!Object.hasOwn(results, "shortcuts")) return [];
  const triggers = parseBoundTriggers(results);
  return actions.filter((e) => !triggers.get(shortcutPortalId(e)));
}

/** Splits portal actions into already-approved entries and entries still missing a desktop trigger. */
export function splitApprovedShortcuts(
  actions: ShortcutAction[],
  existing: Map<string, string>,
): { approved: ShortcutAction[]; unapproved: ShortcutAction[] } {
  const approved: ShortcutAction[] = [];
  const unapproved: ShortcutAction[] = [];
  for (const entry of actions) {
    if (existing.get(shortcutPortalId(entry))) approved.push(entry);
    else unapproved.push(entry);
  }
  return { approved, unapproved };
}

/** Encodes `ShortcutAction[]` into the `a(sa{sv})` payload accepted by `GlobalShortcuts.BindShortcuts`. */
export function encodeBindPayload(actions: ShortcutAction[]): DbusValue[] {
  return actions.map((entry) => [
    shortcutPortalId(entry),
    {
      description: variant("s", shortcutDescription(entry)),
      preferred_trigger: variant("s", shortcutToXdgTrigger(entry.shortcut)),
    },
  ]);
}

/** Subscribes to the D-Bus signals used by `GlobalShortcutsPortal`. */
export async function addGlobalShortcutsMatches(
  dbus: DbusClient,
): Promise<void> {
  for (const rule of [
    `type='signal',interface='${PORTAL_REQUEST_IFACE}',member='Response'`,
    `type='signal',interface='${GS_IFACE}',member='Activated'`,
    `type='signal',interface='${GS_IFACE}',member='ShortcutsChanged'`,
  ]) {
    await dbus.addMatch(rule);
  }
}

/** Calls `GlobalShortcuts.BindShortcuts` and returns its portal response. */
export async function bindPortalShortcuts(
  dbus: DbusClient,
  handle: string,
  actions: ShortcutAction[],
  token: string,
  onPrompt: (active: boolean) => void,
  timeoutMs = BIND_TIMEOUT_MS,
): Promise<PortalResponse> {
  const payload = encodeBindPayload(actions);
  return await withDelayedPrompt(onPrompt, async () => {
    return await callPortalRequest(
      dbus,
      token,
      timeoutMs,
      async () =>
        await dbus.call(
          PORTAL_DEST,
          PORTAL_PATH,
          GS_IFACE,
          "BindShortcuts",
          "oa(sa{sv})sa{sv}",
          [handle, payload, "", { handle_token: variant("s", token) }],
        ),
    );
  });
}

/** Opens a `GlobalShortcuts` session and returns its `session_handle`. */
export async function createGlobalShortcutsSession(
  dbus: DbusClient,
  seq: number,
  timeoutMs = CREATE_TIMEOUT_MS,
): Promise<string> {
  return await createPortalSession(
    dbus,
    GS_IFACE,
    `kalandra_gs_c_${seq}`,
    `kalandra_gs_s_${seq}`,
    timeoutMs,
    "GlobalShortcuts",
  );
}

/** Merges `BindShortcuts` trigger results into an existing trigger map. */
export function mergePortalTriggers(
  existing: ReadonlyMap<string, string>,
  results: DbusDict,
): Map<string, string> {
  const merged = new Map(existing);
  if (Object.hasOwn(results, "shortcuts")) {
    for (const [k, v] of parseBoundTriggers(results)) merged.set(k, v);
  }
  return merged;
}

/** Opens the desktop environment's `GlobalShortcuts.ConfigureShortcuts` dialog when supported. */
export async function openPortalConfigureShortcuts(
  dbus: DbusClient,
  handle: string,
  onPrompt: (active: boolean) => void,
  logger: Pick<Logger, "write">,
  onUnsupported?: () => void,
): Promise<boolean> {
  onPrompt(true);
  try {
    await dbus.call(
      PORTAL_DEST,
      PORTAL_PATH,
      GS_IFACE,
      "ConfigureShortcuts",
      "osa{sv}",
      [handle, "", {}],
    );
    return true;
  } catch {
    // Older portals (< xdg-desktop-portal 1.21) do not implement ConfigureShortcuts
    logger.write(
      "warn [Wayland] GlobalShortcuts.ConfigureShortcuts is unavailable (requires xdg-desktop-portal 1.21+); open System Settings, Shortcuts, Kalandra manually",
    );
    onUnsupported?.();
    return false;
  } finally {
    onPrompt(false);
  }
}

export interface ConfigurePortalOps {
  list: () => Promise<Map<string, string> | null>;
  bind: (actions: ShortcutAction[]) => Promise<PortalResponse>;
  openConfig: () => Promise<boolean>;
  onBindings: (bindings: Record<string, string>) => void;
  onBound?: () => void;
}

/** Runs `GlobalShortcuts` setup: prompts `BindShortcuts` for unseen actions or opens desktop shortcut settings. */
export async function runConfigurePortal(
  supported: ShortcutAction[],
  ops: ConfigurePortalOps,
): Promise<UnregisteredHotkey[] | undefined> {
  const existing = await ops.list();
  if (existing) ops.onBindings(mapPortalBindings(supported, existing));
  const hasNew =
    existing !== null &&
    supported.some((a) => !existing.has(shortcutPortalId(a)));
  if (!hasNew || supported.length === 0) {
    await ops.openConfig();
    return undefined;
  }
  const bound = await ops.bind(supported);
  if (bound.code !== 0) {
    return unapprovedHotkeys(
      splitApprovedShortcuts(supported, existing).unapproved,
    );
  }
  ops.onBound?.();
  if (Object.hasOwn(bound.results, "shortcuts")) {
    ops.onBindings(
      mapPortalBindings(supported, parseBoundTriggers(bound.results)),
    );
  }
  const unbound = unboundAfterBind(supported, bound.results);
  if (unbound.length === supported.length) await ops.openConfig();
  return unapprovedHotkeys(unbound);
}
