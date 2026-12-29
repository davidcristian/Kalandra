/** A listing as the trade site sends it. */

import type { ItemRarity } from "@/parser";
import type { Account } from "./common";
import type {
  DisplayFrameType,
  TradeNumberColors,
  TradePropType,
} from "./pathofexile-trade";

export interface TradeModMetadata {
  name: string;
  tier: string;
  level: number;
  magnitudes: Array<{ hash: string; min: string; max: string }>;
}

export type TradeModHashes = [string, number[] | null];

export interface TradeDataRichLine {
  name: string;
  values: Array<[string, TradeNumberColors]>;
  displayMode: number;
  type?: TradePropType;
  icon?: string;
}
export interface FetchModInfo {
  name?: string;
  tier?: string;
  level?: number;
  magnitudes: Array<{ min: string; max: string }>;
}

export interface FetchResultMod {
  description: string;
  hash: string;
  mods?: FetchModInfo[];
}

export interface FetchResult {
  id: string;
  item: {
    w: 2;
    h: 3;
    icon: string;
    sockets: Array<{
      group: number;
      type: string;
      // sacred:orange, primal:blue,vivid:yellow, wild:purple
      item?:
        | "rune"
        | "soulcore"
        | "sacredtalisman"
        | "primaltalisman"
        | "vividtalisman"
        | "wildtalisman"
        | "jewel";
    }>;
    fractured?: true;
    name: string;
    typeLine: string;
    baseType: string;
    rarity: ItemRarity;
    frameType?: DisplayFrameType;
    ilvl?: number;
    identified: boolean;
    unidentifiedTier?: number;
    note?: string;
    sanctified?: true;
    duplicated?: true;
    stackSize?: number;
    corrupted?: true;
    doubleCorrupted?: true;
    gemSockets?: string[];
    properties?: TradeDataRichLine[];
    requirements?: TradeDataRichLine[];
    extended?: FetchResultExtended;
    grantedSkills?: TradeDataRichLine[];
    implicitMods?: FetchResultMod[] | string[];
    explicitMods?: FetchResultMod[] | string[];
    craftedMods?: FetchResultMod[] | string[];
    mutatedMods?: FetchResultMod[] | string[];
    enchantMods?: FetchResultMod[] | string[];
    runeMods?: FetchResultMod[] | string[];
    veiledMods?: FetchResultMod[] | string[];
    pseudoMods?: FetchResultMod[] | string[];
    desecratedMods?: FetchResultMod[] | string[];
    fracturedMods?: FetchResultMod[] | string[];
    socketedItems?: FetchResult["item"][];
  };
  listing: {
    indexed: string;
    fee?: number;
    price?: {
      amount: number;
      currency: string;
      type: "~price";
    };
    account: Account;
    in_demand?: boolean;
  };
  gone?: boolean;
}

export interface FetchResultExtended {
  dps?: number;
  pdps?: number;
  edps?: number;
  ar?: number;
  ev?: number;
  es?: number;
  ward?: number;
  dps_aug?: boolean;
  pdps_aug?: boolean;
  edps_aug?: boolean;
  ar_aug?: boolean;
  ev_aug?: boolean;
  es_aug?: boolean;
  ward_aug?: boolean;
  mods?: Record<string, TradeModMetadata[]>;
  hashes?: Record<string, TradeModHashes[]>;
}
