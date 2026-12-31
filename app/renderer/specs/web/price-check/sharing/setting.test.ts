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
  toggleExample(): Promise<void>;
  toggle(): Promise<void>;
};

const TOP =
  "Share price checks to improve estimates Takes no action in the game or on your Path of Exile account, and makes no extra searches.";
let plugin: Awaited<ReturnType<typeof init>>;
let main: FakePriceSharing;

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

/** Returns the setting once main has answered and `use` changed it, its text and the number of its disabled parts. */
async function render(
  changes: Partial<PriceSharing> = {},
  use = async (setting: Setting) => {
    await Promise.resolve(setting);
  },
) {
  main = new FakePriceSharing();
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

it("is a grayed out checkbox with its text without a sign-in", async () => {
  const { html, text, disabled } = await render();
  expect(text).toMatch(
    new RegExp(
      `^${TOP} Share the market data .* You can stop at any time\\. Show example$`,
    ),
  );
  expect(disabled).toBe(1);
  expect(html).toContain("opacity-50");
});

it("shows and hides the example, also without a sign-in", async () => {
  const shown = await render({}, async (setting) => {
    await setting.toggleExample();
  });
  expect(shown.text).toContain("Hide example");
  expect(JSON.parse(shown.text.slice(shown.text.indexOf("{")))).toEqual(
    example,
  );
  const hidden = await render({}, async (setting) => {
    await setting.toggleExample();
    await setting.toggleExample();
  });
  expect(hidden.text).toMatch(/Show example$/);
});

it("is a checkbox with the website's text and the privacy policy", async () => {
  signIn(Host, false);
  const { html, text, disabled } = await render();
  expect(text).toBe(
    `${TOP} I agree that Kalandra stores them. Privacy policy Show example`,
  );
  expect(html).toContain('href="https://site.example/privacy"');
  expect(html.match(/<button/g)).toHaveLength(2);
  expect(disabled).toBe(0);
  expect(html).not.toContain("opacity-50");
  expect(html).toContain("fa-square");
});

it("is ticked while the account shares, with the same text", async () => {
  signIn();
  const { html, text } = await render({ isOn: true });
  expect(html).toContain("fa-check-square");
  expect(text).toBe(
    `${TOP} I agree that Kalandra stores them. Privacy policy Show example`,
  );
});

it("says why the user cannot share, with a grayed out checkbox", async () => {
  signIn(Host, false);
  const { html, text, disabled } = await render({ blocked: "closed" });
  expect(text).toContain("Kalandra takes no price checks at the moment.");
  expect(disabled).toBe(1);
  expect(html).toMatch(/<button[^>]*opacity-50/);
});

it("says when the website did not accept the tick", async () => {
  signIn(Host, false);
  const { text } = await render({}, async (setting) => {
    main.refusal = 429;
    await setting.toggle();
  });
  expect(text).toContain(
    "Kalandra's website did not accept this. Try again later.",
  );
});
