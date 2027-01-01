import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { SIGNED_OUT } from "@ipc/account";
import { Host } from "@/web/background/IPC";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { priceCheckDefault } from "@/web/price-check/default-settings";
import {
  clampHours,
  findSavedPrices,
  itemName,
  savePrice,
  savesPrices,
} from "@/web/saved-prices/saved-prices";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import { FakeSavedPrices } from "./fake-saved-prices";

const FOUND: ListingPrice = {
  status: "priced",
  value: 12,
  low: 9,
  high: 15,
  reliability: "medium",
  source: "listings",
};
const AT_LEAST: ListingPrice = {
  status: "priced",
  value: 0.5,
  low: 0.5,
  high: 0.5,
  reliability: null,
  source: "price-file",
  isAtLeast: true,
};
const TOO_FEW: ListingPrice = { status: "too-few" };

let main: FakeSavedPrices;

function withSettings(settings: Partial<PriceCheckWidget> = {}, realm = "") {
  const widget = priceCheckWidgetMock({ ...priceCheckDefault(), ...settings });
  setupTests({
    widgets: [widget],
    ...(realm && { realm: realm as "pc-garena" }),
  });
}

beforeEach(() => {
  withSettings();
  main = new FakeSavedPrices();
  vi.stubGlobal("window", { fetch: main.fetch });
  vi.spyOn(console, "warn").mockReturnValue(undefined);
});
afterEach(() => {
  Host.account.value = SIGNED_OUT;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the text that names an item", () => {
  it("is the one of the website's stash page with the default settings", () => {
    expect(itemName("Standard", 'Rarity: Rare\nDoom "Arch"')).toBe(
      '["Standard","Rarity: Rare\\nDoom \\"Arch\\""]',
    );
  });

  it.each<[Partial<PriceCheckWidget>, unknown[]]>([
    [{ searchStatRange: 20 }, ["searchStatRange", 20]],
    [{ collapseListings: "app" }, ["collapseListings", "app"]],
    [{ activateStockFilter: true }, ["activateStockFilter", true]],
    [{ defaultAllSelected: true }, ["defaultAllSelected", true]],
  ])("has a changed setting that changes the search: %o", (settings, entry) => {
    withSettings({ ...settings, showSeller: "ign", hotkey: "X" });
    expect(JSON.parse(itemName("Standard", "x"))).toEqual([
      "Standard",
      "x",
      [entry],
    ]);
  });

  it("has another realm", () => {
    withSettings({}, "pc-garena");
    expect(JSON.parse(itemName("Standard", "x"))[2]).toEqual([
      ["realm", "pc-garena"],
    ]);
  });
});

describe("the prices of the account", () => {
  it("come back as they were saved, each to its own item", async () => {
    await savePrice("bow", FOUND);
    await savePrice("amulet", AT_LEAST);
    await savePrice("sword", TOO_FEW);
    expect(await findSavedPrices(["sword", "new", "amulet", "bow"])).toEqual([
      TOO_FEW,
      null,
      AT_LEAST,
      FOUND,
    ]);
    expect(main.asked).toEqual([
      { items: ["sword", "new", "amulet", "bow"], hours: 6 },
    ]);
  });

  it("are only those that a search found", async () => {
    const file: ListingPrice = {
      status: "priced",
      value: 1,
      low: 1,
      high: 1,
      reliability: null,
      source: "price-file",
    };
    const others: ListingPrice[] = [
      file,
      { status: "queued" },
      { status: "cannot-read", reason: "x" },
      { status: "failed", message: "x" },
    ];
    for (const price of others) await savePrice("item", price);
    expect(main.prices.size).toBe(0);
  });

  it("are none while the website does not help, and nothing breaks", async () => {
    main.isDown = true;
    await savePrice("bow", FOUND);
    expect(await findSavedPrices(["bow", "sword"])).toEqual([null, null]);
    vi.stubGlobal("window", {
      fetch: async () => await Promise.reject(new Error("main is gone")),
    });
    await savePrice("bow", FOUND);
    expect(await findSavedPrices(["bow"])).toEqual([null]);
  });

  it("count only when the user turned them on and is signed in", () => {
    const signedIn = { status: "signed-in", account: null } as const;
    expect(savesPrices()).toBe(false);
    Host.account.value = signedIn;
    expect(savesPrices()).toBe(false);
    withSettings({ savedPrices: true });
    expect(savesPrices()).toBe(true);
    Host.account.value = SIGNED_OUT;
    expect(savesPrices()).toBe(false);
  });
});

it.each([
  [6, 6],
  [0, 1],
  [-3, 1],
  [2.4, 2],
  [168, 168],
  [169, 168],
  [Number.NaN, 1],
])("%d hours count as %d", (hours, clamped) => {
  expect(clampHours(hours)).toBe(clamped);
});
