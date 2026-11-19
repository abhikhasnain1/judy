"""Adds the Judy collection to ui/palettes.js. Run after changing tools/judy_sources.json:  python tools/build_judy_palettes.py

Each palette keeps its five colors exactly and in order, in both dark and light mode. Judy needs 20 category colors, so the
remaining 15 are blends and shades of those five.
"""
from __future__ import annotations

import json
from itertools import combinations
from pathlib import Path

import numpy as np

try:
    from tools.build_palettes import contrast, hex_to_oklab, lab_to_lch, lch_to_lab, to_hex
    from tools.build_pastel_palettes import CATEGORIES, CHROMA_LIMIT, DARK, FILL_GAP, LIGHT, gap, ramp, visibility
except ModuleNotFoundError:
    from build_palettes import contrast, hex_to_oklab, lab_to_lch, lch_to_lab, to_hex
    from build_pastel_palettes import CATEGORIES, CHROMA_LIMIT, DARK, FILL_GAP, LIGHT, gap, ramp, visibility

HERE = Path(__file__).resolve().parent
GROUP = "judy"


def family(colors):
    """Blends of the five colors, plus lighter, deeper and slightly turned versions of each."""
    labs = [hex_to_oklab(c) for c in colors]
    found = [to_hex(a + (b - a) * t) for a, b in combinations(labs, 2) for t in (.25, .5, .75)]
    for lab in labs:
        l, c, h = lab_to_lch(lab)
        found += [to_hex(lch_to_lab(float(np.clip(l + step, .34, .9)), min(c * strength, CHROMA_LIMIT), (h + turn) % 360))
                  for step in (-.3, -.24, -.18, -.12, -.06, 0, .06) for strength in (1, 1.35, 1.7) for turn in (0, -18, 18, -36, 36)]
    return [c for c in dict.fromkeys(found) if contrast(c, DARK) >= 2 and contrast(c, LIGHT) >= 1.3 and lab_to_lch(hex_to_oklab(c))[1] <= CHROMA_LIMIT]


def categories(colors):
    """The five colors first, then the closest relatives that are still easy to tell apart."""
    shades = [lab_to_lch(hex_to_oklab(c)) for c in colors]
    low, high, strongest = min(s[0] for s in shades), max(s[0] for s in shades), max(max(s[1] for s in shades) * 1.2, .06)
    relatives = [c for c in family(colors) if c not in colors]
    five = np.array([hex_to_oklab(c) for c in colors]) * 100
    for widen in (0, .04, .08, .12, .2):
        pool = [c for c in relatives if low - .05 - widen <= hex_to_oklab(c)[0] <= high + .03 + widen and lab_to_lch(hex_to_oklab(c))[1] <= strongest + widen * .4]
        if not pool:
            continue
        labs, chosen = np.array([hex_to_oklab(c) for c in pool]) * 100, list(colors)
        near = np.linalg.norm(labs[:, None] - five[None], axis=2).min(1)
        while len(chosen) < CATEGORIES:
            picked = np.array([hex_to_oklab(c) for c in chosen]) * 100
            room = np.linalg.norm(labs[:, None] - picked[None], axis=2).min(1)
            if room.max() < FILL_GAP:
                break
            chosen.append(pool[int(np.lexsort((near, -np.minimum(room, 7.0)))[0])])
        if len(chosen) == CATEGORIES:
            return chosen
    raise ValueError(f"Not enough distinct colors can be made from {colors}")


def build_one(entry):
    five, cats, steps = entry["colors"], categories(entry["colors"]), ramp(entry["colors"])
    return {"name": entry["name"], "group": GROUP, "section": entry["section"], "sameInBothModes": True, "accent": max(five, key=visibility), "background": DARK, "lightBackground": LIGHT,
            "colors": five, "lightColors": five, "categories": cats, "lightCategories": cats, "ramp": steps, "lightRamp": steps}


def build():
    return {entry["id"]: build_one(entry) for entry in json.loads((HERE / "judy_sources.json").read_text(encoding="utf-8"))}


def merge(target):
    text = Path(target).read_text(encoding="utf-8")
    palettes = json.loads(text[text.index("{"):text.rindex("}") + 1])
    first = {k: v for k, v in palettes.items() if v["group"] in ("harmony", "tonal")}
    rest = {k: v for k, v in palettes.items() if v["group"] not in ("harmony", "tonal", GROUP)}
    Path(target).write_text("window.JUDY_PALETTES=" + json.dumps({**first, **build(), **rest}, indent=1, ensure_ascii=False) + ";\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    merge(HERE.parent / "ui" / "palettes.js")
