import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { computed, createSSRApp, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { init } from "@/web/i18n";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

vi.mock("@/web/background/IPC", async (importMock) => {
  const mock = await importMock<typeof import("@/web/background/IPC")>();
  return { ...mock, MainProcess: mock.Host };
});

describe("PriceCheckWindow.vue", () => {
  beforeAll(async () => {
    setupTests();
    await loadGameData("en");
  });

  beforeEach(() => {
    setupTests({ fontSize: 16 });
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("window", { screenX: 0, screenY: 0, devicePixelRatio: 1 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    [2560, 1440, 887.4],
    [5120, 2160, 1331.1],
    [853, 682.7, 393],
  ])(
    "leaves the space for the game's panel that fits in a %d x %d overlay",
    async (width, height, gap) => {
      const plugin = await init("en");
      const { default: PriceCheckWindow } = await import(
        "@/web/price-check/PriceCheckWindow.vue"
      );
      const app = createSSRApp(PriceCheckWindow, {
        config: priceCheckWidgetMock(),
      });
      app.use(plugin);
      app.provide("wm", {
        size: ref({ width, height }),
        active: ref(false),
        poePanelWidth: computed(() => (height * 986) / 1600),
      });

      const html = await renderToString(app);

      const [, space] = /style="width:([\d.]+)px/.exec(html) ?? [];
      expect(Number(space)).toBeCloseTo(gap, 1);
    },
  );
});
