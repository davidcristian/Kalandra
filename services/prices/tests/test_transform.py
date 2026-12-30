import json
import re
import unittest
from typing import cast

from support import FIXTURES, NAMESPACE_MAP, fixture

from price_service.transform import (
    EMPTY_SPARKLINE,
    Json,
    SnapshotError,
    exchange_core,
    exchange_lines,
    league_file_name,
    load_categories,
    price_file,
    stash_lines,
)


class LoadCategoriesTest(unittest.TestCase):
    def test_reads_the_apps_namespace_map(self) -> None:
        categories = load_categories(NAMESPACE_MAP.read_text("utf-8"))
        by_type = {category.type: category for category in categories}
        self.assertEqual(len(categories), 23)
        self.assertTrue(by_type["Currency"].exchange)
        self.assertEqual(by_type["UniqueWeapons"].namespace, "UNIQUE")
        self.assertTrue(by_type["SoulCores"].exchange)
        self.assertFalse(by_type["UniqueWeapons"].exchange)
        self.assertFalse(by_type["PrecursorTablets"].exchange)

    def test_rejects_an_unknown_schema_version(self) -> None:
        with self.assertRaises(SnapshotError):
            load_categories('{"schemaVersion": 2, "map": []}')

    def test_rejects_a_map_that_is_not_a_list(self) -> None:
        document = json.loads(NAMESPACE_MAP.read_text("utf-8"))
        for value in ({"Currency": True}, None, "Currency"):
            with self.subTest(map=value), self.assertRaisesRegex(SnapshotError, "^namespaceMap.json has no map list$"):
                load_categories(json.dumps({**document, "map": value}))
        with self.assertRaisesRegex(SnapshotError, "has no map list"):
            load_categories('{"schemaVersion": 1}')

    def test_rejects_an_entry_without_a_text_type_or_cx(self) -> None:
        entries: list[object] = [{"type": "Currency"}, {"cx": True}, {"type": 3, "cx": True}, "Currency", None]
        for entry in entries:
            document = json.loads(NAMESPACE_MAP.read_text("utf-8"))
            document["map"].append(entry)
            with (
                self.subTest(entry=entry),
                self.assertRaisesRegex(SnapshotError, f"has an entry without type and cx: {re.escape(repr(entry))}$"),
            ):
                load_categories(json.dumps(document))


class LeagueFileNameTest(unittest.TestCase):
    def test_matches_the_cases_the_app_tests_read(self) -> None:
        cases = json.loads((FIXTURES / "league_files.json").read_text("utf-8"))
        for league_id, file_name in cases.items():
            self.assertEqual(league_file_name(league_id), file_name)

    def test_rejects_an_id_without_letters_or_digits(self) -> None:
        with self.assertRaises(SnapshotError):
            league_file_name("../ /")

    def test_rejects_an_id_that_gives_the_name_of_another_file(self) -> None:
        for league_id, name in (("Index", "index.json"), ("IN-DEX", "index.json"), ("Icons", "icons.json")):
            reason = re.escape(f"league id '{league_id}' gives {name}, which is not a league's file")
            with self.subTest(league_id=league_id), self.assertRaisesRegex(SnapshotError, f"^{reason}$"):
                league_file_name(league_id)


