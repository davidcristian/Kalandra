import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, shallowRef } from "vue";
import type { IpcEvent, IpcEventPayload } from "@ipc/types";
import {
  createApp,
  descendants,
  fakeNode,
  type FakeNode,
} from "@specs/fake-page";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupFetchMock } from "@specs/vitest.setup";
import type { Config } from "@/web/Config";
import type { WidgetManager } from "@/web/overlay/interfaces";
import type { Widget } from "@/web/overlay/widgets";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";

/** What the overlay passes to its widgets, once it draws one. */
const passed = vi.hoisted(() => ({
  wm: undefined as WidgetManager | undefined,
}));

// Each widget renders as an empty div, so a test sees which widgets the overlay draws
vi.mock("@/web/overlay/widget-registry", async () => {
  const { h, inject } = await import("vue");
  const widget = {
    setup() {
      passed.wm = inject<WidgetManager>("wm");
      return () => h("div");
    },
  };
  return { registry: { widgets: [], getWidgetComponent: () => widget } };
});

// The leagues load from the trade site, which no test calls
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

type ConfigModule = typeof import("@/web/Config");

const MENU = 1;
const PRICE_CHECK = 2;
const XP_TRACKER = 6;

/** The widgets of the test config with their flags in a new config, the `shown` ones with `wmWants` "show". */
function testWidgets(
  shown: number[],
  stashPrices: Partial<StashPricesWidget> = {},
): Widget[] {
  const widgets: Widget[] = [
    {
      wmId: MENU,
      wmType: "menu",
      wmTitle: "",
      wmWants: "hide",
      wmZorder: 1,
      wmFlags: ["invisible-on-blur", "menu::skip"],
    },
    priceCheckWidgetMock(),
    // pushHostConfig() reads the item check and library widgets, which every config has
    {
      wmId: 3,
      wmType: "item-check",
      wmTitle: "",
      wmWants: "hide",
      wmZorder: "exclusive",
      wmFlags: ["hide-on-blur", "menu::skip"],
    },
    {
      wmId: 4,
      wmType: "library",
      wmTitle: "",
      wmWants: "hide",
      wmZorder: null,
      wmFlags: ["invisible-on-blur", "menu::skip"],
    },
    { ...stashPricesDefault(), wmId: 5, ...stashPrices },
    {
      wmId: XP_TRACKER,
      wmType: "experience-tracker",
      wmTitle: "",
      wmWants: "hide",
      wmZorder: null,
      wmFlags: [],
    },
  ];
  return widgets.map((widget) =>
    shown.includes(widget.wmId) ? { ...widget, wmWants: "show" } : widget,
  );
}

/** The page's window, with the events and the size that the overlay reads. */
class FakeWindow extends EventTarget {
  innerWidth = 1920;
  innerHeight = 1080;
  devicePixelRatio = 1;
}

