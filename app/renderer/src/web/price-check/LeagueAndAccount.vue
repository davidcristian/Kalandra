<template>
  <div>
    <div class="mb-2" v-if="!leagues.error.value">
      <div class="flex-1 mb-1">
        {{ t("league") }}
        <button
          class="btn"
          @click="leagues.load"
          :disabled="leagues.isLoading.value"
        >
          {{ t("Refresh") }}
        </button>
      </div>
      <div v-if="leagues.isLoading.value" class="mb-4">
        <i class="fas fa-info-circle text-gray-600"></i>
        {{ t("app.leagues_loading") }}
      </div>
      <template v-else-if="leagues.list.value.length">
        <div class="mb-2 flex flex-col gap-1 items-start whitespace-nowrap">
          <ui-radio
            v-for="league of leagues.list.value"
            :key="league.id"
            v-model="leagueId"
            :value="league.id"
            >{{ league.text }}</ui-radio
          >
        </div>
        <div class="flex gap-x-2 mb-4">
          <div class="text-gray-500">{{ t("settings.private_league") }}</div>
          <input
            v-model.trim="customLeagueId"
            :placeholder="t('settings.private_league_example')"
            class="rounded bg-gray-900 px-1 mb-1 flex-1"
          />
        </div>
      </template>
    </div>
    <ui-error-box v-else class="mb-4">
      <template #name>{{ t("app.leagues_failed") }}</template>
      <p>{{ t("app.leagues_failed_help_alt") }}</p>
      <template #actions>
        <button class="btn" @click="leagues.load">{{ t("Retry") }}</button>
      </template>
    </ui-error-box>
    <div class="mb-2">
      <div class="flex-1 mb-1">{{ t("settings.account_name") }}</div>
      <input
        v-model.trim="accountName"
        placeholder="Name#1234"
        class="rounded bg-gray-900 px-1 block w-full mb-4 font-poe"
      />
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18n } from "vue-i18n";
import UiErrorBox from "@/web/ui/UiErrorBox.vue";
import UiRadio from "@/web/ui/UiRadio.vue";
import { useLeagues } from "../background/Leagues";
import { configModelValue, configProp } from "../settings/utils";

/** The league that the searches use, and the account name of the user. */
export default defineComponent({
  components: { UiErrorBox, UiRadio },
  props: configProp(),
  setup(props) {
    const { t } = useI18n();
    const leagues = useLeagues();
    return {
      t,
      leagues,
      leagueId: configModelValue(() => props.config, "leagueId"),
      customLeagueId: computed<string>({
        get: () =>
          !leagues.list.value.some(
            (league) => league.id === props.config.leagueId,
          )
            ? (props.config.leagueId ?? "")
            : "",
        set: (value) => {
          props.config.leagueId = value;
        },
      }),
      accountName: configModelValue(() => props.config, "accountName"),
    };
  },
});
</script>
