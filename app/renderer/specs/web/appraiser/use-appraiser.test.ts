import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, nextTick, reactive, shallowRef, watch } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  makeConfigReactive,
  priceCheckWidgetMock,
  setupTests,
} from "@specs/vitest.setup";
import { NO_LINK } from "@ipc/browser-link";
import { CHECK_MS } from "@/web/appraiser/server-switch";
import type * as UseAppraiser from "@/web/appraiser/use-appraiser";
import { appraiserDefault, type AppraiserWidget } from "@/web/appraiser/widget";
import type { createStashDetector } from "@/web/stash-prices/stash-detector";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";
import { copyOf, FakeTradeSite, SAVED, TOO_COMPLEX } from "./fake-trade-site";
import { filledTab } from "./filled-tab";
import { tabOf, withIcon } from "./seen-tabs";

vi.mock("@/web/background/Leagues", async () => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  // Not popular, so no test loads a price file
  const selected = computed(() => ({
    id: selectedId.value,
    realm: "pc-ggg",
    isPopular: false,
  }));
  return { useLeagues: () => ({ selectedId, selected }) };
});

const log = vi.hoisted(() => ({ area: { value: null as string | null } }));
vi.mock("@/web/client-log/client-log", async (importOriginal) => {
  const { shallowRef } = await import("vue");
  log.area = shallowRef<string | null>(null);
  return {
    ...(await importOriginal<object>()),
    useClientLog: () => ({ area: log.area, isLive: shallowRef(true) }),
  };
});

const MINUTE = 60_000;

