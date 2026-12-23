import type { ControllerAction } from "@ipc/hotkeys";
import type { ShortcutAction } from "@ipc/types";
import type { Config } from "./Config";
import { type BindingSlot, boundButtons } from "./controller/bindings";
import type * as widget from "./overlay/widgets";
import type { StashSearchWidget } from "./stash-search/widget";
import { entrySearchText } from "./stash-search/presets";
import type { ItemCheckWidget } from "./item-check/widget";
import type { LibraryWidget } from "./library/widget";
import { READ_SCREEN_TARGET, SEARCH_REWARDS_TARGET } from "@ipc/screen-reading";
import { SEARCH_ON_CLICK } from "./expedition-prices/search-mode";
import type { StashPricesWidget } from "./stash-prices/widget";
import { offersCraftOfExile } from "./item-check/craft-of-exile";

function widgetOfType<T extends widget.Widget | undefined>(
  config: Config,
  type: string,
) {
  return config.widgets.find((w) => w.wmType === type) as T;
}

/** The actions that main runs, by what starts them. */
export interface HotkeyActions {
  shortcuts: ShortcutAction[];
  controller: ControllerAction[];
}

/** Returns an action for each hotkey that is set in the config, for main to register. */
export function shortcutActions(config: Config): ShortcutAction[] {
  return hotkeyActions(config).shortcuts;
}

/** Returns an action for each hotkey and for each set of controller buttons in the config. */
export function hotkeyActions(config: Config): HotkeyActions {
  const shortcuts: ShortcutAction[] = [];
  const controller: ControllerAction[] = [];

  /** Adds an action for its key and its buttons, of the ones that are set. */
  function add(
    shortcut: string | null,
    bound: BindingSlot | number[] | undefined,
    action: ShortcutAction["action"],
    keepModKeys?: true,
  ) {
    if (shortcut) {
      shortcuts.push({ shortcut, action, ...(keepModKeys && { keepModKeys }) });
    }
    const buttons =
      typeof bound === "string"
        ? boundButtons(config.controller, bound)
        : bound;
    if (config.controller.enabled && buttons?.length) {
      controller.push({ buttons, action });
    }
  }

  const priceCheck = widgetOfType<widget.PriceCheckWidget>(
    config,
    "price-check",
  );
  add(
    priceCheck.hotkey && `${priceCheck.hotkeyHold} + ${priceCheck.hotkey}`,
    "price-check",
    { type: "copy-item", target: "price-check", focusOverlay: false },
    true,
  );
  add(priceCheck.hotkeyLocked, "price-check-locked", {
    type: "copy-item",
    target: "price-check",
    focusOverlay: true,
  });
  add(config.overlayKey, "overlay", { type: "toggle-overlay" });
  const itemCheck = widgetOfType<ItemCheckWidget>(config, "item-check");
  add(itemCheck.wikiKey, "open-wiki", {
    type: "copy-item",
    target: "open-wiki",
  });
  if (offersCraftOfExile(config.language)) {
    add(itemCheck.craftOfExileKey, "open-craft-of-exile", {
      type: "copy-item",
      target: "open-craft-of-exile",
    });
  }
  add(itemCheck.poedbKey, "open-poedb", {
    type: "copy-item",
    target: "open-poedb",
  });
  add(itemCheck.stashSearchKey, "search-similar", {
    type: "copy-item",
    target: "search-similar",
  });
  add(itemCheck.samePricedKey, "search-same-priced", {
    type: "copy-item",
    target: "search-same-priced",
  });
  add(itemCheck.hotkey, "item-check", {
    type: "copy-item",
    target: "item-check",
    focusOverlay: true,
  });
  const library = widgetOfType<LibraryWidget>(config, "library");
  add(
    library.logItemKey,
    "log-item",
    { type: "copy-item", target: "log-item" },
    true,
  );
  const stashPrices = widgetOfType<StashPricesWidget | undefined>(
    config,
    "stash-prices",
  );
  const { key, searchKey } = config.screenReading;
  if (priceCheck.expeditionPrices || stashPrices?.enabled) {
    add(
      key,
      "read-screen",
      { type: "trigger-event", target: READ_SCREEN_TARGET },
      true,
    );
  }
  if (SEARCH_ON_CLICK && priceCheck.expeditionPrices) {
    add(
      searchKey,
      "search-rewards",
      { type: "trigger-event", target: SEARCH_REWARDS_TARGET },
      true,
    );
  }
  for (const command of config.commands) {
    add(command.hotkey, command.buttons, {
      type: "paste-in-chat",
      text: command.text,
      send: command.send,
    });
  }
  for (const widget of config.widgets) {
    if (widget.wmType === "stash-search") {
      const stashSearch = widget as StashSearchWidget;
      if (!stashSearch.enableHotkeys) continue;

      for (const entry of stashSearch.entries) {
        // The text of a preset comes from the game data, which can still load
        if (!entry.hotkey && !entry.buttons?.length) continue;
        add(entry.hotkey, entry.buttons, {
          type: "stash-search",
          text: entrySearchText(entry),
        });
      }
    } else if (widget.wmType === "timer") {
      const stopwatch = widget as widget.StopwatchWidget;
      add(
        stopwatch.toggleKey,
        stopwatch.toggleButtons,
        {
          type: "trigger-event",
          target: `stopwatch-start-stop:${widget.wmId}`,
        },
        true,
      );
      add(
        stopwatch.resetKey,
        stopwatch.resetButtons,
        { type: "trigger-event", target: `stopwatch-reset:${widget.wmId}` },
        true,
      );
    }
  }

  return { shortcuts, controller };
}
