import { createGlobalState } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import {
  MODE_BUTTON,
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
import { requireWidget } from "@/web/settings/utils";
import { useStashDetector } from "@/web/stash-prices/use-stash-detector";
import { useStashHighlights } from "@/web/stash-prices/use-stash-highlights";
import { queueBlocks } from "@/web/stash-prices/queue-block";
import { usesPicture } from "@/web/stash-prices/picture-mode";
import { usePricingMode } from "@/web/stash-prices/use-pricing-mode";
import { useStashReader } from "@/web/stash-prices/use-stash-reader";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import { canCapture } from "./can-capture";
import { openButton } from "./open-button";
import { overlayPrices } from "./price-overlay";
import { readOpenTab, showStashTab } from "./read-open-tab";
import type { ScreenNote } from "./screen-note";
import { useControllerPrices } from "./use-controller-prices";
import { useViewport } from "./viewport";
import { readGameWindow } from "./game-frame";

/** How long the hotkey's note shows. The game took up to 2 seconds to load a hideout after its line in the log. */
export const REMINDER_MS = 5000;

/** How long the note about a key press that showed nothing stays. */
export const RESULT_MS = 8000;

/** How long the note about blocked searches stays after the last one. */
export const BLOCKED_MS = 10_000;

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
  const note = shallowRef<ScreenNote | null>(null);
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  const reading = shallowRef(false);

  const stash = () =>
    requireWidget<StashPricesWidget>("stash-prices", AppConfig());
  const rewardsOn = () => overlayPrices(AppConfig()).expedition && canCapture();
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
      wantsRitual:
        overlayPrices(AppConfig()).ritual && canCapture() && here !== "stash",
      wantsStash: overlayPrices(AppConfig()).stash && here !== "expedition",
    };
  }

  function showNote(next: ScreenNote, duration: number) {
    clearTimeout(noteTimer);
    note.value = next;
    noteTimer = setTimeout(() => {
      note.value = null;
    }, duration);
  }

  function close() {
    detector.hide();
    expedition.hide();
  }

  /** Shows what one picture of the game window holds, and returns the note for one that holds nothing. */
  async function read(): Promise<ScreenNote | null> {
    const { wantsRewards, wantsRitual, wantsStash } = wanted();
    if (!wantsRewards && !wantsRitual && !wantsStash) return null;
    const seesStash =
      overlayPrices(AppConfig()).stash &&
      stash().captureEnabled &&
      canCapture();
    const hadRewards = expedition.rows.value.length > 0;
    const usesFrame = wantsRewards || wantsRitual || (wantsStash && seesStash);
    const frame = usesFrame ? await readGameWindow() : null;
    if (frame && wantsRewards && (await expedition.read(frame))) return null;
    if (frame && wantsRitual && detector.showRitual(frame)) return null;
    // The log can be that of another install, so a frame without the rest is also searched for the stash in a map
    const seen =
      wantsStash || seesStash
        ? showStashTab(seesStash ? frame : null)
        : "no-grid";
    if (seen !== "no-grid" || hadRewards) return null;
    return {
      text:
        wantsRitual || (wantsRewards && wantsStash)
          ? "screen_reading.nothing_found"
          : wantsRewards
            ? "screen_reading.no_panel"
            : "screen_reading.no_tab",
    };
  }

  /** Runs one reading, shows the note that it returns or why it failed, and returns whether it found something. */
  async function runReading(run: () => Promise<ScreenNote | null>) {
    reading.value = true;
    note.value = null;
    try {
      const missing = await run();
      if (missing) showNote(missing, RESULT_MS);
      return missing === null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logToMain("warn", `Cannot read the game window: ${message}`);
      showNote({ text: "screen_reading.failed", error: message }, RESULT_MS);
      return false;
    } finally {
      reading.value = false;
    }
  }

  async function press(byController = false) {
    if (reading.value) return;
    askedByController(false);
    if (detector.state.open) {
      detector.hide();
      return;
    }
    await runReading(async () => {
      const missing = await read();
      askedByController(byController);
      return missing;
    });
  }

  /** Turns the pricing mode on for the tab that is open now, unless that one gets its prices without a click. */
  async function startPricing(canRead: boolean) {
    if (reading.value || pricingMode.isOn.value) return;
    const isRead =
      !canRead ||
      (await runReading(async () =>
        (await readOpenTab()) ? null : { text: "screen_reading.no_tab" },
      ));
    if (isRead) pricingMode.press(MODE_BUTTON);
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
      ? openButton(viewport.value, AppConfig().screenReading.buttonOnRight)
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
    return buttons.length > 0
      ? { buttons, closeOnClick: false, closeOnWheel: "never" }
      : null;
  });

  Host.onEvent("MAIN->CLIENT::widget-action", ({ target, byController }) => {
    if (target === READ_SCREEN_TARGET) void press(byController); // press() handles its own failure
  });
  Host.onEvent("MAIN->CLIENT::last-area", ({ line }) => {
    handleLastArea(line);
  });
  Host.onEvent("MAIN->OVERLAY::close-reading", close);
  Host.onEvent("MAIN->OVERLAY::reading-button", ({ id, canRead }) => {
    if (id === OPEN_BUTTON) {
      void press(); // press() handles its own failure
      return;
    }
    if (id === MODE_BUTTON) {
      void startPricing(canRead); // runReading() handles its failure
      return;
    }
    const clicked = buttonRows.value.find((button) => button.id === id);
    if (clicked) expedition.searchRow(clicked.index);
    else pricingMode.press(id);
  });

  Host.onEvent("MAIN->OVERLAY::item-copied", (copy) => {
    pricingMode.copied(copy);
  });

  watch(queueBlocks, (count) => {
    // Once per start, and a block while the note shows only makes it stay longer
    if (count > 1 && !note.value?.text.startsWith("screen_reading.blocked")) {
      return;
    }
    const config = AppConfig();
    const canSwitch =
      !config.alternativePricing &&
      usesPicture({ ...config, alternativePricing: true });
    showNote(
      {
        text: canSwitch
          ? "screen_reading.blocked_try_alternative"
          : "screen_reading.blocked",
      },
      BLOCKED_MS,
    );
  });
  watch(shown, (payload) => {
    Host.sendEvent({ name: "OVERLAY->MAIN::reading-shown", payload });
  });
  watch(rewardsOn, (on) => {
    if (on) return;
    expedition.hide();
    if (note.value?.text === "screen_reading.press_remnant") note.value = null;
  });
  watch(knownArea, (entered) => {
    close();
    note.value = null;
    const settings = AppConfig().screenReading;
    const hasKey =
      settings.key !== null ||
      boundButtons(AppConfig().controller, "read-screen").length > 0;
    if (entered === null) return;
    if (
      isLogbook(entered) &&
      hasKey &&
      rewardsOn() &&
      !settings.hideRemnantNote
    ) {
      showNote({ text: "screen_reading.press_remnant" }, REMINDER_MS);
    }
    if (!isHideout(entered)) return;
    reader.enterHideout();
    if (hasKey && overlayPrices(AppConfig()).stash && !settings.hideStashNote) {
      showNote({ text: "screen_reading.press_stash" }, REMINDER_MS);
    }
  });

  return { note, button };
});
