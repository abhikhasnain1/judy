"""Palette guarantees: every category distinct, ordered ramps truly ordered, nothing neon, readable in both themes."""
import json
from itertools import combinations
from pathlib import Path

import numpy as np
import pytest

from tools.build_judy_palettes import GROUP as JUDY
from tools.build_midtone_palettes import BLIND_GAP, DARK, GROUP as MIDTONE, LEAD_GAP, LIGHT, MIN_CONTRAST, RAMP_GAP
from tools.build_pastel_palettes import CATEGORIES, FILL_GAP, GROUP, MAIN, RAMP
from tools.build_palettes import CHROMA_CAP, DEUTAN, PROTAN, contrast, hex_to_linear, hex_to_oklab, lab_to_lch, linear_to_oklab

source = (Path(__file__).resolve().parents[1] / "ui" / "palettes.js").read_text(encoding="utf-8")
PALETTES = json.loads(source[source.index("{"):source.rindex("}") + 1])
THEMES = [("categories", "ramp", "background"), ("lightCategories", "lightRamp", "lightBackground")]
CASES = [(key, *theme) for key, palette in PALETTES.items() if palette["group"] in ("harmony", "tonal") for theme in THEMES]
MID = {key: palette for key, palette in PALETTES.items() if palette["group"] == MIDTONE}
PASTEL = {key: palette for key, palette in PALETTES.items() if palette["group"] == GROUP}
SOURCES = {entry["id"]: entry for entry in json.loads((Path(__file__).resolve().parents[1] / "tools" / "pastel_sources.json").read_text(encoding="utf-8"))}


def distance(a, b, matrix=None):
    a, b = hex_to_linear(a), hex_to_linear(b)
    if matrix is not None:
        a, b = np.clip(a @ matrix.T, 0, 1), np.clip(b @ matrix.T, 0, 1)
    return float(np.linalg.norm(linear_to_oklab(a) - linear_to_oklab(b))) * 100


def test_the_original_palettes_are_still_available():
    assert {"aurora", "lagoon", "ember", "orchid", "citrus", "ocean", "clay", "mono"} <= set(PALETTES)
    assert {p["group"] for p in PALETTES.values()} == {"harmony", "tonal", JUDY, MIDTONE, GROUP}
    assert sum(p["group"] in ("harmony", "tonal") for p in PALETTES.values()) == 16


def test_the_pastel_collection_has_twenty_to_thirty_palettes_in_named_sections():
    assert 20 <= len(PASTEL) <= 30 and {p["section"] for p in PASTEL.values()} == {"Catppuccin", "Pastel Color Palettes", "Lospec", "Color Hunt"}
    assert len({p["name"] for p in PALETTES.values()}) == len(PALETTES)


@pytest.mark.parametrize("key", PASTEL)
def test_pastel_palettes_are_identical_in_dark_and_light_mode(key):
    p = PASTEL[key]
    assert p["sameInBothModes"] and p["colors"] == p["lightColors"] and p["categories"] == p["lightCategories"] and p["ramp"] == p["lightRamp"]


@pytest.mark.parametrize("key", PASTEL)
def test_pastel_palettes_start_with_their_exact_source_colors(key):
    p, source = PASTEL[key], SOURCES[key]["colors"]
    assert set(p["categories"][:min(len(source), CATEGORIES)]) <= set(source) and p["sourceColors"] == len(source)


@pytest.mark.parametrize("key", PASTEL)
def test_pastel_palettes_have_a_distinct_color_for_every_category(key):
    p, source = PASTEL[key], SOURCES[key]["colors"]
    assert len(p["colors"]) == MAIN and p["colors"] == p["categories"][:MAIN] and len(set(p["categories"])) == CATEGORIES
    added = p["categories"][len(source):]
    assert all(distance(a, b) >= FILL_GAP for a in added for b in p["categories"] if a != b)


@pytest.mark.parametrize("key", PASTEL)
def test_pastel_ramps_step_steadily_from_dark_to_light(key):
    levels = [hex_to_oklab(c)[0] for c in PASTEL[key]["ramp"]]
    assert len(levels) == RAMP and all(b > a for a, b in zip(levels, levels[1:]))


@pytest.mark.parametrize("key,cats,ramp,bg", CASES)
def test_every_category_gets_its_own_color(key, cats, ramp, bg):
    colors = PALETTES[key][cats]
    assert len(colors) == len(set(colors)) == 20
    assert min(distance(a, b) for a, b in combinations(colors, 2)) >= 4.5
    assert min(distance(a, b) for a, b in combinations(colors[:8], 2)) >= 8


@pytest.mark.parametrize("key,cats,ramp,bg", CASES)
def test_neighboring_categories_survive_color_blindness(key, cats, ramp, bg):
    colors = PALETTES[key][cats][:8]
    for matrix in (PROTAN, DEUTAN):
        assert min(distance(a, b, matrix) for a, b in zip(colors, colors[1:])) >= 5


