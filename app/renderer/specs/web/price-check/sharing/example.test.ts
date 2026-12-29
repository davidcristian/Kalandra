import { beforeEach, expect, it, vi } from "vitest";
import { createTestFilters } from "@specs/helper";
import { RareItem } from "@specs/Parser/items";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import type { PriceSample } from "@ipc/price-sample";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import type * as Leagues from "@/web/background/Leagues";
import exampleFile from "@/web/price-check/sharing/example.json";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import {
  openTradeSite,
  savedListings,
  sentSamples,
  signIn,
} from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async (importOriginal) => {
  const { shallowRef } = await import("vue");
  const selected = shallowRef({ id: "Standard", realm: "", isPopular: true });
  return {
    ...(await importOriginal<typeof Leagues>()),
    useLeagues: () => ({ selectedId: shallowRef("Standard"), selected }),
  };
});

beforeEach(async () => {
  setupTests({
    accountName: "Seller04#0004",
    widgets: [priceCheckWidgetMock({ coreCurrency: "exalted" })],
  });
  await init("en");
});

const example: PriceSample = exampleFile;
/** The parts that are new in each price check, or that the version of the app decides. */
const { id, check, app, age, found } = example;

it("is what a price check sends, with a listing of each kind", async () => {
  signIn();
  const site = openTradeSite(savedListings().slice(2, 5));
  site.ended.add(site.listings[2].id);

  const item = parseClipboard(RareItem.rawText)._unsafeUnwrap();
  await useTradeApi().search(
    createTestFilters({ league: "Standard" }),
    [],
    item,
  );

  const [sent] = sentSamples();
  const listings = sent.listings.map((listing) =>
    listing.is === "loaded" ? { ...listing, age: 0 } : listing,
  );
  expect({ ...sent, id, check, app, age, found, listings }).toEqual(example);
  expect(found).toHaveLength(sent.found.length);
  expect(example.listings.map(({ is }) => is)).toEqual([
    "loaded",
    "own",
    "missing",
  ]);
});
