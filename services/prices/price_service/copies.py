"""Keeps the last good answer of each address in memory, up to a total size."""

import logging
import sys
from typing import NamedTuple

# About four times the answers of a cycle with 12 leagues, at 1.3 MB a league (900 lines of at most 1.5 kB). Parsing
# one answer of MAX_BODY_BYTES takes up to 215 MB more (measured on 2026-12-30), and the container has 512 MB
MAX_KEPT_BYTES = 64 * 1024 * 1024

log = logging.getLogger(__name__)


class Copy(NamedTuple):
    """The body of a good answer as it was sent, after unpacking, and its ETag."""

    etag: str | None
    body: bytes


def size_of(url: str, copy: Copy) -> int:
    """Returns the bytes that a copy and its address take in memory."""
    return sum(sys.getsizeof(part) for part in (url, *copy))


class LastGoodCopies:
    """Keeps one copy per address and drops those that were not used for the longest time to stay below its limit."""

    def __init__(self, limit: int = MAX_KEPT_BYTES) -> None:
        self._limit = limit
        self._size = 0
        # In the order of their last use, since a dict keeps the order in which its keys were added
        self._copies: dict[str, Copy] = {}

    def get(self, url: str) -> Copy | None:
        """Returns the copy of an address, which counts as a use, or None."""
        copy = self._copies.pop(url, None)
        if copy is not None:
            self._copies[url] = copy
        return copy

    def keep(self, url: str, etag: str | None, body: bytes) -> None:
        """Replaces the copy of an address, then drops copies until all of them together are within the limit."""
        self._drop(url)
        copy = Copy(etag, body)
        self._copies[url] = copy
        self._size += size_of(url, copy)
        count = len(self._copies)
        while self._size > self._limit:
            self._drop(next(iter(self._copies)))
        if len(self._copies) < count:
            log.warning("dropped %d last good copies to stay below %d bytes", count - len(self._copies), self._limit)

    def _drop(self, url: str) -> None:
        copy = self._copies.pop(url, None)
        if copy is not None:
            self._size -= size_of(url, copy)
