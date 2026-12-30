import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import {
  checkWebview,
  keepPageOnHttps,
  keepWebViewsOnHttps,
  limitWebViews,
} from "../src/windowing/web-view";
import { FakeSession } from "./fake-session";
import { FakeWebView } from "./fake-web-view";

vi.mock("electron", () => ({}));

const OWN_PAGE = "http://127.0.0.1:4321/index.html";

function watched() {
  const session = new FakeSession();
  const lines: string[] = [];
  keepWebViewsOnHttps(session, { write: (line) => lines.push(line) });
  return { session, lines };
}

// What Electron 44 passed for a <webview> with an address alone
const NO_ATTRIBUTES = {
  nodeIntegration: false,
  nodeIntegrationInSubFrames: false,
  plugins: false,
  zoomFactor: 1,
  disablePopups: true,
  webSecurity: true,
  enableBlinkFeatures: "",
  disableBlinkFeatures: "",
  partition: "",
  contextIsolation: true,
  nodeIntegrationInWorker: false,
  sandbox: true,
};
// The opposite of each value that the app means a web view to have, and names from the `webpreferences` attribute
const EVERY_ATTRIBUTE = {
  nodeIntegration: true,
  nodeIntegrationInSubFrames: true,
  nodeIntegrationInWorker: true,
  plugins: true,
  zoomFactor: "3",
  disablePopups: false,
  webSecurity: false,
  enableBlinkFeatures: "FeatureA",
  disableBlinkFeatures: "FeatureB",
  partition: "persist:other",
  preload: "/page/preload.js",
  contextIsolation: false,
  sandbox: false,
  allowRunningInsecureContent: true,
  experimentalFeatures: true,
  webviewTag: true,
  javascript: false,
  images: false,
  devTools: false,
  spellcheck: false,
  type: "window",
  unknown: true,
};

/** Returns what is left for Electron after the check of a web view with these preferences and attributes. */
function checked(given: object, attributes: Record<string, string> = {}) {
  const webPreferences = { ...given };
  const params = { src: "https://www.pathofexile.com/trade2", ...attributes };
  const event = {
    preventDefault: () => {
      throw new Error("The web view was blocked");
    },
  };
  checkWebview(event, webPreferences, params, { write: () => {} });
  return { webPreferences, params };
}

describe("checkWebview", () => {
  it.each([
    ["no attribute", NO_ATTRIBUTES],
    ["every attribute", EVERY_ATTRIBUTE],
  ])("gives a web view with %s the same preferences", (_, given) => {
    expect(checked(given).webPreferences).toStrictEqual({
      allowRunningInsecureContent: false,
      contextIsolation: true,
      disablePopups: true,
      experimentalFeatures: false,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      plugins: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    });
  });

  it("keeps the address and the number of a web view, and no other attribute", () => {
    const { params } = checked(NO_ATTRIBUTES, {
      instanceId: "1",
      useragent: "Browser/1 kalandra-overlay",
      httpreferrer: "https://other.example/",
      partition: "persist:other",
      webpreferences: "webSecurity=no",
    });

    expect(params).toStrictEqual({
      instanceId: "1",
      src: "https://www.pathofexile.com/trade2",
    });
  });
});

describe("keepPageOnHttps", () => {
  function kept() {
    const page = new FakeWebView();
    const lines: string[] = [];
    keepPageOnHttps(page, { write: (line) => lines.push(line) });
    return { page, lines, first: page.shown };
  }

  it("lets the page and the element open another https site", async () => {
    const { page, lines } = kept();

    page.pageOpens("https://sign-in.example/start");
    expect(page.shown).toBe("https://sign-in.example/start");
    await page.loadURL("https://www.pathofexile.com/trade2/search");
    expect(page.shown).toBe("https://www.pathofexile.com/trade2/search");
    expect(lines).toEqual([]);
  });

  it.each([
    ["blob:https://www.pathofexile.com/0b0f4a5e", "blob://"],
    [OWN_PAGE, "http://127.0.0.1:4321"],
    ["data:text/plain,hello", "data://"],
    ["no address", "an address that is not a URL"],
  ])("keeps the page when it opens %s, and logs it", (url, logged) => {
    const { page, lines, first } = kept();

    page.pageOpens(url);

    expect(page.shown).toBe(first);
    expect(lines).toEqual([
      `warn [Overlay] Stopped a web view from loading ${logged}`,
    ]);
  });

  it.each([
    ["about:blank", "about://"],
    ["blob:http://127.0.0.1:4321/0b0f4a5e", "blob://"],
    [OWN_PAGE, "http://127.0.0.1:4321"],
    ["view-source:https://www.pathofexile.com/", "view-source://"],
    ["no address", "an address that is not a URL"],
  ])("keeps the page when its element gets %s", async (url, logged) => {
    const { page, lines, first } = kept();

    await expect(page.loadURL(url)).rejects.toThrow("only https: pages");

    expect(page.shown).toBe(first);
    expect(lines).toEqual([
      `warn [Overlay] Stopped a web view from loading ${logged}`,
    ]);
  });
});

