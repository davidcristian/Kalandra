import json
import logging
from pathlib import Path

import pandas as pd
import pytest

from services.exchange_items import with_exchange_items
from stores.trade_store import TradeStore


def read_static(tmp_path: Path, *entries: tuple[str, str]) -> pd.DataFrame:
    """Writes a static.json with one entry per id and text, and reads it as the build does."""
    rows = [{"id": tag, "text": text} for tag, text in entries]
    data = {"result": [{"id": "Currency", "label": "Currency", "entries": rows}]}
    _ = (tmp_path / "static.json").write_text(json.dumps(data), encoding="utf-8")
    store = TradeStore("en")
    store.data_dir = str(tmp_path)
    return store.static()


def listed(*rows: tuple[str, str]) -> pd.DataFrame:
    """Returns the listed items as the build has them, with a column that the result leaves out."""
    return pd.DataFrame(
        [{"id": "x", "type": name, "namespace": space} for name, space in rows]
    )


def names(items: pd.DataFrame) -> list[tuple[str, str]]:
    return list(zip(items["type"], items["namespace"]))


def test_an_item_of_only_the_exchange_list_follows_the_listed_items(
    tmp_path: Path,
) -> None:
    static = read_static(
        tmp_path,
        ("divine", "Divine Orb"),
        ("mark-of-silas", "Mark of Silas"),
        ("waystone-1", "Waystone (Tier 1)"),
    )

    items = with_exchange_items(
        listed(("Divine Orb", "ITEM"), ("Spark", "GEM")),
        static,
        pd.Series(["Divine Orb", "Spark", "Mark of Silas", "Waystone (Tier 1)"]),
    )

    assert list(items.columns) == ["type", "namespace"]
    assert names(items) == [
        ("Divine Orb", "ITEM"),
        ("Spark", "GEM"),
        ("Mark of Silas", "ITEM"),
        ("Waystone (Tier 1)", "ITEM"),
    ]


def test_an_item_with_two_exchange_entries_is_added_once(tmp_path: Path) -> None:
    static = read_static(
        tmp_path, ("starlit-ore", "Starlit Ore"), ("starlit-ore-2", "Starlit Ore")
    )

    items = with_exchange_items(
        listed(("Divine Orb", "ITEM")), static, pd.Series(["Starlit Ore"])
    )

    assert names(items) == [("Divine Orb", "ITEM"), ("Starlit Ore", "ITEM")]


def test_a_list_separator_adds_no_item_and_no_warning(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    # The game has 421 base items without a name, and some separators have no text
    static = read_static(tmp_path, ("sep", ""), ("sep", "Idols"))

    with caplog.at_level(logging.WARNING):
        items = with_exchange_items(
            listed(("Divine Orb", "ITEM")), static, pd.Series(["Divine Orb", ""])
        )

    assert names(items) == [("Divine Orb", "ITEM")]
    assert caplog.messages == []


def test_an_entry_without_a_base_item_is_left_out_with_a_warning(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    static = read_static(
        tmp_path, ("old-orb", "Old Orb"), ("starlit-ore", "Starlit Ore")
    )

    with caplog.at_level(logging.WARNING):
        items = with_exchange_items(
            listed(("Divine Orb", "ITEM")), static, pd.Series(["Starlit Ore"])
        )

    assert names(items) == [("Divine Orb", "ITEM"), ("Starlit Ore", "ITEM")]
    assert caplog.messages == [
        "No base item for the exchange entry Old Orb, left it out"
    ]
