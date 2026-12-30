import contextlib
import gzip
import socket
import threading
import time
import unittest
import zlib
from http.client import IncompleteRead
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock
from urllib.parse import quote, unquote

from support import FakeGet, fixture, ok

from price_service.copies import LastGoodCopies
from price_service.ninja import (
    MAX_BODY_BYTES,
    MAX_LEAGUE_BYTES,
    MAX_LEAGUES,
    BodyTooLargeError,
    HttpGet,
    LeagueSize,
    LeagueTooLargeError,
    NinjaClient,
    NinjaError,
    Reply,
    StopCycleError,
    redirect_target,
    retry_after_seconds,
    urllib_get,
)
from price_service.transform import Category

CURRENCY = Category("Currency", exchange=True)
WEAPONS = Category("UniqueWeapons", exchange=False)
FAILURES: list[Reply | BaseException] = [
    Reply(503, b"", None),
    Reply(302, b"", None),
    OSError("connection reset"),
    BodyTooLargeError(),
    ValueError("Invalid IPv6 URL"),
    IncompleteRead(b'{"lines"'),
    EOFError("Compressed file ended before the end-of-stream marker was reached"),
    zlib.error("Error -3 while decompressing data: invalid block type"),
    ok(b"not json"),
    ok(b'{"lines": [NaN]}'),
    ok(b'{"lines": [-Infinity]}'),
    ok(b'{"lines": [1e999]}'),
    ok(b'{"lines": ["\\ud800"]}'),
    ok(b"[" * 100_000),
]


def client_for(get: FakeGet, sleeps: list[float] | None = None) -> NinjaClient:
    recorded = sleeps if sleeps is not None else []
    return NinjaClient(get, user_agent="test-agent (+contact)", delay_seconds=0.5, sleep=recorded.append)


class OverviewTest(unittest.TestCase):
    def test_requests_the_exchange_and_stash_endpoints_with_an_encoded_league(self) -> None:
        get = FakeGet({"type=": [ok({"lines": []})]})
        client = client_for(get)
        client.overview("Runes of Aldur", CURRENCY)
        client.overview("Runes of Aldur", WEAPONS)
        self.assertEqual(
            [url for url, _ in get.calls],
            [
                "https://poe.ninja/poe2/api/economy/exchange/current/overview?league=Runes%20of%20Aldur&type=Currency",
                "https://poe.ninja/poe2/api/economy/stash/current/item/overview?league=Runes%20of%20Aldur&type=UniqueWeapons",
            ],
        )

    def test_identifies_itself_and_waits_after_every_request(self) -> None:
        sleeps: list[float] = []
        get = FakeGet({"type=": [ok({"lines": []})]})
        client = client_for(get, sleeps)
        client.overview("Standard", CURRENCY)
        client.overview("Standard", WEAPONS)
        headers = get.calls[0][1]
        self.assertEqual(headers["User-Agent"], "test-agent (+contact)")
        self.assertEqual(headers["Accept-Encoding"], "gzip")
        self.assertEqual(sleeps, [0.5, 0.5])

    def test_revalidates_with_the_etag_and_reuses_the_body_on_304(self) -> None:
        sleeps: list[float] = []
        get = FakeGet({"type=Currency": [ok({"lines": [1]}, etag='"v1"'), Reply(304, b"", '"v1"')]})
        client = client_for(get, sleeps)
        first = client.overview("Standard", CURRENCY)
        second = client.overview("Standard", CURRENCY)
        self.assertNotIn("If-None-Match", get.calls[0][1])
        self.assertEqual(get.calls[1][1]["If-None-Match"], '"v1"')
        self.assertEqual(second, first)
        self.assertEqual(sleeps, [0.5, 0.5])

    def test_falls_back_to_the_last_good_copy_when_a_request_fails(self) -> None:
        for failure in FAILURES:
            with self.subTest(failure=repr(failure)[:80]):
                sleeps: list[float] = []
                get = FakeGet({"type=Currency": [ok({"lines": [1]}), failure]})
                client = client_for(get, sleeps)
                client.overview("Standard", CURRENCY)
                with self.assertLogs("price_service.ninja", "WARNING"):
                    self.assertEqual(client.overview("Standard", CURRENCY), {"lines": [1]})
                self.assertEqual(sleeps, [0.5, 0.5])

    def test_a_dropped_copy_is_requested_without_its_etag_and_no_longer_replaces_a_failed_request(self) -> None:
        lines = {"lines": ["x" * 600]}
        routes: dict[str, list[Reply | BaseException]] = {
            "type=Currency": [ok(lines, etag='"v1"'), Reply(503, b"", None)],
            "type=UniqueWeapons": [ok(lines, etag='"v1"'), Reply(304, b"", '"v1"')],
        }
        get = FakeGet(routes)
        client = NinjaClient(get, user_agent="test", sleep=lambda _: None, copies=LastGoodCopies(1500))
        client.overview("Standard", CURRENCY)
        with self.assertLogs("price_service.copies", "WARNING"):
            client.overview("Standard", WEAPONS)
        with self.assertRaises(NinjaError):
            client.overview("Standard", CURRENCY)
        self.assertNotIn("If-None-Match", get.calls[2][1])
        self.assertEqual(client.overview("Standard", WEAPONS), lines)

    def test_adds_only_the_body_in_use_to_the_size_of_the_league(self) -> None:
        body = b'{"lines": []}'.ljust(MAX_LEAGUE_BYTES)
        not_json = b"not json".ljust(MAX_LEAGUE_BYTES)
        for reply in (ok(body), Reply(304, b"", None), Reply(503, b"", None), ok(not_json)):
            with self.subTest(status=reply.status, body=reply.body[:8]):
                client = client_for(FakeGet({"type=Currency": [ok(body), reply]}))
                client.overview("Standard", CURRENCY)
                size = LeagueSize()
                self.assertEqual(client.overview("Standard", CURRENCY, size), {"lines": []})
                self.assertEqual(size.total, MAX_LEAGUE_BYTES)
                with self.assertRaises(LeagueTooLargeError):
                    client.overview("Standard", CURRENCY, size)

    def test_raises_when_a_request_fails_and_nothing_is_cached(self) -> None:
        for failure in [*FAILURES, ok([1])]:
            with self.subTest(failure=repr(failure)[:80]):
                sleeps: list[float] = []
                client = client_for(FakeGet({"type=Currency": [failure]}), sleeps)
                with self.assertRaises(NinjaError):
                    client.overview("Standard", CURRENCY)
                self.assertEqual(sleeps, [0.5])


