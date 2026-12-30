import { describe, expect, it } from "vitest";
import {
  limitPermissions,
  type PermissionSession,
} from "../src/windowing/page-permissions";

type RequestHandler = Parameters<
  PermissionSession["setPermissionRequestHandler"]
>[0];
type CheckHandler = Parameters<
  PermissionSession["setPermissionCheckHandler"]
>[0];

const OWN_PAGE = "http://localhost:51234/index.html";
const DEV_PAGE = "http://localhost:5173";
const TRADE_SITE = "https://www.pathofexile.com/trade2/search/poe2/Standard";

const WINDOW = { getType: () => "window" };
const WEBVIEW = { getType: () => "webview" };

/** Stands in for Electron's session: keeps the two handlers, and asks them as a page would. */
class FakeSession implements PermissionSession {
  private request: RequestHandler | undefined;
  private check: CheckHandler | undefined;

  setPermissionRequestHandler(handler: RequestHandler) {
    this.request = handler;
  }

  setPermissionCheckHandler(handler: CheckHandler) {
    this.check = handler;
  }

  /** Returns what a request and a check of the same page answer, which must be the same. A page without an address only requests. */
  asks(
    page: { getType: () => string } | null,
    address: string | undefined,
    permission: string,
  ): boolean {
    let granted: boolean | undefined;
    this.request?.(
      page,
      permission,
      (isGranted) => {
        granted = isGranted;
      },
      { ...(address !== undefined && { requestingUrl: address }) },
    );
    if (address !== undefined) {
      const origin = `${new URL(address).origin}/`;
      expect(this.check?.(page, permission, origin)).toBe(granted);
    }
    return granted === true;
  }
}

function limited(): FakeSession {
  const session = new FakeSession();
  limitPermissions(session, [OWN_PAGE, DEV_PAGE]);
  return session;
}

describe("limitPermissions", () => {
  it.each(["media", "display-capture", "clipboard-read", "fullscreen"])(
    "grants Kalandra's own page %s in its window",
    (permission) => {
      expect(limited().asks(WINDOW, OWN_PAGE, permission)).toBe(true);
      expect(limited().asks(WINDOW, `${DEV_PAGE}/`, permission)).toBe(true);
    },
  );

  it.each([
    "media",
    "display-capture",
    "geolocation",
    "notifications",
    "midi",
    "midiSysex",
    "clipboard-read",
    "openExternal",
    "pointerLock",
    "fullscreen",
    "fileSystem",
    "hid",
    "serial",
    "usb",
    "unknown",
    "a-permission-of-a-later-electron",
  ])("denies a page in the built-in browser %s", (permission) => {
    expect(limited().asks(WEBVIEW, TRADE_SITE, permission)).toBe(false);
  });

  it.each([
    "clipboard-sanitized-write",
    "storage-access",
    "top-level-storage-access",
  ])("grants a page in the built-in browser %s", (permission) => {
    expect(limited().asks(WEBVIEW, TRADE_SITE, permission)).toBe(true);
  });

  it("denies a page in a web view that has the address of Kalandra's own page", () => {
    expect(limited().asks(WEBVIEW, OWN_PAGE, "media")).toBe(false);
  });

  it("denies another site that one of Kalandra's windows shows", () => {
    expect(limited().asks(WINDOW, TRADE_SITE, "media")).toBe(false);
    expect(limited().asks(WINDOW, "http://localhost:9/", "media")).toBe(false);
    expect(
      limited().asks(WINDOW, "https://localhost:51234/", "geolocation"),
    ).toBe(false);
  });

  it("denies a request without a page or without an address", () => {
    expect(limited().asks(null, OWN_PAGE, "media")).toBe(false);
    expect(limited().asks(WINDOW, undefined, "media")).toBe(false);
  });

  it("denies everything sensitive when no address of the own page is a URL", () => {
    const session = new FakeSession();
    limitPermissions(session, ["not a url"]);
    expect(session.asks(WINDOW, OWN_PAGE, "media")).toBe(false);
  });
});
