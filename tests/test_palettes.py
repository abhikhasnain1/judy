"""Palette guarantees: every category distinct, ordered ramps truly ordered, nothing neon, readable in both themes."""
import json
from itertools import combinations
from pathlib import Path

import numpy as np
import pytest

from tools.build_palettes import CHROMA_CAP, DEUTAN, PROTAN, contrast, hex_to_linear, hex_to_oklab, lab_to_lch, linear_to_oklab

source = (Path(__file__).resolve().parents[1] / "ui" / "palettes.js").read_text(encoding="utf-8")
PALETTES = json.loads(source[source.index("{"):source.rindex("}") + 1])
THEMES = [("categories", "ramp", "background"), ("lightCategories", "lightRamp", "lightBackground")]
CASES = [(key, *theme) for key in PALETTES for theme in THEMES]


def distance(a, b, matrix=None):
    a, b = hex_to_linear(a), hex_to_linear(b)
    if matrix is not None:
        a, b = np.clip(a @ matrix.T, 0, 1), np.clip(b @ matrix.T, 0, 1)
    return float(np.linalg.norm(linear_to_oklab(a) - linear_to_oklab(b))) * 100


def test_the_original_palettes_are_still_available():
    assert {"aurora", "lagoon", "ember", "orchid", "citrus", "ocean", "clay", "mono"} <= set(PALETTES)
    assert {p["group"] for p in PALETTES.values()} == {"harmony", "tonal"}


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
