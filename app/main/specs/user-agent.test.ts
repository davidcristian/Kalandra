import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isOverlayUserAgent,
  nameOverlayWindow,
  nameUserAgent,
  userAgentOf,
} from "../src/user-agent";

// What Electron 44 returns on Windows, with the name and version of package.json
const electronsAgent = (name: string) =>
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ${name}/0.28.0 Chrome/152.0.7977.167 Electron/44.9.3 Safari/537.36`;

function startedApp() {
  const { name } = JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { name: string };
  const app = { userAgentFallback: electronsAgent(name) };
  nameUserAgent(app);
  return app;
}

describe("the User-Agent", () => {
  it("is that of a price check in the built-in browser, so a bot check passed there counts", () => {
    const app = startedApp();

    expect(app.userAgentFallback).toBe(electronsAgent("kalandra-main"));
    expect(userAgentOf("main", app)).toBe(app.userAgentFallback);
  });

  it("names the appraiser for its requests and keeps the rest", () => {
    expect(userAgentOf("appraiser", startedApp())).toBe(
      electronsAgent("kalandra-appraiser"),
    );
  });

  it("names the overlay window's page, and keeps the rest", () => {
    let userAgent = startedApp().userAgentFallback;
    nameOverlayWindow({
      getUserAgent: () => userAgent,
      setUserAgent: (changed) => {
        userAgent = changed;
      },
    });

    expect(userAgent).toBe(
      `${electronsAgent("kalandra-main")} kalandra-overlay`,
    );
    expect(isOverlayUserAgent(userAgent)).toBe(true);
  });

  it("is not that of the overlay window for a web view, a request of main or none", () => {
    const app = startedApp();

    expect(isOverlayUserAgent(app.userAgentFallback)).toBe(false);
    expect(isOverlayUserAgent(userAgentOf("appraiser", app))).toBe(false);
    expect(isOverlayUserAgent(undefined)).toBe(false);
  });
});
