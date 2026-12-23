/** The settings of the hotkeys that read the game window and search what it shows. */
export interface ScreenReadingConfig {
  /** The hotkey that reads the game window once. */
  key: string | null;
  /** The controller buttons that do the same when all are down, by their numbers in the Gamepad API; none by default. */
  controllerButtons: number[];
  /** The hotkey that searches every gem without a price, which only `SEARCH_ON_CLICK` uses. */
  searchKey: string | null;
  /** Whether the note that names the hotkey is left out when the player enters a hideout. */
  hideStashNote: boolean;
  /** Whether the note is left out when the player enters an Expedition logbook. */
  hideRemnantNote: boolean;
}

export function screenReadingDefault(): ScreenReadingConfig {
  return {
    key: "F6",
    controllerButtons: [],
    searchKey: null,
    hideStashNote: false,
    hideRemnantNote: false,
  };
}

/** The parts of a saved config that `addScreenReading` reads and changes. */
interface SavedConfig {
  screenReading?: Omit<ScreenReadingConfig, "controllerButtons">;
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

/** Adds the setting of version 52, no controller buttons, to a saved config. */
export function addControllerButtons(config: {
  screenReading: Partial<ScreenReadingConfig>;
}): void {
  config.screenReading.controllerButtons ??= [];
}
