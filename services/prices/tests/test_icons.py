import json
import unittest

from support import NAMESPACE_MAP, fixture

from price_service.icons import game_image, load_item_icons, overview_icons

PATH = "/gen/image/WzI1LDE0XQ/9b80b44821/CurrencyUpgradeToRare.png"
IMAGE = "https://web.poecdn.com" + PATH
# The form that poe.ninja sends for the leagues that run, seen on 28 Dec 2026
NINJA_IMAGE = "https://assets.poe.ninja/poe2/items/stackablecurrency/currencyaddmodtorare.webp"


class GameImageTest(unittest.TestCase):
    def test_accepts_a_url_and_a_path_of_the_image_server(self) -> None:
        self.assertEqual(game_image(IMAGE), IMAGE)
        self.assertEqual(game_image(PATH), IMAGE)
        with_space = IMAGE.replace("CurrencyUpgradeToRare", "The%20Auspex")
        self.assertEqual(game_image(with_space), with_space)

    def test_rejects_every_other_value(self) -> None:
        for value in (
            NINJA_IMAGE,
            "https://example.com" + PATH,
            "https://web.poecdn.com@example.com" + PATH,
            "//example.com" + PATH,
            "/gen/image/../../login.png",
            IMAGE + "?next=https://example.com",
            IMAGE + "\n",
            "/gen/image/a/1/<b>.png",
            "%NOT_FOUND%",
            None,
            7,
        ):
            with self.subTest(value=value):
                self.assertIsNone(game_image(value))


class LoadItemIconsTest(unittest.TestCase):
    def test_reads_the_app_s_item_data(self) -> None:
        icons = load_item_icons((NAMESPACE_MAP.parent / "en" / "items.ndjson").read_text("utf-8"))
        self.assertRegex(icons["ITEM", "Exalted Orb"], r"/CurrencyAddModToRare\.png$")
        self.assertIn(("UNIQUE", "Mageblood"), icons)

    def test_leaves_out_an_item_without_an_image_or_a_name(self) -> None:
        lines: list[object] = [
            {"namespace": "GEM", "refName": "Heft", "icon": "%NOT_FOUND%"},
            {"namespace": "GEM", "icon": IMAGE},
            {"refName": "Heft", "icon": IMAGE},
            None,
            {"namespace": "ITEM", "refName": "Orb of Alchemy", "icon": IMAGE},
        ]
        text = "\n".join(json.dumps(line) for line in lines)
        self.assertEqual(load_item_icons(text), {("ITEM", "Orb of Alchemy"): IMAGE})


class OverviewIconsTest(unittest.TestCase):
    def test_reads_the_items_of_an_exchange_overview_and_the_lines_of_a_stash_overview(self) -> None:
        for name, item, file in (
            ("exchange_currency.json", "orb-of-alchemy", "CurrencyUpgradeToRare.png"),
            ("stash_unique_weapons.json", "redbeak-shortsword", "Redbeak.png"),
        ):
            with self.subTest(name=name):
                icon = overview_icons(json.loads(fixture(name)), "ITEM", {})[item]
                self.assertIsNotNone(icon)
                self.assertTrue(str(icon).startswith("https://web.poecdn.com/gen/image/"))
                self.assertTrue(str(icon).endswith("/" + file))

    def test_takes_the_image_of_another_host_from_the_item_data_of_the_same_namespace(self) -> None:
        item: dict[str, object] = {"detailsId": "heft", "name": "Heft", "image": NINJA_IMAGE}
        item_icons = {("GEM", "Heft"): IMAGE, ("ITEM", "Other"): IMAGE}
        self.assertEqual(overview_icons({"items": [item]}, "GEM", item_icons), {"heft": IMAGE})
        self.assertEqual(overview_icons({"items": [item]}, "ITEM", item_icons), {"heft": None})

    def test_keeps_the_image_of_the_overview_when_it_has_one(self) -> None:
        line: dict[str, object] = {"detailsId": "grand-spectrum-ruby", "name": "Grand Spectrum", "icon": IMAGE}
        other = {("UNIQUE", "Grand Spectrum"): IMAGE.replace("CurrencyUpgradeToRare", "Emerald")}
        self.assertEqual(overview_icons({"lines": [line]}, "UNIQUE", other), {"grand-spectrum-ruby": IMAGE})

    def test_leaves_out_what_is_not_an_item(self) -> None:
        responses: list[dict[str, object]] = [
            {},
            {"items": None, "lines": 3},
            {"items": [None, 1]},
            {"lines": [{"icon": IMAGE, "name": "No id"}, {"icon": IMAGE, "detailsId": "no-name"}]},
        ]
        for response in responses:
            with self.subTest(response=str(response)[:40]):
                self.assertEqual(overview_icons(response, "ITEM", {}), {})


if __name__ == "__main__":
    unittest.main()
