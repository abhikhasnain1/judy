"""The similarity map and smart labelling."""
import copy
import time

import numpy as np
import pytest

from studio.core import Studio
from studio.documents import assemble
from studio.maps import MAX_POINTS, group, group_names, project, sample
from studio.models import ItemScoring, result_from_probabilities
from studio.search import words_of
from studio.smart import named, unsure

LEVELS = [{"label": "Low", "description": "Calm"}, {"label": "Mid", "description": "Some"}, {"label": "High", "description": "Tense"}]
WEATHER = [f"Storm clouds and heavy rain number {k}." for k in range(12)]
MONEY = [f"Bank loans and unpaid debt number {k}." for k in range(12, 24)]


def vector(text):
    out = np.zeros(16, np.float32)
    words = set(words_of(text))
    out[0] = 3 if words & {"storm", "rain"} else 0
    out[1] = 3 if words & {"bank", "debt"} else 0
    for word in words:
        out[2 + sum(map(ord, word)) % 14] += .2
    return out / (np.linalg.norm(out) or 1)


class Engine(ItemScoring):
    device, limit, batching, loaded = "test", 10_000, None, None
    table = {}

    def load(self, key, preference="auto", parameters=None):
        self.loaded = key

    def embed(self, kind, items, query=False):
        return np.stack([vector(str(i)) for i in items])

    def status(self):
        return []

    def close(self):
        pass

    def _prepare_item(self, item, config):
        return {"count": 1, "text": item["text"]}, config

    def predict(self, prepared, config):
        number = int(words_of(prepared["text"])[-1])
        values = self.table.get((config["model"], number)) or self.table.get(number) or [.9, .05, .05]
        return {**result_from_probabilities(values, config["mode"]), "tokens": 1, "fidelity": "exact"}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    s.models.table = {}
    for folder in ("bge-small", "knowline", "gliclass"):
        (tmp_path / "models" / folder).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / folder / "ready.json").write_text("{}")
    yield s
    s.close()


def source(studio, lines=None):
    return studio.save_document(assemble("a.txt", [{"text": t, "page": None} for t in lines or WEATHER + MONEY]))


def finish(studio):
    for _ in range(800):
        task = studio.call("task_status")
        if task["status"] in ("complete", "error", "cancelled"):
            return task
        time.sleep(.01)
    raise AssertionError("task did not finish")


def map_of(studio, doc):
    studio.call("map_start", {"source": {"ids": [doc["id"]], "name": doc["name"]}, "unit": "paragraphs", "size": 1})
    return finish(studio)


def rubric(studio, mode="ordinal"):
    return studio.call("rubric_save", {"name": "Tension", "mode": mode, "instructions": "How tense?", "options": copy.deepcopy(LEVELS)})


def run(studio, doc, chosen, model="knowline", **extra):
    head = chosen["versions"][-1]
    job = studio.call("start", {"document_id": doc["id"], "config": {"model": model, "name": chosen["name"], "mode": head["mode"], "instructions": head["instructions"], "options": head["options"], "unit": "paragraphs", "size": 1, "context": 0, "rubric_id": chosen["id"], **extra}})
    for _ in range(800):
        if studio.jobs[job["id"]]["status"] in ("complete", "error"):
            return job["id"]
        time.sleep(.01)
    raise AssertionError("run did not finish")


def label(studio, job, index, name):
    chunk, config = studio.jobs[job]["chunks"][index], studio.jobs[job]["config"]
    return studio.call("label_item", {"config": config, "document_id": studio.jobs[job]["document_id"], "start": chunk["start"], "end": chunk["end"], "label": name})


# --- the map ------------------------------------------------------------------------------------------
def test_large_sources_are_thinned_evenly():
    picks = sample(MAX_POINTS * 3)
    assert len(picks) == MAX_POINTS and picks[0] == 0 and picks[-1] == MAX_POINTS * 3 - 1
    assert sample(5) == [0, 1, 2, 3, 4]


def test_similar_items_land_close_together():
    vectors = np.stack([vector(t) for t in WEATHER + MONEY])
    spots = project(vectors)
    within = np.linalg.norm(spots[:12] - spots[:12].mean(0), axis=1).mean()
    assert spots.min() >= 0 and spots.max() <= 1 and within < np.linalg.norm(spots[:12].mean(0) - spots[12:].mean(0))


def test_very_small_sources_still_have_a_map():
    for n in (2, 3, 5):
        assert project(np.stack([vector(f"word{k} rain") for k in range(n)])).shape == (n, 2)


def test_groups_follow_meaning_and_are_named_by_their_words():
    vectors = np.stack([vector(t) for t in WEATHER + MONEY])
    groups = group(vectors)
    assert len(set(groups[:12]) & set(groups[12:])) == 0
    two = (groups >= 0) * [0] * 12 + [1] * 12 if False else np.array([0] * 12 + [1] * 12)
    names = group_names(WEATHER + MONEY, two)
    assert set(names[0].split(", ")) & {"storm", "clouds", "rain", "heavy"} and set(names[1].split(", ")) & {"bank", "loans", "debt", "unpaid"}


