import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppTray, LINUX_REFRESH_MS } from "../src/AppTray";
import type { PageAddress } from "../src/network-link";
import { Logger } from "../src/RemoteLogger";
import { RunKey } from "../src/run-key";
import { FakeServer } from "./fake-server";

interface FakeImage {
  file: string;
  size: { width: number; height: number };
}

interface MenuItem {
  label?: string;
  type?: string;
  click?: () => void;
  submenu?: MenuItem[];
}

/** The icon in the tray, and the menu that each way to open it shows. */
interface ShownTray {
  image: FakeImage;
  toolTip: string;
  /** How many menus the icon got to keep. */
  keptMenus: number;
  /** Opens the menu with the button of the platform, the left one on macOS. */
  open: () => MenuItem[];
  openWithRightButton: () => MenuItem[];
}

// Stands in for the desktop: keeps the tray, every link and folder the app opens, each text it copies and
// every quit, or with failure set rejects each link, folder and text with it
const desktop = vi.hoisted(() => ({
  trays: [] as ShownTray[],
  opened: [] as string[],
  copied: [] as string[],
  quits: 0,
  failure: null as Error | null,
}));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  const image = (file: string, width: number, height: number) => ({
    file,
    size: { width, height },
    resize: (size: { width: number; height: number }) =>
      image(file, size.width, size.height),
  });
  return {
    app: {
      getVersion: () => "1.2.3",
      getPath: (name: string) => `/home/${name}`,
      quit: () => {
        desktop.quits += 1;
      },
    },
    nativeImage: { createFromPath: (file: string) => image(file, 256, 256) },
    // Opens a menu as Electron does: Windows and Linux show the kept one, Windows emits right-click only without one,
    // and macOS emits mouse-down for the left button before it shows the kept one
    Tray: class extends EventEmitter implements ShownTray {
      toolTip = "";
      keptMenus = 0;
      private kept: MenuItem[] | null = null;
      private popped: MenuItem[] | null = null;

      constructor(readonly image: FakeImage) {
        super();
        desktop.trays.push(this);
      }

      setToolTip(text: string) {
        this.toolTip = text;
      }

      setContextMenu(menu: MenuItem[]) {
        this.kept = menu;
        this.keptMenus += 1;
      }

      popUpContextMenu(menu: MenuItem[]) {
        if (process.platform === "linux") throw new Error("not on Linux");
        this.popped = menu;
      }

      open() {
        if (process.platform !== "darwin") return this.openWithRightButton();
        this.emit("mouse-down");
        return this.kept ?? [];
      }

      openWithRightButton() {
        this.popped = null;
        if (process.platform !== "linux") this.emit("mouse-enter");
        if (process.platform === "win32" && !this.kept) {
          this.emit("right-click");
        }
        return this.popped ?? this.kept ?? [];
      }
    },
    Menu: { buildFromTemplate: (template: MenuItem[]) => template },
    clipboard: {
      writeText: async (text: string) => {
        if (desktop.failure) throw desktop.failure;
        desktop.copied.push(text);
      },
    },
    shell: {
      openExternal: async (url: string) => {
        if (desktop.failure) throw desktop.failure;
        desktop.opened.push(url);
      },
      openPath: async (folder: string) => {
        if (desktop.failure) throw desktop.failure;
        desktop.opened.push(folder);
        return "";
      },
    },
  };
});

const PLATFORM = process.platform;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

function createTray() {
  const server = new FakeServer();
  const logger = new Logger(server);
  const openSettings = vi.fn();
  const tray = new AppTray(server, logger, new RunKey(), openSettings);
  return {
    server,
    logger,
    tray,
    openSettings,
    shown: desktop.trays[desktop.trays.length - 1],
  };
}

const loggedLines = (logger: Logger) =>
  logger.history
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.replace(/^\[[^\]]*\] /, ""));

// The fakes reject at once, so the tray has handled each rejection after the pending promise callbacks
async function rejectionsHandled() {
  await new Promise((resolve) => setImmediate(resolve));
}

