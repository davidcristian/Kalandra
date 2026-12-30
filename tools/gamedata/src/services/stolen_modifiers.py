"""Names the monster modifiers in Headhunter's enchantments, such as "When stealing Hasted, ..."."""

import pandas as pd

from constants.filenames import ARCHNEMESIS_MODS, INDEXABLE_MONSTER_MODS
from constants.known_stats import STOLEN_MODIFIERS
from models.matcher import Matcher
from stores.game_store import GameStore

# The export's schema has no name for the column with the Mods row of a monster modifier
MODS_ROW = ""


def monster_modifier_names(store: GameStore) -> dict[int, str]:
    """Returns the name of each monster modifier by its number in the enchantments, which starts at 1."""
    mods = store.get(ARCHNEMESIS_MODS)
    names = dict(zip(mods["Mod"], mods["Name"]))
    rows = store.get(INDEXABLE_MONSTER_MODS)
    return {
        int(index) + 1: str(names[mods_row])
        for index, mods_row in zip(rows["_index"], rows[MODS_ROW])
    }


def name_stolen_modifiers(stats: pd.DataFrame, store: GameStore) -> pd.DataFrame:
    """Gives each enchantment a matcher for each monster modifier, and marks its number as the searched value."""
    names = monster_modifier_names(store)

    def named(matchers: list[Matcher]) -> list[Matcher]:
        return [
            {"string": matcher["string"].replace("#", name, 1), "value": number}
            for matcher in matchers
            for number, name in names.items()
        ]

    stolen = [bool(STOLEN_MODIFIERS.intersection(hashes)) for hashes in stats["hash"]]
    matchers = [
        named(row) if is_stolen else row
        for row, is_stolen in zip(stats["matchers"], stolen)
    ]
    trades = [
        {**trade, "option": True, "byValue": True} if is_stolen else trade
        for trade, is_stolen in zip(stats["trade"], stolen)
    ]
    return stats.assign(
        matchers=pd.Series(matchers, index=stats.index, dtype=object),
        trade=pd.Series(trades, index=stats.index, dtype=object),
    )
