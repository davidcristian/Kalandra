import re
from pathlib import Path

import pytest

from constants.client_string_data import (
    CLIENT_STRING_ARRAYS,
    CLIENT_STRING_KEY_VALUES,
    CLIENT_STRING_REGEX,
)
from constants.lang import (
    CHINESE,
    ENGLISH,
    FRENCH,
    GERMAN,
    JAPANESE,
    KOREAN,
    LANG,
    SPANISH,
)

INTERFACES = (
    Path(__file__).parents[5]
    / "app"
    / "renderer"
    / "src"
    / "assets"
    / "data"
    / "interfaces.ts"
)


def translation_dict_keys() -> set[str]:
    """Returns the keys of the TranslationDict type that the app reads client_strings.js with."""
    text = INTERFACES.read_text(encoding="utf-8")
    body = text.split("export interface TranslationDict {", 1)[1].split("\n}", 1)[0]
    return set(re.findall(r"^\s*(\w+):", body, re.MULTILINE))


def test_every_key_the_tool_writes_is_a_key_of_the_app_translation_dict():
    written = {
        s.my_key
        for s in [
            *CLIENT_STRING_KEY_VALUES,
            *CLIENT_STRING_ARRAYS,
            *CLIENT_STRING_REGEX,
        ]
    }

    assert len(translation_dict_keys()) > 100
    assert written - translation_dict_keys() == set()


@pytest.mark.parametrize(
    ("lang", "header", "expected"),
    [
        (ENGLISH, 'Suffix Modifier "{0}"', "Suffix Modifier"),
        (FRENCH, "Suffixe : « {0} »", "Suffixe :"),
        (JAPANESE, "サフィックスモッド 「{0}」", "サフィックスモッド"),
        (JAPANESE, "プレフィックスモッド「{0}」", "プレフィックスモッド"),
    ],
)
def test_the_side_of_a_modifier_ends_before_the_quote_of_its_name(
    lang: LANG, header: str, expected: str
):
    (suffix,) = [s for s in CLIENT_STRING_KEY_VALUES if s.my_key == "SUFFIX_MODIFIER"]

    assert suffix.value({"ModDescriptionLineSuffix": header}.__getitem__, lang) == (
        expected
    )


@pytest.mark.parametrize(
    ("lang", "header", "expected"),
    [
        (
            FRENCH,
            "Suffixe : « de l'Adoration »\u00a0(Palier : 2)",
            ("Suffixe :", "de l'Adoration", "2"),
        ),
        (FRENCH, "Modificateur Implicite", ("Modificateur Implicite", None, None)),
        (
            JAPANESE,
            "サフィックスモッド 「格納の」 (ティア: 2)",
            ("サフィックスモッド", "格納の", "2"),
        ),
        (
            JAPANESE,
            'サフィックスモッド "格納の"',
            ("サフィックスモッド", "格納の", None),
        ),
    ],
)
def test_the_modifier_line_reads_the_quotes_of_french_and_japanese(
    lang: LANG, header: str, expected: tuple[str, str | None, str | None]
):
    (line,) = [s for s in CLIENT_STRING_REGEX if s.my_key == "MODIFIER_LINE"]
    written = line.string(dict[str, str]().__getitem__, lang)
    pattern = written.split("MODIFIER_LINE: /", 1)[1].removesuffix("/,")

    # JavaScript writes a named group as (?<name>...)
    match = re.match(pattern.replace("(?<", "(?P<"), header)

    assert match is not None
    assert match.group("type", "name", "tier") == expected


ENGLISH_WAYSTONE_CLIENT_STRINGS = {
    "NumberOfPortalsPerWaystone": "[LimitedRespawn|Revives Available]",
    "ItemDisplayMapPack": "[Pack|Pack Size]",
    "ItemDisplayMapMagicMonsterQuantityBonus": "Magic Monsters",
    "ItemDisplayMapRareMonsterQuantityBonus": "Rare Monsters",
    "ItemDisplayMapWaystoneDropChance": "Waystone Drop Chance",
    "ItemDisplayMapItemRarity": "[ItemRarity|Item Rarity]",
    "ItemDisplayMapTier": "Waystone Tier",
}


def test_waystone_client_strings_read_the_ids_of_the_current_game():
    waystone = [s for s in CLIENT_STRING_KEY_VALUES if s.my_key.startswith("WAYSTONE_")]

    values = {
        s.my_key: s.value(ENGLISH_WAYSTONE_CLIENT_STRINGS.__getitem__, ENGLISH)
        for s in waystone
    }

    assert values == {
        "WAYSTONE_REVIVES": "Revives Available: ",
        "WAYSTONE_PACK_SIZE": "Pack Size: ",
        "WAYSTONE_MAGIC_MONSTERS": "Magic Monsters: ",
        "WAYSTONE_RARE_MONSTERS": "Rare Monsters: ",
        "WAYSTONE_DROP_CHANCE": "Waystone Drop Chance: ",
        "WAYSTONE_RARITY": "Item Rarity: ",
        "WAYSTONE_TIER": "Waystone Tier",
    }


