/** A page of the Settings window. `SettingsWindow.vue` maps each name to its component. */
export type SettingsPage =
  | "hotkeys"
  | "chat"
  | "general"
  | "price-check"
  | "estimated-value"
  | "maps"
  | "item-check"
  | "leveling"
  | "help"
  | "debug"
  | "about"
  | "stash-search"
  | "stopwatch"
  | "library"
  | "price-overlay"
  | "stash-prices"
  | "expedition-prices"
  | "ritual-prices";

const PRICE_CHECK: SettingsPage[] = ["price-check", "estimated-value"];

/** The page of what the prices over the game share, and the page of each. */
const PRICE_OVERLAY: SettingsPage[] = [
  "price-overlay",
  "stash-prices",
  "expedition-prices",
  "ritual-prices",
];

const SUB_PAGES = [...PRICE_CHECK.slice(1), ...PRICE_OVERLAY.slice(1)];

/** Returns whether the menu lists a page of the group under the first page of the group. */
export function isSubPage(page: SettingsPage, group: SettingsPage[]): boolean {
  return group[0] !== page && SUB_PAGES.includes(page);
}

/** Returns the menu's groups of pages for a widget type, or for the whole window when no type is given. */
export function menuPages(type?: string): SettingsPage[][] {
  switch (type) {
    case "stash-search":
      return [["stash-search"]];
    case "timer":
      return [["stopwatch"]];
    case "item-check":
      return [["item-check", "maps"]];
    case "price-check":
      return [PRICE_CHECK];
    case "library":
      return [["library"]];
    case "experience-tracker":
      return [["leveling"]];
    case "stash-prices":
      return [["stash-prices", "price-overlay"]];
    default:
      return [
        ["hotkeys", "chat"],
        ["general"],
        PRICE_CHECK,
        PRICE_OVERLAY,
        ["maps", "item-check"],
        ["leveling"],
        ["help", "debug", "about"],
      ];
  }
}
