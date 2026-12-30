/** The controller buttons of the hotkeys: which exist, and where the config keeps them. */

import type { ScreenReadingConfig } from "@/web/screen-reading/settings";

/** A hotkey that the config always has. Ones the user adds, such as chat commands, keep their buttons beside their key. */
export type BindingSlot =
  | "price-check"
  | "price-check-locked"
  | "overlay"
  | "item-check"
  | "open-wiki"
  | "open-poedb"
  | "open-craft-of-exile"
  | "open-filterblade"
  | "search-similar"
  | "search-same-priced"
  | "log-item"
  | "read-screen"
  | "read-exchange";

export interface ControllerConfig {
  /** Whether the buttons work, and their fields show in the settings. */
  enabled: boolean;
  /** The buttons of each hotkey that has any, by their numbers in the Gamepad API. */
  bindings: Partial<Record<BindingSlot, number[]>>;
}

/** Off, with L3 and R3 pressed together for the overlay. */
export function controllerDefault(): ControllerConfig {
  return { enabled: false, bindings: { overlay: [10, 11] } };
}

/** The parts of a saved config that `addControllerConfig` reads and changes. */
interface SavedConfig {
  controller?: ControllerConfig;
  screenReading: ScreenReadingConfig & { controllerButtons?: number[] };
}

/** Adds the settings of version 54 to a saved config: off, or on with the buttons that version 52 kept. */
export function addControllerConfig(config: SavedConfig): void {
  const { controllerButtons = [] } = config.screenReading;
  const hasButtons = controllerButtons.length > 0;
  config.controller ??= {
    enabled: hasButtons,
    bindings: hasButtons ? { "read-screen": controllerButtons } : {},
  };
  delete config.screenReading.controllerButtons;
}

/** Gives the overlay key of a saved config L3 and R3, unless it has buttons or another hotkey has these. */
export function addOverlayButtons({
  controller: { bindings },
}: {
  controller: ControllerConfig;
}): void {
  const isTaken = Object.values(bindings).some(
    (buttons) => String(buttons) === "10,11",
  );
  if (!bindings.overlay?.length && !isTaken) bindings.overlay = [10, 11];
}

/** Returns the buttons of a hotkey, and none while the setting is off. */
export function boundButtons(
  controller: ControllerConfig,
  slot: BindingSlot,
): number[] {
  return controller.enabled ? (controller.bindings[slot] ?? []) : [];
}

/** Returns a model of the buttons of a hotkey for its field in the settings. */
export function bindingModel(
  controller: () => ControllerConfig,
  slot: BindingSlot,
) {
  return {
    get value(): number[] {
      return controller().bindings[slot] ?? [];
    },
    set value(buttons: number[]) {
      controller().bindings[slot] = buttons;
    },
  };
}
