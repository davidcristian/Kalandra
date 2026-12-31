<template>
  <div class="max-w-xl p-2">
    <div class="mb-4">{{ t(":intro") }}</div>
    <div
      v-for="(step, index) of steps"
      :key="step.id"
      class="mb-2 rounded border border-gray-700"
    >
      <button
        class="flex w-full items-baseline gap-x-2 p-2 text-left"
        :aria-expanded="step.id === opened"
        @click="opened = step.id === opened ? null : step.id"
      >
        <i
          class="w-4"
          :class="
            step.isDone
              ? 'fas fa-check text-green-500'
              : 'far fa-circle text-gray-600'
          "
        ></i>
        <span class="flex-1">{{ index + 1 }}. {{ t(step.title) }}</span>
        <span v-if="step.isDone" class="text-gray-500">{{ t(":done") }}</span>
      </button>
      <div v-if="step.id === opened" class="px-2 pb-2">
        <component
          :is="step.component"
          :config="config"
          @open-page="$emit('open-page', $event)"
        />
        <div class="flex justify-end">
          <button class="btn" @click="goOn">
            {{ t(step.isDone ? ":next" : ":skip") }}
          </button>
        </div>
      </div>
    </div>
    <div v-if="opened === null" class="p-2">
      {{ t(isAllDone ? ":all_done" : ":come_back") }}
    </div>
    <div v-if="!config.autoSaveSettings" class="p-2 text-orange-400">
      {{ t(":save_needed") }}
    </div>
  </div>
</template>

<script lang="ts">
import {
  type Component,
  computed,
  defineComponent,
  shallowRef,
  watch,
} from "vue";
import SetupTab from "@/web/appraiser/SetupTab.vue";
import { isPrivateLeague, useLeagues } from "@/web/background/Leagues";
import { useI18nNs } from "@/web/i18n";
import type { SettingsPage } from "@/web/settings/menu";
import { configProp } from "@/web/settings/utils";
import LeagueAndAccount from "@/web/price-check/LeagueAndAccount.vue";
import SetupExtension from "./SetupExtension.vue";
import SetupLogin from "./SetupLogin.vue";
import SetupOverlays from "./SetupOverlays.vue";
import { doneSteps, nextStep, type StepId, STEPS } from "./setup-steps";
import { useSiteSignIn } from "./site-sign-in";

const PAGES: Record<StepId, { title: string; component: Component }> = {
  extension: { title: ":extension", component: SetupExtension },
  login: { title: ":login", component: SetupLogin },
  account: { title: ":account", component: LeagueAndAccount },
  overlays: { title: ":overlays", component: SetupOverlays },
  tab: { title: ":tab", component: SetupTab },
};

/** The guided setup: what a search needs, and the prices over the game, one step after the other. */
export default defineComponent({
  name: "setup.name",
  props: configProp(),
  emits: { "open-page": (page: SettingsPage) => typeof page === "string" },
  setup(props) {
    const { t } = useI18nNs("setup");
    const leagues = useLeagues();
    const { link } = useSiteSignIn();
    const done = computed(() => doneSteps(props.config, link()));
    const opened = shallowRef<StepId | null>(nextStep(done.value));

    // The list of leagues can load after the copy of the settings that this page edits
    watch(
      leagues.selectedId,
      (id) => {
        const saved = props.config.leagueId ?? "";
        const isListed = leagues.list.value.some(({ id }) => id === saved);
        if (id && !isListed && !isPrivateLeague(saved)) {
          props.config.leagueId = id;
        }
      },
      { immediate: true },
    );

    return {
      t,
      opened,
      steps: computed(() =>
        STEPS.map((id) => ({ id, isDone: done.value[id], ...PAGES[id] })),
      ),
      isAllDone: computed(() => nextStep(done.value) === null),
      goOn() {
        opened.value = nextStep(done.value, opened.value ?? undefined);
      },
    };
  },
});
</script>
