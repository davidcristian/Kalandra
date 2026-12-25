<template>
  <div @mousedown="handleMouseDown">
    <div ref="box" :class="$style.widget" :style="widgetPosition">
      <div
        v-if="title"
        :class="[$style.window, { [$style.titled]: !isTitleHidden }]"
      >
        <app-title-bar
          class="shrink-0 cursor-move rounded-t"
          :class="[$style.title, { invisible: isTitleHidden }]"
          :title="title"
          :closable="false"
          @mousedown="drag"
        />
        <slot :isEditing="isEditing" />
      </div>
      <slot v-else :isEditing="isEditing" />
      <div
        v-if="hideable || !readonly || removable"
        class="absolute px-1"
        :style="actionsPosition"
        style="background: rgba(0, 0, 0, 0.01)"
      >
        <div :class="$style.actionsPanel">
          <button v-if="hideable" @click="hide" :class="$style.action">
            {{ t("widget.hide") }}
          </button>
          <button
            v-if="!readonly"
            @click="toggleEdit"
            :class="[$style.action, { [$style.active]: isEditing }]"
          >
            {{ t("widget.edit") }}
          </button>
          <button
            v-if="removable"
            @mousedown="startRemoveTimer"
            @mouseup="cancelRemoveTimer"
            @mouseleave="cancelRemoveTimer"
            :class="[
              $style.action,
              $style.removable,
              { [$style.removing]: isRemoving },
            ]"
          >
            {{ t("widget.delete") }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, computed, ref } from "vue";
import { injectWidgetManager } from "@/web/overlay/injections";
import { dragTitleBar } from "@/web/ui/drag-title-bar";
import AppTitleBar from "@/web/ui/AppTitlebar.vue";
import { anchorAfterDrag } from "./drag-widget";
import { Widget, Anchor } from "./interfaces";
import { useI18n } from "vue-i18n";

function useRemovable(remove: () => void) {
  const isRemoving = ref(false);
  let tmid: ReturnType<typeof setTimeout> | null = null;

  function startRemoveTimer() {
    isRemoving.value = true;
    tmid = setTimeout(remove, 1000);
  }
  function cancelRemoveTimer() {
    isRemoving.value = false;
    if (tmid !== null) {
      clearTimeout(tmid);
      tmid = null;
    }
  }

  return { startRemoveTimer, cancelRemoveTimer, isRemoving };
}

