import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type * as IPC from "@/web/background/IPC";
import { startApp } from "@/web/startup";

let Host: typeof IPC.Host;

beforeAll(async () => {
  ({ Host } = await vi.importActual<typeof IPC>("@/web/background/IPC"));
});

/** Starts the page as main.ts does, with a main that answers its first request with this status. */
async function startWith(status: number): Promise<string> {
  vi.stubGlobal("window", {
    location: { hash: "", pathname: "/" },
    localStorage: { getItem: () => null },
    addEventListener: () => undefined,
    fetch: async () => new Response(null, { status }),
  });
  const shown: string[] = [];
  await startApp(
    async () => {
      await Host.getConfig();
    },
    (message) => {
      shown.push(message);
    },
  );
  expect(shown).toHaveLength(1);
  return shown[0];
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("a page without access says how to get it, and does not advise a restart", async () => {
  expect(await startWith(403)).toBe(
    "This browser has no access to Kalandra. To get it, use Open in Browser or Copy Link in Kalandra's tray menu.",
  );
});

it("another failure of the first request keeps its reason and advice", async () => {
  const message = await startWith(500);
  expect(message).toContain("Kalandra cannot start: ");
  expect(message).toContain("Restart Kalandra.");
});
