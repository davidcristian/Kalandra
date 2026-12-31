import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watch } from "vue";
import { NO_LINK } from "@ipc/browser-link";
import type { RequestSender } from "@ipc/request-sender";
import { Host } from "@/web/background/IPC";
import type * as Common from "@/web/price-check/trade/common";
import type { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import type * as Route from "@/web/price-check/trade/trade-route";

const SEARCH = "www.pathofexile.com/api/trade2/search/Standard";
const CONNECTED = { ...NO_LINK, isConnected: true };
const TOO_COMPLEX =
  "Query is too complex. Please reduce the amount of filters used. Logging in will increase this limit.";

let site = "www.pathofexile.com";
let newTradeSite = false;
vi.mock("@/web/Config", () => ({
  AppConfig: () => ({
    newTradeSite,
    widgets: [{ wmType: "price-check", apiLatencySeconds: 0 }],
  }),
  poeWebApi: () => site,
}));

let route: typeof Route;
let common: typeof Common;
let sent: Array<[string, RequestSender | undefined]>;
/** The senders whose requests are signed in, and those that main cannot send. */
let signedIn: RequestSender[];
let unsent: RequestSender[];
/** Whether the trade site answers only a signed-in request, as the currency exchange did on 2026-12-29. */
let needsSignIn: boolean;
/** The senders whose searches the trade site refuses as too complex, and how it answers them. */
let tooComplex: RequestSender[];
let refusal: { status: number; hasLimits: boolean };
/** When the trade site got each request from this address. */
let counted: number[];
/** Whether the requests end without an answer of the trade site. */
let fails: boolean;

/** Answers as the trade site does, with the limits that it sent on 2026-12-25 and, signed in, on 2026-10-28. */
async function proxy(
  url: string,
  _init?: RequestInit,
  sender: RequestSender = "main",
): Promise<Response> {
  sent.push([url, sender]);
  if (/%2f|%5c/i.test(url)) {
    return new Response(null, {
      status: 403,
      headers: { "x-kalandra-not-sent": "refused" },
    });
  }
  if (unsent.includes(sender)) {
    return new Response(null, {
      status: 503,
      headers: { "x-kalandra-not-sent": "no-browser" },
    });
  }
  if (sender.startsWith("browser") && url.includes("%23")) {
    return new Response(null, {
      status: 503,
      headers: { "x-kalandra-not-sent": "browser-refused" },
    });
  }
  counted.push(Date.now());
  if (fails) return Response.json({}, { status: 502 });
  if (needsSignIn && !signedIn.includes(sender)) {
    const error = { code: 8, message: "Unauthorized" };
    return Response.json({ error }, { status: 401 });
  }
  const state = [10, 60, 300]
    .map((window) => {
      const from = Date.now() - window * 1000;
      return `${counted.filter((at) => at > from).length}:${window}:0`;
    })
    .join();
  const headers: Record<string, string> = signedIn.includes(sender)
    ? {
        "x-rate-limit-rules": "Account,Ip",
        "x-rate-limit-account": "3:5:60",
        "x-rate-limit-account-state": "1:5:0",
        "x-rate-limit-ip": "8:10:60,15:60:120,60:300:1800",
        "x-rate-limit-ip-state": state,
      }
    : {
        "x-rate-limit-rules": "Ip",
        "x-rate-limit-ip": "5:10:60,15:60:300,30:300:1800",
        "x-rate-limit-ip-state": state,
      };
  if (!tooComplex.includes(sender)) return Response.json({}, { headers });
  return Response.json(
    { error: { code: 2, message: TOO_COMPLEX } },
    {
      status: refusal.status,
      ...(refusal.hasLimits && { headers }),
    },
  );
}

const senders = () => sent.map(([, sender]) => sender);
/** Returns how many requests a limit of 5 minutes counts, and how many it allows. */
function inFiveMinutes(limits: Iterable<RateLimiter>): number[] {
  const longest = [...limits].at(-1);
  return [longest?.stack.length ?? 0, longest?.max ?? 0];
}
const search = async (sender?: Route.TradeSender) => {
  await route.sendTradeRequest("SEARCH", "search/Standard", {}, sender);
  await vi.advanceTimersByTimeAsync(20_000);
};

beforeEach(async () => {
  vi.useFakeTimers();
  [sent, unsent, counted] = [[], [], []];
  signedIn = ["browser", "browser-appraiser"];
  needsSignIn = false;
  tooComplex = [];
  refusal = { status: 400, hasLimits: true };
  fails = false;
  site = "www.pathofexile.com";
  newTradeSite = false;
  Host.browserLink.value = CONNECTED;
  vi.mocked(Host.proxy).mockImplementation(proxy);
  vi.resetModules();
  common = await import("@/web/price-check/trade/common");
  route = await import("@/web/price-check/trade/trade-route");
});

afterEach(() => {
  Host.browserLink.value = NO_LINK;
  vi.useRealTimers();
});

describe("the searches", () => {
  it("go through the browser once the app's own first one showed that it is not signed in", async () => {
    for (let count = 0; count < 3; count++) await search();
    expect(sent).toEqual([
      [SEARCH, "main"],
      [SEARCH, "browser"],
      [SEARCH, "browser"],
    ]);
  });

  it("stay in the app when it is signed in itself, in the built-in browser", async () => {
    signedIn = ["main", "browser"];
    for (let count = 0; count < 3; count++) await search();
    expect(senders()).toEqual(["main", "main", "main"]);
  });

  it("stay in the app without a connected browser, and return there when it closes", async () => {
    Host.browserLink.value = NO_LINK;
    for (let count = 0; count < 2; count++) await search();
    Host.browserLink.value = CONNECTED;
    await search();
    Host.browserLink.value = NO_LINK;
    await search();
    expect(senders()).toEqual(["main", "main", "browser", "main"]);
  });

  it("stay in the app for a trade site that has another sign-in", async () => {
    site = "pathofexile.tw";
    for (let count = 0; count < 2; count++) await search();
    expect(senders()).toEqual(["main", "main"]);
    site = "de.pathofexile.com";
    await search();
    expect(sent.at(-1)).toEqual([
      "de.pathofexile.com/api/trade2/search/Standard",
      "browser",
    ]);
  });

  it("go to the new trade site from the app when the user tries it, but only in place of the English one", async () => {
    await search();
    newTradeSite = true;
    await search();
    site = "de.pathofexile.com";
    await search();
    expect(sent).toEqual([
      [SEARCH, "main"],
      ["pathofexile2.com/api/trade/search/Standard", "main"],
      ["de.pathofexile.com/api/trade2/search/Standard", "browser"],
    ]);
  });

  it("try a browser that is not signed in again after a minute", async () => {
    signedIn = [];
    await search();
    await search();
    Host.browserLink.value = { ...CONNECTED, isSignedIn: false };
    await search();
    await search();
    await search();
    expect(senders()).toEqual(["main", "browser", "main", "main", "browser"]);
  });

  it("go out once through the app when the browser closed just before", async () => {
    await search();
    unsent = ["browser"];
    await search();
    expect(senders()).toEqual(["main", "browser", "main"]);
    expect(counted).toHaveLength(2);
    expect(Host.browserLink.value).toEqual(NO_LINK);
  });

  it("know the sign-in of each kind of request by its own answer", async () => {
    await search();
    await route.sendTradeRequest("FETCH", "fetch/a?query=b");
    await route.sendTradeRequest("EXCHANGE", "exchange/Standard");
    expect(senders()).toEqual(["main", "main", "main"]);
  });
});

describe("a search that the trade site answers only with a sign-in", () => {
  const exchange = async (sender?: Route.TradeSender) => {
    const path = "exchange/Standard";
    const answer = route.sendTradeRequest("EXCHANGE", path, {}, sender);
    await vi.advanceTimersByTimeAsync(20_000);
    return (await answer).status;
  };

  beforeEach(() => {
    needsSignIn = true;
  });

  it("goes through the browser after the refusal, and the next ones at once", async () => {
    expect(await exchange()).toBe(200);
    expect(senders()).toEqual(["main", "browser"]);
    expect(await exchange()).toBe(200);
    expect(senders()).toEqual(["main", "browser", "browser"]);
  });

  it("goes through the browser under the appraiser's name when no click started it", async () => {
    expect(await exchange("appraiser")).toBe(200);
    expect(senders()).toEqual(["appraiser", "browser-appraiser"]);
  });

  it("stays refused without a browser", async () => {
    Host.browserLink.value = NO_LINK;
    expect(await exchange()).toBe(401);
    expect(await exchange("appraiser")).toBe(401);
    expect(senders()).toEqual(["main", "appraiser"]);
  });

  it("stays refused when the browser closed just before", async () => {
    unsent = ["browser"];
    expect(await exchange()).toBe(401);
    expect(senders()).toEqual(["main", "browser"]);
    expect(Host.browserLink.value).toEqual(NO_LINK);
  });

  it("goes out once from each when neither is signed in, and finds a new sign-in of the app", async () => {
    signedIn = [];
    expect(await exchange()).toBe(401);
    expect(senders()).toEqual(["main", "browser"]);
    expect(Host.browserLink.value.isSignedIn).toBe(false);
    signedIn = ["main"];
    expect(await exchange()).toBe(200);
    expect(await exchange()).toBe(200);
    expect(senders()).toEqual(["main", "browser", "main", "main"]);
  });

  it("finds a new sign-in of the browser after a minute", async () => {
    signedIn = [];
    await exchange();
    signedIn = ["browser"];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await exchange()).toBe(200);
    expect(senders()).toEqual(["main", "browser", "browser"]);
    // Main never got the refusal as a change, so it sends the page none now
    expect(Host.browserLink.value.isSignedIn).toBe(true);
  });
});

