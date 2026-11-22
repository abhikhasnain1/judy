import copy
import json
import math
import threading
import time
from pathlib import Path

import pytest

from studio.core import DEFAULT_CONFIG, Studio, validate_config
from studio.documents import assemble, chunks_for, import_document
from studio.models import ItemScoring, result_from_probabilities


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


class StubModels(ItemScoring):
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


from studio.core import trial_indices, trial_seconds_per_item


@pytest.mark.parametrize("total,count", [(100, 10), (11, 10), (2400, 50), (7, 3)])
def test_trial_indices_spread_and_distinct(total, count):
    for sample in range(4):
        picks = trial_indices(total, count, sample)
        assert len(picks) == count == len(set(picks)) and picks == sorted(picks)
        assert 0 <= picks[0] and picks[-1] < total
    assert trial_indices(100, 10, 0) != trial_indices(100, 10, 1)
    assert trial_indices(5, 10) == [0, 1, 2, 3, 4]


def test_trial_estimate_adds_check_and_scoring_cost_per_item():
    assert trial_seconds_per_item(1.0, 10, 4.0, 8) == pytest.approx(0.6)
    assert trial_seconds_per_item(0.0, 0, 0.0, 0) == 0


def await_trial(studio, statuses):
    for _ in range(300):
        trial = studio.call("trial_status")
        if trial and trial["status"] in statuses:
            return trial
        time.sleep(.01)
    raise AssertionError("Trial did not reach expected status")


def _trial_studio(tmp_path, texts):
    studio = Studio(tmp_path)
    studio.models = StubModels()
    folder = tmp_path / "models" / "knowline"
    folder.mkdir(exist_ok=True)
    (folder / "ready.json").write_text('{}')
    doc = studio.save_document(assemble("t.txt", [{"text": t, "page": None} for t in texts]))
    return studio, doc


def test_trial_scores_sample_without_saving_a_run(tmp_path):
    studio, doc = _trial_studio(tmp_path, ["Paragraph " + str(i) for i in range(40)])
    started = studio.call("trial", {"document_id": doc["id"], "config": DEFAULT_CONFIG, "count": 5})
    assert started["total"] == 5 and started["items_total"] == 40
    with pytest.raises(ValueError, match="rubric trial"):
        studio.call("start", {"document_id": doc["id"], "config": DEFAULT_CONFIG})
    done = await_trial(studio, {"complete"})
    assert [r["index"] for r in done["results"]] == trial_indices(40, 5, 0)
    row = done["results"][0]
    assert row["chunk"]["text"].startswith("Paragraph") and row["label_index"] == 0 and len(row["probabilities"]) == 5
    assert done["seconds_per_item"] > 0 and done["estimate_seconds"] == pytest.approx(done["seconds_per_item"] * 40, rel=.05)
    assert list((tmp_path / "runs").iterdir()) == [] and studio.call("history") == []
    job = studio.call("start", {"document_id": doc["id"], "config": DEFAULT_CONFIG})
    await_status(studio, job["id"], {"complete"})
    studio.close()


def test_trial_flags_items_over_the_input_limit(tmp_path):
    studio, doc = _trial_studio(tmp_path, ["short", "a" * 9000, "also short"])
    studio.call("trial", {"document_id": doc["id"], "config": DEFAULT_CONFIG, "count": 3})
    done = await_trial(studio, {"complete"})
    assert done["over_limit"] == 1
    bad = next(r for r in done["results"] if r["index"] == 1)
    assert "exceeds" in bad["error"] and "probabilities" not in bad
    assert bad["chunk"]["clipped"] and len(bad["chunk"]["text"]) == 1500
    studio.close()


def test_trial_can_be_cancelled_and_validates_input(tmp_path):
    studio, doc = _trial_studio(tmp_path, ["Paragraph " + str(i) for i in range(40)])
    for bad in ({"count": 0}, {"count": 51}, {"count": "5"}, {"sample": -1}):
        with pytest.raises(ValueError):
            studio.call("trial", {"document_id": doc["id"], "config": DEFAULT_CONFIG, **bad})
    studio.call("trial", {"document_id": doc["id"], "config": DEFAULT_CONFIG, "count": 40})
    await_trial(studio, {"running"})
    studio.call("cancel_trial")
    stopped = await_trial(studio, {"cancelled"})
    assert len(stopped["results"]) < 40 and not studio.active()
    studio.close()


