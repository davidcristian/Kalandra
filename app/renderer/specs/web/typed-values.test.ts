import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Component,
  type ComponentPublicInstance,
  createSSRApp,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import {
  defaultConfigMock,
  setupFetchMock,
  setupTests,
} from "@specs/vitest.setup";
import { AppConfig, type Config } from "@/web/Config";
import { init } from "@/web/i18n";
import { libraryDefaultWithModOptions } from "@/web/library/saved-mod-options";
import Library from "@/web/library/settings-library.vue";
import type { LibraryWidget } from "@/web/library/widget";
import General from "@/web/settings/general.vue";
import { requireWidget } from "@/web/settings/utils";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

const actual =
  await vi.importActual<typeof import("@/web/Config")>("@/web/Config");

const PATH = "D:\\Path of Exile 2\\logs\\Client.txt";

beforeEach(() => {
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "", style: {} } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const folderOf = (config: Config) =>
  requireWidget<LibraryWidget>("library", config).libraryOutputPath;

describe("a saved config", () => {
  /** Returns the config that the page uses for a saved one with these values. */
  function loaded(saved: object, folder: string | null = null): Config {
    const config = { ...actual.defaultConfig(), ...saved };
    requireWidget<LibraryWidget>("library", config).libraryOutputPath = folder;
    actual.updateConfig(config);
    return actual.AppConfig();
  }

  it("is used without the spaces around the league and the account name", () => {
    const config = loaded({
      leagueId: " My League (PL12345) ",
      accountName: "Seller 05#0005 ",
    });

    expect(config.leagueId).toBe("My League (PL12345)");
    expect(config.accountName).toBe("Seller 05#0005");
  });

  it("is used without the quotes around its paths", () => {
    const config = loaded({ clientLog: `"${PATH}"` }, '"D:\\My items"');

    expect(config.clientLog).toBe(PATH);
    expect(folderOf(config)).toBe("D:\\My items");
  });

  it("stays as it is without a league, an account name and paths", () => {
    const config = loaded({ accountName: undefined, clientLog: null });

    expect(config).not.toHaveProperty("leagueId");
    expect(config).not.toHaveProperty("accountName");
    expect(config.clientLog).toBeNull();
    expect(folderOf(config)).toBeNull();
  });
});

describe("a path typed into the settings", () => {
  beforeEach(() => {
    setupTests();
    defaultConfigMock({
      widgets: [
        { ...libraryDefaultWithModOptions(), wmId: 1 },
        {
          wmId: 2,
          wmType: "menu",
          wmTitle: "",
          wmWants: "show",
          wmZorder: 1,
          wmFlags: [],
        },
      ],
    });
  });

  type Model = ComponentPublicInstance & Record<string, unknown>;

  /** Renders a page and stores `text` through the model of its path field. */
  async function type(page: Component, field: string, text: string) {
    let model: Model | undefined;
    const app = createSSRApp(page, { config: AppConfig() });
    app.use(await init("en"));
    app.mixin({
      created(this: ComponentPublicInstance) {
        if (field in this) model = this as Model;
      },
    });
    await renderToString(app);
    present(model)[field] = text;
  }

  it.each([
    ["the client log", General, "clientLog", () => AppConfig().clientLog],
    [
      "the Library folder",
      Library,
      "outputFolder",
      () => folderOf(AppConfig()),
    ],
  ] as const)(
    "is stored without the quotes of Windows: %s",
    async (_, page, field, stored) => {
      await type(page, field, `"${PATH}"`);
      expect(stored()).toBe(PATH);

      await type(page, field, ` "${PATH}" `);
      expect(stored()).toBe(PATH);

      // The second quote is not typed yet
      await type(page, field, `"${PATH}`);
      expect(stored()).toBe(`"${PATH}`);

      await type(page, field, "");
      expect(stored()).toBe("");
    },
  );
});
