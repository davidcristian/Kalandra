"""The names of the files the build reads: trade data, game tables, stat descriptions and the image cache."""

from typing import Literal

# The trade site's data files in data/json/<lang>/
ITEMS_JSON = "items.json"
STATS_JSON = "stats.json"
STATIC_JSON = "static.json"

GAME_API_TABLES_TYPE = Literal[
    "ArchnemesisMods.json",
    "ArmourTypes.json",
    "BaseItemTypes.json",
    "BlightCraftingItems.json",
    "BlightCraftingRecipes.json",
    "BlightCraftingResults.json",
    "ClientStrings.json",
    "ExpeditionFactions.json",
    "GoldModPrices.json",
    "IndexableMonsterMods.json",
    "ItemClassCategories.json",
    "ItemClasses.json",
    "ItemVisualIdentity.json",
    "Mods.json",
    "PassiveSkills.json",
    "SkillGemInfo.json",
    "SkillGems.json",
    "SoulCoreStatCategories.json",
    "SoulCoreStats.json",
    "SoulCoreTypes.json",
    "SoulCores.json",
    "Stats.json",
    "Tags.json",
    "UniqueStashLayout.json",
    "WeaponTypes.json",
    "Words.json",
]

ARCHNEMESIS_MODS = "ArchnemesisMods.json"
ARMOUR_TYPES = "ArmourTypes.json"
BASE_ITEM_TYPES = "BaseItemTypes.json"
BLIGHT_CRAFTING_ITEMS = "BlightCraftingItems.json"
BLIGHT_CRAFTING_RECIPES = "BlightCraftingRecipes.json"
BLIGHT_CRAFTING_RESULTS = "BlightCraftingResults.json"
CLIENT_STRINGS = "ClientStrings.json"
EXPEDITION_FACTIONS = "ExpeditionFactions.json"
GOLD_MOD_PRICES = "GoldModPrices.json"
INDEXABLE_MONSTER_MODS = "IndexableMonsterMods.json"
ITEM_CLASS_CATEGORIES = "ItemClassCategories.json"
ITEM_CLASSES = "ItemClasses.json"
ITEM_VISUAL_IDENTITY = "ItemVisualIdentity.json"
MODS = "Mods.json"
PASSIVE_SKILLS = "PassiveSkills.json"
SKILL_GEM_INFO = "SkillGemInfo.json"
SKILL_GEMS = "SkillGems.json"
SOUL_CORE_STAT_CATEGORIES = "SoulCoreStatCategories.json"
SOUL_CORE_STATS = "SoulCoreStats.json"
SOUL_CORE_TYPES = "SoulCoreTypes.json"
SOUL_CORES = "SoulCores.json"
STATS = "Stats.json"
TAGS = "Tags.json"
UNIQUE_STASH_LAYOUT = "UniqueStashLayout.json"
WEAPON_TYPES = "WeaponTypes.json"
WORDS = "Words.json"

GAME_API_TABLES = (
    ARCHNEMESIS_MODS,
    ARMOUR_TYPES,
    BASE_ITEM_TYPES,
    BLIGHT_CRAFTING_ITEMS,
    BLIGHT_CRAFTING_RECIPES,
    BLIGHT_CRAFTING_RESULTS,
    CLIENT_STRINGS,
    EXPEDITION_FACTIONS,
    GOLD_MOD_PRICES,
    INDEXABLE_MONSTER_MODS,
    ITEM_CLASS_CATEGORIES,
    ITEM_CLASSES,
    ITEM_VISUAL_IDENTITY,
    MODS,
    PASSIVE_SKILLS,
    SKILL_GEM_INFO,
    SKILL_GEMS,
    SOUL_CORE_STAT_CATEGORIES,
    SOUL_CORE_STATS,
    SOUL_CORE_TYPES,
    SOUL_CORES,
    STATS,
    TAGS,
    UNIQUE_STASH_LAYOUT,
    WEAPON_TYPES,
    WORDS,
)