@pytest.mark.parametrize("key,cats,ramp,bg", CASES)
def test_categories_are_soft_and_readable(key, cats, ramp, bg):
    for color in PALETTES[key][cats]:
        assert lab_to_lch(hex_to_oklab(color))[1] <= CHROMA_CAP + .004
        assert contrast(color, PALETTES[key][bg]) >= 3


@pytest.mark.parametrize("key,cats,ramp,bg", CASES)
def test_ramps_step_steadily_from_weak_to_strong(key, cats, ramp, bg):
    colors, surface = PALETTES[key][ramp], PALETTES[key][bg]
    away = [contrast(c, surface) for c in colors]
    assert len(colors) == 7 and all(b > a for a, b in zip(away, away[1:]))
    assert away[0] >= 1.5 and away[-1] >= 4.5
    assert all(lab_to_lch(hex_to_oklab(c))[1] <= CHROMA_CAP for c in colors)


def test_the_midtone_collection_has_three_named_sections():
    assert len(MID) == 16 and {p["section"] for p in MID.values()} == {"Complementary", "Jewel", "Earth"}


@pytest.mark.parametrize("key", MID)
def test_midtone_palettes_are_identical_in_dark_and_light_mode(key):
    p = MID[key]
    assert p["sameInBothModes"] and p["colors"] == p["lightColors"] and p["categories"] == p["lightCategories"] and p["ramp"] == p["lightRamp"]


@pytest.mark.parametrize("key", MID)
def test_every_midtone_color_is_readable_on_both_backgrounds(key):
    p = MID[key]
    assert p["background"] == DARK and p["lightBackground"] == LIGHT
    for color in p["categories"] + p["ramp"]:
        assert contrast(color, DARK) >= MIN_CONTRAST and contrast(color, LIGHT) >= MIN_CONTRAST


@pytest.mark.parametrize("key", MID)
def test_midtone_categories_are_distinct(key):
    colors = MID[key]["categories"]
    assert len(colors) == len(set(colors)) == CATEGORIES and MID[key]["colors"] == colors[:MAIN]
    assert min(distance(a, b) for a, b in combinations(colors, 2)) >= FILL_GAP
    assert min(distance(a, b) for a, b in combinations(colors[:8], 2)) >= LEAD_GAP


@pytest.mark.parametrize("key", MID)
def test_midtone_categories_survive_color_blindness(key):
    colors = MID[key]["categories"][:8]
    for matrix in (PROTAN, DEUTAN):
        assert min(distance(a, b, matrix) for a, b in zip(colors, colors[1:])) >= BLIND_GAP


@pytest.mark.parametrize("key", MID)
def test_midtone_ramps_are_ordered_and_each_step_is_visible(key):
    colors = MID[key]["ramp"]
    levels = [hex_to_oklab(c)[0] for c in colors]
    assert len(colors) == RAMP and all(b > a for a, b in zip(levels, levels[1:]))
    assert min(distance(a, b) for a, b in zip(colors, colors[1:])) >= RAMP_GAP


JUDY_SET = {key: palette for key, palette in PALETTES.items() if palette["group"] == JUDY}
JUDY_SOURCES = {entry["id"]: entry for entry in json.loads((Path(__file__).resolve().parents[1] / "tools" / "judy_sources.json").read_text(encoding="utf-8"))}


def test_the_judy_collection_has_both_sets():
    sections = [p["section"] for p in JUDY_SET.values()]
    assert sections.count("Original Judy") == 8 and sections.count("Judy Pastels") == 24 and len(JUDY_SET) == 32


@pytest.mark.parametrize("key", JUDY_SET)
def test_judy_palettes_keep_their_five_colors_exactly_and_in_order(key):
    p, five = JUDY_SET[key], JUDY_SOURCES[key]["colors"]
    assert len(five) == MAIN and p["colors"] == five and p["categories"][:MAIN] == five


@pytest.mark.parametrize("key", JUDY_SET)
def test_judy_palettes_are_identical_in_dark_and_light_mode(key):
    p = JUDY_SET[key]
    assert p["sameInBothModes"] and p["colors"] == p["lightColors"] and p["categories"] == p["lightCategories"] and p["ramp"] == p["lightRamp"]


@pytest.mark.parametrize("key", JUDY_SET)
def test_judy_palettes_have_a_distinct_color_for_every_category(key):
    p = JUDY_SET[key]
    assert len(set(p["categories"])) == CATEGORIES and p["accent"] in p["colors"]
    assert all(distance(a, b) >= FILL_GAP for a in p["categories"][MAIN:] for b in p["categories"] if a != b)


@pytest.mark.parametrize("key", JUDY_SET)
def test_judy_ramps_step_steadily_from_dark_to_light(key):
    levels = [hex_to_oklab(c)[0] for c in JUDY_SET[key]["ramp"]]
    assert len(levels) == RAMP and all(b > a for a, b in zip(levels, levels[1:]))
