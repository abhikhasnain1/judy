"""Adds the pastel collection to ui/palettes.js. Run after changing tools/pastel_sources.json:  python tools/build_pastel_palettes.py

Every palette starts with the exact colors of its source and uses the same colors in dark and light mode. Palettes with fewer
than 20 colors are filled out with blends and shades of their own colors, so every category can still have its own color.
"""
from __future__ import annotations

import json
from itertools import combinations
from pathlib import Path

import numpy as np

try:
    from tools.build_palettes import DEUTAN, PROTAN, contrast, hex_to_linear, hex_to_oklab, lab_to_lch, lch_to_lab, linear_to_oklab, to_hex
except ModuleNotFoundError:
    from build_palettes import DEUTAN, PROTAN, contrast, hex_to_linear, hex_to_oklab, lab_to_lch, lch_to_lab, linear_to_oklab, to_hex

HERE = Path(__file__).resolve().parent
GROUP = "pastel"
DARK, LIGHT = "#191d26", "#FAFBF7"
CATEGORIES, MAIN, RAMP = 20, 5, 7
FILL_GAP = 4.5
CHROMA_LIMIT = 0.17


def gap(a, b, matrix=None):
    a, b = hex_to_linear(a), hex_to_linear(b)
    if matrix is not None:
        a, b = np.clip(a @ matrix.T, 0, 1), np.clip(b @ matrix.T, 0, 1)
    return float(np.linalg.norm(linear_to_oklab(a) - linear_to_oklab(b))) * 100


def clearest(a, b):
    """How far apart two colors stay for the viewer who finds them hardest to separate."""
    return min(gap(a, b), gap(a, b, PROTAN), gap(a, b, DEUTAN))


def visibility(color):
    return min(contrast(color, DARK), contrast(color, LIGHT))


def order(colors):
    """The most visible color leads, and each next color is as easy as possible to tell from the one before it."""
    rest = list(colors)
    out = [max(rest, key=visibility)]
    rest.remove(out[0])
    while rest:
        out.append(max(rest, key=lambda c: clearest(c, out[-1])))
        rest.remove(out[-1])
    return out


def blends(colors):
    labs = [hex_to_oklab(c) for c in colors]
    found = [to_hex(a + (b - a) * t) for a, b in combinations(labs, 2) for t in (.3, .5, .7)]
    for lab in labs:
        l, c, h = lab_to_lch(lab)
        found += [to_hex(lch_to_lab(float(np.clip(l + step, .3, .92)), min(c * strength, CHROMA_LIMIT), h + turn))
                  for step in (-.32, -.26, -.2, -.14, -.08, 0, .08, .14) for strength in (1, 1.4, 1.8) for turn in (0, -.3, .3, -.6, .6)]
    return list(dict.fromkeys(found))


def allowed(color):
    return contrast(color, DARK) >= 2 and contrast(color, LIGHT) >= 1.3 and lab_to_lch(hex_to_oklab(color))[1] <= CHROMA_LIMIT


def categories(colors):
    chosen = order(colors)[:CATEGORIES]
    pool = [c for c in blends(colors) if allowed(c) and c not in chosen]
    while len(chosen) < CATEGORIES:
        best = max(pool, key=lambda c: (min(gap(c, o) for o in chosen), clearest(c, chosen[-1])))
        if min(gap(best, o) for o in chosen) < FILL_GAP:
            raise ValueError(f"Not enough distinct colors can be made from {colors}")
        chosen.append(best)
        pool.remove(best)
    return chosen


def ramp(colors):
    """Seven steady steps from the source's darkest color to its lightest."""
    labs = sorted((hex_to_oklab(c) for c in colors), key=lambda lab: lab[0])
    anchors = [labs[0]]
    for lab in labs[1:]:
        if lab[0] > anchors[-1][0] + .004:
            anchors.append(lab)
    levels = np.array([a[0] for a in anchors])
    return [to_hex(np.array([float(np.interp(l, levels, [a[k] for a in anchors])) for k in range(3)])) for l in np.linspace(levels[0], levels[-1], RAMP)]


def build_one(entry):
    cats, steps = categories(entry["colors"]), ramp(entry["colors"])
    return {"name": entry["name"], "group": GROUP, "section": entry["section"], "source": entry["url"], "sameInBothModes": True, "sourceColors": len(entry["colors"]), "background": DARK, "lightBackground": LIGHT,
            "colors": cats[:MAIN], "lightColors": cats[:MAIN], "categories": cats, "lightCategories": cats, "ramp": steps, "lightRamp": steps}


def build():
    return {entry["id"]: build_one(entry) for entry in json.loads((HERE / "pastel_sources.json").read_text(encoding="utf-8"))}


def merge(target):
    text = Path(target).read_text(encoding="utf-8")
    palettes = {k: v for k, v in json.loads(text[text.index("{"):text.rindex("}") + 1]).items() if v["group"] != GROUP}
    Path(target).write_text("window.JUDY_PALETTES=" + json.dumps({**palettes, **build()}, indent=1, ensure_ascii=False) + ";\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    merge(HERE.parent / "ui" / "palettes.js")
