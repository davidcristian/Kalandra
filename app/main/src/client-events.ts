/** Checks every message that a page sends to main, so that a handler only gets a payload in the form of its type. */

import type { IpcEvent, IpcEventPayload } from "../../ipc/types";
import {
  ACCOUNT_ACTIONS,
  isLogEvent,
  isOneOf,
  isPriceSample,
  isShownReading,
  LAST_BUTTON,
  LOG_LEVELS,
  LONGEST_CONFIG,
  LONGEST_IMAGE,
  LONGEST_LINE,
  LONGEST_NAME,
  MOST_PRESSED,
} from "./client-payloads";
import {
  LONGEST_PASTED_TEXT,
  MOST_ACTIONS,
  readHostConfig,
  readShortcut,
} from "./host-config-check";
import {
  configFault,
  isArea,
  isNumber,
  isPoint,
  isRecord,
  isText,
  isWhole,
  logText,
} from "./payload-checks";

/** The events that a page sends to main. */
export type ClientEventName = Extract<
  IpcEvent["name"],
  `${"CLIENT" | "OVERLAY"}->MAIN::${string}`
>;
export type ClientEvent = Extract<IpcEvent, { name: ClientEventName }>;

/** Why main does not use a message. */
export class PayloadProblem {
  constructor(readonly text: string) {}
}

type Note = (problem: string) => void;
type Reader<Name extends ClientEventName> = (
  payload: unknown,
  note: Note,
) => IpcEventPayload<Name> | PayloadProblem;

const wrong = (what: string) => new PayloadProblem(what);

const readWrite: Reader<"CLIENT->MAIN::write-data"> = (payload) => {
  if (!isRecord(payload)) return wrong("it is no object");
  const { action, text, start, name, header, data } = payload;
  if (action === "log-item" && isText(text, LONGEST_LINE)) {
    return { action, text };
  }
  if (action === "session" && start === false) return { action, start };
  const isStart = action === "session" && start === true;
  if (isStart && isText(name, LONGEST_NAME) && isText(header, LONGEST_LINE)) {
    return { action, start, name, header };
  }
  if (action === "client-log-event" && isLogEvent(data)) {
    return { action, data };
  }
  return wrong("it has an unknown action, or a field of it has the wrong form");
};

