import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { SIGNED_OUT } from "@ipc/account";
import { KEY_HEADER } from "@ipc/page-link";
import { FakeBrowser, FakeMain } from "@specs/fake-browser";
import { setupTests } from "@specs/vitest.setup";
import type * as IPC from "@/web/background/IPC";
import { signIn } from "./price-check/sharing/fake-trade-site";

const NO_ACCESS =
  "This browser has no access to Kalandra. To get it, use Open in Browser or Copy Link in Kalandra's tray menu.";

let main: FakeMain;
let browser: FakeBrowser;
/** Each WebSocket that a page opened. */
let sockets: Array<{ url: string; protocols: string | string[] }> = [];
/** Ends the WebSocket that a page opened last, as the browser does. */
let endSocket: (code: number) => void = () => {};

/** Opens an address in a tab and starts the page as main.ts does. Resolves its modules, its window and what it shows. */
async function start(address: string) {
  vi.unstubAllGlobals();
  vi.resetModules();
  // Vue reads document on import when window exists, so the imports come first
  const { Host } = await vi.importActual<typeof IPC>("@/web/background/IPC");
  const ownServer = await import("@/web/background/own-server");
  const { startApp } = await import("@/web/startup");

  const tab = browser.openTab(address);
  vi.stubGlobal("window", tab);
  vi.stubGlobal("navigator", { userAgent: "Chrome/141.0.0.0" });
  vi.stubGlobal(
    "WebSocket",
    class {
      onopen: (e: Event) => void = () => {};
      onclose: (e: { code: number }) => void = () => {};
      constructor(url: string, protocols: string | string[]) {
        sockets.push({ url, protocols });
        endSocket = (code) => {
          this.onclose({ code });
        };
        if (!main.accepts(url, protocols)) return;
        queueMicrotask(() => {
          this.onopen(new Event("open"));
        });
      }
    },
  );
  const shown: string[] = [];
  await startApp(
    async () => {
      await Host.getConfig();
    },
    (message) => {
      shown.push(message);
    },
  );
  return { Host, ownServer, tab, shown };
}

beforeEach(() => {
  setupTests();
  main = new FakeMain("key-of-the-first-run");
  main.codes.add("code-1");
  browser = new FakeBrowser(main);
  sockets = [];
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a page in a browser", () => {
  it("gets access with the code of a link, which then is in no address of the tab", async () => {
    const { tab, shown } = await start("/#code=code-1");

    expect(shown).toEqual([]);
    expect(tab.entries.map(String)).toEqual(["http://127.0.0.1:4321/"]);
    expect(main.answered).toEqual(["GET /config"]);
  });

  it("keeps access after a reload and in a second tab", async () => {
    await start("/#code=code-1");

    expect((await start("/")).shown).toEqual([]);
    expect((await start("/index.html")).shown).toEqual([]);
    expect(main.refused).toEqual([]);
  });

  it.each(["/", "/#code=code-2", "/#code="])(
    "without access shows how to get it at %s",
    async (address) => {
      expect((await start(address)).shown).toEqual([NO_ACCESS]);
    },
  );

  it("keeps its access when it opens a used link", async () => {
    await start("/#code=code-1");
    expect((await start("/#code=code-1")).shown).toEqual([]);
  });

  it("shows how to get access after a restart of Kalandra, and gets it with a new link", async () => {
    await start("/#code=code-1");
    main = new FakeMain("key-of-the-second-run");
    main.codes.add("code-2");
    browser.main = main;

    expect((await start("/")).shown).toEqual([NO_ACCESS]);
    expect((await start("/#code=code-2")).shown).toEqual([]);
    expect((await start("/")).shown).toEqual([]);
  });

  it("has access until a reload when the browser stores nothing", async () => {
    browser.storage = null;

    expect((await start("/#code=code-1")).shown).toEqual([]);
    expect((await start("/")).shown).toEqual([NO_ACCESS]);
  });
});

describe("an open page in a browser", () => {
  /** Restarts Kalandra, whose new run accepts only its own key. */
  function restart() {
    main = new FakeMain("key-of-the-second-run");
    main.codes.add("code-2");
    browser.main = main;
  }

  it("loads again when another tab stores the key of a new link, and for nothing else", async () => {
    const { tab } = await start("/#code=code-1");
    const { localStorage } = browser.openTab("/");
    localStorage.setItem("kalandra-run", main.key);
    localStorage.setItem("other", "key-of-the-second-run");
    expect(tab.reloads).toBe(0);
    localStorage.setItem("kalandra-run", "key-of-the-second-run");
    expect(tab.reloads).toBe(1);
  });

  /** Opens the page with a connection, and returns how many more it opens in each of the next seconds. */
  async function connect() {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { ownServer, tab } = await start("/#code=code-1");
    const ended = vi.fn();
    ownServer.ownSocket("/events", { onclose: ended });
    const inSeconds = async (count: number) => {
      const before = sockets.length;
      for (let second = 0; second < count; second++) {
        vi.advanceTimersByTime(1000);
        await new Promise((resolve) => setImmediate(resolve));
      }
      return sockets.length - before;
    };
    return { tab, ended, inSeconds };
  }

  it("loads again when its connection ends and main no longer accepts its key", async () => {
    const { tab, ended, inSeconds } = await connect();
    restart();
    endSocket(1006);
    expect(ended).toHaveBeenCalledOnce();
    expect(await inSeconds(1)).toBe(0);
    expect(tab.reloads).toBe(1);
  });

  it("opens no connection while Kalandra does not run, and one when it answers again", async () => {
    const { tab, inSeconds } = await connect();
    const failed = vi
      .spyOn(tab, "fetch")
      .mockRejectedValue(new TypeError("Failed to fetch"));
    endSocket(1006);
    expect(await inSeconds(3)).toBe(0);
    expect(failed).toHaveBeenCalledTimes(3);
    failed.mockResolvedValue(new Response(null, { status: 500 }));
    expect(await inSeconds(2)).toBe(0);
    failed.mockRestore();
    expect(await inSeconds(3)).toBe(1);
    expect(sockets.at(-1)).toEqual(sockets[0]);
    endSocket(1006);
    expect(await inSeconds(3)).toBe(1);
    expect(tab.reloads).toBe(0);
  });

  it.each([1000, 1001, 1005])(
    "stays closed after main ended the connection with %d",
    async (code) => {
      const { tab, inSeconds } = await connect();
      endSocket(code);
      expect(await inSeconds(3)).toBe(0);
      expect(tab.reloads).toBe(0);
    },
  );
});

