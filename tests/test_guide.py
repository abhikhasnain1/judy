"""The built-in help must stay complete, internally linked, and true to what Judy does."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from studio import audio, core, database
from studio.catalog import CATALOG

ROOT = Path(__file__).resolve().parents[1]
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="Node.js is needed to read the guide")


@pytest.fixture(scope="module")
def guide():
    script = "global.window={};require(process.argv[1]);process.stdout.write(JSON.stringify(window.JUDY_GUIDE))"
    return json.loads(subprocess.run(["node", "-e", script, str(ROOT / "ui" / "guide-content.js")], capture_output=True, text=True, encoding="utf-8", check=True).stdout)


@pytest.fixture(scope="module")
def text(guide):
    return "\n".join(a["body"] for a in guide["articles"])


def card_types():
    charts = (ROOT / "ui" / "charts.js").read_text(encoding="utf-8")
    types = set(re.findall(r"(\w+):\{name:'", charts[charts.index("const TYPES="):charts.index("const compareStore")]))
    sources = (ROOT / "ui" / "sources.js").read_text(encoding="utf-8")
    return types | {"context"} | set(re.findall(r"(\w+): \['[^']+', '", sources[sources.index("const CARD_INFO"):sources.index("const WORKSPACE_TEMPLATES")]))


def test_every_card_is_explained(guide):
    assert card_types() - set(guide["cards"]) == set()
    for name, card in guide["cards"].items():
        assert card["what"] and len(card["read"]) >= 1 and len(card["look"]) >= 1, name


def test_every_article_is_in_a_known_group_with_a_unique_id(guide):
    ids = [a["id"] for a in guide["articles"]]
    assert len(ids) == len(set(ids)) and {a["group"] for a in guide["articles"]} <= set(guide["groups"])


def test_wiki_links_lead_somewhere(guide, text):
    ids = {a["id"] for a in guide["articles"]} | {"card-" + t for t in guide["cards"]}
    assert set(re.findall(r"\[\[([\w-]+)\|", text)) <= ids


def test_every_wiki_picture_exists_in_both_themes(text):
    pictures = set(re.findall(r"^!\[[^\]]*\]\(([\w-]+)\)$", text, re.M))
    assert pictures, "the wiki should show the product"
    missing = [f"{name}-{theme}.webp" for name in sorted(pictures) for theme in ("dark", "light") if not (ROOT / "ui" / "wiki" / f"{name}-{theme}.webp").exists()]
    assert not missing


def test_wiki_action_buttons_are_real_commands(text):
    commands = set(re.findall(r"go\('([\w-]+)'", (ROOT / "ui" / "guide.js").read_text(encoding="utf-8")))
    assert set(re.findall(r"\{\{([\w-]+)\|", text)) <= commands


def test_tables_have_even_columns(guide):
    for article in guide["articles"]:
        widths = None
        for line in article["body"].split("\n") + [""]:
            line = line.strip()
            if line.startswith("|"):
                count = line.count("|")
                assert widths in (None, count), (article["id"], line)
                widths = count
            else:
                widths = None


@pytest.mark.parametrize("claim,value", [
    ("up to 8 examples", core.EXAMPLES_MAX == 8), ("600 characters", core.EXAMPLE_TEXT == 600), ("up to 30 of", core.LABELS_CHECKED == 30),
    ("| Items in one trial | 50 |", core.TRIAL_MAX == 50), ("| Engines in one comparison | 6 |", core.COMPARE_MAX == 6),
    ("| Runs compared in the Database | 8 |", database.MAX_RUNS == 8), ("| Audio files in one import | 500 |", audio.MAX_FILES == 500),
    ("| Audio clips in one import | 5,000 |", audio.MAX_CLIPS == 5000), ("| Length of one audio file | 6 hours |", audio.MAX_SECONDS == 6 * 3600),
])
def test_numbers_match_the_code(text, claim, value):
    assert claim in text and value


def test_every_built_in_model_is_listed(text):
    for model in CATALOG.values():
        if model["adapter"] != "docling":
            assert model["name"].split(" (")[0] in text or model["name"].split()[0] in text, model["name"]


def test_import_formats_match_the_code(text):
    for name in ("WAV", "MP3", "M4A", "AAC", "FLAC", "OGG", "Opus", "WMA", "AIFF"):
        assert name in text
    assert {".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".wma", ".aiff"} <= audio.AUDIO_EXTENSIONS


def test_every_card_has_two_worked_examples_with_pictures(guide):
    for kind in card_types():
        examples = guide["cards"][kind].get("examples", [])
        assert len(examples) >= 2, f"{kind} needs two examples"
        for e in examples:
            assert e["title"] and e["question"] and len(e["why"]) > 60, (kind, e["title"])
            for theme in ("dark", "light"):
                assert (ROOT / "ui" / "wiki" / f"{e['picture']}-{theme}.webp").exists(), (kind, e["picture"], theme)
    pictures = [e["picture"] for c in guide["cards"].values() for e in c.get("examples", [])]
    assert len(pictures) == len(set(pictures)), "each example has its own picture"


FEATURE_GROUPS = {"Your material", "Rubrics and labels", "Judging", "Reading results", "Finding and checking"}
# Every control that opens a tool, mapped to the article that teaches it with worked examples.
TOOL_ARTICLES = {
    "importBtn": "importing", "viewFilesBtn": "files", "modelBtn": "models", "inspectChunksBtn": "chunks",
    "trialBtn": "trials", "compareBtn": "comparing-engines", "askBtn": "questions", "batchBtn": "batch",
    "historyBtn": "judging", "layoutMenuBtn": "workspace", "itemsBtn": "items-table", "databaseBtn": "database",
    "paletteBtn": "palettes", "exportSettingsBtn": "exports", "exportGridBtn": "exports", "searchBtn": "search",
    "objectBtn": "objects", "mentionBtn": "mentions", "claimBtn": "claims", "mapBtn": "map", "smartBtn": "smart-labelling",
    "scoreBtn": "scorecard", "testBtn": "rubric-testing", "commandsBtn": "shortcuts", "findModelsBtn": "finding-models",
}


def test_every_feature_has_two_worked_examples_with_pictures(guide):
    articles = {a["id"]: a for a in guide["articles"]}
    html = (ROOT / "ui" / "index.html").read_text(encoding="utf-8")
    for control, article in TOOL_ARTICLES.items():
        assert f'id="{control}"' in html, control
        assert article in articles, article
    must = {a["id"] for a in guide["articles"] if a["group"] in FEATURE_GROUPS} - {"reading-numbers"}
    for aid in must | set(TOOL_ARTICLES.values()):
        examples = articles[aid].get("examples", [])
        assert len(examples) >= 2, f"{aid} needs two worked examples"
        for e in examples:
            assert e["title"] and e["task"] and len(e["why"]) > 60, (aid, e["title"])
            for theme in ("dark", "light"):
                assert (ROOT / "ui" / "wiki" / f"{e['picture']}-{theme}.webp").exists(), (aid, e["picture"], theme)
    pictures = [e["picture"] for a in guide["articles"] for e in a.get("examples", [])]
    assert len(pictures) == len(set(pictures)), "each feature example needs its own picture"
