/** A finished price check, in the form that Kalandra keeps to train its estimated value. It names no person. */

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [name: string]: Json };

/**
 * What searched the item: the price check window, a click on the item in the stash or on a gem of an Expedition panel, or the
 * appraiser, which needs no click.
 */
export type SampleOrigin = "price-check" | "stash" | "expedition" | "appraiser";

export interface PriceSample {
  version: 1;
  /** Random, and new for each sample. */
  id: string;
  /** Random, and the same for each search with one item in the window. */
  check: string;
  /** 1 for the first search with the item, before the user could change a filter and search again. */
  search: number;
  /** The version of the app. */
  app: string;
  source: SampleOrigin;
  /** The host of the trade site, which gives the language of the listings. */
  site: string;
  /** The language of the item's text. */
  language: string;
  realm: string;
  league: string;
  /** Milliseconds since the site answered the search. */
  age: number;
  item: SampleItem;
  /** The search as it was sent, with its disabled filters. */
  request: Json;
  /** How many listings the site found. `found` has the IDs of the cheapest, 100 at most. */
  total: number;
  inexact: boolean;
  found: string[];
  listings: SampleListing[];
  /** The names of the fields that this version of the app does not know, without their values. */
  unknown: string[];
}

/** The priced item. A field that Kalandra did not read is missing. */
export interface SampleItem {
  /** The name and the base type in English, as in Kalandra's item data. */
  name: string;
  kind: string;
  uniqueBase?: string;
  modifiers: Json[];
  sockets?: Json;
  /** The other fields of `ParsedItem`, by their names there. */
  [field: string]: Json | undefined;
}

/** `at` is the place in `found`. A listing that the app did not ask for is not in the list. */
export type SampleListing =
  /** The site sent nothing, so the listing ended between the search and the request. */
  | { at: number; is: "missing" }
  /** The user's own listing. */
  | { at: number; is: "own" }
  | {
      at: number;
      is: "loaded";
      /** Milliseconds since the site sent it. */
      age: number;
      /** The number of the seller in this sample, from 1 in the order of the listings. */
      seller: number;
      status: "online" | "away" | "offline";
      gone: boolean;
      /** The price, the time and the way of the sale, by the site's names. */
      listing: Json;
      /** The item, by the site's names. */
      item: Json;
    };

/** What the window showed with a sample, to check that the sample holds everything that the estimate needs. */
export interface ShownEstimate {
  estimate: Json;
  /** What one of each currency of the listings was worth in Divine Orbs. */
  rates: Record<string, number>;
}

export interface IpcPriceSample {
  name: "CLIENT->MAIN::price-sample";
  payload: { sample: PriceSample; shown: ShownEstimate };
}
