"""Prints the message that announces a release in the Discord server, as the JSON that a Discord webhook takes."""

import argparse
import json
import re
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import cast

REPO = "https://github.com/davidcristian/Kalandra"
ICON = "https://raw.githubusercontent.com/davidcristian/Kalandra/master/app/main/build/icons/256x256.png"
GOLD, SLATE = 0xC8AA6E, 0x7F8FA6
# https://docs.discord.com/developers/resources/message#embed-object-embed-limits
LONGEST_NOTES = 4096
LINK_BUTTON = 5
# The macOS file is added to a release after the message, so the last button leads to all files
FILES = {"Windows": "Kalandra-Setup-", "Linux": ".AppImage"}
# A reference such as #53, but not the end of a guild name such as Name#1234
_ISSUE = re.compile(r"(?<![\w/#])#(\d+)\b")
_CODE = re.compile(r"(`[^`]*`)")


class ReleaseError(Exception):
    """The release cannot be read, or is not a published one."""


def read_release(path: Path) -> dict[str, object]:
    """Returns the release in the answer of GitHub's API that the file ``path`` holds."""
    try:
        data: object = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        msg = f"cannot read {path}: {error}"
        raise ReleaseError(msg) from error
    if not isinstance(data, dict):
        msg = f"{path} is not a release"
        raise ReleaseError(msg)
    release = cast("dict[str, object]", data)
    if release.get("draft") is not False or not release.get("html_url") or not release.get("tag_name"):
        msg = f"{path} is not a published release"
        raise ReleaseError(msg)
    return release


def linked(notes: str) -> str:
    """Returns the notes with a link for each issue, which GitHub adds by itself and Discord does not."""
    parts = _CODE.split(notes)
    return "".join(part if part.startswith("`") else _ISSUE.sub(rf"[#\1]({REPO}/issues/\1)", part) for part in parts)


def shortened(notes: str, url: str) -> str:
    """Returns the notes, or as many of their first paragraphs as Discord takes and a link to the rest."""
    if len(notes) <= LONGEST_NOTES:
        return notes
    rest = f"\n\n[Read the rest on GitHub]({url})"
    text = notes[: LONGEST_NOTES - len(rest)]
    # The cut can be in the middle of a line, and a heading at the end would have no text
    lines = text.splitlines()[:-1]
    while lines and (not lines[-1].strip() or lines[-1].startswith("#")):
        lines.pop()
    return "\n".join(lines) + rest


def buttons(release: dict[str, object]) -> list[dict[str, object]]:
    """Returns a button for the file of each system, and one for the page of the release."""
    assets = release.get("assets")
    found: list[tuple[str, object]] = []
    for label, part in FILES.items():
        for item in cast("list[object]", assets) if isinstance(assets, list) else []:
            asset = cast("dict[str, object]", item) if isinstance(item, dict) else {}
            name = str(asset.get("name"))
            if part in name and not name.endswith(".blockmap"):
                found.append((label, asset.get("browser_download_url")))
                break
    found.append(("All files on GitHub", release["html_url"]))
    return [{"type": 2, "style": LINK_BUTTON, "label": label, "url": url} for label, url in found]


def message(release: dict[str, object]) -> dict[str, object]:
    """Returns the message, which notifies nobody by name."""
    early = release.get("prerelease") is True
    url = str(release["html_url"])
    notes = linked(str(release.get("body") or "").replace("\r\n", "\n").strip())
    embed = {
        "author": {"name": "New pre-release" if early else "New release"},
        "title": str(release.get("name") or release["tag_name"]),
        "url": url,
        "description": shortened(notes, url),
        "color": SLATE if early else GOLD,
        "thumbnail": {"url": ICON},
    }
    row = {"type": 1, "components": buttons(release)}
    return {"embeds": [embed], "components": [row], "allowed_mentions": {"parse": []}}


def main(argv: Sequence[str] | None = None) -> int:
    """Prints the message and returns the process exit code."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release", type=Path, help="the answer of GitHub's API for one release, as JSON")
    path: Path = parser.parse_args(argv).release
    try:
        print(json.dumps(message(read_release(path))))
    except ReleaseError as error:
        print(f"releasepost: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
