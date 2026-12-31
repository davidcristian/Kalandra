import { BaseType } from "@/assets/data";
import { ItemCategory, ItemInfluence, ItemRarity, ParsedItem } from "@/parser";
import { ParsedModifier } from "@/parser/advanced-mod-desc";
import { StatCalculated, ModifierType } from "@/parser/modifiers";
import { EditorItem } from "@/parser/ParsedItem";

export class TestItem implements ParsedItem {
  // #region ParsedItem
  rarity?: ItemRarity | undefined;
  itemLevel?: number | undefined;
  armourAR?: number | undefined;
  armourEV?: number | undefined;
  armourES?: number | undefined;
  armourBLOCK?: number | undefined;
  weaponCRIT?: number | undefined;
  weaponAS?: number | undefined;
  weaponPHYSICAL?: number | undefined;
  weaponELEMENTAL?: number | undefined;
  weaponFIRE?: number | undefined;
  weaponCOLD?: number | undefined;
  weaponLIGHTNING?: number | undefined;
  weaponCHAOS?: number | undefined;
  weaponRELOAD?: number | undefined;
  weaponSPIRIT?: number;
  mapBlighted?: "Blighted" | "Blight-ravaged" | undefined;
  mapTier?: number | undefined;
  mapPackSize?: number;
  mapItemRarity?: number;
  mapRevives?: number;
  mapDropChance?: number;
  mapMagicMonsters?: number;
  mapRareMonsters?: number;
  mapMonsterRarity?: number;
  mapEffectiveness?: number;
  gemLevel?: number | undefined;
  areaLevel?: number | undefined;
  talismanTier?: number | undefined;
  quality?: number | undefined;
  qualityType?: string | undefined;
  augmentSockets?:
    | {
        empty: number;
        current: number;
        normal: number;
        augments: Array<EditorItem | null>;
      }
    | undefined;

  gemSockets?: { number: number; linked?: number; white: number } | undefined;
  stackSize?: { value: number; max: number } | undefined;
  isUnidentified: boolean = false;
  isCorrupted: boolean = false;
  isUnmodifiable?: boolean | undefined;
  isMirrored?: boolean | undefined;
  influences: ItemInfluence[] = [];
  isSynthesised?: boolean | undefined;
  isFractured?: boolean | undefined;
  isVeiled?: boolean | undefined;
  isFoil?: boolean | undefined;
  statsByType: StatCalculated[] = [];
  newMods: ParsedModifier[] = [];
  unknownModifiers: Array<{ text: string; type: ModifierType }> = [];

  note?: string;
  category?: ItemCategory | undefined;

  requires?: {
    level: number;
    str: number;
    dex: number;
    int: number;
  };

  unidentifiedTier?: number;

  info: BaseType = {
    name: "test",
    refName: "test",
    namespace: "ITEM",
    icon: "test",
    tags: [],
  };

  rawText: string;

  // #endregion

  public get affixCount() {
    return (
      this.prefixCount +
      this.suffixCount +
      this.uniqueAffixCount +
      this.implicitCount +
      this.enchantCount
    );
  }

  public get explicitCount() {
    return this.prefixCount + this.suffixCount + this.uniqueAffixCount;
  }

  prefixCount: number = 0;
  suffixCount: number = 0;
  implicitCount: number = 0;
  enchantCount: number = 0;
  skillCount: number = 0;
  uniqueAffixCount: number = 0;
  rollingUniqueAffixCount: number = 0;

  sectionCount: number = 0;

  constructor(text: string) {
    this.rawText = text;
  }
}

function createEditorItem(
  refName: string,
  displayString: string,
  value: number,
): EditorItem {
  return {
    name: refName,
    refName,
    icon: "%NOT_FOUND%",
    displayString,
    stats: [
      {
        categories: [],
        string: displayString,
        values: [value],
      },
    ],
    baseItem: {
      name: refName,
      refName,
      namespace: "ITEM",
      icon: "%NOT_FOUND%",
      tags: [],
    },
  };
}

// #region NormalItem
export const NormalItem = new TestItem(`Item Class: Helmets
Rarity: Normal
Superior Divine Crown
--------
Quality: +9% (augmented)
Armour: 174 (augmented)
Energy Shield: 60 (augmented)
--------
Requires: Level 75, 67 (augmented) Str, 67 (augmented) Int
--------
Item Level: 81
`);
NormalItem.category = ItemCategory.Helmet;
NormalItem.rarity = ItemRarity.Normal;
NormalItem.quality = 9;
NormalItem.armourAR = 174;
NormalItem.armourES = 60;
NormalItem.itemLevel = 81;
NormalItem.requires = {
  level: 75,
  str: 67,
  dex: 0,
  int: 67,
};

NormalItem.info.refName = "Divine Crown";
NormalItem.sectionCount = 4;
// #endregion NormalItem

// #region MagicItem
export const MagicItem = new TestItem(`Item Class: Two Hand Maces
Rarity: Magic
Crackling Temple Maul of the Brute
--------
Physical Damage: 35-72
Lightning Damage: 1-50 (lightning)
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Requires: Level 28, 57 (augmented) Str
--------
Item Level: 32
--------
{ Prefix Modifier "Crackling" (Tier: 7) — Damage, Elemental, Lightning, Attack }
Adds 1(1-4) to 50(46-66) Lightning Damage
{ Suffix Modifier "of the Brute" (Tier: 8) — Attribute }
+8(5-8) to Strength
`);
MagicItem.category = ItemCategory.TwoHandedMace;
MagicItem.rarity = ItemRarity.Magic;
MagicItem.weaponPHYSICAL = 53.5;
MagicItem.weaponLIGHTNING = 25.5;
MagicItem.weaponELEMENTAL = MagicItem.weaponLIGHTNING;
MagicItem.weaponCRIT = 5;
MagicItem.weaponAS = 1.2;
MagicItem.itemLevel = 32;
MagicItem.requires = {
  level: 28,
  str: 57,
  dex: 0,
  int: 0,
};

MagicItem.info.refName = "Temple Maul";
MagicItem.sectionCount = 5;
MagicItem.prefixCount = 1;
MagicItem.suffixCount = 1;
// #endregion MagicItem

// #region RareItem
export const RareItem = new TestItem(`Item Class: Bows
Rarity: Rare
Oblivion Strike
Rider Bow
--------
Physical Damage: 36-61
Elemental Damage: 27-36 (fire), 9-13 (cold), 5-82 (lightning)
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Requires: Level 51, 103 (augmented) Dex
--------
Item Level: 80
--------
{ Prefix Modifier "Shocking" (Tier: 4) — Damage, Elemental, Lightning, Attack }
Adds 5(1-5) to 82(62-89) Lightning Damage
{ Prefix Modifier "Scorching" (Tier: 5) — Damage, Elemental, Fire, Attack }
Adds 27(20-30) to 36(31-46) Fire Damage
{ Prefix Modifier "Icy" (Tier: 8) — Damage, Elemental, Cold, Attack }
Adds 9(6-9) to 13(10-15) Cold Damage
{ Suffix Modifier "of Radiance" (Tier: 1) — Attack }
+57(41-60) to Accuracy Rating
15% increased Light Radius
`);
RareItem.category = ItemCategory.Bow;
RareItem.rarity = ItemRarity.Rare;
RareItem.weaponPHYSICAL = 48.5;
RareItem.weaponFIRE = 31.5;
RareItem.weaponCOLD = 11;
RareItem.weaponLIGHTNING = 43.5;
RareItem.weaponELEMENTAL =
  RareItem.weaponFIRE + RareItem.weaponCOLD + RareItem.weaponLIGHTNING;
RareItem.weaponAS = 1.2;
RareItem.weaponCRIT = 5;
RareItem.itemLevel = 80;
RareItem.requires = {
  level: 51,
  str: 0,
  dex: 103,
  int: 0,
};

RareItem.info.refName = "Rider Bow";
RareItem.sectionCount = 5;
RareItem.prefixCount = 3;
RareItem.suffixCount = 1;
// #endregion RareItem

// #region UniqueItem
export const UniqueItem = new TestItem(`Item Class: Foci
Rarity: Unique
The Eternal Spark
Crystal Focus
--------
Energy Shield: 44 (augmented)
--------
Requires: Level 26, 43 (augmented) Int
--------
Item Level: 81
--------
{ Unique Modifier — Defences }
56(50-70)% increased Energy Shield
{ Unique Modifier — Mana }
40% increased Mana Regeneration Rate while stationary
{ Unique Modifier — Elemental, Lightning, Resistance }
+26(20-30)% to Lightning Resistance
{ Unique Modifier — Elemental, Lightning, Resistance }
+5% to Maximum Lightning Resistance
{ Unique Modifier — Mana }
40% increased Mana Regeneration Rate
--------
A flash of blue, a stormcloud's kiss,
her motionless dance the pulse of bliss
`);
UniqueItem.category = ItemCategory.Focus;
UniqueItem.rarity = ItemRarity.Unique;
UniqueItem.armourES = 44;
UniqueItem.itemLevel = 81;
UniqueItem.requires = {
  level: 26,
  str: 0,
  dex: 0,
  int: 43,
};

// NOTE: requires step through to verify use of Name here is right
UniqueItem.info.refName = "The Eternal Spark";
UniqueItem.sectionCount = 6;
UniqueItem.uniqueAffixCount = 5;
UniqueItem.rollingUniqueAffixCount = 2;
// #endregion UniqueItem

// #region RareWithImplicit
export const RareWithImplicit = new TestItem(`Item Class: Rings
Rarity: Rare
Rune Loop
Prismatic Ring
--------
Requires: Level 45
--------
Item Level: 79
--------
{ Implicit Modifier — Elemental, Fire, Cold, Lightning, Resistance }
+8(7-10)% to all Elemental Resistances
--------
{ Prefix Modifier "Vaporous" (Tier: 3) — Defences }
+143(124-151) to Evasion Rating
{ Suffix Modifier "of the Wrestler" (Tier: 7) — Attribute }
+12(9-12) to Strength
{ Suffix Modifier "of Warmth" (Tier: 3) — Mana }
8(8-12)% increased Mana Regeneration Rate
5% increased Light Radius
{ Suffix Modifier "of the Penguin" (Tier: 7) — Elemental, Cold, Resistance }
+15(11-15)% to Cold Resistance
`);
RareWithImplicit.category = ItemCategory.Ring;
RareWithImplicit.rarity = ItemRarity.Rare;
RareWithImplicit.itemLevel = 79;
RareWithImplicit.requires = {
  level: 45,
  str: 0,
  dex: 0,
  int: 0,
};

RareWithImplicit.info.refName = "Prismatic Ring";
RareWithImplicit.sectionCount = 5;
RareWithImplicit.implicitCount = 1;
RareWithImplicit.prefixCount = 1;
RareWithImplicit.suffixCount = 3;
// #endregion RareWithImplicit

// #region UncutSkillGem
export const UncutSkillGem = new TestItem(`Item Class: Uncut Skill Gems
Rarity: Currency
Uncut Skill Gem (Level 19)
--------
Creates a Skill Gem or Level an existing gem to level 19
--------
Right Click to engrave a Skill Gem.
`);
UncutSkillGem.category = ItemCategory.Currency;
UncutSkillGem.info = {
  name: "Uncut Skill Gem (Level 19)",
  refName: "Uncut Skill Gem (Level 19)",
  namespace: "ITEM",
  icon: "test",
  tags: [],
  tradeTag: "uncut-skill-gem-19",
  craftable: { category: ItemCategory.UncutGem },
};

UncutSkillGem.sectionCount = 3;
// #endregion UncutSkillGem

