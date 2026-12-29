import path from "path";
import { dialog, shell, Menu } from "electron";
import {
  OverlayController,
  OVERLAY_WINDOW_OPTS,
} from "electron-overlay-window";
import { type ListenAddress, pageUrl } from "../listen-option";
import { isTradeSiteUrl } from "../proxy";
import type { HostConfig, IpcEventPayload } from "../../../ipc/types";
import type { ServerEvents } from "../server";
import { type Logger, logRejection } from "../RemoteLogger";
import type { PageFrame } from "./GameCapture";
import type { GameWindow } from "./GameWindow";
import { OverlayBrowserWindow } from "./OverlayBrowserWindow";
import { OverlayFocus } from "./OverlayFocus";
import { OverlayPlacement } from "./OverlayPlacement";
import { overlayKeyCommand } from "./overlay-keys";
import { watchPage } from "./page-watch";
import { showTaskbarBeside } from "./taskbar-flag";

/** The settings that `updateOpts()` reads, by their names in `HostConfig`. */
export type OverlaySettings = Pick<
  HostConfig,
  "overlayKey" | "windowTitle" | "alwaysShowOverlay" | "hideOverlayOnBlur"
>;

export class OverlayWindow {
  public isInteractable = false;
  public wasUsedRecently = true;
  private window?: OverlayBrowserWindow;
  private placement?: OverlayPlacement;
  private overlayKey: string = "Shift + Space";
  private shouldShowOverlay = true;
  private hideOverlayOnBlur = false;
  private readonly overlayFocus: OverlayFocus;

  constructor(
    private server: ServerEvents,
    private logger: Logger,
    private poeWindow: GameWindow,
  ) {
    this.overlayFocus = new OverlayFocus(logger, () => this.isInteractable);
    this.server.onEventAnyClient(
      "OVERLAY->MAIN::focus-game",
      this.assertGameActive,
    );
    this.server.onEventAnyClient("OVERLAY->MAIN::focus-overlay", () => {
      this.assertOverlayActive();
    });
    this.poeWindow.on("active-change", this.handlePoeWindowActiveChange);
    this.poeWindow.onAttach(this.handleOverlayAttached);

    this.server.onEventAnyClient("CLIENT->MAIN::used-recently", (e) => {
      this.wasUsedRecently = e.isOverlay;
    });

    if (process.argv.includes("--no-overlay")) return;

    this.server.onEventAnyClient("OVERLAY->MAIN::render-state", (e) => {
      this.shouldShowOverlay = e.shouldShow;
      this.syncWindowVisibility();
    });

    this.window = new OverlayBrowserWindow({
      icon: path.join(__dirname, process.env.STATIC, "icon.png"),
      ...OVERLAY_WINDOW_OPTS,
      // Electron rounds a frameless window's corners on Linux too, which would clip the overlay's corners there.
      // macOS keeps the default, since false there makes the window not fullscreenable.
      roundedCorners: process.platform !== "linux",
      // Each edge of a resizable window is a handle that the user can drag. macOS keeps the library's default
      resizable: process.platform === "darwin",
      width: 800,
      height: 600,
      webPreferences: {
        allowRunningInsecureContent: false,
        webviewTag: true,
        spellcheck: false,
      },
    });

    void showTaskbarBeside(this.window, this.logger); // it logs its own failure
    this.placement = new OverlayPlacement(
      this.window,
      this.logger,
      this.poeWindow,
    );

    // A reload drops the overlay's state, so only a dev run has its key. The developer tools key stays, because
    // docs/dev/runbooks/in-game-check.md reads the page's console in a packaged build with it
    const reload = process.env.VITE_DEV_SERVER_URL
      ? [{ role: "reload" as const }]
      : [];
    this.window.setMenu(
      Menu.buildFromTemplate([
        { role: "editMenu" },
        ...reload,
        { role: "toggleDevTools" },
      ]),
    );

    watchPage(this.window.webContents, this.logger);
    this.window.webContents.on("before-input-event", this.handleExtraCommands);
    this.window.webContents.on("will-attach-webview", this.checkWebview);
    this.window.webContents.on(
      "did-attach-webview",
      (_, webviewWebContents) => {
        webviewWebContents.on("before-input-event", this.handleExtraCommands);
      },
    );

    this.window.webContents.setWindowOpenHandler((details) => {
      shell
        .openExternal(details.url)
        .catch(logRejection(this.logger, "Overlay", "open a link"));
      return { action: "deny" };
    });
  }

  /** The main frame of the page in the overlay window, which `GameCapture` lets capture the game window. */
  get pageFrame(): PageFrame | undefined {
    return this.window?.webContents.mainFrame;
  }

  /** Whether the game window and the overlay have the focus, as `MAIN->OVERLAY::focus-change` sends it. */
  get focus(): IpcEventPayload<"MAIN->OVERLAY::focus-change"> {
    return { game: this.poeWindow.isActive, overlay: this.isInteractable };
  }

