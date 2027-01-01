import { gunzipSync } from "node:zlib";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp, descendants, fakeNode } from "@specs/fake-page";
import { createTestCreateOptions } from "@specs/helper";
import { RareDagger } from "@specs/Parser/items";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { init } from "@/web/i18n";
import { createPresets } from "@/web/price-check/filters/create-presets";
import TradeListing from "@/web/price-check/trade/TradeListing.vue";
import { answerTradeRequests } from "./fake-trade-api";

const TOO_COMPLEX =
  "Query is too complex. Please reduce the amount of filters used. Logging in will increase this limit.";

describe("the error box of an item search", () => {
  /** The pages that opened, each with the browser it opened in. */
  let opened: Array<{ browser: "built-in" | "default"; url: string }>;

  beforeAll(async () => {
    setupTests();
    await loadGameData("en");
  });

  beforeEach(() => {
    opened = [];
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("window", {
      open: (url: string) => {
        opened.push({ browser: "default", url });
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Sends a search that the trade site refuses with `message`, and returns the buttons of the box by their text. */
  async function failedSearch(message: string, builtinBrowser = false) {
    setupTests({ widgets: [priceCheckWidgetMock({ builtinBrowser })] });
    answerTradeRequests({ error: { code: 2, message } });
    const item = parseClipboard(RareDagger.rawText)._unsafeUnwrap();
    const { filters, stats } = createPresets(item, createTestCreateOptions())
      .presets[0];
    const body = fakeNode("body");
    const app = createApp(TradeListing, { filters, stats, item });
    app.use(await init("en"));
    app.provide("builtin-browser", (url: string) => {
      opened.push({ browser: "built-in", url });
    });
    const listing = app.mount(body) as InstanceType<typeof TradeListing>;
    listing.execSearch();
    const buttons = () =>
      new Map(
        descendants(body)
          .filter(({ tag }) => tag === "button")
          .map((button) => [
            descendants(button)
              .map(({ text }) => text)
              .join("")
              .trim(),
            button,
          ]),
      );
    await vi.waitFor(() => {
      expect(buttons().has("Retry")).toBe(true);
    });
    return buttons();
  }

  function click(
    buttons: Awaited<ReturnType<typeof failedSearch>>,
    name: string,
  ) {
    (present(buttons.get(name)).props.onClick as () => void)();
  }

  it.each([false, true])(
    "opens a search that is too complex in either browser with Enable builtin browser %s",
    async (builtinBrowser) => {
      const buttons = await failedSearch(TOO_COMPLEX, builtinBrowser);
      expect([...buttons.keys()]).toEqual(["Retry", "Browser", "Trade"]);

      click(buttons, "Trade");
      await vi.waitFor(() => {
        expect(opened).toHaveLength(1);
      });
      const [{ browser, url }] = opened;
      expect(browser).toBe("default");
      const [, site, query] = present(
        /^(https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Standard)\/([\w-]+)$/.exec(
          url,
        ),
      );
      expect(site).toBeDefined();
      expect(
        JSON.parse(gunzipSync(Buffer.from(query, "base64url")).toString()),
      ).toHaveProperty(
        "filters.type_filters.filters.category.option",
        "weapon.dagger",
      );

      click(buttons, "Browser");
      await vi.waitFor(() => {
        expect(opened).toHaveLength(2);
      });
      expect(opened[1].browser).toBe("built-in");
      expect(opened[1].url).toContain("https://www.pathofexile.com/trade2/");
    },
  );

  it("offers only the built-in browser after another error", async () => {
    const buttons = await failedSearch("Internal error");

    expect([...buttons.keys()]).toEqual(["Retry", "Browser"]);
  });
});
