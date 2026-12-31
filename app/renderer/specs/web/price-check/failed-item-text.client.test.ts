import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, nextTick, ref } from "vue";
import {
  createApp,
  descendants,
  fakeNode,
  type FakeNode,
} from "@specs/fake-page";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";
import PriceCheckWindow from "@/web/price-check/PriceCheckWindow.vue";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

// The real host, which passes an event of the page on to its listeners without main
vi.mock("@/web/background/IPC", (importOriginal) => importOriginal<object>());

describe("PriceCheckWindow.vue on a text that is no item", () => {
  let body: FakeNode;
  let unmount: () => void;

  beforeEach(async () => {
    setupTests({ fontSize: 16 });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("window", { screenX: 0, screenY: 0, devicePixelRatio: 1 });
    await loadGameData("en");
    const app = createApp(PriceCheckWindow, { config: priceCheckWidgetMock() });
    app.use(await init("en"));
    app.provide("wm", {
      size: ref({ width: 2560, height: 1440 }),
      active: ref(false),
      poePanelWidth: computed(() => 887),
      widgets: ref([]),
      show: () => {},
      hide: () => {},
      setFlag: () => {},
    });
    body = fakeNode("body");
    app.mount(body);
    unmount = () => app.unmount();
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Sends the text to the window as the paste field does, and returns the text it draws. */
  async function drawn(clipboard: string): Promise<string> {
    Host.selfDispatch({
      name: "MAIN->CLIENT::item-text",
      payload: {
        clipboard,
        position: { x: 0, y: 0 },
        focusOverlay: true,
        target: "price-check",
      },
    });
    await nextTick();
    const pre = descendants(body).find(({ tag }) => tag === "pre");
    return present(pre)
      .children.map(({ text }) => text)
      .join("");
  }

  it("shows a text of 2,000 characters whole", async () => {
    const text = "Patch notes\n".padEnd(2_000, "x");

    expect(await drawn(text)).toBe(text);
  });

  it("shows the first 2,000 characters of a longer text", async () => {
    const text = "Patch notes\n".padEnd(2_001, "x");

    expect(await drawn(text)).toBe(`${text.slice(0, 2_000)}…`);
  });
});
