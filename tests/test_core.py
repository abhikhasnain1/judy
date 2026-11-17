import copy
import json
import math
import threading
import time
from pathlib import Path

import pytest

from studio.core import DEFAULT_CONFIG, Studio, validate_config
from studio.documents import assemble, chunks_for, import_document
from studio.models import result_from_probabilities


@pytest.fixture
def document():
    return assemble("story.txt", [{"text": "Dr. Lane waited. No one came.", "page": 1},
                                  {"text": "A knock. She froze! Then silence.", "page": 2}], True)


@pytest.mark.parametrize("unit,size,expected", [("paragraphs", 1, 2), ("sentences", 1, 5), ("words", 3, 4), ("pages", 1, 2), ("estimated_pages", 1, 1)])
def test_chunk_coverage_and_source_offsets(document, unit, size, expected):
    chunks = chunks_for(document, unit, size)
    assert len(chunks) == expected
    assert " ".join(" ".join(c["text"].split()) for c in chunks) == " ".join(document["text"].split())
    for c in chunks:
        assert document["text"][c["start"]:c["end"]] == c["text"]
    assert chunks[0]["pages"] == ([1] if unit != "estimated_pages" else [1, 2])


def test_reflowable_page_semantics():
    doc = assemble("a.txt", [{"text": "A story.", "page": None}])
    with pytest.raises(ValueError, match="Actual pages"):
        chunks_for(doc, "pages", 1)


@pytest.mark.parametrize("size", [0, -1, 1.5, True, 10001])
def test_invalid_chunk_sizes(document, size):
    with pytest.raises(ValueError):
        chunks_for(document, "words", size)


def test_utf16_text_import(tmp_path):
    path = tmp_path / "story.txt"
    path.write_text("Hello café.\n\nA second paragraph.", encoding="utf-16")
    doc = import_document(str(path), tmp_path)
    assert "café" in doc["text"]
    assert len(doc["blocks"]) == 2


def test_score_is_not_confidence():
    calm = result_from_probabilities([1, 0, 0, 0, 0], "ordinal")
    assert calm["score"] == 0 and calm["certainty"] == 1
    assert result_from_probabilities([0, 0, 0, 0, 1], "ordinal")["score"] == 100
    assert result_from_probabilities([.1, .9], "categories")["score"] is None


@pytest.mark.parametrize("p", [[float("nan"), 1], [-1, 2], [0, 0], [float("inf"), 0]])
def test_invalid_model_output(p):
    with pytest.raises(ValueError):
        result_from_probabilities(p, "ordinal")


def test_rubric_validation():
    config = copy.deepcopy(DEFAULT_CONFIG)
    config["options"][1]["label"] = "calm"
    with pytest.raises(ValueError, match="unique"):
        validate_config(config)


class StubModels:
    device = "test"
    def load(self, key):
        pass
    def prepare(self, text, config, context=""):
        return {"count": len(text), "text": text}
    def predict(self, prepared, config):
        time.sleep(.05)
        return result_from_probabilities([1, 0, 0, 0, 0], config["mode"])


def await_status(studio, id, statuses):
    for _ in range(200):
        job = studio.call("job", {"id": id})
        if job["status"] in statuses:
            return job
        time.sleep(.01)
    raise AssertionError("Job did not reach expected status")


def test_saved_run_pause_resume_and_restart(tmp_path):
    studio = Studio(tmp_path)
    studio.models = StubModels()
    model = tmp_path / "models" / "knowline"
    model.mkdir()
    (model / "ready.json").write_text('{"revision":"test-only"}')
    doc = studio.save_document(assemble("example.txt", [{"text": "A sentence " + str(i), "page": None} for i in range(8)]))
    job = studio.start({"document_id": doc["id"], "config": DEFAULT_CONFIG})
    await_status(studio, job["id"], {"running"})
    studio.call("pause", {"id": job["id"]})
    paused = await_status(studio, job["id"], {"paused"})
    assert len(paused["results"]) < 8
    studio.call("resume", {"id": job["id"]})
    done = await_status(studio, job["id"], {"complete"})
    assert [r["index"] for r in done["results"]] == list(range(8))
    studio.close()
    reopened = Studio(tmp_path)
    assert reopened.call("job", {"id": job["id"]})["results"] == done["results"]
    reopened.close()


