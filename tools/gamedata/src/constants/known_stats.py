"""The hashes of the stats that the build handles in a special way, and the sets that name each way."""

from constants.lang import KOREAN, LANG, RUSSIAN

REDUCED_ATTRIBUTE_REQUIREMENTS = 3639275092
SANCTUM_REDUCED_GOLD_MERCHANT_COST = 3096446459
REDUCED_CHARGES_PER_USE = 388617051
FLASK_CHARGES_USED = 644456512
CHARM_CHARGES_USED = 1570770415
SLOWING_POTENCY_ON_YOU = 924253255
BLEED_WHEN_YOU_ARE_HIT = 3423694372
BLEED_WHEN_YOU_ARE_HIT_BY_ATTACK = 2155467472
DAMAGE_TAKEN_WHEN_NOT_HIT_RECENTLY = 67637087
IGNITE_EFFECT_ON_YOU = 1269971728
RITUAL_TABLET_REROLL_COST = 2282052746
RECOVERY_APPLIED_INSTANTLY = 2503377690
FEWER_ENEMIES_SURROUNDED = 2267564181
SKILL_COOLDOWN_SECONDS = 396200591
MOVEMENT_SPEED_PENALTY = 2590797182
TAKE_PERCENT_BLOCKED_DAMAGE = 2905515354
INCREASED_DAMAGE_TAKEN = 3691641145
BLEED_DURATION_ON_YOU = 1692879867
CURSE_DURATION_ON_YOU = 2920970371
MONSTER_EFFECTIVENESS = 2065500219
LIFE_REGENERATION_PERCENT = 836936635
DAMAGE_AS_LIFE_RECOUP_DURING_EFFECT = 3598623697
DAMAGE_AS_MANA_RECOUP = 472520716
DAMAGE_AS_LIFE_RECOUP = 1444556985
ABYSSAL_WASTING_TO_COLD_RES = 3979226081
ABYSSAL_WASTING_TO_FIRE_RES = 2991563371
ABYSSAL_WASTING_TO_LIGHTNING_RES = 1726353460
CHILL_ON_YOU = 1478653032
SHOCK_ON_YOU = 3801067695
RITUAL_TABLET_DEFER_COST = 1345835998
FASTER_CURSE_ACTIVATION = 1104825894
VIVISECTION_LESS_DAMAGE = 1274947822
FACEBREAKER_DAMAGE = 1955786041
WEAPON_CRITICAL_HIT_CHANCE = 518292764
ENEMIES_SLOWED = 219621047
BLOCK_CHANCE_PER_MANA = 400688688
BLOCKED_DAMAGE_WHILE_BLOCKING = 3694078435


GEAR_RARITY = 3917489142
TABLET_OR_MAP_RARITY = 2306002879
WEAPON_LIFE_LEECH = 55876295
GEAR_LIFE_LEECH = 2557965901
WEAPON_MANA_LEECH = 669069897
GEAR_MANA_LEECH = 707457662

# Stats whose trade site ids end in |<value>
JEWEL_RADIUS_CHANGE = 3891355829
JEWEL_RING_RADIUS = 3642528642
ALLOCATES_NOTABLE = 2954116742
ULTIMATUM_WAGER_TYPE = 3076483222
UNIQUE_JEWEL_PLUS_LEVEL = 448592698
DISCONNECTED_PASSIVES_AROUND_KEYSTONE = 2422708892
TIME_LOST_HISTORIC_JEWEL = 3418580811
MAGES_LEGACY = 264262054
VIVISECTION_KEYSTONE = 3831171903
LESSER_AFFINITY = 1867001943
MODERATE_AFFINITY = 3850797892
GREATER_AFFINITY = 2541588780

# Headhunter's enchantments, whose value is the number of the monster modifier that they replace
STOLEN_INTO_SPIRIT = 4029996157
STOLEN_INTO_ABYSS_MODIFIER = 3139889462
STOLEN_INTO_RUNIC_MODIFIER = 507999380
STOLEN_INTO_RARE_MODIFIER = 1030618737
STOLEN_INTO_SHRINE_BUFF = 1263439668

