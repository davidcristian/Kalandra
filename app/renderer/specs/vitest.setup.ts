import { shallowReactive } from "vue";
import { vi } from "vitest";
import fs from "fs";
import path from "path";
import { Config, TipsFrequency } from "@/web/Config";
import type { PriceCheckWidget, Widget } from "@/web/overlay/widgets";
import { connectParserSettings } from "@/web/parser-settings";
import { connectTradeLists } from "@/web/background/TradeData";

vi.mock("@/web/Config", async () => {
  const { tradeHost } = await import("@/web/trade-host");
  return {
    AppConfig: vi.fn((type?: string) => {
      if (!type) {
        return mockConfig;
      } else {
        return mockConfig.widgets.find((w) => w.wmType === type);
      }
    }),
    updateConfig: vi.fn(),
    saveConfig: vi.fn(),
    pushHostConfig: vi.fn(),
    TipsFrequency: {
      Always: 1,
      MoreOften: 2,
      Normal: 3,
      Rarely: 4,
      VeryRarely: 5,
      Never: 6,
    },
    poeWebApi: () =>
      mockConfig.preferredTradeSite === "www"
        ? "www.pathofexile.com"
        : tradeHost(mockConfig.language, mockConfig.realm),
  };
});
let mockConfig: Config;
connectParserSettings();
connectTradeLists();
export const setupClientStringLoaderMock = () => {
  vi.mock("@/assets/client-string-loader", () => ({
    loadClientStrings: vi.fn(async (lang) => {
      const basePath = path.resolve(__dirname, "../public/data/");
      const filePath = path.join(basePath, `${lang}/client_strings.js`);

      try {
        return (await import(/* @vite-ignore */ `${filePath}`)).default;
      } catch (error: unknown) {
        throw new Error(
          `Error loading client_strings.js for ${lang}: ${(error as Error).message}`,
        );
      }
    }),
  }));
};

export const setupFetchMock = () => {
  // @ts-expect-error: the fake returns part of a Response
  global.fetch = vi.fn(async (url) => {
    const basePath = path.resolve(__dirname, "../public/");
    const filePath = path.join(
      basePath,
      url.replace(import.meta.env.BASE_URL, ""),
    );

    const createResponse = (body: unknown, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      statusText: status === 200 ? "OK" : "Not Found",
      headers: new Headers(),
      redirected: false,
      type: "default" as ResponseType,
      url: filePath,
      clone: () => createResponse(body, status),
      body: null,
      bodyUsed: false,
      json: async () => JSON.parse(body as string),
      text: async () => body,
      arrayBuffer: async () => body as ArrayBuffer,
      blob: async () => new Blob([body as string]),
      formData: async () => {
        throw new Error("formData not implemented");
      },
    });

    try {
      if (filePath.endsWith(".ndjson")) {
        const data = fs.readFileSync(filePath, "utf8");
        return createResponse(data, 200);
      }
      if (filePath.endsWith(".bin")) {
        const data = fs.readFileSync(filePath);
        return createResponse(
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
          200,
        );
      }
      if (filePath.endsWith(".json")) {
        const data = fs.readFileSync(filePath, "utf8");
        return createResponse(data, 200);
      }
    } catch {
      return createResponse(`File not found: ${filePath}`, 404);
    }

    throw new Error(`Unhandled fetch request: ${url}`);
  });
};

vi.mock("@/web/background/IPC", () => ({
  Host: {
    proxy: vi.fn(async (url: string, init?: RequestInit) => {
      if (
        url.endsWith("api/trade2/data/stats") ||
        url.endsWith("api/trade2/data/items")
      ) {
        const filePath = path.resolve(__dirname, `data/${url.slice(-5)}.json`);
        const data = fs.readFileSync(filePath, "utf8");
        return {
          ok: true,
          status: 200,
          json: async () => JSON.parse(data),
          text: async () => data,
        };
      }
      return global.fetch(url, init);
    }),
    onEvent: vi.fn(() => new AbortController()),
    sendEvent: vi.fn(),
    getConfig: vi.fn(async () => null),
    importFile: vi.fn(async (file: File) => file.name),
    hasImportSource: vi.fn(async () => false),
    browserLink: {
      value: { isConnected: false, isSignedIn: null, isAppSignedIn: false },
    },
    account: { value: { status: "signed-out", failed: false } },
    logProblem: { value: null },
    configProblem: { value: null },
    isAdministrator: { value: false },
    csvFolder: { value: "" },
    importSettings: vi.fn(async () => "{}"),
    logs: { value: "" },
    version: { value: "0.0.00000" },
    updateInfo: { value: { state: "initial" } },
    unregisteredHotkeys: { value: [] },
    desktopShortcutsConfig: { value: false },
    waylandClipboardMissing: { value: false },
    waylandKeyboardPermissionNeeded: { value: false },
    waylandConfigureShortcutsUnsupported: { value: false },
    desktopShortcutBindings: { value: {} },
    focus: { value: { game: false, overlay: false } },
    isElectron: true,
  },
}));

/** The price check widget of the test config, with only the settings a test passes. */
export function priceCheckWidgetMock(
  settings: Partial<PriceCheckWidget> = {},
): Widget & Partial<PriceCheckWidget> {
  return {
    wmId: 2,
    wmType: "price-check",
    wmTitle: "",
    wmWants: "hide",
    wmZorder: "exclusive",
    wmFlags: ["hide-on-blur", "menu::skip"],
    savedAugments: {},
    showDpsRange: false,
    ...settings,
  };
}

export const defaultConfigMock = (overrides: Partial<Config> = {}) => {
  const defaultConfig: Config = {
    configVersion: 99999999,
    overlayKey: "default",
    overlayBackground: "",
    overlayBackgroundClose: false,
    restoreClipboard: false,
    commands: [],
    clientLog: null,
    windowTitle: "Test Window",
    logKeys: false,
    ritualPrices: false,
    exactGemLevels: false,
    priceOverlay: true,
    showCredits: true,
    setupShown: true,
    accountName: "TestAccount",
    stashScroll: false,
    language: "en",
    preferredTradeSite: "default",
    newTradeSite: false,
    realm: "pc-ggg",
    widgets: [priceCheckWidgetMock()],
    fontSize: 12,
    fontFamily: "fontin",
    theme: "slate",
    showAttachNotification: true,
    overlayAlwaysClose: false,
    logItems: false,
    tipsFrequency: TipsFrequency.Always,
    readClientLog: false,
    alwaysShowOverlay: false,
    disableSettingsAnimation: false,
    autoSaveSettings: false,
    hideOverlayOnBlur: false,
    controller: { enabled: false, bindings: {} },
    screenReading: {
      key: "F6",
      hideStashNote: false,
      hideRemnantNote: false,
      showButton: false,
      buttonOnRight: false,
      flipKey: null,
    },
  };

  mockConfig = { ...defaultConfig, ...overrides };
};

/** Lets watchers see a change of a top-level setting of the test config, as in the app. */
export const makeConfigReactive = () => {
  mockConfig = shallowReactive(mockConfig);
};

export const setupTests = (configOverrides: Partial<Config> = {}) => {
  defaultConfigMock(configOverrides);
  setupClientStringLoaderMock();
  setupFetchMock();
};
