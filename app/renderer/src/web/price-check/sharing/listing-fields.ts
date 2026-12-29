/** Which fields of a trade site listing a sample keeps, by the site's names. A new field stays out until it is listed here. */

import type { Fields } from "./pick-fields";

/** A line of the item, such as its quality or a requirement. */
const LINE: Fields = {
  name: "keep",
  values: "keep",
  displayMode: "keep",
  type: "keep",
  progress: "keep",
  suffix: "keep",
  icon: "drop",
};

/** A modifier is a text on some items, and an object on others. */
const MODIFIER: Fields = {
  description: "keep",
  hash: "keep",
  domain: "keep",
  // Which kind of hidden modifier a veiled one is
  image: "keep",
  flags: { "*": "keep" },
  mods: {
    name: "keep",
    tier: "keep",
    level: "keep",
    magnitudes: { hash: "keep", min: "keep", max: "keep" },
  },
};

const EXTENDED: Fields = {
  dps: "keep",
  dps_aug: "keep",
  pdps: "keep",
  pdps_aug: "keep",
  edps: "keep",
  edps_aug: "keep",
  ar: "keep",
  ar_aug: "keep",
  ev: "keep",
  ev_aug: "keep",
  es: "keep",
  es_aug: "keep",
  ward: "keep",
  ward_aug: "keep",
  // By the kind of the modifier, such as "explicit"
  mods: {
    "*": {
      name: "keep",
      tier: "keep",
      level: "keep",
      magnitudes: { hash: "keep", min: "keep", max: "keep" },
    },
  },
  hashes: { "*": "keep" },
};

export const ITEM_FIELDS: { [name: string]: Fields } = {
  // The ID of the item leads to its seller, and players write the notes
  id: "drop",
  note: "drop",
  forum_note: "drop",
  flavourTextNote: "drop",

  name: "keep",
  typeLine: "keep",
  baseType: "keep",
  rarity: "keep",
  frameType: "keep",
  frameTypeId: "keep",
  ilvl: "keep",
  identified: "keep",
  unidentifiedTier: "keep",
  corrupted: "keep",
  doubleCorrupted: "keep",
  duplicated: "keep",
  split: "keep",
  sanctified: "keep",
  unmodifiable: "keep",
  unmodifiableExceptChaos: "keep",
  mutated: "keep",
  fractured: "keep",
  desecrated: "keep",
  forgemarked: "keep",
  veiled: "keep",
  isRelic: "keep",
  foilVariation: "keep",
  stackSize: "keep",
  maxStackSize: "keep",
  support: "keep",
  gemSockets: "keep",
  iconTierText: "keep",
  // The picture can be the only sign of an unidentified unique
  icon: "keep",
  w: "keep",
  h: "keep",

  properties: LINE,
  notableProperties: LINE,
  additionalProperties: LINE,
  tamedBeastProperties: LINE,
  requirements: LINE,
  grantedSkills: { ...LINE, hash: "keep", domain: "keep" },
  extended: EXTENDED,
  sockets: { group: "keep", type: "keep", item: "keep" },
  socket: "keep",

  implicitMods: MODIFIER,
  explicitMods: MODIFIER,
  craftedMods: MODIFIER,
  mutatedMods: MODIFIER,
  enchantMods: MODIFIER,
  runeMods: MODIFIER,
  bondedMods: MODIFIER,
  utilityMods: MODIFIER,
  veiledMods: MODIFIER,
  pseudoMods: MODIFIER,
  desecratedMods: MODIFIER,
  fracturedMods: MODIFIER,
  logbookMods: {
    name: "keep",
    faction: { id: "keep", name: "keep" },
    mods: "keep",
  },
  ultimatumMods: { type: "keep", tier: "keep" },
  incubatedItem: {
    name: "keep",
    level: "keep",
    progress: "keep",
    total: "keep",
    theme: "keep",
  },
  enshrouded: { unique: "keep", progress: "keep", total: "keep" },

  // The search has the league, and the base type decides the texts, the pictures and what a gem needs
  league: "drop",
  realm: "drop",
  verified: "drop",
  descrText: "drop",
  secDescrText: "drop",
  flavourText: "drop",
  gemSkill: "drop",
  gemTabs: "drop",
  gemBackground: "drop",
  weaponRequirements: "drop",
  supportGemRequirements: "drop",
  socketedIcon: "drop",
};
ITEM_FIELDS.socketedItems = ITEM_FIELDS;

export const LISTING_FIELDS: Fields = {
  // Who sells it and where, and what a message or a visit to the seller needs
  account: "drop",
  stash: "drop",
  hideout_token: "drop",
  whisper: "drop",
  whisper_token: "drop",

  method: "keep",
  indexed: "keep",
  fee: "keep",
  price: { type: "keep", amount: "keep", currency: "keep" },
  in_demand: "keep",
};

/** The parts of a listing. The sample has the place of the ID in the search instead. */
export const RESULT_FIELDS: Fields = {
  id: "drop",
  listing: LISTING_FIELDS,
  item: ITEM_FIELDS,
  gone: "keep",
};
