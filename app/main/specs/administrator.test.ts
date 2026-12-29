import { execFileSync } from "node:child_process";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  readIsAdministrator,
  reportAdministrator,
} from "../src/windowing/administrator";
import { FakeServer } from "./fake-server";
import { CONFIG } from "./host-config-fixture";

const PLATFORM = process.platform;
const MESSAGE = {
  name: "MAIN->OVERLAY::runs-as-administrator",
  payload: undefined,
};

/** Stands in for the rights that Windows gives this process, or null when it does not return them. */
const windows = vi.hoisted((): { elevation: number | null } => ({
  elevation: 0,
}));

vi.mock("koffi", () => ({
  default: {
    load: (file: string) => ({
      func:
        (definition: string) =>
        (token: number, kind: number, value: number[], bytes: number) => {
          const isRightCall =
            file === "advapi32.dll" &&
            definition.includes(" GetTokenInformation(") &&
            [token, kind, bytes].join() === "-4,20,4";
          if (!isRightCall || windows.elevation === null) return 0;
          value[0] = windows.elevation;
          return 1;
        },
    }),
  },
}));

let lines: string[];
let server: FakeServer;

const logger = { write: (line: string) => lines.push(line) };

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

/** Sends what each page sends when it loads. */
async function loadPage() {
  await server.emit("CLIENT->MAIN::update-host-config", CONFIG);
  await setImmediate();
}

beforeEach(() => {
  [lines, server] = [[], new FakeServer()];
  windows.elevation = 0;
  onPlatform("win32");
});

afterEach(() => {
  onPlatform(PLATFORM);
});

describe("readIsAdministrator", () => {
  it("returns what Windows says about the rights of the process", async () => {
    expect(await readIsAdministrator()).toBe(false);
    windows.elevation = 1;
    expect(await readIsAdministrator()).toBe(true);
  });

  it("rejects when Windows does not return them", async () => {
    windows.elevation = null;
    await expect(readIsAdministrator()).rejects.toThrow(
      "Windows did not return its rights",
    );
  });

  it.runIf(PLATFORM === "win32")(
    "reads the same rights from the real Windows as whoami",
    async () => {
      vi.doUnmock("koffi");
      vi.resetModules();
      const real = await import("../src/windowing/administrator");
      // Git Bash has a whoami of its own
      const whoami = path.join(
        process.env.SystemRoot ?? "C:\\Windows",
        "System32/whoami.exe",
      );
      const groups = execFileSync(whoami, ["/groups"], { encoding: "utf8" });
      // The labels of a process with administrator rights and of one of the system
      const isHigh = /S-1-16-(12288|16384)\b/.test(groups);
      expect(await real.readIsAdministrator()).toBe(isHigh);
    },
  );
});

describe("reportAdministrator", () => {
  it("logs administrator rights once, and tells each page that loads", async () => {
    reportAdministrator(server, logger, async () => true);
    await loadPage();
    await loadPage();

    expect(server.sent).toEqual([MESSAGE, MESSAGE]);
    expect(lines).toEqual([
      "warn [GameCapture] Kalandra runs as administrator, so Windows can fail to give it a picture of the game window",
    ]);
  });

  it("says nothing without administrator rights", async () => {
    reportAdministrator(server, logger, async () => false);
    await loadPage();

    expect([server.sent, lines]).toEqual([[], []]);
  });

  it("logs why it cannot read the rights, and tells the page nothing", async () => {
    reportAdministrator(server, logger, async () => {
      throw new Error("no koffi");
    });
    await loadPage();

    expect(server.sent).toEqual([]);
    expect(lines).toEqual([
      "error [GameCapture] Cannot read the rights of Kalandra: no koffi",
    ]);
  });

  it.each(["linux", "darwin"] as const)(
    "reads nothing on %s",
    async (platform) => {
      onPlatform(platform);
      let readings = 0;
      reportAdministrator(server, logger, async () => {
        readings += 1;
        return true;
      });
      await loadPage();

      expect([readings, server.sent]).toEqual([0, []]);
    },
  );
});
