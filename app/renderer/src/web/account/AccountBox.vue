<template>
  <div class="mb-4 flex items-center gap-x-4 rounded bg-gray-900 p-2">
    <div class="flex-1">{{ t(view.text) }}</div>
    <button class="btn shrink-0" @click="act">{{ t(view.button) }}</button>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import type { AccountAction, AccountState } from "@ipc/account";
import { Host } from "@/web/background/IPC";
import { useI18nNs } from "@/web/i18n";

interface View {
  text: string;
  button: string;
  action: AccountAction;
}

function viewOf(state: AccountState): View {
  switch (state.status) {
    case "signed-in":
      return { text: ":signed_in", button: ":sign_out", action: "sign-out" };
    case "waiting":
      return { text: ":waiting", button: ":cancel", action: "cancel" };
    case "signed-out": {
      const text = state.failed ? ":failed" : ":signed_out";
      return { text, button: ":sign_in", action: "sign-in" };
    }
  }
}

/** The box with the user's sign-in to Kalandra's website, which opens in their browser. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("account");
    const view = computed(() => viewOf(Host.account.value));
    return {
      t,
      view,
      act() {
        Host.sendEvent({
          name: "CLIENT->MAIN::account-action",
          payload: { action: view.value.action },
        });
      },
    };
  },
});
</script>
