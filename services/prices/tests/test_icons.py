import json
import unittest

from support import fixture

from price_service.icons import overview_icons

IMAGE = "/gen/image/WzI1LDE0XQ/9b80b44821/CurrencyUpgradeToRare.png"
HOST = "https://web.poecdn.com"


class OverviewIconsTest(unittest.TestCase):
    def test_reads_the_items_of_an_exchange_overview_and_the_lines_of_a_stash_overview(self) -> None:
        for name, item, file in (
            ("exchange_currency.json", "orb-of-alchemy", "CurrencyUpgradeToRare.png"),
            ("stash_unique_weapons.json", "redbeak-shortsword", "Redbeak.png"),
        ):
            with self.subTest(name=name):
                icons = overview_icons(json.loads(fixture(name)))
                self.assertRegex(icons[item], rf"^https://web\.poecdn\.com/gen/image/[\w-]+/[0-9a-f]+/{file}$")

    def test_keeps_a_space_in_a_file_name(self) -> None:
        image = "/gen/image/WzI1LDE0XQ/98c20896b0/The%20Auspex.png"
        self.assertEqual(overview_icons({"items": [{"detailsId": "a", "image": image}]}), {"a": HOST + image})

    def test_leaves_out_an_image_that_is_not_on_the_image_server(self) -> None:
        for image in (
            "https://example.com" + IMAGE,
            HOST + "@example.com" + IMAGE,
            "//example.com" + IMAGE,
            "/gen/image/../../login.png",
            IMAGE + "?next=https://example.com",
            IMAGE + "\n",
            "/gen/image/a/1/<b>.png",
            None,
            7,
        ):
            with self.subTest(image=image):
                self.assertEqual(overview_icons({"items": [{"detailsId": "a", "image": image}]}), {})

    def test_reads_an_overview_without_items_or_with_other_values_as_no_icons(self) -> None:
        responses: list[dict[str, object]] = [
            {},
            {"items": None, "lines": 3},
            {"items": [None, 1]},
            {"lines": [{"icon": HOST + IMAGE}]},
        ]
        for response in responses:
            with self.subTest(response=str(response)[:40]):
                self.assertEqual(overview_icons(response), {})


if __name__ == "__main__":
    unittest.main()
