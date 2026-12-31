/** What the user's account shares, and how the user changes it. The website has the state, and main asks for it. */

import { computed, ref, shallowRef, watch } from "vue";
import { PRICE_SHARING_ROUTE, type PriceSharing } from "@ipc/price-sharing";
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
  const isBusy = ref(false);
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

  /**
   * Runs `work` unless other work still runs, and then loads when the account changed meanwhile. A failure shows in the
   * setting, and main has logged its reason.
   */
  async function run(work: () => Promise<void>): Promise<void> {
    if (isBusy.value) return;
    isBusy.value = true;
    try {
      await work();
    } catch (error) {
      console.warn("[price-sharing] Cannot reach main:", error);
      fault.value = "failed";
    } finally {
      isBusy.value = false;
      if (mustLoad) void run(load); // It shows its own failure
    }
  }

  async function change(method: "PUT" | "DELETE", path: `/${string}`) {
    const { ok, status } = await ownFetch(path, {
      method,
      headers: FROM_PAGE,
    });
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
        void run(load); // As above
        return;
      }
      loads += 1;
      state.value = null;
      fault.value = null;
    },
    { immediate: true },
  );

  /** Whether the user can turn the sharing on or off now, or try again to reach the website. */
  const canChange = computed(() => {
    if (state.value === null) return fault.value === "failed";
    if (state.value.isOn) return true;
    const mustAnswer = signedIn.value?.account?.mustAnswer === true;
    return state.value.blocked === null && !mustAnswer;
  });

  return {
    state,
    isSignedIn: computed(() => signedIn.value !== null),
    canChange,
    /** Why the user cannot share now, or null. */
    problem: computed((): Problem | null => {
      if (fault.value === "failed") return "failed";
      const blocked = state.value?.blocked ?? null;
      const isNew = signedIn.value?.account?.role === "Unverified";
      // The reason says more than that the website refused
      return blocked === "role" && isNew
        ? "new-account"
        : (blocked ?? fault.value);
    }),
    /** Agrees to the text that the setting shows, or stops the sharing. */
    async toggle(): Promise<void> {
      await run(async () => {
        if (!canChange.value) return;
        if (state.value === null) {
          await load();
          return;
        }
        const { isOn, agreement } = state.value;
        if (isOn) await change("DELETE", PRICE_SHARING_ROUTE);
        else {
          const { version } = agreement;
          await change("PUT", `${PRICE_SHARING_ROUTE}?version=${version}`);
        }
      });
    },
  };
}
