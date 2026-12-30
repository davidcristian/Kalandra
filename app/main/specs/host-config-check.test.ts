import { describe, expect, it } from "vitest";
import type { HostConfig } from "../../ipc/types";
import { readHostConfig } from "../src/host-config-check";
import { CONFIG } from "./host-config-fixture";

/** Reads settings, and returns them with what main noted about them. */
function read(payload: unknown) {
  const notes: string[] = [];
  const config = readHostConfig(payload, (problem) => notes.push(problem));
  return { config, notes };
}

const FULL: HostConfig = {
  ...CONFIG,
  shortcuts: [
    { shortcut: "F5", action: { type: "toggle-overlay" } },
    {
      shortcut: "Ctrl + D",
      keepModKeys: true,
      action: { type: "copy-item", target: "price-check", focusOverlay: false },
    },
    { shortcut: "F2", action: { type: "copy-item", target: "open-wiki" } },
    {
      shortcut: "F3",
      action: { type: "trigger-event", target: "read-screen" },
    },
    { shortcut: "F4", action: { type: "stash-search", text: "tier:1" } },
    {
      shortcut: "F6",
      action: { type: "paste-in-chat", text: "/hideout", send: true },
    },
  ],
  controllerActions: [
    { buttons: [4, 0], action: { type: "toggle-overlay" } },
    { buttons: [16], action: { type: "stash-search", text: "" } },
  ],
  clientLog: null,
  libraryOutputPath: null,
};

