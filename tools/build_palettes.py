"""Generates ui/palettes.js. Run after changing a palette below:  python tools/build_palettes.py

Every palette holds two sets, each tuned separately for dark and light workspaces:
  categories  20 colors for unordered labels, most distinct first, every one different
  ramp        7 stops for ordered levels, weakest to strongest
Colors are chosen in OKLCH with a capped chroma, so nothing reads as neon. tests/test_palettes.py
checks the result.
"""
import json
import math
from pathlib import Path

import numpy as np

CATEGORY_COUNT, RAMP_STOPS = 20, 7
DARK_BAND, LIGHT_BAND = (0.69, 0.90), (0.44, 0.65)
CHROMA_CAP = 0.115

# Machado, Oliveira & Fernandes 2009, severity 1.0, linear RGB.
PROTAN = np.array([[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]])
DEUTAN = np.array([[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]])
RGB_LMS = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
LMS_LAB = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])


def to_linear(srgb):
    srgb = np.asarray(srgb, float)
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def from_linear(linear):
    linear = np.clip(linear, 0, 1)
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)


def linear_to_oklab(linear):
    return np.cbrt(np.asarray(linear) @ RGB_LMS.T) @ LMS_LAB.T


def oklab_to_linear(lab):
    return (np.asarray(lab) @ np.linalg.inv(LMS_LAB).T) ** 3 @ np.linalg.inv(RGB_LMS).T


