import json
import logging
import os
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from constants.filenames import ITEM_IMAGE_CACHE, OLD_ITEM_IMAGE_CACHE, STATIC_JSON
from constants.lang import ENGLISH, LANGUAGES
from main import main, pull_inputs, write_ndjson, write_text
from providers.game_api import GameDataProvider
from services.request_pacer import RequestPacer
from stores.trade_store import TradeStore
from tests.fake_http import FakeClock, FakeResponse, FakeSession
from tests.inputs import needs_game_export, needs_trade_data

PUSHED_FILES = ("stats.ndjson", "items.ndjson")
# A trade id of a stat with a game description; the others take the trade site's text
STAT_TRADE_ID = re.compile(r"^[a-z]+\.stat_\d+$")


@pytest.fixture(scope="module")
def build(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Builds every language from the inputs in data/ and pushes it to a temporary repo folder."""
    root = tmp_path_factory.mktemp("build")
    for lang in LANGUAGES:
        (root / "app" / "renderer" / "public" / "data" / lang).mkdir(parents=True)
    (root / "cache").mkdir()

    main(
        push=True,
        main_repo_path=str(root),
        output_dir=str(root / "output"),
        image_cache_dir=str(root / "cache"),
    )
    return root


def read_ndjson(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def read_stats(path: Path) -> list[dict[str, Any]]:
    """Returns each stat of a stats.ndjson, also those inside a stat group."""
    return [stat for row in read_ndjson(path) for stat in row.get("stats", [row])]


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_writes_the_stats_and_items_of_each_language(build: Path, lang: str):
    stats = read_stats(build / "output" / lang / "stats.ndjson")
    items = read_ndjson(build / "output" / lang / "items.ndjson")
    client_strings = (build / "output" / lang / "client_strings.js").read_text(
        encoding="utf-8"
    )

    assert len(stats) > 1000
    assert all({"ref", "better", "matchers"} <= stat.keys() for stat in stats)
    assert len(items) > 1000
    assert all(
        {"name", "refName", "namespace", "w", "h"} <= item.keys() for item in items
    )
    assert "export default {" in client_strings


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_writes_the_gems_without_a_gem_field(build: Path, lang: str):
    items = read_ndjson(build / "output" / lang / "items.ndjson")
    gems = [item for item in items if item["namespace"] == "GEM"]

    assert len(gems) > 100
    assert [gem["refName"] for gem in gems if "gem" in gem] == []


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_writes_the_items_of_the_exchange_list(build: Path, lang: str):
    items = read_ndjson(build / "output" / lang / "items.ndjson")
    by_ref = {item["refName"]: item for item in items if item["namespace"] == "ITEM"}
    exchange = {
        entry["text"]: entry
        for group in TradeStore(ENGLISH).load_file(STATIC_JSON)["result"]
        for entry in group["entries"]
        if entry["id"] != "sep"
    }

    assert exchange.keys() - by_ref.keys() == set()
    # An item that the trade site lists only for exchange
    mark = by_ref["Mark of Silas"]
    assert mark["tradeTag"] == "mark-of-silas"
    assert mark["craftable"] == {"category": "Currency"}
    assert mark["icon"].endswith(exchange["Mark of Silas"]["image"])
    assert by_ref["Bat Idol"]["augment"]


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_writes_the_stats_with_an_id_per_value(build: Path, lang: str):
    stats = {
        stat["ref"]: stat
        for stat in read_stats(build / "output" / lang / "stats.ndjson")
    }
    ids = {
        "Grants Lesser # Affinity": "explicit.stat_1867001943",
        "Grants Moderate # Affinity": "explicit.stat_3850797892",
        "Grants Greater # Affinity": "explicit.stat_2541588780",
        "Sacrifice up to # to receive double on Trial completion": "explicit.stat_3076483222",
    }

    for ref, trade_id in ids.items():
        assert stats[ref]["trade"] == {"ids": {"explicit": [trade_id]}, "option": True}
        assert stats[ref]["better"] == 0
        assert len({m["value"] for m in stats[ref]["matchers"]}) >= 19


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_names_the_modifiers_that_headhunter_steals(build: Path, lang: str):
    stats = read_stats(build / "output" / lang / "stats.ndjson")
    stolen = [stat for stat in stats if stat["trade"].get("byValue")]

    assert len(stolen) == 5
    for stat in stolen:
        assert sorted(m["value"] for m in stat["matchers"]) == list(range(1, 74))
        assert stat["better"] == 0
        assert not any(re.search(r"[#\[\]|<{]", m["string"]) for m in stat["matchers"])


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize(
    ("lang", "number", "start"),
    [
        (ENGLISH, 4, "When stealing Hasted, instead gain"),
        (ENGLISH, 32, "When stealing Slow Resistant, instead gain"),
        ("de", 32, "Wenn Ihr Widersteht Verlangsamungen stehlt, erhaltet Ihr"),
    ],
)
def test_main_gives_a_stolen_modifier_its_number_and_name_in_the_game(
    build: Path, lang: str, number: int, start: str
):
    stats = read_ndjson(build / "output" / lang / "stats.ndjson")
    ref = "When stealing #, instead gain a random Shrine buff for 20 seconds"

    shrine = next(stat for stat in stats if stat.get("ref") == ref)

    texts = {m["value"]: m["string"] for m in shrine["matchers"]}
    assert texts[number].startswith(start)


@needs_game_export
@needs_trade_data
def test_main_matches_a_trade_stat_to_its_english_text(build: Path):
    stats = read_ndjson(build / "output" / ENGLISH / "stats.ndjson")

    life = next(stat for stat in stats if stat["ref"] == "# to maximum Life")

    assert life["matchers"] == [{"string": "# to maximum Life"}]
    assert life["trade"]["ids"]["explicit"] == ["explicit.stat_3299347043"]


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_writes_the_skills_that_bases_grant(build: Path, lang: str):
    stats = read_stats(build / "output" / lang / "stats.ndjson")

    granted = [stat["id"] for stat in stats if stat["trade"]["ids"] is None]

    assert {"parry", "raise_shield", "spear_throw"} <= set(granted)


def trade_ids(stats: list[dict[str, Any]]) -> set[str]:
    return {
        trade_id
        for stat in stats
        for ids in ((stat.get("trade") or {}).get("ids") or {}).values()
        for trade_id in ids
    }


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", [lang for lang in LANGUAGES if lang != ENGLISH])
def test_main_writes_the_english_stat_list_in_each_language(build: Path, lang: str):
    english = read_stats(build / "output" / ENGLISH / "stats.ndjson")
    stats = read_stats(build / "output" / lang / "stats.ndjson")

    assert sorted(stat["ref"] for stat in stats) == sorted(
        stat["ref"] for stat in english
    )
    assert trade_ids(stats) == trade_ids(english)


def has_described_ids(stat: dict[str, Any]) -> bool:
    trade = stat.get("trade") or {}
    if trade.get("option") and not trade.get("byValue"):
        # The texts of a stat with an id per value are the trade site's, not the game's
        return False
    ids = trade_ids([stat])
    return bool(ids) and all(STAT_TRADE_ID.match(trade_id) for trade_id in ids)


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_gives_the_stats_that_share_a_game_text_the_same_trade_ids(
    build: Path, lang: str
):
    stats = read_ndjson(build / "output" / lang / "stats.ndjson")
    ids_by_text: defaultdict[str, set[frozenset[str]]] = defaultdict(set)
    for stat in filter(has_described_ids, stats):
        for matcher in stat["matchers"]:
            key = json.dumps(matcher, sort_keys=True, ensure_ascii=False)
            ids_by_text[key].add(frozenset(trade_ids([stat])))

    shared = {key: ids for key, ids in ids_by_text.items() if len(ids) > 1}
    assert shared == {}


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_pushes_the_files_of_each_language_to_the_app(build: Path, lang: str):
    app_dir = build / "app" / "renderer" / "public" / "data" / lang

    assert sorted(path.name for path in app_dir.iterdir()) == sorted(PUSHED_FILES)
    for name in PUSHED_FILES:
        pushed = app_dir / name
        assert pushed.read_bytes() == (build / "output" / lang / name).read_bytes()


@needs_game_export
@needs_trade_data
@pytest.mark.parametrize("lang", LANGUAGES)
def test_main_keeps_the_local_and_global_armour_apart(build: Path, lang: str):
    rows = read_ndjson(build / "output" / lang / "stats.ndjson")

    groups = [
        row
        for row in rows
        if "resolve" in row and row["stats"][0]["ref"] == "# to Armour"
    ]

    assert [group["resolve"]["test"] for group in groups] == [["ARMOUR", None]]
    ids = [stat["trade"]["ids"]["explicit"] for stat in groups[0]["stats"]]
    assert ids == [["explicit.stat_3484657501"], ["explicit.stat_809229260"]]


@needs_game_export
@needs_trade_data
def test_main_saves_the_image_cache_in_the_given_folder(build: Path):
    assert sorted(path.name for path in (build / "cache").iterdir()) == sorted(
        [ITEM_IMAGE_CACHE, OLD_ITEM_IMAGE_CACHE]
    )


class FakeExport(GameDataProvider):
    """Writes exported.txt into the vendor folder in place of running the export command."""

    def __init__(self, vendor_dir: Path):
        super().__init__()
        self.vendor_dir = str(vendor_dir)

    def run_export(self) -> None:
        _ = (Path(self.vendor_dir) / "exported.txt").write_text("done")


def test_pull_inputs_exports_the_game_data_and_saves_the_trade_data_of_each_language(
    tmp_path: Path,
):
    vendor = tmp_path / "vendor"
    vendor.mkdir()
    for lang in LANGUAGES:
        (tmp_path / "json" / lang).mkdir(parents=True)
    clock = FakeClock()
    session = FakeSession(clock, [FakeResponse() for _ in range(4 * len(LANGUAGES))])

    pull_inputs(
        FakeExport(vendor),
        RequestPacer(session, clock.sleep, clock),
        str(tmp_path / "json"),
    )

    assert (vendor / "exported.txt").is_file()
    for lang in LANGUAGES:
        saved = sorted(path.name for path in (tmp_path / "json" / lang).iterdir())
        assert saved == ["filters.json", "items.json", "static.json", "stats.json"]
    assert len(session.sent) == 4 * len(LANGUAGES)


def test_write_ndjson_leaves_out_the_missing_values_of_a_string_column(tmp_path):
    df = pd.DataFrame(
        [
            {"ref": "a", "id": None, "matchers": [{"string": "a"}], "better": 1},
            {"ref": "b", "id": "b_id", "matchers": [], "better": -1},
        ]
    )
    path = tmp_path / "stats.ndjson"

    write_ndjson(df, str(path))

    lines = path.read_text(encoding="utf-8").splitlines()
    assert [json.loads(line) for line in lines] == [
        {"ref": "a", "matchers": [{"string": "a"}], "better": 1},
        {"ref": "b", "id": "b_id", "matchers": [], "better": -1},
    ]
    assert "NaN" not in path.read_text(encoding="utf-8")


def test_write_ndjson_raises_on_a_nan_inside_a_value(tmp_path):
    df = pd.DataFrame(
        [{"ref": "a", "matchers": [{"string": "a", "value": float("nan")}]}]
    )

    with pytest.raises(ValueError, match="JSON"):
        write_ndjson(df, str(tmp_path / "stats.ndjson"))


def test_write_text_writes_the_text_as_utf8(tmp_path: Path):
    path = tmp_path / "client_strings.js"

    write_text(str(path), 'export default { a: "é" }')

    assert path.read_text(encoding="utf-8") == 'export default { a: "é" }'


def test_write_text_logs_a_failed_write_and_raises_it_again(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
    capsys: pytest.CaptureFixture[str],
):
    path = tmp_path / "client_strings.js"

    # A lone surrogate has no UTF-8 form
    with pytest.raises(UnicodeEncodeError):
        write_text(str(path), 'export default { a: "\ud800" }')

    assert [record.levelname for record in caplog.records] == ["ERROR"]
    assert caplog.records[0].getMessage().startswith(f"Failed to write {path}: ")
    assert capsys.readouterr().out == ""


def test_importing_main_adds_no_log_handler_and_keeps_the_default_level():
    # A new interpreter, since this test run has already imported every module
    script = "import logging, main; root = logging.getLogger(); print(len(root.handlers), root.level)"
    src = Path(__file__).parent.parent / "src"
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=src,
        env={**os.environ, "PYTHONPATH": str(src)},
        capture_output=True,
        text=True,
        check=True,
    )

    assert result.stdout.splitlines()[-1].split() == ["0", str(logging.WARNING)]
