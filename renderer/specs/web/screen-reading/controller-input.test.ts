import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/web/i18n";
import ControllerInput from "@/web/screen-reading/ControllerInput.vue";

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("ControllerInput", () => {
  it.each([
    [[], "not set", 1],
    [[10, 11], "L3 + R3", 2],
    [[0, 17, 20], "Cross / A + Touchpad + Button 20", 2],
  ])("names the buttons %o as %s", async (modelValue, text, buttons) => {
    const html = await renderToString(
      createSSRApp(ControllerInput, { modelValue }).use(plugin),
    );

    expect(html).toContain(text);
    expect(html.match(/<button/g)).toHaveLength(buttons);
  });
});