const THIS_COMPUTER = {
  label: "This computer",
  url: "http://127.0.0.1:4321",
};
const ON_NETWORK = { label: "192.168.1.20", url: "http://192.168.1.20:4321" };
const linkAt = (url: string) =>
  expect.stringMatching(
    new RegExp(`^${url.replaceAll(".", "\\.")}/open-page\\?code=[\\w-]{43}$`),
  );

function click(menu: MenuItem[], label: string) {
  const onClick = menu.find((entry) => entry.label === label)?.click;
  expect(onClick, label).toBeDefined();
  onClick?.();
}

beforeEach(() => {
  vi.stubEnv("STATIC", "icons");
  desktop.trays = [];
  desktop.opened = [];
  desktop.copied = [];
  desktop.quits = 0;
  desktop.failure = null;
});

afterEach(() => {
  onPlatform(PLATFORM);
  vi.unstubAllEnvs();
});

describe("AppTray", () => {
  it.each([
    ["win32", "icon.ico", 256],
    ["linux", "icon.png", 256],
    ["darwin", "icon.png", 22],
  ] as const)(
    "shows the icon of %s at its size, with the version",
    (platform, file, size) => {
      onPlatform(platform);
      const { shown } = createTray();

      expect(shown.image.file).toBe(path.join(__dirname, "../src/icons", file));
      expect(shown.image.size).toEqual({ width: size, height: size });
      expect(shown.toolTip).toBe("Kalandra v1.2.3");
    },
  );

  it("lists the menu entries in order", () => {
    const { shown } = createTray();

    expect(shown.open().map((item) => item.label ?? item.type)).toEqual([
      "Settings",
      "Open in Browser",
      "Copy Link",
      "separator",
      "Open config folder",
      "Quit",
    ]);
  });

  it("opens the settings, and a new link to the page main gives it at each click", () => {
    const { tray, openSettings, shown } = createTray();
    tray.setAddresses(() => [ON_NETWORK]);

    click(shown.open(), "Settings");
    expect(openSettings).toHaveBeenCalledOnce();
    expect(desktop.opened).toEqual([]);

    click(shown.open(), "Open in Browser");
    click(shown.open(), "Open in Browser");
    const link = linkAt(ON_NETWORK.url);
    expect(desktop.opened).toEqual([link, link]);
    expect(new Set(desktop.opened).size).toBe(2);
    expect(desktop.copied).toEqual([]);
  });

  it("opens no page and copies no link before the server listens", () => {
    const { shown } = createTray();

    click(shown.open(), "Open in Browser");
    const copyLink = shown.open().find((entry) => entry.label === "Copy Link");
    expect(copyLink).toBeDefined();
    copyLink?.click?.();

    expect(desktop.opened).toEqual([]);
    expect(desktop.copied).toEqual([]);
  });

  it("copies a new link at each click when the page has one address", () => {
    const { tray, shown } = createTray();
    tray.setAddresses(() => [THIS_COMPUTER]);

    click(shown.open(), "Copy Link");
    click(shown.open(), "Copy Link");

    const link = linkAt(THIS_COMPUTER.url);
    expect(desktop.copied).toEqual([link, link]);
    expect(new Set(desktop.copied).size).toBe(2);
    expect(desktop.opened).toEqual([]);
  });

  it("lists the addresses under Copy Link when there are several, and copies the link at the clicked one", () => {
    const { tray, shown } = createTray();
    tray.setAddresses(() => [THIS_COMPUTER, ON_NETWORK]);

    const copyLink = shown.open().find((entry) => entry.label === "Copy Link");
    const entries = copyLink?.submenu ?? [];
    expect(entries.map(({ label }) => label)).toEqual([
      "This computer",
      "192.168.1.20",
    ]);
    click(entries, "192.168.1.20");
    click(entries, "This computer");
    expect(desktop.copied).toEqual([
      linkAt(ON_NETWORK.url),
      linkAt(THIS_COMPUTER.url),
    ]);

    click(shown.open(), "Open in Browser");
    expect(desktop.opened).toEqual([linkAt(THIS_COMPUTER.url)]);
  });

  describe("after the computer joins another network", () => {
    const LATER = { label: "10.0.0.7", url: "http://10.0.0.7:4321" };
    let addresses: PageAddress[] = [];

    function copyEntries(menu: MenuItem[]) {
      const copyLink = menu.find((entry) => entry.label === "Copy Link");
      return copyLink?.submenu ?? [];
    }
    const labels = (menu: MenuItem[]) =>
      copyEntries(menu).map(({ label }) => label);

    function trayOn(platform: NodeJS.Platform) {
      onPlatform(platform);
      addresses = [THIS_COMPUTER, ON_NETWORK];
      const { tray, shown } = createTray();
      tray.setAddresses(() => addresses);
      expect(labels(shown.open())).toEqual(["This computer", "192.168.1.20"]);
      return shown;
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each(["win32", "darwin"] as const)(
      "the menu that opens on %s has the address of now, also with the right button",
      (platform) => {
        const shown = trayOn(platform);

        addresses = [THIS_COMPUTER, LATER];
        const menu = shown.open();
        expect(labels(menu)).toEqual(["This computer", "10.0.0.7"]);
        click(copyEntries(menu), "10.0.0.7");
        expect(desktop.copied).toEqual([linkAt(LATER.url)]);

        addresses = [THIS_COMPUTER, ON_NETWORK];
        expect(labels(shown.openWithRightButton())).toEqual([
          "This computer",
          "192.168.1.20",
        ]);
      },
    );

    it("the menu on Linux has the address of now within 10 seconds", () => {
      const shown = trayOn("linux");

      addresses = [THIS_COMPUTER, LATER];
      expect(LINUX_REFRESH_MS).toBe(10_000);
      vi.advanceTimersByTime(10_000);
      expect(labels(shown.open())).toEqual(["This computer", "10.0.0.7"]);
    });

    it.each(["darwin", "linux"] as const)(
      "the icon on %s keeps its menu, which can be open, while the addresses stay the same",
      (platform) => {
        const shown = trayOn(platform);
        const before = shown.keptMenus;

        addresses = [...addresses];
        vi.advanceTimersByTime(60_000);
        shown.open();
        expect(shown.keptMenus).toBe(before);
      },
    );

    it("copies the link at once when only this computer's address is left", () => {
      const shown = trayOn("win32");

      addresses = [THIS_COMPUTER];
      click(shown.open(), "Copy Link");
      expect(desktop.copied).toEqual([linkAt(THIS_COMPUTER.url)]);
    });
  });

  it("opens the folder of the saved config", () => {
    const { shown } = createTray();

    click(shown.open(), "Open config folder");

    expect(desktop.opened).toEqual([path.join("/home/userData", "apt-data")]);
  });

  it("logs a page and a folder that the desktop fails to open, and a link that it fails to copy", async () => {
    const { logger, tray, shown } = createTray();
    tray.setAddresses(() => [THIS_COMPUTER]);
    desktop.failure = new Error("no application is set to open it");

    click(shown.open(), "Open in Browser");
    click(shown.open(), "Copy Link");
    click(shown.open(), "Open config folder");
    await rejectionsHandled();

    const folder = path.join("/home/userData", "apt-data");
    expect(loggedLines(logger)).toEqual([
      "error [AppTray] Cannot open http://127.0.0.1:4321: no application is set to open it",
      "error [AppTray] Cannot copy a link to http://127.0.0.1:4321: no application is set to open it",
      `error [AppTray] Cannot open ${folder}: no application is set to open it`,
    ]);
  });

  it("quits from the menu and when a page asks to quit, and not for other actions", async () => {
    const { server, shown } = createTray();

    await server.emit("CLIENT->MAIN::user-action", {
      action: "check-for-update",
    });
    expect(desktop.quits).toBe(0);

    await server.emit("CLIENT->MAIN::user-action", { action: "quit" });
    click(shown.open(), "Quit");
    expect(desktop.quits).toBe(2);
  });
});
