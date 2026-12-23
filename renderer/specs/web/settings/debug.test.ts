import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import Debug from "@/web/settings/debug.vue";

type Page = ComponentPublicInstance & { alternativePricing: boolean };

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("the Debug page", () => {
  it("has the alternative price checking above the key presses, and changes only its setting", async () => {
    const config = { ...AppConfig() };
    const app = createSSRApp(Debug, { config }).use(plugin);
    let model: Page | undefined;
    app.mixin({
      created(this: ComponentPublicInstance) {
        if ("alternativePricing" in this) model = this as Page;
      },
    });
    const html = await renderToString(app);
    const first = html.indexOf(
      "Use alternative Stash / Expedition price checking",
    );
    expect(first).toBeGreaterThan(-1);
    expect(html.indexOf("Record all key presses")).toBeGreaterThan(first);

    present(model).alternativePricing = true;
    expect(config).toEqual({ ...AppConfig(), alternativePricing: true });
  });
});
