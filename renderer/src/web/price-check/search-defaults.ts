/** The listing type and the buyout currency that a price check starts with. */

import type { ParsedItem } from "@/parser";
import { priceCheckConfig } from "./price-check-config";

export type DefaultListingType = "available" | "securable" | "online" | "any";

export const LISTING_TYPES: ReadonlyArray<{
  value: DefaultListingType;
  label: string;
}> = [
  { value: "available", label: "Instant or Online" },
  { value: "securable", label: "Instant" },
  { value: "online", label: "Online" },
  { value: "any", label: "online_filter.offline_toggle" },
];

/** The buyout currencies of a search, by their ids on the trade site. `null` is any currency. */
export const BUYOUT_CURRENCIES: ReadonlyArray<{
  value: string | null;
  label: string;
}> = [
  { value: null, label: "online_filter.currency_any" },
  { value: "exalted", label: "online_filter.currency_only_exalted" },
  { value: "chaos", label: "online_filter.currency_only_chaos" },
  { value: "divine", label: "online_filter.currency_only_div" },
  { value: "exalted_divine", label: "online_filter.currency_exalted_div" },
];

/** Returns the choices a price check starts with. The same item checked again keeps the currency chosen for it. */
export function searchDefaults(
  { info }: ParsedItem,
  previous?: { item: ParsedItem; currency: string | undefined },
): { currency: string | undefined; listingType: DefaultListingType } {
  const { defaultCurrency, listingType } = priceCheckConfig();
  const isSameItem =
    previous?.item.info.namespace === info.namespace &&
    previous.item.info.refName === info.refName;
  return {
    currency: isSameItem ? previous.currency : (defaultCurrency ?? undefined),
    listingType,
  };
}