describe("a search that the trade site refuses as too complex without a sign-in", () => {
  const ask = async (sender?: Route.TradeSender) => {
    const answer = route.sendTradeRequest("SEARCH", "search/A", {}, sender);
    await vi.advanceTimersByTimeAsync(20_000);
    return await answer;
  };
  const errorOf = async (answer: Response) =>
    ((await answer.json()) as { error?: { message: string } }).error?.message;

  beforeEach(() => {
    tooComplex = ["main", "appraiser"];
  });

  // No answer of the site to such a search is saved, so its status and headers are not known
  it.each([
    { status: 400, hasLimits: true },
    { status: 400, hasLimits: false },
    { status: 200, hasLimits: true },
    { status: 200, hasLimits: false },
  ])(
    "goes through the browser after the refusal, and the next ones at once: %j",
    async (answer) => {
      refusal = answer;
      expect(await errorOf(await ask())).toBeUndefined();
      expect(senders()).toEqual(["main", "browser"]);
      expect(await errorOf(await ask())).toBeUndefined();
      expect(senders()).toEqual(["main", "browser", "browser"]);
    },
  );

  it("goes through the browser under the appraiser's name when no click started it", async () => {
    expect((await ask("appraiser")).status).toBe(200);
    expect(senders()).toEqual(["appraiser", "browser-appraiser"]);
  });

  it("counts for the limits of both", async () => {
    await ask();
    expect(inFiveMinutes(route.tradeLimits("SEARCH"))).toEqual([2, 60]);
    expect(inFiveMinutes(common.RATE_LIMIT_RULES.SEARCH)).toEqual([2, 30]);
  });

  it.each([
    ["without a browser", () => (Host.browserLink.value = NO_LINK)],
    [
      "when the app is signed in itself",
      () => (signedIn = ["main", "browser"]),
    ],
    [
      "for a trade site that has another sign-in",
      () => (site = "pathofexile.tw"),
    ],
  ])("goes out once %s, and the caller gets the error", async (_, change) => {
    change();
    expect(await errorOf(await ask())).toBe(TOO_COMPLEX);
    expect(senders()).toEqual(["main"]);
  });

  it.each([true, false])(
    "sends the next one through a browser that connects later (refused with limits: %s)",
    async (hasLimits) => {
      refusal.hasLimits = hasLimits;
      Host.browserLink.value = NO_LINK;
      await ask();
      Host.browserLink.value = CONNECTED;
      expect(await errorOf(await ask())).toBeUndefined();
      expect(senders()).toEqual(["main", "browser"]);
    },
  );

  it("gives the caller the app's own answer when the browser closed just before", async () => {
    unsent = ["browser"];
    expect(await errorOf(await ask())).toBe(TOO_COMPLEX);
    expect(senders()).toEqual(["main", "browser"]);
    expect(counted).toHaveLength(1);
  });

  it("goes out once from each when the browser is not signed in, and then once in a minute", async () => {
    signedIn = [];
    tooComplex.push("browser");
    expect(await errorOf(await ask())).toBe(TOO_COMPLEX);
    expect(senders()).toEqual(["main", "browser"]);
    Host.browserLink.value = { ...CONNECTED, isSignedIn: false };
    expect(await errorOf(await ask())).toBe(TOO_COMPLEX);
    expect(senders()).toEqual(["main", "browser", "main"]);
  });
});

