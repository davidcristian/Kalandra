import gzip
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path

from support import FIXTURES, FakeGet, league_routes, ok

from price_service.history import MIN_FREE_BYTES, PriceHistory, free_bytes
from price_service.ninja import NinjaClient, Reply
from price_service.service import run_cycle
from price_service.transform import Category, Json

CATEGORIES = [
    Category("Currency", exchange=True),
    Category("UniqueWeapons", exchange=False),
    Category("PrecursorTablets", exchange=False),
]
NOW = datetime(2026, 12, 23, 14, 5, 59, tzinfo=UTC)


class PriceHistoryTest(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.output = self.root / "prices"
        self.output.mkdir()
        self.folder = self.root / "history"

    def cycle(
        self, history: PriceHistory, now: datetime = NOW, currency: Reply | None = None
    ) -> tuple[Json, list[str]]:
        routes = league_routes()
        routes["/leagues"] = [ok([{"id": "Runes of Aldur"}, {"id": "Standard"}])]
        if currency is not None:
            routes["type=Currency"] = [currency]
        get = FakeGet(routes)
        client = NinjaClient(get, user_agent="test", sleep=lambda _: None)
        index = run_cycle(client, CATEGORIES, self.output, now=lambda: now, history=history)
        return index, [url for url, _ in get.calls]

    def files(self) -> list[str]:
        return sorted(path.relative_to(self.folder).as_posix() for path in self.folder.rglob("*") if path.is_file())

    def assert_live_files_written(self, index: Json) -> None:
        self.assertEqual(index["failed"], [])
        names = ["icons.json", "index.json", "runesofaldur.json", "standard.json"]
        self.assertEqual(sorted(path.name for path in self.output.iterdir()), names)

    def test_keeps_a_compressed_copy_of_each_league_file_and_sends_no_extra_request(self) -> None:
        index, urls = self.cycle(PriceHistory(self.folder, free=lambda _: MIN_FREE_BYTES))
        self.assert_live_files_written(index)
        self.assertEqual(self.files(), ["runesofaldur/2026-12-23T14-05Z.json.gz", "standard/2026-12-23T14-05Z.json.gz"])
        copy = gzip.decompress((self.folder / "runesofaldur" / "2026-12-23T14-05Z.json.gz").read_bytes())
        self.assertEqual(copy, (self.output / "runesofaldur.json").read_bytes())
        self.assertEqual(copy.decode() + "\n", (FIXTURES / "price_file.json").read_text("utf-8"))
        self.assertEqual(len(urls), 1 + 2 * len(CATEGORIES))

    def test_a_later_cycle_keeps_the_earlier_copies_even_in_the_same_hour(self) -> None:
        history = PriceHistory(self.folder, free=lambda _: MIN_FREE_BYTES)
        for minutes in (0, 54, 60 * 24 * 365):
            self.cycle(history, NOW + timedelta(minutes=minutes))
        names = ["2026-12-23T14-05Z.json.gz", "2026-12-23T14-59Z.json.gz", "2027-12-23T14-05Z.json.gz"]
        self.assertEqual(
            self.files(), [f"{league}/{name}" for league in ("runesofaldur", "standard") for name in names]
        )

    def test_a_failed_league_gets_no_copy(self) -> None:
        with self.assertLogs("price_service", "WARNING"):
            index, _ = self.cycle(PriceHistory(self.folder), currency=Reply(503, b"", None))
        self.assertEqual(index["leagues"], [])
        self.assertFalse(self.folder.exists())

    def test_low_disk_space_skips_the_copy_and_keeps_the_live_files_and_the_old_copies(self) -> None:
        old = self.folder / "standard" / "2025-01-01T00-00Z.json.gz"
        old.parent.mkdir(parents=True)
        old.write_bytes(b"old")
        with self.assertLogs("price_service", "WARNING") as logs:
            index, _ = self.cycle(PriceHistory(self.folder, free=lambda _: MIN_FREE_BYTES - 1))
        self.assert_live_files_written(index)
        self.assertEqual(self.files(), ["standard/2025-01-01T00-00Z.json.gz"])
        self.assertEqual(
            logs.output,
            [
                f"WARNING:price_service.history:no history copy of {name}: 1023 MB free, needs 1024"
                for name in ("runesofaldur.json", "standard.json")
            ],
        )

    def test_a_failed_copy_is_logged_and_the_live_files_are_written(self) -> None:
        self.folder.write_bytes(b"a file where the folder should be")
        with self.assertLogs("price_service", "WARNING") as logs:
            index, _ = self.cycle(PriceHistory(self.folder))
        self.assert_live_files_written(index)
        self.assertEqual(len(logs.output), 2)
        for line, name in zip(logs.output, ("runesofaldur.json", "standard.json"), strict=True):
            self.assertTrue(line.startswith(f"WARNING:price_service.history:no history copy of {name}: "), line)

    def test_an_unreadable_disk_size_is_logged_and_the_live_files_are_written(self) -> None:
        def unreadable(_directory: Path) -> int:
            raise PermissionError(13, "Permission denied")

        with self.assertLogs("price_service", "WARNING") as logs:
            index, _ = self.cycle(PriceHistory(self.folder, free=unreadable))
        self.assert_live_files_written(index)
        self.assertEqual(self.files(), [])
        self.assertIn("Permission denied", logs.output[0])

    def test_reads_the_free_space_of_a_real_folder(self) -> None:
        self.assertGreater(free_bytes(self.output), 0)


if __name__ == "__main__":
    unittest.main()
