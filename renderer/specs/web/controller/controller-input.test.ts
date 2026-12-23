import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { setupTests } from "@specs/vitest.setup";
import { hotkeyConfig } from "@specs/web/hotkey-config";
import BindingInput from "@/web/controller/BindingInput.vue";
import { init } from "@/web/i18n";
import { settingsDraft } from "@/web/settings/draft";
import ControllerInput from "@/web/controller/ControllerInput.vue";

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
    [[], "Not Set", 1],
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

describe("BindingInput", () => {
  it("shows the controller field only while the setting is on", async () => {
    const config = hotkeyConfig();
    const render = async (enabled: boolean) => {
      settingsDraft.open({
        ...config,
        controller: { enabled, bindings: {} },
      });
      const app = createSSRApp(BindingInput, { modelValue: [10] });
      const html = await renderToString(app.use(plugin));
      settingsDraft.close(config);
      return html;
    };

    expect(await render(true)).toContain("L3");
    expect(await render(false)).not.toContain("L3");
  });
});
