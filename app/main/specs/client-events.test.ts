import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { PriceSample } from "../../ipc/price-sample";
import {
  type ClientEventName,
  isClientEventName,
  PayloadProblem,
  readClientEvent,
  readClientMessage,
} from "../src/client-events";
import { CONFIG } from "./host-config-fixture";

const SAMPLE: PriceSample = {
  version: 1,
  id: "sample-1",
  check: "check-1",
  search: 1,
  app: "1.0.0",
  source: "price-check",
  site: "www.pathofexile.com",
  language: "en",
  realm: "pc-ggg",
  league: "Standard",
  age: 1200,
  item: { name: "Tabula Rasa", kind: "Body Armour", modifiers: [] },
  request: { query: { status: { option: "online" } } },
  total: 2,
  inexact: false,
  found: ["a1", "b2"],
  listings: [{ at: 0, is: "missing" }],
  unknown: [],
};

const AREA = { x: 10, y: 20, width: 300, height: 400 };
const BUTTON = { id: "open-prices", ...AREA };

/** For each event of a page: payloads in the form of its type, and payloads that main must not pass to a handler. */
const CASES: Record<ClientEventName, { valid: unknown[]; invalid: unknown[] }> =
  {
    "CLIENT->MAIN::update-host-config": {
      valid: [CONFIG],
      invalid: [undefined, null, "config", 5, [CONFIG]],
    },
    "CLIENT->MAIN::save-config": {
      valid: [
        { contents: '{"configVersion":80,"widgets":[]}' },
        { contents: '{"configVersion":80,"widgets":[]}', isFileUnread: true },
      ],
      invalid: [
        { contents: '{"configVersion":80,"widgets":[]}', isFileUnread: 1 },
        { contents: '{"configVersion":80,"widgets":[]}', isFileUnread: false },
        undefined,
        {},
        { contents: 5 },
        { contents: "" },
        { contents: "not json" },
        { contents: "[]" },
        { contents: "null" },
        { contents: '"text"' },
        { contents: '{"configVersion":80}' },
        { contents: '{"configVersion":null,"widgets":[]}' },
      ],
    },
    "CLIENT->MAIN::config-repaired": { valid: [undefined], invalid: [] },
    "CLIENT->MAIN::used-recently": {
      valid: [{ isOverlay: true }, { isOverlay: false }],
      invalid: [undefined, null, {}, { isOverlay: 1 }, { isOverlay: "true" }],
    },
    "CLIENT->MAIN::user-action": {
      valid: [
        { action: "check-for-update" },
        { action: "update-and-restart" },
        { action: "quit" },
        { action: "open-setup" },
        { action: "stash-search", text: "tier:1" },
        { action: "stash-search", text: "" },
      ],
      invalid: [
        undefined,
        null,
        {},
        { action: "format-disk" },
        { action: "stash-search" },
        { action: "stash-search", text: 5 },
        { action: "stash-search", text: ["a"] },
        { action: "stash-search", text: "x".repeat(10_001) },
      ],
    },
    "CLIENT->MAIN::write-data": {
      valid: [
        { action: "log-item", text: "Item Class: Rings" },
        { action: "session", start: false },
        { action: "session", start: true, name: "run-1", header: "a,b" },
        {
          action: "client-log-event",
          data: { ts: 1, ms: 2, type: "load-zone", zone: "Clearfell" },
        },
      ],
      invalid: [
        undefined,
        null,
        {},
        { action: "delete-file" },
        { action: "log-item" },
        { action: "log-item", text: 5 },
        { action: "session" },
        { action: "session", start: true, name: 5, header: "a" },
        { action: "session", start: true, name: "run-1" },
        { action: "session", start: "yes" },
        { action: "client-log-event" },
        { action: "client-log-event", data: null },
        { action: "client-log-event", data: { ts: "1", ms: 2, type: "log" } },
        { action: "client-log-event", data: { ts: 1, ms: 2 } },
        {
          action: "client-log-event",
          data: { ts: 1, ms: 2, type: "constructor" },
        },
      ],
    },
    "CLIENT->MAIN::log-entry": {
      valid: [{ level: "warn", message: "the page says" }],
      invalid: [
        undefined,
        null,
        {},
        { level: "fatal", message: "x" },
        { level: "toString", message: "x" },
        { level: "info" },
        { level: "info", message: 5 },
      ],
    },
    "CLIENT->MAIN::account-action": {
      valid: [
        { action: "sign-in" },
        { action: "cancel" },
        { action: "sign-out" },
        { action: "open-website" },
        { action: "refresh" },
      ],
      invalid: [
        undefined,
        null,
        {},
        { action: "delete" },
        { action: 5 },
        { action: "hasOwnProperty" },
      ],
    },
    "CLIENT->MAIN::price-sample": {
      valid: [SAMPLE],
      invalid: [
        undefined,
        null,
        {},
        { anything: "x" },
        { ...SAMPLE, version: 2 },
        { ...SAMPLE, id: 5 },
        { ...SAMPLE, source: "chat" },
        { ...SAMPLE, search: 0 },
        { ...SAMPLE, total: -1 },
        { ...SAMPLE, inexact: "no" },
        { ...SAMPLE, item: null },
        { ...SAMPLE, item: { name: "x", kind: "y" } },
        { ...SAMPLE, found: [5] },
        { ...SAMPLE, found: Array.from({ length: 101 }, () => "id") },
        { ...SAMPLE, listings: {} },
        { ...SAMPLE, unknown: "none" },
        { ...SAMPLE, request: "x".repeat(512 * 1024) },
      ],
    },
    "CLIENT->MAIN::configure-desktop-shortcuts": {
      valid: [
        {},
        { target: "shortcuts" },
        { target: "keyboard" },
        {
          target: "shortcuts",
          shortcuts: [
            { shortcut: "Ctrl + D", action: { type: "toggle-overlay" } },
          ],
        },
        {
          shortcuts: [
            {
              shortcut: "F5",
              action: { type: "copy-item", target: "price-check" },
            },
          ],
        },
      ],
      invalid: [
        undefined,
        null,
        "shortcuts",
        { target: "other" },
        { shortcuts: "Ctrl + D" },
        { shortcuts: [{ shortcut: "", action: { type: "toggle-overlay" } }] },
        { shortcuts: [{ shortcut: "F5", action: { type: "unknown" } }] },
      ],
    },
    "OVERLAY->MAIN::focus-game": { valid: [undefined], invalid: [] },
    "OVERLAY->MAIN::focus-overlay": { valid: [undefined], invalid: [] },
    "OVERLAY->MAIN::render-state": {
      valid: [{ shouldShow: true }],
      invalid: [undefined, null, {}, { shouldShow: "yes" }],
    },
    "OVERLAY->MAIN::track-area": {
      valid: [
        {
          holdKey: "Ctrl",
          closeThreshold: 40,
          from: { x: -1920, y: 5 },
          area: AREA,
          dpr: 1.25,
        },
      ],
      invalid: [
        undefined,
        null,
        {},
        { holdKey: "Ctrl", closeThreshold: 40, from: { x: 1 }, area: AREA },
        {
          holdKey: 5,
          closeThreshold: 40,
          from: { x: 1, y: 2 },
          area: AREA,
          dpr: 1,
        },
        {
          holdKey: "Ctrl",
          closeThreshold: -1,
          from: { x: 1, y: 2 },
          area: AREA,
          dpr: 1,
        },
        {
          holdKey: "Ctrl",
          closeThreshold: 40,
          from: { x: 1, y: 2 },
          area: { ...AREA, width: "wide" },
          dpr: 1,
        },
        {
          holdKey: "Ctrl",
          closeThreshold: 40,
          from: { x: 1, y: 2 },
          area: AREA,
          dpr: 0,
        },
      ],
    },
    "OVERLAY->MAIN::controller-press": {
      valid: [{ buttons: [0, 4] }, { buttons: [] }],
      invalid: [
        undefined,
        null,
        {},
        { buttons: 4 },
        { buttons: ["0"] },
        { buttons: [1.5] },
        { buttons: [-1] },
        { buttons: [64] },
        { buttons: Array.from({ length: 33 }, () => 1) },
      ],
    },
    "OVERLAY->MAIN::read-text": {
      valid: [{ id: 3, image: "iVBORw0KGgo=" }],
      invalid: [
        undefined,
        null,
        {},
        { id: "3", image: "x" },
        { id: 3 },
        { id: 3, image: 5 },
      ],
    },
    "OVERLAY->MAIN::reading-shown": {
      valid: [
        null,
        { buttons: [BUTTON], closeOnClick: true, closeOnWheel: "ctrl" },
        { buttons: [], closeOnClick: false, closeOnWheel: "never" },
      ],
      invalid: [
        undefined,
        {},
        { buttons: 5, closeOnClick: true, closeOnWheel: "any" },
        { buttons: [{ id: "a" }], closeOnClick: true, closeOnWheel: "any" },
        {
          buttons: [{ ...BUTTON, id: 5 }],
          closeOnClick: true,
          closeOnWheel: "any",
        },
        { buttons: [BUTTON], closeOnClick: "yes", closeOnWheel: "any" },
        { buttons: [BUTTON], closeOnClick: true, closeOnWheel: "always" },
      ],
    },
    "OVERLAY->MAIN::copy-item": {
      valid: [
        { id: "item-1", at: null },
        { id: "item-1", at: { x: 5, y: 6 } },
      ],
      invalid: [
        undefined,
        null,
        {},
        { id: 5, at: null },
        { id: "item-1" },
        { id: "item-1", at: { x: "5", y: 6 } },
        { id: "item-1", at: { x: Infinity, y: 6 } },
      ],
    },
  };

