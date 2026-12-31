import type {
  IpcEvent,
  IpcEventPayload,
  UpdateInfo,
  HostState,
} from "@ipc/types";
import { type AccountState, SIGNED_OUT } from "@ipc/account";
import { type BrowserLinkState, NO_LINK } from "@ipc/browser-link";
import type { ConfigProblem } from "@ipc/config-problem";
import type { LogProblem } from "@ipc/screen-reading";
import {
  IMPORT_ROUTE,
  type ImportedSettings,
  type ImportSource,
} from "@ipc/settings-import";
import type { UnregisteredHotkey } from "@ipc/hotkeys";
import { type RequestSender, SENDER_HEADER } from "@ipc/request-sender";
import { SETTINGS_EVENTS, showsOnlySettings } from "@ipc/settings-window";
import { shallowRef } from "vue";
import { NoAccessError } from "./no-access";
import { ownFetch, ownSocket } from "./own-server";

/** The number of lines of main's log that `Host.logs` keeps for Settings, Debug. */
export const LOG_LINES = 1000;

/** The number of events that `Host.sendEvent()` keeps while the socket to main is not open. */
export const QUEUED_EVENTS = 100;

function keepLastLines(text: string, count: number): string {
  let cut = text.length - 1;
  for (let i = 0; i < count; i++) {
    cut = text.lastIndexOf("\n", cut - 1);
    if (cut === -1) return text;
  }
  return text.slice(cut + 1);
}

class HostTransport {
  private evBus = new EventTarget();
  private socket!: ReturnType<typeof ownSocket>;
  private isOpen = false;
  private queue: Array<{ name: IpcEvent["name"]; text: string }> = [];
  /** The text of the saved config that main sent last. */
  private savedConfig: string | null = null;
  logs = shallowRef("");
  version = shallowRef("0.0.00000");
  updateInfo = shallowRef<UpdateInfo>({ state: "initial" });
  /** The hotkeys of the saved config that main did not register, which the Settings window marks. */
  unregisteredHotkeys = shallowRef<UnregisteredHotkey[]>([]);
  /** What is wrong with the game's log, as main sent it last. */
  logProblem = shallowRef<LogProblem | null>(null);
  /** Whether main says that Kalandra runs as administrator. */
  isAdministrator = shallowRef(false);
  /** Whether a browser with the extension is connected, and signed in to the trade site. */
  browserLink = shallowRef<BrowserLinkState>(NO_LINK);
  /** The user's sign-in to Kalandra's website, as main sent it last. */
  account = shallowRef<AccountState>(SIGNED_OUT);
  /** Why main sent no saved config at start although config.json exists, which the start message names. */
  configProblem = shallowRef<ConfigProblem | null>(null);
  /** The folder of the Library widget's CSV files when its Output Folder is empty. */
  csvFolder = shallowRef("");
  /** Whether main uses a desktop shortcut portal (Wayland) whose prompt can be reopened from Settings. */
  desktopShortcutsConfig = shallowRef(false);
  /** Whether the active Wayland backend is missing `wl-clipboard` (`wl-paste` and `wl-copy`). */
  waylandClipboardMissing = shallowRef(false);
  /** Whether Wayland keyboard injection permission (`RemoteDesktop`) still needs approval in Settings. */
  waylandKeyboardPermissionNeeded = shallowRef(false);
  /** Whether the active Wayland portal lacks `ConfigureShortcuts` (`xdg-desktop-portal` < 1.21). */
  waylandConfigureShortcutsUnsupported = shallowRef(false);
  /** Desktop-managed trigger descriptions keyed by Kalandra's configured shortcut string (`""` when disabled). */
  desktopShortcutBindings = shallowRef<Record<string, string>>({});
  /** The focus of the game window and the overlay that main sent last, also sent to each page that connects. */
  focus = shallowRef<IpcEventPayload<"MAIN->OVERLAY::focus-change">>({
    game: false,
    overlay: false,
  });