it.each([
  ["another error", { error: { code: 2, message: "Invalid query" } }],
  ["a web page", "<html></html>"],
])("sends the app's own search once that %s answers", async (_, body) => {
  vi.mocked(Host.proxy).mockImplementation(async (url, _init, sender) => {
    sent.push([url, sender]);
    return typeof body === "string"
      ? new Response(body, { status: 503 })
      : Response.json(body, { status: 400 });
  });
  await search();
  expect(senders()).toEqual(["main"]);
});

describe("a league that the extension does not request", () => {
  const send = async (kind: "SEARCH" | "EXCHANGE") => {
    const path = `${kind.toLowerCase()}/Team%20%231`;
    const answer = route.sendTradeRequest(kind, path);
    await vi.advanceTimersByTimeAsync(20_000);
    return (await answer).status;
  };

  it("gets each search once from the app, and the browser stays in use for the others", async () => {
    await search();
    expect(await send("SEARCH")).toBe(200);
    expect(await send("SEARCH")).toBe(200);
    await search();
    expect(senders()).toEqual([
      "main",
      ...["browser", "main"],
      ...["browser", "main"],
      "browser",
    ]);
    expect(counted).toHaveLength(4);
    expect(Host.browserLink.value).toEqual(CONNECTED);
    expect(inFiveMinutes(route.tradeLimits("SEARCH"))).toEqual([4, 60]);
  });

  it("waits for the app's own limits, which 30 searches through the browser used up", async () => {
    for (let count = 0; count < 30; count++) {
      await route.sendTradeRequest("SEARCH", "search/Standard");
      await vi.advanceTimersByTimeAsync(5000);
    }
    await expect(
      route.sendTradeRequest("SEARCH", "search/Team%20%231"),
    ).rejects.toThrow(/^Retry after \d+ seconds$/);
    expect(counted).toHaveLength(30);
  });

  it("sends the app's own search once when the site asks for a sign-in", async () => {
    needsSignIn = true;
    expect(await send("EXCHANGE")).toBe(401);
    expect(senders()).toEqual(["main", "browser"]);
    expect(await send("EXCHANGE")).toBe(401);
    expect(senders().slice(2)).toEqual(["browser", "main"]);
    expect(counted).toHaveLength(2);
  });
});

