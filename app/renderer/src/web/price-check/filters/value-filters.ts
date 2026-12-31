import { stat } from "@/assets/data";
import {
  ItemCategory,
  itemIsModifiable,
  ItemRarity,
  ParsedItem,
} from "@/parser";
import { hasHighItemLevel, maxUsefulItemLevel } from "./common";
import { FilterTag, ItemFilters, StatFilter } from "./interfaces";
import { VALUABLE_JEWEL_STATS } from "./jewel-stats";
import { mismatchedStats } from "./mismatched-stats";
import { isWaystoneBonus } from "./waystone-modifiers";

const EXPLICIT_TAGS = new Set([
  FilterTag.Explicit,
  FilterTag.Fractured,
  FilterTag.Desecrated,
]);

const ITEM_RARITY = stat("#% increased Rarity of Items found");

const SPIRIT = stat("# to Spirit");

const ATTRIBUTES = new Set([
  stat("# to Strength"),
  stat("# to Dexterity"),
  stat("# to Intelligence"),
]);

const MANA = stat("# to maximum Mana");

// A helmet asks for about the same with Mana as without it
const MANA_SETS_PRICE = new Set([
  ItemCategory.Boots,
  ItemCategory.Gloves,
  ItemCategory.BodyArmour,
]);

// The stats that set most of the price of a rare item or a magic crafting base, at any tier
export const VALUABLE_STATS = new Set([
  stat("# to Level of all Skills"),
  stat("# to Level of all Attack Skills"),
  stat("# to Level of all Spell Skills"),
  stat("# to Level of all Melee Skills"),
  stat("# to Level of all Projectile Skills"),
  stat("# to Level of all Minion Skills"),
  stat("# to Level of all Elemental Skills"),
  stat("# to Level of all Fire Skills"),
  stat("# to Level of all Cold Skills"),
  stat("# to Level of all Lightning Skills"),
  stat("# to Level of all Chaos Skills"),
  stat("# to Level of all Fire Spell Skills"),
  stat("# to Level of all Cold Spell Skills"),
  stat("# to Level of all Lightning Spell Skills"),
  stat("# to Level of all Chaos Spell Skills"),
  stat("# to Level of all Physical Spell Skills"),
  stat("#% increased Critical Damage Bonus"),
  stat("#% to Critical Damage Bonus"),
  stat("#% increased Critical Damage Bonus for Attack Damage"),
  stat("#% increased Critical Spell Damage Bonus"),
  stat("#% increased Critical Hit Chance"),
  stat("#% to Critical Hit Chance"),
  stat("#% increased Critical Hit Chance for Attacks"),
  stat("#% increased Critical Hit Chance for Spells"),
  stat("#% increased Spell Damage"),
  stat("#% increased Elemental Damage"),
  stat("#% increased Fire Damage"),
  stat("#% increased Cold Damage"),
  stat("#% increased Lightning Damage"),
  stat("#% increased Chaos Damage"),
  stat("#% increased Elemental Damage with Attacks"),
  stat("Gain #% of Damage as Extra Fire Damage"),
  stat("Gain #% of Damage as Extra Cold Damage"),
  stat("Gain #% of Damage as Extra Lightning Damage"),
  stat("Gain #% of Damage as Extra Chaos Damage"),
  stat("Gain #% of Damage as Extra Physical Damage"),
  stat("Adds # to # Physical Damage to Attacks"),
  stat("Adds # to # Fire damage to Attacks"),
  stat("Adds # to # Cold damage to Attacks"),
  stat("Adds # to # Lightning damage to Attacks"),
  stat("Adds # to # Chaos Damage to Attacks"),
  stat("#% increased Attack Speed"),
  stat("#% increased Cast Speed"),
  SPIRIT,
  stat("#% of Armour also applies to Elemental Damage"),
  ITEM_RARITY,
]);

function isShownExplicit(filter: StatFilter): boolean {
  return !filter.hidden && EXPLICIT_TAGS.has(filter.tag);
}

function isValuable(filter: StatFilter, item: ParsedItem): boolean {
  return (
    isShownExplicit(filter) &&
    (VALUABLE_STATS.has(filter.statRef) ||
      (item.category === ItemCategory.Jewel &&
        VALUABLE_JEWEL_STATS.has(filter.statRef)))
  );
}

/** Returns true for the item rarity of a rare item's base when a modifier adds more: a buyer pays for the total. */
function isAddedToRarity(
  filter: StatFilter,
  valuable: StatFilter[],
  item: ParsedItem,
): boolean {
  return (
    item.rarity === ItemRarity.Rare &&
    filter.tag === FilterTag.Implicit &&
    filter.statRef === ITEM_RARITY &&
    valuable.some(({ statRef }) => statRef === ITEM_RARITY)
  );
}

/** Returns true for a shown filter that a modifier of the best tier adds to. */
function isBestTier(filter: StatFilter): boolean {
  return (
    !filter.hidden &&
    filter.sources.some((source) => source.modifier.info.tier === 1)
  );
}

/**
 * Returns true for the total of an attribute that one modifier of the best tier gives a rare ring. A total of two
 * modifiers would leave too few listings to compare with.
 */
function isBestRingAttribute(filter: StatFilter, item: ParsedItem): boolean {
  const [source, ...others] = filter.sources;
  return (
    item.rarity === ItemRarity.Rare &&
    item.category === ItemCategory.Ring &&
    filter.tag === FilterTag.Pseudo &&
    isBestTier(filter) &&
    others.length === 0 &&
    ATTRIBUTES.has(source.stat.stat.ref)
  );
}