def hex_to_linear(value):
    return to_linear([int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def hex_to_oklab(value):
    return linear_to_oklab(hex_to_linear(value))


def lch_to_lab(l, c, h):
    return np.stack([l, c * np.cos(np.radians(h)), c * np.sin(np.radians(h))], -1)


def lab_to_lch(lab):
    return float(lab[0]), float(math.hypot(lab[1], lab[2])), math.degrees(math.atan2(lab[2], lab[1])) % 360


def in_gamut(linear):
    return np.all((linear >= -1e-4) & (linear <= 1 + 1e-4), axis=-1)


def to_hex(lab):
    return "#" + "".join(f"{round(float(v) * 255):02X}" for v in from_linear(oklab_to_linear(lab)))


def luminance(value):
    return float(hex_to_linear(value) @ np.array([0.2126, 0.7152, 0.0722]))


def contrast(a, b):
    high, low = sorted((luminance(a), luminance(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def perceived(linear):
    """Each color as seen with typical, protan and deutan vision."""
    return linear_to_oklab(linear), linear_to_oklab(np.clip(linear @ PROTAN.T, 0, 1)), linear_to_oklab(np.clip(linear @ DEUTAN.T, 0, 1))


def separation(views, chosen):
    """Smallest distance to the chosen colors, counting color-blind views more heavily."""
    normal, protan, deutan = views
    n = np.linalg.norm(normal[:, None] - normal[chosen][None], axis=-1).min(1)
    p = np.linalg.norm(protan[:, None] - protan[chosen][None], axis=-1).min(1)
    d = np.linalg.norm(deutan[:, None] - deutan[chosen][None], axis=-1).min(1)
    return np.minimum(n, np.minimum(p, d) * 1.6)


def hue_gap(a, b):
    return np.abs((np.asarray(a) - b + 180) % 360 - 180)


def categories(seeds, band, chroma, arc, surface):
    """Seeds first, then whichever allowed color is furthest from everything chosen so far."""
    ls, cs, hs = np.meshgrid(np.linspace(*band, 9), np.linspace(*chroma, 4), np.arange(0, 360, 5), indexing="ij")
    lab = lch_to_lab(ls.ravel(), cs.ravel(), hs.ravel())
    linear = oklab_to_linear(lab)
    keep = in_gamut(linear)
    lab, linear, hues = lab[keep], np.clip(linear[keep], 0, 1), hs.ravel()[keep]
    hexes = [to_hex(x) for x in lab]
    allowed = np.array([contrast(x, surface) >= 3 for x in hexes])
    lab, linear, hues, hexes = lab[allowed], linear[allowed], hues[allowed], [x for x, ok in zip(hexes, allowed) if ok]
    views = perceived(linear)
    chosen = []
    for seed in seeds:
        l, c, h = lab_to_lch(hex_to_oklab(seed))
        target = lch_to_lab(np.clip(l, *band), np.clip(c, *chroma), h)
        index = int(np.linalg.norm(lab - target, axis=1).argmin())
        if not chosen or separation(views, chosen)[index] >= 0.095:
            chosen.append(index)
    while len(chosen) < CATEGORY_COUNT:
        pull = 0.42 if len(chosen) < 8 else 0.08   # early colors stay near the palette's own hues
        score = separation(views, chosen) * (1 - pull * hue_gap(hues, arc) / 180)
        chosen.append(int(score.argmax()))
    return [hexes[i] for i in chosen]


def ramp(hues, lightness, chroma):
    """Evenly stepped lightness along a hue path: weakest level first."""
    path = np.unwrap(np.radians(hues))
    t = np.linspace(0, 1, RAMP_STOPS)
    h = np.degrees(np.interp(t, np.linspace(0, 1, len(path)), path))
    l = np.linspace(*lightness, RAMP_STOPS)
    c = np.interp(t, [0, .55, 1], [chroma[0], chroma[1], chroma[0] + (chroma[1] - chroma[0]) * .7])
    out = []
    for values in zip(l, c, h):
        l_, c_, h_ = values
        while not in_gamut(oklab_to_linear(lch_to_lab(l_, c_, h_))):
            c_ -= .004
        out.append(to_hex(lch_to_lab(l_, c_, h_)))
    return out


def surface(h, l, c):
    return to_hex(lch_to_lab(l, c, h))


HARMONY, TONAL = "harmony", "tonal"
# key: name, group, seeds, category chroma, hue path of the ordered ramp, ramp chroma, backgrounds
SPECS = {
    "aurora": ("Aurora", HARMONY, ["#8CE5CA", "#85C9EF", "#A9A4F5", "#D9A5DE", "#F1B19F"], (.075, .115), [165, 225, 285, 335], (.07, .105), "#191d26", "#FAFBF7"),
    "lagoon": ("Lagoon", HARMONY, ["#79DAB9", "#568DCB", "#C1F3CF", "#8A84D8", "#42BFC1"], (.075, .115), [285, 240, 195, 150], (.07, .105), "#162226", "#FAFBF7"),
    "ember": ("Ember", HARMONY, ["#F3BE83", "#D86C8B", "#9E79B9", "#ED937B", "#F5D9A5"], (.08, .125), [310, 355, 35, 80], (.08, .11), "#251D24", "#FBFAF6"),
    "orchid": ("Orchid", HARMONY, None, (.075, .12), [275, 310, 345, 15], (.07, .11), "#211D2B", "#FAFBF7"),
    "citrus": ("Citrus", HARMONY, None, (.08, .12), [160, 130, 105, 80], (.07, .11), "#20231E", "#FAFBF7"),
    "ocean": ("Ocean", HARMONY, None, (.07, .11), [265, 240, 215, 190], (.07, .1), "#18202D", "#FAFBF7"),
    "clay": ("Clay", HARMONY, None, (.06, .1), [20, 45, 70, 95], (.055, .09), "#241F21", "#FAFBF7"),
    "mono": ("Graphite", HARMONY, None, (.05, .085), [255, 255], (.006, .014), "#1C2027", "#FAFBF7"),
    "dusk": ("Dusk", HARMONY, ["#B7A6E8", "#E7A9B6", "#F0C69A", "#8FB9DE", "#A7D6B8"], (.075, .115), [260, 305, 350, 50], (.07, .11), "#1C1B29", "#FBF9F8"),
    "verdigris": ("Verdigris", HARMONY, ["#86D3BE", "#D8BF85", "#8DBBD0", "#C9A08F", "#B0CF94"], (.065, .105), [215, 175, 130, 90], (.06, .095), "#16211F", "#F9FAF5"),
    "moss": ("Moss", TONAL, ["#A5D39B", "#7FC9A6", "#D2CF8D", "#8FBFC2", "#C7B593"], (.06, .105), [145, 145], (.05, .1), "#191F18", "#F9FAF4"),
    "harbor": ("Harbor", TONAL, ["#8DB9E4", "#86CFD4", "#A9A9E6", "#9CC6B6", "#C4B5D6"], (.06, .105), [245, 245], (.05, .095), "#151C27", "#F8FAFB"),
    "iris": ("Iris", TONAL, ["#ABA5EA", "#CFA3DF", "#8FB5E5", "#E2A9C4", "#9CCBD0"], (.07, .11), [285, 285], (.06, .105), "#1B1928", "#FAF9FC"),
    "plum": ("Plum", TONAL, ["#DCA2C8", "#B9A3E2", "#EBA9A5", "#A2B3E0", "#D9BC96"], (.07, .11), [340, 340], (.06, .1), "#241A23", "#FCF9FA"),
    "terracotta": ("Terracotta", TONAL, ["#E8A98D", "#DDBF86", "#D69AA6", "#A8BE93", "#9DB4CC"], (.07, .11), [42, 42], (.06, .1), "#251C18", "#FCF9F5"),
    "saffron": ("Saffron", TONAL, ["#E5C27C", "#EBA583", "#B6CB85", "#D6A3A8", "#8FBFB4"], (.075, .115), [85, 85], (.06, .105), "#231F15", "#FCFAF1"),
}
# The first swatches these palettes have always had.
ORIGINAL = {
    "orchid": ["#B8B0F3", "#CE91BA", "#E8B4A3", "#A88DDB", "#D9D6FA"],
    "citrus": ["#AFCF85", "#73BEA8", "#E69B75", "#D5BF7A", "#DBEAAF"],
    "ocean": ["#76D0E5", "#7F87C9", "#B0EEF0", "#69A4D8", "#ABACDD"],
    "clay": ["#D8AA91", "#8FB5AC", "#A696B3", "#E4CCA7", "#BF8D91"],
    "mono": ["#C7CEDA", "#778BA3", "#EFF2F7", "#9EAABE", "#566B85"],
}


def build():
    out = {}
    for key, (name, group, seeds, chroma, path, ramp_chroma, dark, light) in SPECS.items():
        seeds = seeds or ORIGINAL[key]
        arc = lab_to_lch(hex_to_oklab(seeds[0]))[2]
        chroma = (.06, .105) if key == "mono" else (.07, CHROMA_CAP)
        dark_set = categories(seeds, DARK_BAND, chroma, arc, dark)
        light_set = categories(seeds, LIGHT_BAND, chroma, arc, light)
        out[key] = {
            "name": name, "group": group,
            "background": dark, "lightBackground": light,
            "colors": dark_set[:5], "lightColors": light_set[:5],
            "categories": dark_set, "lightCategories": light_set,
            "ramp": ramp(path, (.50, .90), ramp_chroma), "lightRamp": ramp(path, (.84, .36), ramp_chroma),
        }
    return out


if __name__ == "__main__":
    target = Path(__file__).resolve().parents[1] / "ui" / "palettes.js"
    target.write_text("window.JUDY_PALETTES=" + json.dumps(build(), indent=1) + ";\n", encoding="utf-8", newline="\n")
    from build_midtone_palettes import merge as add_midtone
    from build_pastel_palettes import merge as add_pastel
    add_pastel(target)
    add_midtone(target)
    from build_judy_palettes import merge as add_judy
    add_judy(target)
    print("wrote", target)
