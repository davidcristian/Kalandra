"""Turns poe.ninja overview responses into the price file the app reads."""

import json
import logging
import re
from dataclasses import dataclass
from typing import TypeGuard, cast

Json = dict[str, object]

EMPTY_SPARKLINE: Json = {"totalChange": 0, "data": []}
INDEX_FILE = "index.json"
ICONS_FILE = "icons.json"
SCHEMA_VERSION = 1
# poe.ninja names a currency by an id such as "exalted" or "greater-chaos-orb"
CURRENCY_ID = re.compile(r"[a-z0-9-]+")
# A file system takes 255 bytes for a name, and the longest league id on 2026-12-29 has 20 letters
MAX_SLUG_LENGTH = 64

log = logging.getLogger(__name__)


class SnapshotError(ValueError):
    """A response does not contain what the price file needs."""


@dataclass(frozen=True)
class Category:
    """One poe.ninja overview: its type, whether it comes from the exchange, and the namespace of its items."""

    type: str
    exchange: bool
    namespace: str = "ITEM"


# A dict or list that json.loads returned has string keys and JSON values, which isinstance cannot check
def as_object(value: object) -> Json | None:
    """Returns a JSON object as a dict, or None for any other value."""
    return cast("Json", value) if isinstance(value, dict) else None


def as_array(value: object) -> list[object] | None:
    """Returns a JSON array as a list, or None for any other value."""
    return cast("list[object]", value) if isinstance(value, list) else None


def load_categories(text: str) -> list[Category]:
    """Reads the categories from the app's namespaceMap.json."""
    document = as_object(json.loads(text)) or {}
    version = document.get("schemaVersion")
    if version != SCHEMA_VERSION:
        msg = f"unsupported schemaVersion {version!r}"
        raise SnapshotError(msg)
    entries = as_array(document.get("map"))
    if entries is None:
        msg = "namespaceMap.json has no map list"
        raise SnapshotError(msg)
    categories: list[Category] = []
    for value in entries:
        entry = as_object(value) or {}
        category_type = entry.get("type")
        if not isinstance(category_type, str) or "cx" not in entry:
            msg = f"namespaceMap.json has an entry without type and cx: {value!r}"
            raise SnapshotError(msg)
        categories.append(Category(category_type, bool(entry["cx"]), str(entry.get("ns", "ITEM"))))
    return categories


def league_file_name(league_id: str) -> str:
    """Returns a league's file name: its id in lowercase letters and digits only, never one that another file has."""
    slug = re.sub(r"[^a-z0-9]", "", league_id.lower())
    if not slug:
        msg = f"league id has no letters or digits: {league_id!r}"
        raise SnapshotError(msg)
    if len(slug) > MAX_SLUG_LENGTH:
        msg = f"league id of {len(league_id)} characters is longer than a file name"
        raise SnapshotError(msg)
    name = f"{slug}.json"
    if name in {INDEX_FILE, ICONS_FILE}:
        msg = f"league id {league_id!r} gives {name}, which is not a league's file"
        raise SnapshotError(msg)
    return name


def _is_number(value: object) -> TypeGuard[float]:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _sparkline(value: object) -> Json:
    """Returns the change and the points of a sparkline in the order of the answer, or the empty one."""
    sparkline = as_object(value) or {}
    change, data = sparkline.get("totalChange"), as_array(sparkline.get("data"))
    if not _is_number(change) or data is None:
        return EMPTY_SPARKLINE
    # The app ends a line at its first "}}", so an object inside the sparkline would cut the line short
    points: list[object] = [point if _is_number(point) else None for point in data]
    checked: Json = {"totalChange": change, "data": points}
    return {key: checked[key] for key in sparkline if key in checked}


def _text(value: object) -> str | None:
    return value if isinstance(value, str) else None


def _number(value: object) -> float | None:
    return value if _is_number(value) else None


def _searchable(lines: list[Json]) -> list[Json]:
    """Leaves out each line with "}}" in a text, where the app's search of the file would end the line."""
    kept = [line for line in lines if not any(isinstance(value, str) and "}}" in value for value in line.values())]
    if len(kept) < len(lines):
        log.warning("%d lines have }} in a text and are left out", len(lines) - len(kept))
    return kept


def _objects(response: Json, key: str) -> list[Json]:
    values = as_array(response.get(key))
    if values is None:
        # An answer without the key is read the same way, so a category that poe.ninja leaves out is seen in the log
        kind = type(response[key]).__name__ if key in response else "missing"
        log.warning("%s is %s, not a list, so it is read as empty", key, kind)
        return []
    return [entry for value in values if (entry := as_object(value)) is not None]


