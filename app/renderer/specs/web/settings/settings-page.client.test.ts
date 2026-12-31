import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, type PropType } from "vue";
import { createApp, fakeNode } from "@specs/fake-page";
import { present } from "@specs/present";
import type { WidgetManager } from "@/web/overlay/interfaces";
import type { Widget } from "@/web/overlay/widgets";

type ConfigModule = typeof import("@/web/Config");
type DraftModule = typeof import("@/web/settings/draft");

const manager = vi.hoisted(() => ({
  current: undefined as WidgetManager | undefined,
  firstPage: undefined as string | undefined,
}));

// Stands in for the real window: hides itself first, edits a copy while it is shown, and drops the copy when it hides
vi.mock("@/web/settings/SettingsWindow.vue", async () => {
  const { defineComponent, h, nextTick, watch } = await import("vue");
  const { AppConfig } = await import("@/web/Config");
  const { injectWidgetManager } = await import("@/web/overlay/injections");
  const { settingsDraft } = await import("@/web/settings/draft");
  return {
    default: defineComponent({
      props: {
        config: { type: Object as PropType<Widget>, required: true },
        firstPage: String,
      },
      setup(props) {
        manager.firstPage = props.firstPage;
        manager.current = injectWidgetManager();
        void nextTick(() => {
          props.config.wmWants = "hide";
        });
        watch(
          () => props.config.wmWants,
          (wmWants) => {
            if (wmWants === "show") settingsDraft.open(AppConfig());
            else settingsDraft.close(AppConfig());
          },
        );
        return () => h("div");
      },
    }),
  };
});

// Config.ts loads every widget through the registry
vi.mock("@/web/overlay/widget-registry", () => ({
  registry: { widgets: [] },
}));

vi.mock("@/web/background/Leagues", () => ({
  useLeagues: () => ({ load: async () => {} }),
}));

const SETTINGS: Widget = {
  wmId: 1,
  wmType: "settings",
  wmTitle: "",
  wmWants: "hide",
  wmZorder: "exclusive",
  wmFlags: [],
};

class FakeWindow extends EventTarget {
  location = { hash: "#settings" };
  innerWidth = 800;
  innerHeight = 648;
  closed = 0;
  close() {
    this.closed++;
  }
}

describe("SettingsPage.vue", () => {
  let config: ConfigModule;
  let draft: DraftModule;
  let page: FakeWindow;
  let unmount: () => void;

  beforeEach(async () => {
    page = new FakeWindow();
    await open();
  });

  async function open() {
    vi.stubGlobal("window", page);
    vi.stubGlobal("document", { documentElement: { lang: "", style: {} } });
    config = await vi.importActual<ConfigModule>("@/web/Config");
    vi.doMock("@/web/Config", () => config);
    config.updateConfig({ ...config.defaultConfig(), widgets: [SETTINGS] });
    draft = await import("@/web/settings/draft");
    const { default: settingsPage } = await import(
      "@/web/settings/SettingsPage.vue"
    );
    const app = createApp(settingsPage);
    app.mount(fakeNode("body"));
    unmount = () => app.unmount();
    await nextTick();
    await nextTick();
    await nextTick();
  }

  afterEach(() => {
    unmount();
    draft.settingsDraft.close(config.AppConfig());
    vi.unstubAllGlobals();
  });

  const settings = () => present(config.AppConfig<Widget>("settings"));

  /** Loads a config as a save of the overlay sends it, with the settings hidden and this font size. */
  async function saveOfOverlay(fontSize: number) {
    config.updateConfig({
      ...config.AppConfig(),
      fontSize,
      widgets: [SETTINGS],
    });
    await nextTick();
  }

  it("shows the settings, and closes its window when they hide", async () => {
    expect(settings().wmWants).toBe("show");
    expect(draft.settingsDraft.copy.value).not.toBeNull();
    expect(page.closed).toBe(0);

    present(manager.current).hide(settings().wmId);
    await nextTick();
    await nextTick();

    expect(settings().wmWants).toBe("hide");
    expect(page.closed).toBe(1);
  });

  it.each([
    [true, 20],
    [false, 16],
  ])(
    "stays open when the overlay saves, and with the automatic saving %s edits font size %i",
    async (autoSaveSettings, edited) => {
      present(draft.settingsDraft.copy.value).autoSaveSettings =
        autoSaveSettings;

      await saveOfOverlay(20);

      expect(settings().wmWants).toBe("show");
      expect(draft.settingsDraft.copy.value?.fontSize).toBe(edited);
      expect(page.closed).toBe(0);
    },
  );

  it.each(["blur", "beforeunload"])(
    "is not active after %s, so that the last change is saved",
    (event) => {
      const { active } = present(manager.current);
      expect(active.value).toBe(true);
      page.dispatchEvent(new Event(event));
      expect(active.value).toBe(false);
      page.dispatchEvent(new Event("focus"));
      expect(active.value).toBe(true);
    },
  );

  it("starts at the guided setup when its address says so", async () => {
    expect(manager.firstPage).toBe("hotkeys");
    unmount();
    page.location.hash = "#setup";
    await open();
    expect(manager.firstPage).toBe("setup");
  });

  it("has the size of its window", () => {
    page.innerWidth = 1000;
    page.dispatchEvent(new Event("resize"));
    expect(present(manager.current).size.value).toEqual({
      width: 1000,
      height: 648,
    });
  });
});