describe("the appraiser", () => {
  let site: FakeTradeSite;
  let widget: AppraiserWidget;
  let stash: StashPricesWidget;
  let detector: ReturnType<typeof createStashDetector>;
  let appraiser: ReturnType<typeof UseAppraiser.useAppraiser>;

  /** Starts the pricing as the overlay does, with the account's items in the tab. */
  async function start(settings: Partial<AppraiserWidget> = {}) {
    Object.assign(widget, settings);
    const module = await import("@/web/appraiser/use-appraiser");
    appraiser = module.useAppraiser();
    const { useStashDetector } = await import(
      "@/web/stash-prices/use-stash-detector"
    );
    detector = useStashDetector();
    await vi.advanceTimersByTimeAsync(0);
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    // The reader, the switch and the rate limiters are shared state of their modules
    vi.resetModules();
    vi.stubGlobal("window", {
      innerWidth: 1920,
      innerHeight: 1080,
      devicePixelRatio: 1,
      addEventListener: () => {},
    });
    widget = reactive({
      ...appraiserDefault(),
      wmId: 4,
      enabled: true,
    });
    stash = reactive({ ...stashPricesDefault(), wmId: 3, enabled: true });
    setupTests({
      accountName: "Seller05#0005",
      readClientLog: true,
      widgets: [priceCheckWidgetMock({ apiLatencySeconds: 2 }), stash, widget],
    });
    makeConfigReactive();
    site = new FakeTradeSite();
    site.listings = SAVED.slice(0, 3).map((saved, at) => {
      const copy = copyOf(saved, `l${at}`, "kalandra");
      Object.assign(copy.item, { w: 1, h: 1 });
      Object.assign(copy.listing.stash, { x: at, y: 0 });
      return copy;
    });
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
  });

  afterEach(async () => {
    widget.enabled = false;
    await nextTick();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reads the tab once the server allows it, and sends as the appraiser", async () => {
    await start();
    expect(site.searches).toHaveLength(1);
    expect(new Set(site.senders)).toEqual(new Set(["appraiser"]));
  });

  it.each([
    ["the user did not turn it on", () => (widget.enabled = false), 0],
    ["the stash prices are off", () => (stash.enabled = false), 0],
    ["the server has no file", () => (site.switchFile = off(404)), 1],
    ["the server cannot be reached", () => (site.switchFile = null), 1],
  ])("sends nothing to the trade site while %s", async (_, change, reads) => {
    change();
    await start({ enabled: widget.enabled });
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    detector.state.open = true;
    detector.state.items = [{ x: 0, y: 0, w: 1, h: 1 }];
    await vi.advanceTimersByTimeAsync(5 * MINUTE - 1);
    expect(site.searches).toEqual([]);
    expect(site.switchReads > 0).toBe(reads > 0);
  });

  function off(status: number) {
    return { status, body: '{"appraiser":false}' };
  }

  it("stops and forgets the prices at the next look after the server turns it off, and starts again", async () => {
    await start();
    await vi.advanceTimersByTimeAsync(CHECK_MS - MINUTE);
    const { useStashReader } = await import("@/web/appraiser/use-stash-reader");
    expect(useStashReader().state.listings).toHaveLength(3);
    site.switchFile = off(200);
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(useStashReader().state).toMatchObject({
      status: "off",
      listings: [],
    });
    const { length } = site.searches;

    await vi.advanceTimersByTimeAsync(CHECK_MS - 1);
    expect(site.searches).toHaveLength(length);
    site.switchFile = { status: 200, body: '{"appraiser":true}' };
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(site.searches.length).toBeGreaterThan(length);
  });

  it("sends no fetch of a check that runs when the server turns it off", async () => {
    // One search returns 50 of these, so the check needs 5 fetches
    site.listings = Array.from({ length: 50 }, (_, at) =>
      copyOf(SAVED[0], `l${at}`, "kalandra"),
    );
    const { useServerSwitch } = await import(
      "@/web/appraiser/use-stash-reader"
    );
    site.afterFetch = () => {
      if (site.fetches.length !== 2) return;
      site.switchFile = off(200);
      void useServerSwitch().check();
    };
    await start();
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(site.fetches.length).toBeLessThan(5);
  });

  it("reads again when the player enters a hideout, at most once per interval", async () => {
    await start();
    const enter = async (area: string) => {
      log.area.value = area;
      await vi.advanceTimersByTimeAsync(0);
    };
    await enter("hideoutfelled");
    expect(site.searches).toHaveLength(1);
    await enter("g1_1");
    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    const { length } = site.searches;
    await enter("hideoutfelled");
    expect(site.searches.length).toBe(length + 1);
  });

  it("reads the tab as soon as a browser connects that is signed in to the trade site", async () => {
    const { Host } = await import("@/web/background/IPC");
    const { browserLink } = Host;
    Object.assign(Host, { browserLink: shallowRef(NO_LINK) });
    site.signedIn = ["browser-appraiser"];
    site.refusal = TOO_COMPLEX;
    await start();
    // The extension looks for Kalandra every 5 seconds
    await vi.advanceTimersByTimeAsync(5000);
    const { useStashReader } = await import("@/web/appraiser/use-stash-reader");
    expect(useStashReader().state.status).toBe("error");

    Host.browserLink.value = { ...NO_LINK, isConnected: true };
    await vi.advanceTimersByTimeAsync(20_000);
    expect(useStashReader().state).toMatchObject({ status: "waiting" });
    expect(useStashReader().state.listings).toHaveLength(3);
    Object.assign(Host, { browserLink });
  });

  it("gives the items of the user's tab their prices, and those of another tab none", async () => {
    await start();
    const { useStashPricer } = await import("@/web/appraiser/use-stash-pricer");
    useStashPricer().state.prices = new Map([["l1", { status: "too-few" }]]);
    const row = [0, 1, 2].map((x) => ({ x, y: 0, w: 1, h: 1 }));
    detector.state.items = row;
    expect(appraiser.prices.value.size).toBe(0);
    detector.state.open = true;
    expect([...appraiser.prices.value]).toEqual([
      ["item-1-0", { status: "too-few" }],
    ]);

    detector.state.ritual = true;
    expect(appraiser.prices.value.size).toBe(0);
    detector.state.ritual = false;
    detector.state.items = row.map((item) => ({ ...item, y: 4 }));
    expect(appraiser.prices.value.size).toBe(0);
  });

  it("checks the tab a minute after the last check when the player opens it", async () => {
    await start();
    detector.state.open = true;
    detector.state.items = [0, 1, 2].map((x) => ({ x, y: 0, w: 1, h: 1 }));
    await vi.advanceTimersByTimeAsync(MINUTE - 1);
    const accountSearches = () =>
      site.searches.filter(({ body }) =>
        JSON.stringify(body).includes('"account":'),
      ).length;
    expect(accountSearches()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(accountSearches()).toBe(2);
  });

  it("gives the tab from the settings and the listings where no picture shows it", async () => {
    await start({ quadTab: true, folderTab: true });
    expect(appraiser.tabWithoutPicture()).toEqual({
      layout: { quad: true, folder: true, controller: false },
      items: [0, 1, 2].map((x) => ({ x, y: 0, w: 1, h: 1 })),
    });
    widget.enabled = false;
    await nextTick();
    expect(appraiser.tabWithoutPicture()).toBeUndefined();
  });

  describe("over the stash", () => {
    const ROW = [0, 1, 2].map((x) => ({ x, y: 0, w: 1, h: 1 }));
    const worth = (value: number) => ({
      status: "priced" as const,
      value,
      low: value,
      high: value,
      reliability: null,
      source: "price-file" as const,
    });

    async function open(system = "Windows") {
      vi.stubGlobal("navigator", { userAgent: `${system} Electron` });
      Object.assign(window, { screenX: 0, screenY: 0 });
      const { useScreenReader } = await import(
        "@/web/screen-reading/use-screen-reader"
      );
      const { Host } = await import("@/web/background/IPC");
      vi.mocked(Host.onEvent).mockClear();
      useScreenReader();
      const { useStashHighlights } = await import(
        "@/web/stash-prices/use-stash-highlights"
      );
      await start();
      const { useStashPricer } = await import(
        "@/web/appraiser/use-stash-pricer"
      );
      useStashPricer().state.prices = new Map([
        ["l0", worth(4)],
        ["l1", worth(2)],
      ]);
      const pressKey = async () => {
        for (const [name, run] of vi.mocked(Host.onEvent).mock.calls) {
          if (name !== "MAIN->CLIENT::widget-action") continue;
          (run as (event: unknown) => void)({ target: "read-screen" });
        }
        await nextTick();
      };
      return { ...useStashHighlights(), Host, pressKey };
    }

    it("marks the items with their prices, and prices one again with a click on it", async () => {
      const { view, Host } = await open();
      Object.assign(detector.state, { open: true, items: ROW });
      expect(view.value.marks.map(({ id }) => id)).toEqual([
        "item-0-0",
        "item-1-0",
      ]);
      expect(view.value.bar).toMatchObject({ done: 2, total: 3 });

      const { usePricingMode } = await import(
        "@/web/stash-prices/use-pricing-mode"
      );
      usePricingMode().press("pricing-mode");
      expect(view.value.boxes.map(({ state }) => state)).toEqual([
        "valuable",
        "valuable",
        "offer",
      ]);
      vi.mocked(Host.sendEvent).mockClear();
      usePricingMode().reprice("item-0-0");
      expect(Host.sendEvent).toHaveBeenCalledWith({
        name: "OVERLAY->MAIN::copy-item",
        payload: { id: "item-0-0", at: null },
      });
      expect(view.value.boxes[0].state).toBe("searching");
    });

    it("says once that the trade site blocks the searches, for 10 seconds after the last block", async () => {
      await open();
      const { useScreenReader } = await import(
        "@/web/screen-reading/use-screen-reader"
      );
      const { queueBlocks } = await import("@/web/appraiser/queue-block");
      const { note } = useScreenReader();
      const block = async (waitMs: number) => {
        queueBlocks.value++;
        await vi.advanceTimersByTimeAsync(waitMs);
      };
      await block(6000);
      expect(note.value?.text).toBe("appraiser.blocked");
      await block(9999);
      expect(note.value).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(note.value).toBeNull();
      await block(0);
      expect(note.value).toBeNull();
    });

    describe("with a tab that differs from its listings", () => {
      const TAB = filledTab(12, 46, 1);
      const LEFT = TAB.filter((_, at) => at % 3 !== 0);
      const listed = (items: typeof TAB) =>
        items.map(({ x, y, w, h }) => {
          const copy = copyOf(SAVED[0], `at-${x}-${y}`, "kalandra");
          Object.assign(copy.item, { w, h });
          Object.assign(copy.listing.stash, { x, y });
          return copy;
        });
      const DIFFERS = { text: "appraiser.tab_differs", tab: "kalandra" };
      const OUTDATED = { text: "appraiser.tab_outdated", tab: "kalandra" };

      /** Reads the listings of the whole tab, and returns the note of the overlay `ms` later. */
      async function openAfter(ms: number, system?: string) {
        site.listings = listed(TAB);
        await open(system);
        await vi.advanceTimersByTimeAsync(ms);
        const { useScreenReader } = await import(
          "@/web/screen-reading/use-screen-reader"
        );
        return useScreenReader().note;
      }
      function show(items: typeof TAB) {
        Object.assign(detector.state, { items, open: true });
      }

      it("says so for 8 seconds after the check that the hotkey starts, once", async () => {
        const note = await openAfter(5 * MINUTE);
        show(LEFT);
        await nextTick();
        expect(note.value).toBeNull();
        await vi.advanceTimersByTimeAsync(100);
        expect(note.value).toEqual(DIFFERS);

        vi.stubGlobal("document", { documentElement: { lang: "" } });
        const { init } = await import("@/web/i18n");
        const { default: ScreenNote } = await import(
          "@/web/screen-reading/ScreenNote.vue"
        );
        const app = createSSRApp(ScreenNote);
        app.use(await init("en"));
        expect(await renderToString(app)).toContain(
          "Many items listed in &quot;kalandra&quot; are not in this tab",
        );

        await vi.advanceTimersByTimeAsync(8000);
        expect(note.value).toBeNull();
        const { useStashReader } = await import(
          "@/web/appraiser/use-stash-reader"
        );
        await useStashReader().checkNow();
        await nextTick();
        expect(note.value).toBeNull();
      });

      it("says so at once after a check in the last minute, until the next one finds the change", async () => {
        const note = await openAfter(MINUTE - 5000);
        show(LEFT);
        await nextTick();
        expect(note.value).toEqual(DIFFERS);
        site.listings = listed(LEFT);
        await vi.advanceTimersByTimeAsync(5100);
        expect(note.value).toBeNull();
      });

      it("shows the prices of the items that are left beside the note, once a check has read the tab", async () => {
        const note = await openAfter(5 * MINUTE);
        const { useStashPricer } = await import(
          "@/web/appraiser/use-stash-pricer"
        );
        const pricesNow = () => {
          useStashPricer().state.prices = new Map(
            site.listings.map(({ id }) => [id, worth(4)]),
          );
          return [...appraiser.prices.value.keys()];
        };
        show(LEFT);
        await nextTick();
        expect(pricesNow()).toEqual([]);
        await vi.advanceTimersByTimeAsync(5000);
        expect(pricesNow()).toEqual(LEFT.map(({ x, y }) => `item-${x}-${y}`));
        expect(note.value).toEqual(DIFFERS);
      });

      it("shows them at once the next time, where the items look the same", async () => {
        const seen = LEFT.map((item, at) => withIcon(item, at));
        await openAfter(5 * MINUTE);
        show(seen);
        await vi.advanceTimersByTimeAsync(5 * MINUTE);
        detector.hide();
        await vi.advanceTimersByTimeAsync(5 * MINUTE);
        show([...seen]);
        await nextTick();
        const { useStashPricer } = await import(
          "@/web/appraiser/use-stash-pricer"
        );
        useStashPricer().state.prices = new Map(
          site.listings.map(({ id }) => [id, worth(4)]),
        );
        expect(appraiser.prices.value.size).toBe(LEFT.length);
      });

      it("hides it with the prices", async () => {
        const note = await openAfter(0);
        show(LEFT);
        await nextTick();
        expect(note.value).not.toBeNull();
        detector.hide();
        await nextTick();
        expect(note.value).toBeNull();
      });

      it.each([
        ["the search limit is reached", () => (widget.searchBudget = 1)],
        ["the last check failed", () => fail(500)],
        ["the site limits the rate", limitRate],
      ])("says that the tab cannot be refreshed while %s", async (_, stop) => {
        const note = await openAfter(5 * MINUTE);
        await stop();
        show(LEFT);
        await vi.advanceTimersByTimeAsync(100);
        expect(note.value).toEqual(OUTDATED);
      });

      async function limitRate() {
        const { RATE_LIMIT_RULES } = await import(
          "@/web/price-check/trade/common"
        );
        for (const limiter of RATE_LIMIT_RULES.SEARCH) limiter.restrict(3600);
      }

      function fail(status: number) {
        site.failure = { status, body: "{}" };
      }

      it("keeps the prices of the other items when the user took some out, without a note", async () => {
        const rings = tabOf(Array.from({ length: 30 }, (_, at) => at % 7));
        site.listings = listed(rings);
        const { view } = await open();
        await vi.advanceTimersByTimeAsync(5 * MINUTE);
        const { useStashPricer } = await import(
          "@/web/appraiser/use-stash-pricer"
        );
        const { useScreenReader } = await import(
          "@/web/screen-reading/use-screen-reader"
        );
        const { note } = useScreenReader();
        useStashPricer().state.prices = new Map(
          site.listings.map(({ id }) => [id, worth(4)]),
        );
        const counts = () =>
          view.value.bar && [view.value.bar.done, view.value.bar.total];
        show(rings);
        await nextTick();
        expect(counts()).toEqual([30, 30]);

        for (const count of [4, 9]) {
          detector.hide();
          await nextTick();
          const left = rings.slice(count);
          show(left);
          await vi.advanceTimersByTimeAsync(3 * MINUTE);
          expect(counts()).toEqual([left.length, left.length]);
          expect(view.value.marks).toHaveLength(left.length);
          expect(note.value).toBeNull();
        }
      });

      it("gives an item no price of another one that the site lists in its place before the open tab matches", async () => {
        const rings = tabOf(Array.from({ length: 30 }, (_, at) => at % 7));
        const gone = [0, 1, 2, 3, 4, 5].map((y) => ({ ...rings[0], x: 9, y }));
        // More than a search returns, so the listings of the tab are not dropped at once
        const others = Array.from({ length: 40 }, (_, at) =>
          copyOf(SAVED[0], `other-${at}`, "another tab"),
        );
        const [first, ...rest] = listed(rings);
        site.listings = [first, ...rest, ...others, ...listed(gone)];
        await open();
        await vi.advanceTimersByTimeAsync(2 * MINUTE);
        const { useStashPricer } = await import(
          "@/web/appraiser/use-stash-pricer"
        );
        const swapped = { ...structuredClone(first), id: "swapped" };
        const pricesNow = () => {
          useStashPricer().state.prices = new Map(
            [first, swapped, ...rest].map(({ id }) => [id, worth(4)]),
          );
          return appraiser.prices.value;
        };
        show(rings);
        await nextTick();
        expect(pricesNow().size).toBe(0);

        site.listings = [swapped, ...rest, ...others];
        await vi.advanceTimersByTimeAsync(4 * MINUTE);
        expect(pricesNow().size).toBe(30);

        detector.hide();
        await nextTick();
        show([rings[0], ...rings.slice(6)]);
        await nextTick();
        expect(pricesNow().size).toBe(24);
        expect(pricesNow().has("item-0-0")).toBe(false);
      });

      describe("with the prices of 30 rings", () => {
        const RINGS = tabOf(Array.from({ length: 30 }, (_, at) => at % 7));
        const SWAPPED = RINGS.map((item, at) =>
          at < 10 ? withIcon(item, 20 + at) : item,
        );

        /** Starts with the rings listed, and returns the listings that the reader has and the prices over a picture. */
        async function openRings() {
          site.listings = listed(RINGS);
          await open();
          await vi.advanceTimersByTimeAsync(5 * MINUTE);
          const { useStashReader } = await import(
            "@/web/appraiser/use-stash-reader"
          );
          const { useStashPricer } = await import(
            "@/web/appraiser/use-stash-pricer"
          );
          const reader = useStashReader();
          const pricesNow = async () => {
            await nextTick();
            useStashPricer().state.prices = new Map(
              reader.state.listings.map(({ id }) => [id, worth(4)]),
            );
            return appraiser.prices.value;
          };
          const press = async (items: typeof RINGS) => {
            detector.hide();
            await nextTick();
            show([...items]);
            return await pricesNow();
          };
          return { reader, pricesNow, press };
        }

        it("gives items their prices back when the site still lists them a quarter of an hour later", async () => {
          const { pricesNow, press } = await openRings();
          expect((await press(SWAPPED)).size).toBe(30);
          expect((await press(RINGS)).size).toBe(20);
          await vi.advanceTimersByTimeAsync(16 * MINUTE);
          // The last check was before that time, and the hotkey starts one
          expect((await press(RINGS)).size).toBe(20);
          await vi.advanceTimersByTimeAsync(5000);
          expect((await pricesNow()).size).toBe(30);
        });

        it("forgets what the items look like when the user moves the grid, also of the picture that shows", async () => {
          const { reader, press } = await openRings();
          await press(SWAPPED);
          stash.gridCorrection.left = 1;
          await nextTick();
          reader.state.listings = [...reader.state.listings];
          await nextTick();
          expect((await press(RINGS)).size).toBe(30);
        });

        it("does not forget it when the user saves another setting", async () => {
          const { press } = await openRings();
          await press(SWAPPED);
          stash.gridCorrection = { ...stash.gridCorrection };
          expect((await press(RINGS)).size).toBe(20);
        });

        it("forgets what an item looks like when the site has it no longer, also while no picture shows", async () => {
          const { reader, press } = await openRings();
          await press(SWAPPED);
          detector.hide();
          await nextTick();
          const all = reader.state.listings;
          const isSwapped = ({ x, y }: { x: number; y: number }) =>
            SWAPPED.slice(0, 4).some((item) => item.x === x && item.y === y);
          reader.state.listings = all.filter((one) => !isSwapped(one));
          await nextTick();
          reader.state.listings = all;
          expect((await press(RINGS)).size).toBe(24);
        });

        it("learns no listing that comes after others that did not match, while the picture shows", async () => {
          const { reader, pricesNow, press } = await openRings();
          const [first, ...rest] = reader.state.listings;
          const gone = [0, 1, 2, 3, 4, 5].map((y) => ({
            ...first,
            id: `gone-${y}`,
            x: 9,
            y,
          }));
          reader.state.listings = [];
          expect((await press(RINGS)).size).toBe(0);
          reader.state.listings = [first, ...rest, ...gone];
          expect((await pricesNow()).size).toBe(0);
          reader.state.listings = [{ ...first, id: "other" }, ...rest];
          expect((await pricesNow()).size).toBe(30);

          const place = `item-${first.x}-${first.y}`;
          const left = RINGS.filter(
            ({ x, y }) =>
              `item-${x}-${y}` === place ||
              !rest.slice(0, 5).some((one) => one.x === x && one.y === y),
          );
          const prices = await press(left);
          expect(prices.size).toBe(24);
          expect(prices.has(place)).toBe(false);
        });
      });

      it("forgets what the tab looked like when the user names another one", async () => {
        const rings = tabOf(Array.from({ length: 30 }, (_, at) => at % 7));
        site.listings = listed(rings);
        await open();
        const { useStashReader } = await import(
          "@/web/appraiser/use-stash-reader"
        );
        show(rings);
        await nextTick();
        detector.hide();
        await nextTick();
        for (const tabName of ["another", "kalandra"]) {
          widget.tabName = tabName;
          await vi.advanceTimersByTimeAsync(5 * MINUTE);
        }
        expect(useStashReader().state.listings).toHaveLength(30);
        const { useStashPricer } = await import(
          "@/web/appraiser/use-stash-pricer"
        );
        useStashPricer().state.prices = new Map(
          site.listings.map(({ id }) => [id, worth(4)]),
        );
        const pricesOf = async (items: typeof rings) => {
          detector.hide();
          await nextTick();
          show(items);
          await nextTick();
          return appraiser.prices.value.size;
        };
        expect(await pricesOf(rings.slice(9))).toBe(0);
        expect(await pricesOf(rings)).toBe(30);
        expect(await pricesOf(rings.slice(9))).toBe(21);
      });

      it("asks the site again for a tab that is probably the user's, until it lists the change", async () => {
        const note = await openAfter(5 * MINUTE);
        show(LEFT);
        await vi.advanceTimersByTimeAsync(MINUTE + 1000);
        expect(appraiser.prices.value.size).toBe(0);
        site.listings = listed(LEFT);
        const { length } = site.searches;
        await vi.advanceTimersByTimeAsync(MINUTE);
        expect(site.searches.length).toBeGreaterThan(length);
        const { useStashReader } = await import(
          "@/web/appraiser/use-stash-reader"
        );
        expect(useStashReader().state.listings).toHaveLength(LEFT.length);
        expect(note.value).toBeNull();
      });

      it("keeps the note about a block instead", async () => {
        const note = await openAfter(5 * MINUTE);
        fail(403);
        show(LEFT);
        await vi.advanceTimersByTimeAsync(100);
        expect(note.value).toEqual({ text: "appraiser.blocked" });
      });

      it.each([
        ["for the tab as it is listed", () => {}, TAB],
        ["for another tab", () => {}, filledTab(12, 46, 2)],
        [
          "while the user does not want it",
          () => (widget.enabled = false),
          LEFT,
        ],
        [
          "while the server does not allow it",
          () => (site.switchFile = off(200)),
          LEFT,
        ],
      ])("says nothing %s", async (_, change, items) => {
        const note = await openAfter(0);
        const notes: unknown[] = [];
        watch(note, (next) => notes.push(next));
        change();
        await vi.advanceTimersByTimeAsync(CHECK_MS);
        show(items);
        await vi.advanceTimersByTimeAsync(2 * MINUTE);
        expect(notes).toEqual([]);
      });

      it("waits for the next check when the search limit is free again", async () => {
        const note = await openAfter(5 * MINUTE);
        widget.searchBudget = 1;
        show(LEFT);
        await vi.advanceTimersByTimeAsync(100);
        expect(note.value).toEqual(OUTDATED);
        detector.hide();
        await nextTick();

        widget.searchBudget = 400;
        show([...LEFT]);
        await nextTick();
        expect(note.value).toBeNull();
        await vi.advanceTimersByTimeAsync(100);
        expect(note.value).toEqual(DIFFERS);
      });

      it("says nothing when the pricing mode reads the open tab again", async () => {
        const note = await openAfter(5 * MINUTE);
        show(LEFT);
        await nextTick();
        show([...LEFT]);
        await vi.advanceTimersByTimeAsync(2000);
        expect(note.value).toBeNull();
      });

      it("says nothing where no picture shows the open tab", async () => {
        const note = await openAfter(0, "X11; Linux");
        show(LEFT);
        await vi.advanceTimersByTimeAsync(2000);
        expect(note.value).toBeNull();
      });
    });

    it("shows the items of the user's tab on the hotkey where no picture is taken, until the pricing mode starts", async () => {
      const { view, pressKey } = await open("X11; Linux");
      widget.quadTab = true;
      await pressKey();
      expect(detector.state).toMatchObject({ open: true, quad: true });
      expect(view.value.marks).toHaveLength(2);

      const { usePricingMode } = await import(
        "@/web/stash-prices/use-pricing-mode"
      );
      usePricingMode().press("pricing-mode");
      expect(view.value.boxes).toEqual([]);
      expect(detector.state.quad).toBe(false);
    });
  });
});
