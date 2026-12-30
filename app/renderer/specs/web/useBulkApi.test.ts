import { beforeEach, describe, expect, it, vi } from "vitest";
import { ComputedRef, ShallowRef, shallowRef, watch } from "vue";
import {
  BulkSearchExtended,
  useBulkApi,
  useShownRows,
} from "@/web/price-check/trade/bulk-api";
import type * as Bulk from "@/web/price-check/trade/pathofexile-bulk";
import {
  BulkSearch,
  PricingResult,
  execBulkSearch,
} from "@/web/price-check/trade/pathofexile-bulk";
import { createTestFilters, createTestItemWithInfo } from "@specs/helper";
import { setupTests } from "@specs/vitest.setup";
import { settle } from "./held-requests";
import {
  answerTradeRequests,
  mainLog,
} from "./price-check/trade/fake-trade-api";

vi.mock("@/web/price-check/trade/pathofexile-bulk", () => ({
  execBulkSearch: vi.fn(),
}));

type Answer = PromiseWithResolvers<Array<BulkSearch | null>>;

const ITEM = createTestItemWithInfo({ refName: "Greater Chaos Orb" });
const CHAOS_ORB = createTestItemWithInfo({ refName: "Chaos Orb" });
const DIVINE_ORB = createTestItemWithInfo({ refName: "Divine Orb" });

const LISTING: PricingResult = {
  id: "listing",
  relativeDate: "1 min. ago",
  exchangeAmount: 1,
  itemAmount: 40,
  stock: 400,
  accountStatus: "online",
  isMine: false,
  accountName: "seller",
  ign: "Seller",
};

/** Holds each exchange search until the test answers it, in the order they were sent. */
function holdSearches(): Answer[] {
  const held: Answer[] = [];
  vi.mocked(execBulkSearch).mockImplementation(() => {
    const answer = Promise.withResolvers<Array<BulkSearch | null>>();
    held.push(answer);
    return answer.promise;
  });
  return held;
}

function offers(
  haveTag: string,
  total: number,
  listed: PricingResult[] = [],
): BulkSearch {
  return { queryId: haveTag, haveTag, total, listed };
}

/** The first answer for a common item: no Exalted Orb offers, so that tab loads when it is shown. */
function withoutExalted(): Array<BulkSearch | null> {
  return [offers("divine", 30), null, offers("chaos", 7)];
}

function search(
  bulk: ReturnType<typeof useBulkApi>,
  league: string,
  item = ITEM,
) {
  return bulk.search(item, createTestFilters({ league }));
}

describe("useBulkApi", () => {
  let bulk: ReturnType<typeof useBulkApi>;
  let held: Answer[];

  beforeEach(() => {
    setupTests();
    held = holdSearches();
    bulk = useBulkApi();
  });

  it("shows the error of the current search", async () => {
    const current = search(bulk, "league");
    held[0].reject(new Error("Rate limit exceeded"));
    await current;

    expect(bulk.error.value).toBe("Rate limit exceeded");
  });

  it("keeps the newer search's state when an older search fails later", async () => {
    const older = search(bulk, "older");
    const newer = search(bulk, "newer");
    held[1].resolve(withoutExalted());
    await newer;
    held[0].reject(new Error("Rate limit exceeded"));
    await older;

    expect(bulk.error.value).toBeNull();
    expect(bulk.result.value?.xchgStable.listed.value?.total).toBe(30);
  });

  it("shows neither the result nor the error of a search that was cleared", async () => {
    const shown = search(bulk, "shown");
    held[0].resolve(withoutExalted());
    await shown;
    bulk.clear();
    expect(bulk.result.value).toBeNull();

    const answered = search(bulk, "answered");
    bulk.clear();
    held[1].resolve(withoutExalted());
    await answered;
    expect(bulk.result.value).toBeNull();

    const failed = search(bulk, "failed");
    bulk.clear();
    held[2].reject(new Error("Rate limit exceeded"));
    await failed;
    expect(bulk.error.value).toBeNull();
  });

  it("subtracts the total of a tab loaded later from the Divine Orb tab", async () => {
    const current = search(bulk, "league");
    held[0].resolve(withoutExalted());
    await current;

    void bulk.result.value?.xchgExalted.load();
    held[1].resolve([offers("exalted", 12)]);
    await settle();

    expect(bulk.result.value?.xchgStable.listed.value?.total).toBe(18);
  });

  it("loads the Exalted Orb tab of a Divine Orb while its Divine Orb tab is empty", async () => {
    const current = search(bulk, "league", DIVINE_ORB);
    held[0].resolve([null, offers("chaos", 7)]);
    await current;

    void bulk.result.value?.xchgExalted.load();
    held[1].resolve([offers("exalted", 12)]);
    await settle();

    expect(bulk.error.value).toBeNull();
    expect(bulk.result.value?.xchgExalted.listed.value?.total).toBe(12);
  });

  it.each([
    ["fails", (answer: Answer) => answer.reject(new Error("Bad request"))],
    ["loads", (answer: Answer) => answer.resolve([offers("exalted", 12)])],
  ])(
    "keeps the newer search's state when a tab of an older search %s later",
    async (_, settleTab) => {
      const older = search(bulk, "older");
      held[0].resolve(withoutExalted());
      await older;
      void bulk.result.value?.xchgExalted.load();

      const newer = search(bulk, "newer");
      held[2].resolve(withoutExalted());
      await newer;
      settleTab(held[1]);
      await settle();

      expect(bulk.error.value).toBeNull();
      expect(bulk.result.value?.xchgStable.listed.value?.total).toBe(30);
    },
  );
});

