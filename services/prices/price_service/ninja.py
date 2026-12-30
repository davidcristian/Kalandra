"""Fetches poe.ninja's PoE 2 economy overviews, one request at a time."""

import gzip
import http.client
import io
import json
import logging
import re
import string
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from collections.abc import Callable
from dataclasses import dataclass
from http import HTTPStatus
from typing import Protocol

from .copies import LastGoodCopies
from .deadline import build_opener, seconds_left
from .transform import Category, Json, as_array, as_object

BASE_URL = "https://poe.ninja/poe2/api/economy"
MAX_LEAGUES = 12
MAX_SERVER_ERRORS = 3
MAX_RETRY_AFTER_SECONDS = 24 * 60 * 60
# About six times a whole league in one answer: the longest line of the saved overviews has 1.5 kB, and a league had
# about 900 lines on 2026-12-23, by the size of its price file (176 KB, about 200 bytes a line)
MAX_BODY_BYTES = 8 * 1024 * 1024
# About three times a league, by the same numbers. The largest peak measured with this limit is 270 MB for a cycle of
# 12 leagues, the kept copies included (2026-12-30), and the container has 512 MB
MAX_LEAGUE_BYTES = 4 * 1024 * 1024
MAX_REDIRECTS = 3
REDIRECT_STATUSES = {
    HTTPStatus.MOVED_PERMANENTLY,
    HTTPStatus.FOUND,
    HTTPStatus.SEE_OTHER,
    HTTPStatus.TEMPORARY_REDIRECT,
    HTTPStatus.PERMANENT_REDIRECT,
}
# A body cut short raises IncompleteRead or EOFError and a corrupt gzip body zlib.error, and none is an OSError.
# urllib raises ValueError on an address or a header it cannot use, and BodyTooLargeError is one
REQUEST_ERRORS = (OSError, http.client.HTTPException, EOFError, zlib.error, ValueError)

log = logging.getLogger(__name__)


class NinjaError(RuntimeError):
    """poe.ninja did not return a usable response."""


class LeagueTooLargeError(NinjaError):
    """The answers of one league have more than MAX_LEAGUE_BYTES bytes together."""


class StopCycleError(RuntimeError):
    """poe.ninja rate limited the service or failed several times in a row, so the cycle sends no more requests."""

    def __init__(self, message: str, retry_after: float | None) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class BodyTooLargeError(ValueError):
    """A response body has more than MAX_BODY_BYTES bytes, as sent or after unpacking."""

    def __init__(self) -> None:
        super().__init__(f"the body has more than {MAX_BODY_BYTES} bytes")


@dataclass(frozen=True)
class Reply:
    """The parts of an HTTP response the client uses."""

    status: int
    body: bytes
    etag: str | None
    retry_after: str | None = None


class LeagueSize:
    """Adds up the bodies of the answers that one league uses, after unpacking."""

    def __init__(self) -> None:
        self._bytes = 0

    @property
    def total(self) -> int:
        """Returns the bytes counted so far."""
        return self._bytes

    def check(self, body: bytes) -> None:
        """Raises LeagueTooLargeError when a body and those counted so far have more than MAX_LEAGUE_BYTES."""
        if self._bytes + len(body) > MAX_LEAGUE_BYTES:
            msg = f"the answers of its categories have more than {MAX_LEAGUE_BYTES} bytes together"
            raise LeagueTooLargeError(msg)

    def add(self, body: bytes) -> None:
        """Counts a body."""
        self._bytes += len(body)


class HttpGet(Protocol):
    def __call__(self, url: str, headers: dict[str, str], timeout: float, /) -> Reply: ...


OPENER = build_opener()


def read_body(response: http.client.HTTPResponse) -> bytes:
    """Reads a body of at most MAX_BODY_BYTES and raises BodyTooLargeError on a larger one."""
    body = response.read(MAX_BODY_BYTES + 1)
    if len(body) > MAX_BODY_BYTES:
        raise BodyTooLargeError
    # read() with a size raises nothing when the connection closes before the end of the body
    if response.length:
        raise http.client.IncompleteRead(body, response.length)
    return body


def unpack_gzip(packed: bytes) -> bytes:
    """Unpacks a gzip body and stops with BodyTooLargeError once it gives more than MAX_BODY_BYTES."""
    with gzip.GzipFile(fileobj=io.BytesIO(packed)) as unpacked:
        body = unpacked.read(MAX_BODY_BYTES + 1)
    if len(body) > MAX_BODY_BYTES:
        raise BodyTooLargeError
    return body


def redirect_target(url: str, location: str | None) -> str | None:
    """Returns the address that a Location leads to when it has the scheme and the host of url, or None."""
    if not location:
        return None
    start = urllib.parse.urlsplit(url)
    try:
        target = urllib.parse.urlsplit(urllib.parse.urljoin(url, location))
    except ValueError:
        return None
    # netloc includes a user name and a port, so an address with either is not the host of the request
    if target.scheme != start.scheme or target.netloc.lower().removesuffix(":443") != start.netloc:
        return None
    # http.client reads a header as ISO-8859-1, and an address in a request can have no space
    address = target._replace(netloc=start.netloc).geturl()
    return urllib.parse.quote(address, safe=string.punctuation, encoding="iso-8859-1")


def send_get(url: str, headers: dict[str, str], timeout: float) -> tuple[Reply, str | None]:
    """Sends one GET and returns the reply, whatever its status, and the address of a redirect to follow."""
    request = urllib.request.Request(url, headers=headers)  # noqa: S310 BASE_URL is https, and a redirect keeps that
    try:
        with OPENER.open(request, timeout=timeout) as response:
            body = read_body(response)
            if response.headers.get("Content-Encoding") == "gzip":
                body = unpack_gzip(body)
            return Reply(response.status, body, response.headers.get("ETag")), None
    except urllib.error.HTTPError as error:
        etag = error.headers.get("ETag") if error.code == HTTPStatus.NOT_MODIFIED else None
        retry_after = error.headers.get("Retry-After")
        target = redirect_target(url, error.headers.get("Location")) if error.code in REDIRECT_STATUSES else None
        error.close()
        return Reply(error.code, b"", etag, retry_after), target