// #region UncutSpiritGem
export const UncutSpiritGem = new TestItem(`Item Class: Uncut Spirit Gems
Rarity: Currency
Uncut Spirit Gem (Level 16)
--------
Creates a Persistent Buff Skill Gem or Level an existing gem to Level 16
--------
Right Click to engrave a Persistent Buff Skill Gem.
`);
UncutSpiritGem.category = ItemCategory.Currency;
UncutSpiritGem.info = {
  name: "Uncut Spirit Gem (Level 16)",
  refName: "Uncut Spirit Gem (Level 16)",
  namespace: "ITEM",
  icon: "test",
  tags: [],
  tradeTag: "uncut-spirit-gem-16",
  craftable: { category: ItemCategory.UncutGem },
};

UncutSpiritGem.sectionCount = 3;
// #endregion UncutSpiritGem

// #region UncutSupportGem
export const UncutSupportGem = new TestItem(`Item Class: Uncut Support Gems
Rarity: Currency
Uncut Support Gem (Level 5)
--------
Creates a Support Gem
--------
Right Click to engrave a Support Gem.
`);
UncutSupportGem.category = ItemCategory.Currency;
UncutSupportGem.info = {
  name: "Uncut Support Gem (Level 5)",
  refName: "Uncut Support Gem (Level 5)",
  namespace: "ITEM",
  icon: "test",
  tags: [],
  tradeTag: "uncut-support-gem-5",
  craftable: { category: ItemCategory.UncutGem },
};

UncutSupportGem.sectionCount = 3;
// #endregion UncutSupportGem

// #region MetaSkillGem
export const MetaSkillGem = new TestItem(`Rarity: Gem
Mirage Archer
--------
Buff, Persistent, Trigger, Duration, Meta
Level: 14
Reservation: 60 Spirit
--------
Requires: Level 58, 103 Dex
Requires: Spear, Bow, Crossbow
--------
Sockets: G G G G
--------
While active, dodge rolling will create a Mirage that uses socketed ranged Attacks for a short duration, then vanish.
--------
Support
--------
Mirages deal 30% less Damage
Socketed Skills cannot consume Charges
--------
Mirage
--------
Cooldown Time: 10.00s
--------
Mirage duration is 5.7 seconds
--------
Place one or more Skill Gems into this Meta Gem's sockets in the Skills Panel. The socketed Skills will be incorporated into the Meta Gem's effect.
`);
MetaSkillGem.category = ItemCategory.Gem;
MetaSkillGem.gemLevel = 14;
MetaSkillGem.info = {
  name: "Mirage Archer",
  refName: "Mirage Archer",
  namespace: "GEM",
  icon: "test",
  tags: [],
  craftable: { category: ItemCategory.Gem },
};

MetaSkillGem.sectionCount = 11;
// #endregion MetaSkillGem

// #region HighDamageRareItem
export const HighDamageRareItem = new TestItem(`Item Class: Crossbows
Rarity: Rare
Dragon Core
Siege Crossbow
--------
Quality: +29% (augmented)
Physical Damage: 414-1,043 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 2.07 (augmented)
Reload Time: 0.60 (augmented)
--------
Requires: Level 79, 89 (unmet) Str, 89 Dex
--------
Sockets: S S
--------
Item Level: 82
--------
36% increased Physical Damage (rune)
--------
{ Implicit Modifier }
Grenade Skills Fire an additional Projectile
--------
{ Prefix Modifier "Merciless" (Tier: 1) — Damage, Physical, Attack }
173(170-179)% increased Physical Damage
{ Prefix Modifier "Dictator's" (Tier: 1) — Damage, Physical, Attack }
78(75-79)% increased Physical Damage
+175(175-200) to Accuracy Rating
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 54(37-55) to 94(63-94) Physical Damage (desecrated)
{ Suffix Modifier "of Infamy" — Attack, Speed }
25(23-25)% increased Attack Speed (fractured)
{ Suffix Modifier "of the Sniper" (Tier: 1) }
+7 to Level of all Projectile Skills
{ Suffix Modifier "of Bursting" (Tier: 1) — Attack }
Loads 2 additional bolts
--------
Fractured Item
`);
HighDamageRareItem.category = ItemCategory.Crossbow;
HighDamageRareItem.rarity = ItemRarity.Rare;
HighDamageRareItem.quality = 29;
HighDamageRareItem.weaponPHYSICAL = 728.5;
HighDamageRareItem.weaponAS = 2.07;
HighDamageRareItem.weaponCRIT = 5;
HighDamageRareItem.weaponRELOAD = 0.6;
HighDamageRareItem.itemLevel = 82;

HighDamageRareItem.info.refName = "Siege Crossbow";
HighDamageRareItem.sectionCount = 9;
HighDamageRareItem.prefixCount = 3;
HighDamageRareItem.suffixCount = 3;
HighDamageRareItem.implicitCount = 1;
HighDamageRareItem.requires = {
  level: 79,
  str: 89,
  dex: 89,
  int: 0,
};

HighDamageRareItem.augmentSockets = {
  empty: 0,
  current: 2,
  normal: 2,
  augments: [
    createEditorItem("Greater Iron Rune", "18% increased Physical Damage", 18),
    createEditorItem("Greater Iron Rune", "18% increased Physical Damage", 18),
  ],
};
// #endregion HighDamageRareItem

// #region ArmourHighValueRareItem
export const ArmourHighValueRareItem = new TestItem(`Item Class: Body Armours
Rarity: Rare
Hate Pelt
Soldier Cuirass
--------
Quality: +20% (augmented)
Armour: 3075 (augmented)
--------
Requires: Level 65, 121 (unmet) Str
--------
Sockets: S S S
--------
Item Level: 80
--------
54% increased Armour, Evasion and Energy Shield (rune)
--------
{ Prefix Modifier "Impenetrable" (Tier: 1) — Defences }
103(101-110)% increased Armour
{ Prefix Modifier "Hardened" (Tier: 1) — Defences }
+70(70-86) to Armour
41(39-42)% increased Armour
{ Prefix Modifier "Unmoving" (Tier: 2) — Defences }
+256(226-256) to Armour (desecrated)
{ Suffix Modifier "of the Titan" (Tier: 1) — Attribute }
+32(31-33) to Strength
{ Suffix Modifier "of Allaying" (Tier: 3) — Physical, Ailment }
48(50-46)% reduced Duration of Bleeding on You
{ Suffix Modifier "of the Essence" (Tier: 1) }
Hits against you have 44(40-50)% reduced Critical Damage Bonus
--------
Note: ~b/o 10 divine
`);
ArmourHighValueRareItem.category = ItemCategory.BodyArmour;
ArmourHighValueRareItem.rarity = ItemRarity.Rare;
ArmourHighValueRareItem.quality = 20;
ArmourHighValueRareItem.armourAR = 3075;
ArmourHighValueRareItem.itemLevel = 80;
ArmourHighValueRareItem.requires = {
  level: 65,
  str: 121,
  dex: 0,
  int: 0,
};

ArmourHighValueRareItem.info.refName = "Soldier Cuirass";
ArmourHighValueRareItem.sectionCount = 8;
ArmourHighValueRareItem.prefixCount = 3;
ArmourHighValueRareItem.suffixCount = 3;

ArmourHighValueRareItem.augmentSockets = {
  empty: 0,
  current: 3,
  normal: 2,
  augments: [
    createEditorItem(
      "Greater Iron Rune",
      "18% increased Armour, Evasion and Energy Shield",
      18,
    ),
    createEditorItem(
      "Greater Iron Rune",
      "18% increased Armour, Evasion and Energy Shield",
      18,
    ),
    createEditorItem(
      "Greater Iron Rune",
      "18% increased Armour, Evasion and Energy Shield",
      18,
    ),
  ],
};
ArmourHighValueRareItem.note = "~b/o 10 divine";
// #endregion ArmourHighValueRareItem

// #region WandRareItem
export const WandRareItem = new TestItem(`Item Class: Wands
Rarity: Rare
Doom Bite
Withered Wand
--------
Requires: Level 90 (unmet), 125 (augmented) Int
--------
Item Level: 82
--------
Grants Skill: Level 20 Chaos Bolt
--------
{ Prefix Modifier "Malignant" (Tier: 4) — Damage, Chaos }
71(65-74)% increased Chaos Damage
{ Prefix Modifier "Frostbound" (Tier: 1) — Damage, Elemental, Cold }
Gain 28(28-30)% of Damage as Extra Cold Damage
{ Suffix Modifier "of the Hearth" (Tier: 1) — Mana }
22(18-22)% increased Mana Regeneration Rate
15% increased Light Radius
{ Suffix Modifier "of the Apt" (Tier: 4) }
20% reduced Attribute Requirements
--------
Note: ~b/o 5 exalted
`);
WandRareItem.category = ItemCategory.Wand;
WandRareItem.rarity = ItemRarity.Rare;
WandRareItem.itemLevel = 82;
WandRareItem.requires = {
  level: 90,
  str: 0,
  dex: 0,
  int: 125,
};

WandRareItem.info.refName = "Withered Wand";
WandRareItem.sectionCount = 6;
WandRareItem.prefixCount = 2;
WandRareItem.suffixCount = 2;
WandRareItem.implicitCount = 1;

WandRareItem.note = "~b/o 5 exalted";
// #endregion WandRareItem

// #region NormalShield
export const NormalShield = new TestItem(`Item Class: Targes
Rarity: Normal
Polished Targe
--------
Block chance: 25%
Armour: 71
Evasion Rating: 64
--------
Requires: Level 54, 42 Str, 42 Dex
--------
Item Level: 54
--------
Grants Skill: Raise Shield
--------
Note: ~b/o 1 aug
`);
NormalShield.category = ItemCategory.Targe;
NormalShield.rarity = ItemRarity.Normal;
NormalShield.itemLevel = 54;
NormalShield.armourAR = 71;
NormalShield.armourEV = 64;
NormalShield.armourBLOCK = 25;
NormalShield.requires = {
  level: 54,
  str: 42,
  dex: 42,
  int: 0,
};

NormalShield.info.refName = "Polished Targe";
NormalShield.sectionCount = 6;
NormalShield.implicitCount = 1;

NormalShield.note = "~b/o 1 aug";
// #endregion NormalShield

// #region TwoImplicitItem
export const TwoImplicitItem = new TestItem(`Item Class: Belts
Rarity: Rare
Corpse Snare
Ornate Belt
--------
Requires: Level 59
--------
Item Level: 80
--------
{ Implicit Modifier }
14(15-10)% reduced Charm Charges used
{ Implicit Modifier — Charm }
Has 2(1-3) Charm Slots
--------
{ Prefix Modifier "Transformative" (Tier: 4) }
11(10-15)% increased Charm Effect Duration
{ Prefix Modifier "Fecund" (Tier: 1) — Life }
+161(150-174) to maximum Life
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+32(31-35)% to Fire Resistance
{ Suffix Modifier "of the Titan" (Tier: 2) — Attribute }
+33(31-33) to Strength
{ Suffix Modifier "of Steel Skin" (Tier: 6) }
+94(73-97) to Stun Threshold
`);
TwoImplicitItem.category = ItemCategory.Belt;
TwoImplicitItem.rarity = ItemRarity.Rare;
TwoImplicitItem.itemLevel = 80;
TwoImplicitItem.requires = {
  level: 59,
  str: 0,
  dex: 0,
  int: 0,
};

TwoImplicitItem.info.refName = "Ornate Belt";
TwoImplicitItem.sectionCount = 5;
TwoImplicitItem.implicitCount = 2;
TwoImplicitItem.prefixCount = 2;
TwoImplicitItem.suffixCount = 3;
// #endregion TwoImplicitItem

