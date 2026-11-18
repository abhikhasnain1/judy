"""The rubric library, its versions, the exact prompt preview, and labels that stay with their own rubric."""
import copy
import json

import pytest

from studio.chat import messages_for
from studio.core import DEFAULT_CONFIG, Studio
from studio.documents import assemble
from studio.endpoint import request_body
from studio.models import ItemScoring, result_from_probabilities
from studio.prompts import blocks_for, marked_config, plain_config, draft, preview, segments, unmark
from studio.rubrics import fingerprint


class Engine(ItemScoring):
    device, limit = "test", 10_000

    def load(self, key, preference="auto", parameters=None):
        self.loaded = key

    def prepare(self, text, config, context=""):
        return {"count": len(text)}

    def predict(self, prepared, config):
        n = len(config["options"])
        return {**result_from_probabilities([1 / n] * n, config["mode"]), "tokens": 1, "fidelity": "exact"}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    (tmp_path / "models" / "knowline").mkdir(parents=True, exist_ok=True)
    (tmp_path / "models" / "knowline" / "ready.json").write_text("{}")
    yield s
    s.close()


RUBRIC = {"name": "Urgency", "notes": "For the pilot study", "tags": ["pilot"], "mode": "ordinal", "instructions": "How urgent is this?",
          "options": [{"label": "Low", "description": "Can wait"}, {"label": "High", "description": "Act now", "colorIndex": 3}]}


def text_of(block):
    return "".join(s["text"] for s in block["segments"])


def test_only_changes_to_what_the_model_is_asked_make_a_new_version(studio):
    saved = studio.call("rubric_save", RUBRIC)
    assert [v["version"] for v in saved["versions"]] == [1]
    renamed = studio.call("rubric_save", {**copy.deepcopy(RUBRIC), "id": saved["id"], "name": "Urgency B", "notes": "New", "tags": ["a"]})
    assert renamed["name"] == "Urgency B" and len(renamed["versions"]) == 1
    recolored = copy.deepcopy(RUBRIC)
    recolored["options"][0]["colorIndex"] = 9
    same = studio.call("rubric_save", {**recolored, "id": saved["id"]})
    assert len(same["versions"]) == 1 and same["versions"][0]["options"][0]["colorIndex"] == 9
    assert fingerprint(recolored) == fingerprint(RUBRIC)
    reworded = studio.call("rubric_save", {**copy.deepcopy(RUBRIC), "id": saved["id"], "instructions": "How pressing is this?"})
    assert [v["version"] for v in reworded["versions"]] == [1, 2]
    assert reworded["versions"][0]["instructions"] == "How urgent is this?"              # history is kept word for word
    restored = studio.call("rubric_save", {**copy.deepcopy(RUBRIC), "id": saved["id"]})
    assert [v["version"] for v in restored["versions"]] == [1, 2, 3] and restored["versions"][2]["fingerprint"] == restored["versions"][0]["fingerprint"]


def test_library_survives_a_restart_and_removed_rubrics_stay_traceable(studio, tmp_path):
    saved = studio.call("rubric_save", RUBRIC)
    copied = studio.call("rubric_duplicate", {"id": saved["id"]})
    assert copied["id"] != saved["id"] and copied["name"] == "Urgency (copy)"
    studio.call("rubric_remove", {"id": saved["id"]})
    assert saved["id"] not in [r["id"] for r in studio.call("rubrics")]
    again = Studio(tmp_path)
    try:
        assert copied["id"] in [r["id"] for r in again.call("rubrics")]
        assert again.rubrics.get(saved["id"])["archived"] is True
    finally:
        again.close()


def _run(studio, config):
    doc = studio.save_document(assemble("s.txt", [{"text": f"Line {k}", "page": None} for k in range(3)]))
    job = studio.call("start", {"document_id": doc["id"], "config": config})
    for _ in range(300):
        if studio.call("job", {"id": job["id"]})["status"] == "complete":
            return studio.call("job", {"id": job["id"]}), doc
        import time
        time.sleep(.02)
    raise AssertionError("run did not finish")


