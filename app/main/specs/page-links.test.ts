import { beforeEach, describe, expect, it, vi } from "vitest";
import { isWebLink, openWebLink } from "../src/windowing/page-links";

// Stands in for the desktop: the addresses it was asked to open, or a browser that fails to start
const desktop = vi.hoisted(() => ({
  opened: [] as string[],
  failure: null as Error | null,
}));

vi.mock("electron", () => ({
  shell: {
    openExternal: async (url: string) => {
      if (desktop.failure) throw desktop.failure;
      desktop.opened.push(url);
    },
  },
}));

class FakeLogger {
  readonly lines: string[] = [];

  write(line: string) {
    this.lines.push(line);
  }
}

beforeEach(() => {
  desktop.opened = [];
  desktop.failure = null;
});

describe("isWebLink", () => {
  it.each([
    "https://www.pathofexile.com/trade2/search/poe2/Standard",
    "http://localhost:4321/index.html",
    "HTTPS://POE.NINJA/poe2",
  ])("accepts %s", (url) => {
    expect(isWebLink(url)).toBe(true);
  });

  it.each([
    "file:///C:/Windows/System32/calc.exe",
    "\\\\host\\share\\run.bat",
    "C:\\Windows\\System32\\calc.exe",
    "ms-settings:privacy",
    "steam://run/1",
    "mailto:someone@example.com",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "about:blank",
    "/index.html",
    "",
  ])("rejects %s", (url) => {
    expect(isWebLink(url)).toBe(false);
  });
});

describe("openWebLink", () => {
  it("opens a web address in the browser", () => {
    const logger = new FakeLogger();
    openWebLink("https://example.com/a?b=c", logger, "Overlay");
    expect(desktop.opened).toEqual(["https://example.com/a?b=c"]);
    expect(logger.lines).toEqual([]);
  });

  it("opens no file, and logs only its scheme", () => {
    const logger = new FakeLogger();
    openWebLink("file:///C:/Users/someone/secret.html", logger, "Settings");
    openWebLink("no address", logger, "Settings");
    expect(desktop.opened).toEqual([]);
    expect(logger.lines).toEqual([
      "warn [Settings] Did not open a link that is not a web address (file:)",
      "warn [Settings] Did not open a link that is not a web address (not a URL)",
    ]);
  });

  it("logs a browser that fails to open", async () => {
    desktop.failure = new Error("no browser");
    const logger = new FakeLogger();
    openWebLink("https://example.com/", logger, "Overlay");
    await vi.waitFor(() => {
      expect(logger.lines).toEqual([
        "error [Overlay] Cannot open a link: no browser",
      ]);
    });
  });
});
