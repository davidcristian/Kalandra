import {
  createSearchQueue,
  type SearchSources,
} from "@/web/stash-prices/search-queue";

/** A gem of the open panel that the price file does not price. */
export interface GemReward {
  /** The name of the game data in English. */
  name: string;
  /** The gem's level, or undefined when the panel names none. */
  level: number | undefined;
  /** Whether only gems of this very level count, not those of a higher one. */
  exactLevel?: boolean;
  /** Who asked for its search. A gem without it counts as one that the user did not click. */
  askedBy?: "click" | "appraiser";
}

/** Returns a text that names a gem, whoever asked for it, and that no copied item text equals. */
export function gemText({ name, level, exactLevel }: GemReward): string {
  return `${name}|${level ?? ""}|${exactLevel ? "exact" : ""}`;
}

/** Creates the pricer of the panel's gems. */
export function createGemPricer<Reason extends string>(
  sources: Omit<SearchSources<GemReward, Reason>, "keyOf" | "label">,
) {
  return createSearchQueue<GemReward, Reason>({
    ...sources,
    keyOf: gemText,
    label: "an Expedition gem",
  });
}
