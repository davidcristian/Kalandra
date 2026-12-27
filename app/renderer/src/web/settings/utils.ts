import { computed } from "vue";
import type { PropType } from "vue";
import type { Config } from "@/web/Config";
import type { Widget } from "@/web/overlay/interfaces";

export function configProp<T = undefined>() {
  return {
    config: {
      type: Object as PropType<Config>,
      required: true as const,
    },
    configWidget: {
      type: Object as PropType<T>,
      default: undefined as T | undefined,
    },
  };
}

export function configModelValue<
  ObjectT extends object,
  KeyT extends keyof ObjectT,
>(getObj: () => ObjectT, key: KeyT) {
  return computed<ObjectT[KeyT]>({
    get() {
      return getObj()[key];
    },
    set(value) {
      getObj()[key] = value;
    },
  });
}

export function _configModelValue<
  ObjectT extends object,
  KeyT extends keyof ObjectT,
>(obj: ObjectT, key: KeyT) {
  return {
    get value(): ObjectT[KeyT] {
      return obj[key];
    },
    set value(value: ObjectT[KeyT]) {
      obj[key] = value;
    },
  };
}

export function findWidget<T extends Widget>(type: string, config: Config) {
  return config.widgets.find((w) => w.wmType === type) as T | undefined;
}

/** Returns the first widget of the type, and throws when the config has none. */
export function requireWidget<T extends Widget>(
  type: string,
  config: Config,
): T {
  const widget = findWidget<T>(type, config);
  if (!widget) throw new Error(`The config has no widget of type "${type}"`);
  return widget;
}

export function disableWidget(widget: Widget) {
  widget.wmWants = "hide";
  if (!widget.wmFlags.includes("menu::skip")) {
    widget.wmFlags.push("menu::skip");
  }
}

export function enableWidget(widget: Widget) {
  widget.wmFlags = widget.wmFlags.filter((flag) => flag !== "menu::skip");
}
