"""Keeps a compressed copy of each price file, for a price history the app can show later."""

import gzip
import logging
import shutil
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from .files import write_atomic

# The live files, the Docker images and the history share one disk, and a full disk stops the live files
MIN_FREE_BYTES = 1024**3

log = logging.getLogger(__name__)


def free_bytes(directory: Path) -> int:
    """Returns the space a process without root rights can still use on the directory's disk."""
    return shutil.disk_usage(directory).free


@dataclass(frozen=True)
class PriceHistory:
    """The folder of the copies, which only grows: nothing here deletes one."""

    directory: Path
    free: Callable[[Path], int] = free_bytes

    def keep(self, file_name: str, data: bytes, time: datetime) -> None:
        """Stores a copy as <league>/<UTC time>.json.gz, or logs why it did not; it never raises an OSError."""
        league = self.directory / Path(file_name).stem
        try:
            league.mkdir(parents=True, exist_ok=True)
            free = self.free(league)
            if free < MIN_FREE_BYTES:
                log.warning("no history copy of %s: %d MB free, needs %d", file_name, free >> 20, MIN_FREE_BYTES >> 20)
                return
            write_atomic(league, f"{time:%Y-%m-%dT%H-%MZ}.json.gz", gzip.compress(data))
        except OSError as error:
            log.warning("no history copy of %s: %s", file_name, error)
