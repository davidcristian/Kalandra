/** Works out an estimated value, its range and how reliable it is from the listings of a trade search. */

import {
  DivCurrency,
  displayRounding,
  usePoeninja,
} from "@/web/background/Prices";

export interface PricedListing {
  priceDivines?: number;
  accountName: string;
  isMine: boolean;
  isInstantBuyout: boolean;
  /** When the trade site listed it at this price, in milliseconds since 1970. */
  listedAt: number;
}

export type Reliability = "high" | "medium" | "low";

/** The `app_i18n.json` key and the text color of each reliability, as the estimated value line shows them. */
export const RELIABILITY_TEXT: Record<
  Reliability,
  { key: string; class: string }
> = {
  high: { key: "trade_result.reliability_high", class: "text-green-500" },
  medium: { key: "trade_result.reliability_medium", class: "text-yellow-500" },
  low: { key: "trade_result.reliability_low", class: "text-orange-500" },
};

export interface SuggestedPrice {
  /** The estimated value, in Divine Orbs. */
  price: number;
  low: number;
  high: number;
  reliability: Reliability;
  /** How many sellers the price counts, one listing each. */
  sellers: number;
  /** How many sellers were left out as likely price fixing. */
  leftOut: number;
}

/** A listing that is not instant buyout and costs less than this share of the median is likely price fixing. */
const PRICE_FIXING_SHARE = 0.4;
const MIN_SELLERS = 3;
/** A search that matches more listings than this is broad, and its cheapest are often worse items than the user's. */
const BROAD_SEARCH = 1000;
const HOUR = 60 * 60 * 1000;
/** Shares of the listings' weight, from the cheapest on: the start of the range, the price and the end of the range. */
const SHARES = { low: 0.1, price: 0.25, high: 0.5 };

/** Returns the value of a listing price in Divine Orbs, or undefined when the price file has no rate for it. */
export function inDivines(
  price: { amount: number; currency: string } | undefined,
  rate: { primaryValue: number } | null,
): number | undefined {
  if (!price || price.amount <= 0) return undefined;
  if (price.currency === "divine") return price.amount;
  return rate ? rate.primaryValue * price.amount : undefined;
}

/**
 * Returns the price where a quarter of the sellers, by weight, ask as much or less, or null for fewer than three sellers
 * after the cleaning. An older listing weighs more, since no one bought it at its price. `matched` is how many
 * listings the search found, of which `listings` are the cheapest.
 */
export function suggestPrice(
  listings: readonly PricedListing[],
  matched = listings.length,
  now = Date.now(),
): SuggestedPrice | null {
  const cheapest = new Map<string, Ask>();
  for (const listing of listings) {
    const price = listing.priceDivines;
    if (listing.isMine || price === undefined || price <= 0) continue;
    const other = cheapest.get(listing.accountName);
    if (other && other.price <= price) continue;
    cheapest.set(listing.accountName, {
      price,
      // A time that cannot be read counts as new
      age: Math.max(0, now - listing.listedAt) || 0,
      isInstantBuyout: listing.isInstantBuyout,
    });
  }

  const sellers = [...cheapest.values()].sort((a, b) => a.price - b.price);
  const median = sellers.at(Math.floor(sellers.length / 2))?.price ?? 0;
  const kept = sellers.filter(
    ({ isInstantBuyout, price }) =>
      isInstantBuyout || price >= median * PRICE_FIXING_SHARE,
  );
  if (kept.length < MIN_SELLERS) return null;

  const priceAt = weightedPrices(kept);
  // Never the cheapest seller alone
  const price = Math.max(priceAt(SHARES.price), kept[1].price);
  const low = Math.min(priceAt(SHARES.low), price);
  const high = Math.max(priceAt(SHARES.high), price);
  return {
    price,
    low,
    high,
    reliability: reliability(kept.length, high / low, matched),
    sellers: kept.length,
    leftOut: sellers.length - kept.length,
  };
}

/** The cheapest listing of one seller. */
interface Ask {
  price: number;
  age: number;
  isInstantBuyout: boolean;
}

/** Returns a function that gives the price up to which the asks have this share of the weight. */
function weightedPrices(asks: readonly Ask[]): (share: number) => number {
  // What is old depends on the item: one that sells within the hour has no listing from yesterday
  const ages = asks.map(({ age }) => age).sort((a, b) => a - b);
  const typicalAge = ages[Math.floor(ages.length / 2)];
  const halfWeightAge = Math.min(Math.max(typicalAge, HOUR / 4), 12 * HOUR);
  const weights = asks.map(({ age }) => age / (age + halfWeightAge));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return (share) => {
    let sum = 0;
    const at = weights.findIndex((weight) => (sum += weight) >= total * share);
    return asks[Math.max(at, 0)].price;
  };
}

// From this share of a Chaos Orb on, a value is written as one
const ONE_CHAOS = 0.95;

/**
 * Writes the price and each end of the range in the most valuable of Divine, Chaos and Exalted Orbs that it is worth
 * about one of, and never in Exalted Orbs when the core currency is the Chaos Orb.
 */
export function suggestedPriceText(
  suggested: Pick<SuggestedPrice, "price" | "low" | "high">,
): {
  price: string;
  range: string;
} {
  const { autoCurrency, findPriceByQuery, xchgRateCurrency } = usePoeninja();
  const oneChaos = findPriceByQuery({ ns: "ITEM", name: "Chaos Orb" });
  const inOrbs = (divines: number) => {
    const { min, currency } = autoCurrency(divines);
    const chaos = divines / (oneChaos?.primaryValue ?? NaN);
    // Early in a league a Chaos Orb can be worth less than an Exalted Orb
    if (currency === "exalted" && chaos >= ONE_CHAOS && chaos < min) {
      return { amount: displayRounding(Math.max(1, chaos)), abbrev: "c" };
    }
    const abbrev =
      currency === "div"
        ? DivCurrency.abbrev
        : (xchgRateCurrency.value?.abbrev ?? "");
    return { amount: displayRounding(min), abbrev };
  };
  const price = inOrbs(suggested.price);
  const low = inOrbs(suggested.low);
  const high = inOrbs(suggested.high);
  const highText = `${high.amount} ${high.abbrev}`;
  const lowText =
    low.abbrev === high.abbrev ? low.amount : `${low.amount} ${low.abbrev}`;
  const isOnePrice = low.abbrev === high.abbrev && low.amount === high.amount;
  return {
    price: `${price.amount} ${price.abbrev}`,
    range: isOnePrice ? highText : `${lowText} ~ ${highText}`,
  };
}

/** A rate is not exact, so 1 to 3 orbs of a currency can come out as a little more than three times. */
const ROUNDING = 1e-9;

/** The limits come from a simulated market, where the number of sellers counts far more than how close they are. */
function reliability(
  sellers: number,
  spread: number,
  matched: number,
): Reliability {
  const isWithin = (limit: number) => spread <= limit + ROUNDING;
  if (sellers >= 15 && isWithin(1.25) && matched <= BROAD_SEARCH) return "high";
  if (sellers >= 8 && isWithin(3)) return "medium";
  return "low";
}
