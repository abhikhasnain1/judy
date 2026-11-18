"""Multi-tagging: independent probabilities per tag, your tag labels, learned cutoffs and every result surface."""
import copy
import csv
import io
import json
import time

import pytest

from studio import database, tags
from studio.chat import ChatAPIEngine, tag_configs
from studio.core import DEFAULT_CONFIG, Studio, validate_config
from studio.documents import assemble
from studio.endpoint import request_body, tag_probabilities
from studio.exports import csv_data, package
from studio.models import ItemScoring, TAG_ADAPTERS, gliclass_examples, result_from_probabilities, usable_examples
from studio.prompts import preview

OPTIONS = [{"label": "Weather", "description": "storms or snow"}, {"label": "Money", "description": ""}, {"label": "Family", "description": "relatives"}]
LINES = ["Rain fell on the farm.", "The bank called in the debt.", "My sister watched the storm.", "Nothing much happened."]
PLAN = {"knowline": [[.9, .1, .2], [.1, .8, .3], [.7, .2, .6], [.2, .4, .1]], "gliclass": [[.8, .2, .1], [.1, .9, .7], [.6, .1, .2], [.1, .1, .1]]}


class Engine(ItemScoring):
    device, limit = "test", 10_000

    def load(self, key, preference="auto", parameters=None):
        self.loaded = key

    def _prepare_item(self, item, config):
        return {"count": 1, "line": LINES.index(item["text"])}, config

    def predict(self, prepared, config):
        return {**result_from_probabilities(PLAN[self.loaded][prepared["line"]], config["mode"]), "tokens": 1, "fidelity": "exact"}


def tag_config(**extra):
    return {**copy.deepcopy(DEFAULT_CONFIG), "name": "Topics", "mode": "tags", "instructions": "Which topics appear?", "options": copy.deepcopy(OPTIONS), **extra}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    for key in ("knowline", "gliclass", "clap"):
        (tmp_path / "models" / key).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / key / "ready.json").write_text("{}")
    yield s
    s.close()


def run(studio, model="knowline"):
    doc = studio.save_document(assemble("s.txt", [{"text": t, "page": None} for t in LINES]))
    job = studio.call("start", {"document_id": doc["id"], "config": tag_config(model=model)})
    for _ in range(300):
        done = studio.call("job", {"id": job["id"]})
        if done["status"] in ("complete", "error"):
            return done, doc
        time.sleep(.01)
    raise AssertionError("run did not finish")


def label(studio, doc, job, line, names):
    start = doc["text"].index(LINES[line])
    return studio.call("label_item", {"document_id": doc["id"], "start": start, "end": start + len(LINES[line]), "tags": names, "config": job["config"]})


def test_tag_probabilities_stay_independent():
    out = result_from_probabilities([.9, .8, .1], "tags")
    assert out["probabilities"] == [.9, .8, .1] and out["label_index"] == 0 and out["certainty"] == .9 and out["score"] is None
    with pytest.raises(ValueError):
        result_from_probabilities([1.4, .1], "tags")


def test_tags_are_a_valid_rubric_type():
    assert validate_config(tag_config())["mode"] == "tags"


def test_cutoffs_decide_which_tags_apply():
    assert tags.applied([.9, .4, .6], OPTIONS) == [0, 2]
    assert tags.applied([.9, .4, .6], OPTIONS, {"Money": .3, "Weather": .95}) == [1, 2]
    assert tags.tag_text([0, 2], OPTIONS) == "Weather, Family" and tags.tag_text([], OPTIONS) == "No tags"


def test_a_run_saves_raw_probabilities(studio):
    job, _ = run(studio)
    assert job["status"] == "complete" and job["results"][0]["probabilities"] == PLAN["knowline"][0] and job["config"]["rubric_version"] == 1


def test_models_that_cannot_judge_each_tag_are_refused(studio):
    doc = studio.save_document(assemble("s.txt", [{"text": LINES[0], "page": None}]))
    assert "clap" not in TAG_ADAPTERS
    with pytest.raises(ValueError):
        studio.call("start", {"document_id": doc["id"], "config": tag_config(model="clap")})


def test_your_tags_are_saved_in_rubric_order(studio):
    job, doc = run(studio)
    saved = label(studio, doc, job, 0, ["family", "WEATHER"])
    assert saved["tags"] == ["Weather", "Family"] and saved["label"] == "Weather, Family"
    assert label(studio, doc, job, 1, [])["label"] == "No tags"
    with pytest.raises(ValueError, match="tags from this rubric"):
        label(studio, doc, job, 2, ["Not a tag"])
    assert {i["index"]: i["tags"] for i in studio.call("run_labels", {"id": job["id"]})["items"]} == {0: ["Weather", "Family"], 1: []}


