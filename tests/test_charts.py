"""Every chart card must stay readable: keys that wrap instead of paging, full label names, named axes, and runs told apart."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="Node.js is needed to build the charts")


@pytest.fixture(scope="module")
def built():
    rows = json.loads(subprocess.run(["node", str(ROOT / "tests" / "js" / "charts_check.js")], capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    return [r for r in rows if "type" in r], rows[-1]["runNames"]


def test_every_card_builds_for_every_kind_of_run(built):
    cards, _ = built
    assert {r["run"] for r in cards} == {"categories", "ordinal", "small"}
    assert len({r["type"] for r in cards}) >= 19


def test_keys_wrap_and_never_page(built):
    cards, _ = built
    assert all(t == "plain" for r in cards for t in r["legendTypes"])


def test_every_key_entry_has_a_series_behind_it(built):
    cards, _ = built
    for r in cards:
        assert set(r["legendNames"]) <= set(r["seriesNames"]) or r["type"] == "transitions", r


def test_colour_only_cards_now_have_a_key(built):
    cards, _ = built
    for r in cards:
        if r["type"] in ("ribbon", "delta", "overlay", "timeline"):
            assert r["legendNames"], r


def test_label_names_get_room_and_wrap_on_wide_cards(built):
    cards, _ = built
    for r in cards:
        if r["w"] == 760 and r["type"] in ("heatmap", "ridge") and r["run"] == "categories":
            assert r["yOverflow"] in ("none", "break"), r
            assert r["yWidth"] > 100


def test_axes_are_named(built):
    cards, _ = built
    for r in cards:
        if r["type"] in ("area", "stream", "delta", "distribution", "cumulative", "ranked", "timeline"):
            assert r["xName"] or r["yName"], r


def test_dated_sources_run_along_their_dates(built):
    cards, _ = built
    area = next(r for r in cards if r["run"] == "categories" and r["type"] == "area")
    assert area["xType"] == "time" and area["xName"] == "date"


def test_category_runs_follow_one_label_where_certainty_would_jump(built):
    cards, _ = built
    by = {(r["run"], r["type"]): r["measure"] for r in cards}
    assert by[("categories", "area")].startswith("label:")
    assert by[("categories", "delta")].startswith("label:")
    assert by[("categories", "ridge")] == "certainty"
    assert by[("ordinal", "area")] == "score"


def test_runs_with_the_same_model_are_told_apart(built):
    _, names = built
    assert len(set(names)) == len(names)
    assert names[2] == "R3 KnowLine 4B"


def test_label_cards_build_for_every_kind_of_run(built):
    cards, _ = built
    for kind in ("labelbars", "runnerup", "breakdown"):
        assert {r["run"] for r in cards if r["type"] == kind} == {"categories", "ordinal", "small"}, kind
    grouped = next(r for r in cards if r["run"] == "categories" and r["type"] == "breakdown")
    assert grouped["legendNames"] and set(grouped["legendNames"]) <= set(grouped["seriesNames"])
    assert not any(r["legendNames"] for r in cards if r["run"] == "small" and r["type"] == "breakdown")
