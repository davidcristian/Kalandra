import { type Point, screen } from "electron";
import { uIOhook, UiohookKey, UiohookWheelEvent } from "uiohook-napi";
import { wideWindowBar } from "../../../ipc/black-bar";
import { isModKey } from "../../../ipc/KeyToCode";
import { typeInChat, stashSearch } from "./text-box";
import { registrableActions } from "./registrable-actions";
import { WidgetAreaTracker } from "../windowing/WidgetAreaTracker";
import { HostClipboard, NoItemTextError } from "./HostClipboard";
import { logKeyPresses } from "./key-log";
import {
  electronShortcutRegistrar,
  type KeySender,
  pressKeysToCopyItemText,
  releaseShortcutKeys,
  type ShortcutRegistrar,
  type ShortcutsDeps,
  uiohookKeySender,
} from "./input-backend";
import type { HostConfig, ShortcutAction } from "../../../ipc/types";
import type {
  ControllerAction,
  UnregisteredHotkey,
} from "../../../ipc/hotkeys";
import type { Logger } from "../RemoteLogger";
import type { OverlayWindow } from "../windowing/OverlayWindow";
import type { GameWindow } from "../windowing/GameWindow";
import type { ServerEvents } from "../server";

export type { ShortcutsDeps };

/** The settings that `updateActions()` reads, by their names in `HostConfig`. */
export type ShortcutSettings = Pick<
  HostConfig,
  | "shortcuts"
  | "controllerActions"
  | "stashScroll"
  | "logKeys"
  | "restoreClipboard"
>;

export class Shortcuts {
  /** Called with the target of each `trigger-event` hotkey; false leaves that press out. */
  onTrigger: (target: string) => boolean = () => true;
  private actions: ShortcutAction[] = [];
  private controllerActions: ControllerAction[] = [];
  private unregistered: UnregisteredHotkey[] = [];
  private failed: UnregisteredHotkey[] = [];
  private stashScroll = false;
  private logKeys = false;
  private areaTracker: WidgetAreaTracker;
  private clipboard: HostClipboard;
  private readonly registrar: ShortcutRegistrar;
  private readonly keys: KeySender;
  private readonly getCursorPoint: () => Point;

  constructor(
    private logger: Logger,
    private overlay: OverlayWindow,
    private poeWindow: GameWindow,
    private server: ServerEvents,
    deps: ShortcutsDeps = {},
  ) {
    this.registrar = deps.registrar ?? electronShortcutRegistrar(logger);
    this.registrar.setFailureListener?.((failed) => {
      this.applyFailed(failed);
    });
    this.keys = deps.keys ?? uiohookKeySender;
    this.getCursorPoint =
      deps.getCursorPoint ?? (() => screen.getCursorScreenPoint());
    this.areaTracker = new WidgetAreaTracker(server, overlay, deps.pointer);
    this.clipboard = new HostClipboard(logger, deps.clipboard);

    this.poeWindow.on("active-change", (isActive) => {
      process.nextTick(() => {
        if (isActive !== this.poeWindow.isActive) return;
        if (isActive) this.register();
        else this.registrar.unregisterAll();
      });
    });

    this.server.onEventAnyClient("CLIENT->MAIN::user-action", (e) => {
      if (e.action === "stash-search") {
        void stashSearch(e.text, this.clipboard, this.overlay, this.keys);
      }
    });

    this.server.onEventAnyClient(
      "CLIENT->MAIN::configure-desktop-shortcuts",
      (payload) => {
        const task =
          payload?.target === "keyboard"
            ? this.keys.configure?.()
            : this.registrar
                .configure?.(
                  payload?.shortcuts
                    ? registrableActions(payload.shortcuts, this.logger).actions
                    : this.actions,
                )
                .then((failed) => {
                  if (failed) this.applyFailed(failed);
                });
        void task?.catch((error: unknown) => {
          this.logError("Failed to configure desktop permissions", error);
        });
      },
    );

    this.server.onEventAnyClient(
      "OVERLAY->MAIN::controller-press",
      ({ buttons }) => {
        this.handleControllerPress(buttons);
      },
    );

    if (deps.enableGlobalHook !== false) {
      logKeyPresses(this.logger, this.poeWindow, () => this.logKeys);

      uIOhook.on("wheel", (e) => {
        if (!e.ctrlKey || !this.poeWindow.isActive || !this.stashScroll) return;

        if (e.rotation !== 0 && !isStashArea(e, this.poeWindow)) {
          this.keys.keyTap(
            e.rotation > 0 ? UiohookKey.ArrowRight : UiohookKey.ArrowLeft,
          );
        }
      });
    }
  }

  updateDelay(delay: number) {
    this.clipboard.updateDelay(delay);
  }

  updateActions(settings: ShortcutSettings) {
    this.controllerActions = settings.controllerActions;
    this.stashScroll = settings.stashScroll;
    this.logKeys = settings.logKeys;
    this.clipboard.updateOptions(settings.restoreClipboard);
    const registrable = registrableActions(settings.shortcuts, this.logger);
    this.actions = registrable.actions;
    this.unregistered = registrable.unregistered;
    this.failed = this.failed.filter((item) =>
      this.actions.some((action) => action.shortcut === item.shortcut),
    );
    // The settings that the overlay saves while it closes arrive after the game got the focus
    if (this.poeWindow.isActive) this.register();
    // Each page sends update-host-config when it loads, so this also gives the list to a page that connects later
    this.sendUnregistered();
    void this.registrar.syncBindings?.(this.actions);
  }

