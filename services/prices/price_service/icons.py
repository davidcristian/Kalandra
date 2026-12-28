"""Finds the picture of each item in poe.ninja's overviews, for the website's price list."""

import json
import re

from .transform import Json, as_array, as_object

IMAGE_HOST = "https://web.poecdn.com"
IMAGE_PATH = re.compile(r"/gen/image/[A-Za-z0-9_-]+/[0-9a-f]+/(?:[A-Za-z0-9_-]|%20)+\.png")

# The image URL of an item by its namespace, such as UNIQUE, and its English name
ItemIcons = dict[tuple[str, str], str]


def game_image(value: object) -> str | None:
    """Returns the URL of an image on the game's image server, or None for any other value."""
    path = value.removeprefix(IMAGE_HOST) if isinstance(value, str) else ""
    return IMAGE_HOST + path if IMAGE_PATH.fullmatch(path) else None


def load_item_icons(text: str) -> ItemIcons:
    """Reads the images from the app's items.ndjson, which has one item in each line."""
    icons: ItemIcons = {}
    for line in text.splitlines():
        item = as_object(json.loads(line)) or {}
        namespace, name, image = item.get("namespace"), item.get("refName"), game_image(item.get("icon"))
        if isinstance(namespace, str) and isinstance(name, str) and image is not None:
            icons.setdefault((namespace, name), image)
    return icons


def overview_icons(response: Json, namespace: str, item_icons: ItemIcons) -> dict[str, str | None]:
    """Returns the image URL of each item in an exchange or stash overview by its details id, or None without one.

    The exchange names images on poe.ninja's own server, so those items get theirs from ``item_icons``.
    """
    icons: dict[str, str | None] = {}
    # The exchange lists each item once in items, and the stash overview has an image in each line
    for list_key, image_key in (("items", "image"), ("lines", "icon")):
        for value in as_array(response.get(list_key)) or []:
            entry = as_object(value) or {}
            details_id, name = entry.get("detailsId"), entry.get("name")
            if isinstance(details_id, str) and isinstance(name, str):
                icons[details_id] = game_image(entry.get(image_key)) or item_icons.get((namespace, name))
    return icons
