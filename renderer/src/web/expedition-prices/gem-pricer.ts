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
}

/** Creates the pricer of the panel's gems. */
export function createGemPricer(
  sources: Omit<SearchSources<GemReward>, "keyOf" | "label">,
) {
  return createSearchQueue<GemReward>({
    ...sources,
    keyOf: ({ name, level }) => `${name}|${level ?? ""}`,
    label: "an Expedition gem",
  });
}