class StopCycleTest(unittest.TestCase):
    def test_a_429_stops_the_cycle_even_with_a_last_good_copy(self) -> None:
        sleeps: list[float] = []
        get = FakeGet({"type=Currency": [ok({"lines": [1]}), Reply(429, b"", None, "120")]})
        client = client_for(get, sleeps)
        client.overview("Standard", CURRENCY)
        with self.assertRaisesRegex(StopCycleError, r"type=Currency: HTTP 429, retry after 120 seconds$") as caught:
            client.overview("Standard", CURRENCY)
        self.assertEqual(caught.exception.retry_after, 120.0)
        self.assertEqual(sleeps, [0.5, 0.5])

    def test_the_third_server_error_in_a_row_stops_the_cycle(self) -> None:
        errors = [Reply(503, b"", None), Reply(500, b"", None), Reply(502, b"", None, "60")]
        get = FakeGet({"type=Currency": [ok({"lines": [1]}), *errors]})
        client = client_for(get)
        client.overview("Standard", CURRENCY)
        with self.assertLogs("price_service.ninja", "WARNING") as logs:
            client.overview("Standard", CURRENCY)
            client.overview("Standard", CURRENCY)
        self.assertEqual(len(logs.records), 2)
        with self.assertRaisesRegex(StopCycleError, r"HTTP 502, 3 server errors in a row, retry after 60") as caught:
            client.overview("Standard", CURRENCY)
        self.assertEqual(caught.exception.retry_after, 60.0)

    def test_any_other_status_starts_the_count_of_server_errors_again(self) -> None:
        for other in (ok({"lines": [2]}), Reply(304, b"", None), Reply(404, b"", None)):
            with self.subTest(status=other.status):
                errors: list[Reply | BaseException] = [Reply(503, b"", None), Reply(503, b"", None)]
                get = FakeGet({"type=Currency": [ok({"lines": [1]}), *errors, other, *errors, ok({"lines": [3]})]})
                client = client_for(get)
                with self.assertLogs("price_service.ninja", "WARNING"):
                    for _ in range(6):
                        client.overview("Standard", CURRENCY)
                self.assertEqual(client.overview("Standard", CURRENCY), {"lines": [3]})

    def test_reads_retry_after_in_seconds_up_to_a_day(self) -> None:
        cases: dict[str | None, float | None] = {
            "120": 120.0,
            " 7 ": 7.0,
            "0": 0.0,
            "86401": 86400.0,
            "9" * 5000: 86400.0,
            None: None,
            "": None,
            "-5": None,
            "1.5": None,
            "Wed, 21 Oct 2026 07:28:00 GMT": None,
        }
        for header, seconds in cases.items():
            with self.subTest(header=(header or "")[:40]):
                self.assertEqual(retry_after_seconds(header), seconds)


