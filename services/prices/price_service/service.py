"""Builds every league's price file and writes it where the web server reads it."""

import json
import logging
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import NamedTuple

from .files import write_atomic
from .history import PriceHistory
from .icons import ItemIcons, overview_icons
from .ninja import LeagueSize, NinjaClient, NinjaError, StopCycleError
from .transform import (
    ICONS_FILE,
    INDEX_FILE,
    Category,
    Json,
    SnapshotError,
    exchange_core,
    exchange_lines,
    league_file_name,
    price_file,
    stash_lines,
)

CORE_CATEGORY = "Currency"
# About ten times the items of a league on 2026-12-23
MAX_ICONS = 10_000

log = logging.getLogger(__name__)


class FileNameTakenError(ValueError):
    """Two league ids in one cycle give the same file name."""


class LeagueFile(NamedTuple):
    """One league's price file, and the image URL of each of its items by details id, or None without one."""

    text: str
    icons: dict[str, str | None]


def claim_file_name(league: str, claimed: dict[str, str]) -> str:
    """Returns a league's file name and records it in claimed; raises FileNameTakenError if another league has it."""
    name = league_file_name(league)
    first = claimed.setdefault(name, league)
    if first != league:
        msg = f"{name} is already the file of league {first!r}"
        raise FileNameTakenError(msg)
    return name


def build_league(
    client: NinjaClient, categories: list[Category], league: str, item_icons: ItemIcons | None = None
) -> LeagueFile:
    """Returns one league's price file, with the exchange rates from its Currency overview, and its icons."""
    core: Json | None = None
    icons: dict[str, str | None] = {}
    overviews: list[tuple[str, list[Json]]] = []
    size = LeagueSize()
    for category in categories:
        response = client.overview(league, category, size)
        if category.exchange and category.type == CORE_CATEGORY:
            core = exchange_core(response)
        try:
            lines = exchange_lines(response) if category.exchange else stash_lines(response)
        except SnapshotError as error:
            msg = f"{category.type}: {error}"
            raise SnapshotError(msg) from error
        # Every league has currency prices, so an answer without one would replace a good file with an empty one
        if category.type == CORE_CATEGORY and not lines:
            msg = f"{category.type}: the overview has no line with a price"
            raise SnapshotError(msg)
        overviews.append((category.type, lines))
        icons.update(overview_icons(response, category.namespace, item_icons or {}))
    if core is None:
        msg = f"no {CORE_CATEGORY} category to take exchange rates from"
        raise SnapshotError(msg)
    # Shows in the log how close a league is to MAX_LEAGUE_BYTES
    log.info("league %r: its answers have %d bytes", league, size.total)
    return LeagueFile(price_file(core, overviews), icons)


def run_cycle(  # noqa: PLR0913 the last three are optional, and main() names each one it sets
    client: NinjaClient,
    categories: list[Category],
    output: Path,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
    history: PriceHistory | None = None,
    *,
    item_icons: ItemIcons | None = None,
) -> Json:
    """Writes a price file per league, its history copy, index.json and icons.json; a failed league keeps its old file.

    When two leagues give the same file name, the first in poe.ninja's list keeps it and the other is skipped.
    """
    written: list[Json] = []
    failed: list[str] = []
    claimed: dict[str, str] = {}
    icons: dict[str, str | None] = {}
    for league in client.leagues():
        try:
            name = claim_file_name(league, claimed)
            built = build_league(client, categories, league, item_icons)
            data = built.text.encode()
            write_atomic(output, name, data)
        # ValueError includes SnapshotError and FileNameTakenError. A value that the conversion to divines makes too
        # large for a float raises OverflowError, an ArithmeticError, or makes price_file raise ValueError
        except (NinjaError, ValueError, ArithmeticError) as error:
            log.warning("league %r skipped: %s", league, error)
            failed.append(league)
            continue
        written.append({"id": league, "file": name})
        # A league can name an image that another one lacks
        if len(icons) < MAX_ICONS:
            icons.update({item: image or icons.get(item) for item, image in built.icons.items()})
        else:
            log.warning("no images from league %r: the leagues before it have %d items", league, len(icons))
        if history is not None:
            history.keep(name, data, now())
        # Without this, they stay in memory while the next league is built
        del built, data
    index: Json = {"generatedAt": now().isoformat(timespec="seconds"), "leagues": written, "failed": failed}
    write_atomic(output, INDEX_FILE, json.dumps(index, ensure_ascii=False, indent=2).encode())
    # Written last, since the app and the health check do not need it. A cycle that wrote no league has no icons
    if icons:
        images = {item: image for item, image in icons.items() if image is not None}
        write_atomic(output, ICONS_FILE, json.dumps(images, indent=0, sort_keys=True).encode())
        log.info("wrote the images of %d items, %d have none", len(images), len(icons) - len(images))
    log.info("wrote %d leagues, %d failed", len(written), len(failed))
    return index


def run_schedule(
    cycle: Callable[[], object],
    interval: float,
    *,
    once: bool = False,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> None:
    """Runs a cycle every interval seconds, or one cycle with once; an error ends only its own cycle.

    After a StopCycleError, the next cycle also waits for the Retry-After of the reply that stopped it.
    """
    while True:
        started = clock()
        retry_after = 0.0
        try:
            cycle()
        except StopCycleError as error:
            log.error("cycle stopped: %s", error)  # noqa: TRY400 poe.ninja's status needs no traceback
            retry_after = error.retry_after or 0.0
        except NinjaError as error:
            log.error("cycle failed: %s", error)  # noqa: TRY400 a failed request needs no traceback
        # The process keeps running, because Docker restarts a process that ends and the new one requests every
        # category again at once, while poe.ninja asks for at most one request per category an hour
        except Exception:
            log.exception("cycle failed")
        if once:
            return
        # Retry-After counts from the cycle's last reply, so from now, and the interval from the cycle's start
        sleep(max(0.0, interval - (clock() - started), retry_after))
