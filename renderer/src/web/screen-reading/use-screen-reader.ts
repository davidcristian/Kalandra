import { createGlobalState } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import {
  OPEN_BUTTON,
  READ_SCREEN_TARGET,
  type ReadingButton,
  type ShownReading,
} from "@ipc/screen-reading";
import { AppConfig } from "@/web/Config";
import { boundButtons } from "@/web/controller/bindings";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import {
  isHideout,
  isLogbook,
  isTownOrHideout,
  useClientLog,
} from "@/web/client-log/client-log";
import { buttonRect } from "@/web/expedition-prices/price-place";
import {
  hasButton,
  useExpeditionPrices,
} from "@/web/expedition-prices/use-expedition-prices";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { requireWidget } from "@/web/settings/utils";
import { useStashDetector } from "@/web/stash-prices/use-stash-detector";
import { useStashHighlights } from "@/web/stash-prices/use-stash-highlights";
import { usesPicture } from "@/web/stash-prices/picture-mode";
import { usePricingMode } from "@/web/stash-prices/use-pricing-mode";
import { useStashReader } from "@/web/stash-prices/use-stash-reader";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import { canCapture } from "./can-capture";
import { openButton } from "./open-button";
import { useControllerPrices } from "./use-controller-prices";
import { useViewport } from "./viewport";
import { readGameWindow } from "./game-frame";

/** How long a note shows. The game took up to 2 seconds to load a hideout after its line in the log. */
export const NOTE_MS = 8000;

/** A short text at the right edge of the overlay. */
export interface ScreenNote {
  /** The key of its text. */
  text:
    | "screen_reading.press_stash"
    | "screen_reading.press_remnant"
    | "screen_reading.no_tab"
    | "screen_reading.other_tab"
    | "screen_reading.no_items"
    | "screen_reading.no_panel"
    | "screen_reading.nothing_found"
    | "screen_reading.failed";
  error?: string;
}

/** What the player's area can show, or null when the area is not known. */
type Place = "stash" | "expedition" | null;