// The first test compiles the whole overlay, which took over 5 seconds on a busy computer
describe("OverlayWindow.vue", { timeout: 30_000 }, () => {
  let actual: ConfigModule;
  let mainEvents: EventTarget;
  let sent: IpcEvent[];
  let page: FakeWindow;
  let unmount: (() => void) | undefined;

  beforeEach(async () => {
    vi.useFakeTimers();
    // The config, the prices and the stash layer are shared state of their modules
    vi.resetModules();
    page = new FakeWindow();
    vi.stubGlobal("window", page);
    vi.stubGlobal(
      "document",
      Object.assign(new EventTarget(), {
        documentElement: { lang: "", style: {} },
      }),
    );
    vi.stubGlobal("navigator", { userAgent: "Windows NT 10.0 Electron" });
    setupFetchMock();
    const { Host } = await import("@/web/background/IPC");
    sent = [];
    mainEvents = new EventTarget();
    vi.mocked(Host.sendEvent).mockImplementation((event) => {
      sent.push(event);
    });
    vi.mocked(Host.onEvent).mockImplementation((name, cb) => {
      const controller = new AbortController();
      const listener = cb as (payload: unknown) => void;
      mainEvents.addEventListener(
        name,
        (e) => {
          listener((e as CustomEvent).detail);
        },
        { signal: controller.signal },
      );
      return controller;
    });
    const focus = shallowRef({ game: false, overlay: false });
    Object.assign(Host, { focus });
    Host.onEvent("MAIN->OVERLAY::focus-change", (state) => {
      focus.value = state;
    });
    // The page saves the config with the real module in place of the mock in vitest.setup.ts
    actual = await vi.importActual<ConfigModule>("@/web/Config");
    vi.doMock("@/web/Config", () => actual);
  });

  afterEach(() => {
    unmount?.();
    unmount = undefined;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Mounts the overlay window on the page with a config that has these widgets. */
  async function mountOverlay(widgets: Widget[]): Promise<FakeNode> {
    actual.updateConfig({
      ...actual.defaultConfig(),
      priceOverlay: true,
      widgets,
    });
    return await mountPage();
  }

  /** Mounts the overlay window on the page with the config that is loaded. */
  async function mountPage(): Promise<FakeNode> {
    const { init } = await import("@/web/i18n");
    const { default: overlay } = await import(
      "@/web/overlay/OverlayWindow.vue"
    );
    const app = createApp(overlay);
    app.use(await init("en"));
    const body = fakeNode("body");
    app.mount(body);
    unmount = () => app.unmount();
    await nextTick();
    return body;
  }

  /** Delivers a message from main and waits for the page to update. */
  async function receive<N extends IpcEvent["name"]>(
    name: N,
    payload: IpcEventPayload<N>,
  ) {
    mainEvents.dispatchEvent(new CustomEvent(name, { detail: payload }));
    await nextTick();
  }

  function widgetOf(config: Config, wmId: number): Widget {
    return present(config.widgets.find((w) => w.wmId === wmId));
  }

  /** Shows or hides a widget, as the widget manager does, and waits for the page to update. */
  async function setWants(wmId: number, wmWants: Widget["wmWants"]) {
    widgetOf(actual.AppConfig(), wmId).wmWants = wmWants;
    await nextTick();
  }

  /** Returns `shouldShow` of each OVERLAY->MAIN::render-state the page sent. */
  function renderStates(): boolean[] {
    return sent.flatMap((event) =>
      event.name === "OVERLAY->MAIN::render-state"
        ? [event.payload.shouldShow]
        : [],
    );
  }

  function savedConfigs(): Config[] {
    return sent.flatMap((event): Config[] =>
      event.name === "CLIENT->MAIN::save-config"
        ? [JSON.parse(event.payload.contents)]
        : [],
    );
  }

  function isDrawn(body: FakeNode, wmId: number): boolean {
    const element = present(
      descendants(body).find((node) => node.props.id === `widget-${wmId}`),
    );
    return element.style.display !== "none";
  }

  // Vitest names the class of a CSS module `_<name>_<hash>`
  function hasLayer(body: FakeNode): boolean {
    return descendants(body).some((node) =>
      String(node.props.class).startsWith("_layer_"),
    );
  }

  it("asks main to keep the window shown over the game while a widget without a blur flag is shown", async () => {
    const body = await mountOverlay(testWidgets([MENU]));
    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    await setWants(XP_TRACKER, "show");

    await receive("MAIN->OVERLAY::focus-change", {
      game: true,
      overlay: false,
    });

    expect(renderStates()).toEqual([false, true]);
    expect(isDrawn(body, XP_TRACKER)).toBe(true);

    await setWants(XP_TRACKER, "hide");

    expect(renderStates()).toEqual([false, true, false]);
    expect(isDrawn(body, XP_TRACKER)).toBe(false);
  });

  it("draws an invisible-on-blur widget only while the overlay is active, and keeps it shown for the next time", async () => {
    const body = await mountOverlay(testWidgets([MENU]));
    expect(renderStates()).toEqual([false]);
    expect(isDrawn(body, MENU)).toBe(false);

    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    expect(renderStates()).toEqual([false, true]);
    expect(isDrawn(body, MENU)).toBe(true);

    await receive("MAIN->OVERLAY::focus-change", {
      game: true,
      overlay: false,
    });
    expect(renderStates()).toEqual([false, true, false]);
    expect(isDrawn(body, MENU)).toBe(false);
    expect(widgetOf(actual.AppConfig(), MENU).wmWants).toBe("show");
  });

  it("shows no widget to a controller that uses the prices, nor in the pricing mode", async () => {
    const body = await mountOverlay(testWidgets([MENU, XP_TRACKER]));
    const { pricesUse } = await import("@/web/controller/prices-use");
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    const { isOn } = usePricingMode();
    pricesUse.value = { back: () => {}, close: () => {} };
    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    expect(isDrawn(body, MENU)).toBe(false);
    expect(isDrawn(body, XP_TRACKER)).toBe(true);

    isOn.value = true;
    await nextTick();
    expect(isDrawn(body, MENU)).toBe(false);
    expect(isDrawn(body, XP_TRACKER)).toBe(false);
  });

  it("hides the menu of an open overlay once the prices use it", async () => {
    const body = await mountOverlay(testWidgets([MENU]));
    const { pricesUse } = await import("@/web/controller/prices-use");
    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    expect(isDrawn(body, MENU)).toBe(true);

    pricesUse.value = { back: () => {}, close: () => {} };
    await nextTick();
    expect(isDrawn(body, MENU)).toBe(false);
  });

  it("draws only the background in the pricing mode, and no menu for the moment after it", async () => {
    const body = await mountOverlay(testWidgets([MENU]));
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    const { isOn } = usePricingMode();
    const background = () =>
      descendants(body).some(({ props }) =>
        String(JSON.stringify(props.style)).includes("rgba("),
      );
    const OPEN = { game: false, overlay: true };
    const GAME = { game: true, overlay: false };

    isOn.value = true;
    await receive("MAIN->OVERLAY::focus-change", OPEN);
    expect([isDrawn(body, MENU), background()]).toEqual([false, true]);

    isOn.value = false;
    await nextTick();
    expect([isDrawn(body, MENU), background()]).toEqual([false, false]);
    await receive("MAIN->OVERLAY::focus-change", GAME);
    await receive("MAIN->OVERLAY::focus-change", OPEN);
    expect([isDrawn(body, MENU), background()]).toEqual([true, true]);
  });

  it("hides a hide-on-blur widget when the overlay loses focus, so it stays hidden when the overlay is active again", async () => {
    const body = await mountOverlay(testWidgets([MENU]));
    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    await setWants(PRICE_CHECK, "show");
    expect(isDrawn(body, PRICE_CHECK)).toBe(true);
    expect(isDrawn(body, MENU)).toBe(false);

    await receive("MAIN->OVERLAY::focus-change", {
      game: true,
      overlay: false,
    });
    expect(renderStates()).toEqual([false, true, false]);
    expect(isDrawn(body, PRICE_CHECK)).toBe(false);

    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    expect(isDrawn(body, PRICE_CHECK)).toBe(false);
    expect(isDrawn(body, MENU)).toBe(true);
  });

  it("removes the stash layer and hides the widgets while Alt hides the overlay, and asks main to hide the window", async () => {
    const body = await mountOverlay(
      testWidgets([MENU, XP_TRACKER], { enabled: true, alignmentView: true }),
    );
    await receive("MAIN->OVERLAY::focus-change", {
      game: true,
      overlay: false,
    });
    expect(renderStates()).toEqual([true]);
    expect(hasLayer(body)).toBe(true);
    expect(isDrawn(body, XP_TRACKER)).toBe(true);

    await receive("MAIN->OVERLAY::visibility", { isVisible: false });
    expect(renderStates()).toEqual([true, false]);
    expect(hasLayer(body)).toBe(false);
    expect(isDrawn(body, XP_TRACKER)).toBe(false);

    await receive("MAIN->OVERLAY::visibility", { isVisible: true });
    expect(renderStates()).toEqual([true, false, true]);
    expect(hasLayer(body)).toBe(true);
    expect(isDrawn(body, XP_TRACKER)).toBe(true);
  });

  it("keeps the window shown over the game while a panel has prices, and hides them with the rest of the overlay", async () => {
    const rows = shallowRef<unknown[]>([]);
    vi.doMock("@/web/expedition-prices/use-expedition-prices", () => ({
      hasButton: () => false,
      useExpeditionPrices: () => ({ rows, hide: () => {} }),
    }));
    const body = await mountOverlay(testWidgets([]));
    expect(renderStates()).toEqual([false]);

    rows.value = [{ left: 0, top: 10, width: 9, height: 9, price: "2 div" }];
    await nextTick();
    expect(renderStates()).toEqual([false, true]);
    expect(hasLayer(body)).toBe(true);

    await receive("MAIN->OVERLAY::visibility", { isVisible: false });
    expect(renderStates()).toEqual([false, true, false]);
    expect(hasLayer(body)).toBe(false);
    vi.doUnmock("@/web/expedition-prices/use-expedition-prices");
  });

  it("draws the panel of a currency flip over the game, and hides it with the rest of the overlay", async () => {
    const body = await mountOverlay(testWidgets([]));
    const { useCurrencyFlip } = await import(
      "@/web/currency-flip/use-currency-flip"
    );
    const { isShown, problem } = useCurrencyFlip();
    const count = () =>
      descendants(body).filter((node) =>
        String(node.props.class).startsWith("_panel_"),
      ).length;
    expect([count(), renderStates()]).toEqual([0, [false]]);

    problem.value = { text: "currency_flip.no_exchange" };
    isShown.value = true;
    await nextTick();
    expect([count(), renderStates()]).toEqual([1, [false, true]]);

    await receive("MAIN->OVERLAY::visibility", { isVisible: false });
    expect([count(), renderStates().at(-1)]).toEqual([0, false]);
  });

  it("shows the note of the hideout for a few seconds, also while the game is active", async () => {
    const body = await mountOverlay(testWidgets([], { enabled: true }));
    Object.assign(actual.AppConfig().screenReading, {
      showButton: false,
      hideStashNote: false,
    });
    await nextTick();
    const before = renderStates().length;
    actual.AppConfig().readClientLog = true;
    (await import("@/web/background/TradeData")).connectTradeLists();
    await (await import("@/assets/data")).init("en");
    await receive("MAIN->CLIENT::game-log", {
      lines: [
        '2026/12/23 10:16:46 99623750 2caa05ff [DEBUG Client 18016] Generating level 65 area "HideoutDreadnought" with seed 1',
      ],
    });
    await nextTick();
    const notes = () =>
      descendants(body).filter((node) =>
        String(node.props.class).startsWith("_note_"),
      );
    expect(notes()).toHaveLength(1);
    expect(renderStates().slice(before)).toEqual([true]);

    await vi.advanceTimersByTimeAsync(8000);
    expect(notes()).toHaveLength(0);
    expect(renderStates().slice(before)).toEqual([true, false]);
  });

  it("shows the button above the experience bar while the game is active, and not while the overlay is", async () => {
    const body = await mountOverlay(testWidgets([], { enabled: true }));
    const count = () =>
      descendants(body).filter((node) =>
        String(node.props.class).startsWith("_open_"),
      ).length;
    await receive("MAIN->OVERLAY::focus-change", {
      game: true,
      overlay: false,
    });
    await nextTick();
    expect(count()).toBe(1);
    expect(renderStates().at(-1)).toBe(true);

    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    await nextTick();
    expect(count()).toBe(0);
  });

  it("hides only the button above the experience bar while another program has the focus", async () => {
    const body = await mountOverlay(
      testWidgets([XP_TRACKER], { enabled: true }),
    );
    const shown = () => ({
      button: descendants(body).some((node) =>
        String(node.props.class).startsWith("_open_"),
      ),
      tracker: isDrawn(body, XP_TRACKER),
    });
    const GAME = { game: true, overlay: false };
    await receive("MAIN->OVERLAY::focus-change", GAME);
    await nextTick();
    expect(shown()).toEqual({ button: true, tracker: true });
    const before = renderStates();

    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: false,
    });
    await nextTick();
    expect(shown()).toEqual({ button: false, tracker: true });
    expect(renderStates()).toEqual(before);

    await receive("MAIN->OVERLAY::focus-change", GAME);
    await nextTick();
    expect(shown()).toEqual({ button: true, tracker: true });
  });

  it.each<[string, (saved: Partial<Config>) => void]>([
    ["no controller", (saved) => delete saved.controller],
    ["no screen reading", (saved) => delete saved.screenReading],
    ["no commands", (saved) => delete saved.commands],
    [
      "a widget without flags",
      ({ widgets = [] }) => {
        Reflect.deleteProperty(widgets[0], "wmFlags");
      },
    ],
    [
      "a stash search without searches",
      ({ widgets = [] }) => {
        const search = { wmId: 9, wmType: "stash-search", enableHotkeys: true };
        widgets.push({ ...widgets[0], ...search });
      },
    ],
  ])(
    "starts and sends the settings to main with %s in the saved config",
    async (_, damage) => {
      const saved = {
        ...actual.defaultConfig(),
        priceOverlay: true,
        widgets: testWidgets([MENU]),
      };
      damage(saved);
      const { Host } = await import("@/web/background/IPC");
      vi.mocked(Host.getConfig).mockResolvedValueOnce(JSON.stringify(saved));
      await actual.initConfig();
      const body = await mountPage();
      await nextTick();

      expect(sent.map(({ name }) => name)).toContain(
        "CLIENT->MAIN::update-host-config",
      );
      await receive("MAIN->OVERLAY::focus-change", {
        game: false,
        overlay: true,
      });
      expect(isDrawn(body, MENU)).toBe(true);
    },
  );

  /** Starts the page with these saved widgets, opens the overlay, and returns the page and the widget manager. */
  async function openWithSaved(widgets: Widget[]) {
    const { Host } = await import("@/web/background/IPC");
    const saved = JSON.stringify({ ...actual.defaultConfig(), widgets });
    vi.mocked(Host.getConfig).mockResolvedValueOnce(saved);
    await actual.initConfig();
    const body = await mountPage();
    await receive("MAIN->OVERLAY::focus-change", {
      game: false,
      overlay: true,
    });
    return { body, wm: present(passed.wm) };
  }

  it("shows a widget that is added to a saved config with a widget without an id", async () => {
    const widgets = testWidgets([MENU]);
    Reflect.deleteProperty(widgets[5], "wmId");
    const { body, wm } = await openWithSaved(widgets);

    wm.create("timer");
    const { wmId } = present(actual.AppConfig().widgets.at(-1));
    wm.show(wmId);
    await nextTick();

    expect(isDrawn(body, wmId)).toBe(true);
  });

  it("shows and removes one of two widgets that were saved with the same id", async () => {
    const timer: Widget = {
      ...testWidgets([])[5],
      wmId: 9,
      wmType: "timer",
      wmWants: "show",
    };
    const { body, wm } = await openWithSaved([
      ...testWidgets([MENU]),
      timer,
      { ...timer, wmWants: "hide" },
    ]);
    const timers = () =>
      actual.AppConfig().widgets.filter(({ wmType }) => wmType === "timer");
    const [first, second] = timers().map(({ wmId }) => wmId);

    expect(first).toBe(9);
    expect([isDrawn(body, first), isDrawn(body, second)]).toEqual([
      true,
      false,
    ]);
    wm.show(second);
    await nextTick();
    expect(isDrawn(body, second)).toBe(true);
    wm.remove(second);
    expect(timers().map(({ wmId }) => wmId)).toEqual([9]);
  });

  it("saves the config with its changes when the window loses focus", async () => {
    await mountOverlay(testWidgets([MENU]));
    actual.AppConfig().overlayKey = "Alt + Space";
    expect(savedConfigs()).toEqual([]);

    page.dispatchEvent(new Event("blur"));
    await nextTick();

    expect(savedConfigs().map((config) => config.overlayKey)).toEqual([
      "Alt + Space",
    ]);
  });

  it("saves the config when the price check closes, since no save runs while it is shown", async () => {
    await mountOverlay(testWidgets([MENU, PRICE_CHECK]));
    actual.AppConfig().overlayKey = "Alt + Space";
    page.dispatchEvent(new Event("blur"));
    await nextTick();
    expect(savedConfigs()).toEqual([]);

    await setWants(PRICE_CHECK, "hide");

    const saved = savedConfigs();
    expect(saved.map((config) => config.overlayKey)).toEqual(["Alt + Space"]);
    expect(widgetOf(saved[0], PRICE_CHECK).wmWants).toBe("hide");
  });
});
