/** Saves the Settings window's copy of the config by itself, a short pause after the last change. */

import { computed, onScopeDispose, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { settingsDraft } from "./draft";
import { applySettings } from "./save-settings";

/** The pause after the last change. A save registers every hotkey again and writes the file. */
export const PAUSE_MS = 500;

const TEXT_FIELD =
  "textarea, input:not([type=checkbox], [type=radio], [type=range])";

/** Returns whether the user is in a text field, whose text can be half typed. */
function isTyping(): boolean {
  return document.activeElement?.matches(TEXT_FIELD) ?? false;
}

/** Returns whether the open window saves by itself, and what the window calls when the user leaves a field or the window. */
export function useAutosave() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hasChanges = false;

  /** Imported settings replace all of the user's, so they wait for Save. */
  const isAutomatic = computed(
    () =>
      settingsDraft.copy.value?.autoSaveSettings === true &&
      !settingsDraft.isImported.value,
  );

  function flush() {
    clearTimeout(timer);
    const copy = settingsDraft.copy.value;
    if (!hasChanges || !copy) return;
    hasChanges = false;
    // The change that turns the setting off is saved too
    const wasAutomatic =
      AppConfig().autoSaveSettings && !settingsDraft.isImported.value;
    if (!isAutomatic.value && !wasAutomatic) return;
    applySettings(copy);
    settingsDraft.saved(AppConfig());
  }

  function wait() {
    clearTimeout(timer);
    timer = setTimeout(flush, PAUSE_MS);
  }

  watch(
    () => settingsDraft.copy.value,
    (copy, before) => {
      clearTimeout(timer);
      hasChanges = copy !== null && copy === before;
      if (hasChanges && !isTyping()) wait();
    },
    // The window can close in the same tick as a change
    { deep: true, flush: "sync" },
  );
  onScopeDispose(() => {
    clearTimeout(timer);
  });

  return {
    isAutomatic,
    flush,
    leaveField() {
      if (hasChanges) wait();
    },
  };
}
