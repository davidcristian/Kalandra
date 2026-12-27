import json
import os
from pathlib import Path

from price_service.ninja import Reply

FIXTURES = Path(__file__).parent / "fixtures"
REPO = Path(__file__).resolve().parents[3]
NAMESPACE_MAP = REPO / "app" / "renderer" / "public" / "data" / "namespaceMap.json"


def fixture(name: str) -> bytes:
    return (FIXTURES / "ninja" / name).read_bytes()


class StopScheduleError(Exception):
    pass


class FakeSleep:
    def __init__(self, *, stop_at: int) -> None:
        self.stop_at = stop_at
        self.waits: list[float] = []

    def __call__(self, seconds: float) -> None:
        self.waits.append(seconds)
        if len(self.waits) == self.stop_at:
            raise StopScheduleError


class FakeGet:
    def __init__(self, routes: dict[str, list[Reply | BaseException]]) -> None:
        self.routes = routes
        self.calls: list[tuple[str, dict[str, str]]] = []

    def __call__(self, url: str, headers: dict[str, str], _timeout: float, /) -> Reply:
        self.calls.append((url, headers))
        for fragment, replies in self.routes.items():
            if fragment in url:
                reply = replies.pop(0) if len(replies) > 1 else replies[0]
                if isinstance(reply, BaseException):
                    raise reply
                return reply
        return Reply(404, b"", None)


class FakeDisk:
    def __init__(self, directory: Path) -> None:
        self.directory = directory
        self.opened: list[tuple[Path, int]] = []
        self.synced: list[tuple[str, dict[str, str]]] = []

    # Windows cannot open a directory, so the fake returns a descriptor of the null device in its place
    def open_directory(self, directory: Path) -> int:
        descriptor = os.open(os.devnull, os.O_RDONLY)
        self.opened.append((directory, descriptor))
        return descriptor

    def fsync(self, descriptor: int) -> None:
        kind = "directory" if descriptor in (opened for _, opened in self.opened) else "file"
        files = {path.name: path.read_text("utf-8") for path in sorted(self.directory.iterdir())}
        self.synced.append((kind, files))


def ok(body: bytes | object, etag: str | None = None) -> Reply:
    data = body if isinstance(body, bytes) else json.dumps(body).encode()
    return Reply(200, data, etag)


def league_routes() -> dict[str, list[Reply | BaseException]]:
    return {
        "/leagues": [ok(fixture("leagues.json"))],
        "type=Currency": [ok(fixture("exchange_currency.json"))],
        "type=UniqueWeapons": [ok(fixture("stash_unique_weapons.json"))],
        "type=PrecursorTablets": [ok(fixture("stash_precursor_tablets.json"))],
    }
