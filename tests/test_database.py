"""Cross-referencing results across rubrics, versions and models, agreement statistics and exports."""
import copy
import csv
import hashlib
import io
import json
import time
import zipfile

import pytest
from openpyxl import load_workbook

from studio import database
from studio.core import DEFAULT_CONFIG, Studio
from studio.documents import assemble
from studio.models import ItemScoring, result_from_probabilities

LINES = ["The storm broke over the harbor.", "A quiet morning followed.", "The crew argued about the plan.", "Nothing moved on the quay.", "=SUM(A1:A9) hit the deck."]
LEVELS = [{"label": "Low", "description": "Calm"}, {"label": "Mid", "description": "Uneasy"}, {"label": "High", "description": "Tense"}]


class Engine(ItemScoring):
    """Each 'model' prefers a fixed level per line, so results are known in advance."""
    device, limit = "test", 10_000
    plans = {"knowline": [2, 0, 1, 0, 2], "gliclass": [2, 0, 2, 0, 1], "nli": [0, 1, 2, 0, 1]}

    def load(self, key, preference="auto", parameters=None):
        self.loaded = key

    def _prepare_item(self, item, config):
        return {"count": 1, "line": LINES.index(item["text"])}, config

    def predict(self, prepared, config):
        n = len(config["options"])
        winner = self.plans[self.loaded][prepared["line"]] % n
        return {**result_from_probabilities([.8 if i == winner else .2 / (n - 1) for i in range(n)], config["mode"]), "tokens": 1, "fidelity": "exact"}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    for key in Engine.plans:
        (tmp_path / "models" / key).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / key / "ready.json").write_text("{}")
    yield s
    s.close()


def document(studio, name="story.txt", lines=LINES):
    return studio.save_document(assemble(name, [{"text": line, "page": None} for line in lines]))


def run(studio, doc, model="knowline", name="Tension", question="How tense?", options=LEVELS, mode="ordinal"):
    config = {**copy.deepcopy(DEFAULT_CONFIG), "model": model, "name": name, "instructions": question, "options": copy.deepcopy(options), "mode": mode}
    job = studio.call("start", {"document_id": doc["id"], "config": config})
    for _ in range(400):
        if studio.call("job", {"id": job["id"]})["status"] == "complete":
            return studio.call("job", {"id": job["id"]})
        time.sleep(.01)
    raise AssertionError("run did not finish")


def test_runs_are_listed_with_their_rubric_model_and_source(studio):
    doc = document(studio)
    job = run(studio, doc)
    entry = studio.call("db_runs")["runs"][0]
    assert entry["id"] == job["id"] and entry["rubric"] == "Tension" and entry["version"] == 1 and entry["fingerprint"] == job["config"]["rubric_fingerprint"]
    assert entry["model"] == "knowline" and entry["source"] == "story.txt" and entry["done"] == entry["total"] == 5


def test_one_item_is_one_row_across_models(studio):
    doc = document(studio)
    a, b = run(studio, doc, "knowline"), run(studio, doc, "gliclass")
    out = studio.call("db_compare", {"runs": [a["id"], b["id"]]})
    assert out["total"] == 5 and all(set(r["cells"]) == {a["id"], b["id"]} for r in out["rows"])
    assert [r["agree"] for r in out["rows"]] == [True, True, False, True, False]
    assert out["rows"][2]["cells"][a["id"]]["label"] == "Mid" and out["rows"][2]["cells"][b["id"]]["label"] == "High"
    assert out["statistics"]["agree"] == 3 and out["statistics"]["disagree"] == 2


def test_the_same_text_lines_up_across_different_sources(studio):
    first, second = document(studio, "a.txt"), document(studio, "b.txt", list(reversed(LINES)))
    a, b = run(studio, first), run(studio, second)
    out = studio.call("db_compare", {"runs": [a["id"], b["id"]]})
    assert out["total"] == 5 and out["statistics"]["all_runs"] == 5


def test_repeated_text_stays_separate_inside_a_source():
    seen = {}
    assert database.item_id({"text": "Same line."}, seen) != database.item_id({"text": "Same   line."}, seen)
    other = {}
    assert database.item_id({"text": "Same line."}, other).endswith(":1")


def test_images_and_audio_line_up_by_file_and_time():
    assert database.item_id({"image": "x/1.jpg", "text": "a"}, {}) == database.item_id({"image": "x/1.jpg", "text": "b"}, {})
    clip = {"audio": "x/0.wav", "clip_start": 0, "clip_end": 10}
    assert database.item_id(clip, {}) != database.item_id({**clip, "clip_start": 10, "clip_end": 20}, {})


def test_different_rubrics_compare_scores_but_not_labels(studio):
    doc = document(studio)
    other = [{"label": "None", "description": ""}, {"label": "Some", "description": ""}, {"label": "Plenty", "description": ""}]
    a, b = run(studio, doc), run(studio, doc, name="Urgency", question="How urgent?", options=other)
    out = studio.call("db_compare", {"runs": [a["id"], b["id"]]})
    pair = out["statistics"]["pairs"][0]
    assert pair["comparable"] is False and "agreement" not in pair and pair["correlation"] == pytest.approx(1)
    assert all(r["agree"] is None for r in out["rows"])


