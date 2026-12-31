import type { IpcEventPayload } from "../../../ipc/types";
import type { Logger } from "../RemoteLogger";
import type { ServerEvents } from "../server";
import type { ShortcutsDeps } from "../shortcuts/Shortcuts";
import {
  electronOverlayHost,
  type OverlayHost,
} from "../windowing/overlay-host";
import type { WaylandCompositorFactory } from "./compositor-host";
import { DbusClient } from "./dbus-client";
import { GlobalShortcutsPortal } from "./global-shortcuts";
import { KwinOverlayHost } from "./kwin/kwin-host";
import { cleanupStaleKwinState } from "./kwin/kwin-rules";
import { registerPortalAppId, setWaylandDebug } from "./portal-request";
import { PortalTokenStore } from "./portal-tokens";
import { RemoteDesktopKeySender } from "./remote-desktop";
import {
  linuxDisplayBackend,
  type WaylandCompositor,
  waylandCompositor,
} from "./session";
import { hasWlClipboard, WaylandClipboard } from "./wayland-clipboard";

const COMPOSITOR_HOSTS: Partial<
  Record<WaylandCompositor, WaylandCompositorFactory>
> = {
  kwin: (dbus, logger) => new KwinOverlayHost(dbus, logger),
};

export type DesktopShortcutsPayload =
  IpcEventPayload<"MAIN->CLIENT::desktop-shortcuts-config">;

export interface DesktopShortcutsConfig {
  readonly state: DesktopShortcutsPayload;
}

/** Wired desktop backend components passed to `GameWindow`, `OverlayWindow` and `Shortcuts`. */
export interface DesktopBackend {
  readonly overlayHost: OverlayHost;
  readonly shortcutsDeps: ShortcutsDeps;
  readonly useGlobalHook: boolean;
  readonly desktopShortcutsConfig?: DesktopShortcutsConfig;
  readonly dispose?: () => Promise<void>;
}

function defaultDesktopBackend(): DesktopBackend {
  return {
    overlayHost: electronOverlayHost(),
    shortcutsDeps: {},
    useGlobalHook: true,
  };
}

/**
 * Selects the desktop backend for the current session: native Wayland (KWin + XDG portals) when started with
 * `--ozone-platform=wayland` on KDE, or the default Electron / `electron-overlay-window` / `uiohook-napi` stack.
 */
export async function resolveDesktopBackend(
  logger: Pick<Logger, "write">,
  aptDataDir: string,
  options: {
    platform?: NodeJS.Platform;
    argv?: readonly string[];
    env?: Readonly<Record<string, string | undefined>>;
    server?: ServerEvents;
    connectDbus?: () => Promise<DbusClient>;
    hasClipboardTools?: () => boolean;
    kwinRulesPath?: string;
    tokenStore?: PortalTokenStore;
  } = {},
): Promise<DesktopBackend> {
  const platform = options.platform ?? process.platform;
  if (linuxDisplayBackend(platform, options.argv) !== "wayland") {
    if (platform === "linux") {
      await cleanupStaleKwinState(logger, {
        rulesPath: options.kwinRulesPath,
        connectDbus: options.connectDbus,
      });
    }
    return defaultDesktopBackend();
  }
  const compositor = waylandCompositor(options.env);
  const createHost = COMPOSITOR_HOSTS[compositor];
  if (!createHost) {
    logger.write(
      "warn [Wayland] Unsupported Wayland compositor; pass --ozone-platform=x11 to run via XWayland",
    );
    return defaultDesktopBackend();
  }
  return (
    (await createWaylandBackend(
      compositor,
      createHost,
      logger,
      aptDataDir,
      options.connectDbus,
      options.hasClipboardTools,
      options.server,
      options.tokenStore,
    )) ?? defaultDesktopBackend()
  );
}

/** Connects to the session D-Bus and wires generic XDG portals and `wl-clipboard` with a compositor host. */
export async function createWaylandBackend(
  compositor: string,
  createHost: WaylandCompositorFactory,
  logger: Pick<Logger, "write">,
  aptDataDir: string,
  connectDbus: () => Promise<DbusClient> = async () =>
    await DbusClient.connect({
      onProtocolError: (err) => {
        logger.write(`warn [Wayland] D-Bus protocol error: ${err.message}`);
      },
    }),
  hasClipboardTools: () => boolean = hasWlClipboard,
  server?: ServerEvents,
  tokenStore?: PortalTokenStore,
): Promise<DesktopBackend | null> {
  let dbus: DbusClient;
  try {
    dbus = await connectDbus();
  } catch (error) {
    logger.write(
      `error [Wayland] Cannot connect to session D-Bus: ${(error as Error).message}`,
    );
    return null;
  }

  await registerPortalAppId(dbus);
  const compositorHost = createHost(dbus, logger);
  const onPrompt = (active: boolean) => {
    compositorHost.setPortalPrompt(active);
  };
  const waylandClipboardMissing = !hasClipboardTools();
  if (waylandClipboardMissing) {
    logger.write(
      "error [Wayland] wl-clipboard (wl-paste and wl-copy) is not installed; copying items from the game will not work on Wayland",
    );
  }

  let currentState: DesktopShortcutsPayload = {
    available: true,
    missingClipboardTool: waylandClipboardMissing,
    keyboardPermissionNeeded: true,
    bindings: {},
  };
  const broadcastState = (remind?: boolean) => {
    server?.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::desktop-shortcuts-config",
      payload: remind
        ? { ...currentState, remindKeyboardPermission: true }
        : currentState,
    });
  };

  const registrar = new GlobalShortcutsPortal(
    dbus,
    logger,
    onPrompt,
    (bindings) => {
      currentState = { ...currentState, bindings };
      broadcastState();
    },
    () => {
      currentState = { ...currentState, configureShortcutsUnsupported: true };
      broadcastState();
    },
  );
  const keys = new RemoteDesktopKeySender(
    dbus,
    tokenStore ?? new PortalTokenStore(aptDataDir, logger),
    logger,
    onPrompt,
    async () =>
      compositorHost.waitForTargetFocus
        ? await compositorHost.waitForTargetFocus()
        : compositorHost.targetHasFocus,
    ({ permissionNeeded, remind }) => {
      currentState = {
        ...currentState,
        keyboardPermissionNeeded: permissionNeeded,
      };
      broadcastState(remind);
    },
  );
  compositorHost.events.on("focus", () => {
    keys.setActive(true);
  });
  compositorHost.events.on("blur", (info?: { overlay?: boolean }) => {
    if (!info?.overlay) keys.setActive(false);
  });
  compositorHost.events.on("detach", () => {
    keys.setActive(false);
  });
  void keys.checkStoredPermission();
  const clipboard = new WaylandClipboard(logger);

  server?.onEventAnyClient("CLIENT->MAIN::update-host-config", (cfg) => {
    setWaylandDebug(cfg.logKeys);
  });

  logger.write(`info [Wayland] Native Wayland backend active (${compositor})`);

  return {
    overlayHost: compositorHost,
    shortcutsDeps: {
      registrar,
      keys,
      clipboard,
      pointer: compositorHost,
      getCursorPoint: () => compositorHost.cursorPos,
      enableGlobalHook: false,
    },
    useGlobalHook: false,
    desktopShortcutsConfig: {
      get state() {
        return currentState;
      },
    },
    async dispose() {
      setWaylandDebug(false);
      registrar.dispose();
      await keys.dispose();
      await compositorHost.dispose();
      dbus.close();
    },
  };
}