def divine_factor(response: Json) -> float | None:
    """Returns how many divines one unit of the response's primary currency is worth, or None if unknown."""
    core = as_object(response.get("core"))
    if core is None:
        return None
    if core.get("primary") == "divine":
        return 1.0
    rate = (as_object(core.get("rates")) or {}).get("divine")
    return float(rate) if _is_number(rate) and rate > 0 else None


def _lines_factor(response: Json, lines: list[Json]) -> float:
    """Returns the divine factor for a response's lines, 1.0 when it has none; raises SnapshotError if it is unknown."""
    factor = divine_factor(response)
    if factor is None and lines:
        primary = (as_object(response.get("core")) or {}).get("primary")
        msg = f"core in {primary} has no divine rate to convert its lines"
        raise SnapshotError(msg)
    return 1.0 if factor is None else factor


def _in_divines(value: object, factor: float) -> object:
    return value * factor if factor != 1.0 and _is_number(value) else value


def exchange_core(response: Json) -> Json:
    """Returns the exchange rates per divine, keyed in the order the app parses them."""
    core = as_object(response.get("core"))
    if core is None:
        msg = "exchange response has no core"
        raise SnapshotError(msg)
    rates, primary, secondary = as_object(core.get("rates")), core.get("primary"), core.get("secondary")
    if rates is None or not isinstance(primary, str) or not isinstance(secondary, str):
        msg = "exchange core needs rates, primary and secondary"
        raise SnapshotError(msg)
    if not CURRENCY_ID.fullmatch(primary) or not CURRENCY_ID.fullmatch(secondary):
        msg = "exchange core names a currency that is no id of letters, digits and hyphens"
        raise SnapshotError(msg)
    # Prices.ts parses the text up to the first '"}', so a string or an object in the rates, or a quote in a name,
    # would end it early
    numbers = {name: rate for name, rate in rates.items() if _is_number(rate) and CURRENCY_ID.fullmatch(name)}
    if len(numbers) < len(rates):
        log.warning(
            "exchange core rates %s are not numbers of a currency id and are left out",
            sorted(rates.keys() - numbers.keys()),
        )
    if primary != "divine":
        factor = divine_factor(response)
        if factor is None:
            msg = f"exchange core in {primary} has no divine rate"
            raise SnapshotError(msg)
        converted = {name: rate / factor for name, rate in numbers.items() if name != "divine"}
        converted[primary] = 1 / factor
        numbers, primary, secondary = converted, "divine", primary
    return {"rates": numbers, "primary": primary, "secondary": secondary}


def exchange_lines(response: Json) -> list[Json]:
    """Joins exchange lines with their item names and values in divines, skipping lines without a named item."""
    entries = _objects(response, "lines")
    factor = _lines_factor(response, entries)
    items = {item["id"]: item for item in _objects(response, "items") if isinstance(item.get("id"), str)}
    lines: list[Json] = []
    for line in entries:
        line_id = line.get("id")
        item = items.get(line_id) if isinstance(line_id, str) else None
        if item is None or not isinstance(item.get("name"), str) or not _is_number(line.get("primaryValue")):
            continue
        # An item gives one line, so its name is written once however often the answer lists its id
        del items[item["id"]]
        lines.append(
            {
                "name": item["name"],
                "primaryValue": _in_divines(line["primaryValue"], factor),
                "detailsId": _text(item.get("detailsId")),
                "id": line_id,
                "volumePrimaryValue": _in_divines(_number(line.get("volumePrimaryValue")), factor),
                "maxVolumeCurrency": _text(line.get("maxVolumeCurrency")),
                "maxVolumeRate": _number(line.get("maxVolumeRate")),
                "sparkline": _sparkline(line.get("sparkline")),
            }
        )
    return _searchable(lines)


def stash_lines(response: Json) -> list[Json]:
    """Keeps the name, variant, value in divines, details id and sparkline of each stash line."""
    entries = _objects(response, "lines")
    factor = _lines_factor(response, entries)
    lines: list[Json] = []
    for line in entries:
        if not isinstance(line.get("name"), str) or not _is_number(line.get("primaryValue")):
            continue
        entry: Json = {"name": line["name"]}
        variant = line.get("variant") or line.get("baseType")
        if isinstance(variant, str):
            entry["variant"] = variant
        entry["primaryValue"] = _in_divines(line["primaryValue"], factor)
        entry["detailsId"] = _text(line.get("detailsId"))
        entry["sparkline"] = _sparkline(line.get("sparkLine"))
        lines.append(entry)
    return _searchable(lines)


def price_file(core: Json, overviews: list[tuple[str, list[Json]]]) -> str:
    """Serializes the price file. The app searches its raw text, so keys stay in this order."""
    document = {
        "core": core,
        "itemOverviews": [{"type": type_, "lines": lines} for type_, lines in overviews],
    }
    return json.dumps(document, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