def test_rubric_versions_are_separate_columns(studio):
    doc = document(studio)
    a = run(studio, doc)
    b = run(studio, doc, question="How tense is this passage?")
    assert a["config"]["rubric_id"] != b["config"]["rubric_id"] or a["config"]["rubric_version"] != b["config"]["rubric_version"]
    out = studio.call("db_compare", {"runs": [a["id"], b["id"]]})
    assert out["columns"][0]["fingerprint"] != out["columns"][1]["fingerprint"] and out["statistics"]["pairs"][0]["agreement"] == 1


def test_agreement_statistics_match_worked_examples():
    a, b = ["x", "x", "y", "y"], ["x", "x", "y", "x"]
    assert database.kappa(a, b) == pytest.approx(.5)
    assert database.kappa(a, a) == 1
    assert database.kappa(["l", "m", "h"], ["l", "m", "h"], ["l", "m", "h"]) == pytest.approx(1)
    near, far = database.kappa(["l", "m", "h", "h"], ["l", "m", "h", "m"], ["l", "m", "h"]), database.kappa(["l", "m", "h", "h"], ["l", "m", "h", "l"], ["l", "m", "h"])
    assert near > far                                                        # a near miss counts for more on an ordered scale


def test_pair_statistics_on_real_runs(studio):
    doc = document(studio)
    a, b = run(studio, doc, "knowline"), run(studio, doc, "gliclass")
    pair = studio.call("db_compare", {"runs": [a["id"], b["id"]]})["statistics"]["pairs"][0]
    assert pair["shared"] == 5 and pair["agreement"] == pytest.approx(.6) and -1 <= pair["kappa"] <= 1 and pair["weighted_kappa"] >= pair["kappa"] - 1e-9
    assert pair["score_difference"] > 0 and -1 <= pair["correlation"] <= 1


def test_series_follow_the_base_run_item_by_item(studio):
    first, second = document(studio), document(studio, "b.txt", list(reversed(LINES[1:])))
    a, b = run(studio, first, "knowline"), run(studio, second, "gliclass")
    out = studio.call("db_series", {"base": a["id"], "runs": [b["id"], a["id"]]})
    assert [c["id"] for c in out["columns"]] == [a["id"], b["id"]] and out["items"] == [0, 1, 2, 3, 4]
    assert [c["index"] for c in out["series"][a["id"]]] == [r["label_index"] for r in a["results"]]
    assert out["series"][b["id"]][0] is None and out["series"][b["id"]].count(None) == 1
    match = next(r for r in b["results"] if b["chunks"][r["index"]]["text"] == LINES[1])
    assert out["series"][b["id"]][1]["probabilities"] == pytest.approx(match["probabilities"])

def test_crosstab_counts_every_shared_item(studio):
    doc = document(studio)
    a, b = run(studio, doc, "knowline"), run(studio, doc, "gliclass")
    table = studio.call("db_crosstab", {"runs": [a["id"], b["id"]], "a": a["id"], "b": b["id"]})
    assert table["rows"] == ["Low", "Mid", "High"] and sum(map(sum, table["table"])) == 5 and table["table"][0][0] == 2 and table["table"][1][2] == 1


def test_filters_search_sort_and_paging(studio):
    doc = document(studio)
    a, b = run(studio, doc, "knowline"), run(studio, doc, "gliclass")
    ids = [a["id"], b["id"]]
    assert studio.call("db_compare", {"runs": ids, "show": "disagree"})["total"] == 2
    assert studio.call("db_compare", {"runs": ids, "show": "agree"})["total"] == 3
    assert studio.call("db_compare", {"runs": ids, "search": "crew"})["total"] == 1
    assert studio.call("db_compare", {"runs": ids, "sort": "difference"})["rows"][0]["agree"] is False
    page = studio.call("db_compare", {"runs": ids, "offset": 4, "limit": 2})
    assert page["total"] == 5 and len(page["rows"]) == 1


def test_your_labels_appear_and_are_measured_against_each_model(studio):
    doc = document(studio)
    a = run(studio, doc, "knowline")
    start = doc["text"].index(LINES[2])
    studio.call("label_item", {"document_id": doc["id"], "start": start, "end": start + len(LINES[2]), "label": "High", "config": a["config"]})
    out = studio.call("db_compare", {"runs": [a["id"]], "show": "wrong"})
    assert out["total"] == 1 and out["rows"][0]["cells"][a["id"]]["human"] == "High"
    assert out["statistics"]["runs"][a["id"]]["labelled"] == 1 and out["statistics"]["runs"][a["id"]]["matches"] == 0


def test_bad_requests_are_refused(studio):
    with pytest.raises(ValueError, match="Choose 1 to 8"):
        studio.call("db_compare", {"runs": []})
    with pytest.raises(ValueError, match="no longer"):
        studio.call("db_compare", {"runs": ["missing"]})