/** A reader for each event of a page. The type fails for a new event until it has one here. */
const READERS: { [Name in ClientEventName]: Reader<Name> } = {
  "CLIENT->MAIN::update-host-config": (payload, note) =>
    readHostConfig(payload, note) ?? wrong("it is no object"),
  "CLIENT->MAIN::save-config": (payload) => {
    if (!isRecord(payload)) return wrong("it is no object");
    const { contents, isFileUnread } = payload;
    // A config.json that is no config is moved aside at the next start, and the user's settings with it
    if (!isText(contents, LONGEST_CONFIG) || configFault(contents) !== null) {
      return wrong("its contents are no config");
    }
    if (isFileUnread === undefined) return { contents };
    return isFileUnread === true
      ? { contents, isFileUnread }
      : wrong("isFileUnread is not true");
  },
  "CLIENT->MAIN::config-repaired": () => undefined,
  "CLIENT->MAIN::used-recently": (payload) =>
    isRecord(payload) && typeof payload.isOverlay === "boolean"
      ? { isOverlay: payload.isOverlay }
      : wrong("isOverlay is not true or false"),
  "CLIENT->MAIN::user-action": (payload) => {
    if (!isRecord(payload)) return wrong("it is no object");
    const { action, text } = payload;
    if (
      action === "check-for-update" ||
      action === "update-and-restart" ||
      action === "quit" ||
      action === "open-setup"
    ) {
      return { action };
    }
    return action === "stash-search" && isText(text, LONGEST_PASTED_TEXT)
      ? { action, text }
      : wrong("it has an unknown action, or a stash search without its text");
  },
  "CLIENT->MAIN::write-data": readWrite,
  "CLIENT->MAIN::log-entry": (payload) =>
    isRecord(payload) &&
    isOneOf(LOG_LEVELS, payload.level) &&
    isText(payload.message, LONGEST_LINE)
      ? { level: payload.level, message: payload.message }
      : wrong("it has no known level and a text message"),
  "CLIENT->MAIN::account-action": (payload) =>
    isRecord(payload) && isOneOf(ACCOUNT_ACTIONS, payload.action)
      ? { action: payload.action }
      : wrong("it has an unknown action"),
  "CLIENT->MAIN::price-sample": (payload) =>
    isPriceSample(payload)
      ? payload
      : wrong("it is no price check of version 1, or it is too long"),
  "CLIENT->MAIN::configure-desktop-shortcuts": (payload) => {
    if (!isRecord(payload)) return wrong("it is no object");
    const { shortcuts, target } = payload;
    if (
      target !== undefined &&
      target !== "shortcuts" &&
      target !== "keyboard"
    ) {
      return wrong("target is not shortcuts or keyboard");
    }
    if (shortcuts === undefined) {
      return target === undefined ? {} : { target };
    }
    if (!Array.isArray(shortcuts) || shortcuts.length > MOST_ACTIONS) {
      return wrong("shortcuts is no list of actions");
    }
    const checked = shortcuts.map(readShortcut);
    if (checked.some((entry) => entry === null)) {
      return wrong("a shortcut entry has the wrong form");
    }
    const valid = checked.filter((entry) => entry !== null);
    return target === undefined
      ? { shortcuts: valid }
      : { shortcuts: valid, target };
  },
  "OVERLAY->MAIN::focus-game": () => undefined,
  "OVERLAY->MAIN::focus-overlay": () => undefined,
  "OVERLAY->MAIN::render-state": (payload) =>
    isRecord(payload) && typeof payload.shouldShow === "boolean"
      ? { shouldShow: payload.shouldShow }
      : wrong("shouldShow is not true or false"),
  "OVERLAY->MAIN::track-area": (payload) => {
    if (!isRecord(payload)) return wrong("it is no object");
    const { holdKey, closeThreshold, from, area, dpr } = payload;
    const isRight =
      isText(holdKey, LONGEST_NAME) &&
      isNumber(closeThreshold, 0, 1_000_000) &&
      isPoint(from) &&
      isArea(area) &&
      isNumber(dpr, 0.1, 100);
    return isRight
      ? { holdKey, closeThreshold, from, area, dpr }
      : wrong("a field of it has the wrong form");
  },
  "OVERLAY->MAIN::controller-press": (payload) => {
    const buttons = isRecord(payload) ? payload.buttons : undefined;
    const isRight =
      Array.isArray(buttons) &&
      buttons.length <= MOST_PRESSED &&
      buttons.every((button) => isWhole(button, 0, LAST_BUTTON));
    return isRight
      ? { buttons }
      : wrong("buttons is no list of button numbers");
  },
  "OVERLAY->MAIN::read-text": (payload) =>
    isRecord(payload) &&
    isNumber(payload.id) &&
    isText(payload.image, LONGEST_IMAGE)
      ? { id: payload.id, image: payload.image }
      : wrong("it has no number as its id and an image as text"),
  "OVERLAY->MAIN::reading-shown": (payload) =>
    payload === null || isShownReading(payload)
      ? payload
      : wrong("it is neither null nor buttons with their areas"),
  "OVERLAY->MAIN::copy-item": (payload) => {
    if (!isRecord(payload)) return wrong("it is no object");
    const { id, at } = payload;
    return isText(id, LONGEST_NAME) && (at === null || isPoint(at))
      ? { id, at }
      : wrong("it has no text as its id and a place or null");
  },
};

/** Returns whether a page can send an event with this name. */
export function isClientEventName(name: string): name is ClientEventName {
  return Object.hasOwn(READERS, name);
}

/**
 * Returns the event with the payload in the form of its type, or why main does not use it. `note` gets what main
 * changed in a payload that it uses.
 */
export function readClientEvent(
  name: ClientEventName,
  payload: unknown,
  note: Note,
): ClientEvent | PayloadProblem {
  const checked = READERS[name](payload, note);
  if (checked instanceof PayloadProblem) return checked;
  const event = { name, payload: checked };
  // The reader of a name returns the payload of that name
  return event as ClientEvent;
}

export type ClientMessage = { event: ClientEvent } | { problem: string };

/** Reads a message of a page: the event with its payload checked, or what is wrong with a message that main ignores. */
export function readClientMessage(text: string, note: Note): ClientMessage {
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch (error) {
    return {
      problem: `a message that is not JSON (${(error as Error).message})`,
    };
  }
  const name = isRecord(message) ? message.name : undefined;
  if (!isRecord(message) || typeof name !== "string") {
    return { problem: "a message without an event name" };
  }
  if (!isClientEventName(name)) {
    return { problem: `${logText(name)}, which main does not handle` };
  }
  const event = readClientEvent(name, message.payload, (change) => {
    note(`In ${name}, ${change}`);
  });
  return event instanceof PayloadProblem
    ? { problem: `${name}, because ${event.text}` }
    : { event };
}
