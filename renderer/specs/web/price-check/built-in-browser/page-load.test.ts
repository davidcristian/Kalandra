import { beforeEach, describe, expect, it, vi } from "vitest";
import { Host } from "@/web/background/IPC";
import {
  loadFailure,
  usePageLoad,
  type FailLoadEvent,
} from "@/web/price-check/built-in-browser/page-load";

const LEAGUES = "https://www.pathofexile.com/api/trade2/data/leagues?secret=1";

// The events and their order are those of a <webview> in Electron 44
const starts = (url = LEAGUES) => ({
  url,
  isMainFrame: true,
  isInPlace: false,
});
const fails = (event: Partial<FailLoadEvent> = {}): FailLoadEvent => ({
  errorCode: -105,
  errorDescription: "ERR_NAME_NOT_RESOLVED",
  validatedURL: LEAGUES,
  isMainFrame: true,
  ...event,
});

describe("loadFailure", () => {
  it.each([
    [-106, "offline"],
    [-105, "dns"],
    [-803, "dns"],
    [-7, "timeout"],
    [-118, "timeout"],
    [-107, "certificate"],
    [-200, "certificate"],
    [-202, "certificate"],
    [-100, "connection"],
    [-104, "connection"],
    [-324, "connection"],
    [-300, "other"],
    [-312, "other"],
    [-2, "other"],
  ])("returns the reason of the error code %d, %s", (code, reason) => {
    expect(loadFailure(code)).toBe(reason);
  });
});

describe("usePageLoad", () => {
  let logged: string[];
  let load: ReturnType<typeof usePageLoad>;

  beforeEach(() => {
    logged = [];
    vi.mocked(Host.sendEvent).mockImplementation((event) => {
      if (event.name === "CLIENT->MAIN::log-entry") {
        logged.push(event.payload.message);
      }
    });
    load = usePageLoad();
  });

  it("keeps the reason of a failed load after the web view stops, and logs it without the search in the address", () => {
    load.onStartNavigation(starts());
    expect(load.page.value).toEqual({ state: "loading", url: LEAGUES });

    load.onFailLoad(fails());
    load.onStopLoading();

    expect(load.page.value).toEqual({
      state: "failed",
      url: LEAGUES,
      reason: "dns",
      error: "ERR_NAME_NOT_RESOLVED (-105)",
    });
    expect(logged).toEqual([
      "The built-in browser got ERR_NAME_NOT_RESOLVED (-105) from www.pathofexile.com",
    ]);
  });

  it("shows no message for a page that loads, also after one that failed", () => {
    load.onFailLoad(fails());
    load.onStartNavigation(starts());
    load.onNavigate({ url: LEAGUES, httpResponseCode: 200 });

    expect(load.page.value).toEqual({ state: "loaded" });
  });

  it.each([400, 403, 503])("reports the error status %d", (status) => {
    load.onNavigate({ url: LEAGUES, httpResponseCode: status });
    load.onStopLoading();

    expect(load.page.value).toEqual({
      state: "error-status",
      url: LEAGUES,
      status,
    });
    expect(logged).toHaveLength(1);
  });

  it("leaves out the failed frame of a page that loaded, such as a blocked advertisement", () => {
    load.onNavigate({ url: LEAGUES, httpResponseCode: 200 });
    load.onStartNavigation({ ...starts(), isMainFrame: false });
    load.onFailLoad(fails({ isMainFrame: false }));

    expect(load.page.value).toEqual({ state: "loaded" });
    expect(logged).toEqual([]);
  });

  it("does not report a load that another page or a download ends", () => {
    load.onStartNavigation(starts());
    load.onFailLoad(fails({ errorCode: -3, errorDescription: "ERR_ABORTED" }));
    expect(load.page.value.state).toBe("loading");

    load.onStopLoading();
    expect(load.page.value).toEqual({ state: "loaded" });
  });

  it("shows no loading text for a jump inside the page", () => {
    load.onStartNavigation({ ...starts(`${LEAGUES}#top`), isInPlace: true });

    expect(load.page.value).toEqual({ state: "loaded" });
  });
});
