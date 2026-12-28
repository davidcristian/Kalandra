"""Finds the picture of each item in poe.ninja's overviews, for the website's price list."""

import re

from .transform import Json, as_array, as_object

IMAGE_HOST = "https://web.poecdn.com"
IMAGE_PATH = re.compile(r"/gen/image/[A-Za-z0-9_-]+/[0-9a-f]+/(?:[A-Za-z0-9_-]|%20)+\.png")


def overview_icons(response: Json) -> dict[str, str]:
    """Returns the image URL of each item in an exchange or stash overview, by its details id.

    An item without a details id, or with an image that is not on the game's image server, is left out.
    """
    icons: dict[str, str] = {}
    # The exchange lists each item once in items with a path, and the stash overview has a full URL in each line
    for list_key, image_key in (("items", "image"), ("lines", "icon")):
        for value in as_array(response.get(list_key)) or []:
            entry = as_object(value) or {}
            item, image = entry.get("detailsId"), entry.get(image_key)
            if not isinstance(item, str) or not isinstance(image, str):
                continue
            path = image.removeprefix(IMAGE_HOST)
            if IMAGE_PATH.fullmatch(path):
                icons[item] = IMAGE_HOST + path
    return icons
