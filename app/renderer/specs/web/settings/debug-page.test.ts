import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { AppConfig, type Config } from "@/web/Config";
import { init } from "@/web/i18n";
import Debug from "@/web/settings/debug.vue";

type Page = ComponentPublicInstance & { newTradeSite: boolean };
const LABEL = "Search on the new trade site (experimental)";

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

async function renderPage(changes: Partial<Config>) {
  setupTests(changes);
  let page: Page | undefined;
  const app = createSSRApp(Debug, { config: AppConfig() }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("newTradeSite" in this) page = this as Page;
    },
  });
  return { html: await renderToString(app), page: present(page) };
}

it("turns the searches on the new trade site on, which are off", async () => {
  const { html, page } = await renderPage({});
  expect(html).toContain(LABEL);
  expect(page.newTradeSite).toBe(false);
  page.newTradeSite = true;
  expect(AppConfig().newTradeSite).toBe(true);
});

it("offers them only while the searches use the English trade site", async () => {
  const has = async (changes: Partial<Config>) =>
    (await renderPage(changes)).html.includes(LABEL);
  expect(await has({ language: "de" })).toBe(false);
  expect(await has({ language: "de", preferredTradeSite: "www" })).toBe(true);
});
