import { beforeEach, expect, it, vi } from "vitest";
import { Host } from "@/web/background/IPC";
import type * as ConfigModule from "@/web/Config";
import type { openSetupOnce as OpenSetup } from "@/web/setup/open-setup";

// Config.ts loads every widget through the registry
vi.mock("@/web/overlay/widget-registry", () => ({
  registry: { widgets: [] },
}));

let config: typeof ConfigModule;
let openSetupOnce: typeof OpenSetup;

beforeEach(async () => {
  vi.stubGlobal("document", { documentElement: { lang: "", style: {} } });
  config = await vi.importActual<typeof ConfigModule>("@/web/Config");
  vi.doMock("@/web/Config", () => config);
  config.updateConfig(config.defaultConfig());
  vi.mocked(Host.sendEvent).mockClear();
  Object.assign(Host, { isElectron: true });
  Host.configProblem.value = null;
  ({ openSetupOnce } = await import("@/web/setup/open-setup"));
});

const sent = () =>
  vi
    .mocked(Host.sendEvent)
    .mock.calls.map(([event]) =>
      event.name === "CLIENT->MAIN::save-config"
        ? (JSON.parse(event.payload.contents) as ConfigModule.Config).setupShown
        : event.payload,
    );

it("saves that the setup was shown, and then opens it, only once", () => {
  openSetupOnce();
  expect(sent()).toEqual([true, { action: "open-setup" }]);
  openSetupOnce();
  expect(sent()).toHaveLength(2);
});

it("opens nothing from a page in a browser, and leaves it for the overlay", () => {
  Object.assign(Host, { isElectron: false });
  openSetupOnce();
  expect(sent()).toEqual([]);
  expect(config.AppConfig().setupShown).toBe(false);
});

it("waits for a start that can read config.json, and saves nothing until then", () => {
  Host.configProblem.value = {
    reason: "unreadable",
    file: "config.json",
    message: "EBUSY",
  };
  openSetupOnce();
  expect(sent()).toEqual([]);
  expect(config.AppConfig().setupShown).toBe(false);

  Host.configProblem.value = null;
  openSetupOnce();
  expect(sent()).toContainEqual({ action: "open-setup" });
});

it("opens after main moved a file that is no config aside", () => {
  Host.configProblem.value = {
    reason: "no-config",
    file: "config.json",
    backup: "config-broken.json",
  };
  openSetupOnce();
  expect(sent()).toContainEqual({ action: "open-setup" });
});
