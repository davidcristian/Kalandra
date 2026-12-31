import { build } from "esbuild";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// `npm ci` leaves Electron's program out, and `npm run dev` downloads it at its first start
const PROGRAMS: Partial<Record<NodeJS.Platform, string>> = {
  win32: "electron.exe",
  darwin: "Electron.app/Contents/MacOS/Electron",
};
const ELECTRON = path.join(
  process.env.ELECTRON_OVERRIDE_DIST_PATH ??
    path.join(__dirname, "../node_modules/electron/dist"),
  PROGRAMS[process.platform] ?? "electron",
);
const TRADE_SITE = "https://www.pathofexile.com";
const { ELECTRON_RUN_AS_NODE: _, ...ENV } = process.env;

// The program can be there and not start: on Linux it needs GTK and a display, and a test can download it meanwhile
function electronStarts(): boolean {
  if (process.platform === "linux" && !ENV.DISPLAY && !ENV.WAYLAND_DISPLAY) {
    return false;
  }
  const version = spawnSync(ELECTRON, ["--version"], {
    env: ENV,
    timeout: 20_000,
  });
  return version.status === 0;
}

interface Rights {
  origin: string;
  config: number | string;
  events: string;
}
interface Results {
  error?: string;
  kept: Record<string, string>;
  signedIn: string;
  parts: string[];
  blankPages: string[];
  rights: Record<
    "blankByPage" | "blankByFrame" | "tradeSite" | "overlay",
    Rights
  >;
  received: string[];
}

describe.runIf(electronStarts())("a web view in Electron", () => {
  let folder: string;
  let results: Results;

  beforeAll(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "kalandra-web-view-"));
    const outfile = path.join(folder, "main.js");
    await build({
      entryPoints: [path.join(__dirname, "web-view-in-electron.ts")],
      bundle: true,
      platform: "node",
      external: ["electron"],
      outfile,
    });
    await promisify(execFile)(ELECTRON, [outfile, folder], {
      env: ENV,
      timeout: 50_000,
    });
    const text = fs.readFileSync(path.join(folder, "results.json"), "utf8");
    results = JSON.parse(text) as Results;
    expect(results.error).toBeUndefined();
  }, 60_000);

  afterAll(() => {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
  });

  it("keeps the page when the element, the page or a frame opens about:blank or blob: in its place", () => {
    expect(results.kept).toEqual({
      "element: src about:blank": `${TRADE_SITE}/trade2`,
      "element: src blob:": `${TRADE_SITE}/trade2`,
      "element: loadURL about:blank": `${TRADE_SITE}/trade2`,
      "page: blob:": `${TRADE_SITE}/trade2`,
      "page: blob: by window.open": `${TRADE_SITE}/trade2`,
      "frame: blob: as the top page": `${TRADE_SITE}/trade2`,
    });
  });

  it("signs in through a second site, and loads the workers and frames that need no request", () => {
    expect(results.signedIn).toBe(`${TRADE_SITE}/signed-in`);
    expect(results.parts).toEqual(["worker", "blank", "blob", "srcdoc"]);
  });

  it("gives an about:blank page of a page nothing more than that page has", () => {
    const { blankByPage, blankByFrame, tradeSite, overlay } = results.rights;

    expect(results.blankPages).toEqual(["about:blank", "about:blank"]);
    expect(tradeSite).toEqual({
      origin: TRADE_SITE,
      config: "failed",
      events: "failed",
    });
    expect(blankByPage).toEqual(tradeSite);
    expect(blankByFrame).toEqual({
      ...tradeSite,
      origin: "https://sign-in.test",
    });
    // The overlay's own page gets both, so the requests above can succeed
    expect(overlay).toMatchObject({ config: 200, events: "open" });
    expect(results.received).toEqual([
      "/config 403 overlay: false",
      "/config 403 overlay: false",
      "/config 403 overlay: false",
      "/config 200 overlay: true",
      "/events overlay: true",
    ]);
  });
});