/** Returns the app's one handler of the hotkey that reads the game window: one reading per key press, and none without one. */
export const useScreenReader = createGlobalState(() => {
  const { area, handleLastArea } = useClientLog();
  const reader = useStashReader();
  const detector = useStashDetector();
  const expedition = useExpeditionPrices();
  const highlights = useStashHighlights();
  const pricingMode = usePricingMode();
  const viewport = useViewport();
  const askedByController = useControllerPrices();
  // The key for the stash, or what a key press did not find: these go by themselves
  const shortNote = shallowRef<ScreenNote | null>(null);
  // The note that names the key at a Remnant stays until Escape
  const remnantNote = shallowRef(false);
  const note = computed<ScreenNote | null>(
    () =>
      shortNote.value ??
      (remnantNote.value ? { text: "screen_reading.press_remnant" } : null),
  );
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  const reading = shallowRef(false);

  const stash = () =>
    requireWidget<StashPricesWidget>("stash-prices", AppConfig());
  const rewardsOn = () =>
    requireWidget<PriceCheckWidget>("price-check", AppConfig())
      .expeditionPrices &&
    canCapture() &&
    AppConfig().language === "en";
  // The last area stays in `area` after the user turns the log off, so it counts only while the log is read
  const knownArea = () => (AppConfig().readClientLog ? area.value : null);

  function place(): Place {
    const current = knownArea();
    if (current === null) return null;
    return isTownOrHideout(current) ? "stash" : "expedition";
  }

  /** Returns which features can show something where the player is. */
  function wanted() {
    const here = place();
    return {
      wantsRewards: rewardsOn() && here !== "stash",
      wantsRitual: AppConfig().ritualPrices && canCapture() && here !== "stash",
      wantsStash: stash().enabled && here !== "expedition",
    };
  }

  function showNote(next: ScreenNote) {
    clearTimeout(noteTimer);
    shortNote.value = next;
    noteTimer = setTimeout(() => {
      shortNote.value = null;
    }, NOTE_MS);
  }

  function close() {
    detector.hide();
    expedition.hide();
  }

  /** Shows what one picture of the game window holds, and returns the note for one that holds nothing. */
  async function read(): Promise<ScreenNote | null> {
    const { wantsRewards, wantsRitual, wantsStash } = wanted();
    if (!wantsRewards && !wantsRitual && !wantsStash) return null;
    const seesStash = wantsStash && stash().captureEnabled && canCapture();
    const hadRewards = expedition.rows.value.length > 0;
    const usesFrame = wantsRewards || wantsRitual || seesStash;
    const frame = usesFrame ? await readGameWindow() : null;
    if (frame && wantsRewards && (await expedition.read(frame))) return null;
    if (frame && wantsRitual && detector.showRitual(frame)) return null;
    if (!wantsStash) {
      if (hadRewards) return null;
      return {
        text: wantsRitual
          ? "screen_reading.nothing_found"
          : "screen_reading.no_panel",
      };
    }
    const seen = detector.show(seesStash ? frame : null);
    if (seen === "tab") {
      if (!usesPicture()) reader.tabOpened();
      return null;
    }
    if (seen === "no-grid") {
      if (hadRewards) return null;
      return {
        text:
          wantsRewards || wantsRitual
            ? "screen_reading.nothing_found"
            : "screen_reading.no_tab",
      };
    }
    // The items can have changed since the last check
    reader.tabOpened(1);
    return {
      text:
        seen === "no-items"
          ? "screen_reading.no_items"
          : "screen_reading.other_tab",
    };
  }

  async function press(byController = false) {
    if (reading.value) return;
    askedByController(false);
    if (detector.state.open) {
      detector.hide();
      return;
    }
    reading.value = true;
    shortNote.value = null;
    try {
      const missing = await read();
      askedByController(byController);
      if (missing) showNote(missing);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logToMain("warn", `Cannot read the game window: ${message}`);
      showNote({ text: "screen_reading.failed", error: message });
    } finally {
      reading.value = false;
    }
  }

  const buttonRows = computed(() =>
    expedition.rows.value.flatMap((row, index) =>
      hasButton(row) ? [{ row, index, id: `row-${index}` }] : [],
    ),
  );

  const button = computed<ReadingButton | null>(() => {
    const hasWork = Object.values(wanted()).some(Boolean);
    const isShowing = detector.state.open || expedition.rows.value.length > 0;
    return AppConfig().screenReading.showButton &&
      hasWork &&
      !isShowing &&
      !reading.value
      ? openButton(viewport.value)
      : null;
  });

  const shown = computed<ShownReading | null>(() => {
    // The place of the overlay on the screen, which the page's events do not give
    const onScreen = (rect: ReadingButton) => ({
      ...rect,
      x: rect.x + window.screenX,
      y: rect.y + window.screenY,
    });
    if (expedition.rows.value.length > 0) {
      return {
        buttons: buttonRows.value.map(({ row, id }) =>
          onScreen({ id, ...buttonRect(row) }),
        ),
        closeOnClick: true,
        closeOnWheel: "any",
      };
    }
    if (detector.state.open) {
      return {
        buttons: highlights.buttons.value.map(onScreen),
        closeOnClick: false,
        closeOnWheel: "ctrl",
      };
    }
    const buttons = button.value ? [onScreen(button.value)] : [];
    return remnantNote.value || buttons.length > 0
      ? { buttons, closeOnClick: false, closeOnWheel: "never" }
      : null;
  });

  Host.onEvent("MAIN->CLIENT::widget-action", ({ target, byController }) => {
    if (target === READ_SCREEN_TARGET) void press(byController); // press() handles its own failure
  });
  Host.onEvent("MAIN->CLIENT::last-area", ({ line }) => {
    handleLastArea(line);
  });
  Host.onEvent("MAIN->OVERLAY::close-reading", ({ by }) => {
    close();
    if (by === "escape") remnantNote.value = false;
  });
  Host.onEvent("MAIN->OVERLAY::reading-button", ({ id }) => {
    if (id === OPEN_BUTTON) {
      void press(); // press() handles its own failure
      return;
    }
    const clicked = buttonRows.value.find((button) => button.id === id);
    if (clicked) expedition.searchRow(clicked.index);
    else pricingMode.press(id);
  });

  Host.onEvent("MAIN->OVERLAY::item-copied", (copy) => {
    pricingMode.copied(copy);
  });

  watch(shown, (payload) => {
    Host.sendEvent({ name: "OVERLAY->MAIN::reading-shown", payload });
  });
  watch(rewardsOn, (on) => {
    if (on) return;
    expedition.hide();
    remnantNote.value = false;
  });
  watch(knownArea, (entered) => {
    close();
    shortNote.value = null;
    const settings = AppConfig().screenReading;
    const hasKey =
      settings.key !== null ||
      boundButtons(AppConfig().controller, "read-screen").length > 0;
    remnantNote.value =
      entered !== null &&
      isLogbook(entered) &&
      hasKey &&
      rewardsOn() &&
      !settings.hideRemnantNote;
    if (entered === null || !isHideout(entered)) return;
    reader.enterHideout();
    if (hasKey && stash().enabled && !settings.hideStashNote) {
      showNote({ text: "screen_reading.press_stash" });
    }
  });

  return { note, button };
});
