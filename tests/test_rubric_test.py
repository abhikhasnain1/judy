"""Rubric testing: finding unclear wording on a sample, comparing models and measuring whether a rewrite helped."""
import copy
import time

import pytest

from studio.core import DEFAULT_CONFIG, Studio
from studio.documents import assemble
from studio.models import ItemScoring, result_from_probabilities
from studio.rubric_test import answer_findings, compare_versions, merge_findings, model_split, torn_between, wording_findings

LEVELS = [{"label": "Low", "description": "Calm"}, {"label": "Mid", "description": "Some tension"}, {"label": "High", "description": "Very tense"}]
FIRM, TORN_LOW_MID, MID, HIGH = [.9, .05, .05], [.46, .44, .1], [.05, .9, .05], [.05, .05, .9]


class Engine(ItemScoring):
    device, limit = "test", 10_000
    table, failing, loaded = {}, set(), None

    def load(self, key, preference="auto", parameters=None):
        if key in self.failing:
            raise ValueError("cannot load this engine")
        self.loaded = key

    def _prepare_item(self, item, config):
        if item.get("image"):
            raise ValueError("This model accepts text only. Load a vision model.")
        return {"count": 1, "text": item["text"]}, config

    def predict(self, prepared, config):
        number = int(prepared["text"].split()[-1].rstrip("."))
        rule = self.table.get((self.loaded, config["instructions"])) or self.table.get(self.loaded) or (lambda k: FIRM)
        return {**result_from_probabilities(rule(number), config["mode"]), "tokens": 1, "fidelity": "exact"}

    def status(self):
        return []

    def close(self):
        pass


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    s.models.table, s.models.failing = {}, set()
    for key in ("knowline", "gliclass"):
        (tmp_path / "models" / key).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / key / "ready.json").write_text("{}")
    yield s
    s.close()


def source(studio, n=30):
    return studio.save_document(assemble("a.txt", [{"text": f"Passage number {k}", "page": None} for k in range(n)]))


def rubric(studio, question="How tense?", options=LEVELS, id=None, mode="ordinal"):
    return studio.call("rubric_save", {**({"id": id} if id else {}), "name": "Tension", "mode": mode, "instructions": question, "options": copy.deepcopy(options)})


def settle(studio):
    for _ in range(800):
        task = studio.call("task_status")
        if task["status"] in ("complete", "error", "cancelled"):
            return task
        time.sleep(.01)
    raise AssertionError("test did not finish")


def run(studio, doc, saved, versions=None, models=("knowline",), count=30):
    started = studio.call("rubric_test_start", {"rubric": saved["id"], "versions": versions or [saved["versions"][-1]["version"]], "source": {"ids": [doc["id"]], "name": doc["name"]}, "models": list(models), "count": count})
    settle(studio)
    return studio.call("rubric_test_get", {"id": started["test"]})


def row(values, key="a", check=False, human=None):
    best = max(range(len(values)), key=lambda i: values[i])
    return {"key": key, "check": check, "text": key, "image": None, "human": human, "probabilities": values, "label_index": best, "certainty": values[best]}


def cell(rows, name="One", version=1):
    return {"version": version, "model": name.lower(), "name": name, "rows": rows}


def test_close_answers_count_as_torn():
    assert torn_between(row(TORN_LOW_MID), LEVELS, "ordinal") == ("Low", "Mid") and torn_between(row(FIRM), LEVELS, "ordinal") is None


def test_a_tag_near_even_counts_as_torn():
    tags = [{"label": "A"}, {"label": "B"}, {"label": "C"}]
    assert torn_between(row([.55, .9, .1]), tags, "tags") == ("A",)


def test_blank_and_repeated_descriptions_are_caught():
    found = wording_findings([{"label": "A", "description": ""}, {"label": "B", "description": "Same text"}, {"label": "C", "description": " same  TEXT "}])
    assert {f["kind"]: f["severity"] for f in found} == {"no-description": "medium", "same-description": "high"}


def test_overlapping_labels_are_named_with_examples():
    rows = [row(TORN_LOW_MID, f"t{k}") for k in range(5)] + [row(HIGH, f"h{k}") for k in range(5)] + [row(FIRM, f"f{k}") for k in range(10)]
    found = {f["kind"]: f for f in answer_findings(cell(rows), LEVELS, "ordinal")}
    assert found["overlap"]["key"] == "Low|Mid" and found["overlap"]["severity"] == "high" and "5 of 20" in found["overlap"]["detail"] and len(found["overlap"]["examples"]) == 3


def test_a_label_nobody_receives_is_flagged_without_blaming_the_wording():
    found = {f["kind"]: f for f in answer_findings(cell([row(FIRM, f"f{k}") for k in range(5)] + [row(MID, f"m{k}") for k in range(7)]), LEVELS, "ordinal")}
    assert found["unused"]["key"] == "High" and "sample may not contain it" in found["unused"]["detail"]


