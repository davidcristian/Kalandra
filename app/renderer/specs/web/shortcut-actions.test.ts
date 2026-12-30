import { present } from "@specs/present";
import { describe, expect, it } from "vitest";
import { hotkeyActions, shortcutActions } from "@/web/shortcut-actions";
import { findWidget } from "@/web/settings/utils";
import type { ItemCheckWidget } from "@/web/item-check/widget";
import type { LibraryWidget } from "@/web/library/widget";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { hotkeyConfig, widgetEntry } from "./hotkey-config";

describe("the hotkeys the renderer sends to main", () => {
  it("joins the price check key to its hold key and always adds the overlay key", () => {
    expect(shortcutActions(hotkeyConfig())).toEqual([
      {
        shortcut: "Ctrl + D",
        action: {
          type: "copy-item",
          target: "price-check",
          focusOverlay: false,
        },
        keepModKeys: true,
      },
      {
        shortcut: "Ctrl + Alt + D",
        action: {
          type: "copy-item",
          target: "price-check",
          focusOverlay: true,
        },
      },
      { shortcut: "Shift + Space", action: { type: "toggle-overlay" } },
    ]);
  });

  it("adds each item check and library hotkey that is set", () => {
    const config = hotkeyConfig();
    const itemCheck = present(
      findWidget<ItemCheckWidget>("item-check", config),
    );
    itemCheck.wikiKey = "Alt + W";
    itemCheck.craftOfExileKey = "Alt + E";
    itemCheck.filterBladeKey = "Alt + F";
    itemCheck.poedbKey = "Alt + Q";
    itemCheck.stashSearchKey = "Alt + S";
    itemCheck.samePricedKey = "Alt + P";
    itemCheck.hotkey = "Alt + M";
    present(findWidget<LibraryWidget>("library", config)).logItemKey =
      "Alt + L";

    expect(shortcutActions(config).slice(3)).toEqual([
      {
        shortcut: "Alt + W",
        action: { type: "copy-item", target: "open-wiki" },
      },
      {
        shortcut: "Alt + E",
        action: { type: "copy-item", target: "open-craft-of-exile" },
      },
      {
        shortcut: "Alt + F",
        action: { type: "copy-item", target: "open-filterblade" },
      },
      {
        shortcut: "Alt + Q",
        action: { type: "copy-item", target: "open-poedb" },
      },
      {
        shortcut: "Alt + S",
        action: { type: "copy-item", target: "search-similar" },
      },
      {
        shortcut: "Alt + P",
        action: { type: "copy-item", target: "search-same-priced" },
      },
      {
        shortcut: "Alt + M",
        action: { type: "copy-item", target: "item-check", focusOverlay: true },
      },
      {
        shortcut: "Alt + L",
        keepModKeys: true,
        action: { type: "copy-item", target: "log-item" },
      },
    ]);
  });

  it("leaves out the Craft of Exile and FilterBlade keys for a language other than English", () => {
    const config = hotkeyConfig();
    config.language = "de";
    Object.assign(present(findWidget<ItemCheckWidget>("item-check", config)), {
      craftOfExileKey: "Alt + E",
      filterBladeKey: "Alt + F",
    });

    expect(shortcutActions(config).slice(3)).toEqual([]);
  });

  it("adds the chat commands that have a hotkey", () => {
    const config = hotkeyConfig();
    config.commands = [
      { text: "/hideout", hotkey: "F5", send: true },
      { text: "/exit", hotkey: null, send: true },
      { text: "@last ty", hotkey: "F6", send: false },
    ];

    expect(shortcutActions(config).slice(3)).toEqual([
      {
        shortcut: "F5",
        action: { type: "paste-in-chat", text: "/hideout", send: true },
      },
      {
        shortcut: "F6",
        action: { type: "paste-in-chat", text: "@last ty", send: false },
      },
    ]);
  });

  it("adds the stash search entries only while the widget's hotkeys are on", () => {
    const config = hotkeyConfig();
    const entries = [
      { id: 1, name: "", text: "waystone", hotkey: "Alt + 1" },
      { id: 2, name: "", text: "rune", hotkey: null },
    ];
    config.widgets.push(
      widgetEntry(5, "stash-search", { enableHotkeys: true, entries }),
      widgetEntry(6, "stash-search", { enableHotkeys: false, entries }),
    );

    expect(shortcutActions(config).slice(3)).toEqual([
      {
        shortcut: "Alt + 1",
        action: { type: "stash-search", text: "waystone" },
      },
    ]);
  });

  it("targets each stopwatch by its widget id and adds no key for the saved item search OCR key", () => {
    const config = hotkeyConfig();
    config.widgets.push(
      widgetEntry(7, "timer", { toggleKey: "Alt + T", resetKey: null }),
      widgetEntry(8, "timer", { toggleKey: null, resetKey: "Alt + R" }),
      widgetEntry(9, "item-search", { ocrGemsKey: "Alt + O" }),
    );

    expect(shortcutActions(config).slice(3)).toEqual([
      {
        shortcut: "Alt + T",
        keepModKeys: true,
        action: { type: "trigger-event", target: "stopwatch-start-stop:7" },
      },
      {
        shortcut: "Alt + R",
        keepModKeys: true,
        action: { type: "trigger-event", target: "stopwatch-reset:8" },
      },
    ]);
  });

  it.each([
    { stash: false, rewards: false, targets: [] },
    { stash: true, rewards: false, targets: ["read-screen"] },
    { stash: false, rewards: true, targets: ["read-screen"] },
    { stash: true, rewards: true, targets: ["read-screen"] },
    { stash: false, rewards: false, ritual: true, targets: ["read-screen"] },
  ])(
    "adds the keys that read the screen for the features that are on: %o",
    ({ stash, rewards, targets, ritual = false }) => {
      const config = hotkeyConfig();
      config.ritualPrices = ritual;
      Object.assign(config.screenReading, { key: "F7" });
      config.widgets.push(widgetEntry(10, "stash-prices", { enabled: stash }));
      Object.assign(
        present(findWidget<PriceCheckWidget>("price-check", config)),
        { expeditionPrices: rewards },
      );

      const added = shortcutActions(config).slice(3);
      expect(added.map(({ action }) => action)).toEqual(
        targets.map((target) => ({ type: "trigger-event", target })),
      );
      expect(added.map(({ shortcut }) => shortcut)).toEqual(
        ["F7"].slice(0, targets.length),
      );

      Object.assign(config.screenReading, { key: null });
      expect(shortcutActions(config)).toHaveLength(3);

      Object.assign(config.screenReading, { key: "F7" });
      config.priceOverlay = false;
      expect(shortcutActions(config)).toHaveLength(3);
    },
  );
});