def test_runs_record_the_exact_rubric_version(studio):
    saved = studio.call("rubric_save", RUBRIC)
    config = {**copy.deepcopy(DEFAULT_CONFIG), **{k: RUBRIC[k] for k in ("mode", "instructions", "options")}, "rubric_id": saved["id"], "name": "Urgency"}
    job, _ = _run(studio, config)
    assert job["config"]["rubric_id"] == saved["id"] and job["config"]["rubric_version"] == 1
    assert job["config"]["rubric_fingerprint"] == saved["versions"][0]["fingerprint"]
    view = next(r for r in studio.call("rubrics") if r["id"] == saved["id"])
    assert view["runs"] == 1 and view["versions"][0]["runs"] == 1


def test_a_run_of_an_unsaved_rubric_adds_it_to_the_library(studio):
    config = {**copy.deepcopy(DEFAULT_CONFIG), "name": "Brand new", "instructions": "A question nobody has saved."}
    job, _ = _run(studio, config)
    assert studio.rubrics.get(job["config"]["rubric_id"])["name"] == "Brand new"


def test_labels_are_not_shared_between_rubrics_with_the_same_label_names(studio):
    first = studio.call("rubric_save", RUBRIC)
    second = studio.call("rubric_save", {**copy.deepcopy(RUBRIC), "name": "Tension", "instructions": "How tense is this?"})
    doc = studio.save_document(assemble("s.txt", [{"text": "One line", "page": None}]))
    base = {**copy.deepcopy(DEFAULT_CONFIG), **{k: RUBRIC[k] for k in ("mode", "options")}}
    a = {**base, "rubric_id": first["id"], "instructions": RUBRIC["instructions"]}
    b = {**base, "rubric_id": second["id"], "instructions": "How tense is this?"}
    studio.call("label_item", {"document_id": doc["id"], "start": 0, "end": 8, "label": "High", "config": a})
    assert [i["label"] for i in studio.labels_for(a)] == ["High"] and studio.labels_for(b) == []
    studio.call("label_item", {"document_id": doc["id"], "start": 0, "end": 8, "label": "Low", "config": b})
    assert [i["label"] for i in studio.labels_for(a)] == ["High"] and [i["label"] for i in studio.labels_for(b)] == ["Low"]
    reworded = {**a, "instructions": "How urgent is this, really?"}
    assert [i["label"] for i in studio.labels_for(reworded)] == ["High"]                  # same rubric, new wording


def test_existing_runs_and_labels_are_adopted_once(tmp_path):
    config = {**copy.deepcopy(DEFAULT_CONFIG), "name": "Old run"}
    (tmp_path / "runs").mkdir()
    key = json.dumps([config["mode"], [o["label"].casefold() for o in config["options"]]])
    (tmp_path / "runs" / "abc.json").write_text(json.dumps({"id": "abc", "document_id": "d1", "document_name": "d", "config": config, "chunks": [],
                                                            "status": "complete", "created": 5, "storage": 2}), encoding="utf-8")
    (tmp_path / "runs" / "abc.results.jsonl").write_text("", encoding="utf-8")
    label = {"id": "L1", "item": "x", "rubric": key, "document_id": "d1", "text": "Some text", "label": config["options"][0]["label"], "created": 1}
    (tmp_path / "labels.json").write_text(json.dumps({"version": 1, "items": [label]}), encoding="utf-8")
    s = Studio(tmp_path)
    try:
        assert [r["name"] for r in s.call("rubrics")] == ["Old run"]
        owner = s.call("rubrics")[0]["id"]
        assert s.jobs["abc"]["config"]["rubric_id"] == owner and s._labels()[0]["rubric_id"] == owner
        assert len(s.labels_for(config)) == 1
        assert json.loads((tmp_path / "labels.before-rubrics.json").read_text())["items"][0]["id"] == "L1"
    finally:
        s.close()
    stored = json.loads((tmp_path / "runs" / "abc.json").read_text(encoding="utf-8"))
    assert stored["config"]["rubric_id"] == owner


ENGINES = [{"adapter": a, "key": a} for a in ("gliclass", "gliclass_vl", "clip", "nli", "llm", "knowline", "openai")] + \
          [{"adapter": "systemone", "dialect": d, "model": "m"} for d in ("systemone", "openrouter", "zenmux", "gemini")]
EXAMPLE = [{"id": "e1", "text": "An   earlier item", "label": "HIGH"}]
ITEM = {"text": "The item being judged", "context": "What came before"}


