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
}

/** Creates the pricer of the panel's gems. */
export function createGemPricer<Reason extends string>(
  sources: Omit<SearchSources<GemReward, Reason>, "keyOf" | "label">,
) {
  return createSearchQueue<GemReward, Reason>({
    ...sources,
    keyOf: ({ name, level, exactLevel }) =>
      `${name}|${level ?? ""}|${exactLevel ? "exact" : ""}`,
    label: "an Expedition gem",
  });
}