  private sendUnregistered() {
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::unregistered-hotkeys",
      payload: { hotkeys: [...this.unregistered, ...this.failed] },
    });
  }

  private readonly handleTriggered = (entry: ShortcutAction) => {
    if (this.logKeys) {
      this.logger.write(`debug [Shortcuts] Action type: ${entry.action.type}`);
    }
    if (this.registrar.releasePressedKeys) {
      releaseShortcutKeys(entry, this.keys);
    }
    const heldModKeys =
      this.registrar.releasePressedKeys && entry.keepModKeys
        ? entry.shortcut.split(" + ").filter(isModKey)
        : [];
    this.run(entry.action, heldModKeys);
  };

  private applyFailed(failed: UnregisteredHotkey[]) {
    const sig = (list: UnregisteredHotkey[]) =>
      list.map((h) => `${h.shortcut}\0${h.reason}`).join("\n");
    if (sig(failed) !== sig(this.failed)) {
      this.failed = failed;
      this.sendUnregistered();
    }
  }

  private register() {
    const result = this.registrar.register(this.actions, this.handleTriggered);
    if (result === undefined) return;
    if (Array.isArray(result)) {
      this.applyFailed(result);
    } else {
      void result
        .then((failed) => {
          if (failed) this.applyFailed(failed);
        })
        .catch((error: unknown) => {
          this.logError("Failed to register shortcuts", error);
        });
    }
  }

  /** Does what a hotkey or controller buttons stand for. `heldModKeys` are the hotkey's keys that stay down. */
  private run(
    action: ShortcutAction["action"],
    heldModKeys: string[],
    byController = false,
  ) {
    if (action.type === "toggle-overlay") {
      this.areaTracker.removeListeners();
      this.overlay.toggleActiveState();
    } else if (action.type === "paste-in-chat") {
      void typeInChat(
        action.text,
        action.send,
        this.clipboard,
        this.overlay,
        this.keys,
      );
    } else if (action.type === "trigger-event") {
      if (!this.onTrigger(action.target)) return;
      this.server.sendEventTo("broadcast", {
        name: "MAIN->CLIENT::widget-action",
        payload: { target: action.target, byController },
      });
    } else if (action.type === "stash-search") {
      void stashSearch(action.text, this.clipboard, this.overlay, this.keys);
    } else if (action.type === "copy-item") {
      this.overlay.coverGame();
      const pressPosition = this.getCursorPoint();

      this.clipboard
        .readItemText(() => {
          pressKeysToCopyItemText(heldModKeys, this.keys);
        })
        .then((clipboard) => {
          this.areaTracker.removeListeners();
          this.server.sendEventTo("last-active", {
            name: "MAIN->CLIENT::item-text",
            payload: {
              target: action.target,
              clipboard,
              position: pressPosition,
              focusOverlay: Boolean(action.focusOverlay),
            },
          });
          if (action.focusOverlay && this.overlay.wasUsedRecently) {
            this.overlay.assertOverlayActive();
          }
        })
        .catch(this.logCopyFailure);
    }
  }

  /** Copies the item under the cursor and returns its text, or null, whose reason is in the log. */
  readonly copyItemText = async (): Promise<string | null> => {
    try {
      return await this.clipboard.readItemText(() => {
        pressKeysToCopyItemText([], this.keys);
      });
    } catch (error) {
      this.logCopyFailure(error);
      return null;
    }
  };

  private logError(prefix: string, error: unknown) {
    this.logger.write(
      `error [Shortcuts] ${prefix}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  private readonly logCopyFailure = (error: unknown) => {
    if (error instanceof NoItemTextError) return;
    this.logError("Failed to copy the item text", error);
  };

  /** Runs the action of controller buttons as its hotkey would, and none for buttons that two actions share. */
  private handleControllerPress(buttons: number[]) {
    const pressed = String(buttons);
    const [entry, other] = this.controllerActions.filter(
      (candidate) => String(candidate.buttons) === pressed,
    );
    if (!entry || other) return;
    // The overlay key also works over the overlay, where the game is not active
    const closesOverlay =
      entry.action.type === "toggle-overlay" && this.overlay.isInteractable;
    if (!this.poeWindow.isActive && !closesOverlay) return;
    this.run(entry.action, [], true);
  }
}

function isStashArea(mouse: UiohookWheelEvent, poeWindow: GameWindow): boolean {
  const { x, y, height } = poeWindow.bounds;
  // The stash starts where the game's picture does, after any black bar
  const bar = wideWindowBar(poeWindow.bounds);
  if (mouse.x > x + bar + poeWindow.uiSidebarWidth) return false;
  return (
    mouse.y > y + (height * 154) / 1600 && mouse.y < y + (height * 1192) / 1600
  );
}