# --- user labels, agreement and examples -------------------------------------------------------
from studio.core import select_examples
from studio.models import knowline_examples, usable_examples


class RecordingModels(StubModels):
    """Records which example ids each prepared item saw; predicts the first label."""
    def __init__(self):
        self.seen = {}
    def prepare(self, text, config, context=""):
        self.seen[text] = [e["id"] for e in config.get("examples", [])]
        return super().prepare(text, config, context)


def _labelled_studio(tmp_path, texts):
    studio, doc = _trial_studio(tmp_path, texts)
    studio.models = RecordingModels()
    chunks = studio.call("preview", {"document_id": doc["id"], "unit": "paragraphs", "size": 1})
    return studio, doc, chunks


def _label(studio, doc, chunk, label, config=DEFAULT_CONFIG):
    return studio.call("label_item", {"document_id": doc["id"], "start": chunk["start"], "end": chunk["end"],
                                      "label": label, "config": config})


def test_select_examples_balances_labels_and_limits():
    labels = [{"id": str(i), "text": "t" + str(i), "label": "A" if i < 6 else "B", "created": i} for i in range(9)]
    chosen = select_examples(labels, limit=4)
    assert [c["label"] for c in chosen] == ["B", "A", "B", "A"]
    assert [c["id"] for c in chosen] == ["8", "5", "7", "4"]
    assert select_examples([{"id": "x", "text": "", "label": "A", "created": 1}]) == []


def test_knowline_examples_follow_current_labels():
    config = {"options": [{"label": "Calm"}, {"label": "High"}],
              "examples": [{"id": "1", "text": "Quiet  day.", "label": "high"}, {"id": "2", "text": "x", "label": "Gone"}]}
    usable = usable_examples(config)
    assert [(e["id"], e["label_index"]) for e in usable] == [("1", 1)]
    assert '"Quiet day." -> high' in knowline_examples(usable)


def test_label_item_upserts_validates_and_takes_text_from_source(tmp_path):
    studio, doc, chunks = _labelled_studio(tmp_path, ["First paragraph.", "Second paragraph."])
    first = _label(studio, doc, chunks[0], "calm")
    assert first["label"] == "Calm" and first["text"] == "First paragraph."
    again = _label(studio, doc, chunks[0], "High")
    assert again["id"] == first["id"] and len(studio.labels_for(DEFAULT_CONFIG)) == 1
    assert studio.call("label_item", {"id": first["id"], "label": "Extreme", "config": DEFAULT_CONFIG})["label"] == "Extreme"
    with pytest.raises(ValueError, match="rubric"):
        _label(studio, doc, chunks[0], "Nope")
    with pytest.raises(ValueError, match="not found"):
        studio.call("label_item", {"document_id": doc["id"], "start": 0, "end": 10_000, "label": "Calm", "config": DEFAULT_CONFIG})
    renamed = copy.deepcopy(DEFAULT_CONFIG)
    renamed["options"][0]["label"] = "Still"
    assert studio.labels_for(renamed) == []
    studio.call("unlabel_item", {"id": first["id"]})
    assert studio.labels_for(DEFAULT_CONFIG) == []
    studio.close()


def test_trial_checks_labels_leave_one_out(tmp_path):
    texts = ["Paragraph " + str(i) for i in range(30)]
    studio, doc, chunks = _labelled_studio(tmp_path, texts)
    picks = trial_indices(30, 5, 0)
    in_sample = _label(studio, doc, chunks[picks[0]], "High")
    outside = _label(studio, doc, chunks[1], "Calm")
    config = {**DEFAULT_CONFIG, "use_examples": True}
    studio.call("trial", {"document_id": doc["id"], "config": config, "count": 5})
    done = await_trial(studio, {"complete"})
    assert done["sample_size"] == 5 and done["total"] == 6 and done["labeled_total"] == 2 and done["examples_used"] == 2
    sampled = next(r for r in done["results"] if r["index"] == picks[0])
    assert sampled["human"] == "High" and sampled["label_id"] == in_sample["id"] and not sampled["check"]
    check = next(r for r in done["results"] if r["check"])
    assert check["label_id"] == outside["id"] and check["human"] == "Calm" and check["index"] is None
    assert check["chunk"]["text"] == "Paragraph 1" and check["document_name"] == "t.txt"
    seen = studio.models.seen
    assert seen["Paragraph 1"] == [in_sample["id"]]
    assert seen[texts[picks[0]]] == [outside["id"]]
    assert sorted(seen[texts[picks[1]]]) == sorted([in_sample["id"], outside["id"]])
    studio.close()


