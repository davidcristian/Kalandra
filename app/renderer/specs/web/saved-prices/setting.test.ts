import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import {
  priceCheckWidgetMock,
  setupFetchMock,
  setupTests,
} from "@specs/vitest.setup";
import { SIGNED_OUT } from "@ipc/account";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import { priceCheckConfig } from "@/web/price-check/price-check-config";
import { priceCheckDefault } from "@/web/price-check/default-settings";
import SavedPricesSetting from "@/web/saved-prices/SavedPricesSetting.vue";

type Setting = ComponentPublicInstance & {
  savedPrices: boolean;
  hours: number;
};

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupFetchMock();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});
afterEach(() => {
  Host.account.value = SIGNED_OUT;
});
afterAll(() => {
  vi.unstubAllGlobals();
});

async function render() {
  setupTests({ widgets: [priceCheckWidgetMock(priceCheckDefault())] });
  let setting: Setting | undefined;
  const app = createSSRApp(SavedPricesSetting, { config: AppConfig() });
  app.use(plugin).mixin({
    created(this: ComponentPublicInstance) {
      if ("savedPrices" in this) setting = this as Setting;
    },
  });
  return { html: await renderToString(app), setting: present(setting) };
}

it("is off, and says what it leaves out and does not agree to", async () => {
  Host.account.value = { status: "signed-in", account: null };
  const { html, setting } = await render();
  expect(html).toContain(
    "Cache the Appraiser Overlay&#39;s estimated values for my items",
  );
  expect(html).toContain(
    "This intentionally does not apply to the price check hotkeys from the Hotkeys page. Turning this on does not agree to sharing price checks.",
  );
  expect(html).not.toContain("disabled");
  expect([setting.savedPrices, setting.hours]).toEqual([false, 6]);
  setting.savedPrices = true;
  setting.hours = 1000;
  expect(priceCheckConfig()).toMatchObject({
    savedPrices: true,
    savedPriceHours: 168,
  });
});

it("cannot be changed without a sign-in", async () => {
  const { html } = await render();
  expect(html.match(/ disabled/g)).toHaveLength(2);
  expect(html).toContain("opacity-50");
});