STAT_DESCRIPTION_FILES_TYPE = Literal[
    "data@StatDescriptions@active_skill_gem_stat_descriptions.csd",
    "data@StatDescriptions@advanced_mod_stat_descriptions.csd",
    "data@StatDescriptions@atlas_stat_descriptions.csd",
    "data@StatDescriptions@character_panel_gamepad_stat_descriptions.csd",
    "data@StatDescriptions@character_panel_stat_descriptions.csd",
    "data@StatDescriptions@chest_stat_descriptions.csd",
    "data@StatDescriptions@endgame_map_stat_descriptions.csd",
    "data@StatDescriptions@expedition_relic_stat_descriptions.csd",
    "data@StatDescriptions@gem_stat_descriptions.csd",
    "data@StatDescriptions@heist_equipment_stat_descriptions.csd",
    "data@StatDescriptions@leaguestone_stat_descriptions.csd",
    "data@StatDescriptions@map_stat_descriptions.csd",
    "data@StatDescriptions@meta_gem_stat_descriptions.csd",
    "data@StatDescriptions@monster_stat_descriptions.csd",
    "data@StatDescriptions@passive_skill_aura_stat_descriptions.csd",
    "data@StatDescriptions@passive_skill_stat_descriptions.csd",
    "data@StatDescriptions@primordial_altar_stat_descriptions.csd",
    "data@StatDescriptions@sanctum_relic_stat_descriptions.csd",
    "data@StatDescriptions@sentinel_stat_descriptions.csd",
    "data@StatDescriptions@skill_stat_descriptions.csd",
    "data@StatDescriptions@stat_descriptions.csd",
    "data@StatDescriptions@tablet_stat_descriptions.csd",
    "data@StatDescriptions@utility_flask_buff_stat_descriptions.csd",
]

ACTIVE_SKILL_GEM_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@active_skill_gem_stat_descriptions.csd"
)
ADVANCED_MOD_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@advanced_mod_stat_descriptions.csd"
)
ATLAS_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@atlas_stat_descriptions.csd"
)
CHARACTER_PANEL_GAMEPAD_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@character_panel_gamepad_stat_descriptions.csd"
)
CHARACTER_PANEL_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@character_panel_stat_descriptions.csd"
)
CHEST_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@chest_stat_descriptions.csd"
)
ENDGAME_MAP_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@endgame_map_stat_descriptions.csd"
)
EXPEDITION_RELIC_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@expedition_relic_stat_descriptions.csd"
)
GEM_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@gem_stat_descriptions.csd"
)
HEIST_EQUIPMENT_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@heist_equipment_stat_descriptions.csd"
)
LEAGUESTONE_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@leaguestone_stat_descriptions.csd"
)
MAP_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@map_stat_descriptions.csd"
)
META_GEM_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@meta_gem_stat_descriptions.csd"
)
MONSTER_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@monster_stat_descriptions.csd"
)
PASSIVE_SKILL_AURA_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@passive_skill_aura_stat_descriptions.csd"
)
PASSIVE_SKILL_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@passive_skill_stat_descriptions.csd"
)
PRIMORDIAL_ALTAR_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@primordial_altar_stat_descriptions.csd"
)
SANCTUM_RELIC_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@sanctum_relic_stat_descriptions.csd"
)
SENTINEL_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@sentinel_stat_descriptions.csd"
)
SKILL_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@skill_stat_descriptions.csd"
)
STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@stat_descriptions.csd"
)
TABLET_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@tablet_stat_descriptions.csd"
)
UTILITY_FLASK_BUFF_STAT_DESCRIPTIONS: STAT_DESCRIPTION_FILES_TYPE = (
    "data@StatDescriptions@utility_flask_buff_stat_descriptions.csd"
)

STAT_DESCRIPTION_FILES = (
    ACTIVE_SKILL_GEM_STAT_DESCRIPTIONS,
    ADVANCED_MOD_STAT_DESCRIPTIONS,
    ATLAS_STAT_DESCRIPTIONS,
    CHARACTER_PANEL_GAMEPAD_STAT_DESCRIPTIONS,
    CHARACTER_PANEL_STAT_DESCRIPTIONS,
    CHEST_STAT_DESCRIPTIONS,
    ENDGAME_MAP_STAT_DESCRIPTIONS,
    EXPEDITION_RELIC_STAT_DESCRIPTIONS,
    GEM_STAT_DESCRIPTIONS,
    HEIST_EQUIPMENT_STAT_DESCRIPTIONS,
    LEAGUESTONE_STAT_DESCRIPTIONS,
    MAP_STAT_DESCRIPTIONS,
    META_GEM_STAT_DESCRIPTIONS,
    MONSTER_STAT_DESCRIPTIONS,
    PASSIVE_SKILL_AURA_STAT_DESCRIPTIONS,
    PASSIVE_SKILL_STAT_DESCRIPTIONS,
    PRIMORDIAL_ALTAR_STAT_DESCRIPTIONS,
    SANCTUM_RELIC_STAT_DESCRIPTIONS,
    SENTINEL_STAT_DESCRIPTIONS,
    SKILL_STAT_DESCRIPTIONS,
    TABLET_STAT_DESCRIPTIONS,
    UTILITY_FLASK_BUFF_STAT_DESCRIPTIONS,
    STAT_DESCRIPTIONS,
)

ITEM_IMAGE_CACHE = "itemImageCache.json"
OLD_ITEM_IMAGE_CACHE = "itemImageCache.old.json"
