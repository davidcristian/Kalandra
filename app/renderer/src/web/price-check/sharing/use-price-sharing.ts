/** What the user's account shares, and how the user changes it. The website has the state, and main asks for it. */

import { computed, ref, shallowRef, watch } from "vue";
import {
  PRICE_SHARING_ROUTE,
  type PriceSharing,
  DAYS_ROUTE,
} from "@ipc/price-sharing";
import { Host } from "@/web/background/IPC";
import { ownFetch } from "@/web/background/own-server";
import { FROM_PAGE, readPriceSharing } from "./price-sharing-state";

/** The website has another text than the one that the user agreed to. */
const OTHER_TEXT = 409;
/** The account may not do this now, or sent too many requests. */
const REFUSALS = [403, 429];

/** The website did not answer or did not accept a change, takes no price checks, or the role of the account is too low, as in its first days. */
export type Problem = "failed" | "refused" | "closed" | "role" | "new-account";

export function usePriceSharing() {
  const state = shallowRef<PriceSharing | null>(null);
  /** What went wrong with the last request, or null. */
  const fault = ref<"failed" | "refused" | null>(null);
  let isLoading = false;
  /** The routes of the checkboxes whose last click still runs. */
  const changing = new Set<string>();
  let loads = 0;
  /** Whether the account changed since the last load began. */
  let mustLoad = false;

  const signedIn = computed(() => {
    const { value: account } = Host.account;
    return account.status === "signed-in" ? account : null;
  });

  async function load(): Promise<void> {
    mustLoad = false;
    if (signedIn.value === null) return;
    loads += 1;
    const load = loads;
    const loaded = await readPriceSharing();
    if (load !== loads) return;
    state.value = loaded;
    fault.value = loaded === null ? "failed" : null;
  }

  /** Runs `work`. A failure shows in the setting, and main has logged its reason. */
  async function attempt(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      console.warn("[price-sharing] Cannot reach main:", error);
      fault.value = "failed";
    }
  }

  /** Loads unless a load or a change still runs, which then loads again when the account changed meanwhile. */
  async function reload(): Promise<void> {
    if (isLoading || changing.size > 0) return;
    isLoading = true;
    await attempt(load);
    isLoading = false;
    if (mustLoad) void reload(); // It shows its own failure
  }

  /**
   * Runs a click on the checkbox of `route` unless an earlier one on it still runs. It waits for no load, which the same click can
   * start, and for no click on the other checkbox: each loads after its change, and the last load counts.
   */
  async function runClick(
    route: string,
    work: () => Promise<void>,
  ): Promise<void> {
    if (changing.has(route)) return;
    changing.add(route);
    await attempt(work);
    changing.delete(route);
    if (mustLoad) void reload(); // As above
  }

  /** Agrees to the text that the setting shows, or takes the yes to it back. */
  async function change(
    route: `/${string}`,
    { isOn, agreement }: Pick<PriceSharing, "isOn" | "agreement">,
  ): Promise<void> {
    const { ok, status } = await ownFetch(
      isOn ? route : `${route}?version=${agreement.version}`,
      { method: isOn ? "DELETE" : "PUT", headers: FROM_PAGE },
    );
    // It also gets the new text, which the user can then agree to
    await load();
    if (ok || status === OTHER_TEXT || state.value === null) return;
    fault.value = REFUSALS.includes(status) ? "refused" : "failed";
  }

  watch(
    // Single values, since main reports a closed account again after each answer
    [
      () => signedIn.value !== null,
      () => signedIn.value?.account?.sharing,
      () => signedIn.value?.account?.role,
      () => signedIn.value?.account?.mustAnswer,
    ],
    ([isSignedIn]) => {
      if (isSignedIn) {
        mustLoad = true;
        void reload(); // As above
        return;
      }
      loads += 1;
      state.value = null;
      fault.value = null;
    },
    { immediate: true },
  );

  /** Whether the website takes a yes of the account to either text now. */
  const canAgree = computed(() => {
    const mustAnswer = signedIn.value?.account?.mustAnswer === true;
    return state.value?.blocked === null && !mustAnswer;
  });
  /** Whether the user can turn the sharing on or off now, or try again to reach the website. */
  const canChange = computed(() => {
    if (state.value === null) return fault.value === "failed";
    return state.value.isOn || canAgree.value;
  });
  /** Whether the user can turn the count of the days on or off now, which does not need the sharing. */
  const canChangeDays = computed(() => {
    if (!state.value?.days) return false;
    return state.value.days.isOn || canAgree.value;
  });

  return {
    state,
    isSignedIn: computed(() => signedIn.value !== null),
    canChange,
    canChangeDays,
    /** Why the user cannot agree to either text now, or null. */
    problem: computed((): Problem | null => {
      if (fault.value === "failed") return "failed";
      const blocked = state.value?.blocked ?? null;
      const isNew = signedIn.value?.account?.role === "Unverified";
      // The reason says more than that the website refused
      return blocked === "role" && isNew
        ? "new-account"
        : (blocked ?? fault.value);
    }),
    /** Loads again, since the user can have changed something on the website. */
    reload,
    /** Agrees to the text that the setting shows, or stops the sharing. */
    async toggle(): Promise<void> {
      await runClick(PRICE_SHARING_ROUTE, async () => {
        if (!canChange.value) return;
        if (state.value === null) {
          await load();
          return;
        }
        await change(PRICE_SHARING_ROUTE, state.value);
      });
    },
    /** Does the same for the count of the days. */
    async toggleDays(): Promise<void> {
      await runClick(DAYS_ROUTE, async () => {
        if (!canChangeDays.value || !state.value?.days) return;
        await change(DAYS_ROUTE, state.value.days);
      });
    },
  };
}
