/** What the user's account shares, and how the user changes it. The website has the state, and main asks for it. */

import { computed, ref, shallowRef, watch } from "vue";
import { ACCOUNT_HEADER } from "@ipc/account";
import { PRICE_SHARING_ROUTE, type PriceSharing } from "@ipc/price-sharing";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { ownFetch } from "@/web/background/own-server";

/** Main answers these routes only with the header, which a page of another site cannot send. */
const FROM_PAGE = { [ACCOUNT_HEADER]: "1" };
/** The website has another text than the one that the user agreed to. */
const OTHER_TEXT = 409;

/** The website did not answer, takes no price checks, or the role of the account is too low, as in its first days. */
export type Problem = "failed" | "closed" | "role" | "new-account";

export function usePriceSharing() {
  const state = shallowRef<PriceSharing | null>(null);
  const failed = ref(false);
  const isBusy = ref(false);
  let loads = 0;

  const signedIn = computed(() => {
    const { value: account } = Host.account;
    return account.status === "signed-in" ? account : null;
  });

  async function load(): Promise<void> {
    loads += 1;
    const load = loads;
    const query = new URLSearchParams({ language: AppConfig().language });
    const response = await ownFetch(
      `${PRICE_SHARING_ROUTE}?${query.toString()}`,
      { headers: FROM_PAGE },
    );
    const loaded = response.ok
      ? ((await response.json()) as PriceSharing | null)
      : null;
    if (load !== loads) return;
    state.value = loaded;
    failed.value = loaded === null;
  }

  /** Runs `work` unless other work still runs. A failure shows in the setting, and main has logged its reason. */
  async function run(work: () => Promise<void>): Promise<void> {
    if (isBusy.value) return;
    isBusy.value = true;
    try {
      await work();
    } catch (error) {
      console.warn("[price-sharing] Cannot reach main:", error);
      failed.value = true;
    } finally {
      isBusy.value = false;
    }
  }

  async function change(method: "PUT" | "DELETE", path: `/${string}`) {
    const { ok, status } = await ownFetch(path, {
      method,
      headers: FROM_PAGE,
    });
    // It also gets the new text, which the user can then agree to
    await load();
    if (!ok && status !== OTHER_TEXT) failed.value = true;
  }

  watch(
    () => [signedIn.value !== null, signedIn.value?.account?.sharing],
    ([isSignedIn]) => {
      if (isSignedIn) {
        void run(load); // It shows its own failure
        return;
      }
      loads += 1;
      state.value = null;
      failed.value = false;
    },
    { immediate: true },
  );

  /** Whether the user can turn the sharing on or off now, or try again to reach the website. */
  const canChange = computed(() => {
    if (state.value === null) return failed.value;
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
      if (failed.value) return "failed";
      const blocked = state.value?.blocked ?? null;
      const isNew = signedIn.value?.account?.role === "Unverified";
      return blocked === "role" && isNew ? "new-account" : blocked;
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