def test_judge_uses_examples_only_when_asked(tmp_path):
    studio, doc, chunks = _labelled_studio(tmp_path, ["One.", "Two.", "Three."])
    label = _label(studio, doc, chunks[0], "Calm")
    plain = studio.call("start", {"document_id": doc["id"], "config": DEFAULT_CONFIG})
    await_status(studio, plain["id"], {"complete"})
    assert plain["config"]["examples"] == []
    smuggled = {**DEFAULT_CONFIG, "examples": [{"id": "x", "text": "fake", "label": "Calm"}]}
    assert studio.call("start", {"document_id": doc["id"], "config": smuggled})["config"]["examples"] == []
    await_status(studio, studio.call("history")[0]["id"], {"complete"})
    guided = studio.call("start", {"document_id": doc["id"], "config": {**DEFAULT_CONFIG, "use_examples": True}})
    assert guided["config"]["examples"] == [{"id": label["id"], "text": "One.", "label": "Calm"}]
    await_status(studio, guided["id"], {"complete"})
    summary = studio.call("labels_summary", {"config": DEFAULT_CONFIG})
    assert {k: summary[k] for k in ("count", "examples", "supported")} == {"count": 1, "examples": 1, "supported": True}
    studio.close()


def test_run_labels_match_items_and_flag_examples(tmp_path):
    studio, doc, chunks = _labelled_studio(tmp_path, ["One.", "Two.", "Three.", "Four."])
    guide = _label(studio, doc, chunks[0], "Calm")
    job = studio.call("start", {"document_id": doc["id"], "config": {**DEFAULT_CONFIG, "use_examples": True}})
    await_status(studio, job["id"], {"complete"})
    after = studio.call("label_item", {"document_id": doc["id"], "start": chunks[2]["start"], "end": chunks[2]["end"],
                                       "label": "High", "config": job["config"]})
    found = studio.call("run_labels", {"id": job["id"]})
    assert found["total"] == 2
    assert found["items"] == [{"index": 0, "id": guide["id"], "label": "Calm", "example": True},
                              {"index": 2, "id": after["id"], "label": "High", "example": False}]
    other = copy.deepcopy(DEFAULT_CONFIG)
    other["options"] = other["options"][:3]
    rerun = studio.call("start", {"document_id": doc["id"], "config": other})
    await_status(studio, rerun["id"], {"complete"})
    assert studio.call("run_labels", {"id": rerun["id"]}) == {"items": [], "total": 0}
    studio.close()


def test_chunk_pages_match_a_full_scan_and_stay_fast_on_long_documents():
    import random
    import time as clock

    def scan(doc, chunk):
        return sorted({b["page"] for b in doc["blocks"] if b.get("page") is not None and b["start"] < chunk["end"] and b["end"] > chunk["start"]})

    rng = random.Random(3)
    doc = assemble("paged.txt", [{"text": " ".join(["word"] * rng.randint(1, 40)), "page": i // 3 + 1} for i in range(600)])
    for unit, size in (("paragraphs", 1), ("paragraphs", 7), ("words", 50), ("estimated_pages", 1)):
        chunks = chunks_for(doc, unit, size)
        assert [c["pages"] for c in chunks] == [scan(doc, c) for c in chunks], (unit, size)
    shuffled = {**doc, "blocks": list(reversed(doc["blocks"]))}          # out-of-order blocks fall back to the full scan
    chunks = chunks_for(shuffled, "words", 50)
    assert [c["pages"] for c in chunks] == [scan(shuffled, c) for c in chunks]
    big = assemble("long.txt", [{"text": f"Passage {i}.", "page": i // 40} for i in range(30000)])
    started = clock.perf_counter()
    assert len(chunks_for(big, "paragraphs", 1)) == 30000
    assert clock.perf_counter() - started < 3            # was about 13 s when every chunk scanned every block