// #region TwoLineOneImplicitItem
export const TwoLineOneImplicitItem = new TestItem(`Item Class: Tablet
Rarity: Rare
Planar Challenge
Delirium Precursor Tablet
--------
Item Level: 84
--------
{ Implicit Modifier }
Adds a Mirror of Delirium to a Map
17 uses remaining
--------
{ Prefix Modifier "Breeding" }
7(4-10)% increased Pack Size in Map
{ Prefix Modifier "Teeming" }
Map has 16(25-70)% increased Magic Monsters
{ Suffix Modifier "of the Simulacrum" (Tier: 1) }
6(10-30)% increased Stack size of Simulacrum Splinters found in Map
{ Suffix Modifier "of Phobia" (Tier: 1) }
Delirium Encounters in Map are 5(10-30)% more likely to spawn Unique Bosses
--------
Can be used in a personal Map Device to add modifiers to a Map.
--------
Corrupted
--------
Note: ~b/o 1 exalted
`);
TwoLineOneImplicitItem.category = ItemCategory.Tablet;
TwoLineOneImplicitItem.rarity = ItemRarity.Rare;
TwoLineOneImplicitItem.itemLevel = 84;

TwoLineOneImplicitItem.info.refName = "Delirium Precursor Tablet";
TwoLineOneImplicitItem.sectionCount = 7;
TwoLineOneImplicitItem.implicitCount = 1;
TwoLineOneImplicitItem.prefixCount = 2;
TwoLineOneImplicitItem.suffixCount = 2;

TwoLineOneImplicitItem.isCorrupted = true;
TwoLineOneImplicitItem.note = "~b/o 1 exalted";
// #endregion TwoLineOneImplicitItem

// #region Map
export const RareMap = new TestItem(`Item Class: Waystones
Rarity: Rare
Desolate Route
Waystone (Tier 14)
--------
Revives Available: 2 (augmented)
Pack Size: +34% (augmented)
Rare Monsters: +28% (augmented)
Waystone Drop Chance: +75% (augmented)
--------
Item Level: 80
--------
{ Prefix Modifier "Shocking" (Tier: 1) }
Area has patches of Shocked Ground — Unscalable Value
{ Prefix Modifier "Painful" (Tier: 1) }
28(26-30)% increased Monster Damage
{ Suffix Modifier "of Splitting" (Tier: 2) }
Monsters fire 2 additional Projectiles
{ Suffix Modifier "of Destruction" (Tier: 1) }
Monsters have 293(260-300)% increased Critical Hit Chance
+26(26-30)% to Monster Critical Damage Bonus
--------
Can be used in a Map Device, allowing you to enter a Map. Waystones can only be used once.
`);
RareMap.category = ItemCategory.Map;
RareMap.rarity = ItemRarity.Rare;
RareMap.itemLevel = 80;
RareMap.mapTier = 14;
RareMap.info.refName = "Waystone (Tier 14)";
RareMap.info.map = { tier: RareMap.mapTier };
RareMap.mapRevives = 2;
RareMap.mapPackSize = 34;
RareMap.mapRareMonsters = 28;
RareMap.mapDropChance = 75;
RareMap.sectionCount = 5;
RareMap.prefixCount = 2;
RareMap.suffixCount = 2;
// #endregion RareMap

// #region RareMapFakeAllProps
// Not copied from the game: its property section was written by hand to have
// every waystone property line, so it lists Item Rarity twice.
export const RareMapFakeAllProps = new TestItem(`Item Class: Waystones
Rarity: Rare
Blasted Control
Waystone (Tier 16)
--------
Revives Available: 0 (augmented)
Pack Size: +20% (augmented)
Magic Monsters: +30% (augmented)
Rare Monsters: +71% (augmented)
Waystone Drop Chance: +90% (augmented)
Item Rarity: +17% (augmented)
Monster Rarity: +32% (augmented)
Item Rarity: +17% (augmented)
Monster Effectiveness: +45% (augmented)
--------
Item Level: 79
--------
{ Prefix Modifier "Painful" (Tier: 1) }
30(26-30)% increased Monster Damage
{ Prefix Modifier "Enduring" (Tier: 1) }
Monsters are Armoured
{ Prefix Modifier "Slowing" (Tier: 1) }
Players are periodically Cursed with Temporal Chains — Unscalable Value
{ Suffix Modifier "of the Unwavering" (Tier: 1) }
Monsters have 71(70-79)% increased Ailment Threshold
Monsters have 72(70-79)% increased Stun Threshold
{ Suffix Modifier "of Drought" (Tier: 1) }
Players gain 33(35-30)% reduced Flask Charges
{ Suffix Modifier "of Shattering" (Tier: 1) }
Monsters Break Armour equal to 36(30-45)% of Physical Damage dealt
--------
Can be used in a Map Device, allowing you to enter a Map. Waystones can only be used once.
--------
Corrupted
`);
RareMapFakeAllProps.category = ItemCategory.Map;
RareMapFakeAllProps.rarity = ItemRarity.Normal;
RareMapFakeAllProps.mapTier = 16;
RareMapFakeAllProps.info.map = { tier: RareMapFakeAllProps.mapTier };
RareMapFakeAllProps.mapRevives = 0;
RareMapFakeAllProps.mapPackSize = 20;
RareMapFakeAllProps.mapMagicMonsters = 30;
RareMapFakeAllProps.mapRareMonsters = 71;
RareMapFakeAllProps.mapDropChance = 90;
RareMapFakeAllProps.mapItemRarity = 17;
RareMapFakeAllProps.mapMonsterRarity = 32;
RareMapFakeAllProps.mapEffectiveness = 45;
RareMapFakeAllProps.sectionCount = 6;
// #endregion RareMapFakeAllProps

// #region Map8Mod
export const Map8Mod = new TestItem(`Item Class: Waystones
Rarity: Rare
Tranquil Progression
Waystone (Tier 15)
--------
Monster Level: 79
Revives Available: 0 (augmented)
Item Rarity: +12% (augmented)
Pack Size: +29% (augmented)
Monster Rarity: +19% (augmented)
Monster Effectiveness: +26% (augmented)
Waystone Drop Chance: +100% (augmented)
--------
Item Level: 81
--------
{ Prefix Modifier "Puncturing" (Tier: 1) }
Monsters have 18(15-20)% chance to inflict Bleeding on Hit
{ Prefix Modifier "Venomous" (Tier: 1) }
Monsters have 30(27-33)% chance to Poison on Hit
{ Prefix Modifier "Destructive" (Tier: 1) }
Monsters have 232(200-240)% increased Critical Hit Chance
Monsters have +24(21-25)% Critical Damage Bonus
{ Prefix Modifier "Shattering" (Tier: 1) }
Monsters Break Armour equal to 29(25-30)% of Physical Damage dealt
{ Suffix Modifier "of Shocking" (Tier: 1) }
Area has patches of Shocked Ground — Unscalable Value
{ Suffix Modifier "of Fatigue" (Tier: 1) }
Players have 27(30-25)% less Cooldown Recovery Rate
{ Suffix Modifier "of Evasion" (Tier: 1) }
Monsters are Evasive
{ Suffix Modifier "of the Unwavering" (Tier: 1) }
Monsters have 76(70-79)% increased Ailment Threshold
Monsters have 69(60-69)% increased Stun Threshold
--------
Can be used in a Map Device, allowing you to enter a Map. Waystones can only be used once.
--------
Corrupted
`);
Map8Mod.category = ItemCategory.Map;
Map8Mod.rarity = ItemRarity.Rare;
Map8Mod.mapTier = 15;
Map8Mod.isCorrupted = true;
Map8Mod.info.map = { tier: Map8Mod.mapTier };
Map8Mod.mapRevives = 0;
Map8Mod.mapItemRarity = 12;
Map8Mod.mapPackSize = 29;
Map8Mod.mapMonsterRarity = 19;
Map8Mod.mapDropChance = 100;
Map8Mod.mapEffectiveness = 26;
Map8Mod.sectionCount = 6;
// #endregion Map8Mod

// #region Map8ModDropChance
export const Map8ModDropChance = new TestItem(`Item Class: Waystones
Rarity: Rare
Destiny Determination
Waystone (Tier 15)
--------
Monster Level: 79
Revives Available: 0 (augmented)
Pack Size: +26% (augmented)
Monster Rarity: +43% (augmented)
Monster Effectiveness: +39% (augmented)
Waystone Drop Chance: +125% (augmented)
--------
Item Level: 81
--------
{ Prefix Modifier "Puncturing" (Tier: 1) }
Monsters have 20(15-20)% chance to inflict Bleeding on Hit
{ Prefix Modifier "Painful" (Tier: 1) }
18(15-19)% increased Monster Damage
{ Prefix Modifier "Destructive" (Tier: 1) }
Monsters have 212(200-240)% increased Critical Hit Chance
Monsters have +21(21-25)% Critical Damage Bonus
{ Prefix Modifier "Impacting" (Tier: 1) }
Monsters have 92(90-100)% increased Stun Buildup
{ Suffix Modifier "of the Unwavering" (Tier: 1) }
Monsters have 72(70-79)% increased Ailment Threshold
Monsters have 68(60-69)% increased Stun Threshold
{ Suffix Modifier "of Enduring" (Tier: 1) }
Monsters are Armoured
{ Suffix Modifier "of Exposure" (Tier: 1) }
-6(-8--6)% maximum Player Resistances
{ Suffix Modifier "of Shocking" (Tier: 1) }
Area has patches of Shocked Ground — Unscalable Value
--------
Can be used in a Map Device, allowing you to enter a Map. Waystones can only be used once.
--------
Corrupted
`);
Map8ModDropChance.category = ItemCategory.Map;
Map8ModDropChance.rarity = ItemRarity.Rare;
Map8ModDropChance.mapTier = 15;
Map8ModDropChance.isCorrupted = true;
// #endregion Map8ModDropChance

// #region FracturedItem
export const FracturedItem = new TestItem(`Item Class: Bows
Rarity: Rare
Miracle Siege
Obliterator Bow
--------
Quality: +25% (augmented)
Physical Damage: 381-705 (augmented)
Critical Hit Chance: 9.40% (augmented)
Attacks per Second: 1.15
--------
Requires: Level 78, 163 (unmet) Dex
--------
Sockets: S S
--------
Item Level: 81
--------
36% increased Physical Damage (rune)
--------
{ Implicit Modifier }
50% reduced Projectile Range
--------
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 32(26-39) to 59(44-66) Physical Damage (fractured)

{ Prefix Modifier "Bloodthirsty" (Tier: 4) — Damage, Physical, Attack }
134(110-134)% increased Physical Damage

{ Prefix Modifier "Champion's" (Tier: 4) — Damage, Physical, Attack }
54(45-54)% increased Physical Damage
+113(98-123) to Accuracy Rating

{ Suffix Modifier "of the Essence" — Speed }
20(20-25)% chance to gain Onslaught on Killing Hits with this Weapon

{ Suffix Modifier "of the Essence" — Attack }
+3 to Level of all Attack Skills

{ Suffix Modifier "of Ruin" (Tier: 2) — Attack, Critical }
+4.4(3.81-4.4)% to Critical Hit Chance

--------
Fractured Item
`);
FracturedItem.category = ItemCategory.Bow;
FracturedItem.rarity = ItemRarity.Rare;
FracturedItem.quality = 25;
FracturedItem.weaponPHYSICAL = 543;
FracturedItem.weaponAS = 1.15;
FracturedItem.weaponCRIT = 9.4;
FracturedItem.itemLevel = 81;
FracturedItem.requires = {
  level: 78,
  str: 0,
  dex: 163,
  int: 0,
};