export default defineComponent({
  components: { AppTitleBar },
  props: {
    config: {
      type: Object as PropType<Widget & { anchor: Anchor }>,
      required: true,
    },
    /** The text of the title bar that moves the widget; a widget without one has a place of its own. */
    title: {
      type: String,
      default: undefined,
    },
    /** For a widget that stays in view while the game is active. */
    hideTitleInGame: {
      type: Boolean,
      default: false,
    },
    readonly: {
      type: Boolean,
      default: false,
    },
    removable: {
      type: Boolean,
      default: true,
    },
    hideable: {
      type: Boolean,
      default: true,
    },
    inlineEdit: {
      type: Boolean,
      default: true,
    },
  },
  setup(props) {
    const wm = injectWidgetManager();

    const widgetPosition = computed(() => {
      const { anchor, wmZorder } = props.config;

      // <top, center, bottom><left, center, right>
      let translate: string | undefined;
      let max = { w: 100, h: 100 };
      if (anchor.pos === "tl") {
        translate = undefined;
        max = { w: 100 - anchor.x, h: 100 - anchor.y };
      } else if (anchor.pos === "tc") {
        translate = "translate(-50%, 0%)";
        max = { w: 2 * Math.min(100 - anchor.x, anchor.x), h: 100 - anchor.y };
      } else if (anchor.pos === "tr") {
        translate = "translate(-100%, 0%)";
        max = { w: anchor.x, h: 100 - anchor.y };
      } else if (anchor.pos === "cr") {
        translate = "translate(-100%, -50%)";
        max = { w: anchor.x, h: 2 * Math.min(100 - anchor.y, anchor.y) };
      } else if (anchor.pos === "br") {
        translate = "translate(-100%, -100%)";
        max = { w: anchor.x, h: anchor.y };
      } else if (anchor.pos === "bc") {
        translate = "translate(-50%, -100%)";
        max = { w: 2 * Math.min(100 - anchor.x, anchor.x), h: anchor.y };
      } else if (anchor.pos === "bl") {
        translate = "translate(0%, -100%)";
        max = { w: 100 - anchor.x, h: anchor.y };
      } else if (anchor.pos === "cl") {
        translate = "translate(0%, -50%)";
        max = { w: 100 - anchor.x, h: 2 * Math.min(100 - anchor.y, anchor.y) };
      } else if (anchor.pos === "cc") {
        translate = "translate(-50%, -50%)";
        max = {
          w: 2 * Math.min(100 - anchor.x, anchor.x),
          h: 2 * Math.min(100 - anchor.y, anchor.y),
        };
      }

      return {
        "top": `${anchor.y}%`,
        "left": `${anchor.x}%`,
        "max-width": `${max.w}%`,
        "max-height": `${max.h}%`,
        "transform": translate,
        "z-index": typeof wmZorder === "number" ? wmZorder : undefined,
      };
    });

    const actionsPosition = computed(() => {
      const { anchor } = props.config;

      if (anchor.x <= 50 && anchor.y <= 50) {
        return {
          top: "0",
          left: "100%",
        };
      }
      if (anchor.x >= 50 && anchor.y <= 50) {
        return {
          top: "0",
          right: "100%",
        };
      }
      if (anchor.x >= 50 && anchor.y >= 50) {
        return {
          bottom: "0",
          right: "100%",
        };
      }
      if (anchor.x <= 50 && anchor.y >= 50) {
        return {
          bottom: "0",
          left: "100%",
        };
      }
    });

    const box = ref<HTMLElement | null>(null);

    /** Moves the widget by its title bar. */
    function drag(e: MouseEvent) {
      const from = box.value?.getBoundingClientRect();
      if (!from) return;
      dragTitleBar(e, (moved) => {
        Object.assign(
          props.config.anchor,
          anchorAfterDrag(from, moved, wm.size.value),
        );
      });
    }

    const isEditing = ref(false);

    const { t } = useI18n();

    return {
      t,
      widgetPosition,
      actionsPosition,
      handleMouseDown() {
        if (props.config.wmId != null) {
          wm.bringToTop(props.config.wmId);
        }
      },
      box,
      drag,
      isEditing,
      // It keeps its space, so that the widget stays in its place
      isTitleHidden: computed(() => props.hideTitleInGame && !wm.active.value),
      hide() {
        wm.hide(props.config.wmId);
      },
      toggleEdit() {
        if (props.inlineEdit) {
          isEditing.value = !isEditing.value;
        } else {
          const settings = wm.widgets.value.find(
            (w) => w.wmType === "settings",
          );
          if (!settings) return;
          wm.setFlag(
            settings.wmId,
            `settings::widget=${props.config.wmId}`,
            true,
          );
          wm.show(settings.wmId);
        }
      },
      ...useRemovable(() => {
        wm.remove(props.config.wmId);
      }),
    };
  },
});
</script>

<style lang="postcss" module>
.widget {
  position: absolute;
  display: flex;

  &:not(:hover):not(:has([data-controller-cursor])) {
    .actionsPanel {
      display: none;
    }
  }
}

.actionsPanel {
  @apply py-1;
  color: #fff;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  flex-direction: column;
  @apply rounded;
}

.action {
  @apply px-1;
  text-align: left;
  white-space: nowrap;

  &:hover {
    background: rgba(255, 255, 255, 0.15);
  }

  &.active {
    background: rgba(0, 0, 0, 0.6);
  }

  &.removable {
    background: linear-gradient(
      to left,
      transparent 50%,
      theme("colors.red.600") 50%
    );
    background-size: 250% 100%;
    background-position: right bottom;
  }

  &.removing {
    background-size: 200% 100%;
    transition: background-position 1s ease-out;
    background-position: left bottom;
  }
}

.window {
  @apply flex flex-col min-h-0 w-full;
}

.titled {
  @apply rounded;
  box-shadow:
    0 1px 3px 0 rgba(0, 0, 0, 0.75),
    0 1px 2px 0 rgba(0, 0, 0, 0.75);
}

.titled > :last-child {
  @apply rounded-t-none;
  box-shadow: none;
}

.title {
  /* A long title does not make the widget wider */
  width: 0;
  min-width: 100%;
}
</style>

<style lang="postcss">
.widget-default-style {
  @apply rounded;
  @apply bg-gray-900;
  box-shadow:
    0 1px 3px 0 rgba(0, 0, 0, 0.75),
    0 1px 2px 0 rgba(0, 0, 0, 0.75);
}
</style>
