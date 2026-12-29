import { computed, type Ref, shallowRef, watch } from "vue";
import { canCapture } from "@/web/screen-reading/can-capture";
import type { ScreenNote } from "@/web/screen-reading/screen-note";
import type { ItemPlace } from "@/web/stash-prices/picture-items";
import type { ReaderState } from "./reader-state";
import { appraiserWidget } from "./settings";
import { QUICK_MS } from "./stash-reader";
import { isLikelyTab } from "./tab-items";

/** Returns the text for the user's tab when it does not match, or null while a check can still update its listings. */
function textFor(
  { status, lastCheckAt, nextCheckAt }: ReaderState,
  openedAt: number,
): ScreenNote["text"] | null {
  switch (status) {
    case "waiting":
      return (lastCheckAt ?? 0) >= openedAt - QUICK_MS
        ? "appraiser.tab_differs"
        : null;
    case "budget-reached":
    case "error":
      return nextCheckAt === null ? "appraiser.tab_outdated" : null;
    // The reader tries again every 30 seconds, so this status is never old
    case "rate-limited":
      return "appraiser.tab_outdated";
    default:
      return null;
  }
}

/**
 * Returns the note for an open tab that is probably the user's but does not match, at most one each time the hotkey opens
 * it. `shown` has the items of the open tab, or null, and `isMatch()` says whether they match the listings.
 */
export function useTabNote(
  state: ReaderState,
  shown: Readonly<Ref<readonly ItemPlace[] | null>>,
  isMatch: () => boolean,
) {
  const note = shallowRef<ScreenNote | null>(null);
  const openedAt = shallowRef<number | null>(null);
  const text = computed(() => {
    if (!shown.value || openedAt.value === null || isMatch()) return null;
    const next = textFor(state, openedAt.value);
    return next && isLikelyTab(shown.value, state.listings) ? next : null;
  });

  watch(shown, (items, before) => {
    note.value = null;
    // The pricing mode reads a tab that is open already, and then the user prices the items with clicks
    const isOpened = items !== null && before === null;
    openedAt.value = isOpened && canCapture() ? Date.now() : null;
  });
  watch(text, (next) => {
    if (next) note.value ??= { text: next, tab: appraiserWidget().tabName };
  });
  watch(isMatch, (matches) => {
    if (matches) note.value = null;
  });
  return note;
}