class LeaguesTest(unittest.TestCase):
    def test_returns_the_league_ids_in_order(self) -> None:
        client = client_for(FakeGet({"/leagues": [ok(fixture("leagues.json"))]}))
        self.assertEqual(client.leagues()[:2], ["Forbidden Rites", "Runes of Aldur"])

    def test_skips_entries_without_a_text_id(self) -> None:
        entries = [{"id": 7}, "x", {"id": None}, {"name": "Hardcore"}, {"id": "Standard"}, [{"id": "Nested"}]]
        client = client_for(FakeGet({"/leagues": [ok(entries)]}))
        self.assertEqual(client.leagues(), ["Standard"])

    def test_caps_the_count_after_skipping_malformed_entries(self) -> None:
        entries = [{"id": 7}, "x", *({"id": f"League {n}"} for n in range(MAX_LEAGUES + 5))]
        client = client_for(FakeGet({"/leagues": [ok(entries)]}))
        self.assertEqual(client.leagues(), [f"League {n}" for n in range(MAX_LEAGUES)])

    def test_rejects_a_league_list_that_is_not_a_list(self) -> None:
        with self.assertRaises(NinjaError):
            client_for(FakeGet({"/leagues": [ok({"id": "Standard"})]})).leagues()


GZIP_BODY = gzip.compress(b'{"ok": true}')
GZIP = {"Content-Encoding": "gzip"}
CHUNKED = {"Transfer-Encoding": "chunked"}
ANSWERS: dict[str, tuple[int, dict[str, str], bytes]] = {
    "/gzip": (200, {**GZIP, "ETag": '"abc"'}, GZIP_BODY),
    "/gzip-cut": (200, GZIP, GZIP_BODY[:-4]),
    "/gzip-corrupt": (200, GZIP, GZIP_BODY[:10] + b"\xff" * 8),
    "/gzip-largest": (200, GZIP, gzip.compress(b" " * MAX_BODY_BYTES)),
    "/gzip-too-large": (200, GZIP, gzip.compress(b" " * (MAX_BODY_BYTES + 1))),
    "/plain": (200, {}, b'{"ok": true}'),
    "/plain-largest": (200, {}, b" " * MAX_BODY_BYTES),
    "/plain-too-large": (200, {}, b" " * (MAX_BODY_BYTES + 1)),
    "/cut": (200, {"Content-Length": "12"}, b'{"ok": tr'),
    "/chunked": (200, CHUNKED, b'6\r\n{"ok":\r\n6\r\n true}\r\n0\r\n\r\n'),
    "/chunked-cut": (200, CHUNKED, b'6\r\n{"ok":\r\n6\r\n tr'),
    "/chunked-too-large": (200, CHUNKED, b"%x\r\n" % (MAX_BODY_BYTES + 1) + b" " * (MAX_BODY_BYTES + 1)),
    "/busy": (429, {"Retry-After": "120"}, b""),
    "/with%20space": (200, {}, b"found"),
    "/no-location": (302, {}, b""),
}
SLOW = {
    "/slow-status": (b"HTTP/1.0 200 ", b"\r\n\r\n"),
    "/slow-headers": (b"HTTP/1.0 200 OK\r\nX-Text: ", b"\r\n\r\n"),
    "/slow-body": (b"HTTP/1.0 200 OK\r\nContent-Length: 100\r\n\r\n", b""),
}