FracturedItem.info.refName = "Obliterator Bow";
FracturedItem.isFractured = true;
FracturedItem.prefixCount = 3;
FracturedItem.suffixCount = 3;
FracturedItem.implicitCount = 1;
FracturedItem.sectionCount = 9;
FracturedItem.augmentSockets = {
  empty: 0,
  current: 2,
  normal: 2,
  augments: [
    createEditorItem("Greater Iron Rune", "18% increased Physical Damage", 18),
    createEditorItem("Greater Iron Rune", "18% increased Physical Damage", 18),
  ],
};
// #endregion FracturedItem

// #region RequiresOneAttribute
export const RequiresOneAttribute = new TestItem(`Item Class: Boots
Rarity: Rare
Dunerunner Sandals
--------
Energy Shield: 58
--------
Requires: 78 (unmet) Intelligence
--------
Item Level: 68
--------
Unidentified
`);

RequiresOneAttribute.category = ItemCategory.Boots;
RequiresOneAttribute.rarity = ItemRarity.Rare;
RequiresOneAttribute.itemLevel = 68;
RequiresOneAttribute.armourES = 58;
RequiresOneAttribute.requires = {
  level: 0,
  str: 0,
  dex: 0,
  int: 78,
};

RequiresOneAttribute.info.refName = "Dunerunner Sandals";
RequiresOneAttribute.sectionCount = 5;
RequiresOneAttribute.isUnidentified = true;
// #endregion RequiresOneAttribute

// #region NewExplicitTypeDefinitions
export const NewExplicitTypeDefinitions = new TestItem(`Item Class: Amulets
Rarity: Rare
Brood Locket
Gold Amulet
--------
Requires: Level 60
--------
Item Level: 81
--------
Allocates Cooked (enchant)
--------
{ Implicit Modifier }
18(12-20)% increased Rarity of Items found
--------
{ Prefix Modifier "Lady's" (Tier: 5) }
+30(30-33) to Spirit
{ Prefix Modifier "Gentian" (Tier: 6) — Mana }
+90(90-104) to maximum Mana
{ Prefix Modifier "Incanter's" (Tier: 1) — Damage, Caster }
29(27-30)% increased Spell Damage
{ Fractured Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }
+37(36-40)% to Cold Resistance
{ Suffix Modifier "of the Sorcerer" (Tier: 1) — Caster, Gem }
+3 to Level of all Spell Skills
{ Desecrated Suffix Modifier "of Amanamu" (Tier: 1) — Elemental, Fire, Chaos, Resistance }
+17(13-17)% to Fire and Chaos Resistances
--------
Fractured Item
`);

NewExplicitTypeDefinitions.category = ItemCategory.Amulet;
NewExplicitTypeDefinitions.rarity = ItemRarity.Rare;
NewExplicitTypeDefinitions.itemLevel = 81;
NewExplicitTypeDefinitions.requires = {
  level: 60,
  str: 0,
  dex: 0,
  int: 0,
};

NewExplicitTypeDefinitions.info.refName = "Gold Amulet";
NewExplicitTypeDefinitions.sectionCount = 7;
NewExplicitTypeDefinitions.isFractured = true;
NewExplicitTypeDefinitions.prefixCount = 3;
NewExplicitTypeDefinitions.suffixCount = 3;
NewExplicitTypeDefinitions.implicitCount = 1;
NewExplicitTypeDefinitions.enchantCount = 1;
// #endregion NewExplicitTypeDefinitions

// #region FracturedSpiritAmulet
export const FracturedSpiritAmulet = new TestItem(`Item Class: Amulets
Rarity: Rare
Cataclysm Collar
Solar Amulet
--------
Requires: Level 52
--------
Item Level: 81
--------
{ Implicit Modifier }
+11(10-15) to Spirit
--------
{ Fractured Prefix Modifier "Countess'" (Tier: 1) }
+50(47-50) to Spirit
{ Prefix Modifier "Mazarine" (Tier: 4) — Mana }
+134(125-149) to maximum Mana
--------
Fractured Item
`);
FracturedSpiritAmulet.category = ItemCategory.Amulet;
FracturedSpiritAmulet.rarity = ItemRarity.Rare;
FracturedSpiritAmulet.itemLevel = 81;
FracturedSpiritAmulet.requires = {
  level: 52,
  str: 0,
  dex: 0,
  int: 0,
};
FracturedSpiritAmulet.info.refName = "Solar Amulet";
FracturedSpiritAmulet.isFractured = true;
FracturedSpiritAmulet.prefixCount = 2;
FracturedSpiritAmulet.implicitCount = 1;
FracturedSpiritAmulet.sectionCount = 6;
// #endregion FracturedSpiritAmulet

// #region ItemAllTheModifierTypes
export const ItemAllTheModifierTypes = new TestItem(`Item Class: Crossbows
Rarity: Rare
Storm Core
Gemini Crossbow
--------
Quality: +20% (augmented)
Physical Damage: 74-231 (augmented)
Lightning Damage: 10-273 (lightning)
Critical Hit Chance: 5.00%
Attacks per Second: 1.89 (augmented)
Reload Time: 0.93 (augmented)
--------
Requires: Level 78, 89 Str, 89 Dex
--------
Sockets: S S
--------
Item Level: 80
--------
45% increased Elemental Damage with Attacks (enchant)
--------
18% increased Physical Damage (rune)
Gain 30 Mana per enemy killed (rune)
--------
{ Implicit Modifier — Attack }
Loads an additional bolt
--------
Grants Skill: Level 18 Cackling Companions
--------
{ Fractured Prefix Modifier "Electrocuting" (Tier: 2) — Damage, Elemental, Lightning, Attack }
Adds 10(1-16) to 273(239-300) Lightning Damage
{ Prefix Modifier "Razor-sharp" (Tier: 3) — Damage, Physical, Attack }
Adds 24(23-35) to 51(39-59) Physical Damage
{ Prefix Modifier "Overpowering" (Tier: 2) — Damage, Elemental, Attack }
109(100-119)% increased Elemental Damage with Attacks
{ Suffix Modifier "of the Drought" (Tier: 1) — Mana, Physical, Attack }
Leeches 7.59(7-7.9)% of Physical Damage as Mana
{ Desecrated Suffix Modifier "of Siphoning" (Tier: 3) — Mana }
Gain 21(21-27) Mana per enemy killed
{ Suffix Modifier "of Acclaim" (Tier: 1) — Attack, Speed }
18(17-19)% increased Attack Speed
--------
Corrupted
--------
Fractured Item
`);

ItemAllTheModifierTypes.category = ItemCategory.Crossbow;
ItemAllTheModifierTypes.rarity = ItemRarity.Rare;
ItemAllTheModifierTypes.quality = 20;
ItemAllTheModifierTypes.weaponPHYSICAL = 152.5;
ItemAllTheModifierTypes.weaponLIGHTNING = 141.5;
ItemAllTheModifierTypes.weaponELEMENTAL =
  ItemAllTheModifierTypes.weaponLIGHTNING;
ItemAllTheModifierTypes.weaponCRIT = 5;
ItemAllTheModifierTypes.weaponAS = 1.89;
ItemAllTheModifierTypes.weaponRELOAD = 0.93;
ItemAllTheModifierTypes.itemLevel = 80;
ItemAllTheModifierTypes.requires = {
  level: 78,
  str: 89,
  dex: 89,
  int: 0,
};

ItemAllTheModifierTypes.info.refName = "Gemini Crossbow";
ItemAllTheModifierTypes.sectionCount = 11;
ItemAllTheModifierTypes.implicitCount = 1;
ItemAllTheModifierTypes.enchantCount = 1;
ItemAllTheModifierTypes.skillCount = 1;
ItemAllTheModifierTypes.prefixCount = 3;
ItemAllTheModifierTypes.suffixCount = 3;
ItemAllTheModifierTypes.augmentSockets = {
  empty: 0,
  current: 2,
  normal: 2,
  augments: [
    createEditorItem("Greater Iron Rune", "18% increased Physical Damage", 18),
    createEditorItem(
      "Greater Inspiration Rune",
      "Gain 30 Mana per enemy killed",
      30,
    ),
  ],
};
ItemAllTheModifierTypes.isCorrupted = true;
ItemAllTheModifierTypes.isFractured = true;

// #endregion ItemAllTheModifierTypes

// #region SpectreIncSpirit
export const SpectreIncSpirit = new TestItem(`Item Class: Sceptres
Rarity: Rare
Skull Song
Shrine Sceptre
--------
Spirit: 152 (augmented)
--------
Requires: Level 72, 39 Str, 98 Int
--------
Sockets: S
--------
Item Level: 79
--------
Grants Skill: Level 17 Purity of Lightning
--------
{ Prefix Modifier "Duke's" (Tier: 3) }
52(51-55)% increased Spirit
{ Prefix Modifier "Arcing" (Tier: 4) — Damage, Elemental, Lightning, Attack }
Allies in your Presence deal 2(1-2) to 34(33-40) added Attack Lightning Damage
{ Prefix Modifier "Opalescent" (Tier: 5) — Mana }
+83(80-89) to maximum Mana
{ Suffix Modifier "of Excitement" (Tier: 6) — Mana }
18(10-19)% increased Mana Regeneration Rate
{ Suffix Modifier "of the Tutor" (Tier: 5) — Life, Minion }
Minions have 28(26-30)% increased maximum Life
{ Suffix Modifier "of the Sage" (Tier: 3) — Attribute }
+27(25-27) to Intelligence
`);

SpectreIncSpirit.category = ItemCategory.Sceptre;
SpectreIncSpirit.rarity = ItemRarity.Rare;
SpectreIncSpirit.itemLevel = 79;
SpectreIncSpirit.weaponSPIRIT = 152;
SpectreIncSpirit.requires = {
  level: 72,
  str: 39,
  dex: 0,
  int: 98,
};

SpectreIncSpirit.info.refName = "Shrine Sceptre";
SpectreIncSpirit.sectionCount = 7;
SpectreIncSpirit.prefixCount = 3;
SpectreIncSpirit.suffixCount = 3;
SpectreIncSpirit.skillCount = 1;
SpectreIncSpirit.augmentSockets = {
  empty: 0,
  current: 1,
  normal: 1,
  augments: [null],
};

// #endregion SpectreIncSpirit

// #region UnidentifiedBase
export const UnidentifiedBase = new TestItem(`Item Class: Wands
Rarity: Rare
Volatile Wand
--------
Requires: 113 Intelligence
--------
Item Level: 69
--------
Grants Skill: Level 15 Volatile Dead
--------
Unidentified
`);

UnidentifiedBase.category = ItemCategory.Wand;
UnidentifiedBase.rarity = ItemRarity.Rare;
UnidentifiedBase.itemLevel = 69;
UnidentifiedBase.requires = {
  level: 0,
  str: 0,
  dex: 0,
  int: 113,
};

UnidentifiedBase.info.refName = "Volatile Wand";
UnidentifiedBase.sectionCount = 5;
UnidentifiedBase.skillCount = 1;
UnidentifiedBase.isUnidentified = true;

// #endregion UnidentifiedBase

// #region UnidentifiedTier
export const UnidentifiedTier = new TestItem(`Item Class: Rings
Rarity: Magic
Sapphire Ring
--------
Item Level: 54
--------
{ Implicit Modifier — Elemental, Cold, Resistance }
+23(20-30)% to Cold Resistance
--------
Unidentified (Tier 4)
`);

UnidentifiedTier.category = ItemCategory.Ring;
UnidentifiedTier.rarity = ItemRarity.Magic;
UnidentifiedTier.itemLevel = 54;

