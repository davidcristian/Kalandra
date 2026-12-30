import unittest

from price_service.copies import LastGoodCopies

BODY = b"x" * 1000
# Room for three copies: each one is 1000 bytes and up to 200 bytes for the objects
LIMIT = 3 * 1200


class LastGoodCopiesTest(unittest.TestCase):
    def kept(self, copies: LastGoodCopies, urls: str) -> str:
        return "".join(url for url in urls if copies.get(url) is not None)

    def test_returns_the_last_copy_of_an_address(self) -> None:
        copies = LastGoodCopies(LIMIT)
        copies.keep("a", '"1"', b"old")
        copies.keep("a", None, b"new")
        self.assertEqual(copies.get("a"), (None, b"new"))
        self.assertIsNone(copies.get("b"))

    def test_drops_the_copy_that_was_not_used_for_the_longest_time(self) -> None:
        copies = LastGoodCopies(LIMIT)
        with self.assertNoLogs("price_service.copies"):
            for url in "abc":
                copies.keep(url, None, BODY)
        copies.get("a")
        with self.assertLogs("price_service.copies", "WARNING") as logs:
            copies.keep("d", None, BODY)
        self.assertEqual(self.kept(copies, "abcd"), "acd")
        self.assertIn(f"dropped 1 last good copies to stay below {LIMIT} bytes", logs.output[0])

    def test_a_large_copy_drops_as_many_as_it_needs(self) -> None:
        copies = LastGoodCopies(LIMIT)
        for url in "abc":
            copies.keep(url, None, BODY)
        with self.assertLogs("price_service.copies", "WARNING"):
            copies.keep("d", None, BODY * 2)
        self.assertEqual(self.kept(copies, "abcd"), "cd")

    def test_a_new_copy_of_the_same_address_takes_the_place_of_the_old_one(self) -> None:
        copies = LastGoodCopies(LIMIT)
        with self.assertNoLogs("price_service.copies"):
            for _ in range(10):
                for url in "abc":
                    copies.keep(url, None, BODY)
        self.assertEqual(self.kept(copies, "abc"), "abc")

    def test_keeps_no_copy_that_is_larger_than_the_limit(self) -> None:
        copies = LastGoodCopies(LIMIT)
        with self.assertLogs("price_service.copies", "WARNING"):
            copies.keep("a", None, BODY * 4)
        self.assertIsNone(copies.get("a"))
        with self.assertNoLogs("price_service.copies"):
            copies.keep("b", None, BODY)
        self.assertEqual(self.kept(copies, "b"), "b")

    def test_counts_the_etag_and_the_address(self) -> None:
        for url, etag in (("a" * LIMIT, None), ("a", "e" * LIMIT)):
            copies = LastGoodCopies(LIMIT)
            with self.subTest(url=url[:5]), self.assertLogs("price_service.copies", "WARNING"):
                copies.keep(url, etag, b"{}")


if __name__ == "__main__":
    unittest.main()
