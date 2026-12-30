import { createGlobalState } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { CLIENT_STRINGS } from "@/assets/data";
import { AppConfig } from "@/web/Config";
import { usePoeninja } from "@/web/background/Prices";
import { readText } from "@/web/expedition-prices/read-text";
import { parseReward } from "@/web/expedition-prices/reward-names";
import {
  gameDataIndex,
  rewardQuery,
} from "@/web/expedition-prices/reward-price";
import { canCapture } from "@/web/screen-reading/can-capture";
import { readGameWindow } from "@/web/screen-reading/game-frame";
import { isFlipOn } from "@/web/screen-reading/price-overlay";
import {
  type ReadingFailure,
  readingFailure,
} from "@/web/screen-reading/reading-failure";
import { useViewport } from "@/web/screen-reading/viewport";
import { type ExchangeReading, readExchange } from "./exchange-reader";
import { findFlips, isBase, type PairRate } from "./flip-math";

/** How long a ratio counts after its reading, since the market moves. */
export const KEPT_MS = 15 * 60_000;
/** How long the panel stays without another key press. */
export const SHOWN_MS = 90_000;
const DIVINE = "Divine Orb";
// A ratio this many times off the price file's was probably read wrong
const FAR_OFF = 3;

/** Why the last key press gave no ratio. */
export type FlipProblem =
  | {
      text:
        | "currency_flip.no_exchange"
        | "currency_flip.no_ratio"
        | "currency_flip.no_base"
        | "currency_flip.windows_only";
      error?: string;
    }
  | ReadingFailure;

export interface KeptRate extends PairRate {
  readAt: number;
  /** The league that was set when the key was pressed. */
  leagueId: string | undefined;
  /** Whether the ratio is far from the one of the price file. */
  isFarOff: boolean;
}

/** Returns the English name of the item that a text in the language of the game names, or null when none matches it. */
function itemNamed(text: string): string | null {
  const reward = parseReward(text, CLIENT_STRINGS.EXPEDITION_REWARD);
  const query = rewardQuery(gameDataIndex(), reward);
  return query?.ns === "ITEM" ? query.name : null;
}

/** Returns the app's one check of a currency flip: each key press reads the ratio of the pair that the exchange shows. */
export const useCurrencyFlip = createGlobalState(() => {
  const poeninja = usePoeninja();
  const viewport = useViewport();
  const kept = shallowRef<KeptRate[]>([]);
  const item = shallowRef<string | null>(null);
  const problem = shallowRef<FlipProblem | null>(null);
  const place = shallowRef<ExchangeReading["window"] | null>(null);
  const isShown = shallowRef(false);
  let reading = false;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  // The price file prices each item in Divine Orbs, and has no line for that orb
  const valueOf = (name: string) =>
    name === DIVINE
      ? 1
      : poeninja.findPriceByQuery({ ns: "ITEM", name })?.primaryValue;

  function hide() {
    clearTimeout(hideTimer);
    isShown.value = false;
  }

  function show(missing: FlipProblem | null) {
    problem.value = missing;
    isShown.value = true;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, SHOWN_MS);
  }

  function isFarOff({ want, have, wantAmount, haveAmount }: PairRate) {
    const usual = (valueOf(have) ?? NaN) / (valueOf(want) ?? NaN);
    const off = wantAmount / haveAmount / usual;
    return off > FAR_OFF || off < 1 / FAR_OFF;
  }

  function keep(
    { want, have, ratio }: ExchangeReading,
    leagueId: string | undefined,
  ): FlipProblem | null {
    if (!isBase(want) && !isBase(have)) {
      return { text: "currency_flip.no_base" };
    }
    // A pair of two base currencies gives the rate between them, for the item that is checked
    if (!isBase(want)) item.value = want;
    else if (!isBase(have)) item.value = have;
    else item.value ??= want;
    const others = kept.value.filter(
      (old) =>
        old.want !== want || old.have !== have || old.leagueId !== leagueId,
    );
    kept.value = others;
    if (!ratio) return { text: "currency_flip.no_ratio" };
    const rate = {
      want,
      have,
      wantAmount: ratio.want,
      haveAmount: ratio.have,
    };
    kept.value = [
      { ...rate, leagueId, readAt: Date.now(), isFarOff: isFarOff(rate) },
      ...others,
    ];
    return null;
  }

  async function read(): Promise<FlipProblem | null> {
    if (!canCapture()) return { text: "currency_flip.windows_only" };
    poeninja.queuePricesFetch();
    const { leagueId, language } = AppConfig();
    const found = await readExchange(await readGameWindow(), viewport.value, {
      readText: async (image) => await readText(image),
      itemOf: itemNamed,
      language,
    });
    const now = Date.now();
    kept.value = kept.value.filter(({ readAt }) => now - readAt < KEPT_MS);
    place.value = found?.window ?? null;
    return found
      ? keep(found, leagueId)
      : { text: "currency_flip.no_exchange" };
  }

  /** Reads the pair that the game shows, once per press of the hotkey, and shows its flips. Without a pair it hides them. */
  async function press() {
    if (reading) return;
    reading = true;
    const wasShown = isShown.value;
    try {
      const missing = await read();
      // The player closed the exchange, so the press closes the panel
      if (missing?.text === "currency_flip.no_exchange" && wasShown) hide();
      else show(missing);
    } catch (error) {
      show(readingFailure(error));
    } finally {
      reading = false;
    }
  }

  watch(() => AppConfig().leagueId, hide);
  watch(
    () => isFlipOn(AppConfig()),
    (isOn) => {
      if (!isOn) hide();
    },
  );

  const ofLeague = computed(() =>
    kept.value.filter(({ leagueId }) => leagueId === AppConfig().leagueId),
  );

  /** The ratios of the item's purchases, then of its sales, then between two of the currencies. */
  const rates = computed(() => {
    const isBuy = ({ want }: PairRate) => want === item.value;
    const isSale = ({ have }: PairRate) => have === item.value;
    const others = ofLeague.value.filter(
      (rate) => !isBuy(rate) && !isSale(rate),
    );
    return [
      ...ofLeague.value.filter(isBuy),
      ...ofLeague.value.filter(isSale),
      ...others.filter(({ want, have }) => isBase(want) && isBase(have)),
    ];
  });

  const flips = computed(() => {
    // findPriceByQuery is not reactive, so this reads the load time
    void poeninja.loadedAt.value;
    return item.value === null
      ? []
      : findFlips(item.value, ofLeague.value, valueOf);
  });

  return { isShown, item, rates, flips, problem, place, press, hide };
});
