"""Fills the item image cache with the icons of the app's item data, so a build without lookups keeps them."""

import json
import logging
import os

from constants.filenames import ITEM_IMAGE_CACHE
from services.image_provider import NOT_FOUND, get_script_dir

logger = logging.getLogger(__name__)


def app_icons(items_path: str) -> dict[str, str]:
    """Returns the icon of each item in an items.ndjson file, by its name in the cache."""
    icons: dict[str, str] = {}
    with open(items_path, "r", encoding="utf-8") as f:
        for line in f:
            item = json.loads(line)
            if item["icon"] != NOT_FOUND:
                icons[f"{item['namespace']}={item['refName']}"] = item["icon"]
    return icons


def seed_cache(items_path: str, cache_dir: str | None = None) -> None:
    """Adds the app's icon of each item that the cache lacks or has as not found."""
    if not os.path.exists(items_path):
        logger.warning(f"No item data at {items_path}, the image cache gets no icons")
        return
    cache_path = os.path.join(cache_dir or get_script_dir(), ITEM_IMAGE_CACHE)
    cache: dict[str, str] = {}
    if os.path.exists(cache_path):
        with open(cache_path, "r", encoding="utf-8") as f:
            cache = json.load(f)
    icons = app_icons(items_path)
    new = {k: v for k, v in icons.items() if cache.get(k, NOT_FOUND) == NOT_FOUND}
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(cache | new, f, indent=4)
    logger.info(f"Added {len(new)} icons of the app's item data to {cache_path}")