describe("keepWebViewsOnHttps", () => {
  it.each([
    "https://www.pathofexile.com/trade2/search/poe2/Standard",
    "https://sign-in.example/start?from=trade",
    "HTTPS://WWW.PATHOFEXILE.COM/login",
  ])("lets a web view load %s", (url) => {
    const { session, lines } = watched();

    expect(session.sends("webview", url)).toBe(true);
    expect(lines).toEqual([]);
  });

  it.each([
    [OWN_PAGE, "http://127.0.0.1:4321"],
    ["http://www.pathofexile.com/trade2?q=abc", "http://www.pathofexile.com"],
    ["file:///C:/Users/someone/page.html", "file://"],
    ["data:text/plain,hello", "data://"],
    ["no address", "an address that is not a URL"],
  ])("stops a web view from loading %s, and logs its site", (url, logged) => {
    const { session, lines } = watched();

    expect(session.sends("webview", url)).toBe(false);
    expect(lines).toEqual([
      `warn [Overlay] Stopped a web view from loading ${logged}`,
    ]);
  });

  it("lets the pages of Kalandra's own windows load", () => {
    const { session, lines } = watched();

    expect(session.sends("window", OWN_PAGE)).toBe(true);
    expect(session.sends(undefined, OWN_PAGE)).toBe(true);
    expect(lines).toEqual([]);
  });

  it("stops a WebSocket of a web view that is not wss, such as one to the app's own events", () => {
    const { session, lines } = watched();
    const events = "ws://127.0.0.1:4321/events";

    expect(session.sends("webview", events, "webSocket")).toBe(false);
    expect(lines).toEqual([
      "warn [Overlay] Stopped a web view from loading ws://127.0.0.1:4321",
    ]);
    expect(
      session.sends("webview", "wss://www.pathofexile.com/live", "webSocket"),
    ).toBe(true);
    expect(session.sends("window", events, "webSocket")).toBe(true);
  });

  it("checks the page and the WebSockets of a web view, not its frames and files", () => {
    const { session, lines } = watched();

    expect(session.sends("webview", OWN_PAGE, "subFrame")).toBe(true);
    expect(session.sends("webview", OWN_PAGE, "image")).toBe(true);
    expect(lines).toEqual([]);
  });
});

describe("limitWebViews", () => {
  it("logs a few stops of all web views together in a minute, and stops each one", async () => {
    const session = new FakeSession();
    const host = Object.assign(new EventEmitter(), { session });
    const lines: string[] = [];
    let now = 0;
    limitWebViews(host, { write: (line) => lines.push(line) }, () => now);
    const page = new FakeWebView();
    host.emit("did-attach-webview", {}, page);
    let blocked = 0;
    const event = { preventDefault: () => blocked++ };
    const events = "ws://127.0.0.1:4321/events";

    host.emit("will-attach-webview", event, {}, { src: "about:blank" });
    page.pageOpens("blob:https://www.pathofexile.com/0b0f4a5e");
    for (let i = 0; i < 100; i++) {
      expect(session.sends("webview", events, "webSocket")).toBe(false);
    }
    await expect(page.loadURL("about:blank")).rejects.toThrow("https:");
    host.emit("will-attach-webview", event, {}, { src: "about:blank" });

    expect(blocked).toBe(2);
    expect(page.shown).toBe("https://www.pathofexile.com/trade2");
    expect(lines).toEqual([
      "warn [Overlay] Blocked a web view that opens about://",
      "warn [Overlay] Stopped a web view from loading blob://",
      "warn [Overlay] Stopped a web view from loading ws://127.0.0.1:4321",
    ]);

    now = 60_000;
    page.pageOpens(OWN_PAGE);
    expect(lines.slice(3)).toEqual([
      "warn [Overlay] Stopped a web view from loading http://127.0.0.1:4321 (stops left out before it: 101)",
    ]);
  });
});
