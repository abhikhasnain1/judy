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
