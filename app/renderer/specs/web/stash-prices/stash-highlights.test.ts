import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, nextTick, reactive } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import {
  makeConfigReactive,
  priceCheckWidgetMock,
  setupTests,
} from "@specs/vitest.setup";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import { countPrices, type PricerState } from "@/web/stash-prices/pricer-state";
import type { DetectorState } from "@/web/stash-prices/stash-detector";
import type * as UseStashHighlights from "@/web/stash-prices/use-stash-highlights";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";
import { placed } from "./fake-capture";

// OverlayWindow.vue renders each widget of the config, which a test of the layer leaves out
vi.mock("@/web/overlay/widget-registry", () => ({
  registry: { getWidgetComponent: () => ({ render: () => null }) },
}));

vi.mock("@/web/background/Leagues", async () => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = computed(() => ({
    id: selectedId.value,
    realm: "pc-ggg",
    isPopular: true,
  }));
  const load = async () => {};
  return { useLeagues: () => ({ selectedId, selected, load }) };
});

const mode = { onClick: false };
/** The prices of the clicked items, which the pricing mode reads and starts. */
const clicked = vi.hoisted(() => ({
  prices: new Map<string, unknown>(),
  calls: [] as string[],
}));
vi.mock("@/web/stash-prices/use-picture-pricer", async () => {
  const { computed } = await import("vue");
  const { countPrices } = await import("@/web/stash-prices/pricer-state");
  const prices = computed(
    () => clicked.prices as ReadonlyMap<string, ListingPrice>,
  );
  return {
    usePicturePricer: () => ({
      prices,
      counts: computed(() => ({ ...countPrices(prices.value), listings: 9 })),
      paused: computed(() => "busy"),
      startCopy: (id: string) => {
        clicked.calls.push(`copy ${id}`);
        return id !== "item-6-0";
      },
      // The item without a search needs another copy
      reprice: (id: string) => {
        clicked.calls.push(`again ${id}`);
        return id === "item-7-0";
      },
      copied: (id: string, text: string | null) =>
        clicked.calls.push(`${id} is ${text ?? "nothing"}`),
      dropQueue: () => clicked.calls.push("drop"),
    }),
  };
});

const GRID = { left: 17, top: 126.5, cell: 52.5 };

// The Chaos Orb price in the price file fixture, in Divine Orbs
const CHAOS_PRICE = 0.1173;

/** The price file fixture of services/prices/tests, with its Chaos Orb at `chaos` Divine Orbs, or without it for null. */
function priceFile(chaos: number | null = CHAOS_PRICE): string {
  const file: {
    itemOverviews: Array<{
      lines: Array<{ name: string; primaryValue: number }>;
    }>;
  } = JSON.parse(
    fs.readFileSync(
      path.resolve(
        __dirname,
        "../../../../../services/prices/tests/fixtures/price_file.json",
      ),
      "utf8",
    ),
  );
  for (const overview of file.itemOverviews) {
    overview.lines = overview.lines
      .filter((line) => chaos !== null || line.name !== "Chaos Orb")
      .map((line) =>
        line.name === "Chaos Orb" && chaos !== null
          ? { ...line, primaryValue: chaos }
          : line,
      );
  }
  return JSON.stringify(file);
}

function priced(value: number): ListingPrice {
  return {
    status: "priced",
    value,
    low: value / 2,
    high: value * 2,
    reliability: "high",
    source: "listings",
  };
}

