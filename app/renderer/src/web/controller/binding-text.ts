import type { Config } from "@/web/Config";
import { type BindingSlot, boundButtons } from "./bindings";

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

/** Returns a hotkey, its controller buttons, both or "". */
function pressText(
  key: string | null,
  slot: BindingSlot,
  controller: Config["controller"],
  t: Translate,
): string {
  const buttons = buttonsText(boundButtons(controller, slot), t);
  if (!key || !buttons) return key ?? buttons;
  return t("controller.key_or_buttons", { key, buttons });
}

type PressConfig = Pick<Config, "controller" | "screenReading">;

/** Returns what the user can press to show the prices over the game window: the hotkey, the controller buttons, both or "". */
export function readKeyText(config: PressConfig, t: Translate): string {
  const { screenReading, controller } = config;
  return pressText(screenReading.key, "read-screen", controller, t);
}

/** Returns what the user can press to check a currency flip, in the same form. */
export function flipKeyText(config: PressConfig, t: Translate): string {
  const { screenReading, controller } = config;
  return pressText(screenReading.flipKey, "read-exchange", controller, t);
}
