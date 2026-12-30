import {
  GEM_NS_NAMES,
  ITEM_BY_TRANSLATED,
  ITEM_NS_NAMES,
  UNIQUE_NS_NAMES,
} from "@/assets/data";
import { type DbQuery, displayRounding } from "@/web/background/Prices";
import {
  buildRewardIndex,
  findRewardName,
  type RewardIndex,
  type RewardText,
} from "./reward-names";

let loaded: { from: typeof ITEM_NS_NAMES; index: RewardIndex } | null = null;

/** Returns the index of every item, unique and gem of the loaded game data, built again after a change of language. */
export function gameDataIndex(): RewardIndex {
  if (loaded?.from === ITEM_NS_NAMES) return loaded.index;
  const names = {
    ITEM: ITEM_NS_NAMES,
    UNIQUE: UNIQUE_NS_NAMES,
    GEM: GEM_NS_NAMES,
  };
  const index = buildRewardIndex((namespace) => names[namespace]());
  loaded = { from: ITEM_NS_NAMES, index };
  return index;
}

/** Returns the price file's query for a reward, or null for one that no item of the game data matches. */
export function rewardQuery(
  index: RewardIndex,
  reward: RewardText,
): DbQuery | null {
  const found = findRewardName(index, reward);
  if (!found) return null;
  const [item, ...others] =
    ITEM_BY_TRANSLATED(found.namespace, found.name) ?? [];
  // Two runes have the same name in Korean, and nothing in the panel's text tells them apart
  if (!item || others.some(({ refName }) => refName !== item.refName)) {
    return null;
  }
  if (item.unique) {
    return {
      ns: found.namespace,
      name: item.refName,
      variant: item.unique.base,
    };
  }
  // The price file has an uncut gem once per level, and the game data once for all levels. A number before a colon is
  // the level of a gem, and part of the name of an item
  const name =
    found.namespace === "ITEM" &&
    !reward.gem &&
    typeof reward.level === "number" &&
    !item.refName.endsWith(")")
      ? `${item.refName} (Level ${reward.level})`
      : item.refName;
  return { ns: found.namespace, name };
}

/** Returns the price of one item in divines, or undefined without one. */
type PriceOf = (query: DbQuery) => number | undefined;

// From this share of a currency on, a value is written as one of it
const ONE = 0.95;

/** Writes a value in divines in the most valuable currency that it is worth at least one of. */
export function priceText(value: number, priceOf: PriceOf): string {
  if (value >= ONE) return `${displayRounding(Math.max(1, value))} div`;
  const chaos = value / (priceOf({ ns: "ITEM", name: "Chaos Orb" }) ?? NaN);
  if (chaos >= ONE) return `${displayRounding(Math.max(1, chaos))} c`;
  const exalted = value / (priceOf({ ns: "ITEM", name: "Exalted Orb" }) ?? NaN);
  return Number.isFinite(exalted)
    ? `${displayRounding(exalted)} ex`
    : `${displayRounding(value)} div`;
}

/** What a row is worth, in divines: the whole stack, or one item of it when its quantity is not known. */
export interface RewardValue {
  value: number;
  each: boolean;
}

/** Returns the value of a reward, or null without a price. */
export function rewardValue(
  index: RewardIndex,
  reward: RewardText,
  priceOf: PriceOf,
): RewardValue | null {
  const query = rewardQuery(index, reward);
  const price = query ? priceOf(query) : undefined;
  if (!query || price === undefined) return null;
  // The panel writes no quantity for a gem or a unique, which is one item
  const quantity = reward.quantity ?? (query.ns === "ITEM" ? null : 1);
  return { value: price * (quantity ?? 1), each: quantity === null };
}
