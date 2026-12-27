import { screen, globalShortcut } from "electron";
import { uIOhook, UiohookKey, UiohookWheelEvent } from "uiohook-napi";
import { isModKey, mergeTwoHotkeys } from "../../../ipc/KeyToCode";
import { typeInChat, stashSearch } from "./text-box";
import { shortcutToElectron } from "./accelerator";
import { registrableActions } from "./registrable-actions";
import { WidgetAreaTracker } from "../windowing/WidgetAreaTracker";
import { HostClipboard, NoItemTextError } from "./HostClipboard";
import { logKeyPresses } from "./key-log";
import type { HostConfig, ShortcutAction } from "../../../ipc/types";
import type {
  ControllerAction,
  UnregisteredHotkey,
} from "../../../ipc/hotkeys";
import type { Logger } from "../RemoteLogger";
import type { OverlayWindow } from "../windowing/OverlayWindow";
import type { GameWindow } from "../windowing/GameWindow";
import type { GameConfig } from "../host-files/GameConfig";
import type { ServerEvents } from "../server";

type UiohookKeyT = keyof typeof UiohookKey;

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
  private taken: string[] = [];
  private stashScroll = false;
  private logKeys = false;
  private areaTracker: WidgetAreaTracker;
  private clipboard: HostClipboard;

  constructor(
    private logger: Logger,
    private overlay: OverlayWindow,
    private poeWindow: GameWindow,
    private gameConfig: GameConfig,
    private server: ServerEvents,
  ) {
    this.areaTracker = new WidgetAreaTracker(server, overlay);
    this.clipboard = new HostClipboard(logger);

    this.poeWindow.on("active-change", (isActive) => {
      process.nextTick(() => {
        if (isActive === this.poeWindow.isActive) {
          if (isActive) {
            this.register();
          } else {
            this.unregister();
          }
        }
      });
    });

    this.server.onEventAnyClient("CLIENT->MAIN::user-action", (e) => {
      if (e.action === "stash-search") {
        void stashSearch(e.text, this.clipboard, this.overlay);
      }
    });

    this.server.onEventAnyClient(
      "OVERLAY->MAIN::controller-press",
      ({ buttons }) => {
        this.handleControllerPress(buttons);
      },
    );

    logKeyPresses(this.logger, this.poeWindow, () => this.logKeys);

    uIOhook.on("wheel", (e) => {
      if (!e.ctrlKey || !this.poeWindow.isActive || !this.stashScroll) return;

      if (!isStashArea(e, this.poeWindow)) {
        if (e.rotation > 0) {
          uIOhook.keyTap(UiohookKey.ArrowRight);
        } else if (e.rotation < 0) {
          uIOhook.keyTap(UiohookKey.ArrowLeft);
        }
      }
    });
  }

  updateDelay(delay: number) {
    this.clipboard.updateDelay(delay);
  }

  updateActions(settings: ShortcutSettings) {
    this.controllerActions = settings.controllerActions;
    this.stashScroll = settings.stashScroll;
    this.logKeys = settings.logKeys;
    this.clipboard.updateOptions(settings.restoreClipboard);
    const registrable = registrableActions(
      settings.shortcuts,
      this.gameConfig.showModsKey,
      this.logger,
    );
    this.actions = registrable.actions;
    this.unregistered = registrable.unregistered;
    this.taken = this.taken.filter((shortcut) =>
      this.actions.some((action) => action.shortcut === shortcut),
    );
    // Each page sends update-host-config when it loads, so this also gives the list to a page that connects later
    this.sendUnregistered();
  }

  private sendUnregistered() {
    const taken = this.taken.map((shortcut) => ({
      shortcut,
      reason: "taken" as const,
    }));
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::unregistered-hotkeys",
      payload: { hotkeys: [...this.unregistered, ...taken] },
    });
  }

  private register() {
    const taken: string[] = [];
    for (const entry of this.actions) {
      const isOk = globalShortcut.register(
        shortcutToElectron(entry.shortcut),
        () => {
          if (this.logKeys) {
            this.logger.write(
              `debug [Shortcuts] Action type: ${entry.action.type}`,
            );
          }

          if (entry.keepModKeys) {
            const nonModKey = entry.shortcut
              .split(" + ")
              .filter((key) => !isModKey(key))[0];
            uIOhook.keyToggle(UiohookKey[nonModKey as UiohookKeyT], "up");
          } else {
            entry.shortcut
              .split(" + ")
              .reverse()
              .forEach((key) => {
                uIOhook.keyToggle(UiohookKey[key as UiohookKeyT], "up");
              });
          }

          this.run(
            entry.action,
            entry.keepModKeys
              ? entry.shortcut.split(" + ").filter(isModKey)
              : [],
          );
        },
      );

      if (!isOk) {
        this.logger.write(
          `error [Shortcuts] Failed to register a shortcut "${entry.shortcut}". It is already registered by another application.`,
        );
        taken.push(entry.shortcut);
      }
    }
    if (taken.join("\n") !== this.taken.join("\n")) {
      this.taken = taken;
      this.sendUnregistered();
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
      const { text, send } = action;
      void typeInChat(text, send, this.clipboard);
    } else if (action.type === "trigger-event") {
      if (!this.onTrigger(action.target)) return;
      this.server.sendEventTo("broadcast", {
        name: "MAIN->CLIENT::widget-action",
        payload: { target: action.target, byController },
      });
    } else if (action.type === "stash-search") {
      void stashSearch(action.text, this.clipboard, this.overlay);
    } else if (action.type === "copy-item") {
      this.overlay.coverGame();
      const pressPosition = screen.getCursorScreenPoint();

      this.clipboard
        .readItemText(() => {
          pressKeysToCopyItemText(heldModKeys, this.gameConfig.showModsKey);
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
        pressKeysToCopyItemText([], this.gameConfig.showModsKey);
      });
    } catch (error) {
      this.logCopyFailure(error);
      return null;
    }
  };

  private readonly logCopyFailure = (error: unknown) => {
    if (error instanceof NoItemTextError) return;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.write(
      `error [Shortcuts] Failed to copy the item text: ${message}`,
    );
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

  private unregister() {
    globalShortcut.unregisterAll();
  }
}

function pressKeysToCopyItemText(
  pressedModKeys: string[],
  showModsKey: string,
) {
  let keys = mergeTwoHotkeys("Ctrl + C", showModsKey).split(" + ");
  keys = keys.filter((key) => key !== "C");
  if (process.platform !== "darwin") {
    // On macOS the held keys are pressed again too: without that, a shortcut such as
    // "Alt + any letter" does not copy the advanced mod descriptions.
    keys = keys.filter((key) => !pressedModKeys.includes(key));
  }

  for (const key of keys) {
    uIOhook.keyToggle(UiohookKey[key as UiohookKeyT], "down");
  }

  uIOhook.keyTap(UiohookKey.C);

  // The game dropped key releases sent right after the copy key, so they are sent 10 ms later
  setTimeout(() => {
    keys.reverse();
    for (const key of keys) {
      uIOhook.keyToggle(UiohookKey[key as UiohookKeyT], "up");
    }
  }, 10);
}

function isStashArea(mouse: UiohookWheelEvent, poeWindow: GameWindow): boolean {
  if (mouse.x > poeWindow.bounds.x + poeWindow.uiSidebarWidth) return false;

  return (
    mouse.y > poeWindow.bounds.y + (poeWindow.bounds.height * 154) / 1600 &&
    mouse.y < poeWindow.bounds.y + (poeWindow.bounds.height * 1192) / 1600
  );
}