UnidentifiedTier.info.refName = "Sapphire Ring";
UnidentifiedTier.sectionCount = 4;
UnidentifiedTier.implicitCount = 1;
UnidentifiedTier.isUnidentified = true;
UnidentifiedTier.unidentifiedTier = 4;

// #endregion UnidentifiedTier

// #region CharmQuality
export const CharmQuality = new TestItem(`Item Class: Charms
Rarity: Magic
Sprouting Silver Charm of the Bountiful
--------
Quality: +14% (augmented)
Lasts 3.40 (augmented) Seconds
Consumes 20 of 60 (augmented) Charges on use
Currently has 0 Charges
Your speed is unaffected by Slows
--------
Requires: Level 37
--------
Item Level: 80
--------
{ Implicit Modifier }
Used when you are affected by a Slow — Unscalable Value
--------
{ Prefix Modifier "Sprouting" (Tier: 5) — Charm, Life }
Recover 106(96-130) Life when Used
{ Suffix Modifier "of the Bountiful" (Tier: 3) }
51(47-54)% increased Charges
--------
Used automatically when condition is met. Can only hold charges while in belt. Refill at Wells or by killing monsters.
`);

CharmQuality.category = ItemCategory.Charm;
CharmQuality.rarity = ItemRarity.Magic;
CharmQuality.itemLevel = 80;
CharmQuality.quality = 14;

CharmQuality.info.refName = "Silver Charm";
CharmQuality.sectionCount = 7;
CharmQuality.implicitCount = 1;
CharmQuality.prefixCount = 1;
CharmQuality.suffixCount = 1;

// #endregion CharmQuality

// #region BowThreeAugments
export const BowThreeAugments = new TestItem(`Item Class: Bows
Rarity: Rare
Oblivion Branch
Obliterator Bow
--------
Quality: +20% (augmented)
Physical Damage: 288-534 (augmented)
Fire Damage: 47-92 (fire)
Critical Hit Chance: 8.45% (augmented)
Attacks per Second: 1.27 (augmented)
--------
Requires: Level 78, 163 Dex
--------
Sockets: S S S
--------
Item Level: 80
--------
38% increased Physical Damage (rune)
Bow Attacks fire an additional Arrow (rune)
--------
{ Implicit Modifier }
50% reduced Projectile Range
--------
{ Prefix Modifier "Cruel" (Tier: 3) — Damage, Physical, Attack }
151(135-154)% increased Physical Damage
{ Desecrated Prefix Modifier "Razor-sharp" (Tier: 3) — Damage, Physical, Attack }
Adds 21(16-24) to 39(28-42) Physical Damage
{ Prefix Modifier "Blasting" (Tier: 3) — Damage, Elemental, Fire, Attack }
Adds 47(47-59) to 92(74-97) Fire Damage
{ Suffix Modifier "of Renown" (Tier: 2) — Attack, Speed }
15(14-16)% increased Attack Speed
{ Suffix Modifier "of the Vampire" (Tier: 1) — Life, Physical, Attack }
Leeches 9.6(9-9.9)% of Physical Damage as Life
{ Crafted Suffix Modifier "of Calamity" (Tier: 3) — Attack, Critical }
+3.45(3.11-3.8)% to Critical Hit Chance
--------
Corrupted
`);

BowThreeAugments.category = ItemCategory.Bow;
BowThreeAugments.rarity = ItemRarity.Rare;
BowThreeAugments.itemLevel = 80;
BowThreeAugments.quality = 20;
BowThreeAugments.weaponPHYSICAL = 411;
BowThreeAugments.weaponFIRE = 69.5;
BowThreeAugments.weaponELEMENTAL = BowThreeAugments.weaponFIRE;
BowThreeAugments.weaponCRIT = 8.45;
BowThreeAugments.weaponAS = 1.27;
BowThreeAugments.requires = {
  level: 78,
  str: 0,
  dex: 163,
  int: 0,
};

BowThreeAugments.info.refName = "Obliterator Bow";
BowThreeAugments.isCorrupted = true;
BowThreeAugments.sectionCount = 9;
BowThreeAugments.prefixCount = 3;
BowThreeAugments.suffixCount = 3;
BowThreeAugments.implicitCount = 1;
BowThreeAugments.augmentSockets = {
  empty: 0,
  current: 3,
  normal: 2,
  augments: [
    createEditorItem("Perfect Iron Rune", "20% increased Physical Damage", 20),
    createEditorItem("Greater Iron Rune", "18% increased Physical Damage", 18),
    createEditorItem(
      "Countess Seske's Rune of Archery",
      "Bow Attacks fire an additional Arrow",
      1,
    ),
  ],
};

// #endregion BowThreeAugments

// The items below are real copied items from this file with one line changed to
// a form the game data does not match. No real copied text of these forms exists.
function itemWithLine(base: TestItem, from: string, to: string): TestItem {
  if (!base.rawText.includes(from)) {
    throw new Error(`The base item has no line "${from}"`);
  }
  const item = Object.assign(new TestItem(""), structuredClone({ ...base }));
  item.rawText = base.rawText.replace(from, to);
  return item;
}

// #region RequiresUnknownFormat
export const RequiresUnknownFormat = itemWithLine(
  MagicItem,
  "Requires: Level 28, 57 (augmented) Str",
  "Requires: Level 28, 57 (augmented) Str, 20 Spirit",
);
RequiresUnknownFormat.requires = undefined;
// #endregion RequiresUnknownFormat

// #region ModifierLineUnknownFormat
export const ModifierLineUnknownFormat = itemWithLine(
  MagicItem,
  '{ Prefix Modifier "Crackling" (Tier: 7) — Damage, Elemental, Lightning, Attack }',
  '{ Prefix Modifier "Crackling" (Tier: 7) (Grade: 2) — Damage, Elemental, Lightning, Attack }',
);
ModifierLineUnknownFormat.prefixCount = 0;
// #endregion ModifierLineUnknownFormat

// #region ModifierIncreaseUnknownFormat
export const ModifierIncreaseUnknownFormat = itemWithLine(
  MagicItem,
  '{ Suffix Modifier "of the Brute" (Tier: 8) — Attribute }',
  '{ Suffix Modifier "of the Brute" (Tier: 8) — Attribute — Increased by 20% }',
);
// #endregion ModifierIncreaseUnknownFormat

// #region RuneLineWithoutRuneStat
export const RuneLineWithoutRuneStat = itemWithLine(
  BowThreeAugments,
  "38% increased Physical Damage (rune)",
  "15% increased Light Radius (rune)",
);
RuneLineWithoutRuneStat.augmentSockets = {
  empty: 2,
  current: 3,
  normal: 2,
  augments: [
    createEditorItem(
      "Countess Seske's Rune of Archery",
      "Bow Attacks fire an additional Arrow",
      1,
    ),
    null,
    null,
  ],
};
// #endregion RuneLineWithoutRuneStat

// #region CatalysedRing
// Built from RareWithImplicit, not copied from the game: it adds the quality line
// of Adaptive Catalyst quality and its 20% increase on the Attribute modifier.
export const CatalysedRing = itemWithLine(
  itemWithLine(
    RareWithImplicit,
    "--------\nRequires: Level 45",
    "--------\nQuality (Attribute Modifiers): +20% (augmented)\n--------\nRequires: Level 45",
  ),
  '{ Suffix Modifier "of the Wrestler" (Tier: 7) — Attribute }',
  '{ Suffix Modifier "of the Wrestler" (Tier: 7) — Attribute — 20% Increased }',
);
CatalysedRing.quality = 20;
CatalysedRing.qualityType = "attribute_catalyst";
CatalysedRing.sectionCount = 6;
// #endregion CatalysedRing

// #region HybridDefenceRing
// Built from RareWithImplicit, not copied from the game: its Evasion prefix has two
// tags of the Carapace Catalyst, Armour and Evasion, in place of Defences.
export const HybridDefenceRing = itemWithLine(
  RareWithImplicit,
  '{ Prefix Modifier "Vaporous" (Tier: 3) — Defences }',
  '{ Prefix Modifier "Vaporous" (Tier: 3) — Armour, Evasion }',
);
// #endregion HybridDefenceRing

// #region RareJewel
// Built from RareWithImplicit, not copied from the game: the item class and base
// type name a jewel, and the requirement and implicit sections are left out.
export const RareJewel = new TestItem(`Item Class: Jewels
Rarity: Rare
Rune Loop
Ruby
--------
Item Level: 79
--------
{ Prefix Modifier "Vaporous" (Tier: 3) — Defences }
+143(124-151) to Evasion Rating
{ Suffix Modifier "of the Wrestler" (Tier: 7) — Attribute }
+12(9-12) to Strength
{ Suffix Modifier "of Warmth" (Tier: 3) — Mana }
8(8-12)% increased Mana Regeneration Rate
5% increased Light Radius
{ Suffix Modifier "of the Penguin" (Tier: 7) — Elemental, Cold, Resistance }
+15(11-15)% to Cold Resistance
`);
RareJewel.category = ItemCategory.Jewel;
RareJewel.rarity = ItemRarity.Rare;
RareJewel.itemLevel = 79;
// #endregion RareJewel

// #region MagicJewel
// Built from RareJewel, not copied from the game: magic, with its first prefix and
// suffix and the name they give.
export const MagicJewel = new TestItem(`Item Class: Jewels
Rarity: Magic
Vaporous Ruby of the Wrestler
--------
Item Level: 79
--------
{ Prefix Modifier "Vaporous" (Tier: 3) — Defences }
+143(124-151) to Evasion Rating
{ Suffix Modifier "of the Wrestler" (Tier: 7) — Attribute }
+12(9-12) to Strength
`);
MagicJewel.category = ItemCategory.Jewel;
MagicJewel.rarity = ItemRarity.Magic;
MagicJewel.itemLevel = 79;
// #endregion MagicJewel

// #region HighCritWeapon
export const HighCritWeapon = new TestItem(`Item Class: Talismans
Rarity: Magic
Devastating Spiny Talisman of Unmaking
--------
Physical Damage: 60-99
Critical Hit Chance: 15.95% (augmented)
Attacks per Second: 1.25
--------
Requires: Level 67, 258 (augmented) Str, 195 (augmented) Int
--------
Item Level: 81
--------
{ Prefix Modifier "Devastating" (Tier: 1) — Damage, Elemental, Fire, Cold, Lightning }
121(120-139)% increased Elemental Damage with Attacks
{ Suffix Modifier "of Unmaking" (Tier: 1) — Attack, Critical }
+4.95(4.41-5)% to Critical Hit Chance
`);

HighCritWeapon.category = ItemCategory.Talisman;
HighCritWeapon.rarity = ItemRarity.Magic;
HighCritWeapon.itemLevel = 81;
HighCritWeapon.weaponPHYSICAL = 79.5;
HighCritWeapon.weaponCRIT = 15.95;
HighCritWeapon.weaponAS = 1.25;
HighCritWeapon.requires = {
  level: 67,
  str: 258,
  dex: 0,
  int: 195,
};

HighCritWeapon.info.refName = "Spiny Talisman";
HighCritWeapon.sectionCount = 5;
HighCritWeapon.prefixCount = 1;
HighCritWeapon.suffixCount = 1;

// #endregion HighCritWeapon

// #region ReloadSpeedCrossbow
// Built from HighDamageRareItem, not copied from the game: its "of the Sniper" suffix
// has a Reload Speed roll, and the reload time is the base time of 0.75 divided by
// 1.49 for that 24% and the 25% Attack Speed.
export const ReloadSpeedCrossbow = itemWithLine(
  itemWithLine(
    HighDamageRareItem,
    "Reload Time: 0.60 (augmented)",
    "Reload Time: 0.50 (augmented)",
  ),
  "+7 to Level of all Projectile Skills",
  "24(20-25)% increased Reload speed",
);
ReloadSpeedCrossbow.weaponRELOAD = 0.5;
// #endregion ReloadSpeedCrossbow

