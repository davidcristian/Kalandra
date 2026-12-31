import path from "path";
import {
  app,
  Tray,
  Menu,
  type MenuItemConstructorOptions,
  shell,
  nativeImage,
} from "electron";
import type { ServerEvents } from "./server";
import { type Logger, logRejection } from "./RemoteLogger";
import type { PageAddress } from "./network-link";
import type { RunKey } from "./run-key";
import { copyPageLink, openOwnPage } from "./windowing/own-page";

/** How often the menu gets the addresses on Linux, where Electron has no event before the menu opens. */
export const LINUX_REFRESH_MS = 10_000;

export class AppTray {
  private tray: Tray;
  /** Returns the addresses that the page has now, this computer first, and none before the server listens. */
  private findAddresses: () => PageAddress[] = () => [];
  /** The addresses in the menu that the icon keeps, as text. */
  private keptAddresses?: string;

  constructor(
    server: ServerEvents,
    private readonly logger: Logger,
    private readonly runKey: Pick<RunKey, "createLinkPath">,
    private readonly openSettings: () => void,
  ) {
    let trayImage = nativeImage.createFromPath(
      path.join(
        __dirname,
        process.env.STATIC,
        process.platform === "win32" ? "icon.ico" : "icon.png",
      ),
    );

    if (process.platform === "darwin") {
      // Mac image size needs to be smaller, or else it looks huge. Size
      // guideline is from https://iconhandbook.co.uk/reference/chart/osx/
      trayImage = trayImage.resize({ width: 22, height: 22 });
    }

    this.tray = new Tray(trayImage);
    this.tray.setToolTip(`Kalandra v${app.getVersion()}`);
    this.keepMenuCurrent();

    server.onEventAnyClient("CLIENT->MAIN::user-action", ({ action }) => {
      if (action === "quit") {
        app.quit();
      }
    });
  }

  /** Passes how to find the page's addresses once the server listens. Copy Link lists them when there are several. */
  setAddresses(findAddresses: () => PageAddress[]) {
    this.findAddresses = findAddresses;
    if (process.platform !== "win32") this.refreshMenu();
  }

  /** Shows the addresses of the moment the user opens the menu, and on Linux those of the last refresh. */
  private keepMenuCurrent() {
    if (process.platform === "win32") {
      // An icon that keeps no menu emits this for each click and key that opens one
      this.tray.on("right-click", () => {
        this.tray.popUpContextMenu(this.buildMenu(this.findAddresses()));
      });
      return;
    }
    this.refreshMenu();
    if (process.platform === "darwin") {
      // macOS opens the kept menu right after mouse-down, which Electron does not emit for the right button
      this.tray.on("mouse-enter", this.refreshMenu);
      this.tray.on("mouse-down", this.refreshMenu);
      return;
    }
    setInterval(this.refreshMenu, LINUX_REFRESH_MS);
  }

  /** Gives the icon a new menu, but only when the addresses changed, since that closes an open one. */
  private readonly refreshMenu = () => {
    const addresses = this.findAddresses();
    const text = JSON.stringify(addresses);
    if (text === this.keptAddresses) return;
    this.keptAddresses = text;
    this.tray.setContextMenu(this.buildMenu(addresses));
  };

  private copyLinkEntry(addresses: PageAddress[]): MenuItemConstructorOptions {
    const label = "Copy Link";
    const entries = addresses.map((address) => ({
      label: address.label,
      click: () => {
        copyPageLink(address.url, this.runKey, this.logger, "AppTray");
      },
    }));
    if (entries.length > 1) return { label, submenu: entries };
    return { label, click: entries[0]?.click };
  }

  private buildMenu(addresses: PageAddress[]): Menu {
    return Menu.buildFromTemplate([
      {
        label: "Settings",
        click: this.openSettings,
      },
      {
        label: "Open in Browser",
        click: () => {
          const [own] = addresses;
          if (!own) return;
          openOwnPage(own.url, this.runKey, this.logger, "AppTray");
        },
      },
      this.copyLinkEntry(addresses),
      { type: "separator" },
      {
        label: "Open config folder",
        click: () => {
          const folder = path.join(app.getPath("userData"), "apt-data");
          shell
            .openPath(folder)
            .catch(logRejection(this.logger, "AppTray", `open ${folder}`));
        },
      },
      {
        label: "Quit",
        click: () => {
          app.quit();
        },
      },
    ]);
  }
}
