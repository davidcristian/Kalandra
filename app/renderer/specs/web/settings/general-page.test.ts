import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import { Host } from "@/web/background/IPC";
import { libraryDefaultWithModOptions } from "@/web/library/saved-mod-options";
import type { WidgetMenu } from "@/web/overlay/widgets";
import { settingsDraft } from "@/web/settings/draft";
import General from "@/web/settings/general.vue";

type Page = ComponentPublicInstance & {
  showOpenWidgets: boolean;
  logItems: boolean;
};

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

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Renders the page with the output folder of the Library widget, and returns its HTML and its component. */
async function renderPage(libraryOutputPath: string | null = null) {
  const library = {
    ...libraryDefaultWithModOptions(),
    wmId: 2,
    libraryOutputPath,
  };
  setupTests({ widgets: [{ ...menu }, library] });
  let page: Page | undefined;
  const app = createSSRApp(General, { config: AppConfig() }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("showOpenWidgets" in this) page = this as Page;
    },
  });
  const html = await renderToString(app);
  return { html, page: present(page) };
}

it("has the settings of the game together, and changes whether the main button bar has buttons for open widgets", async () => {
  const { html, page } = await renderPage();

  expect(html).toContain("Keep active widget buttons visible");
  const labels = [
    "PoE window title",
    "Kalandra restart required",
    "PoE log file",
    "Allow reading of Client.txt",
    "Background when the Overlay is clickable",
  ];
  const places = labels.map((label) => html.indexOf(label));
  expect(places).not.toContain(-1);
  expect(places).toEqual(places.toSorted((a, b) => a - b));
  expect(page.showOpenWidgets).toBe(false);
  page.showOpenWidgets = true;
  expect(AppConfig().widgets).toMatchObject([{ alwaysShow: true }, {}]);
});

it("shows a theme and a font at once, and puts the old ones back without Save", async () => {
  await renderPage();
  const live = AppConfig();
  settingsDraft.open(live);
  const config = present(settingsDraft.copy.value);
  let page: Page | undefined;
  const app = createSSRApp(General, { config }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("showOpenWidgets" in this) page = this as Page;
    },
  });
  const html = await renderToString(app);

  expect(html).toContain("Color theme");
  expect(html).toContain("Midnight");
  expect(html).toContain("Exo 2");
  Object.assign(present(page), { theme: "midnight", fontFamily: "exo2" });
  const chosen = { theme: "midnight", fontFamily: "exo2" };
  expect(config).toMatchObject(chosen);
  expect(live).toMatchObject(chosen);

  settingsDraft.close(live);
  expect(live).toMatchObject({ theme: "slate", fontFamily: "fontin" });
});

it.each([
  [null, "/home/a/csv-data"],
  ["D:/Crafting", "D:/Crafting"],
])(
  "changes the logging of items, and names its folder with the output folder %s",
  async (outputFolder, shown) => {
    Host.csvFolder.value = "/home/a/csv-data";
    const { html, page } = await renderPage(outputFolder);

    expect(html).toMatch(
      new RegExp(
        `Enable the Library widget \\(logs items to a CSV file\\)[^]*Saved to ${shown} while`,
      ),
    );
    expect(html).not.toContain("experimental");
    page.logItems = true;
    expect(AppConfig().logItems).toBe(true);
  },
);