  async init() {
    this.onEvent("MAIN->CLIENT::config-changed", ({ contents }) => {
      this.savedConfig = contents;
    });
    this.onEvent("MAIN->CLIENT::log-entry", (entry) => {
      this.logs.value = keepLastLines(
        this.logs.value + entry.message,
        LOG_LINES,
      );
    });
    this.onEvent("MAIN->CLIENT::updater-state", (info) => {
      this.updateInfo.value = info;
    });
    this.onEvent("MAIN->CLIENT::unregistered-hotkeys", (e) => {
      this.unregisteredHotkeys.value = e.hotkeys;
    });
    this.onEvent(
      "MAIN->CLIENT::desktop-shortcuts-config",
      ({
        available,
        missingClipboardTool,
        keyboardPermissionNeeded,
        configureShortcutsUnsupported,
        bindings,
      }) => {
        this.desktopShortcutsConfig.value = available;
        this.waylandClipboardMissing.value = Boolean(missingClipboardTool);
        this.waylandKeyboardPermissionNeeded.value = Boolean(
          keyboardPermissionNeeded,
        );
        this.waylandConfigureShortcutsUnsupported.value = Boolean(
          configureShortcutsUnsupported,
        );
        if (bindings) this.desktopShortcutBindings.value = bindings;
      },
    );
    this.onEvent("MAIN->CLIENT::log-problem", ({ problem }) => {
      this.logProblem.value = problem;
    });
    this.onEvent("MAIN->OVERLAY::runs-as-administrator", () => {
      this.isAdministrator.value = true;
    });
    this.onEvent("MAIN->CLIENT::browser-link", (state) => {
      this.browserLink.value = state;
    });
    this.onEvent("MAIN->CLIENT::account", (state) => {
      this.account.value = state;
    });
    this.onEvent("MAIN->OVERLAY::focus-change", (focus) => {
      this.focus.value = focus;
    });
    const { hash } = window.location;
    const events = showsOnlySettings(hash) ? SETTINGS_EVENTS : "/events";
    let wasOpen = false;
    await new Promise((resolve) => {
      this.socket = ownSocket(events, {
        onmessage: (e) => {
          this.selfDispatch(JSON.parse(e.data));
        },
        onopen: (e) => {
          // main sends its whole log history first on each connection, including one after a reconnect
          this.logs.value = "";
          this.isOpen = true;
          for (const { text } of this.queue.splice(0)) {
            this.socket.send(text);
          }
          if (wasOpen) void this.catchUp(); // It never rejects
          wasOpen = true;
          resolve(e);
        },
        onclose: () => {
          this.isOpen = false;
        },
      });
    });
  }

  /** Tells the page about a config that another page saved while this one had no connection. */
  private async catchUp(): Promise<void> {
    const known = this.savedConfig;
    try {
      const contents = await this.getConfig();
      if (contents === null || contents === known) return;
      this.selfDispatch({
        name: "MAIN->CLIENT::config-changed",
        payload: { contents },
      });
    } catch (error) {
      console.warn("[Host] Cannot read the settings again:", error);
    }
  }

  selfDispatch(event: IpcEvent) {
    this.evBus.dispatchEvent(
      new CustomEvent(event.name, {
        detail: event.payload,
      }),
    );
  }

  sendEvent(event: IpcEvent) {
    if (!this.isElectron && event.name.startsWith("OVERLAY->MAIN")) {
      return;
    }
    const text = JSON.stringify(event);
    if (this.isOpen) {
      this.socket.send(text);
      return;
    }
    // A closed socket drops the text without an error, and a connecting one throws
    if (this.queue.length >= QUEUED_EVENTS) {
      const [dropped] = this.queue.splice(0, 1);
      console.warn(
        `Dropped ${dropped.name}: ${QUEUED_EVENTS} newer events wait for the socket to main to open`,
      );
    }
    this.queue.push({ name: event.name, text });
  }

  onEvent<Name extends IpcEvent["name"]>(
    name: Name,
    cb: (payload: IpcEventPayload<Name>) => void,
  ): AbortController {
    const controller = new AbortController();
    if (!this.isElectron && name.startsWith("MAIN->OVERLAY")) {
      return controller;
    }

    this.evBus.addEventListener(
      name,
      (e) => {
        cb((e as CustomEvent<IpcEventPayload<Name>>).detail);
      },
      { signal: controller.signal },
    );
    return controller;
  }

  async getConfig(): Promise<string | null> {
    const response = await ownFetch("/config");
    if (response.status === 403) throw new NoAccessError();
    const config = (await response.json()) as HostState;
    this.version.value = config.version;
    this.updateInfo.value = config.updater;
    this.configProblem.value = config.configProblem;
    this.csvFolder.value = config.csvFolder;
    this.savedConfig = config.contents;
    return config.contents;
  }

  /** Returns whether Exiled Exchange 2 has settings on this computer. */
  async hasImportSource(): Promise<boolean> {
    const response = await ownFetch(IMPORT_ROUTE);
    if (!response.ok) throw new Error(`main answered ${response.status}`);
    return ((await response.json()) as ImportSource).found;
  }

  /** Returns the text of the settings of Exiled Exchange 2. main saves a copy of the current ones first. */
  async importSettings(): Promise<string> {
    const response = await ownFetch(IMPORT_ROUTE, { method: "POST" });
    if (!response.ok) throw new Error(`main answered ${response.status}`);
    return ((await response.json()) as ImportedSettings).contents;
  }

  async importFile(file: File): Promise<string> {
    // main reads the extension from the URL path, which a # or ? in the name would cut short
    const path = `/uploads/${encodeURIComponent(file.name)}` as const;
    const response = await ownFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    if (!response.ok) {
      throw new Error(`Storing ${file.name} failed (${response.status})`);
    }
    const body = (await response.json()) as { name: string };
    return body.name;
  }

  proxy = async (
    hostAndPath: string,
    init?: RequestInit,
    sender: RequestSender = "main",
  ): Promise<Response> => {
    const headers = new Headers(init?.headers);
    headers.set(SENDER_HEADER, sender);
    return await ownFetch(`/proxy/${hostAndPath}`, { ...init, headers });
  };

  get isElectron() {
    return navigator.userAgent.includes("Electron");
  }
}

export const MainProcess = new HostTransport();
export const Host = MainProcess;
