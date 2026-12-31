import { reactive, shallowRef } from "vue";
import type { Config } from "@/web/Config";

export type PreviewKey =
  | "language"
  | "preferredTradeSite"
  | "theme"
  | "fontFamily";

/** Holds the copy of the config that the Settings window edits, and the live values it changes before Save. */
export function createSettingsDraft() {
  const copy = shallowRef<Config | null>(null);
  const isImported = shallowRef(false);
  let live: Config | null = null;
  let replaced: Partial<Pick<Config, PreviewKey>> = {};

  return {
    copy,
    /** Whether `replace` put another config in place of the copy. */
    isImported,
    open(config: Config) {
      const draft: Config = JSON.parse(JSON.stringify(config));
      live = config;
      isImported.value = false;
      copy.value = reactive(draft);
    },
    /** Edits another config in place of the open copy. The live config stays until Save. */
    replace(config: Config) {
      if (live === null) return;
      isImported.value = true;
      copy.value = reactive(config);
    },
    /** Writes the value into the live config too, so the open window uses it before Save. */
    preview<K extends PreviewKey>(key: K, value: Config[K]) {
      if (live === null) return;
      if (!(key in replaced)) replaced[key] = live[key];
      live[key] = value;
    },
    /** Takes the config that a save made from the copy while the window stays open. */
    saved(current: Config) {
      live = current;
      replaced = {};
    },
    /** Puts back the live values that `preview` replaced, unless Save or a reload has replaced the config. */
    close(current: Config) {
      if (current === live) Object.assign(current, replaced);
      live = null;
      replaced = {};
      isImported.value = false;
      copy.value = null;
    },
  };
}

export const settingsDraft = createSettingsDraft();
