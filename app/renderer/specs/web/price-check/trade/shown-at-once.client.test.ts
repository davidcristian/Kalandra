import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { h, shallowRef, type ShallowRef } from "vue";
import {
  createApp,
  descendants,
  fakeNode,
  type FakeNode,
} from "@specs/fake-page";
import { MagicGoldRing, RareDagger, RareGoldAmulet } from "@specs/Parser/items";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { parseClipboard, type ParsedItem } from "@/parser";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";
import CheckedItem from "@/web/price-check/CheckedItem.vue";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import { openTradeSite, savedListings } from "../sharing/fake-trade-site";

vi.mock("vue3-apexcharts", () => ({ default: { render: () => null } }));
// The fake page has no layout, which tippy.js reads to place a tooltip
vi.mock("tippy.js", () => ({ default: () => ({ destroy: () => {} }) }));
// The filters have more kinds of form fields than the fake page, and no test here changes one
vi.mock("@/web/price-check/filters/FiltersBlock.vue", () => ({
  default: { render: () => null },
}));

vi.mock("@/web/background/Leagues", async () => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = computed(() => ({
    id: selectedId.value,
    realm: "pc-ggg",
    isPopular: true,
  }));
  return { useLeagues: () => ({ selectedId, selected, list: [] }) };
});

const API = "www.pathofexile.com/api/trade2/";
/** How long the window shows an item before a currency tab sends a request of its own. */
const TAB_WAIT = 900;

const CONFIG = {
  widgets: [
    priceCheckWidgetMock({
      smartInitialSearch: true,
      suggestedPrice: true,
      showSeller: "ign",
      coreCurrency: "exalted",
      searchStatRange: 10,
    }),
  ],
};

const parsed = (text: string) => parseClipboard(text)._unsafeUnwrap();
const currency = (name: string) =>
  parsed(`Item Class: Stackable Currency
Rarity: Currency
${name}
--------
Stack Size: 1/20`);

/** An exchange answer with one offer. A `total` over 100 leaves out the offers in Exalted Orbs. */
function exchangeAnswer(seller: string, paid = "divine", total = 150) {
  const listing = {
    indexed: "2026-10-25T18:00:00Z",
    account: { name: `${seller}#0001`, lastCharacterName: seller },
    offers: [
      {
        exchange: { currency: paid, amount: 1 },
        item: { amount: 1, stock: 40 },
      },
    ],
  };
  const result = { [seller]: { id: seller, listing } };
  return { id: "query", total, result };
}

/** A search of the trade site and the answer with all its listings, whose sellers get the name `seller`. */
function searchAnswers(seller: string) {
  const listings = savedListings().slice(0, 10);
  listings.forEach((listing, i) => {
    listing.id = `${seller}-${i}`;
    listing.listing.account.name = `${seller}${i}#0001`;
    listing.listing.account.lastCharacterName = `${seller}${i}`;
  });
  const ids = listings.map(({ id }) => id);
  return [{ id: seller, result: ids, total: 10 }, { result: listings }];
}

