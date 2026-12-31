import type { ControllerAction } from "../../ipc/hotkeys";
import type { HostConfig, ShortcutAction } from "../../ipc/types";
import { isNumber, isRecord, isText, isWhole } from "./payload-checks";

/** A text that main pastes in the game: a chat command or a stash search. */
export const LONGEST_PASTED_TEXT = 10_000;
const LONGEST_KEY = 100;
const LONGEST_TARGET = 200;
const LONGEST_TITLE = 500;
const LONGEST_PATH = 4096;
const LONGEST_DELAY_MS = 10_000;
export const MOST_ACTIONS = 1000;
const MOST_BUTTONS = 8;
/** The Gamepad API numbers the buttons of a controller from 0, and a standard one has 17. */
const LAST_BUTTON = 63;

/** What main uses for a setting that has the wrong form, which are the defaults of the page. */
const FALLBACK = {
  overlayKey: "Shift + Space",
  windowTitle: "Path of Exile 2",
  initialDelay: 48,
  language: "en",
};

type Note = (problem: string) => void;
type Action = ShortcutAction["action"];

function readAction(value: unknown): Action | null {
  if (!isRecord(value)) return null;
  const { type, target, text, send, focusOverlay } = value;
  if (type === "toggle-overlay") return { type };
  if (type === "copy-item" && isText(target, LONGEST_TARGET)) {
    const focuses = typeof focusOverlay === "boolean" && { focusOverlay };
    return { type, target, ...focuses };
  }
  if (type === "trigger-event" && isText(target, LONGEST_TARGET)) {
    return { type, target };
  }
  if (type === "stash-search" && isText(text, LONGEST_PASTED_TEXT)) {
    return { type, text };
  }
  const isCommand = type === "paste-in-chat" && typeof send === "boolean";
  if (isCommand && isText(text, LONGEST_PASTED_TEXT)) {
    return { type, text, send };
  }
  return null;
}

export function readShortcut(value: unknown): ShortcutAction | null {
  if (!isRecord(value)) return null;
  const { shortcut, keepModKeys } = value;
  const action = readAction(value.action);
  const isKey = isText(shortcut, LONGEST_KEY) && shortcut !== "";
  if (!isKey || action === null) return null;
  return keepModKeys === true
    ? { shortcut, action, keepModKeys }
    : { shortcut, action };
}

function readControllerAction(value: unknown): ControllerAction | null {
  if (!isRecord(value) || !Array.isArray(value.buttons)) return null;
  const action = readAction(value.action);
  const buttons = value.buttons.filter((button) =>
    isWhole(button, 0, LAST_BUTTON),
  );
  const isRight =
    buttons.length === value.buttons.length &&
    buttons.length > 0 &&
    buttons.length <= MOST_BUTTONS;
  return isRight && action !== null ? { buttons, action } : null;
}

/** Returns the entries of a list that `read` accepts, and notes how many it left out. */
function readList<Entry>(
  list: unknown,
  read: (entry: unknown) => Entry | null,
  name: string,
  note: Note,
): Entry[] {
  if (!Array.isArray(list)) {
    note(`${name} is not a list, so it counts as empty`);
    return [];
  }
  const entries = list
    .slice(0, MOST_ACTIONS)
    .map(read)
    .filter((entry) => entry !== null);
  const left = list.length - entries.length;
  if (left > 0) {
    note(
      `${left} of the ${list.length} entries of ${name} have the wrong form`,
    );
  }
  return entries;
}

/**
 * Returns the settings of `CLIENT->MAIN::update-host-config` with every field in its form, or null for a payload
 * that is no object. A switch with the wrong form counts as off, another setting gets its default, and a hotkey is left
 * out: the config they come from can be edited by hand, and without the rest the overlay never attaches to the game.
 */
export function readHostConfig(
  payload: unknown,
  note: Note,
): HostConfig | null {
  if (!isRecord(payload)) return null;
  const flag = (name: string): boolean => {
    const value = payload[name];
    if (typeof value === "boolean") return value;
    note(`${name} is not true or false, so it counts as false`);
    return false;
  };
  const path = (name: string): string | null => {
    const value = payload[name];
    if (value === null || value === undefined) return null;
    if (isText(value, LONGEST_PATH)) return value;
    note(`${name} is not a path, so main uses its default`);
    return null;
  };
  const checked = <Value>(
    name: keyof typeof FALLBACK,
    isRight: (value: unknown) => value is Value,
  ): Value | (typeof FALLBACK)[typeof name] => {
    const value = payload[name];
    if (isRight(value)) return value;
    note(`${name} has the wrong form, so main uses "${FALLBACK[name]}"`);
    return FALLBACK[name];
  };
  const isKey = (value: unknown) => isText(value, LONGEST_KEY);
  const isTitle = (value: unknown): value is string =>
    isText(value, LONGEST_TITLE) && value.trim() !== "";
  const isDelay = (value: unknown) => isNumber(value, 0, LONGEST_DELAY_MS);
  const isLanguage = (value: unknown): value is string =>
    isText(value, 20) && /^[A-Za-z-]+$/.test(value);

  return {
    shortcuts: readList(payload.shortcuts, readShortcut, "shortcuts", note),
    controllerActions: readList(
      payload.controllerActions,
      readControllerAction,
      "controllerActions",
      note,
    ),
    restoreClipboard: flag("restoreClipboard"),
    clientLog: path("clientLog"),
    stashScroll: flag("stashScroll"),
    overlayKey: String(checked("overlayKey", isKey)),
    logKeys: flag("logKeys"),
    // The window is found by its exact title, and a field of the settings can leave a space at its end
    windowTitle: String(checked("windowTitle", isTitle)).trim(),
    readClientLog: flag("readClientLog"),
    logItems: flag("logItems"),
    libraryOutputPath: path("libraryOutputPath"),
    initialDelay: Number(checked("initialDelay", isDelay)),
    alwaysShowOverlay: flag("alwaysShowOverlay"),
    hideOverlayOnBlur: flag("hideOverlayOnBlur"),
    stashCapture: flag("stashCapture"),
    expeditionPrices: flag("expeditionPrices"),
    currencyFlip: flag("currencyFlip"),
    language: String(checked("language", isLanguage)),
    browserLink: flag("browserLink"),
    // Off deletes the sign-in of that browser, so a value of another form changes nothing
    builtinBrowser:
      typeof payload.builtinBrowser === "boolean"
        ? payload.builtinBrowser
        : null,
  };
}