class ExchangeTest(unittest.TestCase):
    def setUp(self) -> None:
        self.response = json.loads(fixture("exchange_currency.json"))

    def test_joins_lines_with_item_names_in_the_parsed_key_order(self) -> None:
        lines = exchange_lines(self.response)
        self.assertEqual([line["name"] for line in lines], ["Orb of Alchemy", "Exalted Orb", "Chaos Orb"])
        self.assertEqual(
            list(lines[0]),
            [
                "name",
                "primaryValue",
                "detailsId",
                "id",
                "volumePrimaryValue",
                "maxVolumeCurrency",
                "maxVolumeRate",
                "sparkline",
            ],
        )
        self.assertEqual(lines[1]["detailsId"], "exalted-orb")

    def test_writes_only_checked_values_of_a_line(self) -> None:
        line = self.response["lines"][0]
        line.update(
            volumePrimaryValue={"a": {"b": 1}},
            maxVolumeCurrency=["divine"],
            maxVolumeRate="352.8",
            sparkline={"totalChange": 1, "data": [1], "more": {"type": "UniqueWeapons", "lines": []}},
        )
        item = next(item for item in self.response["items"] if item["id"] == line["id"])
        item["detailsId"] = 5
        written = exchange_lines(self.response)[0]
        self.assertEqual(
            {key: written[key] for key in ("detailsId", "volumePrimaryValue", "maxVolumeCurrency", "maxVolumeRate")},
            {"detailsId": None, "volumePrimaryValue": None, "maxVolumeCurrency": None, "maxVolumeRate": None},
        )
        self.assertEqual(written["sparkline"], {"totalChange": 1, "data": [1]})

    def test_skips_a_line_whose_item_name_would_end_the_apps_search(self) -> None:
        self.response["items"][0]["name"] = "Orb}}of"
        with self.assertLogs("price_service.transform", "WARNING"):
            lines = exchange_lines(self.response)
        self.assertNotIn("Orb}}of", [line["name"] for line in lines])
        self.assertEqual(len(lines), len(self.response["lines"]) - 1)

    def test_reads_a_null_items_or_lines_as_empty(self) -> None:
        for key in ("items", "lines"):
            response = json.loads(fixture("exchange_currency.json"))
            response[key] = None
            with self.assertLogs("price_service.transform", "WARNING") as logs:
                self.assertEqual(exchange_lines(response), [])
            self.assertIn(f"{key} is NoneType", logs.output[0])

    def test_skips_lines_without_an_item_or_a_numeric_value(self) -> None:
        self.response["lines"].append({"id": "unknown", "primaryValue": 1})
        self.response["lines"].append({"id": "alch", "primaryValue": True})
        self.response["lines"].append("not a line")
        self.assertEqual(len(exchange_lines(self.response)), 3)

    def test_gives_one_line_for_an_item_that_several_lines_name(self) -> None:
        lines = [{"id": "a", "primaryValue": value} for value in (None, 2, 3)]
        response: Json = {"core": {"primary": "divine"}, "lines": lines, "items": [{"id": "a", "name": "A"}]}
        self.assertEqual([line["primaryValue"] for line in exchange_lines(response)], [2])

    def test_skips_items_and_lines_without_a_string_id(self) -> None:
        pairs: list[tuple[Json, Json]] = [
            ({"name": "No id"}, {"primaryValue": 1}),
            ({"id": None, "name": "Null id"}, {"id": None, "primaryValue": 1}),
            ({"id": ["x"], "name": "List id"}, {"id": "x", "primaryValue": 1}),
            ({"id": "x", "name": "Named"}, {"id": ["x"], "primaryValue": 1}),
        ]
        for item, line in pairs:
            with self.subTest(item=item, line=line):
                response = json.loads(fixture("exchange_currency.json"))
                response["items"].append(item)
                response["lines"].append(line)
                names = [entry["name"] for entry in exchange_lines(response)]
                self.assertEqual(names, ["Orb of Alchemy", "Exalted Orb", "Chaos Orb"])

    def test_core_drops_the_item_list(self) -> None:
        core = exchange_core(self.response)
        self.assertEqual(list(core), ["rates", "primary", "secondary"])
        self.assertEqual(core["primary"], "divine")

    def test_core_keeps_only_the_rates_that_are_numbers(self) -> None:
        odd: Json = {"flag": True, "tiers": {"high": "x"}, "mirror": "n/a"}
        cases: list[tuple[str, Json, Json]] = [
            ("divine", {"exalted": 541.6, "chaos": 8.53}, {"exalted": 541.6, "chaos": 8.53}),
            ("exalted", {"chaos": 3, "divine": 0.5}, {"chaos": 6.0, "exalted": 2.0}),
        ]
        for primary, rates, expected in cases:
            with self.subTest(primary=primary):
                response: Json = {"core": {"rates": {**rates, **odd}, "primary": primary, "secondary": "chaos"}}
                with self.assertLogs("price_service.transform", "WARNING") as logs:
                    core = exchange_core(response)
                self.assertEqual(core["rates"], expected)
                self.assertIn("rates ['flag', 'mirror', 'tiers'] are not numbers", logs.output[0])
                text = price_file(core, [])
                start = text.index('{"rates":')
                self.assertEqual(json.loads(text[start : text.index('"}', start) + 2]), core)

    def test_core_takes_no_currency_name_that_would_end_the_apps_search(self) -> None:
        self.response["core"]["rates"]['ex"}'] = 3
        self.response["core"]["rates"]["Exalted Orb"] = 4
        with self.assertLogs("price_service.transform", "WARNING") as logs:
            rates = cast("Json", exchange_core(self.response)["rates"])
        self.assertNotIn('ex"}', rates)
        self.assertNotIn("Exalted Orb", rates)
        self.assertIn("exalted", rates)
        self.assertIn("are not numbers of a currency id and are left out", logs.output[0])
        for key in ("primary", "secondary"):
            response = json.loads(fixture("exchange_currency.json"))
            response["core"][key] = 'cha"}os'
            with self.assertRaisesRegex(SnapshotError, "names a currency that is no id"):
                exchange_core(response)

    def test_core_requires_rates_and_currencies(self) -> None:
        responses: list[Json] = [
            {},
            {"core": {"rates": {}, "primary": None, "secondary": "chaos"}},
            {"core": {"rates": {"chaos": 3}, "primary": "exalted", "secondary": "chaos"}},
        ]
        for response in responses:
            with self.assertRaises(SnapshotError):
                exchange_core(response)