# The `better` in stats.ndjson of the stats where a lower value is better (-1) or values
# cannot be compared (0). Every other stat gets 1.
BETTER_LOOKUP: dict[int, int] = {
    REDUCED_ATTRIBUTE_REQUIREMENTS: -1,
    SANCTUM_REDUCED_GOLD_MERCHANT_COST: -1,
    REDUCED_CHARGES_PER_USE: -1,
    SLOWING_POTENCY_ON_YOU: -1,
    BLEED_WHEN_YOU_ARE_HIT: -1,
    BLEED_WHEN_YOU_ARE_HIT_BY_ATTACK: -1,
    DAMAGE_TAKEN_WHEN_NOT_HIT_RECENTLY: -1,
    FLASK_CHARGES_USED: -1,
    CHARM_CHARGES_USED: -1,
    IGNITE_EFFECT_ON_YOU: -1,
    JEWEL_RING_RADIUS: 0,
    ALLOCATES_NOTABLE: 0,
    TIME_LOST_HISTORIC_JEWEL: 0,
    ULTIMATUM_WAGER_TYPE: 0,
    LESSER_AFFINITY: 0,
    MODERATE_AFFINITY: 0,
    GREATER_AFFINITY: 0,
    RITUAL_TABLET_REROLL_COST: -1,
    FEWER_ENEMIES_SURROUNDED: -1,
    SKILL_COOLDOWN_SECONDS: -1,
    MOVEMENT_SPEED_PENALTY: -1,
    TAKE_PERCENT_BLOCKED_DAMAGE: -1,
    BLOCKED_DAMAGE_WHILE_BLOCKING: -1,
    INCREASED_DAMAGE_TAKEN: -1,
    BLEED_DURATION_ON_YOU: -1,
    CURSE_DURATION_ON_YOU: -1,
    CHILL_ON_YOU: -1,
    SHOCK_ON_YOU: -1,
    RITUAL_TABLET_DEFER_COST: -1,
    STOLEN_INTO_SPIRIT: 0,
    STOLEN_INTO_ABYSS_MODIFIER: 0,
    STOLEN_INTO_RUNIC_MODIFIER: 0,
    STOLEN_INTO_RARE_MODIFIER: 0,
    STOLEN_INTO_SHRINE_BUFF: 0,
}

# Stats where a lower value is better but the trade site shows the reduced form, such as
# "#% reduced Charm Charges used", so a trade search sends the negated value
TRADE_INVERTED: set[int] = {
    FLASK_CHARGES_USED,
    CHARM_CHARGES_USED,
    # Not here: mana cost of skills (474294393), whose description is already flipped
    IGNITE_EFFECT_ON_YOU,
    CHILL_ON_YOU,
    SHOCK_ON_YOU,
    VIVISECTION_LESS_DAMAGE,
}

# Stats whose filter value the app averages from four numbers, so it can have decimals
AVERAGED_VALUES: set[int] = {FACEBREAKER_DAMAGE}

# Stats with one text for a value that the trade site has with the other sign
NEGATED_ALONE: set[int] = {ENEMIES_SLOWED, BLOCK_CHANCE_PER_MANA}

# Stats that the game shows with two decimals
TWO_DECIMALS: set[int] = {WEAPON_CRITICAL_HIT_CHANCE}

VALUE_TO_DESCRIPTION_ID: dict[int, str] = {
    JEWEL_RADIUS_CHANGE: "local_jewel_display_radius_change",
    JEWEL_RING_RADIUS: "local_jewel_variable_ring_radius_value",
    ALLOCATES_NOTABLE: "mod_granted_passive_hash",
    ULTIMATUM_WAGER_TYPE: "ultimatum_wager_type_hash",
    UNIQUE_JEWEL_PLUS_LEVEL: "unique_jewel_specific_skill_level_+_level",
    DISCONNECTED_PASSIVES_AROUND_KEYSTONE: "local_unique_jewel_disconnected_passives_can_be_allocated_around_keystone_hash",
    TIME_LOST_HISTORIC_JEWEL: "local_unique_jewel_alternate_tree_seed",
    MAGES_LEGACY: "local_unique_mages_legacy_1",
    VIVISECTION_KEYSTONE: "local_vivisection_random_keystone_index",
    LESSER_AFFINITY: "unique_jewel_conquerors_demand_lesser_affinity_selection",
    MODERATE_AFFINITY: "unique_jewel_conquerors_demand_medium_affinity_selection",
    GREATER_AFFINITY: "unique_jewel_conquerors_demand_greater_affinity_selection",
}

VALUE_TO_REF: dict[int, str] = {
    JEWEL_RADIUS_CHANGE: "Upgrades Radius to #",
    JEWEL_RING_RADIUS: "Only affects Passives in # Ring",
    ALLOCATES_NOTABLE: "Allocates #",
    ULTIMATUM_WAGER_TYPE: "Sacrifice up to # to receive double on Trial completion",
    UNIQUE_JEWEL_PLUS_LEVEL: "# to Level of all # Skills",
    DISCONNECTED_PASSIVES_AROUND_KEYSTONE: "Passives in Radius of # can be Allocated\nwithout being connected to your tree",
    TIME_LOST_HISTORIC_JEWEL: "Remembrancing # songworthy deeds by the line of #\nPassives in radius are Conquered by the Kalguur",
    MAGES_LEGACY: "Legacy of #",
    VIVISECTION_KEYSTONE: "#(Ancestral Bond-Zealot's Oath)",
    LESSER_AFFINITY: "Grants Lesser # Affinity",
    MODERATE_AFFINITY: "Grants Moderate # Affinity",
    GREATER_AFFINITY: "Grants Greater # Affinity",
}