const NAMES = Object.keys(CASES) as ClientEventName[];
const notes: string[] = [];
const note = (problem: string) => notes.push(problem);

/** Returns each name of an event that a page sends, as the files of app/ipc/ write them. */
function namesInTheTypes(): string[] {
  const folder = path.join(__dirname, "../../ipc");
  const names = fs
    .readdirSync(folder)
    .filter((file) => file.endsWith(".ts"))
    .flatMap((file) => {
      const text = fs.readFileSync(path.join(folder, file), "utf8");
      return [...text.matchAll(/"((?:CLIENT|OVERLAY)->MAIN::[\w-]+)"/g)];
    })
    .map((match) => match[1]);
  return [...new Set(names)].sort();
}

describe("the events of a page", () => {
  it("all have a reader and cases here, by their names in app/ipc/", () => {
    const names = namesInTheTypes();
    expect(names.length).toBeGreaterThan(10);
    expect([...NAMES].sort()).toEqual(names);
    expect(names.filter((name) => !isClientEventName(name))).toEqual([]);
  });

  it.each(NAMES)("%s passes a payload in the form of its type", (name) => {
    expect(CASES[name].valid.length).toBeGreaterThan(0);
    for (const payload of CASES[name].valid) {
      expect(readClientEvent(name, payload, note)).toEqual({ name, payload });
    }
  });

  it.each(NAMES.filter((name) => CASES[name].invalid.length > 0))(
    "%s is not used with a payload of another form",
    (name) => {
      for (const payload of CASES[name].invalid) {
        const result = readClientEvent(name, payload, note);
        expect(result, JSON.stringify(payload)?.slice(0, 80)).toBeInstanceOf(
          PayloadProblem,
        );
      }
    },
  );

  it("only the three events without a payload have no case of another form", () => {
    expect(NAMES.filter((name) => CASES[name].invalid.length === 0)).toEqual([
      "CLIENT->MAIN::config-repaired",
      "OVERLAY->MAIN::focus-game",
      "OVERLAY->MAIN::focus-overlay",
    ]);
  });

  it("pass on only the fields of their type", () => {
    const event = readClientEvent(
      "CLIENT->MAIN::used-recently",
      { isOverlay: true, extra: "x", __proto__: { polluted: true } },
      note,
    );
    expect(event).toEqual({
      name: "CLIENT->MAIN::used-recently",
      payload: { isOverlay: true },
    });
  });
});