def test_input_limit_fails_without_partial_scores(tmp_path):
    studio = Studio(tmp_path)
    studio.models = StubModels()
    folder = tmp_path / "models" / "knowline"
    folder.mkdir()
    (folder / "ready.json").write_text('{}')
    doc = studio.save_document(assemble("big.txt", [{"text": "small", "page": None}, {"text": "a"*9000, "page": None}]))
    job = studio.start({"document_id": doc["id"], "config": DEFAULT_CONFIG})
    failed = await_status(studio, job["id"], {"error"})
    assert failed["results"] == []
    assert "No text was truncated" in failed["message"]
    studio.close()


def _run_to_completion(tmp_path, count=4):
    studio = Studio(tmp_path)
    studio.models = StubModels()
    folder = tmp_path / "models" / "knowline"
    folder.mkdir(exist_ok=True)
    (folder / "ready.json").write_text('{}')
    doc = studio.save_document(assemble("s.txt", [{"text": "Line " + str(i), "page": None} for i in range(count)]))
    job = studio.start({"document_id": doc["id"], "config": DEFAULT_CONFIG})
    done = await_status(studio, job["id"], {"complete"})
    return studio, done


def test_results_are_appended_not_embedded(tmp_path):
    studio, done = _run_to_completion(tmp_path)
    meta = json.loads((tmp_path / "runs" / (done["id"] + ".json")).read_text(encoding="utf-8"))
    assert "results" not in meta and meta["storage"] == 2
    lines = (tmp_path / "runs" / (done["id"] + ".results.jsonl")).read_text(encoding="utf-8").splitlines()
    assert [json.loads(l)["index"] for l in lines] == [0, 1, 2, 3]
    studio.close()


def test_progress_returns_only_new_results_without_chunks(tmp_path):
    studio, done = _run_to_completion(tmp_path)
    p = studio.call("progress", {"id": done["id"], "since": 3})
    assert p["status"] == "complete" and p["count"] == 4 and p["total"] == 4
    assert [r["index"] for r in p["results"]] == [3]
    assert "chunks" not in p
    assert studio.call("progress", {"id": done["id"], "since": 4})["results"] == []
    for bad in (-1, "2", True):
        with pytest.raises(ValueError):
            studio.call("progress", {"id": done["id"], "since": bad})
    studio.close()


def test_legacy_run_with_embedded_results_is_migrated(tmp_path):
    studio, done = _run_to_completion(tmp_path)
    studio.close()
    runs = tmp_path / "runs"
    (runs / (done["id"] + ".results.jsonl")).unlink()
    legacy = {k: v for k, v in done.items() if k != "storage"}
    (runs / (done["id"] + ".json")).write_text(json.dumps(legacy), encoding="utf-8")
    reopened = Studio(tmp_path)
    assert reopened.call("job", {"id": done["id"]})["results"] == done["results"]
    assert "results" not in json.loads((runs / (done["id"] + ".json")).read_text(encoding="utf-8"))
    assert (runs / (done["id"] + ".results.jsonl")).exists()
    reopened.close()


def test_torn_results_tail_is_dropped_and_resumable(tmp_path):
    studio, done = _run_to_completion(tmp_path)
    studio.close()
    stored = tmp_path / "runs" / (done["id"] + ".results.jsonl")
    lines = stored.read_text(encoding="utf-8").splitlines(keepends=True)
    stored.write_text("".join(lines[:2]) + lines[2][: len(lines[2]) // 2], encoding="utf-8")
    meta_path = tmp_path / "runs" / (done["id"] + ".json")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    meta["status"] = "running"
    meta_path.write_text(json.dumps(meta), encoding="utf-8")
    reopened = Studio(tmp_path)
    reopened.models = StubModels()
    job = reopened.call("job", {"id": done["id"]})
    assert job["status"] == "paused" and [r["index"] for r in job["results"]] == [0, 1]
    assert stored.read_text(encoding="utf-8").count("\n") == 2
    reopened.call("resume", {"id": done["id"]})
    finished = await_status(reopened, done["id"], {"complete"})
    assert [r["index"] for r in finished["results"]] == [0, 1, 2, 3]
    reopened.close()
    again = Studio(tmp_path)
    assert [r["index"] for r in again.call("job", {"id": done["id"]})["results"]] == [0, 1, 2, 3]
    again.close()