def test_one_label_taking_almost_everything_is_flagged():
    assert "dominant" in {f["kind"] for f in answer_findings(cell([row(FIRM, f"f{k}") for k in range(9)] + [row(MID, "m"), row(HIGH, "h")]), LEVELS, "ordinal")}


def test_too_small_a_sample_draws_no_conclusions():
    assert answer_findings(cell([row(TORN_LOW_MID, f"t{k}") for k in range(9)]), LEVELS, "ordinal") == []


def test_labelled_extras_do_not_count_as_the_sample():
    rows = [row(FIRM, f"f{k}") for k in range(4)] + [row(HIGH, f"c{k}", check=True, human="High") for k in range(20)]
    assert answer_findings(cell(rows), LEVELS, "ordinal") == []


def test_tags_that_always_travel_together_are_flagged():
    tags = [{"label": "A", "description": "a"}, {"label": "B", "description": "b"}, {"label": "C", "description": "c"}]
    rows = [row([.9, .9, .1], f"x{k}") for k in range(6)] + [row([.1, .1, .9], f"y{k}") for k in range(6)]
    assert [f["key"] for f in answer_findings(cell(rows), tags, "tags") if f["kind"] == "overlap"] == ["A|B"]


def test_the_same_problem_from_two_models_is_listed_once():
    item = {"severity": "high", "kind": "overlap", "key": "a|b", "title": "x", "detail": "", "examples": []}
    merged = merge_findings([("One", [item]), ("Two", [item])])
    assert len(merged) == 1 and merged[0]["models"] == ["One", "Two"]


def test_models_that_answer_differently_are_compared_item_by_item():
    one, two = cell([row(FIRM, f"k{k}") for k in range(10)], "One"), cell([row(FIRM if k < 6 else HIGH, f"k{k}") for k in range(10)], "Two")
    split = model_split([one, two], LEVELS, "ordinal")
    assert split["differ"] == 4 and split["agreement"] == .6 and split["examples"][0]["answers"] == [{"model": "One", "answer": "Low"}, {"model": "Two", "answer": "High"}]


def test_your_labels_decide_whether_a_rewrite_helped():
    old = cell([row(MID, f"k{k}", human="Low") for k in range(12)], version=1)
    new = cell([row(FIRM, f"k{k}", human="Low") for k in range(12)], version=2)
    out = compare_versions(old, new, LEVELS, LEVELS, "ordinal")
    assert out["kind"] == "better" and out["gained"] == 12 and out["changed"] == 12
    assert compare_versions(new, old, LEVELS, LEVELS, "ordinal")["kind"] == "worse"


def test_without_labels_a_clearer_rewrite_is_not_called_more_accurate():
    old, new = cell([row(TORN_LOW_MID, f"k{k}") for k in range(12)], version=1), cell([row(FIRM, f"k{k}") for k in range(12)], version=2)
    out = compare_versions(old, new, LEVELS, LEVELS, "ordinal")
    assert out["kind"] == "clearer" and "decided doesn't mean correct" in out["text"]


def test_a_small_difference_is_called_close():
    old = cell([row(MID if k < 2 else FIRM, f"k{k}", human="Low") for k in range(12)], version=1)
    new = cell([row(FIRM, f"k{k}", human="Low") for k in range(12)], version=2)
    assert compare_versions(old, new, LEVELS, LEVELS, "ordinal")["kind"] == "tie"


def test_a_real_test_finds_the_overlap_and_saves_no_run(studio):
    studio.models.table = {"knowline": lambda k: TORN_LOW_MID if k % 2 else HIGH}
    doc, saved = source(studio), rubric(studio)
    report = run(studio, doc, saved)
    assert report["status"] == "complete" and report["verdict"]["kind"] == "fix" and report["summaries"][0]["items"] == 30 and report["summaries"][0]["decided"] == .5
    assert any(f["kind"] == "overlap" and f["key"] == "Low|Mid" for f in report["findings"]) and studio.jobs == {}


def test_a_clean_sample_stops_short_of_calling_the_rubric_good(studio):
    studio.models.table = {"knowline": lambda k: [FIRM, MID, HIGH][k % 3]}
    report = run(studio, source(studio), rubric(studio))
    assert report["verdict"]["kind"] == "clear" and "can miss problems" in report["verdict"]["text"]


def test_two_models_are_compared_on_the_same_items(studio):
    studio.models.table = {"knowline": lambda k: [FIRM, MID, HIGH][k % 3], "gliclass": lambda k: [HIGH, FIRM, MID][k % 3]}
    report = run(studio, source(studio), rubric(studio), models=("knowline", "gliclass"))
    assert report["split"]["agreement"] == 0 and any(f["kind"] == "models-disagree" for f in report["findings"])