describe("readClientMessage", () => {
  it("returns the event of a message", () => {
    const text = JSON.stringify({
      name: "OVERLAY->MAIN::render-state",
      payload: { shouldShow: false },
    });
    expect(readClientMessage(text, note)).toEqual({
      event: {
        name: "OVERLAY->MAIN::render-state",
        payload: { shouldShow: false },
      },
    });
  });

  it.each([
    ["not json", /^a message that is not JSON \(/],
    ["null", /^a message without an event name$/],
    ["[]", /^a message without an event name$/],
    ['{"name":5}', /^a message without an event name$/],
    ['{"name":"error"}', /^error, which main does not handle$/],
    ['{"name":"constructor"}', /^constructor, which main does not handle$/],
    [
      '{"name":"MAIN->CLIENT::item-text","payload":{}}',
      /^MAIN->CLIENT::item-text, which main does not handle$/,
    ],
    [
      '{"name":"CLIENT->MAIN::save-config","payload":{"contents":"["}}',
      /^CLIENT->MAIN::save-config, because its contents are no config$/,
    ],
    [
      '{"name":"CLIENT->MAIN::used-recently"}',
      /^CLIENT->MAIN::used-recently, because isOverlay is not true or false$/,
    ],
  ])("names what is wrong with %s", (text, problem) => {
    const message = readClientMessage(text, note);
    expect("problem" in message && message.problem).toMatch(problem);
  });

  it("names an unknown event as one short line", () => {
    const long = readClientMessage(
      JSON.stringify({ name: "n".repeat(1_000_000) }),
      note,
    );
    expect("problem" in long && long.problem).toBe(
      `${"n".repeat(200)}..., which main does not handle`,
    );
    const lines = readClientMessage(
      JSON.stringify({ name: "a\n[12:00:00] info second" }),
      note,
    );
    expect("problem" in lines && lines.problem).toBe(
      "a [12:00:00] info second, which main does not handle",
    );
  });

  it("notes what main changed in settings that it uses", () => {
    notes.length = 0;
    const text = JSON.stringify({
      name: "CLIENT->MAIN::update-host-config",
      payload: { ...CONFIG, logKeys: "yes" },
    });
    expect(readClientMessage(text, note)).toEqual({
      event: {
        name: "CLIENT->MAIN::update-host-config",
        payload: { ...CONFIG, logKeys: false },
      },
    });
    expect(notes).toEqual([
      "In CLIENT->MAIN::update-host-config, logKeys is not true or false, so it counts as false",
    ]);
  });
});