def test_learning_finds_the_cutoff_that_matches_your_labels():
    rows = [{"probabilities": [.2], "tags": {0}}, {"probabilities": [.3], "tags": {0}}, {"probabilities": [.1], "tags": set()}, {"probabilities": [.05], "tags": set()}]
    cutoffs, report = tags.learn(rows, [{"label": "Weather"}])
    assert .1 < cutoffs["Weather"] <= .2 and report[0]["learned"] and report[0]["f1_before"] == 0 and report[0]["f1_after"] == 1


def test_cutoffs_are_not_learned_from_too_little_evidence():
    rows = [{"probabilities": [.2], "tags": {0}}, {"probabilities": [.1], "tags": set()}]
    assert tags.learn(rows, [{"label": "A"}])[0] == {}
    one_sided = [{"probabilities": [p], "tags": {0}} for p in (.2, .3, .4, .6)]
    cutoffs, report = tags.learn(one_sided, [{"label": "A"}], {"A": .35})
    assert cutoffs == {"A": .35} and report[0]["learned"] is False


def test_a_good_default_cutoff_is_kept():
    rows = [{"probabilities": [.9], "tags": {0}}, {"probabilities": [.8], "tags": {0}}, {"probabilities": [.1], "tags": set()}, {"probabilities": [.2], "tags": set()}]
    assert tags.learn(rows, [{"label": "A"}])[0]["A"] == .5


def test_learning_and_saving_cutoffs_on_a_run(studio, tmp_path):
    job, doc = run(studio)
    label(studio, doc, job, 0, ["Weather", "Money"]), label(studio, doc, job, 1, ["Money"]), label(studio, doc, job, 2, ["Weather", "Family"]), label(studio, doc, job, 3, [])
    out = studio.call("learn_tag_cutoffs", {"id": job["id"]})
    assert out["labelled"] == 4 and out["cutoffs"]["Money"] == pytest.approx(.5) and all(r["learned"] for r in out["report"][:2])
    assert studio.call("job", {"id": job["id"]})["tag_cutoffs"] == out["cutoffs"]
    studio.call("tag_cutoffs", {"id": job["id"], "cutoffs": {"Weather": .25}})
    assert studio.jobs[job["id"]]["tag_cutoffs"] == {"Weather": .25}
    with pytest.raises(ValueError, match="from 0 to 1"):
        studio.call("tag_cutoffs", {"id": job["id"], "cutoffs": {"Weather": 3}})
    with pytest.raises(ValueError, match="from 0 to 1"):
        studio.call("tag_cutoffs", {"id": job["id"], "cutoffs": {"Unknown": .3}})
    assert json.loads((tmp_path / "runs" / (job["id"] + ".json")).read_text(encoding="utf-8"))["tag_cutoffs"] == {"Weather": .25}


def test_examples_carry_every_tag():
    config = {**tag_config(), "examples": [{"id": "a", "text": "A storm at home.", "label": "Weather, Family", "tags": ["Weather", "Family"]}, {"id": "b", "text": "Quiet.", "label": "No tags", "tags": []}]}
    usable = usable_examples(config)
    assert usable[0]["label"] == "Weather, Family" and usable[0]["label_indices"] == [0, 2] and usable[1]["label"] == "No tags"
    labels = [o["label"] + ": " + o["description"] for o in OPTIONS]
    assert gliclass_examples(usable, labels, {}) == [{"text": "A storm at home.", "labels": [labels[0], labels[2]]}]


def test_hosted_decision_services_get_one_yes_no_question_per_tag():
    body = request_body({"text": "Rain.", "context": ""}, tag_config(), "gemini", "gemini-decision-1")
    assert list(body["questions"]) == ["t0", "t1", "t2"] and all(q["type"] == "noul" for q in body["questions"].values())
    assert "Tag: Family: relatives" in body["questions"]["t2"]["instructions"]
    assert tag_probabilities({"t0": {"noul": .9}, "t1": {"noul": .2}, "t2": {"noul": .4}}, tag_config()) == [.9, .2, .4]
    with pytest.raises(ValueError):
        tag_probabilities({"t0": {"noul": .9}}, tag_config())