@pytest.mark.parametrize(
    ("lang", "game_text", "expected"),
    [
        (ENGLISH, "[Ward|Runic Ward]", "Runic Ward: "),
        (GERMAN, "[Ward|Runenschutz]", "Runenschutz: "),
        (CHINESE, "保護", "保護: "),
    ],
)
def test_runic_ward_reads_the_armour_label_of_each_language(
    lang: LANG, game_text: str, expected: str
):
    (runic_ward,) = [s for s in CLIENT_STRING_KEY_VALUES if s.my_key == "RUNIC_WARD"]

    assert (
        runic_ward.value({"ItemDisplayArmourWard": game_text}.__getitem__, lang)
        == expected
    )


@pytest.mark.parametrize(
    ("lang", "game_text", "expected"),
    [
        (ENGLISH, "[MartialWeapon|Martial Weapon]", "Martial Weapon"),
        (GERMAN, "[MartialWeapon|Kampfwaffe]", "Kampfwaffe"),
    ],
)
def test_martial_weapon_reads_the_soul_core_weapon_category(
    lang: LANG, game_text: str, expected: str
):
    (martial,) = [s for s in CLIENT_STRING_KEY_VALUES if s.my_key == "MARTIAL_WEAPON"]

    assert (
        martial.value({"SoulCoreCategoryWeapons": game_text}.__getitem__, lang)
        == expected
    )


@pytest.mark.parametrize(
    ("lang", "game_text", "expected"),
    [
        (
            ENGLISH,
            {"ItemPopupUnidentified": "Unidentified", "Tier": "Tier"},
            {"ITEM_UNIDENTIFIED": "Unidentified", "TIER": "Tier"},
        ),
        (
            GERMAN,
            {"ItemPopupUnidentified": "Nicht identifiziert", "Tier": "Level"},
            {"ITEM_UNIDENTIFIED": "Nicht identifiziert", "TIER": "Level"},
        ),
    ],
)
def test_unidentified_tag_strings_are_the_game_text_of_each_language(
    lang: LANG, game_text: dict[str, str], expected: dict[str, str]
):
    values = {
        s.my_key: s.value(game_text.__getitem__, lang)
        for s in CLIENT_STRING_KEY_VALUES
        if s.my_key in expected
    }

    assert values == expected


@pytest.mark.parametrize(
    ("key", "lang", "game_text", "expected"),
    [
        (
            "LOG_LEVEL_UP",
            KOREAN,
            {"HUDContactCharacterLevelChanged": "{0}의 레벨이 {1}이(가) 되었습니다"},
            r"(?<char_name>.*) \((?<char_class>.*)\)의 레벨이 (?<level>\d+)이\(가\) 되었습니다",
        ),
        (
            "LOG_LEVEL_UP",
            FRENCH,
            {"HUDContactCharacterLevelChanged": "{0} vient de passer au niveau {1}."},
            r"(?<char_name>.*) \((?<char_class>.*)\) vient de passer au niveau (?<level>\d+)\.",
        ),
        (
            "EATER_IMPLICIT",
            SPANISH,
            {
                "ModDescriptionLineGreatTangleImplicit": "Mod. implícito del Devorador de mundos ({0})"
            },
            r"Mod\. implícito del Devorador de mundos \((?<rank>.+)\)",
        ),
        (
            "FLASK_CHARGES",
            ENGLISH,
            {"ItemDisplayChargesNCharges": "Currently has {0} Charges"},
            r"Currently has \d+ Charges",
        ),
        (
            "MODIFIER_LINE",
            ENGLISH,
            {
                "ModDescriptionLineTier": " (Tier: {0})",
                "ModDescriptionLineRank": " (Rank: {0})",
            },
            r'(?<type>[^"]+)(?:\s+"(?<name>[^"]*)")?(?:\s*\(Tier: (?<tier>\d+)\))?(?:\s*\(Rank: (?<rank>\d+)\))?',
        ),
    ],
)
def test_regex_client_strings_match_the_game_text_literally(
    key: str, lang: LANG, game_text: dict[str, str], expected: str
):
    (client_string,) = [s for s in CLIENT_STRING_REGEX if s.my_key == key]

    assert client_string.value(game_text.__getitem__, lang) == expected