describe("readHostConfig", () => {
  it("returns settings in the form of their type as they are, without a note", () => {
    expect(read(CONFIG)).toEqual({ config: CONFIG, notes: [] });
    expect(read(FULL)).toEqual({ config: FULL, notes: [] });
  });

  it("returns every field of the type, so a new one needs a reader", () => {
    const { config } = read(FULL);
    expect(Object.keys(config ?? {}).sort()).toEqual(Object.keys(FULL).sort());
  });

  it.each([undefined, null, "settings", 5, [CONFIG]])(
    "returns null for %j, which is no object",
    (payload) => {
      expect(read(payload).config).toBeNull();
    },
  );

  it("leaves out fields that the type does not have", () => {
    const { config } = read({ ...CONFIG, extra: "x", shortcuts: [] });
    expect(config).toEqual({ ...CONFIG, shortcuts: [] });
  });

  it.each([
    "restoreClipboard",
    "stashScroll",
    "logKeys",
    "readClientLog",
    "logItems",
    "alwaysShowOverlay",
    "hideOverlayOnBlur",
    "stashCapture",
    "expeditionPrices",
    "currencyFlip",
    "browserLink",
  ] as const)("counts the switch %s as off when it is no boolean", (name) => {
    for (const value of ["true", 1, null, undefined, {}]) {
      const all = { ...CONFIG, [name]: true };
      expect(read(all).config?.[name]).toBe(true);
      const { config, notes } = read({ ...all, [name]: value });
      expect(config).toEqual({ ...all, [name]: false });
      expect(notes).toEqual([
        `${name} is not true or false, so it counts as false`,
      ]);
    }
  });

  it.each(["clientLog", "libraryOutputPath"] as const)(
    "uses the default for the path %s when it is no text",
    (name) => {
      expect(read({ ...CONFIG, [name]: null }).notes).toEqual([]);
      const { [name]: _left, ...rest } = CONFIG;
      expect(read(rest)).toEqual({
        config: { ...CONFIG, [name]: null },
        notes: [],
      });
      for (const value of [5, ["C:/x"], { path: "x" }, "x".repeat(4097)]) {
        const { config, notes } = read({ ...CONFIG, [name]: value });
        expect(config).toEqual({ ...CONFIG, [name]: null });
        expect(notes).toEqual([
          `${name} is not a path, so main uses its default`,
        ]);
      }
    },
  );

  it.each([
    ["overlayKey", [5, null, undefined, "k".repeat(101)], "Shift + Space"],
    [
      "windowTitle",
      [5, null, undefined, "", "t".repeat(501)],
      "Path of Exile 2",
    ],
    ["initialDelay", ["120", null, undefined, -1, 10_001, Infinity], 48],
    ["language", [5, null, undefined, "", "en;rm", "x".repeat(21)], "en"],
  ] as const)(
    "uses the default for %s when it has the wrong form",
    (name, values, fallback) => {
      for (const value of values) {
        const { config, notes } = read({ ...CONFIG, [name]: value });
        expect(config).toEqual({ ...CONFIG, [name]: fallback });
        expect(notes).toEqual([
          `${name} has the wrong form, so main uses "${fallback}"`,
        ]);
      }
    },
  );

  it("uses the title of the game window without the spaces around it", () => {
    const padded = { ...CONFIG, windowTitle: "  Path of Exile 2 \n" };
    expect(read(padded)).toEqual({ config: CONFIG, notes: [] });
    const blank = read({ ...CONFIG, windowTitle: "   " });
    expect(blank.config?.windowTitle).toBe("Path of Exile 2");
    expect(blank.notes).toHaveLength(1);
  });

  it("accepts an overlay key that is not set and a delay of 0", () => {
    const edited = { ...CONFIG, overlayKey: "", initialDelay: 0 };
    expect(read(edited)).toEqual({ config: edited, notes: [] });
  });

  it("leaves out each hotkey with the wrong form, and keeps the others", () => {
    const good = FULL.shortcuts[0];
    const bad = [
      null,
      "F5",
      { action: { type: "toggle-overlay" } },
      { shortcut: 5, action: { type: "toggle-overlay" } },
      { shortcut: "", action: { type: "toggle-overlay" } },
      { shortcut: "F7" },
      { shortcut: "F7", action: { type: "run-program", path: "x" } },
      { shortcut: "F7", action: { type: "copy-item" } },
      { shortcut: "F7", action: { type: "trigger-event", target: 5 } },
      { shortcut: "F7", action: { type: "stash-search", text: null } },
      { shortcut: "F7", action: { type: "paste-in-chat", text: "/exit" } },
      {
        shortcut: "F7",
        action: { type: "paste-in-chat", text: ["/exit"], send: true },
      },
      {
        shortcut: "F7",
        action: {
          type: "paste-in-chat",
          text: "x".repeat(10_001),
          send: false,
        },
      },
    ];
    const { config, notes } = read({ ...CONFIG, shortcuts: [...bad, good] });
    expect(config?.shortcuts).toEqual([good]);
    expect(notes).toEqual([
      "13 of the 14 entries of shortcuts have the wrong form",
    ]);
  });

  it("keeps only true of the flag that keeps the modifier keys down", () => {
    const action = { type: "toggle-overlay" };
    const shortcuts = [
      { shortcut: "F5", action, keepModKeys: "yes" },
      { shortcut: "F6", action, keepModKeys: false },
      { shortcut: "F7", action, keepModKeys: true },
    ];
    expect(read({ ...CONFIG, shortcuts }).config?.shortcuts).toEqual([
      { shortcut: "F5", action },
      { shortcut: "F6", action },
      { shortcut: "F7", action, keepModKeys: true },
    ]);
  });

  it("leaves out each controller action with the wrong form", () => {
    const action = { type: "toggle-overlay" };
    const good = { buttons: [0, 63], action };
    const bad = [
      null,
      { buttons: [0] },
      { buttons: "0", action },
      { buttons: [], action },
      { buttons: [64], action },
      { buttons: [-1], action },
      { buttons: [1.5], action },
      { buttons: ["0"], action },
      { buttons: [0, 1, 2, 3, 4, 5, 6, 7, 8], action },
      { buttons: [0], action: { type: "unknown" } },
    ];
    const { config, notes } = read({
      ...CONFIG,
      controllerActions: [good, ...bad],
    });
    expect(config?.controllerActions).toEqual([good]);
    expect(notes).toEqual([
      "10 of the 11 entries of controllerActions have the wrong form",
    ]);
  });

  it.each(["shortcuts", "controllerActions"] as const)(
    "counts %s as empty when it is no list",
    (name) => {
      for (const value of [undefined, null, {}, "F5"]) {
        const { config, notes } = read({ ...CONFIG, [name]: value });
        expect(config?.[name]).toEqual([]);
        expect(notes).toEqual([`${name} is not a list, so it counts as empty`]);
      }
    },
  );

  it("reads at most 1000 hotkeys", () => {
    const shortcuts = Array.from({ length: 1001 }, () => FULL.shortcuts[0]);
    const { config, notes } = read({ ...CONFIG, shortcuts });
    expect(config?.shortcuts).toHaveLength(1000);
    expect(notes).toEqual([
      "1 of the 1001 entries of shortcuts have the wrong form",
    ]);
  });
});
