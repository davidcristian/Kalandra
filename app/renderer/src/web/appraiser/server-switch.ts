import { shallowRef } from "vue";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import { PRICE_HOST } from "@/web/background/price-source";

/** The file with which the maintainer turns the appraiser off in every installed app. */
export const SWITCH_URL = `${PRICE_HOST}/prices/switches.json`;

/** The time between two looks at the file, and after a look that failed. */
export const CHECK_MS = 10 * 60_000;
export const RETRY_MS = 60_000;
/** How long the last answer counts while the server cannot be reached. */
export const VALID_MS = 30 * 60_000;

/** Returns whether the file turns the appraiser on. Anything but `true` leaves it off. */
function readsOn(file: unknown): boolean {
  return (
    typeof file === "object" &&
    file !== null &&
    "appraiser" in file &&
    file.appraiser === true
  );
}

/** Creates the state of the server's switch, which is off until the server says that it is on. */
export function createServerSwitch() {
  const isOn = shallowRef(false);
  /** When the server last answered, or null. */
  const answeredAt = shallowRef<number | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let runId = 0;

  const isFresh = () =>
    answeredAt.value !== null && Date.now() - answeredAt.value < VALID_MS;

  /** Returns what the server says, or null when it gave no answer. A missing file is an answer. */
  async function ask(): Promise<boolean | null> {
    try {
      const response = await Host.proxy(SWITCH_URL, { cache: "no-store" });
      if (response.status === 404) return false;
      if (response.ok) return readsOn(await response.json());
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logToMain("warn", `[appraiser] Cannot read the switch: ${message}`);
      return null;
    }
  }

  async function check(): Promise<void> {
    const id = ++runId;
    clearTimeout(timer);
    const answer = await ask();
    if (id !== runId) return;
    if (answer !== null) {
      answeredAt.value = Date.now();
      isOn.value = answer;
    } else if (!isFresh()) {
      isOn.value = false;
    }
    timer = setTimeout(
      () => {
        void check(); // ask() handles its own failure
      },
      answer === null ? RETRY_MS : CHECK_MS,
    );
  }

  return {
    answeredAt,
    /** Returns whether the server's last answer was on and is not too old. */
    isAllowed: () => isOn.value && isFresh(),
    check,
    /** Forgets the answer and asks no more. */
    stop() {
      runId++;
      clearTimeout(timer);
      isOn.value = false;
      answeredAt.value = null;
    },
  };
}