@pytest.mark.parametrize("info", ENGINES, ids=lambda i: i.get("dialect") or i["adapter"])
@pytest.mark.parametrize("mode", ["ordinal", "categories"])
def test_field_markers_never_change_the_text_an_engine_receives(info, mode):
    out = preview(info, {**RUBRIC, "mode": mode}, ITEM, EXAMPLE if info["adapter"] not in ("clip", "nli") else [])
    assert out["faithful"] is True
    kinds = {s["kind"] for block in out["blocks"] for s in block["segments"]}
    assert "label" in kinds and "item" in kinds or info["adapter"] == "clip"
    joined = "".join(text_of(b) for b in out["blocks"])
    assert "" not in joined and "" not in joined


def test_chat_preview_matches_the_real_request_word_for_word():
    source = draft({**RUBRIC, "examples": EXAMPLE})
    plain = plain_config(source)
    out = preview({"adapter": "openai"}, RUBRIC, ITEM, EXAMPLE)
    assert text_of(out["blocks"][0]) == messages_for(ITEM, plain, False)[0]["content"]
    assert any(s["kind"] == "example" and "earlier item" in s["text"] for s in out["blocks"][0]["segments"])


def test_system_one_preview_matches_the_real_request_body():
    plain = plain_config(draft({**RUBRIC, "examples": EXAMPLE}))
    out = preview({"adapter": "systemone", "dialect": "gemini", "model": "gemini-decision-1"}, RUBRIC, ITEM, EXAMPLE)
    assert json.loads(text_of(out["blocks"][0])) == request_body(ITEM, plain, "gemini", "gemini-decision-1")


def test_images_are_shown_without_their_data():
    out = preview({"adapter": "openai"}, RUBRIC, {"image": True}, [])
    assert any(s["kind"] == "image" for s in out["blocks"][0]["segments"]) and "base64" not in text_of(out["blocks"][0])
    body = preview({"adapter": "systemone", "dialect": "gemini"}, RUBRIC, {"image": True}, [])
    assert any(s["kind"] == "image" for s in body["blocks"][0]["segments"])


def test_a_half_written_rubric_still_previews():
    out = preview({"adapter": "openai"}, {"mode": "categories", "instructions": "", "options": [{"label": "Only one"}]}, {"text": "x"}, [])
    runs = out["blocks"][0]["segments"]
    assert any(s["kind"] == "empty" and "Your question" in s["text"] for s in runs) and any(s["kind"] == "empty" and s["text"] == "Label 2" for s in runs)


def test_preview_over_the_bridge_reports_examples_and_never_the_api_key(studio):
    doc = studio.save_document(assemble("s.txt", [{"text": "A labelled line", "page": None}]))
    saved = studio.call("rubric_save", RUBRIC)
    config = {**copy.deepcopy(DEFAULT_CONFIG), **{k: RUBRIC[k] for k in ("mode", "instructions", "options")}, "rubric_id": saved["id"]}
    studio.call("label_item", {"document_id": doc["id"], "start": 0, "end": 15, "label": "High", "config": config})
    out = studio.call("rubric_preview", {"config": {**config, "model": "gliclass"}, "item": ITEM})
    assert [e["text"] for e in out["examples"]] == ["A labelled line"] and out["examples"][0]["document_name"] == "s.txt"
    assert any(s["kind"] == "example" for b in out["blocks"] for s in b["segments"])
    off = studio.call("rubric_preview", {"config": {**config, "model": "gliclass", "use_examples": False}, "item": ITEM})
    assert off["examples"] == [] and off["labels_total"] == 1
    assert "api_key" not in out["engine"]
    summary = studio.call("labels_summary", {"config": config})
    assert summary["example_sources"] == ["s.txt"] and len(summary["example_ids"]) == 1


def test_segments_keep_every_character():
    marked = marked_config(draft(RUBRIC), plain_config(draft(RUBRIC)))["instructions"] + " tail"
    assert "".join(s["text"] for s in segments(marked)) == unmark(marked) == RUBRIC["instructions"] + " tail"


def test_blocks_for_nli_use_one_hypothesis_per_label():
    plain = plain_config(draft(RUBRIC))
    blocks = dict(blocks_for({"adapter": "nli"}, plain, ITEM))
    assert blocks["One hypothesis per label"].count("This text is") == 2
