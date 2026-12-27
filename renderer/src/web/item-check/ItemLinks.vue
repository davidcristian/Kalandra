<template>
  <button class="btn flex-1" @click="openWiki(item)">wiki</button>
  <button class="btn flex-1" @click="openPoedb(item)">poedb</button>
  <button
    v-if="showFilterBlade"
    class="btn flex-1"
    @click="openFilterBlade(item)"
  >
    filterblade
  </button>
  <button v-if="showCoE" class="btn flex-1" @click="openCoE(item)">CoE</button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ParsedItem } from "@/parser";
import {
  canOpenCoE,
  canOpenFilterBlade,
  openCoE,
  openFilterBlade,
  openPoedb,
  openWiki,
} from "./hotkeyable-actions";

/** The buttons that open an item on other sites, for a row that Item info and the price check draw. */
const props = defineProps<{ item: ParsedItem }>();

const showFilterBlade = computed(() => canOpenFilterBlade());
const showCoE = computed(() => canOpenCoE(props.item));
</script>