def test_a_map_lists_every_item_group_and_saved_run(studio):
    doc, chosen = source(studio), rubric(studio)
    job = run(studio, doc, chosen)
    result = map_of(studio, doc)["result"]
    assert result["total"] == result["shown"] == 24 and len(result["points"]) == 24 and sum(g["count"] for g in result["groups"]) == 24
    assert result["runs"][0]["id"] == job and len(result["runs"][0]["values"]) == 24 and result["points"][0]["t"].startswith("Storm clouds")


def test_a_map_needs_at_least_two_items(studio):
    task = map_of(studio, source(studio, ["Only one line 1."]))
    assert task["status"] == "error" and "at least 2" in task["message"]


def test_part_of_a_map_can_become_a_new_file(studio):
    doc = source(studio)
    map_of(studio, doc)
    kept = studio.call("map_keep", {"document_id": doc["id"], "indices": [0, 13], "name": "Picked"})
    assert kept["name"] == "Picked" and "Storm clouds" in kept["text"] and "Bank loans" in kept["text"]
    with pytest.raises(ValueError, match="not in this file"):
        studio.call("map_keep", {"document_id": doc["id"], "indices": [99]})


# --- smart labelling ----------------------------------------------------------------------------------
def test_uncertainty_measures_how_torn_the_model_was():
    job = {"config": {"mode": "ordinal", "options": LEVELS}}
    assert unsure({"probabilities": [.5, .5, 0]}, job) == 1 and unsure({"probabilities": [1, 0, 0]}, job) == 0
    tagged = {"config": {"mode": "tags", "options": LEVELS}}
    assert unsure({"probabilities": [.5, .99, .01]}, tagged) == 1 and unsure({"probabilities": [1, 0, 1]}, tagged) == 0
    assert named({"probabilities": [.9, .2, .7]}, tagged) == {"Low", "High"}


def test_the_most_uncertain_items_come_first(studio):
    studio.models.table = {3: [.34, .33, .33], 7: [.5, .45, .05]}
    job = run(studio, source(studio), rubric(studio))
    queue = studio.call("smart_queue", {"run": job})
    assert [i["index"] for i in queue["items"][:2]] == [3, 7] and "torn between" in queue["items"][0]["reason"] and queue["items"][0]["suggested"] == ["Low"]


def test_disagreeing_models_raise_an_item_and_say_why(studio):
    doc, chosen = source(studio), rubric(studio)
    studio.models.table = {("gliclass", 5): [.05, .05, .9]}
    job = run(studio, doc, chosen)
    run(studio, doc, chosen, model="gliclass")
    item = studio.call("smart_queue", {"run": job})["items"][0]
    assert item["index"] == 5 and item["others"] == [{"model": "GLiClass Edge", "label": "High"}] and "disagree" in item["reason"]


def test_labelled_and_skipped_items_leave_the_queue(studio):
    studio.models.table = {3: [.34, .33, .33], 7: [.5, .45, .05]}
    job = run(studio, source(studio), rubric(studio))
    label(studio, job, 3, "Mid")
    queue = studio.call("smart_queue", {"run": job, "skip": [7]})
    assert {3, 7}.isdisjoint(i["index"] for i in queue["items"]) and queue["remaining"] == 22


def test_progress_counts_labels_and_agreement(studio):
    job = run(studio, source(studio), rubric(studio))
    label(studio, job, 0, "Low")
    label(studio, job, 1, "High")
    progress = studio.call("smart_queue", {"run": job})["progress"]
    assert progress["labelled"] == 2 and progress["agreed"] == 1 and progress["counts"] == {"Low": 1, "Mid": 0, "High": 1} and progress["total"] == 24


def test_the_queue_spreads_out_once_vectors_are_saved(studio):
    lines = [f"Storm clouds and heavy rain number {k}." for k in range(60)] + [f"Bank loans and unpaid debt number {k}." for k in range(60, 120)]
    studio.models.table = {k: [.36, .34, .3] for k in range(60)} | {k: [.5, .3, .2] for k in range(60, 120)}
    doc = source(studio, lines)
    job = run(studio, doc, rubric(studio))
    alone = studio.call("smart_queue", {"run": job})["items"]
    assert all(i["index"] < 60 for i in alone)
    studio.call("smart_prepare", {"run": job})
    finish(studio)
    spread = studio.call("smart_queue", {"run": job})["items"]
    assert any(i["index"] >= 60 for i in spread)


def test_similar_items_with_the_same_answer_are_offered(studio):
    doc = source(studio, ["Storm clouds and heavy rain number 1.", "Storm clouds and heavy rain number 2.", "Bank loans and unpaid debt number 3.", "Storm clouds and heavy rain number 4."])
    studio.models.table = {4: [.05, .05, .9]}
    job = run(studio, doc, rubric(studio))
    assert studio.call("smart_similar", {"run": job, "index": 0, "labels": ["Low"]}) == []
    studio.call("smart_prepare", {"run": job})
    finish(studio)
    assert [i["index"] for i in studio.call("smart_similar", {"run": job, "index": 0, "labels": ["Low"]})] == [1]


def test_preparing_twice_does_nothing_the_second_time(studio):
    job = run(studio, source(studio), rubric(studio))
    assert studio.call("smart_prepare", {"run": job})["kind"] == "prepare"
    finish(studio)
    assert studio.call("smart_prepare", {"run": job}) is None
