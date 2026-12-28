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
    const state = { ...NO_LINK, isConnected, isSignedIn };
    const { html, text } = await render(true, state);
    expect(text).toBe(`${LABEL} ${expected}`);
    expect(html).toContain("fa-check-square");
  },
);

it("links the site whose sign-in the searches use, and the page about the extension", async () => {
  const signedOut = { ...NO_LINK, isConnected: true, isSignedIn: false };
  const { html } = await render(true, signedOut);
  expect(html).toContain('href="https://www.pathofexile.com/login"');
  expect((await render(true, NO_LINK)).html).toContain("/browser-extension");
});

it.each([null, true, false])(
  "says that the app uses its own sign-in, whatever the browser's is (%s)",
  async (isSignedIn) => {
    const state = { isConnected: true, isSignedIn, isAppSignedIn: true };
    const { text } = await render(true, state);
    expect(text).toBe(`${LABEL} Connected, but Kalandra uses its own sign-in.`);
  },
);

it("says nothing about the browser while it is off", async () => {
  const state = { ...NO_LINK, isConnected: true, isSignedIn: true };
  const { html, text } = await render(false, state);
  expect(text).toBe(LABEL);
  expect(html).toContain("fa-square");
});
