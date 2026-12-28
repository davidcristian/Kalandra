/** Loads what every price needs: the game data, which is a part of the extension, and the price file of a league. */

import { until } from "@vueuse/core";
import { nextTick } from "vue";
import { init } from "@/assets/data";
import { setTradeLists, type TradeLists } from "@/assets/data/trade-lists";
import { usePoeninja } from "@/web/background/Prices";
import { connectParserSettings } from "@/web/parser-settings";
import { useLeagues } from "./app/leagues.ts";
import type { Rates } from "./messages.ts";

const PRICE_FILE_MS = 20_000;

/** The app requests these lists for items that the game data lacks. The extension sends no such request. */
const NO_LISTS: TradeLists = {
  load: async () => null,
  expressInterest: () => undefined,
  items: new Set(),
  stats: new Map(),
  statIds: new Set(),
};

/** Kalandra has no price file for the league, or it did not load. */
export class PriceFileError extends Error {
  override name = "PriceFileError";
}

let game: Promise<void> | null = null;

async function startGame(): Promise<void> {
  setTradeLists(NO_LISTS);
  connectParserSettings();
  await init("en");
}

/** Loads the game data once. */
export async function loadGame(): Promise<void> {
  game ??= startGame();
  try {
    await game;
  } catch (error) {
    game = null;
    throw error;
  }
}

/** Returns how many of a currency one Divine Orb costs, or undefined when the price file does not have it. */
function rateOf(name: string): number | undefined {
  const found = usePoeninja().findPriceByQuery({ ns: "ITEM", name });
  return found && found.primaryValue > 0 ? 1 / found.primaryValue : undefined;
}

/** Loads the prices of a league, and returns its rates. Throws a PriceFileError when there are none. */
export async function loadPrices(league: string): Promise<Rates> {
  await loadGame();
  const { selectedId } = useLeagues();
  const { initialLoading, queuePricesFetch } = usePoeninja();
  if (selectedId.value === league) queuePricesFetch();
  else {
    // usePoeninja() watches the league, and requests the file of a new one after this tick
    selectedId.value = league;
    await nextTick();
  }
  await until(initialLoading).toBe(false, { timeout: PRICE_FILE_MS });
  const [exalted, chaos] = [rateOf("Exalted Orb"), rateOf("Chaos Orb")];
  if (exalted === undefined && chaos === undefined) {
    // Without a league, the next question requests the file again
    selectedId.value = undefined;
    throw new PriceFileError(`There are no prices for ${league}`);
  }
  return {
    ...(exalted !== undefined && { exalted }),
    ...(chaos !== undefined && { chaos }),
  };
}
