import { stat } from "@/assets/data";
import {
  ItemCategory,
  itemIsModifiable,
  ItemRarity,
  ParsedItem,
} from "@/parser";
import { maxUsefulItemLevel } from "./common";
import { FilterTag, ItemFilters, StatFilter } from "./interfaces";
import { VALUABLE_JEWEL_STATS } from "./jewel-stats";
import { mismatchedDamage } from "./mismatched-damage";
import { isWaystoneBonus } from "./waystone-modifiers";

const EXPLICIT_TAGS = new Set([
  FilterTag.Explicit,
  FilterTag.Fractured,
  FilterTag.Desecrated,
]);

const ITEM_RARITY = stat("#% increased Rarity of Items found");

const ATTRIBUTES = new Set([
  stat("# to Strength"),
  stat("# to Dexterity"),
  stat("# to Intelligence"),
]);

// The stats that set most of the price of a rare item or a magic crafting base, at any tier
const VALUABLE_STATS = new Set([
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
  stat("# to Spirit"),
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

/** Returns true for a magic jewel, whose one or two modifiers are all that sets its price. */
function isMagicJewel(item: ParsedItem): boolean {
  return (
    item.rarity === ItemRarity.Magic && item.category === ItemCategory.Jewel
  );
}

/** Returns true for a magic item whose item level lets it roll nearly every modifier, so buyers craft on it. */
function isMagicCraftingBase(item: ParsedItem): boolean {
  const usefulLevel = maxUsefulItemLevel(item.category);
  return (
    item.rarity === ItemRarity.Magic &&
    Boolean(itemIsModifiable(item)) &&
    // A cap of 1 marks a category whose item level does not matter
    usefulLevel !== 1 &&
    (item.itemLevel ?? 0) >= usefulLevel - 3
  );
}

/** Returns a filter that limits the search to magic items. */
export function magicRarityFilter(): StatFilter {
  return {
    tradeId: ["item.rarity_magic"],
    text: "Rarity: Magic",
    statRef: "Rarity: Magic",
    disabled: false,
    tag: FilterTag.Pseudo,
    sources: [],
  };
}

/**
 * Turns on each shown filter of the stats that set most of the price of a rare item or a magic crafting base, and
 * searches the magic base among magic items only. Of two kinds of damage on a rare item that builds do not use together,
 * only the better one turns on. Item rarity on a rare item turns on for its base too. Turns on every shown modifier of a
 * magic jewel and every bonus of a rare waystone. A rare item that then has no filter on would be searched among all of
 * its kind, so its modifiers of the best tier turn on. An attribute of the best tier turns on for a rare ring.
 */
export function enableValuableFilters(
  filters: StatFilter[],
  item: ParsedItem,
): void {
  const isMagicBase = isMagicCraftingBase(item);
  if (isMagicJewel(item)) {
    for (const filter of filters) {
      if (isShownExplicit(filter)) filter.disabled = false;
    }
    return;
  }
  if (item.isVeiled || (item.rarity !== ItemRarity.Rare && !isMagicBase)) {
    return;
  }
  if (isMagicBase) filters.push(magicRarityFilter());
  const valuable = filters.filter((filter) => isValuable(filter, item));
  const leftOut = isMagicBase ? [] : mismatchedDamage(valuable);
  for (const filter of filters) {
    if (
      (valuable.includes(filter) && !leftOut.includes(filter)) ||
      isAddedToRarity(filter, valuable, item) ||
      isWaystoneBonus(filter)
    ) {
      filter.disabled = false;
    }
  }
  // The skill that a wand or staff grants names its base and says nothing about its modifiers
  if (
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
    isMagicCraftingBase(item) &&
    !stats.some((filter) => isValuable(filter, item))
  )
    filters.itemLevel.disabled = false;
}