describe("CheckedItem.vue when the trade site answers", () => {
  /** The requests to the trade site, each held until the test answers it. */
  let asked: Array<{ kind: string; resolve: (answer: Response) => void }>;
  let body: FakeNode;
  let item: ShallowRef<ParsedItem>;
  let open: (first: ParsedItem) => Promise<void>;
  let unmount: () => void;

  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const kinds = () => asked.map(({ kind }) => kind);
  const shown = () =>
    descendants(body)
      .map(({ text }) => text)
      .join(" ")
      .replace(/\s+/g, " ");

  async function show(next: ParsedItem) {
    item.value = next;
    await pass(0);
  }

  /** Answers the last request. */
  async function answer(json: unknown) {
    present(asked.at(-1)).resolve(Response.json(json));
    await pass(0);
  }

  async function clickTab(name: "exa" | "divine") {
    const button = descendants(body).find(
      ({ tag, children }) =>
        tag === "button" &&
        children.some(({ props }) => props.src === `/images/${name}.png`),
    );
    (present(button).props.onClick as () => void)();
    await pass(0);
  }

  beforeAll(async () => {
    setupTests(CONFIG);
    await loadGameData("en");
    await openTradeSite().loadPrices();
  });

  beforeEach(async () => {
    setupTests(CONFIG);
    vi.stubGlobal("document", {
      documentElement: { lang: "" },
      querySelector: () => null,
    });
    vi.stubGlobal("window", new EventTarget());
    const i18n = await init("en");

    vi.useFakeTimers();
    asked = [];
    vi.mocked(Host.proxy).mockImplementation((url) => {
      const { promise, resolve } = Promise.withResolvers<Response>();
      const kind = String(url).slice(API.length).split("/")[0];
      asked.push({ kind, resolve });
      return promise;
    });
    // One request is allowed every 5 seconds until the site sends its limits
    for (const limits of Object.values(RATE_LIMIT_RULES)) {
      limits.clear();
      limits.add(new RateLimiter(100, 5));
    }

    body = fakeNode("body");
    open = async (first) => {
      item = shallowRef(first);
      const app = createApp({
        render: () =>
          h(CheckedItem, { item: item.value, advancedCheck: false }),
      });
      app.use(i18n);
      app.provide("builtin-browser", () => {});
      app.mount(body);
      unmount = () => app.unmount();
      await pass(0);
    };
  });

  afterEach(() => {
    unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the listings and the estimated value as soon as they arrive", async () => {
    const [search, listings] = searchAnswers("AtOnce");
    await open(parsed(RareDagger.rawText));
    expect(shown()).toContain("Matched: ...");
    expect(shown()).toContain("Estimated value: ...");

    await answer(search);
    expect(shown()).toContain("Matched: 10");
    expect(shown()).toContain("Estimated value: ...");

    await answer(listings);
    expect(shown()).toMatch(/Estimated value: ~ [\d.]+ /);
    expect(shown()).toContain("AtOnce0");
  });

  it("opens a magic item with its base, and a rare one with its category", async () => {
    await open(parsed(MagicGoldRing.rawText));
    expect(shown()).toContain("Gold Ring");

    await show(parsed(RareDagger.rawText));
    expect(shown()).toContain("Category: Dagger");
  });

  it("shows the exchange offers as soon as they arrive", async () => {
    await open(currency("Vaal Orb"));
    expect(shown()).toContain("Matched: ...");

    await answer(exchangeAnswer("AtOnce"));

    expect(shown()).not.toContain("Matched: ...");
    expect(shown()).toContain("AtOnce");
  });

  it("shows the price from the price file with the item", async () => {
    await open(currency("Chaos Orb"));

    expect(shown()).toContain("Last 7 days");
  });

  it.each([
    [
      "listings",
      () => parsed(RareDagger.rawText),
      () => parsed(RareGoldAmulet.rawText),
      searchAnswers("ItemBefore"),
      "Category: Amulet",
    ],
    [
      "exchange offers",
      () => currency("Regal Orb"),
      () => currency("Orb of Annulment"),
      [exchangeAnswer("ItemBefore")],
      "Orb of Annulment",
    ],
  ])(
    "never shows the %s of the item before for the new one",
    async (_, first, second, answers, name) => {
      await open(first());
      for (const json of answers) await answer(json);
      expect(shown()).toContain("ItemBefore");
      const requests = asked.length;

      item.value = second();
      const drawn = new Set<string>();
      while (asked.length === requests) {
        await Promise.resolve();
        drawn.add(shown());
      }
      await pass(0);
      drawn.add(shown());

      const ofNewItem = [...drawn].filter((text) => text.includes(name));
      expect(ofNewItem.length).toBeGreaterThan(0);
      for (const text of ofNewItem) {
        expect(text).toContain("Matched: ...");
        expect(text).not.toContain("ItemBefore");
      }
    },
  );

  it("sends one exchange request for each item the user goes past, also with a tab of its own open", async () => {
    await open(currency("Orb of Chance"));
    for (const name of ["Orb of Alchemy", "Exalted Orb", "Gemcutter's Prism"]) {
      await answer(exchangeAnswer("Passed"));
      if (name !== "Exalted Orb") await clickTab("exa");
      await pass(TAB_WAIT - 100);
      await show(currency(name));
    }
    await answer(exchangeAnswer("Kept"));
    await clickTab("exa");
    await pass(TAB_WAIT - 1);
    expect(kinds()).toEqual(Array(4).fill("exchange"));

    await pass(1);
    expect(kinds()).toHaveLength(5);
    await answer(exchangeAnswer("InExalted", "exalted", 1));
    expect(shown()).toContain("InExalted");
  });

  it("sends one more request for a tab, however often the user changes tabs", async () => {
    await open(currency("Artificer's Orb"));
    await answer(exchangeAnswer("InDivine"));

    await clickTab("exa");
    await clickTab("divine");
    await clickTab("exa");
    await clickTab("divine");
    await pass(TAB_WAIT);
    expect(kinds()).toHaveLength(1);

    await clickTab("exa");
    await clickTab("divine");
    await clickTab("exa");
    expect(kinds()).toHaveLength(2);
  });
});
