import pandas as pd

from constants.filenames import ARCHNEMESIS_MODS, INDEXABLE_MONSTER_MODS
from constants.known_stats import STOLEN_INTO_ABYSS_MODIFIER, STOLEN_INTO_SPIRIT
from services.stolen_modifiers import monster_modifier_names, name_stolen_modifiers

LIFE = 3299347043


class FakeGameStore:
    """Gives the two tables as the export writes them, in another order than the numbers."""

    def get(self, name: str) -> pd.DataFrame:
        tables = {
            ARCHNEMESIS_MODS: [
                {"_index": 0, "Mod": 5341, "Name": "Widersteht Verlangsamungen"},
                {"_index": 1, "Mod": 5275, "Name": "[Tag|Kein Diebstahl]"},
                {"_index": 2, "Mod": 5280, "Name": "Eile"},
            ],
            INDEXABLE_MONSTER_MODS: [
                {"_index": 0, "": 5280},
                {"_index": 1, "": 5341},
            ],
        }
        return pd.DataFrame(tables[name])


def stat(stat_hash: int, text: str) -> dict[str, object]:
    return {
        "ref": f"ref of {stat_hash}",
        "hash": [stat_hash],
        "matchers": [{"string": text}],
        "trade": {"ids": {"enchant": [f"enchant.stat_{stat_hash}"]}},
    }


def test_monster_modifier_names_counts_the_exported_rows_from_1() -> None:
    assert monster_modifier_names(FakeGameStore()) == {
        1: "Eile",
        2: "Widersteht Verlangsamungen",
    }


def test_each_enchantment_gets_a_matcher_and_a_number_for_each_modifier() -> None:
    # The builder joins two tables, so two rows can have the same index
    stats = pd.DataFrame(
        [
            stat(STOLEN_INTO_SPIRIT, "Wenn Ihr # stehlt, werdet Ihr besessen"),
            stat(LIFE, "# zu maximalem Leben"),
            stat(STOLEN_INTO_ABYSS_MODIFIER, "Statt # erhaltet Ihr # Modifikator"),
        ],
        index=[0, 1, 0],
    )

    named = name_stolen_modifiers(stats, FakeGameStore())

    assert named["matchers"].to_list() == [
        [
            {"string": "Wenn Ihr Eile stehlt, werdet Ihr besessen", "value": 1},
            {
                "string": "Wenn Ihr Widersteht Verlangsamungen stehlt, werdet Ihr besessen",
                "value": 2,
            },
        ],
        [{"string": "# zu maximalem Leben"}],
        [
            {"string": "Statt Eile erhaltet Ihr # Modifikator", "value": 1},
            {
                "string": "Statt Widersteht Verlangsamungen erhaltet Ihr # Modifikator",
                "value": 2,
            },
        ],
    ]
    assert named["trade"].to_list() == [
        {
            "ids": {"enchant": [f"enchant.stat_{STOLEN_INTO_SPIRIT}"]},
            "option": True,
            "byValue": True,
        },
        {"ids": {"enchant": [f"enchant.stat_{LIFE}"]}},
        {
            "ids": {"enchant": [f"enchant.stat_{STOLEN_INTO_ABYSS_MODIFIER}"]},
            "option": True,
            "byValue": True,
        },
    ]
