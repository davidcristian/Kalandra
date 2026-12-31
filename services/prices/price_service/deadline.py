"""Opens http and https addresses whose whole answer must arrive within the timeout of the request."""

import http.client
import io
import socket
import time
import urllib.request
from collections.abc import Buffer

# For each address that the host's name gives, so that one that never answers leaves time for the next one
CONNECT_SECONDS = 8.0


def seconds_left(deadline: float) -> float:
    """Returns the seconds until a time.monotonic() value, and raises TimeoutError when it is over."""
    left = deadline - time.monotonic()
    if left <= 0:
        msg = "the answer took too long to arrive"
        raise TimeoutError(msg)
    return left


class DeadlineReader(io.RawIOBase):
    """Reads a socket until a deadline, since the timeout of a socket starts again with each read."""

    def __init__(self, raw: io.RawIOBase, sock: socket.socket, deadline: float) -> None:
        self._raw = raw
        self._sock = sock
        self._deadline = deadline

    def readable(self) -> bool:
        return True

    def readinto(self, buffer: Buffer, /) -> int | None:
        self._sock.settimeout(seconds_left(self._deadline))
        return self._raw.readinto(buffer)

    def close(self) -> None:
        self._raw.close()
        super().close()


class DeadlineResponse(http.client.HTTPResponse):
    """Reads the status line, the headers and the body within the timeout that the socket has at the start."""

    def __init__(
        self, sock: socket.socket, debuglevel: int = 0, method: str | None = None, url: str | None = None
    ) -> None:
        super().__init__(sock, debuglevel, method, url)
        deadline = time.monotonic() + (sock.gettimeout() or 0)
        self.fp = io.BufferedReader(DeadlineReader(self.fp.detach(), sock, deadline))


class DeadlineConnection(http.client.HTTPConnection):
    """Connects within the timeout and leaves the rest of it for the answer."""

    response_class = DeadlineResponse

    def connect(self) -> None:
        deadline = time.monotonic() + (self.timeout or 0)
        self.timeout = min(self.timeout or 0, CONNECT_SECONDS)
        super().connect()
        self.sock.settimeout(seconds_left(deadline))


class DeadlineHTTPSConnection(DeadlineConnection, http.client.HTTPSConnection):
    """The same over TLS, with the certificate checks of http.client."""


class DeadlineHandler(urllib.request.HTTPHandler, urllib.request.HTTPSHandler):
    """Opens the connections above in place of those of http.client."""

    def http_open(self, req: urllib.request.Request) -> http.client.HTTPResponse:
        return self.do_open(DeadlineConnection, req)

    def https_open(self, req: urllib.request.Request) -> http.client.HTTPResponse:
        return self.do_open(DeadlineHTTPSConnection, req)


def build_opener() -> urllib.request.OpenerDirector:
    """Returns an opener for http and https that follows no redirect itself, so a 3xx status raises HTTPError."""
    opener = urllib.request.OpenerDirector()
    for handler in (
        urllib.request.ProxyHandler,
        urllib.request.UnknownHandler,
        DeadlineHandler,
        urllib.request.HTTPDefaultErrorHandler,
        urllib.request.HTTPErrorProcessor,
    ):
        opener.add_handler(handler())
    return opener
