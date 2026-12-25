import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import type { WidgetMenu } from "@/web/overlay/widgets";
import General from "@/web/settings/general.vue";

type Page = ComponentPublicInstance & { showOpenWidgets: boolean };

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

it("changes whether the main button bar has buttons for open widgets", async () => {
  const menu: WidgetMenu = {
    wmId: 1,
    wmType: "menu",
    wmTitle: "",
    wmWants: "show",
    wmZorder: 1,
    wmFlags: [],
    anchor: { pos: "tl", x: 5, y: 5 },
    alwaysShow: false,
  };
  setupTests({ widgets: [menu] });
  let page: Page | undefined;
  const app = createSSRApp(General, { config: AppConfig() }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("showOpenWidgets" in this) page = this as Page;
    },
  });
  const html = await renderToString(app);

  expect(html).toContain("Keep active widget buttons visible");
  expect(present(page).showOpenWidgets).toBe(false);
  present(page).showOpenWidgets = true;
  expect(AppConfig().widgets).toMatchObject([{ alwaysShow: true }]);
});
