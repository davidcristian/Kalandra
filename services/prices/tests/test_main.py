import gzip
import json
import logging
import tempfile
import unittest
from pathlib import Path

from support import FakeGet, FakeSleep, StopScheduleError, fixture, league_routes, ok

from price_service.__main__ import Settings, SettingsError, main, read_settings

NAMESPACE_MAP = {
    "schemaVersion": 1,
    "map": [
        {"type": "Currency", "cx": True},
        {"type": "UniqueWeapons", "cx": False},
        {"type": "PrecursorTablets", "cx": False},
    ],
}
LEAGUE_FILES = [
    "forbiddenrites.json",
    "hardcore.json",
    "hcforbiddenrites.json",
    "hcrunesofaldur.json",
    "icons.json",
    "index.json",
    "runesofaldur.json",
    "standard.json",
]
# The league list, then one request per category for each of the six leagues in leagues.json
REQUESTS_PER_CYCLE = 1 + 6 * 3


class ReadSettingsTest(unittest.TestCase):
    def test_uses_the_default_of_each_missing_variable(self) -> None:
        self.assertEqual(
            read_settings({}),
            Settings(
                output=Path("/srv/prices"),
                history=None,
                namespace_map=Path("/app/namespaceMap.json"),
                item_data=None,
                interval_seconds=3600.0,
                delay_seconds=1.0,
                user_agent="kalandra-price-service/1 (+https://github.com/davidcristian/Kalandra/issues)",
                log_level="INFO",
            ),
        )

    def test_reads_each_variable(self) -> None:
        environ = {
            "PRICE_OUTPUT_DIR": "/data/prices",
            "PRICE_HISTORY_DIR": "/data/history",
            "PRICE_NAMESPACE_MAP": "/data/namespaceMap.json",
            "PRICE_ITEM_DATA": "/data/items.ndjson",
            "PRICE_INTERVAL_MINUTES": "1.5",
            "PRICE_REQUEST_DELAY_SECONDS": "0.25",
            "PRICE_CONTACT": "mailto:prices@example.com",
            "PRICE_LOG_LEVEL": "DEBUG",
        }
        self.assertEqual(
            read_settings(environ),
            Settings(
                output=Path("/data/prices"),
                history=Path("/data/history"),
                namespace_map=Path("/data/namespaceMap.json"),
                item_data=Path("/data/items.ndjson"),
                interval_seconds=90.0,
                delay_seconds=0.25,
                user_agent="kalandra-price-service/1 (+mailto:prices@example.com)",
                log_level="DEBUG",
            ),
        )

    def test_a_number_the_schedule_cannot_use_raises_an_error_that_names_the_variable(self) -> None:
        interval, delay = "a number above 0 and at most 10080", "a number of 0 or more and at most 3600"
        cases = [
            *(("PRICE_INTERVAL_MINUTES", value, interval) for value in ("0", "-60", "nan", "inf", "an hour")),
            *(("PRICE_INTERVAL_MINUTES", value, interval) for value in ("10080.5", "1e300")),
            *(("PRICE_REQUEST_DELAY_SECONDS", value, delay) for value in ("-1", "nan", "inf", "", "3600.5", "1e300")),
        ]
        for name, value, rule in cases:
            with self.subTest(name=name, value=value):
                with self.assertRaises(SettingsError) as raised:
                    read_settings({name: value})
                self.assertEqual(str(raised.exception), f"{name} must be {rule}, not {value!r}")

    def test_accepts_the_largest_interval_and_the_largest_pause(self) -> None:
        settings = read_settings({"PRICE_INTERVAL_MINUTES": "10080", "PRICE_REQUEST_DELAY_SECONDS": "3600"})
        self.assertEqual((settings.interval_seconds, settings.delay_seconds), (604800.0, 3600.0))

    def test_accepts_no_pause_between_requests(self) -> None:
        self.assertEqual(read_settings({"PRICE_REQUEST_DELAY_SECONDS": "0"}).delay_seconds, 0.0)

    def test_an_empty_history_folder_keeps_no_history(self) -> None:
        self.assertIsNone(read_settings({"PRICE_HISTORY_DIR": ""}).history)

    def test_an_empty_contact_sends_the_default_contact(self) -> None:
        self.assertEqual(
            read_settings({"PRICE_CONTACT": ""}).user_agent,
            "kalandra-price-service/1 (+https://github.com/davidcristian/Kalandra/issues)",
        )


