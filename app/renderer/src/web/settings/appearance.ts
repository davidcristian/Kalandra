import { watchEffect } from "vue";
import { AppConfig } from "@/web/Config";

/** The color themes of the overlay. `assets/themes.css` has the colors of each. */
export const THEMES = [
  "slate",
  "graphite",
  "ember",
  "midnight",
  "moss",
  "garnet",
  "dusk",
  "obsidian",
] as const;
export type Theme = (typeof THEMES)[number];

/** The fonts of the overlay. `assets/font.css` has the font families of each. */
export const FONTS = ["fontin", "system", "exo2"] as const;
export type FontFamily = (typeof FONTS)[number];

/** Shows the theme and the font of the config, and each change of them. */
export function connectAppearance() {
  watchEffect(() => {
    const { theme, fontFamily } = AppConfig();
    // On the root element, since tippy.js adds its popups outside #app
    const { dataset } = document.documentElement;
    dataset.theme = theme;
    dataset.font = fontFamily;
  });
}
