import { computed, type WritableComputedRef } from "vue";
import type { Config } from "@/web/Config";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import {
  disableWidget,
  enableWidget,
  findWidget,
  requireWidget,
} from "@/web/settings/utils";
import {
  setStashPricesEnabled,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";

/** Which prices the overlay can show over the game. */
export interface OverlayPrices {
  stash: boolean;
  expedition: boolean;
  ritual: boolean;
}

/** Returns the switches of the three pages, whether or not the price overlay is on. */
function switches(config: Pick<Config, "ritualPrices" | "widgets">) {
  const { widgets, ritualPrices } = config;
  const isOn = (type: string, field: string) =>
    widgets.some(
      (widget) => widget.wmType === type && Reflect.get(widget, field) === true,
    );
  return {
    stash: isOn("stash-prices", "enabled"),
    expedition: isOn("price-check", "expeditionPrices"),
    ritual: ritualPrices,
  };
}

/** Returns which prices are on: those with their own switch on, while the price overlay is on. */
export function overlayPrices(config: Config): OverlayPrices {
  return config.priceOverlay
    ? switches(config)
    : { stash: false, expedition: false, ritual: false };
}

/** Returns the switch of the price overlay. The first time it goes on, with no prices chosen, it turns all of them on. */
export function priceOverlayModel(
  getConfig: () => Config,
): WritableComputedRef<boolean> {
  return computed({
    get: () => getConfig().priceOverlay,
    set: (value: boolean) => {
      const config = getConfig();
      config.priceOverlay = value;
      const priceCheck = requireWidget<PriceCheckWidget>("price-check", config);
      const stash = findWidget<StashPricesWidget>("stash-prices", config);
      if (value && !Object.values(switches(config)).some(Boolean)) {
        priceCheck.expeditionPrices = true;
        config.ritualPrices = true;
        // Stash prices need the estimated value
        if (stash) setStashPricesEnabled(stash, priceCheck.suggestedPrice);
      }
      if (!stash) return;
      // The main button bar has a button for stash prices only while they are on
      if (value && stash.enabled) enableWidget(stash);
      else disableWidget(stash);
    },
  });
}

/** Returns the setting that lets main read the game's log. The price overlay needs it, so it goes off with it. */
export function readLogModel(
  getConfig: () => Config,
): WritableComputedRef<boolean> {
  return computed({
    get: () => getConfig().readClientLog,
    set: (value: boolean) => {
      getConfig().readClientLog = value;
      if (!value) priceOverlayModel(getConfig).value = false;
    },
  });
}

/** Returns the estimated value setting of the price check. The price overlay needs it, so it goes off with it. */
export function suggestedPriceModel(
  getConfig: () => Config,
): WritableComputedRef<boolean> {
  const priceCheck = () =>
    requireWidget<PriceCheckWidget>("price-check", getConfig());
  return computed({
    get: () => priceCheck().suggestedPrice,
    set: (value: boolean) => {
      priceCheck().suggestedPrice = value;
      if (!value) priceOverlayModel(getConfig).value = false;
    },
  });
}

/** Adds the switch of version 63 to a saved config: on when any of the prices is. */
export function addPriceOverlay(
  config: Pick<Config, "ritualPrices"> & {
    priceOverlay?: boolean;
    widgets: Array<Record<string, unknown>>;
  },
): void {
  config.priceOverlay ??= Object.values(
    switches(config as Pick<Config, "ritualPrices" | "widgets">),
  ).some(Boolean);
}