def test_chat_services_are_asked_about_each_tag_in_turn():
    engine = ChatAPIEngine.__new__(ChatAPIEngine)
    answers = iter([.8, .3, .6])
    original = ChatAPIEngine._score_one
    engine.profile = {"method": "top-k", "prefill": False}
    def fake(item, config):
        if config["mode"] == "tags":
            return original(engine, item, config)
        p = next(answers)
        return {"probabilities": [p, 1 - p], "tokens": 5, "fidelity": "top-k"}
    engine._score_one = fake
    out = fake({"text": "x"}, tag_config())
    assert out["probabilities"] == [.8, .3, .6] and out["tokens"] == 15 and len(tag_configs(tag_config())) == 3


@pytest.mark.parametrize("info", [{"adapter": a} for a in ("knowline", "llm", "gliclass", "gliclass_vl", "nli", "clip", "openai")] + [{"adapter": "systemone", "dialect": d} for d in ("systemone", "openrouter", "gemini")], ids=lambda i: i.get("dialect") or i["adapter"])
def test_the_prompt_preview_stays_exact_for_tags(info):
    examples = [{"id": "e", "text": "A storm at home.", "label": "Weather, Family", "tags": ["Weather", "Family"]}] if info["adapter"] not in ("clip", "nli") else []
    out = preview(info, tag_config(), {"text": "Rain fell.", "context": ""}, examples)
    assert out["faithful"] is True and any(s["kind"] == "label" for b in out["blocks"] for s in b["segments"])


def compared(studio):
    job, doc = run(studio)
    other = studio.call("start", {"document_id": doc["id"], "config": tag_config(model="gliclass")})
    while studio.call("job", {"id": other["id"]})["status"] != "complete":
        time.sleep(.01)
    return job, studio.call("job", {"id": other["id"]}), doc


def test_database_compares_tag_sets(studio):
    a, b, _ = compared(studio)
    out = studio.call("db_compare", {"runs": [a["id"], b["id"]]})
    first = out["rows"][0]["cells"]
    assert first[a["id"]]["tags"] == [0] and first[a["id"]]["label"] == "Weather"
    assert [r["agree"] for r in out["rows"]] == [True, False, False, True]
    pair = out["statistics"]["pairs"][0]
    assert pair["comparable"] and pair["agreement"] == pytest.approx(.5) and pair["overlap"] == pytest.approx(.75) and "kappa" not in pair
    assert out["statistics"]["runs"][a["id"]]["counts"] == [2, 1, 1]


def test_database_uses_each_runs_saved_cutoffs(studio):
    a, b, _ = compared(studio)
    studio.call("tag_cutoffs", {"id": a["id"], "cutoffs": {"Money": .35}})
    cell = next(r for r in studio.call("db_compare", {"runs": [a["id"]]})["rows"] if r["number"] == 4)["cells"][a["id"]]
    assert cell["label"] == "Money" and cell["tags"] == [1]


def test_tag_crosstab_counts_where_tags_meet(studio):
    a, b, _ = compared(studio)
    table = studio.call("db_crosstab", {"runs": [a["id"], b["id"]], "a": a["id"], "b": b["id"]})["table"]
    assert table[0][0] == 2 and table[1][1] == 1 and table[1][2] == 1


def test_exports_list_all_applied_tags_and_the_cutoffs(studio):
    a, b, _ = compared(studio)
    studio.call("tag_cutoffs", {"id": a["id"], "cutoffs": {"Family": .55}})
    rows = list(csv.DictReader(io.StringIO(studio.database_export({"runs": [a["id"]], "format": "csv-long"})[0].decode("utf-8-sig"))))
    assert rows[2]["label"] == "Weather, Family" and json.loads(rows[2]["probabilities_json"])["Money"] == .2
    head, body = database.runs_table([database.describe_run(studio.jobs[a["id"]])], [studio.jobs[a["id"]]])
    assert json.loads(body[0][head.index("tag_cutoffs_json")]) == {"Family": .55}
    data = package(studio.call("job", {"id": a["id"]}), [{"start": 1, "end": 0}], {}, studio.root)
    assert "Weather, Family" in csv_data(data) and data["tag_cutoffs"] == {"Family": .55}


def test_trial_rows_include_your_tags(studio):
    job, doc = run(studio)
    label(studio, doc, job, 0, ["Weather"])
    trial = studio.call("trial", {"document_id": doc["id"], "config": tag_config(), "count": 4})
    for _ in range(300):
        trial = studio.call("trial_status")
        if trial["status"] in ("complete", "error"):
            break
        time.sleep(.01)
    assert trial["status"] == "complete" and next(r for r in trial["results"] if r.get("human"))["human_tags"] == ["Weather"]