def compared(studio):
    doc = document(studio)
    return [run(studio, doc, "knowline")["id"], run(studio, doc, "gliclass")["id"]]


def read_csv(raw):
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def test_long_csv_has_one_row_per_item_and_run_with_provenance(studio):
    ids = compared(studio)
    raw, ext = studio.database_export({"runs": ids, "format": "csv-long"})
    rows = read_csv(raw)
    assert ext == "csv" and len(rows) == 10 and {r["model_id"] for r in rows} and rows[0]["rubric"] == "Tension" and rows[0]["rubric_version"] == "1" and rows[0]["rubric_fingerprint"]
    assert json.loads(rows[0]["probabilities_json"])["High"] == pytest.approx(.8)
    assert not any(r["text"].startswith("=") for r in rows) and any(r["text"].startswith("'=") for r in rows)


def test_wide_csv_puts_runs_side_by_side(studio):
    rows = read_csv(studio.database_export({"runs": compared(studio), "format": "csv-wide"})[0])
    assert len(rows) == 5 and "R1 Tension v1 | KnowLine 4B: label" in rows[0] and "R2 Tension v1 | GLiClass Edge: P(High)" in rows[0]


def test_exports_honor_the_current_filter(studio):
    rows = read_csv(studio.database_export({"runs": compared(studio), "format": "csv-wide", "show": "disagree"})[0])
    assert len(rows) == 2


def test_excel_workbook_has_all_sheets(studio):
    raw, ext = studio.database_export({"runs": compared(studio), "format": "xlsx"})
    book = load_workbook(io.BytesIO(raw))
    assert ext == "xlsx" and book.sheetnames == ["Results", "Long format", "Runs", "Agreement"] and book["Results"].max_row == 6 and book["Long format"].max_row == 11


def test_json_export_is_complete(studio):
    data = json.loads(studio.database_export({"runs": compared(studio), "format": "json"})[0])
    assert data["schema"] == "judy.results/v1" and len(data["items"]) == 5 and len(data["runs"]) == 2 and data["statistics"]["pairs"][0]["shared"] == 5


def test_research_bundle_can_be_checked_and_understood_without_judy(studio):
    ids = compared(studio)
    raw, ext = studio.database_export({"runs": ids, "format": "bundle"})
    archive = zipfile.ZipFile(io.BytesIO(raw))
    names = set(archive.namelist())
    assert ext == "zip" and {"README.md", "manifest.json", "datapackage.json", "data/results_long.csv", "data/results_wide.csv", "metadata/runs.csv", "metadata/agreement.csv", "metadata/rubrics/R1.json", "metadata/prompts/R2.txt"} <= names
    manifest = json.loads(archive.read("manifest.json"))
    assert all(hashlib.sha256(archive.read(path)).hexdigest() == digest for path, digest in manifest["files"].items()) and set(manifest["files"]) == names - {"manifest.json"}
    rubric = json.loads(archive.read("metadata/rubrics/R1.json"))
    assert rubric["question"] == "How tense?" and rubric["labels"][2]["description"] == "Tense" and rubric["version"] == 1
    runs = read_csv(archive.read("metadata/runs.csv"))
    assert [r["run"] for r in runs] == ["R1", "R2"] and runs[0]["question"] == "How tense?" and runs[1]["model_key"] == "gliclass"
    assert "How tense?" in archive.read("metadata/prompts/R2.txt").decode() or archive.read("metadata/prompts/R2.txt") == b""
    assert {r["name"] for r in json.loads(archive.read("datapackage.json"))["resources"]} == {"results_long", "results_wide", "runs", "agreement"}


def test_credentials_are_never_written_to_exports():
    cleaned = database.scrub({"call": {"api_key": "abc", "model": "m", "nested": [{"Authorization": "Bearer x", "keep": 1}]}})
    assert cleaned == {"call": {"model": "m", "nested": [{"keep": 1}]}}


def test_parquet_reads_back_with_every_result(studio):
    pd = pytest.importorskip("pandas")
    pytest.importorskip("pyarrow")
    raw, ext = studio.database_export({"runs": compared(studio), "format": "parquet"})
    table = pd.read_parquet(io.BytesIO(raw))
    assert ext == "parquet" and raw[:4] == b"PAR1" and len(table) == 10 and set(table["model"]) == {"KnowLine 4B", "GLiClass Edge"}
    assert table["certainty"].dtype.kind == "f" and table["rubric_version"].eq(1).all() and json.loads(table["probabilities_json"][0])["High"] == pytest.approx(.8)
    assert studio.call("db_runs")["parquet"] is True


def test_parquet_reports_when_it_cannot_be_written(studio, monkeypatch):
    monkeypatch.setattr(database, "parquet_available", lambda: False)
    with pytest.raises(ValueError, match="Parquet"):
        studio.database_export({"runs": compared(studio), "format": "parquet"})
    assert studio.call("db_runs")["parquet"] is False
