import fs from "fs";
import path from "path";
import { vi } from "vitest";
import type { PriceSample } from "@ipc/price-sample";
import { Host } from "@/web/background/IPC";
import { PRICE_HOST } from "@/web/background/price-source";
import { usePoeninja } from "@/web/background/Prices";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import type { FetchResult } from "@/web/price-check/trade/fetch-result";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";

const API = "www.pathofexile.com/api/trade2/";
const SPECS = path.resolve(__dirname, "../../..");

const read = (file: string) => fs.readFileSync(path.join(SPECS, file), "utf8");

/** Returns a new copy of the 23 listings that the trade site once sent, the oldest answers first. */
export function savedListings(): FetchResult[] {
  return [
    ...JSON.parse(read("docs/fetchResponses.json")).result,
    ...JSON.parse(read("docs/fetchResponses2.json")),
  ];
}

let sites = 0;

/** The trade site and the price service in memory. Its listings get new IDs, since the app keeps the answers to old ones. */
class FakeTradeSite {
  /** The requests to the trade site, in order. */
  readonly asked: string[] = [];
  /** Listings that the site found but no longer has. */
  readonly ended = new Set<string>();
  /** When set, the answers to searches wait for it. */
  searchWait: Promise<void> | null = null;
  /** When set, the answers with listings wait for it. */
  fetchWait: Promise<void> | null = null;
  failsFetches = false;
  /** The body of the last search. */
  searched: unknown = null;
  /** Runs when the site gets a request for listings. */
  onFetch = () => {};
  private searches = 0;

  constructor(readonly listings: FetchResult[]) {
    sites += 1;
    for (const listing of listings) listing.id += `-${sites}`;
    vi.mocked(Host.sendEvent).mockClear();
    vi.mocked(Host.proxy).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith(`${PRICE_HOST}/prices/`)) {
        return new Response(
          read("../../../services/prices/tests/fixtures/price_file.json"),
        );
      }
      if (!url.startsWith(API)) throw new Error(`No fake for ${url}`);
      this.asked.push(url.slice(API.length));
      if (url.includes("/search/")) {
        this.searched = JSON.parse(String(init?.body));
        await this.searchWait;
        return this.search();
      }
      await this.fetchWait;
      return this.fetch(url);
    });
    // One request is allowed every 5 seconds until the site sends its limits
    for (const limits of [RATE_LIMIT_RULES.SEARCH, RATE_LIMIT_RULES.FETCH]) {
      limits.clear();
      limits.add(new RateLimiter(100, 5));
    }
  }

  async loadPrices(): Promise<void> {
    const { queuePricesFetch, findPriceByQuery } = usePoeninja();
    queuePricesFetch();
    await vi.waitFor(() => {
      if (!findPriceByQuery({ ns: "ITEM", name: "Chaos Orb" })) {
        throw new Error("The prices are not here yet");
      }
    });
  }

  private search(): Response {
    this.searches += 1;
    return Response.json({
      id: `query-${this.searches}`,
      result: this.listings.map(({ id }) => id),
      total: 4321,
      inexact: true,
    });
  }

  private fetch(url: string): Response {
    this.onFetch();
    if (this.failsFetches) return new Response("down", { status: 502 });
    const ids = url.slice(`${API}fetch/`.length).split("?")[0].split(",");
    return Response.json({
      result: ids.map((id) =>
        this.ended.has(id)
          ? null
          : this.listings.find((listing) => listing.id === id),
      ),
    });
  }
}

/** Puts a new trade site in place of the real one. */
export function openTradeSite(listings = savedListings()): FakeTradeSite {
  return new FakeTradeSite(listings);
}

/** Signs the user in, who agreed to share their price checks unless `sharing` is false. */
export function signIn(host = Host, sharing = true): void {
  const account = {
    number: 12345678,
    role: "Regular",
    mustAnswer: false,
    sharing,
  };
  host.account.value = { status: "signed-in", account };
}

/** Returns what the page sent to main as samples. A test that resets the modules passes its own `Host`. */
export function sentSamples(host = Host): PriceSample[] {
  return vi
    .mocked(host.sendEvent)
    .mock.calls.flatMap(([event]) =>
      event.name === "CLIENT->MAIN::price-sample"
        ? [JSON.parse(JSON.stringify(event.payload))]
        : [],
    );
}