  loadAppPage(address: ListenAddress) {
    if (!this.window) {
      const browserUrl =
        process.env.VITE_DEV_SERVER_URL || `${pageUrl(address)}/index.html`;
      shell
        .openExternal(browserUrl)
        .catch(logRejection(this.logger, "Overlay", `open ${browserUrl}`));
      return;
    }

    const url =
      process.env.VITE_DEV_SERVER_URL ||
      `http://localhost:${address.port}/index.html`;
    const logFailedLoad = logRejection(this.logger, "Overlay", "load the page");

    this.window.loadURL(url).catch(logFailedLoad);
    if (process.env.VITE_DEV_SERVER_URL) {
      this.window.webContents.openDevTools({ mode: "detach", activate: false });
    }
  }

  /** Moves the overlay over the game window when it is not there (`OverlayPlacement.coverGame()`). */
  coverGame() {
    this.placement?.coverGame();
  }

  assertOverlayActive = () => {
    if (!this.isInteractable) {
      this.isInteractable = true;

      this.onOverlayActive();

      this.overlayFocus.take();
      this.poeWindow.isActive = false;
    }
  };

  assertGameActive = () => {
    if (this.isInteractable) {
      this.isInteractable = false;
      OverlayController.focusTarget();
      this.poeWindow.isActive = true;

      this.onGameActive();
    }
  };

  // Keys go to the window with the focus, which is the browser after a click in a browser tab
  focusGameFor = (action: string): boolean => {
    this.assertGameActive();
    if (!this.poeWindow.isActive) {
      this.logger.write(
        `warn [Overlay] Skipped ${action} because the game window does not have the focus`,
      );
    }
    return this.poeWindow.isActive;
  };

  toggleActiveState = () => {
    if (this.isInteractable) {
      this.assertGameActive();
    } else {
      this.assertOverlayActive();
    }
  };

  updateOpts(settings: OverlaySettings) {
    this.overlayKey = settings.overlayKey;
    this.poeWindow.attach(this.window, settings.windowTitle);
    this.hideOverlayOnBlur = settings.hideOverlayOnBlur;
    if (this.window) this.window.staysVisible = settings.alwaysShowOverlay;
  }

  private handleExtraCommands = (
    event: Electron.Event,
    input: Electron.Input,
  ) => {
    const command = overlayKeyCommand(input, this.overlayKey);
    if (command === "focus-game") {
      event.preventDefault();
      process.nextTick(this.assertGameActive);
    } else if (command === "toggle-overlay") {
      event.preventDefault();
      process.nextTick(this.toggleActiveState);
    }
  };

  // The page's <webview> attributes set the guest's preferences, so main resets those that give it more access
  private checkWebview = (
    event: Electron.Event,
    webPreferences: Electron.WebPreferences,
    params: Record<string, string>,
  ) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    if (isTradeSiteUrl(params.src)) return;

    event.preventDefault();
    const blocked = URL.parse(params.src);
    this.logger.write(
      `warn [Overlay] Blocked a web view that opens ${blocked ? `${blocked.protocol}//${blocked.host}` : "an address that is not a URL"}`,
    );
  };

  private handleOverlayAttached = (hasAccess?: boolean) => {
    if (hasAccess === false) {
      this.logger.write(
        "error [Overlay] PoE2 is running with administrator rights",
      );

      dialog.showErrorBox(
        "PoE2 window: no access",
        "Path of Exile 2 is running with administrator rights.\n" +
          "\n" +
          "Restart the game, and Steam if it starts the game, without administrator rights. " +
          "Kalandra needs none, and with them its stash, Ritual and Expedition prices can fail.",
      );
    } else {
      this.server.sendEventTo("broadcast", {
        name: "MAIN->OVERLAY::overlay-attached",
        payload: undefined,
      });
    }
    this.syncWindowVisibility();
  };

  private handlePoeWindowActiveChange = (isActive: boolean) => {
    if (isActive && this.isInteractable) {
      // The user left the overlay open for another program and is back, so it opens again as they left it
      if (this.overlayFocus.takeBack()) {
        this.poeWindow.isActive = false;
        return;
      }
      this.isInteractable = false;
    }
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::focus-change",
      payload: this.focus,
    });
    this.syncWindowVisibility();
  };

  private syncWindowVisibility() {
    if (!this.window || !this.hideOverlayOnBlur) return;

    if (
      this.isInteractable ||
      (this.shouldShowOverlay && this.poeWindow.isActive)
    ) {
      this.showOverlay();
    } else if (this.window.isVisible()) {
      this.window.hideFully();
    }
  }

  private showOverlay() {
    if (!this.window || this.window.isVisible() || !this.hideOverlayOnBlur)
      return;

    this.window.showInactive();
    this.window.setAlwaysOnTop(true, "screen-saver");
  }

  private onGameActive() {
    this.syncWindowVisibility();
  }

  private onOverlayActive() {
    this.showOverlay();
  }
}
