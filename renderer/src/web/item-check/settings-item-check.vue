<template>
  <div
    class="flex flex-col gap-4 p-2"
    :class="hasController ? 'max-w-xl' : 'max-w-md'"
  >
    <binding-labels class="-mb-3" />
    <div class="flex">
      <label class="flex-1">{{ t("item.open_on_wiki") }}</label>
      <binding-input v-model="buttons['open-wiki'].value">
        <hotkey-input v-model="wikiKey" />
      </binding-input>
    </div>
    <div class="flex">
      <label class="flex-1">{{ t("item.open_on_poedb") }}</label>
      <binding-input v-model="buttons['open-poedb'].value">
        <hotkey-input v-model="poedbKey" />
      </binding-input>
    </div>
    <div v-if="showItemImport" class="flex">
      <label class="flex-1">{{ t("item.open_on_craftofexile") }}</label>
      <binding-input v-model="buttons['open-craft-of-exile'].value">
        <hotkey-input v-model="craftOfExileKey" />
      </binding-input>
    </div>
    <div v-if="showItemImport" class="flex">
      <label class="flex-1">{{ t("item.open_in_filterblade") }}</label>
      <binding-input v-model="buttons['open-filterblade'].value">
        <hotkey-input v-model="filterBladeKey" />
      </binding-input>
    </div>
    <div class="flex">
      <label class="flex-1">{{ t("item.find_in_stash") }}</label>
      <binding-input v-model="buttons['search-similar'].value">
        <hotkey-input v-model="stashSearchKey" />
      </binding-input>
    </div>
    <div class="flex">
      <label class="flex-1">{{ t("item.find_same_price") }}</label>
      <select v-model="samePricedType" class="p-1 rounded bg-gray-700 w-32">
        <option value="price">{{ t("item.price") }}</option>
        <option value="both">{{ t("item.price_and_item") }}</option>
      </select>
      <binding-input v-model="buttons['search-same-priced'].value">
        <hotkey-input v-model="samePricedKey" />
      </binding-input>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "item.info",
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  configProp,
  configModelValue,
  requireWidget,
} from "../settings/utils.js";
import type { ItemCheckWidget } from "./widget.js";
import { offersItemImport } from "./item-import";

import HotkeyInput from "../settings/HotkeyInput.vue";
import BindingInput from "../controller/BindingInput.vue";
import BindingLabels from "../controller/BindingLabels.vue";
import { bindingModel, type BindingSlot } from "../controller/bindings";
import { useControllerFields } from "../controller/controller-fields";

const props = defineProps(configProp());

const hasController = useControllerFields();
const buttonsOf = (slot: BindingSlot) =>
  bindingModel(() => props.config.controller, slot);
const buttons = {
  "open-wiki": buttonsOf("open-wiki"),
  "open-poedb": buttonsOf("open-poedb"),
  "open-craft-of-exile": buttonsOf("open-craft-of-exile"),
  "open-filterblade": buttonsOf("open-filterblade"),
  "search-similar": buttonsOf("search-similar"),
  "search-same-priced": buttonsOf("search-same-priced"),
};

const showItemImport = computed(() => offersItemImport(props.config.language));
const wikiKey = configModelValue(
  () => requireWidget<ItemCheckWidget>("item-check", props.config),
  "wikiKey",
);
const poedbKey = configModelValue(
  () => requireWidget<ItemCheckWidget>("item-check", props.config),
  "poedbKey",
);
const craftOfExileKey = configModelValue(
  () => requireWidget<ItemCheckWidget>("item-check", props.config),
  "craftOfExileKey",
);
const filterBladeKey = configModelValue(
  () => requireWidget<ItemCheckWidget>("item-check", props.config),
  "filterBladeKey",
);
const stashSearchKey = configModelValue(
  () => requireWidget<ItemCheckWidget>("item-check", props.config),
  "stashSearchKey",
);
const samePricedKey = configModelValue(
  () => requireWidget<ItemCheckWidget>("item-check", props.config),
  "samePricedKey",
);
const samePricedType = configModelValue(
  () => requireWidget<ItemCheckWidget>("item-check", props.config),
  "samePricedType",
);

const { t } = useI18n();
</script>
