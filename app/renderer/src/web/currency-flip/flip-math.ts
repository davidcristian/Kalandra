/** The currencies that a flip starts and ends with, by their English names. */
export const BASE_CURRENCIES = [
  "Chaos Orb",
  "Divine Orb",
  "Exalted Orb",
] as const;

/** The market ratio of one direction of a pair: the player gets `wantAmount` of `want` for `haveAmount` of `have`. */
export interface PairRate {
  want: string;
  have: string;
  wantAmount: number;
  haveAmount: number;
}

/** Spends one currency on an item, sells the item for another currency, and turns that back into the first. */
export interface Flip {
  start: string;
  item: string;
  end: string;
  /** How many of the item one `start` buys. */
  bought: number;
  /** How many of `end` those items sell for. */
  sold: number;
  /** How many of `start` the sale is worth. */
  back: number;
  /** The gain as a share of what was spent, below 0 for a loss. */
  margin: number;
  /** Where the rate that turns `end` back into `start` is from. */
  baseSource: RateSource;
}

/** The ratio of that direction, the one of the opposite direction, or the price file. */
export type RateSource = "read" | "opposite" | "hourly";

export type FlipResult = "worth-it" | "marginal" | "loss" | "check";

// Below this margin, the gold cost and the spread usually take the gain
const WORTH_IT = 0.03;
// No pair of the market stays this far apart, so a ratio was read wrong or nobody fills it
const TOO_GOOD = 0.5;

/** The value of one of a currency in the price file, or undefined without one. */
type ValueOf = (currency: string) => number | undefined;

export function isBase(name: string): boolean {
  return BASE_CURRENCIES.some((currency) => currency === name);
}

/** Returns how many of `want` one `have` gives, or null when that direction was not read. The opposite one has another ratio. */
function readRate(
  rates: readonly PairRate[],
  want: string,
  have: string,
): number | null {
  const own = rates.find((rate) => rate.want === want && rate.have === have);
  return own ? own.wantAmount / own.haveAmount : null;
}

/** Returns how many of `start` one `end` gives: from its own ratio, else about, from the opposite one or the price file. */
export function baseRate(
  end: string,
  start: string,
  rates: readonly PairRate[],
  valueOf: ValueOf,
): { rate: number; source: RateSource } | null {
  const read = readRate(rates, start, end);
  if (read !== null) return { rate: read, source: "read" };
  const opposite = readRate(rates, end, start);
  if (opposite !== null) return { rate: 1 / opposite, source: "opposite" };
  const rate = (valueOf(end) ?? NaN) / (valueOf(start) ?? NaN);
  return Number.isFinite(rate) && rate > 0 ? { rate, source: "hourly" } : null;
}

/** Returns which trade of an item to read next for a flip, and the currencies that it can be with. */
export function nextTrade(
  item: string,
  rates: readonly PairRate[],
): { side: "buy" | "sell"; currencies: string[] } {
  const buy = rates.find(({ want }) => want === item);
  const sell = rates.find(({ have }) => have === item);
  const read = buy?.have ?? sell?.want;
  return {
    side: buy ? "sell" : "buy",
    currencies: BASE_CURRENCIES.filter(
      (currency) => currency !== item && currency !== read,
    ),
  };
}

/** Returns every flip of an item whose purchase and sale were both read, the best first. */
export function findFlips(
  item: string,
  rates: readonly PairRate[],
  valueOf: ValueOf,
): Flip[] {
  const others = BASE_CURRENCIES.filter((currency) => currency !== item);
  const flips = others.flatMap((start) =>
    others.flatMap((end): Flip[] => {
      if (start === end) return [];
      const bought = readRate(rates, item, start);
      const perItem = readRate(rates, end, item);
      const exchange = baseRate(end, start, rates, valueOf);
      if (bought === null || perItem === null || exchange === null) return [];
      const sold = bought * perItem;
      const back = sold * exchange.rate;
      return [
        {
          start,
          item,
          end,
          bought,
          sold,
          back,
          margin: back - 1,
          baseSource: exchange.source,
        },
      ];
    }),
  );
  return flips.sort((a, b) => b.margin - a.margin);
}

/** Returns an amount of `start` to show a flip with: the least of 1, 2, 5, 10, 20 and so on that buys and sells one or more. */
export function exampleStake({
  bought,
  sold,
}: Pick<Flip, "bought" | "sold">): number {
  const least = 1 / Math.min(bought, sold);
  for (let power = 1; power < 1e9; power *= 10) {
    for (const step of [1, 2, 5]) {
      // A rate such as 1 / 50 is not exact
      if (step * power >= least * (1 - 1e-9)) return step * power;
    }
  }
  return 1;
}

/** Returns a margin in percent with one decimal, as the panel shows it and `flipResult()` names it. */
export function marginPercent(margin: number): number {
  // Adding 0 turns -0 into 0
  return Math.round(margin * 1000) / 10 + 0;
}

export function flipResult({ margin }: Pick<Flip, "margin">): FlipResult {
  const percent = marginPercent(margin);
  if (percent >= TOO_GOOD * 100) return "check";
  if (percent >= WORTH_IT * 100) return "worth-it";
  return percent > 0 ? "marginal" : "loss";
}