describe("the highlights over the stash", () => {
  let file: string | null;
  let useStashHighlights: typeof UseStashHighlights.useStashHighlights;

  beforeEach(async () => {
    vi.useFakeTimers();
    // The reader, the pricer, the detector and the price file are shared state of their modules
    vi.resetModules();
    file = null;
    mode.onClick = false;
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("window", {
      innerWidth: 1920,
      innerHeight: 1080,
      devicePixelRatio: 1,
      addEventListener: () => {},
    });
    vi.stubGlobal("navigator", { userAgent: "Windows NT 10.0 Electron" });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { Host } = await import("@/web/background/IPC");
    const { PRICE_HOST } = await import("@/web/background/price-source");
    vi.mocked(Host.proxy).mockImplementation(async (url) => {
      if (String(url).startsWith(PRICE_HOST) && file) return new Response(file);
      return new Response("", { status: 404 });
    });
    ({ useStashHighlights } = await import(
      "@/web/stash-prices/use-stash-highlights"
    ));
  });

  afterEach(async () => {
    const { useStashReader } = await import(
      "@/web/stash-prices/use-stash-reader"
    );
    useStashReader().stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Sets the test config with the widget's settings, and the tab's listings, prices and detection. */
  async function setup(
    settings: Partial<StashPricesWidget>,
    items: Array<[x: number, y: number, w: number, h: number, ListingPrice]>,
    detection: Partial<DetectorState> = {},
    pricing: Partial<PricerState> = {},
  ) {
    setupTests({
      alternativePricing: mode.onClick,
      widgets: [
        priceCheckWidgetMock(),
        // Reactive, as the app's config is, so that a test can change a setting
        reactive({
          ...stashPricesDefault(),
          wmId: 3,
          enabled: true,
          ...settings,
        }),
      ],
    });
    makeConfigReactive();
    const highlights = useStashHighlights();
    const { useStashReader } = await import(
      "@/web/stash-prices/use-stash-reader"
    );
    const { useStashPricer } = await import(
      "@/web/stash-prices/use-stash-pricer"
    );
    const { useStashDetector } = await import(
      "@/web/stash-prices/use-stash-detector"
    );
    const listings = items.map(([x, y, w, h]) => placed({ x, y, w, h }));
    const prices = new Map(
      items.map(([x, y, , , price]) => [`item-${x}-${y}`, price]),
    );
    Object.assign(useStashReader().state, { listings });
    // The pricer and the detector follow the listings first, then the test sets the state they show
    await nextTick();
    Object.assign(useStashPricer().state, {
      prices,
      counts: countPrices(prices),
      status: "waiting",
      ...pricing,
    });
    Object.assign(useStashDetector().state, {
      open: true,
      quad: false,
      folder: true,
      size: { columns: 12, rows: 12 },
      grid: GRID,
      ...detection,
    });
    return highlights;
  }

  /** Loads the price file into the app's prices. */
  async function loadPrices(contents: string) {
    file = contents;
    const { usePoeninja } = await import("@/web/background/Prices");
    const poeninja = usePoeninja();
    const before = poeninja.loadedAt.value;
    poeninja.queuePricesFetch();
    await vi.waitFor(() => expect(poeninja.loadedAt.value).not.toBe(before));
  }

  it("shows the layer only while stash prices is on and the tab is open or the grid alignment view is on", async () => {
    const { shown } = await setup({}, [[0, 0, 1, 1, priced(2)]]);
    expect(shown.value).toBe(true);

    const { useStashDetector } = await import(
      "@/web/stash-prices/use-stash-detector"
    );
    useStashDetector().state.open = false;
    expect(shown.value).toBe(false);

    const { AppConfig } = await import("@/web/Config");
    const widget = AppConfig("stash-prices") as StashPricesWidget;
    widget.alignmentView = true;
    expect(shown.value).toBe(true);

    widget.enabled = false;
    expect(shown.value).toBe(false);
  });

  it.each([
    [{ amount: 1, currency: "chaos" }, 0.1173],
    [{ amount: 2, currency: "exalted" }, 0.003692],
  ] as const)(
    "converts the threshold %o with the price file",
    async (trashThreshold, divine) => {
      const { threshold } = await setup({ trashThreshold }, []);
      expect(threshold.value).toBeNull();

      await loadPrices(priceFile());

      expect(threshold.value).toBeCloseTo(divine, 9);
    },
  );

  it("converts the threshold again with each price file, also at the same exchange rate", async () => {
    const { threshold } = await setup(
      { trashThreshold: { amount: 1, currency: "chaos" } },
      [],
    );
    await loadPrices(priceFile());
    expect(threshold.value).toBeCloseTo(CHAOS_PRICE, 9);

    // The app loads the price file again once its last load is over 31 minutes old
    vi.setSystemTime(Date.now() + 31 * 60 * 1000);
    await loadPrices(priceFile(0.125));

    expect(threshold.value).toBeCloseTo(0.125, 9);
  });

  it("needs no price file for a threshold in Divine Orbs", async () => {
    const { threshold } = await setup(
      { trashThreshold: { amount: 0.5, currency: "div" } },
      [],
    );

    expect(threshold.value).toBe(0.5);
  });

  it("marks no item trash when the price file has no Chaos Orb price", async () => {
    const { threshold, view } = await setup({}, [
      [0, 0, 1, 1, priced(2)],
      [1, 0, 1, 1, priced(0.001)],
    ]);

    await loadPrices(priceFile(null));

    expect(threshold.value).toBeNull();
    expect(view.value.marks.map((mark) => mark.kind)).toEqual([
      "valuable",
      "valuable",
    ]);
  });

  it("marks the items by the threshold from the price file and the toggles", async () => {
    const { view } = await setup({ highlightValuable: false }, [
      [0, 0, 1, 1, priced(2)],
      [1, 0, 1, 1, priced(0.1)],
    ]);
    await loadPrices(priceFile());

    expect(view.value.marks.map((mark) => [mark.id, mark.kind])).toEqual([
      ["item-1-0", "trash"],
    ]);
  });

  /** Renders the layer in English and returns its HTML. */
  async function layerHtml(): Promise<string> {
    const { init } = await import("@/web/i18n");
    const { default: layer } = await import(
      "@/web/stash-prices/StashHighlights.vue"
    );
    const app = createSSRApp(layer);
    app.use(await init("en"));
    return await renderToString(app);
  }

  it("says on the bar what to check when a check found no item, as after the hotkey", async () => {
    await setup({ tabName: "Q1" }, []);
    const { useStashReader } = await import(
      "@/web/stash-prices/use-stash-reader"
    );
    useStashReader().state.status = "waiting";

    const html = await layerHtml();

    expect(html).toContain(
      "Your account name needs its number, such as Name#1234.",
    );
    expect(html).not.toContain("0 of 0 priced");

    useStashReader().state.status = "checking";
    expect(await layerHtml()).toContain("Refreshing...");
  });

  it("draws the price on a valuable item, a trash icon on a trash item and the progress bar with the status", async () => {
    await setup(
      {},
      [
        [0, 0, 1, 1, priced(4)],
        [3, 2, 2, 3, priced(0.0001)],
        [5, 5, 1, 1, { status: "too-few" }],
        [6, 6, 1, 1, { status: "queued" }],
      ],
      {},
      { status: "rate-limited" },
    );
    await loadPrices(priceFile());

    const html = await layerHtml();

    expect(html).toContain("left:17px;top:126.5px;width:52.5px;height:52.5px;");
    expect(html).toMatch(/>4 div</);
    expect(html).toContain(
      "left:174.5px;top:231.5px;width:105px;height:157.5px;",
    );
    expect(html).toContain('class="fas fa-trash"');
    expect(html).toContain("3 of 4 priced · Rate limited by the trade site");
    expect(html).toContain("width:75.0%");
    // The bar starts at its height under the grid and grows with a wait reason that wraps
    expect(html).toContain(
      "left:30.125px;top:761.75px;width:583.8px;height:auto;min-height:23.625px;",
    );
    expect(html).not.toContain("background-size");
  });

  it("counts down to the next search on the progress bar, also before anything is priced", async () => {
    await setup(
      {},
      [
        [0, 0, 1, 1, { status: "queued" }],
        [1, 0, 1, 1, { status: "queued" }],
      ],
      {},
      { status: "waiting", nextSearchAt: Date.now() + 12_000 },
    );

    expect(await layerHtml()).toContain("0 of 2 priced, next in 12s");
    vi.advanceTimersByTime(4_500);
    expect(await layerHtml()).toContain("0 of 2 priced, next in 8s");
  });

  describe("the pricing mode", () => {
    const ITEMS = [
      { x: 0, y: 0, w: 1, h: 1 },
      { x: 1, y: 0, w: 1, h: 1 },
      { x: 2, y: 0, w: 1, h: 1 },
      { x: 3, y: 0, w: 2, h: 3 },
      { x: 5, y: 0, w: 1, h: 1 },
      { x: 6, y: 0, w: 1, h: 1 },
      { x: 7, y: 0, w: 1, h: 1 },
    ];

    /** Sets up the marks after a picture of a tab with the items, whose listings the trade site also has. */
    async function setupPicture({
      settings = {},
      items = ITEMS,
      detection = {},
    }: {
      settings?: Partial<StashPricesWidget>;
      items?: typeof ITEMS;
      detection?: Partial<DetectorState>;
    } = {}) {
      clicked.calls = [];
      clicked.prices = new Map<string, ListingPrice>([
        ["item-1-0", { status: "queued" }],
        ["item-2-0", { status: "pricing" }],
        ["item-3-0", { status: "failed", message: "no answer" }],
        ["item-5-0", { status: "too-few" }],
        ["item-6-0", priced(4)],
        ["item-7-0", priced(0.0001)],
      ]);
      const { Host } = await import("@/web/background/IPC");
      Object.defineProperty(Host, "isElectron", {
        value: true,
        configurable: true,
      });
      return await setup(settings, [[9, 9, 1, 1, priced(7)]], {
        items,
        ...detection,
      });
    }

    async function press(id: string) {
      const { usePricingMode } = await import(
        "@/web/stash-prices/use-pricing-mode"
      );
      usePricingMode().press(id);
      await nextTick();
    }

    beforeEach(() => {
      mode.onClick = true;
    });

    it.each<[string, () => Partial<StashPricesWidget>]>([
      [
        "the setting is off",
        () => {
          mode.onClick = false;
          return {};
        },
      ],
      ["the hotkey takes no picture", () => ({ captureEnabled: false })],
      [
        "the app is not on Windows",
        () => {
          vi.stubGlobal("navigator", { userAgent: "X11; Linux Electron" });
          return {};
        },
      ],
    ])("is not there while %s", async (_, change) => {
      const { buttons, view } = await setupPicture({ settings: change() });
      await press("pricing-mode");

      expect(buttons.value.map(({ id }) => id)).toEqual(["hide-marks"]);
      expect(view.value.boxes).toEqual([]);
      expect(view.value.marks.map(({ id }) => id)).toEqual(["item-9-9"]);
      expect(await layerHtml()).not.toContain("Pricing Mode");
    });

    it("prices the items of a Ritual with the stash prices and the alternative price checking off", async () => {
      mode.onClick = false;
      const { buttons, view } = await setupPicture({
        settings: { enabled: false, alignmentView: true },
        detection: { ritual: true, size: { columns: 12, rows: 10 } },
      });
      expect(view.value.marks.map(({ id }) => id)).toContain("item-6-0");
      expect(view.value.cells).toBeNull();
      expect(buttons.value.map(({ id }) => id)).toContain("pricing-mode");

      await press("pricing-mode");

      expect(view.value.boxes).toHaveLength(ITEMS.length);
      expect(view.value.shield?.height).toBe(10 * GRID.cell);
      expect(await layerHtml()).toContain("3 of 9 priced");
    });

    it.each([
      ["other-tab", "This tab does not match &quot;Dump&quot;"],
      ["no-items", "No items of &quot;Dump&quot; are loaded"],
    ] as const)(
      "says why it replaces the prices of the whole tab: %s",
      async (mismatch, reason) => {
        mode.onClick = false;
        const { view } = await setupPicture({
          settings: { tabName: "Dump" },
          detection: { mismatch },
        });
        const html = await layerHtml();
        expect(html).toContain(reason);
        expect(html).toContain("alternative price checking is on");
        expect(html).toContain("Click Pricing Mode");
        const { bar, closeButton, mismatch: note } = view.value;
        expect(note?.top).toBeGreaterThan(
          present(bar).top + present(bar).height,
        );
        const end = present(closeButton).left + present(closeButton).width;
        expect(present(note).left + present(note).width).toBeCloseTo(end);

        await press("pricing-mode");
        expect(view.value.boxes).toHaveLength(ITEMS.length);
        const pricing = await layerHtml();
        expect(pricing).toContain(reason);
        expect(pricing).not.toContain("Click Pricing Mode");
      },
    );

    it("names the missing account name as what the whole tab needs", async () => {
      mode.onClick = false;
      await setupPicture({ detection: { mismatch: "no-items" } });
      const { useStashReader } = await import(
        "@/web/stash-prices/use-stash-reader"
      );
      useStashReader().state.status = "no-account";
      const html = await layerHtml();
      expect(html).toContain(
        "To price a whole tab at once, set your account name",
      );
      expect(html).not.toContain("make it public");
    });

    it("names the tabs that have the items, once a check found none in the user's tab", async () => {
      mode.onClick = false;
      await setupPicture({
        settings: { tabName: "Dump" },
        detection: { mismatch: "no-items" },
      });
      const { useStashReader } = await import(
        "@/web/stash-prices/use-stash-reader"
      );
      Object.assign(useStashReader().state, {
        status: "waiting",
        listings: [],
        tabs: ["7"],
      });
      const html = await layerHtml();
      expect(html).toContain("Yours are in: &quot;7&quot;");
      expect(html).not.toContain("make it public");
    });

    it("has no note when the user chose it", async () => {
      await setupPicture();
      expect(await layerHtml()).not.toContain("alternative price checking");
    });

    it("has its button at the right end of the bar, and marks the clicked items until it is on", async () => {
      const { buttons, view } = await setupPicture();

      expect(buttons.value.map(({ id }) => id)).toEqual([
        "pricing-mode",
        "hide-marks",
      ]);
      const [button, close] = buttons.value;
      const bar = present(view.value.bar);
      expect(button.x).toBeGreaterThan(bar.left + bar.width);
      expect(close.x).toBeGreaterThan(button.x + button.width);
      expect(close.x + close.width).toBeCloseTo(GRID.left + 12 * GRID.cell);
      expect(view.value.marks.map(({ id }) => id)).toContain("item-6-0");
      expect(view.value.marks.map(({ id }) => id)).not.toContain("item-9-9");
      const html = await layerHtml();
      expect(html).toContain("Pricing Mode");
      expect(html).toContain("3 of 9 priced · Waiting for your price check");
      expect(html).not.toContain("fa-scale-balanced");
    });

    it("boxes every item of the picture, with a button on those that a click prices", async () => {
      // The picture of the items also loads the prices
      file = priceFile();
      const { buttons, view } = await setupPicture();
      const { usePoeninja } = await import("@/web/background/Prices");
      await vi.waitFor(() =>
        expect(usePoeninja().loadedAt.value).toBeGreaterThan(0),
      );
      await press("pricing-mode");

      expect(view.value.marks).toEqual([]);
      expect(view.value.boxes.map(({ id, state }) => [id, state])).toEqual([
        ["item-0-0", "offer"],
        ["item-1-0", "waiting"],
        ["item-2-0", "searching"],
        ["item-3-0", "failed"],
        ["item-5-0", "none"],
        ["item-6-0", "valuable"],
        ["item-7-0", "trash"],
      ]);
      expect(
        view.value.boxes.filter((box) => box.isClickable).map(({ id }) => id),
      ).toEqual(["item-0-0", "item-3-0"]);
      expect(
        view.value.boxes.filter((box) => box.isDone).map(({ id }) => id),
      ).toEqual(["item-5-0", "item-6-0", "item-7-0"]);
      // Main takes no click on an item, since the overlay has the focus
      expect(buttons.value.map(({ id }) => id)).toEqual([
        "pricing-mode",
        "hide-marks",
      ]);
      const html = await layerHtml();
      expect(html).toContain("Exit Pricing");
      expect(html.match(/<button/g)).toHaveLength(5);
      expect(html.match(/role="button"/g)).toHaveLength(2);
      expect(view.value.shield).toEqual({
        left: GRID.left,
        top: GRID.top,
        width: 12 * GRID.cell,
        height: 12 * GRID.cell,
      });
      for (const icon of [
        "scale-balanced",
        "hourglass-half",
        "spinner",
        "redo",
      ])
        expect(html).toContain(`fa-${icon}`);
      expect(html).toMatch(/>4 div</);

      await press("pricing-mode");
      expect(view.value.boxes).toEqual([]);
      expect(view.value.marks).not.toEqual([]);
      expect(clicked.calls).toEqual(["drop"]);
    });

    /** Starts the mode, and returns what main is asked for and a way to send the page a message of main. */
    async function startMode() {
      const { Host } = await import("@/web/background/IPC");
      const listeners: Array<(state: object) => void> = [];
      vi.mocked(Host.onEvent).mockImplementation((name, listener) => {
        if (name === "MAIN->OVERLAY::focus-change") {
          listeners.push(listener as (state: object) => void);
        }
        return new AbortController();
      });
      const asked: string[] = [];
      vi.mocked(Host.sendEvent).mockImplementation((event) => {
        if (event.name.startsWith("OVERLAY->MAIN::")) asked.push(event.name);
      });
      const highlights = await setupPicture();
      await press("pricing-mode");
      const focus = async (overlay: boolean) => {
        for (const listener of listeners) listener({ overlay, game: !overlay });
        await nextTick();
      };
      const { usePricingMode } = await import(
        "@/web/stash-prices/use-pricing-mode"
      );
      return { ...highlights, asked, focus, mode: usePricingMode() };
    }

    it("gives the overlay the focus, so that the game gets no click, and gives it back at its end", async () => {
      const { asked } = await startMode();
      expect(asked).toEqual(["OVERLAY->MAIN::focus-overlay"]);

      await press("pricing-mode");
      expect(asked.at(-1)).toBe("OVERLAY->MAIN::focus-game");
    });

    it("prices an item again, with another copy only when the pricer needs one", async () => {
      const { asked, mode } = await startMode();
      mode.reprice("item-6-0");
      mode.reprice("item-8-8");
      expect(asked).toEqual(["OVERLAY->MAIN::focus-overlay"]);
      mode.reprice("item-7-0");
      expect(asked.at(-1)).toBe("OVERLAY->MAIN::copy-item");
      expect(clicked.calls).toEqual(["again item-6-0", "again item-7-0"]);

      await press("pricing-mode");
      mode.reprice("item-7-0");
      expect(clicked.calls).toHaveLength(3);
    });

    it("hides the marks with its last button, and gives the game the focus back only when the overlay took it", async () => {
      const { asked, view } = await startMode();
      await press("hide-marks");
      expect(view.value.bar).toBeNull();
      expect(asked.at(-1)).toBe("OVERLAY->MAIN::focus-game");

      const { useStashDetector } = await import(
        "@/web/stash-prices/use-stash-detector"
      );
      useStashDetector().state.open = true;
      asked.length = 0;
      await press("hide-marks");
      expect(view.value.bar).toBeNull();
      expect(asked).toEqual([]);
    });

    it("ends when the user goes back to the game, but not when the game copies an item", async () => {
      const { focus, mode, view } = await startMode();
      await focus(true);
      await press("item-0-0");
      expect(mode.isCopying()).toBe(true);
      await focus(false);
      await focus(true);
      mode.copied({
        id: "item-0-0",
        text: null,
        area: { left: 0, top: 0, right: 0, bottom: 0 },
      });
      expect(mode.isCopying()).toBe(false);
      expect(view.value.boxes).not.toEqual([]);

      await focus(false);
      expect(view.value.boxes).toEqual([]);
    });

    it("asks main for one copy per click on an item without a price, only while it is on", async () => {
      await setupPicture();
      const { Host } = await import("@/web/background/IPC");
      const copies = () =>
        vi
          .mocked(Host.sendEvent)
          .mock.calls.flatMap(([event]) =>
            event.name === "OVERLAY->MAIN::copy-item" ? [event.payload.id] : [],
          );
      vi.mocked(Host.sendEvent).mockClear();
      await press("item-0-0");
      expect(copies()).toEqual([]);

      await press("pricing-mode");
      await press("item-0-0");
      await press("item-6-0");
      await press("item-8-8");
      expect(copies()).toEqual(["item-0-0"]);
    });

    it("prices the copied text only when the cursor stayed on the item during the copy", async () => {
      await setupPicture();
      Object.assign(window, { screenX: 100, screenY: 50 });
      const { usePricingMode } = await import(
        "@/web/stash-prices/use-pricing-mode"
      );
      const { copied } = usePricingMode();
      const x = 100 + GRID.left + 3.5 * GRID.cell;
      const y = 50 + GRID.top + 2.5 * GRID.cell;
      const id = "item-3-0";
      const area = { left: x, top: y, right: x + 1, bottom: y + 1 };
      copied({ id, text: "a bow", area });
      const others = [
        { ...area, left: x - GRID.cell },
        { ...area, top: y - 3 * GRID.cell },
        { ...area, right: x + 2 * GRID.cell },
        { ...area, bottom: y + GRID.cell },
      ];
      for (const area of others) copied({ id, text: "a ring", area });
      copied({ id: "item-8-8", text: "gone", area });

      expect(clicked.calls).toEqual([
        "item-3-0 is a bow",
        ...others.map(() => "item-3-0 is nothing"),
      ]);
    });

    it("ends when the user turns the alternative price checking off", async () => {
      const { view, buttons } = await setupPicture();
      await press("pricing-mode");

      const { AppConfig } = await import("@/web/Config");
      AppConfig().alternativePricing = false;
      await nextTick();
      expect(buttons.value.map(({ id }) => id)).toEqual(["hide-marks"]);
      expect(clicked.calls).toEqual(["drop"]);

      AppConfig().alternativePricing = true;
      await nextTick();
      expect(view.value.boxes).toEqual([]);
    });

    it("ends when the marks hide", async () => {
      const { view } = await setupPicture();
      await press("pricing-mode");
      const { useStashDetector } = await import(
        "@/web/stash-prices/use-stash-detector"
      );
      const { state } = useStashDetector();
      state.open = false;
      await nextTick();
      state.open = true;

      expect(view.value.modeButton).not.toBeNull();
      expect(view.value.boxes).toEqual([]);
    });
  });

  it("draws the cells of a quad tab with the grid alignment view and no mark while the tab is closed", async () => {
    await setup({ alignmentView: true }, [[0, 0, 1, 1, priced(2)]], {
      open: false,
      quad: true,
      size: { columns: 24, rows: 24 },
      grid: { ...GRID, cell: 26.25 },
    });

    const html = await layerHtml();

    expect(html).toContain(
      "left:17px;top:126.5px;width:630px;height:630px;background-size:26.25px 26.25px;",
    );
    expect(html).not.toContain("div<");
    expect(html).not.toContain(" priced");
  });

  it.each([
    [true, true],
    [false, false],
  ])(
    "asks main to keep the overlay window shown while the tab is open: %s",
    async (open, shouldShow) => {
      vi.stubGlobal("document", {
        documentElement: { lang: "" },
        addEventListener: () => {},
      });
      const { Host } = await import("@/web/background/IPC");
      Object.defineProperty(Host, "isElectron", {
        value: true,
        configurable: true,
      });
      const sent: unknown[] = [];
      vi.mocked(Host.sendEvent).mockImplementation((event) => {
        if (event.name === "OVERLAY->MAIN::render-state") {
          sent.push(event.payload);
        }
      });
      await setup({}, [[0, 0, 1, 1, priced(4)]], { open });
      const { init } = await import("@/web/i18n");
      const { default: overlay } = await import(
        "@/web/overlay/OverlayWindow.vue"
      );
      const app = createSSRApp(overlay);
      app.use(await init("en"));

      const html = await renderToString(app);

      expect(sent).toEqual([{ shouldShow }]);
      expect(html.includes(">4 div<")).toBe(open);
    },
  );
});
