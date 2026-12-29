/** What the user's account shares, and how the user changes it. The website has the state, and main asks for it. */

import { computed, ref, shallowRef, watch } from "vue";
import {
  PRICE_SHARING_ROUTE,
  type PriceSharing,
  SHARED_PRICE_CHECKS_ROUTE,
} from "@ipc/price-sharing";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";

/** The website has another text than the one that the user agreed to. */
const OTHER_TEXT = 409;

/** The website did not answer, takes no price checks, or the role of the account is too low, as in its first days. */
export type Problem = "failed" | "closed" | "role" | "new-account";

export function usePriceSharing() {
  const state = shallowRef<PriceSharing | null>(null);
  /** Whether the user is reading the text that they have to agree to. */
  const isAsking = ref(false);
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
    const response = await window.fetch(
      `${PRICE_SHARING_ROUTE}?${query.toString()}`,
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

  async function change(method: "PUT" | "DELETE", path: string) {
    const { ok, status } = await window.fetch(path, { method });
    await load();
    if (!ok && status !== OTHER_TEXT) failed.value = true;
    return ok;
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
      isAsking.value = false;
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
    isAsking,
    isSignedIn: computed(() => signedIn.value !== null),
    canChange,
    /** Why the user cannot share now, or null. */
    problem: computed((): Problem | null => {
      if (failed.value) return "failed";
      const blocked = state.value?.blocked ?? null;
      const isNew = signedIn.value?.account?.role === "Unverified";
      return blocked === "role" && isNew ? "new-account" : blocked;
    }),
    /** Stops the sharing, or shows the text that the user has to agree to first. */
    async toggle(): Promise<void> {
      await run(async () => {
        if (!canChange.value) return;
        if (state.value === null) await load();
        else if (state.value.isOn) await change("DELETE", PRICE_SHARING_ROUTE);
        else isAsking.value = !isAsking.value;
      });
    },
    async agree(): Promise<void> {
      await run(async () => {
        const version = state.value?.agreement.version;
        if (version === undefined) return;
        const path = `${PRICE_SHARING_ROUTE}?version=${version}`;
        // Another text stays open, so that the user can read the new one
        if (await change("PUT", path)) isAsking.value = false;
      });
    },
    async deleteStored(): Promise<void> {
      await run(async () => {
        await change("DELETE", SHARED_PRICE_CHECKS_ROUTE);
      });
    },
  };
}
