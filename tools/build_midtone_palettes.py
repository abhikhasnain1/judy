"""Adds the mid-tone collection to ui/palettes.js. Run after changing a palette below:  python tools/build_midtone_palettes.py

These palettes are designed for both themes at once. Every color is bright enough for the dark background and deep enough for
the light one, so the same colors are used in dark and light mode.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

try:
    from tools.build_palettes import DEUTAN, PROTAN, contrast, hex_to_linear, hex_to_oklab, lab_to_lch, lch_to_lab, linear_to_oklab, to_hex
except ModuleNotFoundError:
    from build_palettes import DEUTAN, PROTAN, contrast, hex_to_linear, hex_to_oklab, lab_to_lch, lch_to_lab, linear_to_oklab, to_hex

GROUP = "midtone"
DARK, LIGHT = "#191d26", "#FAFBF7"
MIN_CONTRAST = 3.0
CATEGORIES, MAIN, RAMP = 20, 5, 7
LEVELS = np.arange(.50, .72, .012)
LEAD_GAP, FILL_GAP, BLIND_GAP, RAMP_GAP = 8.0, 4.5, 5.0, 3.0

# name, section, chroma, the five lead hues in degrees, and how far the ordered scale turns around the color wheel
SPECS = [
    ("Coral Teal", "Complementary", .135, (28, 200, 58, 232, 348), 115),
    ("Amber Indigo", "Complementary", .135, (72, 275, 42, 305, 112), 120),
    ("Rose Jade", "Complementary", .13, (5, 165, 338, 138, 32), -125),
    ("Violet Olive", "Complementary", .125, (305, 115, 332, 88, 268), -120),
    ("Cobalt Copper", "Complementary", .135, (258, 50, 232, 28, 288), -125),
    ("Fuchsia Fern", "Complementary", .14, (345, 148, 318, 172, 12), -120),
    ("Sapphire", "Jewel", .15, (260, 200, 300, 345, 165), -135),
    ("Emerald", "Jewel", .145, (158, 250, 85, 25, 300), 105),
    ("Ruby", "Jewel", .155, (18, 290, 65, 215, 150), -100),
    ("Amethyst", "Jewel", .15, (300, 345, 230, 85, 160), -110),
    ("Topaz", "Jewel", .14, (72, 25, 250, 165, 320), -95),
    ("Sienna", "Earth", .105, (45, 130, 240, 350, 85), 135),
    ("Juniper", "Earth", .095, (155, 60, 260, 20, 105), 100),
    ("Sagebrush", "Earth", .09, (125, 35, 215, 300, 75), 150),
    ("Adobe", "Earth", .105, (35, 190, 85, 320, 145), 105),
    ("Slate Garden", "Earth", .095, (235, 140, 30, 80, 295), -105),
]


def gap(a, b, matrix=None):
    a, b = hex_to_linear(a), hex_to_linear(b)
    if matrix is not None:
        a, b = np.clip(a @ matrix.T, 0, 1), np.clip(b @ matrix.T, 0, 1)
    return float(np.linalg.norm(linear_to_oklab(a) - linear_to_oklab(b))) * 100


def clearest(a, b):
    return min(gap(a, b), gap(a, b, PROTAN), gap(a, b, DEUTAN))


def readable(color):
    return contrast(color, DARK) >= MIN_CONTRAST and contrast(color, LIGHT) >= MIN_CONTRAST


def shades(hue, chroma):
    """Every readable color at this hue, from full strength down to a softer version."""
    found = []
    for strength in (1, .88, .76):
        for level in LEVELS:
            color = to_hex(lch_to_lab(float(level), chroma * strength, hue))
            if readable(color):
                found.append(color)
    return list(dict.fromkeys(found))


def leads(hues, chroma):
    chosen = []
    for hue in hues:
        options = []
        for shift in (0, 8, -8, 16, -16, 24, -24, 32, -32):      # nudge the hue only as far as needed to stay distinct
            options = [c for c in shades((hue + shift) % 360, chroma) if all(gap(c, o) >= LEAD_GAP for o in chosen) and (not chosen or clearest(c, chosen[-1]) >= BLIND_GAP)]
            if options:
                break
        if not options:
            raise ValueError(f"No readable color near hue {hue}")
        chosen.append(max(options, key=lambda c: (min(clearest(c, chosen[-1]), 16) if chosen else 0, lab_to_lch(hex_to_oklab(c))[1])))
    return chosen


def categories(hues, chroma):
    chosen = leads(hues, chroma)
    pool = list(dict.fromkeys(c for hue in range(0, 360, 6) for c in shades(hue, chroma)))
    labs = np.array([hex_to_oklab(c) for c in pool]) * 100
    while len(chosen) < CATEGORIES:
        picked = np.array([hex_to_oklab(c) for c in chosen]) * 100
        room = np.linalg.norm(labs[:, None] - picked[None], axis=2).min(1)
        need = LEAD_GAP if len(chosen) < 8 else FILL_GAP
        for at in np.argsort(-room):
            if room[at] < need:
                raise ValueError("Not enough distinct readable colors")
            if len(chosen) >= 8 or clearest(pool[at], chosen[-1]) >= BLIND_GAP:
                chosen.append(pool[at])
                break
        else:
            raise ValueError("No color is distinct enough for color-blind readers")
    return chosen


def ramp(start, turn, chroma):
    """Seven ordered steps that grow lighter while turning around the wheel, so order is clear in either theme."""
    hues = np.linspace(start, start + turn, RAMP)
    steps, floor = [], 0.0
    for hue, level in zip(hues, np.linspace(.53, .63, RAMP)):
        tries = {to_hex(lch_to_lab(float(l), chroma * strength, float(hue) % 360)) for strength in (1, .88, .76) for l in np.arange(level - .014, level + .014, .002)}
        options = [c for c in tries if readable(c) and hex_to_oklab(c)[0] > floor + .004]
        if not options:
            raise ValueError(f"No readable scale step near hue {hue:.0f}")
        color = min(options, key=lambda c: (abs(hex_to_oklab(c)[0] - level), c))
        steps.append(color)
        floor = hex_to_oklab(color)[0]
    return steps


def build_one(name, section, chroma, hues, turn):
    cats, steps = categories(hues, chroma), ramp(hues[0], turn, chroma)
    return {"name": name, "group": GROUP, "section": section, "sameInBothModes": True, "background": DARK, "lightBackground": LIGHT,
            "colors": cats[:MAIN], "lightColors": cats[:MAIN], "categories": cats, "lightCategories": cats, "ramp": steps, "lightRamp": steps}


def key_for(name):
    return "midtone-" + name.lower().replace(" ", "-")


def build():
    return {key_for(spec[0]): build_one(*spec) for spec in SPECS}


def merge(target):
    text = Path(target).read_text(encoding="utf-8")
    palettes = json.loads(text[text.index("{"):text.rindex("}") + 1])
    first = {k: v for k, v in palettes.items() if v["group"] in ("harmony", "tonal")}
    rest = {k: v for k, v in palettes.items() if v["group"] not in ("harmony", "tonal", GROUP)}
    Path(target).write_text("window.JUDY_PALETTES=" + json.dumps({**first, **build(), **rest}, indent=1, ensure_ascii=False) + ";\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    merge(Path(__file__).resolve().parents[1] / "ui" / "palettes.js")
