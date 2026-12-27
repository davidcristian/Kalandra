import { afterEach, describe, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp, shallowRef } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import { settingsDraft } from "@/web/settings/draft";
import type { SettingsPage } from "@/web/settings/menu";
import SettingsWindow from "@/web/settings/SettingsWindow.vue";
import { hotkeyConfig } from "../hotkey-config";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

const SCREEN = {
  size: shallowRef({ width: 1920, height: 1080 }),
  active: shallowRef(true),
};

type Window = ComponentPublicInstance & {
  menuItems: Array<{ name?: string; isSelected?: boolean }>;
  openPage: (page: SettingsPage) => void;
};

afterEach(() => {
  settingsDraft.close(AppConfig());
  vi.unstubAllGlobals();
});

describe("the Settings window", () => {
  it.each([
    { disabled: true, unmoving: 2 },
    { disabled: false, unmoving: 0 },
  ])(
    "stops the slide of $unmoving parts with the setting that disables it: $disabled",
    async ({ disabled, unmoving }) => {
      setupTests();
      AppConfig().disableSettingsAnimation = disabled;
      vi.stubGlobal("document", { documentElement: { lang: "" } });
      const app = createSSRApp(SettingsWindow, {
        config: { wmId: 9, wmType: "settings", wmWants: "show", wmFlags: [] },
      }).use(await init("en"));
      app.provide("wm", { widgets: shallowRef([]), ...SCREEN });

      const html = await renderToString(app);

      expect(html.match(/animation:\s*none/g) ?? []).toHaveLength(unmoving);
    },
  );

  it.each([true, false])(
    "hides Save and Cancel, which keep their space, with the automatic saving: %s",
    async (autoSaveSettings) => {
      setupTests();
      const config = { ...hotkeyConfig(), autoSaveSettings };
      vi.stubGlobal("document", { documentElement: { lang: "" } });
      settingsDraft.open(config);
      const app = createSSRApp(SettingsWindow, {
        config: { wmId: 9, wmType: "settings", wmWants: "show", wmFlags: [] },
      }).use(await init("en"));
      app.provide("wm", { widgets: shallowRef(config.widgets), ...SCREEN });

      const html = await renderToString(app);

      const [, bar] = /class="([^"]*)"><button[^>]*> *Save *</.exec(html) ?? [];
      expect(present(bar).includes("_saving_")).toBe(autoSaveSettings);
      expect(html).toMatch(/> *Cancel *</);
    },
  );

  it("opens the page that a button of another page names, with it selected in the menu", async () => {
    setupTests();
    const config = hotkeyConfig();
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    settingsDraft.open(config);
    const app = createSSRApp(SettingsWindow, {
      config: { wmId: 9, wmType: "settings", wmWants: "show", wmFlags: [] },
    }).use(await init("en"));
    app.provide("wm", { widgets: shallowRef(config.widgets), ...SCREEN });
    let settings: Window | undefined;
    app.mixin({
      created(this: ComponentPublicInstance) {
        if ("openPage" in this) settings = this as Window;
      },
    });
    await renderToString(app);
    const { menuItems, openPage } = present(settings);
    const selected = () =>
      present(settings)
        .menuItems.filter((item) => item.isSelected)
        .map(({ name }) => name);
    expect(menuItems.length).toBeGreaterThan(4);
    expect(selected()).not.toEqual(["Price check"]);

    openPage("price-check");

    expect(selected()).toEqual(["Price check"]);
  });
});