def urllib_get(url: str, headers: dict[str, str], timeout: float) -> Reply:
    """Sends a GET and follows up to MAX_REDIRECTS redirects on the same host, all within timeout seconds.

    Any other redirect is returned as a reply, as a 304 and an error status are.
    """
    deadline = time.monotonic() + timeout
    reply, target = send_get(url, headers, timeout)
    for _ in range(MAX_REDIRECTS):
        if target is None:
            break
        log.info("%s redirects to %s", url, target)
        url = target
        reply, target = send_get(url, headers, seconds_left(deadline))
    return reply


def retry_after_seconds(header: str | None) -> float | None:
    """Reads a Retry-After header in seconds, at most a day; a date or any other text gives None."""
    text = (header or "").strip()
    if not re.fullmatch(r"[0-9]+", text):
        return None
    try:
        seconds = int(text)
    # int() raises on more than 4300 digits, a number far above the cap
    except ValueError:
        seconds = MAX_RETRY_AFTER_SECONDS
    return float(min(seconds, MAX_RETRY_AFTER_SECONDS))


def parse_json(body: bytes, size: LeagueSize | None = None) -> object:
    """Parses a response body and rejects a NaN, an infinity or a lone surrogate, which json.loads accepts.

    A body too large for size is not parsed, and only a valid one is added to it.
    """
    if size is not None:
        size.check(body)
    data = json.loads(body)
    # Writing the data back as UTF-8 JSON raises ValueError on each of them, as the price file would
    json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
    if size is not None:
        size.add(body)
    return data


class NinjaClient:
    """Requests overviews with ETags and falls back to the last good copy on failure."""

    def __init__(  # noqa: PLR0913 the last four are optional, and each caller names the ones it sets
        self,
        get: HttpGet,
        user_agent: str,
        *,
        delay_seconds: float = 1.0,
        timeout_seconds: float = 30.0,
        sleep: Callable[[float], None] = time.sleep,
        copies: LastGoodCopies | None = None,
    ) -> None:
        self._get = get
        self._headers = {"User-Agent": user_agent, "Accept": "application/json", "Accept-Encoding": "gzip"}
        self._delay = delay_seconds
        self._timeout = timeout_seconds
        self._sleep = sleep
        self._copies = LastGoodCopies() if copies is None else copies
        self._server_errors = 0

    def leagues(self) -> list[str]:
        """Returns the ids of the leagues poe.ninja lists, at most MAX_LEAGUES of them."""
        entries = as_array(self._get_json(f"{BASE_URL}/leagues"))
        if entries is None:
            msg = "league list is not a list"
            raise NinjaError(msg)
        ids: list[str] = []
        for entry in entries:
            league_id = (as_object(entry) or {}).get("id")
            if isinstance(league_id, str):
                ids.append(league_id)
        return ids[:MAX_LEAGUES]

    def overview(self, league: str, category: Category, size: LeagueSize | None = None) -> Json:
        """Returns one category's overview for a league, and adds the body that it comes from to size."""
        kind = "exchange/current/overview" if category.exchange else "stash/current/item/overview"
        query = urllib.parse.urlencode({"league": league, "type": category.type}, quote_via=urllib.parse.quote)
        data = as_object(self._get_json(f"{BASE_URL}/{kind}?{query}", size))
        if data is None:
            msg = f"{category.type} overview is not an object"
            raise NinjaError(msg)
        return data

    def _get_json(self, url: str, size: LeagueSize | None = None) -> object:
        copy = self._copies.get(url)
        headers = dict(self._headers)
        if copy and copy.etag:
            headers["If-None-Match"] = copy.etag
        try:
            reply = self._get(url, headers, self._timeout)
        except REQUEST_ERRORS as error:
            failure = f"{type(error).__name__}: {error}"
        else:
            self._check_status(url, reply)
            if reply.status == HTTPStatus.NOT_MODIFIED and copy:
                return parse_json(copy.body, size)
            failure = f"HTTP {reply.status}"
            if reply.status == HTTPStatus.OK:
                try:
                    data = parse_json(reply.body, size)
                except (ValueError, RecursionError) as error:
                    failure = f"invalid JSON: {error}"
                else:
                    self._copies.keep(url, reply.etag, reply.body)
                    return data
        finally:
            self._sleep(self._delay)
        if copy:
            log.warning("using the last good copy of %s (%s)", url, failure)
            return parse_json(copy.body, size)
        msg = f"{url}: {failure}"
        raise NinjaError(msg)

    def _check_status(self, url: str, reply: Reply) -> None:
        """Raises StopCycleError on a 429, or on a 5xx that makes MAX_SERVER_ERRORS of them in a row."""
        server_error = reply.status >= HTTPStatus.INTERNAL_SERVER_ERROR
        self._server_errors = self._server_errors + 1 if server_error else 0
        if reply.status != HTTPStatus.TOO_MANY_REQUESTS and self._server_errors < MAX_SERVER_ERRORS:
            return
        msg = f"{url}: HTTP {reply.status}"
        if server_error:
            msg += f", {self._server_errors} server errors in a row"
        retry_after = retry_after_seconds(reply.retry_after)
        if retry_after is not None:
            msg += f", retry after {retry_after:.0f} seconds"
        raise StopCycleError(msg, retry_after)