describe("the page of one of main's windows", () => {
  it("sends no key of its own, since the cookie of the window has it", async () => {
    const sent: Array<Headers> = [];
    const { ownServer, tab } = await start("/index.html#settings");
    vi.spyOn(tab, "fetch").mockImplementation(async (_, init) => {
      sent.push(new Headers(init?.headers));
      return new Response("{}");
    });

    await ownServer.ownFetch("/config");
    await ownServer.ownFetch("/config", { headers: { accept: "a/b" } });
    ownServer.ownSocket("/events?settings", {});

    expect(sent.map((headers) => [...headers])).toEqual([
      [],
      [["accept", "a/b"]],
    ]);
    expect(sockets).toEqual([
      { url: "ws://127.0.0.1:4321/events?settings", protocols: [] },
    ]);
    expect(await ownServer.ownImage("a.png")).toBe("/uploads/a.png");
    expect(tab.location.hash).toBe("#settings");
  });
});

describe("every request to main", () => {
  it("has the key of a page in a browser", async () => {
    const { Host, ownServer } = await start("/#code=code-1");
    const { findSavedPrices, savePrice } = await import(
      "@/web/saved-prices/saved-prices"
    );
    const { usePriceSharing } = await import(
      "@/web/price-check/sharing/use-price-sharing"
    );
    const { Host: shared } = await import("@/web/background/IPC");

    await Host.hasImportSource();
    await Host.importSettings();
    await Host.importFile(new File(["image"], "map.png"));
    await Host.proxy("www.pathofexile.com/api/trade2/data", { method: "POST" });
    await Host.init();
    await findSavedPrices(["item"]);
    await savePrice("item", { status: "too-few" });
    signIn(shared, false);
    const scope = effectScope();
    scope.run(() => usePriceSharing());
    await vi.waitFor(() => {
      expect(main.answered).toContain("GET /price-sharing?language=en");
    });
    scope.stop();
    Object.assign(shared, { account: { value: SIGNED_OUT } });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:1" });
    await ownServer.ownImage("0f3a.png");

    expect(main.refused).toEqual([]);
    expect(main.answered).toEqual([
      "GET /config",
      "GET /config/import",
      "POST /config/import",
      "POST /uploads/map.png",
      "POST /proxy/www.pathofexile.com/api/trade2/data",
      "WebSocket ws://127.0.0.1:4321/events",
      "POST /saved-prices",
      "PUT /saved-prices",
      "GET /price-sharing?language=en",
      "GET /uploads/0f3a.png",
    ]);
  });

  it("has the key only in its header or behind the protocol of the WebSocket, never in an address", async () => {
    const { ownServer, tab } = await start("/#code=code-1");
    const fetched = vi.spyOn(tab, "fetch");
    const headers = { accept: "a/b" };
    await ownServer.ownFetch("/config", { headers });
    ownServer.ownSocket("/events", {});

    const [[path, init]] = fetched.mock.calls;
    expect(path).toBe("/config");
    expect([...new Headers(init?.headers)]).toEqual([
      ["accept", "a/b"],
      [KEY_HEADER, main.key],
    ]);
    expect(headers).toEqual({ accept: "a/b" });
    expect(sockets).toEqual([
      {
        url: "ws://127.0.0.1:4321/events",
        protocols: ["kalandra-run", main.key],
      },
    ]);
  });
});

describe("an uploaded image in a browser", () => {
  it("is one copy in memory for each name", async () => {
    const { ownServer } = await start("/#code=code-1");
    const made: Blob[] = [];
    vi.stubGlobal("URL", {
      createObjectURL: (blob: Blob) => `blob:${made.push(blob)}`,
    });

    const [first, again] = await Promise.all([
      ownServer.ownImage("a.png"),
      ownServer.ownImage("a.png"),
    ]);
    expect([first, again]).toEqual(["blob:1", "blob:1"]);
    expect(await ownServer.ownImage("b.png")).toBe("blob:2");
    expect(await made[0].text()).toContain("/uploads/a.png");
  });

  it("keeps its address when main does not send it, and is asked for again", async () => {
    const { ownServer, tab } = await start("/#code=code-1");
    const fetched = vi
      .spyOn(tab, "fetch")
      .mockResolvedValue(new Response(null, { status: 404 }));

    expect(await ownServer.ownImage("a.png")).toBe("/uploads/a.png");
    expect(await ownServer.ownImage("a.png")).toBe("/uploads/a.png");
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});
