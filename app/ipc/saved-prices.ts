/** The prices that the user's account has on Kalandra's website. The pages ask main for them, since only main has the key. */

/** The path in main's server: a POST asks for prices, and a PUT saves one. */
export const SAVED_PRICES_ROUTE = "/saved-prices";

/** The age up to which a price can be asked for: 7 days, which is also as long as the website keeps one by default. */
export const MOST_HOURS = 7 * 24;

/** A price that a search found, as the website stores it. The numbers are in Divine Orbs, for the whole stack. */
export type SavedPrice =
  | {
      kind: "estimate";
      value: number;
      low: number;
      high: number;
      /** Missing for a unique whose high rolls too few others have. It then has `atLeast`. */
      reliability?: "high" | "medium" | "low";
      atLeast?: true;
    }
  | { kind: "too-few" };

/** An item is a text that names it. Main sends the website only a code of it. */
export interface SavedPricesQuestion {
  items: string[];
  /** How old a price can be. */
  hours: number;
}

export interface SavedPricesAnswer {
  /** The price of each item, in the order of the question. */
  prices: Array<SavedPrice | null>;
}

export interface PriceToSave {
  item: string;
  price: SavedPrice;
}
