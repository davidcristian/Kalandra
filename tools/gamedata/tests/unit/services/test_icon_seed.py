import json
from pathlib import Path

import pytest

from constants.filenames import ITEM_IMAGE_CACHE
from services.icon_seed import seed_cache

RING = {"refName": "Gold Ring", "namespace": "ITEM", "icon": "https://ring"}
UNIQUE = {"refName": "Reverie", "namespace": "UNIQUE", "icon": "https://reverie"}
UNKNOWN = {"refName": "Bat Idol", "namespace": "ITEM", "icon": "%NOT_FOUND%"}


def app_items(folder: Path, *items: dict[str, str]) -> str:
    path = folder / "items.ndjson"
    _ = path.write_text("\n".join(map(json.dumps, items)) + "\n", encoding="utf-8")
    return str(path)


def read_cache(folder: Path) -> dict[str, str]:
    return json.loads((folder / ITEM_IMAGE_CACHE).read_text(encoding="utf-8"))


def test_a_missing_cache_gets_the_icons_the_app_has(tmp_path: Path) -> None:
    seed_cache(app_items(tmp_path, RING, UNIQUE, UNKNOWN), str(tmp_path))

    assert read_cache(tmp_path) == {
        "ITEM=Gold Ring": "https://ring",
        "UNIQUE=Reverie": "https://reverie",
    }


def test_the_cache_keeps_its_own_icons_and_loses_only_not_found(tmp_path: Path) -> None:
    cache = {
        "ITEM=Gold Ring": "https://newer",
        "UNIQUE=Reverie": "%NOT_FOUND%",
        "ITEM=Bat Idol": "%NOT_FOUND%",
    }
    _ = (tmp_path / ITEM_IMAGE_CACHE).write_text(json.dumps(cache), encoding="utf-8")

    seed_cache(app_items(tmp_path, RING, UNIQUE, UNKNOWN), str(tmp_path))

    assert read_cache(tmp_path) == cache | {"UNIQUE=Reverie": "https://reverie"}


def test_missing_item_data_is_logged_and_leaves_the_cache(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    seed_cache(str(tmp_path / "items.ndjson"), str(tmp_path))

    assert list(tmp_path.iterdir()) == []
    assert "the image cache gets no icons" in caplog.text
