import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createSSRApp, type ComponentPublicInstance } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import type { Config } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { init, loadLang } from "@/web/i18n";
import type { ItemCheckWidget } from "@/web/item-check/widget";
import HotkeyInput from "@/web/settings/HotkeyInput.vue";
import Hotkeys from "@/web/settings/hotkeys.vue";
import { requireWidget } from "@/web/settings/utils";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { hotkeyConfig } from "../hotkey-config";

type HotkeyField = InstanceType<typeof HotkeyInput>;
type Checkbox = InstanceType<typeof UiCheckbox>;
type HotkeysPage = InstanceType<typeof Hotkeys>;

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

beforeEach(async () => {
  await loadLang("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Renders the Hotkeys page and returns it with its hotkey fields and its checkboxes. */
async function renderPage(config: Config) {
  const fields: HotkeyField[] = [];
  const checkboxes: Checkbox[] = [];
  let page: HotkeysPage | undefined;
  // Vitest's node environment compiles .vue files for server rendering, so only renderToString runs them
  const app = createSSRApp(Hotkeys, { config }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("handleKeyup" in this) fields.push(this as HotkeyField);
      if (this.$options.name === UiCheckbox.name) {
        checkboxes.push(this as Checkbox);
      }
      if (this.$options.name === Hotkeys.name && this.$.exposed) {
        page = this.$.exposed as HotkeysPage;
      }
    },
  });
  const html = await renderToString(app);
  return { html, fields, checkboxes, page };
}

/** Returns each hotkey row's label with the field that sets its key. */
async function renderRows(config: Config) {
  const { html, fields } = await renderPage(config);
  const labels = [...html.matchAll(/<label class="flex-1">([^<]*)</g)].map(
    (match) => match[1].trim(),
  );
  return fields.map((field, index) => ({ label: labels[index], field }));
}

describe("the Hotkeys page", () => {
  it("has one row that sets the item check key, named for Map check and Item info", async () => {
    const rowCount = (await renderRows(hotkeyConfig())).length;
    const setters: string[] = [];
    for (let index = 0; index < rowCount; index++) {
      const config = hotkeyConfig();
      const row = (await renderRows(config))[index];

      row.field.$emit("update:modelValue", "Alt + W");

      const itemCheck = requireWidget<ItemCheckWidget>("item-check", config);
      if (itemCheck.hotkey === "Alt + W") setters.push(row.label);
    }

    expect(setters).toEqual(["Map check / Item info"]);
  });

  it("changes Restore clipboard between the price check keys and the Overlay key", async () => {
    const config = hotkeyConfig();
    config.restoreClipboard = false;

    const { html, checkboxes } = await renderPage(config);
    present(checkboxes.at(-1)).$emit("update:modelValue", true);

    const places = [
      "Open without auto-hide",
      "Restore clipboard",
      ">Overlay",
      "Map check / Item info",
    ].map((label) => html.indexOf(label));
    expect(places).not.toContain(-1);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    expect(config.restoreClipboard).toBe(true);
  });

  it("names that row in the language the app shows", async () => {
    await loadLang("de");

    const labels = (await renderRows(hotkeyConfig())).map((row) => row.label);

    expect(labels).toContain("Kartenprüfung / Gegenstandsinformationen");
  });

  it("shows the desktop shortcuts and keyboard access controls on Wayland, and locks desktop-managed bindings", async () => {
    Host.desktopShortcutsConfig.value = false;
    Host.waylandKeyboardPermissionNeeded.value = false;
    Host.desktopShortcutBindings.value = {};
    const hidden = await renderPage(hotkeyConfig());
    expect(hidden.html).not.toContain("Configure desktop shortcuts");
    expect(hidden.html).not.toContain("Grant keyboard access");

    Host.desktopShortcutsConfig.value = true;
    Host.waylandKeyboardPermissionNeeded.value = true;
    const sent: Array<{ name: string; payload: unknown }> = [];
    const sendSpy = vi.spyOn(Host, "sendEvent").mockImplementation((event) => {
      sent.push({ name: event.name, payload: event.payload });
    });
    try {
      const draft = hotkeyConfig();
      Host.desktopShortcutBindings.value = {
        "Ctrl + D": "Ctrl+D",
        [draft.overlayKey]: "Maj+Espace",
      };
      const shown = await renderPage(draft);
      expect(shown.html).toContain("Configure desktop shortcuts");
      expect(shown.html).toContain("Grant keyboard access");
      expect(shown.html).toContain("Maj+Espace");
      expect(shown.html).toContain("Managed by your desktop shortcuts");
      expect(shown.html).toContain("readonly");

      // Typing into a desktop-managed hotkey field does not overwrite the config
      const overlayBefore = draft.overlayKey;
      const overlayField = shown.fields.find(
        (field) => field.modelValue === overlayBefore,
      );
      present(overlayField).handleKeyup({
        code: "KeyX",
        ctrlKey: true,
        shiftKey: false,
        altKey: false,
        repeat: false,
      });
      expect(draft.overlayKey).toBe(overlayBefore);

      present(shown.page).configureDesktopShortcuts();
      present(shown.page).requestKeyboardPermission();
      expect(sent.map((e) => e.name)).toEqual([
        "CLIENT->MAIN::configure-desktop-shortcuts",
        "CLIENT->MAIN::configure-desktop-shortcuts",
      ]);
      expect(sent[0].payload).toEqual({
        shortcuts: expect.arrayContaining([
          expect.objectContaining({ shortcut: draft.overlayKey }),
        ]),
      });
      expect(sent[1].payload).toEqual({ target: "keyboard" });

      // Once keyboard access is granted, the grant button turns into a status note
      Host.waylandKeyboardPermissionNeeded.value = false;
      Host.waylandConfigureShortcutsUnsupported.value = true;
      const granted = await renderPage(draft);
      expect(granted.html).not.toContain("Grant keyboard access");
      expect(granted.html).toContain("Wayland keyboard access is granted.");
      expect(granted.html).toContain("xdg-desktop-portal 1.21+");
    } finally {
      sendSpy.mockRestore();
      Host.desktopShortcutsConfig.value = false;
      Host.waylandKeyboardPermissionNeeded.value = false;
      Host.waylandConfigureShortcutsUnsupported.value = false;
      Host.desktopShortcutBindings.value = {};
    }
  });
});
