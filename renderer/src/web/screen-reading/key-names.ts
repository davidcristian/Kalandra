import type { ScreenReadingConfig } from "./settings";

type Translate = (key: string, named?: Record<string, unknown>) => string;

/** The buttons with a name in the texts: the standard layout of the Gamepad API, and the touchpad after it. */
const NAMED_BUTTONS = 18;

/** Returns the names of controller buttons, such as "L3 + R3". */
export function controllerText(
  buttons: readonly number[],
  t: Translate,
): string {
  return buttons
    .map((button) =>
      button < NAMED_BUTTONS
        ? t(`screen_reading.button_${button}`)
        : t("screen_reading.button_other", { number: button }),
    )
    .join(" + ");
}

/** Returns what the user can press to read the game window: the hotkey, the controller buttons, both or "". */
export function readKeyText(
  settings: Pick<ScreenReadingConfig, "key" | "controllerButtons">,
  t: Translate,
): string {
  const { key, controllerButtons } = settings;
  const controller = controllerText(controllerButtons, t);
  if (!key || !controller) return key ?? controller;
  return t("screen_reading.key_or_controller", { key, controller });
}