it("sends a search once that ends without an answer of the trade site", async () => {
  await search();
  fails = true;
  const { readTradeData } = await import(
    "@/web/price-check/trade/trade-response"
  );
  const answer = await route.sendTradeRequest("SEARCH", "search/Standard");
  await expect(readTradeData(answer)).rejects.toThrow(
    "The trade site request failed (status 502).",
  );
  expect(senders()).toEqual(["main", "browser"]);
  expect(inFiveMinutes(common.RATE_LIMIT_RULES.SEARCH)[0]).toBe(2);
});

describe("a request that main does not forward", () => {
  const refused = async (sender?: Route.TradeSender) => {
    await route.sendTradeRequest("SEARCH", "search/One%2FTwo", {}, sender);
  };
  const FAILED = "The trade site request failed (status 403).";

  it.each<Route.TradeSender>(["main", "appraiser"])(
    "fails at once and is no answer of the trade site, sent by %s",
    async (sender) => {
      const { TradeResponseError } = await import(
        "@/web/price-check/trade/trade-response"
      );
      for (let count = 0; count < 3; count++) {
        const error: unknown = await refused(sender).catch((e: unknown) => e);
        expect(error).toHaveProperty("message", FAILED);
        expect(error).not.toBeInstanceOf(TradeResponseError);
      }
      expect(senders()).toEqual([sender, sender, sender]);
      expect(inFiveMinutes(route.tradeLimits("SEARCH"))[0]).toBe(0);
    },
  );

  it("goes out once when it would go through the browser, which stays in use", async () => {
    await search();
    await expect(refused()).rejects.toThrow(FAILED);
    await search();
    expect(senders()).toEqual(["main", "browser", "browser"]);
    expect(inFiveMinutes(route.tradeLimits("SEARCH"))).toEqual([2, 60]);
  });
});

