"""Prints the newest published version whose files the download page can link to, one for macOS and one for the rest."""

import argparse
import json
import re
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import cast

_TAG = re.compile(r"v(\d+)\.(\d+)\.(\d+)")
# macOS has its own version, since its file is added to a release after the others
FILES = {
    "DOWNLOAD_VERSION": ("Kalandra-Setup-{}.exe", "Kalandra-{}.exe", "Kalandra-{}.AppImage"),
    "MAC_VERSION": ("Kalandra-{}-universal.dmg",),
}


class ReleasesError(Exception):
    """The list of releases cannot be read, or no published release has the files."""


def read_releases(path: Path) -> list[dict[str, object]]:
    """Returns the releases in the answer of GitHub's API that the file ``path`` holds."""
    try:
        data: object = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        msg = f"cannot read {path}: {error}"
        raise ReleasesError(msg) from error
    if not isinstance(data, list):
        msg = f"{path} is not a list of releases"
        raise ReleasesError(msg)
    items = cast("list[object]", data)
    return [cast("dict[str, object]", item) for item in items if isinstance(item, dict)]


def file_names(release: dict[str, object]) -> set[object]:
    """Returns the names of the files that a release holds."""
    assets = release.get("assets")
    items = cast("list[object]", assets) if isinstance(assets, list) else []
    return {cast("dict[str, object]", item).get("name") for item in items if isinstance(item, dict)}


def newest_with(releases: Sequence[dict[str, object]], files: Sequence[str]) -> str:
    """Returns the highest version of the published releases that hold every one of ``files``."""
    found: list[tuple[int, ...]] = []
    for release in releases:
        tag = _TAG.fullmatch(str(release.get("tag_name")))
        if tag is None or release.get("draft") is not False:
            continue
        version = ".".join(tag.groups())
        if {name.format(version) for name in files} <= file_names(release):
            found.append(tuple(int(part) for part in tag.groups()))
    if not found:
        msg = f"no published release has {', '.join(files).format(*['X.Y.Z'] * len(files))}"
        raise ReleasesError(msg)
    return ".".join(str(part) for part in max(found))


def main(argv: Sequence[str] | None = None) -> int:
    """Prints a NAME=version line for each version and returns the process exit code."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("releases", type=Path, help="the answer of GitHub's API for the repo's releases, as JSON")
    path: Path = parser.parse_args(argv).releases
    try:
        releases = read_releases(path)
        lines = [f"{name}={newest_with(releases, files)}" for name, files in FILES.items()]
    except ReleasesError as error:
        print(f"releasedversions: {error}", file=sys.stderr)
        return 2
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
