import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import type { PadState } from "@ipc/hotkeys";
import type { IpcEvent } from "@ipc/types";
import { setupTests } from "@specs/vitest.setup";
import { hotkeyConfig } from "@specs/web/hotkey-config";
import type { Config } from "@/web/Config";
import type { ControllerConfig } from "@/web/controller/bindings";
import { connectControllers, moveStick } from "./fake-controller";
import { type FakePage, openPage } from "./fake-page";

let events: string[];
let page: FakePage;
let config: Config;
let hold: ReturnType<typeof connectControllers>;
let sendState: (state: { pads: PadState[] }) => void;

/** Starts the reading with these bindings, and lets it read a controller without a button down. */
async function start(
  controller: ControllerConfig,
  settings: Partial<Config> = {},
) {
  config = reactive({ ...hotkeyConfig(), controller, ...settings });
  setupTests(config);
  const { Host } = await import("@/web/background/IPC");
  Object.defineProperty(Host, "isElectron", {
    value: true,
    configurable: true,
  });
  const note = (event: IpcEvent) => {
    events.push(
      event.name === "OVERLAY->MAIN::controller-press"
        ? `press ${event.payload.buttons.join("+")}`
        : event.name,
    );
  };
  vi.mocked(Host.sendEvent).mockImplementation(note);
  Host.selfDispatch = vi.fn(note);
  vi.mocked(Host.onEvent).mockImplementation((name, listener) => {
    if (name === "MAIN->OVERLAY::controller-state") {
      sendState = listener as typeof sendState;
    }
    return new AbortController();
  });
  const { startControllerActions } = await import(
    "@/web/controller/controller-actions"
  );
  startControllerActions();
  hold = connectControllers(1);
  await vi.advanceTimersByTimeAsync(100);
}

/** Holds the buttons for a moment, and returns what the page sent since the last call. */
async function reading(...buttons: number[]) {
  hold(buttons);
  await vi.advanceTimersByTimeAsync(100);
  return events.splice(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  events = [];
  page = openPage();
  page.isFocused = false;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("startControllerActions", () => {
  it("tells main of each press of a bound button once, and of no other", async () => {
    await start({
      enabled: true,
      bindings: { "read-screen": [], "overlay": [10], "item-check": [4, 5] },
    });

    expect(await reading(3)).toEqual([]);
    expect(await reading(10)).toEqual(["press 10"]);
    expect(await reading()).toEqual([]);
    expect(await reading(4, 5)).toEqual(["press 4+5"]);
  });

  it("tells main once of a press that main reads for the page and the page then reads too", async () => {
    await start({ enabled: true, bindings: { overlay: [10, 11] } });
    const readByMain = (...buttons: number[]) => {
      sendState({ pads: [{ buttons, isStickMoved: false }] });
    };

    readByMain(10, 11);
    expect(await reading()).toEqual(["press 10+11"]);
    expect(await reading(10, 11)).toEqual([]);
    readByMain();
    expect(await reading(10, 11)).toEqual([]);
    expect(await reading()).toEqual([]);
  });

  it("closes the prices with the button of the hotkey while the controller uses them", async () => {
    await start(
      { enabled: true, bindings: { "read-screen": [10], "overlay": [11] } },
      { ritualPrices: true },
    );
    const { pricesUse } = await import("@/web/controller/prices-use");
    pricesUse.value = {
      back: () => {},
      close: () => {
        events.push("close");
      },
    };
    expect(await reading(10)).toEqual(["close"]);
    await reading();
    expect(await reading(11)).toEqual(["press 11"]);
  });

  it("reads nothing while the setting is off, and follows a change of it", async () => {
    await start({ enabled: false, bindings: { overlay: [10] } });
    expect(await reading(10)).toEqual([]);
    await reading();

    config.controller.enabled = true;
    await nextTick();
    await reading();
    expect(await reading(10)).toEqual(["press 10"]);
    await reading();

    config.controller.bindings.overlay = [11];
    await nextTick();
    await reading();
    expect(await reading(10)).toEqual([]);
    expect(await reading(11)).toEqual(["press 11"]);
  });

  it("starts no action with the buttons that a field of the settings waits for", async () => {
    await start({ enabled: true, bindings: { overlay: [10] } });
    const { recordPress } = await import("@/web/controller/buttons");
    recordPress(() => {});

    expect(await reading(10)).toEqual([]);
    expect(await reading()).toEqual([]);
    expect(await reading(10)).toEqual(["press 10"]);
  });
});

describe("a price check that closes when the player moves on", () => {
  const HIDE = "MAIN->OVERLAY::hide-exclusive-widget";
  const bindings = { "price-check": [10], "price-check-locked": [11] };

  it("closes at the next button, and stays while its own button is held and released", async () => {
    await start({ enabled: true, bindings });
    expect(await reading(10)).toEqual(["press 10"]);
    expect(await reading(10)).toEqual([]);
    expect(await reading()).toEqual([]);

    expect(await reading(15)).toEqual([HIDE]);
    expect(await reading()).toEqual([]);
    expect(await reading(15)).toEqual([]);
  });

  it("closes when a stick moves", async () => {
    await start({ enabled: true, bindings });
    await reading(10);
    await reading();
    moveStick(1);

    expect(await reading()).toEqual([HIDE]);
  });

  it("opens the next item with the same button", async () => {
    await start({ enabled: true, bindings });
    await reading(10);
    await reading();

    expect(await reading(10)).toEqual([HIDE, "press 10"]);
    await reading();
    expect(await reading(15)).toEqual([HIDE]);
  });

  it("stays for the buttons that switch to the overlay, and for each button after", async () => {
    const buttons = { ...bindings, overlay: [4, 5] };
    await start({ enabled: true, bindings: buttons });
    await reading(10);
    await reading();

    expect(await reading(4)).toEqual([]);
    expect(await reading(4, 5)).toEqual(["press 4+5"]);
    page.isFocused = true;
    await reading();
    expect(await reading(15)).toEqual([]);
    page.isFocused = false;
    await reading();
    expect(await reading(15)).toEqual([]);
  });

  it("does not close the one that stays open", async () => {
    await start({ enabled: true, bindings });
    expect(await reading(11)).toEqual(["press 11"]);
    await reading();

    expect(await reading(15)).toEqual([]);
  });
});
