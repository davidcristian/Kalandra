/** A page of the Settings window. `SettingsWindow.vue` maps each name to its component. */
export type SettingsPage =
  | "hotkeys"
  | "chat"
  | "general"
  | "price-check"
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
  | "estimated-value"
  | "stash-prices"
  | "expedition-prices"
  | "ritual-prices";

/** The pages under Price overlay, whose page has what they share. */
const SUB_PAGES: readonly SettingsPage[] = [
  "estimated-value",
  "stash-prices",
  "expedition-prices",
  "ritual-prices",
];

/** Returns whether the menu lists a page of the group under Price overlay. */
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
      return [["price-check", "estimated-value"]];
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
        ["price-check"],
        ["price-overlay", ...SUB_PAGES],
        ["maps", "item-check"],
        ["leveling"],
        ["help", "debug", "about"],
      ];
  }
}
