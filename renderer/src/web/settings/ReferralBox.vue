<template>
  <div :class="$style.box">
    <div :class="$style.text">
      <i18n-t keypath="referral.steps" tag="p">
        <template #code
          ><button
            class="font-bold whitespace-nowrap"
            :title="t('referral.copy')"
            @click="copy"
          >
            {{ REFERRAL_CODE
            }}<i
              class="ml-1 fa-fw"
              :class="copied ? 'fas fa-check' : 'far fa-copy'"
            /></button
        ></template>
        <template #link
          ><a class="border-b" :href="REFERRAL_URL" target="_blank">{{
            REFERRAL_URL
          }}</a></template
        >
      </i18n-t>
      <p class="text-gray-400">{{ t("referral.details") }}</p>
    </div>
    <button class="px-2 bg-gray-800 rounded" @click="$emit('hide')">
      {{ t("referral.hide") }}
    </button>
  </div>
</template>

<script lang="ts">
import { defineComponent, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { copyReferralCode, REFERRAL_CODE, REFERRAL_URL } from "./referral";

/** The box under the Settings window that asks players without a referral code to use the author's. */
export default defineComponent({
  emits: ["hide"],
  setup() {
    const { t } = useI18n();
    const copied = ref(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    onUnmounted(() => {
      clearTimeout(timer);
    });

    async function copy() {
      if (!(await copyReferralCode())) return;
      copied.value = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        copied.value = false;
      }, 2000);
    }

    return { t, copied, copy, REFERRAL_CODE, REFERRAL_URL };
  },
});
</script>

<style lang="postcss" module>
.box {
  @apply bg-gray-900 text-gray-100 rounded border border-gray-600;
  @apply flex items-center gap-2 px-2 py-1;
  box-shadow: 0 0 0.4rem rgb(160 174 192 / 30%);

  &:global {
    animation-name: referralGlow;
    animation-duration: 3s;
    animation-iteration-count: 5;
  }
}

.text {
  @apply grow text-center;
  text-wrap: balance;
}

/* The patrons need the room below a window this low */
@media (max-height: 52rem) {
  .box {
    display: none;
  }
}

@keyframes :global(referralGlow) {
  50% {
    box-shadow: 0 0 0.7rem rgb(160 174 192 / 55%);
  }
}
</style>