class MainTest(unittest.TestCase):
    def setUp(self) -> None:
        root = logging.getLogger()
        handlers, level = root.handlers[:], root.level
        root.handlers = []

        def restore() -> None:
            root.handlers = handlers
            root.setLevel(level)

        self.addCleanup(restore)
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.output = Path(directory.name) / "missing" / "prices"
        namespace_map = Path(directory.name) / "namespaceMap.json"
        namespace_map.write_text(json.dumps(NAMESPACE_MAP), encoding="utf-8")
        self.environ = {
            "PRICE_OUTPUT_DIR": str(self.output),
            "PRICE_NAMESPACE_MAP": str(namespace_map),
            "PRICE_REQUEST_DELAY_SECONDS": "0.25",
            "PRICE_CONTACT": "mailto:prices@example.com",
            "PRICE_LOG_LEVEL": "ERROR",
        }
        self.get = FakeGet(league_routes())

    def icons_with_item_data(self, text: str | None) -> dict[str, str]:
        response = json.loads(fixture("exchange_currency.json"))
        for item in response["items"]:
            item["image"] = "https://assets.poe.ninja/poe2/items/a.webp"
        self.get.routes["type=Currency"] = [ok(response)]
        item_data = self.output.parent.parent / "items.ndjson"
        if text is not None:
            item_data.write_text(text, encoding="utf-8")
        environ = {**self.environ, "PRICE_ITEM_DATA": str(item_data)}
        main(["--once"], environ, get=self.get, sleep=lambda _: None)
        self.assertEqual(sorted(path.name for path in self.output.iterdir()), LEAGUE_FILES)
        icons: dict[str, str] = json.loads((self.output / "icons.json").read_text("utf-8"))
        return icons

    def test_takes_the_images_of_the_exchange_items_from_the_item_data(self) -> None:
        image = "https://web.poecdn.com/gen/image/WzI1LDE0XQ/9b80b44821/FromTheItemData.png"
        item = {"namespace": "ITEM", "refName": "Orb of Alchemy", "icon": image}
        self.assertEqual(self.icons_with_item_data(json.dumps(item))["orb-of-alchemy"], image)

    def test_writes_the_prices_when_it_cannot_read_the_item_data(self) -> None:
        for text in (None, "not JSON"):
            with self.subTest(text=text), self.assertLogs("price_service.__main__", "WARNING") as logs:
                self.assertNotIn("orb-of-alchemy", self.icons_with_item_data(text))
            self.assertRegex(logs.output[0], "no images from the item data in .*items.ndjson")

    def test_once_runs_one_cycle_and_returns(self) -> None:
        sleep = FakeSleep(stop_at=REQUESTS_PER_CYCLE + 1)
        main(["--once"], self.environ, get=self.get, sleep=sleep, clock=lambda: 0.0)
        self.assertEqual(sorted(path.name for path in self.output.iterdir()), LEAGUE_FILES)
        self.assertEqual(sleep.waits, [0.25] * REQUESTS_PER_CYCLE)
        user_agents = {headers["User-Agent"] for _, headers in self.get.calls}
        self.assertEqual(user_agents, {"kalandra-price-service/1 (+mailto:prices@example.com)"})
        self.assertEqual(logging.getLogger().level, logging.ERROR)

    def test_keeps_a_copy_of_each_league_file_in_the_history_folder(self) -> None:
        history = self.output.parent / "history"
        environ = {**self.environ, "PRICE_HISTORY_DIR": str(history)}
        main(["--once"], environ, get=self.get, sleep=lambda _: None)
        copies = {
            f"{path.parent.name}.json": gzip.decompress(path.read_bytes()) for path in history.glob("*/*.json.gz")
        }
        live = {path.name: path.read_bytes() for path in self.output.iterdir()}
        del live["index.json"], live["icons.json"]
        self.assertEqual(copies, live)
        self.assertEqual(len(copies), 6)

    def test_without_once_waits_the_interval_after_each_cycle(self) -> None:
        sleep = FakeSleep(stop_at=2 * (REQUESTS_PER_CYCLE + 1))
        environ = {**self.environ, "PRICE_INTERVAL_MINUTES": "90"}
        with self.assertRaises(StopScheduleError):
            main([], environ, get=self.get, sleep=sleep, clock=lambda: 0.0)
        self.assertEqual(sleep.waits, ([0.25] * REQUESTS_PER_CYCLE + [5400.0]) * 2)
        self.assertEqual(len(self.get.calls), 2 * REQUESTS_PER_CYCLE)

    def test_a_bad_setting_stops_the_service_before_any_request(self) -> None:
        cases: list[tuple[str, str, type[Exception]]] = [
            ("PRICE_INTERVAL_MINUTES", "an hour", SettingsError),
            ("PRICE_INTERVAL_MINUTES", "0", SettingsError),
            ("PRICE_REQUEST_DELAY_SECONDS", "", SettingsError),
            ("PRICE_REQUEST_DELAY_SECONDS", "-1", SettingsError),
            ("PRICE_LOG_LEVEL", "LOUD", ValueError),
            ("PRICE_NAMESPACE_MAP", str(self.output / "namespaceMap.json"), FileNotFoundError),
        ]
        for name, value, error in cases:
            logging.getLogger().handlers = []
            with self.subTest(name=name, value=value), self.assertRaises(error):
                main(["--once"], {**self.environ, name: value}, get=self.get, sleep=lambda _: None)
        self.assertEqual(self.get.calls, [])
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
