"""Finds the items that only the trade site's exchange list has, which its item list lacks."""

import logging

import pandas as pd

logger = logging.getLogger(__name__)

# The trade tag of a static.json entry that separates two groups of the exchange list
SEPARATOR_TAG = "sep"


def with_exchange_items(
    listed: pd.DataFrame, static: pd.DataFrame, base_types: pd.Series
) -> pd.DataFrame:
    """Returns the type and namespace of each listed item, then of each other item in the exchange list."""
    entries = static.loc[static["tradeTag"].ne(SEPARATOR_TAG), "text"]
    unlisted = entries[~entries.isin(listed["type"])].drop_duplicates()
    known = unlisted.isin(base_types)
    for name in unlisted[~known]:
        logger.warning(f"No base item for the exchange entry {name}, left it out")
    exchange = pd.DataFrame({"type": unlisted[known], "namespace": "ITEM"})
    return pd.concat([listed[["type", "namespace"]], exchange], ignore_index=True)
