"""Runs the price service: one cycle, then one per interval, until stopped."""

import argparse
import logging
import os
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from .history import PriceHistory
from .icons import ItemIcons, load_item_icons
from .ninja import HttpGet, NinjaClient, urllib_get
from .service import run_cycle, run_schedule
from .transform import load_categories

DEFAULT_CONTACT = "https://github.com/davidcristian/Kalandra/issues"
MAX_INTERVAL_MINUTES = 7 * 24 * 60
MAX_DELAY_SECONDS = 60 * 60

log = logging.getLogger(__name__)


class SettingsError(ValueError):
    """An environment variable has a value the service cannot run with."""


@dataclass(frozen=True)
class Settings:
    """The values the service reads from its environment variables."""

    output: Path
    history: Path | None
    namespace_map: Path
    item_data: Path | None
    interval_seconds: float
    delay_seconds: float
    user_agent: str
    log_level: str


def read_number(environ: Mapping[str, str], name: str, default: str, *, largest: int, zero_allowed: bool) -> float:
    """Reads a number from an environment variable, above 0 or, with zero_allowed, from 0, and at most largest."""
    text = environ.get(name, default)
    rule = "a number of 0 or more" if zero_allowed else "a number above 0"
    msg = f"{name} must be {rule} and at most {largest}, not {text!r}"
    try:
        value = float(text)
    except ValueError as error:
        raise SettingsError(msg) from error
    # A zero, negative or NaN interval makes each wait between cycles 0, and sleep raises on a number like 1e300
    if not 0 <= value <= largest or (value == 0 and not zero_allowed):
        raise SettingsError(msg)
    return value


def read_settings(environ: Mapping[str, str]) -> Settings:
    """Reads the settings from environment variables, with the default of each one that is missing."""
    # compose.yaml passes an empty PRICE_CONTACT when the shell and .env do not set it
    contact = environ.get("PRICE_CONTACT") or DEFAULT_CONTACT
    history = environ.get("PRICE_HISTORY_DIR")
    item_data = environ.get("PRICE_ITEM_DATA")
    return Settings(
        output=Path(environ.get("PRICE_OUTPUT_DIR", "/srv/prices")),
        history=Path(history) if history else None,
        namespace_map=Path(environ.get("PRICE_NAMESPACE_MAP", "/app/namespaceMap.json")),
        item_data=Path(item_data) if item_data else None,
        interval_seconds=60
        * read_number(environ, "PRICE_INTERVAL_MINUTES", "60", largest=MAX_INTERVAL_MINUTES, zero_allowed=False),
        delay_seconds=read_number(
            environ, "PRICE_REQUEST_DELAY_SECONDS", "1", largest=MAX_DELAY_SECONDS, zero_allowed=True
        ),
        user_agent=f"kalandra-price-service/1 (+{contact})",
        log_level=environ.get("PRICE_LOG_LEVEL", "INFO"),
    )


def read_item_icons(path: Path | None) -> ItemIcons:
    """Reads the images of the app's item data. The prices matter more, so a file it cannot read gives none."""
    if path is None:
        return {}
    try:
        return load_item_icons(path.read_text("utf-8"))
    except (OSError, ValueError) as error:
        log.warning("no images from the item data in %s: %s", path, error)
        return {}


def main(
    argv: Sequence[str] | None = None,
    environ: Mapping[str, str] = os.environ,
    *,
    get: HttpGet = urllib_get,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> None:
    """Reads the arguments and the environment, then runs one cycle with --once or a cycle per interval."""
    parser = argparse.ArgumentParser(prog="price_service", description=__doc__)
    parser.add_argument("--once", action="store_true", help="run one cycle and exit")
    args = parser.parse_args(argv)
    settings = read_settings(environ)

    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(message)s")
    categories = load_categories(settings.namespace_map.read_text("utf-8"))
    client = NinjaClient(get, user_agent=settings.user_agent, delay_seconds=settings.delay_seconds, sleep=sleep)

    item_icons = read_item_icons(settings.item_data)
    history = None if settings.history is None else PriceHistory(settings.history)
    log.info("history folder: %s", settings.history or "none, PRICE_HISTORY_DIR is not set")
    settings.output.mkdir(parents=True, exist_ok=True)
    run_schedule(
        lambda: run_cycle(client, categories, settings.output, history=history, item_icons=item_icons),
        settings.interval_seconds,
        once=args.once,
        sleep=sleep,
        clock=clock,
    )


if __name__ == "__main__":
    main()