describe("the hotkey that checks a currency flip", () => {
  it("is sent while the price overlay is on, whichever prices are", () => {
    const config = hotkeyConfig();
    expect(shortcutActions(config)).toHaveLength(3);

    config.screenReading.flipKey = "F8";
    expect(shortcutActions(config).slice(3)).toEqual([
      {
        shortcut: "F8",
        keepModKeys: true,
        action: { type: "trigger-event", target: "read-exchange" },
      },
    ]);

    config.controller = {
      enabled: true,
      bindings: { "read-exchange": [4, 5] },
    };
    config.screenReading.flipKey = null;
    expect(shortcutActions(config)).toHaveLength(3);
    expect(hotkeyActions(config).controller).toEqual([
      {
        buttons: [4, 5],
        action: { type: "trigger-event", target: "read-exchange" },
      },
    ]);

    config.screenReading.flipKey = "F8";
    config.priceOverlay = false;
    expect(shortcutActions(config)).toHaveLength(3);
    expect(hotkeyActions(config).controller).toEqual([]);
  });
});

describe("the controller buttons the renderer sends to main", () => {
  /** A config with buttons on a hotkey without a key, one with a key, and each kind the user adds. */
  function withButtons(enabled: boolean) {
    const config = hotkeyConfig();
    config.controller = {
      enabled,
      bindings: { "overlay": [4, 5], "open-wiki": [6], "open-poedb": [] },
    };
    config.commands = [
      { text: "/hideout", hotkey: "F5", buttons: [7], send: true },
      { text: "/exit", hotkey: null, send: true },
    ];
    const entries = [
      { id: 1, name: "", text: "rune", hotkey: null, buttons: [8] },
    ];
    config.widgets.push(
      widgetEntry(5, "stash-search", { enableHotkeys: true, entries }),
      widgetEntry(6, "stash-search", { enableHotkeys: false, entries }),
      widgetEntry(7, "timer", {
        toggleKey: null,
        resetKey: null,
        toggleButtons: [9],
        resetButtons: [10],
      }),
    );
    return config;
  }

  it("has the action of each hotkey that has buttons, with or without a key", () => {
    expect(hotkeyActions(withButtons(true)).controller).toEqual([
      { buttons: [4, 5], action: { type: "toggle-overlay" } },
      { buttons: [6], action: { type: "copy-item", target: "open-wiki" } },
      {
        buttons: [7],
        action: { type: "paste-in-chat", text: "/hideout", send: true },
      },
      { buttons: [8], action: { type: "stash-search", text: "rune" } },
      {
        buttons: [9],
        action: { type: "trigger-event", target: "stopwatch-start-stop:7" },
      },
      {
        buttons: [10],
        action: { type: "trigger-event", target: "stopwatch-reset:7" },
      },
    ]);
  });

  it("is empty while the setting is off, and leaves the keys as they are", () => {
    const off = hotkeyActions(withButtons(false));

    expect(off.controller).toEqual([]);
    expect(off.shortcuts).toEqual(hotkeyActions(withButtons(true)).shortcuts);
  });
});
