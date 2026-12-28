import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { type BrowserLinkState, NO_LINK } from "@ipc/browser-link";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import BrowserLinkSetting from "@/web/price-check/BrowserLinkSetting.vue";

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Returns the text of the setting, without its HTML. */
async function render(browserLink: boolean, state: BrowserLinkState) {
  setupTests({ widgets: [priceCheckWidgetMock({ browserLink })] });
  Host.browserLink.value = state;
  const app = createSSRApp(BrowserLinkSetting, { config: AppConfig() });
  const html = await renderToString(app.use(plugin));
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&#39;", "'")
    .replace(/\s+/g, " ")
    .trim();
  return { html, text };
}

const LABEL = "Use my browser's sign-in to the trade site";

it.each([
  [false, null, "Browser extension not connected. Get it"],
  [true, null, "Connected."],
  [true, true, "Connected and signed in."],
  [true, false, "Connected, but not signed in to pathofexile.com. Sign in"],
])(
  "says when a browser is connected (%s) and signed in (%s)",
  async (isConnected, isSignedIn, expected) => {
    const { html, text } = await render(true, { isConnected, isSignedIn });
    expect(text).toBe(`${LABEL} ${expected}`);
    expect(html).toContain("fa-check-square");
  },
);

it("links the site whose sign-in the searches use, and the page about the extension", async () => {
  const { html } = await render(true, { isConnected: true, isSignedIn: false });
  expect(html).toContain('href="https://www.pathofexile.com/login"');
  expect((await render(true, NO_LINK)).html).toContain("/browser-extension");
});

it("says nothing about the browser while it is off", async () => {
  const state = { isConnected: true, isSignedIn: true };
  const { html, text } = await render(false, state);
  expect(text).toBe(LABEL);
  expect(html).toContain("fa-square");
});