// #region UniqueOnUnknownBase
// Its name and base type lines name a unique and a base that the item data does
// not have; tradeItemFallback.test.ts adds them to the trade site's item list.
export const UniqueOnUnknownBase = itemWithLine(
  itemWithLine(UniqueItem, "The Eternal Spark", "Stormglass Reverie"),
  "Crystal Focus",
  "Prism Focus",
);
UniqueOnUnknownBase.category = ItemCategory.Unknown;
UniqueOnUnknownBase.info = {
  name: "Stormglass Reverie",
  refName: "Stormglass Reverie",
  namespace: "UNIQUE",
  icon: "%NOT_FOUND%",
  tags: [],
  unique: { base: "Prism Focus" },
};
// #endregion UniqueOnUnknownBase

// #region NormalOnTradeOnlyBase
// Its name line names a base type that only the saved trade site item list
// has, so the parser finds no category for it.
export const NormalOnTradeOnlyBase = itemWithLine(
  NormalItem,
  "Superior Divine Crown",
  "Superior Gladiatoral Helm",
);
NormalOnTradeOnlyBase.category = undefined;
NormalOnTradeOnlyBase.info.refName = "Gladiatoral Helm";
// #endregion NormalOnTradeOnlyBase

// #region TempleTablet
// No copied Temple Tablet text exists here: this is TwoLineOneImplicitItem with
// its base and implicit lines replaced by the Temple Tablet's from the game data.
export const TempleTablet = itemWithLine(
  itemWithLine(
    TwoLineOneImplicitItem,
    "Delirium Precursor Tablet",
    "Temple Tablet",
  ),
  "Adds a Mirror of Delirium to a Map",
  "Adds Vaal Beacons to a Map",
);
TempleTablet.info.refName = "Temple Tablet";
// #endregion TempleTablet

// #region KeystoneUniqueLine
// Copied by a user of Exiled Exchange 2 for a bug report. Blood Magic is the
// text of its keystone stat and of a matcher of the random keystone stat.
export const KeystoneUniqueLine = new TestItem(`Item Class: Helmets
Rarity: Unique
Mask of the Sanguimancer
Face Mask
--------
Evasion Rating: 63 (augmented)
Energy Shield: 32 (augmented)
--------
Requires: Level 30, 10 Dex, 10 Int
--------
Sockets: S
--------
Item Level: 82
--------
18% increased Armour, Evasion and Energy Shield (rune)
--------
{ Unique Modifier — Attribute }
+13(10-20) to Strength
{ Unique Modifier — Attribute }
+17(10-20) to Intelligence
{ Unique Modifier — Caster, Critical }
21(20-40)% increased Critical Hit Chance for Spells
{ Unique Modifier — Life, Mana }
Blood Magic — Unscalable Value
{ Unique Modifier — Evasion, Energy Shield }
+21(20-25) to Evasion Rating
+11(10-15) to maximum Energy Shield
--------
A terror of ancient times, his identity
remains lost... but his power does not.
--------
`);
KeystoneUniqueLine.category = ItemCategory.Helmet;
KeystoneUniqueLine.rarity = ItemRarity.Unique;
KeystoneUniqueLine.info.refName = "Mask of the Sanguimancer";
// #endregion KeystoneUniqueLine

// #region SharedStatTexts
// No copied text with these lines exists here. Each item is a real copied item
// above with one modifier changed to a line whose text several stats share.
// From ArmourHighValueRareItem; Iron Reflexes is the rune of Legacy of The
// Knight-errant, and the item class does not change which stat a line matches
export const KeystoneRuneLine = itemWithLine(
  ArmourHighValueRareItem,
  "54% increased Armour, Evasion and Energy Shield (rune)",
  "Iron Reflexes (rune)",
);

// From UniqueItem, its last modifier changed to the advanced text of the stat
// that grants a random keystone, which names the range of keystones
export const RandomKeystoneLine = itemWithLine(
  UniqueItem,
  "{ Unique Modifier — Mana }\n40% increased Mana Regeneration Rate\n--------",
  "{ Unique Modifier }\nEldritch Battery(Ancestral Bond-Emergency Aid)\n--------",
);
// #endregion SharedStatTexts

// No copied text in these languages exists here: each item is a real copied
// item above with its class, rarity, name, base and property lines replaced by
// that language's client strings and item names, and other lines left out.
function sharedNameItem(
  text: string,
  refName: string,
  category: ItemCategory,
  rarity: ItemRarity,
): TestItem {
  const item = new TestItem(text);
  item.info.refName = refName;
  item.category = category;
  item.rarity = rarity;
  return item;
}

// #region BlightedNameItems
// From TwoLineOneImplicitItem
export const RuIrradiatedTablet = sharedNameItem(
  `Класс предмета: Плитка
Редкость: Редкий
Planar Challenge
Заражённая плитка
--------
Уровень предмета: 84
`,
  "Irradiated Tablet",
  ItemCategory.Tablet,
  ItemRarity.Rare,
);

export const RuNormalIrradiatedTablet = sharedNameItem(
  `Класс предмета: Плитка
Редкость: Обычный
Заражённая плитка
--------
Уровень предмета: 84
`,
  "Irradiated Tablet",
  ItemCategory.Tablet,
  ItemRarity.Normal,
);
// #endregion BlightedNameItems

// #region SharedNameItems
// From NormalItem
export const JaArrayedFocus = sharedNameItem(
  `アイテムクラス: フォーカス
レアリティ: ノーマル
整列のフォーカス
--------
エナジーシールド: 49
--------
アイテムレベル: 81
`,
  "Arrayed Focus",
  ItemCategory.Focus,
  ItemRarity.Normal,
);

// From NormalShield
export const JaArrayBuckler = sharedNameItem(
  `アイテムクラス: バックラー
レアリティ: ノーマル
整列のフォーカス
--------
ブロック率: 25%
回避力: 126
--------
アイテムレベル: 54
`,
  "Array Buckler",
  ItemCategory.Buckler,
  ItemRarity.Normal,
);

// From NormalItem
export const DePlatedVestments = sharedNameItem(
  `Gegenstandsklasse: Körperrüstungen
Seltenheit: Normal
Plattiertes Gewand
--------
Rüstung: 174
Energieschild: 60
--------
Gegenstandsstufe: 81
`,
  "Plated Vestments",
  ItemCategory.BodyArmour,
  ItemRarity.Normal,
);

// From NormalItem; Vagabond Armour and Wanderer Armour show the same defences
export const JaVagabondArmour = sharedNameItem(
  `アイテムクラス: 鎧
レアリティ: ノーマル
放浪者の鎧
--------
アーマー: 174
回避力: 60
--------
アイテムレベル: 81
`,
  "Vagabond Armour",
  ItemCategory.BodyArmour,
  ItemRarity.Normal,
);

// From UniqueItem
export const JaAtzirisDisdain = sharedNameItem(
  `アイテムクラス: 兜
レアリティ: ユニーク
アッツィリの軽蔑
金のサークレット
--------
エナジーシールド: 44
--------
アイテムレベル: 81
`,
  "Atziri's Disdain",
  ItemCategory.Helmet,
  ItemRarity.Unique,
);

// From UniqueItem
export const JaAtzirisContempt = sharedNameItem(
  `アイテムクラス: 槍
レアリティ: ユニーク
アッツィリの軽蔑
二又の槍
--------
アイテムレベル: 81
`,
  "Atziri's Contempt",
  ItemCategory.Spear,
  ItemRarity.Unique,
);

// From UniqueItem; no unique in the item data has this name on Swathed Cap
export const JaAtziriOnOtherBase = sharedNameItem(
  `アイテムクラス: 兜
レアリティ: ユニーク
アッツィリの軽蔑
巻き布の帽子
--------
アイテムレベル: 81
`,
  "Atziri's Contempt",
  ItemCategory.Spear,
  ItemRarity.Unique,
);

// #endregion SharedNameItems

// #region MagicNameWithHashOfAnotherItem
// From MagicItem, its name line changed: "ITEM::Milarofilegu" has the same 32-bit
// FNV-1a hash as "ITEM::Sapphire Ring", so the item index has a row for its first
// word that points to another item.
export const MagicNameWithHashOfAnotherItem = itemWithLine(
  MagicItem,
  "Crackling Temple Maul of the Brute",
  "Milarofilegu Temple Maul of the Brute",
);
// #endregion MagicNameWithHashOfAnotherItem

// #region HypnoticKnuckle
export const HypnoticKnuckle = new TestItem(`Item Class: Gloves
Rarity: Rare
Hypnotic Knuckle
Cultist Gauntlets
--------
Armour: 98
Evasion Rating: 90
--------
Requires: Level 75, 52 Str, 52 Dex
--------
Sockets: S
--------
Item Level: 81
--------
+18% to Fire Resistance (rune)
--------
{ Prefix Modifier "Flaring" (Tier: 1) — Damage, Physical, Attack }
Adds 17(12-19) to 26(22-32) Physical Damage to Attacks
{ Suffix Modifier "of the Lightning" (Tier: 2) — Elemental, Lightning, Resistance }
+40(36-40)% to Lightning Resistance
{ Suffix Modifier "of Consumption" (Tier: 4) — Mana }
Gain 15(15-20) Mana per enemy killed
{ Suffix Modifier "of Ferocity" (Tier: 1) — Damage, Critical }
31(30-34)% increased Critical Damage Bonus
`);
HypnoticKnuckle.category = ItemCategory.Gloves;
HypnoticKnuckle.rarity = ItemRarity.Rare;
HypnoticKnuckle.itemLevel = 81;
// #endregion HypnoticKnuckle

// #region MagicGoldRing
export const MagicGoldRing = new TestItem(`Item Class: Rings
Rarity: Magic
Razor-sharp Gold Ring of Haast
--------
Requires: Level 65
--------
Item Level: 82
--------
{ Implicit Modifier }
6(6-15)% increased Rarity of Items found
--------
{ Prefix Modifier "Razor-sharp" (Tier: 3) — Damage, Physical, Attack }
Adds 9(7-11) to 15(14-20) Physical Damage to Attacks
{ Suffix Modifier "of Haast" (Tier: 1) — Elemental, Cold, Resistance }
+43(41-45)% to Cold Resistance
`);
MagicGoldRing.category = ItemCategory.Ring;
MagicGoldRing.rarity = ItemRarity.Magic;
MagicGoldRing.itemLevel = 82;
// #endregion MagicGoldRing

// #region MagicWarlordCuirass
export const MagicWarlordCuirass = new TestItem(`Item Class: Body Armours
Rarity: Magic
Jagged Warlord Cuirass of Thermokryptance
--------
Armour: 496
--------
Requires: Level 80, 121 (unmet) Str
--------
Item Level: 81
--------
{ Implicit Modifier — Armour, Elemental }
+23(15-25)% of Armour also applies to Elemental Damage
--------
{ Prefix Modifier "Jagged" (Tier: 1) — Damage, Physical }
144(101-151) to 185(152-220) Physical Thorns damage
{ Suffix Modifier "of Thermokryptance" (Tier: 1) — Armour, Elemental }
+45(44-50)% of Armour also applies to Elemental Damage
`);
MagicWarlordCuirass.category = ItemCategory.BodyArmour;
MagicWarlordCuirass.rarity = ItemRarity.Magic;
MagicWarlordCuirass.itemLevel = 81;
// #endregion MagicWarlordCuirass