describe("useBulkApi with the answers of the trade site", () => {
  let bulk: ReturnType<typeof useBulkApi>;

  beforeEach(async () => {
    setupTests();
    const real = await vi.importActual<typeof Bulk>(
      "@/web/price-check/trade/pathofexile-bulk",
    );
    vi.mocked(execBulkSearch).mockImplementation(real.execBulkSearch);
    bulk = useBulkApi();
  });

  const exchangeListing = (id: string, offers: unknown) => ({
    id,
    listing: {
      indexed: "2026-10-25T18:00:00Z",
      account: { name: "Seller01#0001", lastCharacterName: "Seller01" },
      offers,
    },
  });
  const offer = {
    exchange: { currency: "divine", amount: 3 },
    item: { amount: 1, stock: 40 },
  };

  it.each([
    ["an answer of another form", {}],
    [
      "an answer without a readable listing",
      { id: "query", total: 1, result: { a: exchangeListing("a", undefined) } },
    ],
  ])(
    "shows %s as a failed request, and Retry asks again",
    async (league, unreadable) => {
      const answer = {
        id: "query",
        total: 1,
        result: { a: exchangeListing("a", [offer]) },
      };
      const asked = answerTradeRequests(unreadable, answer);

      await search(bulk, league);
      expect(bulk.error.value).toBe(
        "The trade site request failed (status 200).",
      );
      expect(mainLog()).toHaveLength(1);

      await search(bulk, league);
      expect(bulk.error.value).toBeNull();
      expect(bulk.result.value?.xchgStable.listed.value?.listed).toHaveLength(
        1,
      );
      expect(asked).toEqual(["exchange", "exchange"]);
    },
  );

  it("shows the others when one listing has no offers", async () => {
    answerTradeRequests({
      id: "query",
      total: 2,
      result: {
        a: exchangeListing("a", undefined),
        b: exchangeListing("b", [offer]),
      },
    });

    await search(bulk, "One unreadable listing");

    expect(bulk.error.value).toBeNull();
    expect(
      bulk.result.value?.xchgStable.listed.value?.listed.map(({ id }) => id),
    ).toEqual(["b"]);
    expect(mainLog()).toHaveLength(1);
  });
});

describe("useShownRows", () => {
  let bulk: ReturnType<typeof useBulkApi>;
  let held: Answer[];
  let selected: ShallowRef<keyof BulkSearchExtended>;
  let canLoad: ShallowRef<boolean>;
  let rows: ComputedRef<Array<PricingResult | undefined>>;

  beforeEach(() => {
    setupTests();
    held = holdSearches();
    bulk = useBulkApi();
    selected = shallowRef("xchgChaos");
    canLoad = shallowRef(true);
    rows = useShownRows(bulk.result, selected, canLoad);
  });

  it("loads a tab that the first search left out when it is shown", async () => {
    const current = search(bulk, "league");
    held[0].resolve(withoutExalted());
    await current;
    selected.value = "xchgExalted";
    await settle();
    held[1].resolve([offers("exalted", 12, [LISTING])]);
    await settle();

    expect(rows.value).toHaveLength(8);
    expect(rows.value[0]).toEqual(LISTING);
  });

  it("shows the rows at once, and loads a tab that the first search left out only once it may", async () => {
    canLoad.value = false;
    const current = search(bulk, "league");
    held[0].resolve([
      offers("divine", 30),
      null,
      offers("chaos", 7, [LISTING]),
    ]);
    await current;
    await settle();
    expect(rows.value[0]).toEqual(LISTING);

    selected.value = "xchgExalted";
    await settle();
    expect(held).toHaveLength(1);
    expect(rows.value[0]).toBeUndefined();

    canLoad.value = true;
    await settle();
    held[1].resolve([offers("exalted", 12, [LISTING])]);
    await settle();
    expect(rows.value[0]).toEqual(LISTING);
  });

  it("loads no tab that a new result replaces in the same update", async () => {
    watch(bulk.result, (result) => {
      if (result) selected.value = "xchgStable";
    });
    const current = search(bulk, "league", CHAOS_ORB);
    held[0].resolve([offers("divine", 30, [LISTING]), offers("exalted", 12)]);
    await current;
    await settle();

    expect(held).toHaveLength(1);
    expect(rows.value[0]).toEqual(LISTING);
  });
});