class DivineConversionTest(unittest.TestCase):
    def setUp(self) -> None:
        self.response = json.loads(fixture("hardcore_exchange_currency.json"))

    def test_core_in_exalted_becomes_rates_per_divine(self) -> None:
        self.assertEqual(
            exchange_core(self.response),
            {
                "rates": {"chaos": 39.99759990399616, "exalted": 120.00480019200768},
                "primary": "divine",
                "secondary": "exalted",
            },
        )

    def test_exchange_values_in_exalted_become_divines(self) -> None:
        values = {
            line["name"]: (line["primaryValue"], line["volumePrimaryValue"]) for line in exchange_lines(self.response)
        }
        self.assertEqual(values["Exalted Orb"], (0.008333, 0.16666))
        self.assertEqual(values["Chaos Orb"], (0.024999, 0.0124995))
        self.assertEqual(values["Orb of Alchemy"], (0.04049838, 0.6958055))

    def test_stash_values_follow_their_own_core(self) -> None:
        response: Json = {
            "core": {"rates": {"divine": 0.5}, "primary": "chaos"},
            "lines": [{"name": "Rune", "primaryValue": 4}],
        }
        self.assertEqual(stash_lines(response)[0]["primaryValue"], 2.0)

    def test_rejects_lines_it_cannot_convert(self) -> None:
        self.response["core"]["rates"].pop("divine")
        with self.assertRaisesRegex(SnapshotError, "^core in exalted has no divine rate to convert its lines$"):
            exchange_lines(self.response)
        lines = [{"name": "Rune", "primaryValue": 4}]
        cores: list[object] = [
            {"primary": "chaos", "rates": {}},
            {"primary": "chaos", "rates": {"divine": 0}},
            {"primary": "chaos", "rates": {"divine": -0.5}},
            {"primary": "chaos", "rates": {"divine": "0.5"}},
            None,
        ]
        for core in cores:
            with self.subTest(core=core), self.assertRaises(SnapshotError):
                stash_lines({"core": core, "lines": lines})

    def test_needs_no_divine_rate_for_a_category_without_lines(self) -> None:
        self.response["core"]["rates"].pop("divine")
        self.response["lines"] = []
        self.assertEqual(exchange_lines(self.response), [])
        self.assertEqual(stash_lines({"core": {"primary": "chaos", "rates": {}}, "lines": []}), [])
        self.assertEqual(stash_lines({}), [])


