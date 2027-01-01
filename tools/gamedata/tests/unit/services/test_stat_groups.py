import json
from pathlib import Path

import pandas as pd
import pytest

from constants.filenames import MODS
from constants.lang import LANGUAGES
from services.stat_groups import (
    StatGroup,
    is_marked,
    load_groups,
    mark_grouped,
    nest_groups,
    unmarked,
    with_mod_names,
)

ARMOUR: StatGroup = {
    "resolve": {"strat": "select", "test": ["ARMOUR", None]},
    "stats": [["stat_1"], ["stat_2"]],
}


def stat(ref: str, ids: dict[str, list[str]], text: str | None = None):
    return {
        "ref": ref,
        "dp": None,
        "better": 1,
        "matchers": [{"string": text or ref}],
        "trade": {"ids": ids},
        "id": ref,
    }


LOCAL = stat("# to Armour", {"explicit": ["explicit.stat_1"]})
GLOBAL = stat("# to Armour", {"explicit": ["explicit.stat_2"]})
LIFE = stat("# to Life", {"explicit": ["explicit.stat_3"]})


def written(stat: dict[str, object]) -> dict[str, object]:
    return {name: value for name, value in stat.items() if value is not None}


def test_the_rows_of_each_stat_of_a_group_get_a_ref_of_their_own():
    rows = pd.DataFrame(
        [
            {"id": "explicit.stat_1", "ref": "# to Armour"},
            {"id": "rune.stat_1", "ref": "# to Armour"},
            {"id": "explicit.stat_2", "ref": "# to Armour"},
            {"id": "explicit.stat_3", "ref": "# to Life"},
            {"id": "explicit.stat_2|5", "ref": "Named"},
        ]
    )

    refs = mark_grouped(rows, [ARMOUR])["ref"]

    assert refs[0] == refs[1] != refs[2]
    assert is_marked(refs).tolist() == [True, True, True, False, False]
    assert unmarked(refs).tolist() == rows["ref"].tolist()


class FakeGameStore:
    """Returns two modifiers as the game's Mods table."""

    def get(self, name: str) -> pd.DataFrame:
        assert name == MODS
        return pd.DataFrame({"Id": ["ModA", "ModB"], "Name": ["of A", "отсеков"]})


def with_mod(mod: str) -> StatGroup:
    test = [{"base": "Tablet", "mod": mod}, None]
    return {
        "resolve": {"strat": "with-mod", "test": test},
        "stats": [["stat_1"], ["stat_2"]],
    }


def test_a_with_mod_test_gets_the_name_of_its_modifier():
    groups = [ARMOUR, with_mod("ModB")]

    assert with_mod_names(groups, FakeGameStore()) == [ARMOUR, with_mod("отсеков")]
    assert groups == [ARMOUR, with_mod("ModB")]


def test_a_modifier_the_game_does_not_have_stops_the_build():
    with pytest.raises(KeyError, match="ModC"):
        _ = with_mod_names([with_mod("ModC")], FakeGameStore())


def test_a_group_becomes_one_row_with_its_test():
    nested = nest_groups(pd.DataFrame([LIFE, LOCAL, GLOBAL]), [ARMOUR])

    assert len(nested) == 2
    assert nested.at[0, "ref"] == "# to Life"
    # As an int, since JSON.parse gives 1 for 1.0 but the file would change on every line
    assert repr(nested.at[0, "better"]) == "1"
    assert nested.at[1, "resolve"] == ARMOUR["resolve"]
    assert nested.at[1, "stats"] == [written(LOCAL), written(GLOBAL)]


def test_a_stat_missing_from_the_trade_data_takes_its_test_with_it():
    group: StatGroup = {
        "resolve": {"strat": "select", "test": ["Belt", "ARMOUR", None]},
        "stats": [["stat_9"], ["stat_1"], ["stat_2"]],
    }

    nested = nest_groups(pd.DataFrame([LOCAL, GLOBAL]), [group])

    assert nested.at[0, "resolve"] == {"strat": "select", "test": ["ARMOUR", None]}


def test_a_group_with_one_stat_left_is_no_group():
    stats = pd.DataFrame([LOCAL, LIFE])

    pd.testing.assert_frame_equal(nest_groups(stats, [ARMOUR]), stats)


def test_a_trade_id_that_two_stats_list_belongs_to_the_one_that_lists_it_first():
    both = stat("# to Armour", {"explicit": ["explicit.stat_2", "explicit.stat_1"]})

    nested = nest_groups(pd.DataFrame([both, LOCAL]), [ARMOUR])

    assert nested.at[0, "stats"] == [written(LOCAL), written(both)]


def test_a_stat_outside_the_groups_with_the_text_of_one_is_logged(
    caplog: pytest.LogCaptureFixture,
):
    new = stat("new", {"explicit": ["explicit.stat_4"]}, "# to Armour")

    _ = nest_groups(pd.DataFrame([LOCAL, GLOBAL, LIFE, new]), [ARMOUR])

    assert [record.getMessage() for record in caplog.records] == [
        "The stat new has a text of a stat group, add it to stat_groups.json"
    ]


def test_a_language_replaces_the_english_groups_that_share_a_stat_with_its_own(
    tmp_path: Path,
):
    life: StatGroup = {
        "resolve": {"strat": "trivial-merge"},
        "stats": [["stat_3"], ["stat_4"]],
    }
    own: StatGroup = {
        "resolve": {"strat": "trivial-merge"},
        "stats": [["stat_2"], ["stat_5"]],
    }
    path = tmp_path / "groups.json"
    _ = path.write_text(json.dumps({"en": [ARMOUR, life], "de": [own]}))

    assert load_groups("en", str(path)) == [ARMOUR, life]
    assert load_groups("de", str(path)) == [own, life]
    assert load_groups("fr", str(path)) == [ARMOUR, life]


@pytest.mark.parametrize("lang", sorted(LANGUAGES))
def test_each_group_of_the_app_has_a_test_for_each_stat_and_no_stat_twice(lang):
    groups = load_groups(lang)

    keys = [key for group in groups for stat in group["stats"] for key in stat]
    assert len(keys) == len(set(keys))
    for group in groups:
        assert len(group["stats"]) > 1
        if group["resolve"]["strat"] != "trivial-merge":
            assert len(group["resolve"]["test"]) == len(group["stats"])