SUPPORTED_VALUES: set[int] = {
    JEWEL_RADIUS_CHANGE,
    JEWEL_RING_RADIUS,
    ALLOCATES_NOTABLE,
    TIME_LOST_HISTORIC_JEWEL,
    DISCONNECTED_PASSIVES_AROUND_KEYSTONE,
    UNIQUE_JEWEL_PLUS_LEVEL,
    MAGES_LEGACY,
    VIVISECTION_KEYSTONE,
    ULTIMATUM_WAGER_TYPE,
    LESSER_AFFINITY,
    MODERATE_AFFINITY,
    GREATER_AFFINITY,
}

# Stats whose values each name one thing, so each matcher also gets the range of names
NAMED_VALUES: set[int] = {MAGES_LEGACY, VIVISECTION_KEYSTONE}

STOLEN_MODIFIERS: set[int] = {
    STOLEN_INTO_SPIRIT,
    STOLEN_INTO_ABYSS_MODIFIER,
    STOLEN_INTO_RUNIC_MODIFIER,
    STOLEN_INTO_RARE_MODIFIER,
    STOLEN_INTO_SHRINE_BUFF,
}

UNIQUE_ITEMS_FIXED_STATS: dict[str, list[str]] = {
    "Darkness Enthroned": ["#% increased effect of Socketed Items", "Has # Charm Slot"],
    "Cursecarver": [
        "#% increased Spell Damage",
        "#% increased Cast Speed",
        "#% increased Mana Regeneration Rate",
        "Gain # Life per Enemy Killed",
    ],
    "The Unborn Lich": ["#% increased Desecrated Modifier magnitudes"],
    "Morior Invictus": ["#% increased Armour, Evasion and Energy Shield"],
    "Rite of Passage": ["Used when you Kill a Rare or Unique Enemy"],
    "Grip of Kulemak": [
        "Inflict Abyssal Wasting on Hit",
        "#% increased Presence Area of Effect",
        "#% increased Light Radius",
    ],
    "Heroic Tragedy": ["Historic"],
    "Undying Hate": ["Historic"],
    "Megalomaniac": [],
    "From Nothing": [],
    "Prism of Belief": [],
    "Heart of the Well": [],
    "Against the Darkness": [],
    "Flesh Crucible": [],
    "Split Personality": [],
    "Voices": [],
    "Pale Sovereign's Demand": [],
    "Loreweave": [
        "Adds # to # Physical Damage to Attacks",
        "# to Accuracy Rating",
        "# to Maximum Mana",
        "#% increased Rarity of Items found",
        "#% to Quality of all Skills",
        "#% increased Cast Speed",
        "Your Maximum Resistances are #%",
    ],
    "Mastered Domain": ["Adds Irradiated to a Map \n# use remaining"],
    "Runeseeker's Call": [
        "#% increased effect of Socketed Runes",
        "Only Runes can be Socketed in this item",
    ],
}

SAME_TRANSLATIONS_DIFFERENT_STATS: dict[LANG, dict[str, list[str]]] = {
    RUSSIAN: {
        f"explicit.stat_{GEAR_RARITY}": [f"explicit.stat_{TABLET_OR_MAP_RARITY}"],
        f"explicit.stat_{TABLET_OR_MAP_RARITY}": [f"explicit.stat_{GEAR_RARITY}"],
    },
    KOREAN: {
        f"explicit.stat_{WEAPON_LIFE_LEECH}": [f"explicit.stat_{GEAR_LIFE_LEECH}"],
        f"explicit.stat_{GEAR_LIFE_LEECH}": [f"explicit.stat_{WEAPON_LIFE_LEECH}"],
        f"explicit.stat_{WEAPON_MANA_LEECH}": [f"explicit.stat_{GEAR_MANA_LEECH}"],
        f"explicit.stat_{GEAR_MANA_LEECH}": [f"explicit.stat_{WEAPON_MANA_LEECH}"],
    },
}

ALWAYS_POSITIVE: set[int] = {
    MONSTER_EFFECTIVENESS,
    LIFE_REGENERATION_PERCENT,
    DAMAGE_AS_LIFE_RECOUP_DURING_EFFECT,
    DAMAGE_AS_MANA_RECOUP,
    DAMAGE_AS_LIFE_RECOUP,
    ABYSSAL_WASTING_TO_COLD_RES,
    ABYSSAL_WASTING_TO_FIRE_RES,
    ABYSSAL_WASTING_TO_LIGHTNING_RES,
}

ACTUALLY_NEGATE_FLIPPED_IN_GAME: set[int] = {
    FASTER_CURSE_ACTIVATION,
}