// #region RareDagger
export const RareDagger = new TestItem(`Item Class: Daggers
Rarity: Rare
Eagle Song
Plate Piercer
--------
Physical Damage: 133-263 (augmented)
Critical Hit Chance: 15.00%
Attacks per Second: 1.80
--------
Requires: Level 75, 90 (augmented) Dex, 71 (augmented) Int
--------
Sockets: S
--------
Item Level: 82
--------
{ Implicit Modifier }
Ambushing Hits with this weapon Break 1595(1500-2000) Armour
--------
{ Prefix Modifier "Tempered" (Tier: 2) — Damage, Physical, Attack }
Adds 26(21-31) to 49(36-53) Physical Damage
{ Prefix Modifier "Tyrannical" (Tier: 2) — Damage, Physical, Attack }
166(155-169)% increased Physical Damage
{ Suffix Modifier "of the Vampire" (Tier: 1) — Life, Physical, Attack }
Leeches 9.32(9-9.9)% of Physical Damage as Life
{ Suffix Modifier "of the Desperate" (Tier: 1) — Mana, Physical, Attack }
Leeches 8.21(8-8.9)% of Physical Damage as Mana
{ Suffix Modifier "of the Combatant" (Tier: 3) }
Causes 60(51-60)% increased Stun Buildup
`);
RareDagger.category = ItemCategory.Dagger;
RareDagger.rarity = ItemRarity.Rare;
RareDagger.itemLevel = 82;
// #endregion RareDagger

// #region RareRageRuby
export const RareRageRuby = new TestItem(`Item Class: Jewels
Rarity: Rare
Oblivion Stone
Ruby
--------
Item Level: 80
--------
{ Prefix Modifier "Angry" (Tier: 1) }
+1(1-2) to Maximum Rage
{ Prefix Modifier "Clashing" (Tier: 1) — Damage, Attack }
12(8-12)% increased Melee Damage
{ Suffix Modifier "of Ignition" (Tier: 1) — Elemental, Fire, Ailment }
13(12-18)% increased Flammability Magnitude
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
`);
RareRageRuby.category = ItemCategory.Jewel;
RareRageRuby.rarity = ItemRarity.Rare;
RareRageRuby.itemLevel = 80;
// #endregion RareRageRuby

// #region RareBleedingRuby
export const RareBleedingRuby = new TestItem(`Item Class: Jewels
Rarity: Rare
Armageddon Vessel
Ruby
--------
Item Level: 80
--------
{ Prefix Modifier "Haemorrhaging" (Tier: 1) — Damage, Physical, Attack, Ailment }
12(8-12)% increased Magnitude of Bleeding you inflict
{ Prefix Modifier "Clashing" (Tier: 1) — Damage, Attack }
10(8-12)% increased Melee Damage
{ Suffix Modifier "of Inspiring" (Tier: 1) }
Banner Skills have 21(16-24)% increased Duration
{ Suffix Modifier "of Raging" (Tier: 1) — Attack }
Gain 1 Rage on Melee Hit
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
`);
RareBleedingRuby.category = ItemCategory.Jewel;
RareBleedingRuby.rarity = ItemRarity.Rare;
RareBleedingRuby.itemLevel = 80;
// #endregion RareBleedingRuby

// #region MagicFineBelt
export const MagicFineBelt = new TestItem(`Item Class: Belts
Rarity: Magic
Fecund Fine Belt of the Volcano
--------
Requires: Level 62
--------
Item Level: 67
--------
{ Implicit Modifier }
Flasks gain 0.28(0.25-0.33) charges per Second
{ Implicit Modifier — Charm }
Has 1(1-2) Charm Slot
--------
{ Prefix Modifier "Fecund" (Tier: 1) — Life }
+177(160-179) to maximum Life
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+34(31-35)% to Fire Resistance
`);
MagicFineBelt.category = ItemCategory.Belt;
MagicFineBelt.rarity = ItemRarity.Magic;
MagicFineBelt.itemLevel = 67;
// #endregion MagicFineBelt

// #region RareSpiritAmulet
export const RareSpiritAmulet = new TestItem(`Item Class: Amulets
Rarity: Rare
Doom Choker
Amber Amulet
--------
Requires: Level 43
--------
Item Level: 65
--------
{ Implicit Modifier — Attribute }
+12(10-15) to Strength
--------
{ Prefix Modifier "Countess'" (Tier: 1) }
+50(47-50) to Spirit
{ Prefix Modifier "Collector's" (Tier: 2) }
15(12-15)% increased Rarity of Items found
{ Prefix Modifier "Azure" (Tier: 11) — Mana }
+27(25-34) to maximum Mana
{ Suffix Modifier "of the Fox" (Tier: 6) — Attribute }
+16(13-16) to Dexterity
`);
RareSpiritAmulet.category = ItemCategory.Amulet;
RareSpiritAmulet.rarity = ItemRarity.Rare;
RareSpiritAmulet.itemLevel = 65;
// #endregion RareSpiritAmulet

// #region MagicEmerald
export const MagicEmerald = new TestItem(`Item Class: Jewels
Rarity: Magic
Archer's Emerald of Alacrity
--------
Item Level: 79
--------
{ Prefix Modifier "Archer's" (Tier: 1) — Damage }
10(8-12)% increased Projectile Damage
{ Suffix Modifier "of Alacrity" (Tier: 1) — Attack, Speed }
4(2-4)% increased Attack Speed
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
`);
MagicEmerald.category = ItemCategory.Jewel;
MagicEmerald.rarity = ItemRarity.Magic;
MagicEmerald.itemLevel = 79;
// #endregion MagicEmerald

// #region RareEmerald
export const RareEmerald = new TestItem(`Item Class: Jewels
Rarity: Rare
Plague Bloom
Emerald
--------
Item Level: 80
--------
{ Prefix Modifier "Perforating" (Tier: 1) — Damage, Attack }
10(9-12)% increased Damage with Bows
{ Suffix Modifier "of Alacrity" (Tier: 1) — Attack, Speed }
3(2-4)% increased Attack Speed
{ Suffix Modifier "of the Woodland" (Tier: 1) — Charm }
11(8-12)% increased Charm Effect Duration
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
`);
RareEmerald.category = ItemCategory.Jewel;
RareEmerald.rarity = ItemRarity.Rare;
RareEmerald.itemLevel = 80;
// #endregion RareEmerald

// #region RareWand
export const RareWand = new TestItem(`Item Class: Wands
Rarity: Rare
Maelström Call
Dueling Wand
--------
Requires: Level 63, 108 Int
--------
Sockets: S
--------
Item Level: 81
--------
Grants Skill: Level 18 Spellslinger
--------
{ Prefix Modifier "Mazarine" (Tier: 2) — Mana }
+148(125-149) to maximum Mana
{ Prefix Modifier "Electrifying" (Tier: 2) — Damage, Elemental, Lightning }
Gain 25(25-27)% of Damage as Extra Lightning Damage
{ Suffix Modifier "of Hording" (Tier: 1) — Elemental }
+2 to maximum number of Elemental Infusions
{ Suffix Modifier "of Rot" (Tier: 2) }
33(31-37)% increased Decay inflicted
{ Suffix Modifier "of the Arctic" (Tier: 1) — Elemental, Cold, Ailment }
74(71-80)% increased Freeze Buildup
`);
RareWand.category = ItemCategory.Wand;
RareWand.rarity = ItemRarity.Rare;
RareWand.itemLevel = 81;
// #endregion RareWand

// #region WandOfTheSanguar
// No copied text exists here: this is RareWand with a suffix replaced by the one
// that Essence of the Sanguar adds, whose name and text are in the game data.
export const WandOfTheSanguar = itemWithLine(
  RareWand,
  '{ Suffix Modifier "of Rot" (Tier: 2) }\n33(31-37)% increased Decay inflicted',
  '{ Suffix Modifier "of the Sanguar" (Tier: 1) }\nEmpowered Spells are Corrupting',
);
// #endregion WandOfTheSanguar

// #region RareRubyRing
export const RareRubyRing = new TestItem(`Item Class: Rings
Rarity: Rare
Morbid Knot
Ruby Ring
--------
Requires: Level 43
--------
Item Level: 83
--------
{ Implicit Modifier — Elemental, Fire, Resistance }
+26(20-30)% to Fire Resistance
--------
{ Prefix Modifier "Darkened" (Tier: 3) — Damage, Chaos }
28(24-28)% increased Chaos Damage
{ Prefix Modifier "Virile" (Tier: 1) — Life }
+131(120-139) to maximum Life
{ Prefix Modifier "Annealed" (Tier: 4) — Damage, Physical, Attack }
Adds 8(6-10) to 15(12-17) Physical Damage to Attacks
{ Suffix Modifier "of Archaeology" (Tier: 1) }
16(15-18)% increased Rarity of Items found
{ Suffix Modifier "of the Furnace" (Tier: 4) — Elemental, Fire, Resistance }
+30(26-30)% to Fire Resistance
`);
RareRubyRing.category = ItemCategory.Ring;
RareRubyRing.rarity = ItemRarity.Rare;
RareRubyRing.itemLevel = 83;
// #endregion RareRubyRing

// #region RareAmphoraTrap
export const RareAmphoraTrap = new TestItem(`Item Class: Traps
Rarity: Rare
Spirit Kit
Amphora Trap
--------
Physical Damage: 46-69
Cold Damage: 30-56 (cold)
Critical Hit Chance: 10.00%
Attacks per Second: 1.75
--------
Requires: Level 72, 51 (augmented) Dex, 51 (augmented) Int
--------
Item Level: 80
--------
Grants Skill: Shrapnel Trap
Grants Skill: Level 17 Release Toxins
--------
{ Prefix Modifier "Frozen" (Tier: 5) — Damage, Elemental, Cold, Attack }
Adds 30(29-40) to 56(45-61) Cold Damage
{ Suffix Modifier "of the Proficient" (Tier: 1) }
35% reduced Attribute Requirements
{ Suffix Modifier "of Assimilation" (Tier: 1) — Mana }
Gain 40(36-45) Mana per enemy killed
{ Suffix Modifier "of the Arid" (Tier: 3) — Mana, Physical, Attack }
Leeches 6.2(6-6.9)% of Physical Damage as Mana
`);
RareAmphoraTrap.category = ItemCategory.Trap;
RareAmphoraTrap.rarity = ItemRarity.Rare;
RareAmphoraTrap.itemLevel = 80;
// #endregion RareAmphoraTrap

// #region RareGoldAmulet
export const RareGoldAmulet = new TestItem(`Item Class: Amulets
Rarity: Rare
Agony Medallion
Gold Amulet
--------
Requires: Level 44
--------
Item Level: 81
--------
{ Implicit Modifier }
12(12-20)% increased Rarity of Items found
--------
{ Prefix Modifier "Collector's" (Tier: 2) }
15(12-15)% increased Rarity of Items found
{ Prefix Modifier "Countess'" (Tier: 1) }
+49(47-50) to Spirit
{ Suffix Modifier "of Euphoria" (Tier: 2) — Mana }
59(50-59)% increased Mana Regeneration Rate
{ Suffix Modifier "of the Comet" (Tier: 6) — Attribute }
+11(11-13) to all Attributes
`);
RareGoldAmulet.category = ItemCategory.Amulet;
RareGoldAmulet.rarity = ItemRarity.Rare;
RareGoldAmulet.itemLevel = 81;
// #endregion RareGoldAmulet

