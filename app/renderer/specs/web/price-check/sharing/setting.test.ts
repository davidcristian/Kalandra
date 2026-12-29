import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupFetchMock, setupTests } from "@specs/vitest.setup";
import { SIGNED_OUT } from "@ipc/account";
import type { PriceSharing } from "@ipc/price-sharing";
import { Host } from "@/web/background/IPC";
import { init } from "@/web/i18n";
import example from "@/web/price-check/sharing/example.json";
import SharingSetting from "@/web/price-check/sharing/SharingSetting.vue";
import { settle } from "../../held-requests";
import { FakePriceSharing } from "./fake-price-sharing";
import { signIn } from "./fake-trade-site";

type Setting = ComponentPublicInstance & {
  toggle(): Promise<void>;
  toggleExample(): Promise<void>;
};

const NOTE =
  "Takes no action in the game or on your Path of Exile account, and makes no extra searches.";
let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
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

/** Returns the text of the setting and the number of its disabled buttons, after `use` changed it. */
async function render(
  changes: Partial<PriceSharing> = {},
  use = async (setting: Setting) => {
    await Promise.resolve(setting);
  },
) {
  const main = new FakePriceSharing();
  main.state = { ...main.state, ...changes };
  vi.stubGlobal("window", { fetch: main.fetch });
  let setting: Setting | undefined;
  const app = createSSRApp(SharingSetting);
  app.use(plugin).mixin({
    async serverPrefetch(this: ComponentPublicInstance) {
      if (!("toggleExample" in this)) return;
      setting = this as Setting;
      await settle();
      await use(setting);
    },
  });
  const html = await renderToString(app);
  present(setting);
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return { html, text, disabled: html.match(/ disabled/g)?.length ?? 0 };
}

it("is grayed out without a sign-in, and still shows an example", async () => {
  const { html, text, disabled } = await render();
  expect(text).toBe(
    `Share price checks to improve estimates ${NOTE} Show example`,
  );
  expect(disabled).toBe(1);
  expect(html).toContain("opacity-50");
  const shown = await render({}, async (setting) => {
    await setting.toggleExample();
  });
  expect(shown.text).toContain("Hide example");
  expect(JSON.parse(shown.text.slice(shown.text.indexOf("{")))).toEqual(
    example,
  );
});

it("shows the website's text with its two buttons before it shares anything", async () => {
  signIn(Host, false);
  const { html, text, disabled } = await render({}, async (setting) => {
    await setting.toggle();
  });
  expect(text).toBe(
    `Share price checks to improve estimates ${NOTE} I agree that Kalandra stores them. Share Cancel Privacy policy Show example`,
  );
  expect(html).toContain('href="https://site.example/privacy"');
  expect(disabled).toBe(0);
  expect(html).not.toContain("opacity-50");
  expect(html).toContain("fa-square");
});

it("shows how many are stored, with a button that deletes them", async () => {
  signIn();
  const { html, text } = await render({ isOn: true, stored: 3 });
  expect(text).toContain("Stored price checks: 3 Delete them");
  expect(html).toContain("fa-check-square");
});

it("says why the user cannot share", async () => {
  signIn(Host, false);
  const { text, disabled } = await render({ blocked: "closed" });
  expect(text).toContain("Kalandra takes no price checks at the moment.");
  expect(disabled).toBe(1);
});