def test_one_model_failing_does_not_lose_the_other(studio):
    studio.models.failing = {"gliclass"}
    studio.models.table = {"knowline": lambda k: [FIRM, MID, HIGH][k % 3]}
    report = run(studio, source(studio), rubric(studio), models=("knowline", "gliclass"))
    failed = next(s for s in report["summaries"] if s["model"] == "gliclass")
    assert report["status"] == "complete" and "cannot load" in failed["error"] and failed["items"] == 0


def test_two_versions_are_tested_on_the_same_items(studio):
    studio.models.table = {("knowline", "How tense?"): lambda k: TORN_LOW_MID, ("knowline", "How tense is the scene right now?"): lambda k: [FIRM, MID, HIGH][k % 3]}
    doc, first = source(studio), rubric(studio)
    second = rubric(studio, "How tense is the scene right now?", id=first["id"])
    report = run(studio, doc, second, versions=[1, 2])
    assert report["tested"] == 2 and report["comparisons"][0]["kind"] == "clearer" and report["comparisons"][0]["items"] == 30


def test_your_labels_are_scored_without_guiding_the_answers(studio):
    studio.models.table = {"knowline": lambda k: [FIRM, MID, HIGH][k % 3]}
    doc, saved = source(studio), rubric(studio)
    config = {**copy.deepcopy(DEFAULT_CONFIG), "mode": "ordinal", "instructions": "How tense?", "options": copy.deepcopy(LEVELS), "rubric_id": saved["id"]}
    chunks = studio.call("preview", {"document_id": doc["id"], "unit": "paragraphs", "size": 1})
    studio.call("label_item", {"document_id": doc["id"], "start": chunks[0]["start"], "end": chunks[0]["end"], "label": "Low", "config": config})
    assert run(studio, doc, saved)["summaries"][0]["labelled"] == 1 and run(studio, doc, saved)["summaries"][0]["right"] == 1


def test_labelled_pictures_do_not_stop_a_test_on_text(studio):
    studio.models.table = {"knowline": lambda k: [FIRM, MID, HIGH][k % 3]}
    doc, saved = source(studio), rubric(studio)
    pictures = studio.save_document({"name": "photos", "modality": "images", "words": 0, "text": "", "blocks": [], "paginated": False, "items": [{"name": "a.png", "image": "set/a.png"}]})
    config = {**copy.deepcopy(DEFAULT_CONFIG), "mode": "ordinal", "instructions": "How tense?", "options": copy.deepcopy(LEVELS), "rubric_id": saved["id"]}
    studio.call("label_item", {"document_id": pictures["id"], "image": "set/a.png", "label": "Low", "config": config})
    summary = run(studio, doc, saved)["summaries"][0]
    assert summary["error"] is None and summary["items"] == 30 and summary["labelled"] == 0 and summary["failed"] == 0


def test_requests_are_checked(studio):
    doc, saved = source(studio), rubric(studio)
    base = {"rubric": saved["id"], "versions": [1], "source": {"ids": [doc["id"]], "name": "a"}, "models": ["knowline"], "count": 30}
    for change, message in (({"rubric": "gone"}, "no longer in the library"), ({"versions": [9]}, "no longer exists"), ({"versions": [1, 1]}, "one version"), ({"count": 7}, "10, 30 or 50"),
                            ({"models": []}, "1 to 3"), ({"models": ["siglip"]}, "Download"), ({"models": ["knowline", "knowline"]}, "1 to 3")):
        with pytest.raises(ValueError, match=message):
            studio.call("rubric_test_start", {**base, **change})


def test_models_on_other_services_are_not_used(studio):
    from studio.catalog import register
    key = register(studio.root / "models", {"adapter": "openai", "source": "endpoint", "url": "http://127.0.0.1:9/v1", "model": "x", "name": "Remote"})
    doc, saved = source(studio), rubric(studio)
    with pytest.raises(ValueError, match="another service"):
        studio.call("rubric_test_start", {"rubric": saved["id"], "versions": [1], "source": {"ids": [doc["id"]], "name": "a"}, "models": [key], "count": 10})


def test_stopping_keeps_what_finished_and_says_it_is_incomplete(studio):
    original = Engine.predict
    def slow(self, prepared, config):
        time.sleep(.02)
        return original(self, prepared, config)
    studio.models.predict = slow.__get__(studio.models)
    started = studio.call("rubric_test_start", {"rubric": rubric(studio)["id"], "versions": [1], "source": (lambda d: {"ids": [d["id"]], "name": "a"})(source(studio)), "models": ["knowline"], "count": 30})
    while not studio.call("task_status")["done"]:
        time.sleep(.005)
    studio.call("task_stop")
    settle(studio)
    report = studio.call("rubric_test_get", {"id": started["test"]})
    assert report["status"] == "stopped" and report["verdict"]["kind"] == "stopped"


def test_earlier_tests_are_listed(studio):
    report = run(studio, source(studio), rubric(studio))
    assert studio.call("rubric_test_list")[0]["id"] == report["id"]