// #region RareGoldRing
export const RareGoldRing = new TestItem(`Item Class: Rings
Rarity: Rare
Fate Circle
Gold Ring
--------
Requires: Level 59
--------
Item Level: 80
--------
{ Implicit Modifier }
14(6-15)% increased Rarity of Items found
--------
{ Prefix Modifier "Alpine" (Tier: 4) — Damage, Elemental, Cold }
21(19-23)% increased Cold Damage
{ Prefix Modifier "Rotund" (Tier: 2) — Life }
+114(100-119) to maximum Life
{ Suffix Modifier "of Magma" (Tier: 2) — Elemental, Fire, Resistance }
+40(36-40)% to Fire Resistance
{ Suffix Modifier "of the Phantom" (Tier: 1) — Attribute }
+31(31-33) to Dexterity
`);
RareGoldRing.category = ItemCategory.Ring;
RareGoldRing.rarity = ItemRarity.Rare;
RareGoldRing.itemLevel = 80;
// #endregion RareGoldRing

// #region Greentusk
export const Greentusk = new TestItem(`Item Class: One Hand Swords
Rarity: Unique
Greentusk
Sanctuary Sword
--------
Physical Damage: 20-32 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.62 (augmented)
--------
Requires: Level 10, 11 Str, 15 Dex
--------
Item Level: 66
--------
{ Implicit Modifier }
Parried lasts for an additional +2(1-2) seconds
--------
{ Unique Modifier — Damage, Physical, Attack }
Adds 10(8-12) to 15(14-20) Physical Damage
{ Unique Modifier — Attack, Speed }
12(10-15)% increased Attack Speed
{ Unique Modifier — Attribute }
+13(10-20) to Dexterity
{ Unique Modifier }
Engage applies Parried on Hit while in Off-hand
Hits do not remove the Parried Debuff while in your Main Hand
All Hits count as Consuming the Parried Debuff while in your Main Hand — Unscalable Value
--------
"By the green tusks of Gorthir were the Eternal dogs repelled,
sent scurrying back to Sarn with their tails between their legs...
or else left to feed the soil they dared sully with their conquest."
- Thane Rigwald
`);
Greentusk.category = ItemCategory.OneHandedSword;
Greentusk.rarity = ItemRarity.Unique;
Greentusk.itemLevel = 66;
// #endregion Greentusk

// #region HighRollUnique
export const HighRollUnique = new TestItem(`Item Class: Quarterstaves
Rarity: Unique
Duality
Warding Quarterstaff
--------
Physical Damage: 187-310 (augmented)
Critical Hit Chance: 10.00%
Attacks per Second: 1.69 (augmented)
--------
Requires: Level 65, 127 (unmet) Dex, 50 Int
--------
Item Level: 84
--------
{ Implicit Modifier }
+39(30-50) to maximum Runic Ward
--------
{ Unique Modifier — Damage, Physical, Attack }
298(200-300)% increased Physical Damage
{ Unique Modifier — Damage, Attack, Critical }
+21(20-30)% to Critical Damage Bonus
{ Unique Modifier — Attack, Speed }
21(12-22)% increased Attack Speed
{ Unique Modifier }
Gain Finality for 0.5 seconds per Combo expended when using Skills
{ Unique Modifier }
Gain 514(500-1000) Guard for 0.5 seconds per Combo expended when using Skills
--------
Dannig saw Seren in his mind's eye, a public ornament of
extravagance. Until she bore Cadigan a son and vanished.
Decadence covering brutality, like all Kalguuran customs.
`);
HighRollUnique.category = ItemCategory.Warstaff;
HighRollUnique.rarity = ItemRarity.Unique;
HighRollUnique.itemLevel = 84;
// #endregion HighRollUnique

// #region Wombgift
// Copied by a user of Exiled Exchange 2 for a bug report
export const Wombgift = new TestItem(`Item Class: Wombgifts
Rarity: Currency
Banded Wombgift
--------
Item Level: 65
Requires 108 Hiveblood
--------
Can grow into a Belt on the Genesis Tree
--------
Place this item into the belt womb on the Genesis Tree. Right click to retrieve from the Genesis Tree.
`);
Wombgift.category = ItemCategory.Wombgift;
Wombgift.itemLevel = 65;
// #endregion Wombgift

// #region Headhunter
// Copied by a player for a bug report
export const Headhunter = new TestItem(`Item Class: Belts
Rarity: Unique
Headhunter
Heavy Belt
--------
Requires: Level 50
--------
Item Level: 83
--------
{ Enhancement }
When stealing Slow Resistant, instead become possessed by a random Azmerian Spirit for 20 seconds
--------
{ Implicit Modifier }
21(20-30)% increased Stun Threshold
{ Implicit Modifier — Charm }
Has 2(1-2) Charm Slots
--------
{ Unique Modifier — Life }
+52(40-60) to maximum Life
{ Unique Modifier — Attribute }
+11(10-20) to Strength
{ Unique Modifier — Attribute }
+20(10-20) to Dexterity
{ Unique Modifier }
When you kill a Rare monster, you gain its Modifiers for 60 seconds
--------
"A man's soul rules from a cavern of bone, learns and
judges through flesh-born windows. The heart is meat.
The head is where the Man is."
- Lavianga, Advisor to Kaom
--------
Corrupted
--------
Note: ~b/o 390 divine
`);
Headhunter.category = ItemCategory.Belt;
Headhunter.rarity = ItemRarity.Unique;
Headhunter.itemLevel = 83;
// #endregion Headhunter

// #region EssenceOfTheSanguar
// No copied text exists here: this is written by hand in the format of other stackable currency.
export const EssenceOfTheSanguar = new TestItem(`Item Class: Stackable Currency
Rarity: Currency
Essence of the Sanguar
--------
Stack Size: 1/10
--------
Right click this item then left click a valid item to apply it.
`);
EssenceOfTheSanguar.category = ItemCategory.Currency;
EssenceOfTheSanguar.rarity = undefined;
EssenceOfTheSanguar.info.refName = "Essence of the Sanguar";
EssenceOfTheSanguar.stackSize = { value: 1, max: 10 };
// #endregion EssenceOfTheSanguar

// #region RareMinionAmulet
export const RareMinionAmulet = new TestItem(`Item Class: Amulets
Rarity: Rare
Honour Choker
Stellar Amulet
--------
Requires: Level 43
--------
Item Level: 81
--------
{ Implicit Modifier — Attribute }
+6(5-7) to all Attributes
--------
{ Prefix Modifier "Radiating" (Tier: 6) — Energy Shield }
+37(34-41) to maximum Energy Shield
{ Prefix Modifier "Countess'" (Tier: 1) }
+50(47-50) to Spirit
{ Suffix Modifier "of Fury" (Tier: 3) — Damage, Critical }
27(25-29)% increased Critical Damage Bonus
{ Suffix Modifier "of the Despot" (Tier: 2) — Minion, Gem }
+2 to Level of all Minion Skills
`);
RareMinionAmulet.category = ItemCategory.Amulet;
RareMinionAmulet.rarity = ItemRarity.Rare;
RareMinionAmulet.itemLevel = 81;
// #endregion RareMinionAmulet

// #region RareManaBoots
export const RareManaBoots = new TestItem(`Item Class: Boots
Rarity: Rare
Pandemonium Road
Sekhema Sandals
--------
Energy Shield: 183 (augmented)
--------
Requires: Level 80, 108 Int
--------
Item Level: 81
--------
{ Prefix Modifier "Chalybeous" (Tier: 1) — Mana }
+105(105-124) to maximum Mana
{ Prefix Modifier "Indomitable" (Tier: 2) — Energy Shield }
85(80-91)% increased Energy Shield
{ Prefix Modifier "Djinn's" (Tier: 2) }
35(33-38)% increased Energy Shield
+87(64-94) to Stun Threshold
{ Suffix Modifier "of the Polar Bear" (Tier: 3) — Elemental, Cold, Resistance }
+35(31-35)% to Cold Resistance
{ Suffix Modifier "of the Virtuoso" (Tier: 1) — Attribute }
+33(31-33) to Intelligence
{ Suffix Modifier "of Magma" (Tier: 2) — Elemental, Fire, Resistance }
+39(36-40)% to Fire Resistance
`);
RareManaBoots.category = ItemCategory.Boots;
RareManaBoots.rarity = ItemRarity.Rare;
RareManaBoots.itemLevel = 81;
// #endregion RareManaBoots

// #region IncreasedEffectBoots
export const IncreasedEffectBoots = new TestItem(`Item Class: Boots
Rarity: Rare
Golem Tread
Noble Sabatons
--------
Armour: 391 (augmented)
Evasion Rating: 355 (augmented)
--------
Requires: Level 70, 51 (unmet) Str, 51 Dex
--------
Sockets: S S
--------
Item Level: 81
--------
56% increased Armour, Evasion and Energy Shield (rune)
--------
{ Fractured Prefix Modifier "Magnate's" (Tier: 4) }
22(21-26)% increased Armour and Evasion
+40(25-40) to Stun Threshold
{ Prefix Modifier "Legend's" (Tier: 1) — Armour, Evasion }
99(92-100)% increased Armour and Evasion
{ Desecrated Prefix Modifier "Athlete's" (Tier: 1) — Life }
+153(140-159) to maximum Life
{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }
+38(36-40)% to Cold Resistance
{ Suffix Modifier "of Grounding" (Tier: 1) — Elemental, Lightning, Ailment }
58(56-60)% reduced Shock duration on you
{ Crafted Suffix Modifier "of the Essence" (Tier: 1) }
60% increased effect of Socketed Augment Items — Unscalable Value
--------
Fractured Item
`);
IncreasedEffectBoots.category = ItemCategory.Boots;
IncreasedEffectBoots.rarity = ItemRarity.Rare;
IncreasedEffectBoots.itemLevel = 81;
IncreasedEffectBoots.armourAR = 391;
IncreasedEffectBoots.armourEV = 355;
IncreasedEffectBoots.requires = { level: 70, str: 51, dex: 51, int: 0 };
IncreasedEffectBoots.info.refName = "Noble Sabatons";
IncreasedEffectBoots.isFractured = true;
IncreasedEffectBoots.prefixCount = 3;
IncreasedEffectBoots.suffixCount = 3;
IncreasedEffectBoots.augmentSockets = {
  empty: 0,
  current: 2,
  normal: 1,
  augments: [
    createEditorItem(
      "Greater Iron Rune",
      "18% increased Armour, Evasion and Energy Shield",
      18,
    ),
    createEditorItem(
      "Greater Iron Rune",
      "18% increased Armour, Evasion and Energy Shield",
      18,
    ),
  ],
};
// #endregion IncreasedEffectBoots

// #region RuneseekersCall
// Copied before version 1.0 of the game: no rune in the data gives 35% Spell Damage any more
export const RuneseekersCall = new TestItem(`Item Class: Wands
Rarity: Unique
Runeseeker's Call
Runemastered Runic Fork
--------
Quality: +20% (augmented)
--------
Requires: Level 84 (unmet)
--------
Sockets: S S S S S
--------
Item Level: 86
--------
105% increased Spell Damage (rune)
+3 to Level of all Spell Skills (rune)
84% increased Critical Hit Chance for Spells (rune)
Gain 39% of Damage as Extra Chaos Damage (rune)
75% chance for Spell Skills to fire 2 additional Projectiles (rune)
--------
{ Implicit Modifier }
+300 to maximum Runic Ward
--------
Grants Skill: Level 19 The Stars Answer
--------
{ Unique Modifier }
Only Runes can be Socketed in this item — Unscalable Value
{ Unique Modifier }
200% increased effect of Socketed Runes — Unscalable Value
--------
Smithed from ancient metal
wrought from the very stars.
It is a means to call upon them,
for one capable of wielding it.
--------
Corrupted
--------
Note: ~b/o 195 divine
`);
RuneseekersCall.category = ItemCategory.Wand;
RuneseekersCall.rarity = ItemRarity.Unique;
// #endregion RuneseekersCall