/** Returns true for the total Mana of a rare armour with Energy Shield that has a Mana modifier of the best tier. */
function isBestArmourMana(filter: StatFilter, item: ParsedItem): boolean {
  return (
    item.rarity === ItemRarity.Rare &&
    item.category !== undefined &&
    MANA_SETS_PRICE.has(item.category) &&
    Boolean(item.armourES) &&
    filter.tag === FilterTag.Pseudo &&
    !filter.hidden &&
    // Intelligence adds to the total too, and its tier says nothing about the Mana
    filter.sources.some(
      ({ modifier, stat: source }) =>
        modifier.info.tier === 1 && source.stat.ref === MANA,
    )
  );
}

/** Searches Spirit from the item's roll up: skills reserve fixed amounts, so an item with a point less sells for much less. */
function searchWholeSpirit({ statRef, roll }: StatFilter): void {
  if (statRef === SPIRIT && roll) roll.min = roll.default.min = roll.value;
}

/** Returns true for a magic jewel, whose one or two modifiers are all that sets its price. */
function isMagicJewel(item: ParsedItem): boolean {
  return (
    item.rarity === ItemRarity.Magic && item.category === ItemCategory.Jewel
  );
}

/** Returns true for a magic item that buyers can craft on. */
function isMagicBase(item: ParsedItem): boolean {
  return (
    item.rarity === ItemRarity.Magic &&
    Boolean(itemIsModifiable(item)) &&
    // A cap of 1 marks a category whose item level does not matter
    maxUsefulItemLevel(item.category) !== 1
  );
}

/** Returns true for a magic item whose item level lets it roll nearly every modifier. */
function isHighLevelBase(item: ParsedItem): boolean {
  return isMagicBase(item) && hasHighItemLevel(item);
}

/** Returns true for a magic item with a high item level or a searched modifier of the best tier, which buyers craft on. */
function isMagicCraftingBase(filters: StatFilter[], item: ParsedItem) {
  return (
    isHighLevelBase(item) ||
    (isMagicBase(item) &&
      filters.some(
        (filter) =>
          isBestTier(filter) && (!filter.disabled || isValuable(filter, item)),
      ))
  );
}

/**
 * Turns on each shown filter of the stats that set most of the price of a rare item or a magic crafting base. Of two
 * kinds of stats on a rare item that builds do not use together, only the better one turns on. Item rarity on a rare
 * item turns on for its base too. Turns on every shown modifier of a magic jewel and every bonus of a rare waystone. A
 * rare item that then has no filter on would be searched among all of its kind, so its modifiers of the best tier turn
 * on. An attribute of the best tier turns on for a rare ring, and the total Mana for rare boots, gloves and body armours
 * with Energy Shield.
 */
export function enableValuableFilters(
  filters: StatFilter[],
  item: ParsedItem,
): void {
  const isCraftingBase = isMagicCraftingBase(filters, item);
  if (isMagicJewel(item)) {
    for (const filter of filters) {
      if (isShownExplicit(filter)) filter.disabled = false;
    }
    return;
  }
  if (item.isVeiled || (item.rarity !== ItemRarity.Rare && !isCraftingBase)) {
    return;
  }
  const valuable = filters.filter((filter) => isValuable(filter, item));
  const leftOut = isCraftingBase ? [] : mismatchedStats(valuable);
  for (const filter of filters) {
    if (
      (valuable.includes(filter) && !leftOut.includes(filter)) ||
      isAddedToRarity(filter, valuable, item) ||
      isBestArmourMana(filter, item) ||
      isWaystoneBonus(filter)
    ) {
      filter.disabled = false;
    }
    searchWholeSpirit(filter);
  }
  // The skill that a wand or staff grants names its base and says nothing about its modifiers
  if (
    !isCraftingBase &&
    filters.every(({ disabled, tag }) => disabled || tag === FilterTag.Skill)
  ) {
    for (const filter of filters) {
      if (isBestTier(filter)) filter.disabled = false;
    }
  }
  // After the check above, since an attribute alone says too little about a ring
  for (const filter of filters) {
    if (isBestRingAttribute(filter, item)) filter.disabled = false;
  }
}

/**
 * Turns on, in the Base item tab of a magic item, the modifiers that `enableValuableFilters` turned on in its Pseudo tab.
 * Not those of a jewel: its search on that tab turns on every modifier.
 */
export function enableValuableOfBase(
  baseItem: StatFilter[],
  pseudo: StatFilter[],
  item: ParsedItem,
): void {
  if (item.rarity !== ItemRarity.Magic || isMagicJewel(item)) return;
  const valuable = new Set(
    pseudo
      .filter((filter) => !filter.disabled && isValuable(filter, item))
      .map(({ statRef }) => statRef),
  );
  for (const filter of baseItem) {
    if (!isShownExplicit(filter) || !valuable.has(filter.statRef)) continue;
    filter.disabled = false;
    searchWholeSpirit(filter);
  }
}

/**
 * Turns on the item level of a magic crafting base without a valuable stat, whose search would otherwise match
 * cheap bases of any level.
 */
export function enableBaseItemLevel(
  filters: ItemFilters,
  stats: StatFilter[],
  item: ParsedItem,
): void {
  if (
    filters.itemLevel &&
    isHighLevelBase(item) &&
    !stats.some((filter) => isValuable(filter, item))
  )
    filters.itemLevel.disabled = false;
}