class StashTest(unittest.TestCase):
    def test_uses_the_base_type_as_variant_and_drops_other_fields(self) -> None:
        lines = stash_lines(json.loads(fixture("stash_unique_weapons.json")))
        self.assertEqual(lines[0]["name"], "Redbeak")
        self.assertEqual(lines[0]["variant"], "Shortsword")
        self.assertEqual(list(lines[0]), ["name", "variant", "primaryValue", "detailsId", "sparkline"])

    def test_prefers_the_variant_field_when_there_is_one(self) -> None:
        lines = stash_lines(json.loads(fixture("stash_precursor_tablets.json")))
        self.assertEqual([line["variant"] for line in lines], ["Normal", "Magic"])

    def test_skips_lines_without_a_text_name_or_a_numeric_value(self) -> None:
        response = json.loads(fixture("stash_unique_weapons.json"))
        names = [line["name"] for line in stash_lines(response)]
        response["lines"].extend(
            [
                {"name": None, "primaryValue": 2},
                {"primaryValue": 2},
                {"name": "Rune", "primaryValue": "2"},
                {"name": "Rune", "primaryValue": True},
                {"name": "Rune"},
            ]
        )
        self.assertEqual([line["name"] for line in stash_lines(response)], names)

    def test_writes_only_a_checked_sparkline_and_details_id(self) -> None:
        nested: Json = {"totalChange": 1, "data": [1, None, "2", {"a": {"b": 1}}], "range": {"min": {"x": 1}}}
        cases: list[tuple[object, Json]] = [
            (nested, {"totalChange": 1, "data": [1, None, None, None]}),
            ({"data": [3], "totalChange": 2.5}, {"data": [3], "totalChange": 2.5}),
            ({"totalChange": "1", "data": []}, EMPTY_SPARKLINE),
            ({"totalChange": 1, "data": {"a": {"b": 1}}}, EMPTY_SPARKLINE),
            ("text", EMPTY_SPARKLINE),
        ]
        for spark_line, expected in cases:
            line: Json = {"name": "Rune", "primaryValue": 2, "detailsId": {"a": {"b": 1}}, "sparkLine": spark_line}
            lines = stash_lines({"core": {"primary": "divine"}, "lines": [line]})
            self.assertEqual(lines, [{"name": "Rune", "primaryValue": 2, "detailsId": None, "sparkline": expected}])
            self.assertEqual(list(cast("Json", lines[0]["sparkline"])), list(expected))

    def test_skips_a_line_whose_text_would_end_the_apps_search_of_the_file(self) -> None:
        good = {"name": "Rune", "primaryValue": 2, "detailsId": "rune"}
        bad = [
            {**good, "name": "Red}}beak"},
            {**good, "variant": "Short}}sword"},
            {**good, "baseType": "Short}}sword"},
            {**good, "detailsId": "red}}beak"},
        ]
        with self.assertLogs("price_service.transform", "WARNING") as logs:
            lines = stash_lines({"core": {"primary": "divine"}, "lines": [*bad, good]})
        self.assertEqual([line["name"] for line in lines], ["Rune"])
        self.assertIn("4 lines have }} in a text and are left out", logs.output[0])

    def test_reads_null_lines_as_empty(self) -> None:
        with self.assertLogs("price_service.transform", "WARNING"):
            self.assertEqual(stash_lines({"core": {"primary": "divine"}, "lines": None}), [])

    def test_omits_a_missing_variant_and_fills_a_missing_sparkline(self) -> None:
        response: Json = {
            "core": {"primary": "divine"},
            "lines": [{"name": "Rune", "primaryValue": 2, "detailsId": "rune"}],
        }
        lines = stash_lines(response)
        self.assertEqual(
            lines, [{"name": "Rune", "primaryValue": 2, "detailsId": "rune", "sparkline": EMPTY_SPARKLINE}]
        )


class PriceFileTest(unittest.TestCase):
    def test_writes_compact_json_and_keeps_non_ascii_names(self) -> None:
        text = price_file({"rates": {}, "primary": "divine", "secondary": "chaos"}, [("Runes", [{"name": "Ölrune"}])])
        self.assertTrue(text.startswith('{"core":{"rates":{},"primary":"divine","secondary":"chaos"},"itemOverviews":'))
        self.assertIn('{"type":"Runes","lines":[{"name":"Ölrune"}]}', text)

    def test_rejects_values_json_cannot_hold(self) -> None:
        with self.assertRaises(ValueError):
            price_file({"rates": {"chaos": float("nan")}}, [])


if __name__ == "__main__":
    unittest.main()
