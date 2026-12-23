import type { Config } from "@/web/Config";
import { boundButtons } from "./bindings";

type Translate = (key: string, named?: Record<string, unknown>) => string;

/** The buttons with a name in the texts: the standard layout of the Gamepad API, and the touchpad after it. */
const NAMED_BUTTONS = 18;

/** Returns the names of controller buttons, such as "L3 + R3". */
export function buttonsText(buttons: readonly number[], t: Translate): string {
  return buttons
    .map((button) =>
      button < NAMED_BUTTONS
        ? t(`controller.button_${button}`)
        : t("controller.button_other", { number: button }),
    )
    .join(" + ");
}

/** Returns what the user can press to read the game window: the hotkey, the controller buttons, both or "". */
export function readKeyText(
  config: Pick<Config, "controller" | "screenReading">,
  t: Translate,
): string {
  const { key } = config.screenReading;
  const buttons = buttonsText(
    boundButtons(config.controller, "read-screen"),
    t,
  );
  if (!key || !buttons) return key ?? buttons;
  return t("controller.key_or_buttons", { key, buttons });
}
