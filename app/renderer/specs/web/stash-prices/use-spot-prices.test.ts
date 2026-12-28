import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, reactive } from "vue";
import { renderToString } from "vue/server-renderer";
import type { IpcEvent, IpcEventPayload } from "@ipc/types";
import { MagicItem, RareItem } from "@specs/Parser/items";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";
import { copyOf, FakeTradeSite, SAVED } from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async () => {
  const { shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = shallowRef({
    id: "Standard",
    realm: "pc-ggg",
    isPopular: true,
  });
  return { useLeagues: () => ({ selectedId, selected }) };
});

const PRICE_FILE = path.resolve(
  __dirname,
  "../../../../../services/prices/tests/fixtures/price_file.json",
);

let site: FakeTradeSite;
let events: EventTarget;
let sent: IpcEvent[];
let widget: StashPricesWidget;

beforeEach(async () => {
  vi.useFakeTimers();
  // The queue, the limiters and the price file are shared state of their modules
  vi.resetModules();
  events = new EventTarget();
  sent = [];
  vi.stubGlobal("navigator", { userAgent: "X11; Linux Electron" });
  vi.stubGlobal("window", {
    innerWidth: 1920,
    innerHeight: 1080,
    screenX: 100,
    screenY: 50,
    devicePixelRatio: 1,
    addEventListener: () => {},
  });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  widget = reactive({ ...stashPricesDefault(), wmId: 3, enabled: true });
  setupTests({
    readClientLog: true,
    widgets: [
      priceCheckWidgetMock({ apiLatencySeconds: 2, coreCurrency: "exalted" }),
      widget,
    ],
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  (await import("@/web/parser-settings")).connectParserSettings();
  (await import("@/web/background/TradeData")).connectTradeLists();
  await (await import("@/assets/data")).init("en");
  site = new FakeTradeSite();
  // Each response takes a moment, as those of the real site do
  const { proxy } = site;
  site.proxy = async (...request) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return await proxy(...request);
  };
  site.offers = [10, 12, 14].map((amount, at) => {
    const offer = copyOf(SAVED[0], `offer-${at}`, "Shop");
    offer.listing.account = { name: `Offer${at}#000${at}`, online: null };
    offer.listing.price = { type: "~b/o", amount, currency: "exalted" };
    return offer;
  });
});

afterEach(async () => {
  // The next setup would wait for this test's trade site
  vi.mocked((await import("@/web/background/IPC")).Host.proxy).mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function receive<N extends IpcEvent["name"]>(
  name: N,
  payload: IpcEventPayload<N>,
) {
  events.dispatchEvent(new CustomEvent(name, { detail: payload }));
  await vi.advanceTimersByTimeAsync(0);
}

/** Starts the overlay's prices over the game, with the price file loaded. */
async function start() {
  const { Host } = await import("@/web/background/IPC");
  const { PRICE_HOST } = await import("@/web/background/price-source");
  Object.defineProperty(Host, "isElectron", {
    value: true,
    configurable: true,
  });
  vi.mocked(Host.sendEvent).mockImplementation((event) => {
    sent.push(event);
  });
  vi.mocked(Host.onEvent).mockImplementation((name, cb) => {
    const listener = cb as (payload: unknown) => void;
    events.addEventListener(name, (e) => {
      listener((e as CustomEvent).detail);
    });
    return new AbortController();
  });
  vi.mocked(Host.proxy).mockImplementation(async (url, init) =>
    String(url).startsWith(PRICE_HOST)
      ? new Response(fs.readFileSync(PRICE_FILE))
      : await site.proxy(url, init),
  );
  const { usePoeninja } = await import("@/web/background/Prices");
  usePoeninja().queuePricesFetch();
  await vi.waitFor(() => {
    expect(usePoeninja().xchgRate.value).toBeDefined();
  });
  (await import("@/web/screen-reading/use-screen-reader")).useScreenReader();
  const { useStashHighlights } = await import(
    "@/web/stash-prices/use-stash-highlights"
  );
  const { usePricingMode } = await import(
    "@/web/stash-prices/use-pricing-mode"
  );
  const { view } = useStashHighlights();
  const { isOn, pressAt } = usePricingMode();
  const modeButton = async () => {
    await receive("MAIN->OVERLAY::reading-button", {
      id: "pricing-mode",
      canRead: true,
    });
  };
  await receive("MAIN->CLIENT::widget-action", {
    target: "read-screen",
    byController: false,
  });
  return {
    view,
    isOn,
    pressAt,
    modeButton,
    spots: () => view.value.spots,
    states: () => view.value.spots.map(({ state }) => state),
    /** Clicks at a place of the overlay, whose corner is at (100, 50) of the screen, and has the game copy the item. */
    click: async (item: { rawText: string } | null, x: number, y: number) => {
      pressAt(x, y);
      await copied(item, x, y);
    },
  };
}

const copies = () =>
  sent.flatMap((event) =>
    event.name === "OVERLAY->MAIN::copy-item" ? [event.payload] : [],
  );

/** Sends the text of the last copy, during which the cursor was at a place of the overlay. */
async function copied(item: { rawText: string } | null, x: number, y: number) {
  const { id } = present(copies().at(-1));
  const area = { left: 100 + x, top: 50 + y, right: 100 + x, bottom: 50 + y };
  await receive("MAIN->OVERLAY::item-copied", {
    id,
    text: item?.rawText ?? null,
    area,
  });
}

async function html(): Promise<string> {
  const { init } = await import("@/web/i18n");
  const { default: layer } = await import(
    "@/web/stash-prices/StashHighlights.vue"
  );
  const app = createSSRApp(layer);
  app.use(await init("en"));
  return await renderToString(app);
}

describe("a click in the pricing mode where the app takes no picture", () => {
  it("copies the item under the mouse, and puts its price where the mouse was", async () => {
    const { view, modeButton, click, spots, states, pressAt } = await start();
    pressAt(300, 400);
    expect(copies()).toEqual([]);
    expect(view.value.shield).toBeNull();

    await modeButton();
    // The whole overlay, with no box on it
    expect(view.value.shield).toEqual({
      left: 0,
      top: 0,
      width: 1920,
      height: 1080,
    });
    expect(view.value.boxes).toEqual([]);
    expect(await html()).not.toContain("priced");
    await click(RareItem, 300, 400);
    expect(copies()).toEqual([{ id: "spot-1", at: null }]);
    expect(states()).toEqual(["searching"]);
    expect(await html()).toContain("fa-spinner");

    await vi.advanceTimersByTimeAsync(10_000);
    expect(spots()).toMatchObject([{ x: 300, y: 400, state: "trash" }]);
    expect(site.searches).toHaveLength(1);
    const shown = await html();
    expect(shown).toMatch(/left:300px;top:400px;.*fa-trash/s);
    expect(shown).toContain("1 of 1 priced");

    widget.trashThreshold = { amount: 1, currency: "exalted" };
    expect(states()).toEqual(["valuable"]);
  });

  it("searches one item after another, and says when it finds no price", async () => {
    const { modeButton, click, states } = await start();
    await modeButton();
    site.offers = [];
    await click(RareItem, 300, 400);
    await click(MagicItem, 500, 400);
    expect(states()).toEqual(["searching", "waiting"]);
    await vi.advanceTimersByTimeAsync(2500);
    expect(site.searches).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(states()).toEqual(["none", "none"]);
    expect(await html()).toContain("No price");
  });

  it("leaves nothing after a click on no item, and a warning when the mouse moved away", async () => {
    const { modeButton, click, states, pressAt } = await start();
    await modeButton();
    await click(null, 300, 400);
    expect(states()).toEqual([]);

    pressAt(300, 400);
    await copied(RareItem, 320, 400);
    expect(states()).toEqual(["failed"]);
    expect(site.searches).toEqual([]);
  });

  it("copies one item at a time", async () => {
    const { modeButton, pressAt } = await start();
    await modeButton();
    pressAt(300, 400);
    pressAt(500, 400);
    expect(copies()).toHaveLength(1);
  });

  it.each([
    ["at the same spot", 303, 398],
    ["elsewhere on the item", 300, 430],
  ])("prices an item again after a click %s", async (_, x, y) => {
    const { modeButton, click, spots } = await start();
    await modeButton();
    await click(RareItem, 300, 400);
    await vi.advanceTimersByTimeAsync(10_000);
    await click(RareItem, x, y);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(spots()).toMatchObject([{ x, y }]);
    expect(spots()).toHaveLength(1);
    expect(site.searches).toHaveLength(2);
  });

  it("puts one price at a spot, also when another item is there now", async () => {
    const { modeButton, click, spots } = await start();
    await modeButton();
    await click(RareItem, 300, 400);
    await click(MagicItem, 303, 398);
    expect(spots()).toMatchObject([{ x: 303, y: 398 }]);
    expect(spots()).toHaveLength(1);
  });

  it("keeps the price of a neighbor with the same text further away than the item is large", async () => {
    const { modeButton, click, spots } = await start();
    await modeButton();
    await click(RareItem, 300, 400);
    await click(RareItem, 700, 400);
    expect(spots()).toHaveLength(2);
  });

  it("keeps the prices after the mode ends, and forgets them when it starts again, since the tab can be another", async () => {
    const { modeButton, click, spots, isOn } = await start();
    await modeButton();
    await click(RareItem, 300, 400);
    await vi.advanceTimersByTimeAsync(10_000);
    await modeButton();
    // The mode takes its own button's click in the page
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    usePricingMode().press("pricing-mode");
    expect([isOn.value, spots().length]).toEqual([false, 1]);

    await modeButton();
    expect([isOn.value, spots().length]).toEqual([true, 0]);
    await receive("MAIN->OVERLAY::close-reading", undefined);
    expect(isOn.value).toBe(false);
  });
});
