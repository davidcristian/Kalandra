/** The settings of the hotkeys that read the game window. */
export interface ScreenReadingConfig {
  /** The hotkey that reads the game window once, for the prices over it. */
  key: string | null;
  /** The hotkey that reads the open Currency Exchange once, for a currency flip. */
  flipKey: string | null;
  /** Whether the note that names the hotkey is left out when the player enters a hideout. */
  hideStashNote: boolean;
  /** Whether the note is left out when the player enters an Expedition logbook. */
  hideRemnantNote: boolean;
  /** Whether the overlay has a button that reads the game window as the hotkey does. */
  showButton: boolean;
  /** Whether that button is right of the Ritual tribute and not left of it. */
  buttonOnRight: boolean;
}

/** The settings of version 51, which `addScreenReading` adds. */
type FirstScreenReading = Omit<
  ScreenReadingConfig,
  "showButton" | "buttonOnRight" | "flipKey"
> & {
  searchKey?: string | null;
};

export function screenReadingDefault(): ScreenReadingConfig {
  return {
    key: "F6",
    flipKey: "F7",
    hideStashNote: true,
    hideRemnantNote: false,
    showButton: true,
    buttonOnRight: false,
  };
}

/** The parts of a saved config that `addScreenReading` reads and changes. */
interface SavedConfig {
  screenReading?: FirstScreenReading;
  widgets: Array<Record<string, unknown>>;
}

/**
 * Adds the settings of version 51 to a saved config, with that version's defaults. The hotkey of the stash marks moves
 * there, and a config that uses F6 for something else gets no key.
 */
export function addScreenReading(config: SavedConfig): void {
  const usesDefaultKey = JSON.stringify(config).includes('"F6"');
  const stashPrices = config.widgets.find((w) => w.wmType === "stash-prices");
  const toggleKey = stashPrices?.toggleKey;
  config.screenReading ??= {
    key:
      typeof toggleKey === "string" ? toggleKey : usesDefaultKey ? null : "F6",
    searchKey: null,
    hideStashNote: false,
    hideRemnantNote: false,
  };
  for (const widget of config.widgets) {
    if (widget.wmType === "stash-prices") {
      Reflect.deleteProperty(widget, "toggleKey");
    }
  }
}

/** Adds the setting of version 52, no controller buttons, which version 54 moves to `controller`. */
export function addControllerButtons(config: {
  screenReading: FirstScreenReading & { controllerButtons?: number[] };
}): void {
  config.screenReading.controllerButtons ??= [];
}

/** Adds the setting of version 57, the button above the experience bar, which is on. */
export function addShowButton(config: {
  screenReading: Partial<Pick<ScreenReadingConfig, "showButton">>;
}): void {
  config.screenReading.showButton ??= true;
}

/** Adds the hotkey of version 82 for a currency flip, or none to a config that uses F7 for something else. */
export function addFlipKey(config: {
  screenReading: Partial<Pick<ScreenReadingConfig, "flipKey">>;
}): void {
  const usesDefaultKey = JSON.stringify(config).includes('"F7"');
  config.screenReading.flipKey ??= usesDefaultKey ? null : "F7";
}

/** Removes the hotkey that searched every gem of the panel, and its controller buttons, from a config of version 57. */
export function removeSearchKey(config: {
  screenReading: object;
  controller: { bindings: object };
}): void {
  Reflect.deleteProperty(config.screenReading, "searchKey");
  Reflect.deleteProperty(config.controller.bindings, "search-rewards");
}