def redirect(location: str, status: int = 302) -> str:
    return f"/redirect/{status}/{quote(location, safe='')}"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        # The client closes the connection before the end of a body that it does not accept
        with contextlib.suppress(ConnectionError):
            if self.path in SLOW:
                start, end = SLOW[self.path]
                self.wfile.write(start)
                for _ in range(100):
                    self.wfile.write(b"x")
                    time.sleep(0.03)
                self.wfile.write(end)
            elif self.path.startswith("/wait"):
                time.sleep(0.3)
                self.answer(302, {"Location": self.path.removeprefix("/wait")}, b"")
            elif self.path.startswith("/redirect/"):
                status, location = self.path.removeprefix("/redirect/").split("/", 1)
                self.answer(int(status), {"Location": unquote(location)}, b"")
            elif self.path == "/same" and self.headers.get("If-None-Match") == '"abc"':
                self.answer(304, {"ETag": '"abc"'}, b"")
            else:
                self.answer(*ANSWERS.get(self.path, (500, {}, b"")))

    def answer(self, status: int, headers: dict[str, str], body: bytes) -> None:
        self.send_response(status)
        length = {} if "Transfer-Encoding" in headers else {"Content-Length": str(len(body))}
        for name, value in {**length, **headers}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002 the name BaseHTTPRequestHandler uses
        pass


class RedirectTargetTest(unittest.TestCase):
    def test_keeps_the_scheme_and_the_host_of_the_request(self) -> None:
        cases = {
            "/poe2/api/b?type=Currency": "https://poe.ninja/poe2/api/b?type=Currency",
            "b": "https://poe.ninja/poe2/api/b",
            "https://poe.ninja/b": "https://poe.ninja/b",
            "HTTPS://POE.NINJA:443/b": "https://poe.ninja/b",
            "http://poe.ninja/b": None,
            "http://poe.ninja:443/b": None,
            "https://poe.ninja:8443/b": None,
            "https://www.poe.ninja/b": None,
            "https://poe.ninja.example.com/b": None,
            "https://poe.ninja@example.com/b": None,
            "https://example.com/b": None,
            "//example.com/b": None,
            None: None,
        }
        for location, target in cases.items():
            with self.subTest(location=location):
                self.assertEqual(redirect_target("https://poe.ninja/poe2/api/a", location), target)


class UrllibGetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = HTTPServer(("127.0.0.1", 0), Handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def test_decompresses_gzip_and_returns_the_etag(self) -> None:
        self.assertEqual(urllib_get(f"{self.base}/gzip", {}, 5), Reply(200, b'{"ok": true}', '"abc"'))

    def test_returns_a_plain_body_unchanged(self) -> None:
        for path in ("/plain", "/chunked"):
            with self.subTest(path=path):
                self.assertEqual(urllib_get(f"{self.base}{path}", {}, 5), Reply(200, b'{"ok": true}', None))

    def test_returns_304_and_errors_as_replies(self) -> None:
        self.assertEqual(urllib_get(f"{self.base}/same", {"If-None-Match": '"abc"'}, 5), Reply(304, b"", '"abc"'))
        self.assertEqual(urllib_get(f"{self.base}/missing", {}, 5).status, 500)
        self.assertEqual(urllib_get(f"{self.base}/busy", {}, 5), Reply(429, b"", None, "120"))

    def test_a_body_cut_short_or_corrupt_is_a_failed_request(self) -> None:
        cases = {
            "/cut": "IncompleteRead",
            "/chunked-cut": "IncompleteRead",
            "/gzip-cut": "EOFError",
            "/gzip-corrupt": "error",
        }
        for path, error in cases.items():
            with self.subTest(path=path):
                client = NinjaClient(self.get_from(path), user_agent="test", sleep=lambda _: None)
                with self.assertRaisesRegex(NinjaError, f": {error}: "):
                    client.overview("Standard", CURRENCY)

    def test_reads_a_body_up_to_the_largest_size_and_no_further(self) -> None:
        for path in ("/plain-largest", "/gzip-largest"):
            with self.subTest(path=path):
                self.assertEqual(len(urllib_get(f"{self.base}{path}", {}, 5).body), MAX_BODY_BYTES)
        for path in ("/plain-too-large", "/chunked-too-large", "/gzip-too-large"):
            with self.subTest(path=path), self.assertRaisesRegex(BodyTooLargeError, f"more than {MAX_BODY_BYTES} "):
                urllib_get(f"{self.base}{path}", {}, 5)

    def test_the_size_of_a_league_is_the_unpacked_size(self) -> None:
        packed = ANSWERS["/gzip-largest"][2]
        self.assertLess(len(packed), MAX_LEAGUE_BYTES)
        client = NinjaClient(self.get_from("/gzip-largest"), user_agent="test", sleep=lambda _: None)
        with self.assertRaises(LeagueTooLargeError):
            client.overview("Standard", CURRENCY, LeagueSize())

    def test_the_timeout_ends_an_answer_that_arrives_a_byte_at_a_time(self) -> None:
        for path in SLOW:
            with self.subTest(path=path), self.assertRaises(TimeoutError):
                urllib_get(f"{self.base}{path}", {}, 0.5)

    def test_the_timeout_covers_all_redirects_together(self) -> None:
        self.assertEqual(self.get("/wait/plain").status, 200)
        with self.assertRaisesRegex(OSError, "timed out|took too long"):
            urllib_get(f"{self.base}/wait/wait/wait/plain", {}, 0.5)

    def test_an_address_that_never_answers_leaves_time_for_the_next_one(self) -> None:
        connect = socket.create_connection

        def connect_to_the_second_address(address: tuple[str, int], timeout: float, source: None) -> socket.socket:
            time.sleep(timeout)
            return connect(address, timeout, source)

        with (
            mock.patch("price_service.deadline.CONNECT_SECONDS", 0.2),
            mock.patch("socket.create_connection", connect_to_the_second_address),
        ):
            self.assertEqual(urllib_get(f"{self.base}/plain", {}, 2).status, 200)

    def test_follows_a_redirect_on_the_same_host(self) -> None:
        for status in (301, 302, 303, 307, 308):
            for location in ("/plain", f"{self.base}/plain"):
                with self.subTest(status=status, location=location):
                    self.assertEqual(self.get(redirect(location, status)), Reply(200, b'{"ok": true}', None))
        self.assertEqual(self.get(redirect("/with space")).body, b"found")

    def test_sends_the_headers_again_after_a_redirect(self) -> None:
        reply = urllib_get(f"{self.base}{redirect('/same')}", {"If-None-Match": '"abc"'}, 5)
        self.assertEqual(reply, Reply(304, b"", '"abc"'))

    def test_returns_a_redirect_to_another_host_or_scheme_as_a_reply(self) -> None:
        address = self.base.removeprefix("http://")
        locations = [
            f"{self.base.replace('127.0.0.1', 'localhost')}/plain",
            f"//{address.replace('127.0.0.1', 'localhost')}/plain",
            f"http://user@{address}/plain",
            f"https://{address}/plain",
            "ftp://127.0.0.1/plain",
            "http://[",
            "",
        ]
        for location in locations:
            with self.subTest(location=location):
                self.assertEqual(self.get(redirect(location)), Reply(302, b"", None))
        self.assertEqual(self.get("/no-location"), Reply(302, b"", None))
        self.assertEqual(self.get(redirect("/plain", 300)), Reply(300, b"", None))

    def test_follows_three_redirects_in_a_row_and_returns_the_fourth(self) -> None:
        three = redirect(redirect(redirect("/plain")))
        self.assertEqual(self.get(three).status, 200)
        self.assertEqual(self.get(redirect(three)), Reply(302, b"", None))

    def test_an_https_address_is_opened_with_tls_only(self) -> None:
        with self.assertRaisesRegex(OSError, "(?i)ssl"):
            urllib_get(f"{self.base.replace('http:', 'https:')}/plain", {}, 5)

    def test_the_largest_size_holds_after_a_redirect(self) -> None:
        with self.assertRaises(BodyTooLargeError):
            self.get(redirect("/plain-too-large"))

    def get(self, path: str) -> Reply:
        return urllib_get(f"{self.base}{path}", {}, 5)

    def get_from(self, path: str) -> HttpGet:
        def get(_url: str, headers: dict[str, str], timeout: float, /) -> Reply:
            return urllib_get(f"{self.base}{path}", headers, timeout)

        return get


if __name__ == "__main__":
    unittest.main()
