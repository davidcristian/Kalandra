/** Turns the priced item into the form of a sample. */

import type { Json, SampleItem } from "@ipc/price-sample";
import type { ParsedItem } from "@/parser";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";

/**
 * What happens to each field of a parsed item: "keep" copies it, "own" has its own code below, and "drop" leaves it out.
 * The type makes a new field of `ParsedItem` fail the type check until it is listed.
 */
const FIELDS: Record<keyof ParsedItem, "keep" | "own" | "drop"> = {
  // The copied text and the note can have texts of a player
  rawText: "drop",
  note: "drop",
  // The sums of the modifiers
  statsByType: "drop",

  info: "own",
  newMods: "own",
  augmentSockets: "own",

  rarity: "keep",
  category: "keep",
  itemLevel: "keep",
  quality: "keep",
  qualityType: "keep",
  requires: "keep",
  stackSize: "keep",
  unknownModifiers: "keep",
  isUnidentified: "keep",
  unidentifiedTier: "keep",
  isCorrupted: "keep",
  isUnmodifiable: "keep",
  isMirrored: "keep",
  isSanctified: "keep",
  isSynthesised: "keep",
  isFractured: "keep",
  isVeiled: "keep",
  isFoil: "keep",
  influences: "keep",
  armourAR: "keep",
  armourEV: "keep",
  armourES: "keep",
  armourRW: "keep",
  armourBLOCK: "keep",
  weaponCRIT: "keep",
  weaponAS: "keep",
  weaponPHYSICAL: "keep",
  weaponELEMENTAL: "keep",
  weaponFIRE: "keep",
  weaponCOLD: "keep",
  weaponLIGHTNING: "keep",
  weaponCHAOS: "keep",
  weaponRELOAD: "keep",
  weaponSPIRIT: "keep",
  gemLevel: "keep",
  gemSockets: "keep",
  areaLevel: "keep",
  talismanTier: "keep",
  trials: "keep",
  mapBlighted: "keep",
  mapTier: "keep",
  mapPackSize: "keep",
  mapItemRarity: "keep",
  mapRevives: "keep",
  mapDropChance: "keep",
  mapMagicMonsters: "keep",
  mapRareMonsters: "keep",
  mapGold: "keep",
  mapMonsterRarity: "keep",
  mapEffectiveness: "keep",
};

/** Returns a copy as JSON has it, without the fields that are undefined. */
function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value));
}

export function sampleItem(item: ParsedItem): SampleItem {
  const names = Object.keys(FIELDS) as Array<keyof ParsedItem>;
  const kept = names.filter(
    (name) => FIELDS[name] === "keep" && item[name] !== undefined,
  );
  const { info, augmentSockets } = item;
  return {
    name: info.refName,
    kind: info.namespace,
    ...(info.unique && { uniqueBase: info.unique.base }),
    ...Object.fromEntries(kept.map((name) => [name, toJson(item[name])])),
    modifiers: item.newMods.map(sampleModifier),
    ...(augmentSockets && {
      sockets: {
        empty: augmentSockets.empty,
        current: augmentSockets.current,
        normal: augmentSockets.normal,
        // `isAdded` marks what the user or the saved augments put in, and not the game
        augments: augmentSockets.augments.map(
          (augment) =>
            augment && {
              name: augment.refName,
              isAdded: augment.existing !== true,
            },
        ),
      },
    }),
  };
}

function sampleModifier({ info, stats }: ParsedModifier): Json {
  const { type, generation, name, tier, rank, tags, rollIncr, addedIncr } =
    info;
  return toJson({
    ...{ type, generation, name, tier, rank, tags, rollIncr, addedIncr },
    stats: stats.map(({ stat, translation, roll, fromAddedAugment }) => ({
      ref: stat.ref,
      // Tells apart stats with one `ref`, such as the notables of "Allocates #"
      text: translation.string,
      ...(roll && {
        value: roll.value,
        min: roll.min,
        max: roll.max,
        option: roll.option,
        unscalable: roll.unscalable,
        legacy: roll.legacy,
      }),
      addedBy: fromAddedAugment?.refName,
    })),
  });
}