describe("a search that no click started", () => {
  it("goes the same way as the others, and keeps its name on both", async () => {
    await search("appraiser");
    await search("appraiser");
    await search();
    unsent = ["browser-appraiser"];
    await search("appraiser");
    expect(senders()).toEqual([
      ...["appraiser", "browser-appraiser", "browser"],
      ...["browser-appraiser", "appraiser"],
    ]);
  });

  it("stays in the app when that is signed in itself", async () => {
    signedIn = ["main", "appraiser", "browser", "browser-appraiser"];
    await search("appraiser");
    await search("appraiser");
    expect(senders()).toEqual(["appraiser", "appraiser"]);
  });
});

describe("the limits", () => {
  it("are those of the sign-in that the next search uses", async () => {
    await search();
    await search();
    expect(inFiveMinutes(route.tradeLimits("SEARCH"))).toEqual([2, 60]);
    Host.browserLink.value = NO_LINK;
    expect(inFiveMinutes(route.tradeLimits("SEARCH"))).toEqual([2, 30]);
    expect(route.tradeLimits("SEARCH")).toBe(common.RATE_LIMIT_RULES.SEARCH);
  });

  it("count the searches of both, so the app never sends more than its own limit allows", async () => {
    for (let count = 0; count < 12; count++) await search();
    await search("appraiser");
    await search();
    expect(inFiveMinutes(route.tradeLimits("SEARCH"))).toEqual([14, 60]);
    expect(inFiveMinutes(common.RATE_LIMIT_RULES.SEARCH)).toEqual([14, 30]);
  });

  it("make a search wait that the app has to send after 30 through the browser", async () => {
    for (let count = 0; count < 30; count++) {
      await route.sendTradeRequest("SEARCH", "search/Standard");
      await vi.advanceTimersByTimeAsync(5000);
    }
    unsent = ["browser"];
    await expect(
      route.sendTradeRequest("SEARCH", "search/Standard"),
    ).rejects.toThrow(/^Retry after \d+ seconds$/);
    expect(senders().at(-1)).toBe("browser");
  });

  it("let more searches go out through the browser than the app itself can send", async () => {
    const hold = await import("@/web/stash-prices/search-hold");
    await route.sendTradeRequest("FETCH", "fetch/a?query=b");
    for (let count = 0; count < 25; count++) {
      await route.sendTradeRequest("SEARCH", "search/Standard");
      await vi.advanceTimersByTimeAsync(8000);
    }
    expect([hold.searchHold(), hold.searchWait()]).toEqual([null, 0]);
    Host.browserLink.value = NO_LINK;
    expect(hold.searchHold()).toBe("rate-limited");
    expect(hold.searchWait()).toBeGreaterThan(0);
  });

  it("show no wait for the first answer of each sign-in, but a wait for a free slot", async () => {
    const shown: string[] = [];
    let step = "";
    const stop = watch(
      () => route.isRateLimited("FETCH"),
      (isShown) => isShown && shown.push(step),
      { flush: "sync" },
    );
    const load = async (count: number) => {
      const parts = Array.from({ length: count }, async () => {
        await route.sendTradeRequest("FETCH", "fetch/a?query=b");
      });
      await vi.advanceTimersByTimeAsync(20_000);
      await Promise.all(parts);
    };
    for (step of ["the app", "the browser", "the browser again"]) await load(2);
    expect(shown).toEqual([]);
    expect(senders()).toEqual(["main", "main", ...Array(4).fill("browser")]);
    step = "more than the site allows";
    await load(9);
    expect(new Set(shown)).toEqual(new Set([step]));
    expect(route.isRateLimited("FETCH")).toBe(false);
    stop();
  });

  it("stay as they start until the trade site sent its own", async () => {
    await route.sendTradeRequest("SEARCH", "search/Standard", {}, "appraiser");
    const limits = [...route.tradeLimits("SEARCH")];
    expect(limits.map(({ max, window }) => [max, window])).toEqual([[1, 5]]);
    expect(limits[0].stack).toHaveLength(0);
  });
});
