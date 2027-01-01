"""Keeps the stats that share a text apart, and nests them with the test that picks one for an item."""

import json
import logging
import os
from typing import TypedDict, cast

import pandas as pd

from constants.filenames import MODS
from constants.lang import ENGLISH, LANG
from stores.game_store import GameStore

logger = logging.getLogger(__name__)

GROUPS_FILE = os.path.join(os.path.dirname(__file__), "../constants/stat_groups.json")
# Between the English text of a group's stat and its number, so the build has one ref for each stat
MARK = "\0"


class StatGroup(TypedDict):
    resolve: dict[str, object]
    # The trade ids of each stat, without their modifier type
    stats: list[list[str]]


def trade_key(trade_id: str) -> str:
    """Returns a trade id without its modifier type and value: stat_1 for explicit.stat_1|2."""
    return trade_id.split(".", 1)[1].split("|")[0]


def load_groups(lang: LANG, path: str = GROUPS_FILE) -> list[StatGroup]:
    """Returns the groups of a language and those of English whose stats it does not group in another way."""
    with open(path, "r", encoding="utf-8") as f:
        groups = cast(dict[str, list[StatGroup]], json.load(f))
    if lang == ENGLISH:
        return groups[ENGLISH]
    own = groups.get(lang, [])
    own_keys = {key for group in own for keys in group["stats"] for key in keys}
    shared = [
        group
        for group in groups[ENGLISH]
        if own_keys.isdisjoint(key for keys in group["stats"] for key in keys)
    ]
    return own + shared


def with_mod_names(groups: list[StatGroup], store: GameStore) -> list[StatGroup]:
    """Returns the groups with the name of each modifier in place of its id in a with-mod test."""
    mods = store.get(MODS)
    names = dict(zip(mods["Id"], mods["Name"]))

    def named(group: StatGroup) -> StatGroup:
        resolve = group["resolve"]
        if resolve["strat"] != "with-mod":
            return group
        tests = cast(list[dict[str, str] | None], resolve["test"])
        test = [entry and {**entry, "mod": str(names[entry["mod"]])} for entry in tests]
        return {"resolve": {**resolve, "test": test}, "stats": group["stats"]}

    return [named(group) for group in groups]


def mark_grouped(stats: pd.DataFrame, groups: list[StatGroup]) -> pd.DataFrame:
    """Gives the trade rows of each stat of a group one ref of their own: its English text and a number."""
    members = [keys for group in groups for keys in group["stats"]]
    member_of = {key: number for number, keys in enumerate(members) for key in keys}
    # A row with a |<value> takes its ref from VALUE_TO_REF
    plain = ~stats["id"].str.contains("|", regex=False)
    number = stats["id"].map(trade_key).map(member_of).where(plain)
    text = stats["ref"].groupby(number).first()
    marked = stats.copy()
    grouped = number.notna()
    marked.loc[grouped, "ref"] = [
        f"{text[member]}{MARK}{int(member)}" for member in number[grouped]
    ]
    return marked


def is_marked(refs: pd.Series) -> pd.Series:
    return refs.str.contains(MARK, regex=False)


def unmarked(refs: pd.Series) -> pd.Series:
    return refs.str.split(MARK).str[0]


def _row_of_key(stats: list[dict[str, object]]) -> dict[str, int]:
    """Returns the row of the stat that has each trade id, first of the stats that list it as their first."""
    rows: dict[str, int] = {}
    for is_first in (True, False):
        for row, stat in enumerate(stats):
            trade = cast(dict[str, dict[str, list[str]] | None], stat["trade"])
            for ids in (trade.get("ids") or {}).values():
                for trade_id in ids[:1] if is_first else ids:
                    _ = rows.setdefault(trade_key(trade_id), row)
    return rows


def _record(row: dict[str, object]) -> dict[str, object]:
    """Returns a stat row without its missing values."""
    return {
        name: value
        for name, value in row.items()
        if isinstance(value, (list, dict)) or not pd.isna(value)  # pyright: ignore[reportArgumentType, reportCallIssue] a scalar here
    }


def nest_groups(stats: pd.DataFrame, groups: list[StatGroup]) -> pd.DataFrame:
    """Returns the stats with each group as one row, with its `resolve` and its `stats`."""
    records = [
        cast(dict[str, object], record) for record in stats.to_dict(orient="records")
    ]
    row_of = _row_of_key(records)
    nested: list[dict[str, object]] = []
    used: set[int] = set()
    for group in groups:
        rows = [
            next((row_of[key] for key in keys if key in row_of), None)
            for keys in group["stats"]
        ]
        found = [(index, row) for index, row in enumerate(rows) if row is not None]
        if len({row for _, row in found}) < 2:
            continue
        resolve = dict(group["resolve"])
        if "test" in resolve:
            tests = cast(list[object], resolve["test"])
            resolve["test"] = [tests[index] for index, _ in found]
        members = [_record(records[row]) for _, row in found]
        nested.append({"resolve": resolve, "stats": members})
        used.update(row for _, row in found)
    _warn_about_shared_texts(records, used)
    if not nested:
        return stats
    rest = stats.loc[[row not in used for row in range(len(stats))]]
    # Without object columns, the missing cells of the group rows turn whole numbers into 1.0
    return pd.concat(
        [rest.astype(object), pd.DataFrame(nested, dtype=object)], ignore_index=True
    )


def _warn_about_shared_texts(records: list[dict[str, object]], used: set[int]) -> None:
    """Logs each stat outside the groups that has a text of a grouped stat, since the app cannot pick one."""

    def texts(row: int) -> set[str]:
        matchers = cast(list[dict[str, str]], records[row]["matchers"])
        return {matcher["string"] for matcher in matchers}

    grouped = {text for row in used for text in texts(row)}
    for row, record in enumerate(records):
        if row not in used and not grouped.isdisjoint(texts(row)):
            logger.warning(
                f"The stat {record['id']} has a text of a stat group, add it to stat_groups.json"
            )
