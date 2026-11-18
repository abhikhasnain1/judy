"""Several questions per item: one pass, one saved run per question, and one request per item where a service allows it."""
import copy
import json
import time

import pytest

from studio.core import Studio
from studio.documents import assemble
from studio.endpoint import SystemOneEndpoint, merged_body
from studio.models import ItemScoring, result_from_probabilities
from studio.questions import MAX_QUESTIONS

LEVELS = [{"label": "Low", "description": "Calm"}, {"label": "High", "description": "Tense"}]
TOPICS = [{"label": "Rain", "description": "Weather"}, {"label": "Money", "description": "Debt"}]


class Engine(ItemScoring):
    device, limit, batching = "test", 10_000, None
    delay, step, fail_at = 0.0, 2, None

    def load(self, key, preference="auto", parameters=None):
        self.loaded, self.calls = key, []

    def batch_size(self):
        return self.step

    def _prepare_item(self, item, config):
        return {"count": 1, "text": item["text"]}, config

    def predict(self, prepared, config):
        time.sleep(self.delay)
        if self.fail_at and self.fail_at in prepared["text"]:
            return {"error": "The service declined."}
        values = [.8, .2] if config["mode"] != "tags" else [.9, .1]
        return {**result_from_probabilities(values, config["mode"]), "tokens": 1, "fidelity": "exact"}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    for key in ("knowline", "gliclass"):
        (tmp_path / "models" / key).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / key / "ready.json").write_text("{}")
    yield s
    s.close()


def source(studio, n=5):
    return studio.save_document(assemble("a.txt", [{"text": f"Line number {k} here.", "page": None} for k in range(n)]))


def rubrics(studio):
    return [studio.call("rubric_save", {"name": "Tension", "mode": "ordinal", "instructions": "How tense?", "options": copy.deepcopy(LEVELS)}),
            studio.call("rubric_save", {"name": "Topics", "mode": "tags", "instructions": "Which topics?", "options": copy.deepcopy(TOPICS)})]


def ask(studio, doc, chosen):
    return studio.call("ask_start", {"document_id": doc["id"], "rubrics": [r["id"] for r in chosen], "config": {"model": "knowline", "unit": "paragraphs", "size": 1, "context": 0}})


def settle(studio, qset, wanted=("complete", "paused", "error")):
    for _ in range(800):
        now = next(s for s in studio.call("ask_sets") if s["id"] == qset["id"])
        if now["status"] in wanted:
            return now
        time.sleep(.01)
    raise AssertionError("questions did not finish")


def test_each_question_becomes_an_ordinary_saved_run(studio):
    chosen = rubrics(studio)
    done = settle(studio, ask(studio, source(studio), chosen))
    assert done["status"] == "complete" and done["done"] == 5 and done["questions"] == ["Tension", "Topics"]
    jobs = [studio.jobs[r] for r in done["runs"]]
    assert [j["config"]["rubric_id"] for j in jobs] == [r["id"] for r in chosen] and all(len(j["results"]) == 5 and j["status"] == "complete" for j in jobs)
    assert studio.call("db_compare", {"runs": done["runs"]})["total"] == 5


def test_the_view_lines_up_every_answer_for_each_item(studio):
    qset = settle(studio, ask(studio, source(studio), rubrics(studio)))
    view = studio.call("ask_view", {"id": qset["id"]})
    assert view["matching"] == 5 and view["questions"][0]["counts"] == [5, 0] and view["questions"][1]["counts"] == [5, 0]
    row = view["rows"][0]
    assert row["item"]["text"].startswith("Line number 0") and row["answers"][0]["label"] == "Low" and row["answers"][1]["tags"] == ["Rain"]


def test_the_view_filters_searches_and_pages(studio):
    qset = settle(studio, ask(studio, source(studio), rubrics(studio)))
    assert studio.call("ask_view", {"id": qset["id"], "filter": {"question": 0, "option": 1}})["matching"] == 0
    assert studio.call("ask_view", {"id": qset["id"], "filter": {"question": 1, "option": 0}})["matching"] == 5
    assert studio.call("ask_view", {"id": qset["id"], "search": "number 3"})["matching"] == 1
    assert [r["index"] for r in studio.call("ask_view", {"id": qset["id"], "offset": 3, "limit": 1})["rows"]] == [3]


def test_a_set_needs_two_to_eight_different_rubrics(studio):
    doc, chosen = source(studio), rubrics(studio)
    for ids in ([chosen[0]["id"]], [chosen[0]["id"]] * 2, ["x"] * (MAX_QUESTIONS + 1)):
        with pytest.raises(ValueError, match="Choose 2 to 8"):
            studio.call("ask_start", {"document_id": doc["id"], "rubrics": ids, "config": {"model": "knowline"}})


def test_pausing_one_question_pauses_the_set_and_resume_continues(studio):
    studio.models.delay, studio.models.step = .03, 1
    qset = ask(studio, source(studio, 8), rubrics(studio))
    while not studio.jobs[qset["runs"][1]]["results"]:
        time.sleep(.005)
    studio.call("pause", {"id": qset["runs"][0]})
    paused = settle(studio, qset, ("paused",))
    assert 0 < paused["done"] < 8 and all(studio.jobs[r]["status"] == "paused" for r in qset["runs"])
    studio.models.delay = 0
    studio.call("resume", {"id": qset["runs"][1]})
    done = settle(studio, qset, ("complete",))
    assert done["done"] == 8 and [r["index"] for r in studio.jobs[qset["runs"][0]]["results"]] == list(range(8))


def test_a_set_interrupted_by_closing_judy_can_resume(studio, tmp_path):
    studio.models.delay, studio.models.step = .03, 1
    qset = ask(studio, source(studio, 6), rubrics(studio))
    while not studio.jobs[qset["runs"][0]]["results"]:
        time.sleep(.005)
    studio.call("pause", {"id": qset["runs"][0]})
    settle(studio, qset, ("paused",))
    for run in qset["runs"]:                     # as left behind by a crash: one run a step ahead, marked as running
        saved = tmp_path / "runs" / f"{run}.json"
        saved.write_text(json.dumps({**json.loads(saved.read_text(encoding="utf-8")), "status": "running"}), encoding="utf-8")
    again = Studio(tmp_path)
    again.models = Engine()
    try:
        assert settle(again, qset, ("paused",))["status"] == "paused"
        again.call("ask_resume", {"id": qset["id"]})
        assert settle(again, qset, ("complete",))["done"] == 6
    finally:
        again.close()


def test_an_item_error_stops_the_set_and_keeps_finished_items(studio):
    studio.models.fail_at, studio.models.step = "number 2", 1
    done = settle(studio, ask(studio, source(studio), rubrics(studio)))
    assert done["status"] == "error" and "item 3" in done["message"] and done["done"] == 2


def test_nothing_else_starts_during_a_set_or_batch(studio):
    studio.models.delay, studio.models.step = .03, 1
    doc, chosen = source(studio, 8), rubrics(studio)
    qset = ask(studio, doc, chosen)
    with pytest.raises(ValueError, match="Pause the current analysis"):
        ask(studio, doc, chosen)
    studio.call("pause", {"id": qset["runs"][0]})
    settle(studio, qset, ("paused",))


class Reply:
    status_code, headers, text = 200, {}, ""

    def __init__(self, body):
        self.body = body

    def json(self):
        return self.body


class Session:
    def __init__(self):
        self.bodies = []

    def post(self, url, json, timeout):
        self.bodies.append(json)
        return Reply({"usage": {"input_tokens": 40, "cost": .02}, "answers": {"q0": {"type": "score", "probabilities": {"0": .25, "1": .75}}, "q1_t0": {"noul": .9}, "q1_t1": {"noul": .2}}})


def configs():
    return [{"name": "Tension", "mode": "ordinal", "instructions": "How tense?", "options": LEVELS, "examples": []},
            {"name": "Topics", "mode": "tags", "instructions": "Which topics?", "options": TOPICS, "examples": []}]


def test_a_service_receives_every_question_in_one_request(tmp_path):
    engine = SystemOneEndpoint(tmp_path)
    engine.info, engine.loaded, engine.session = {"url": "https://service.test/v1/systemone", "model": "m"}, "remote", Session()
    answers = engine.score_many([{"text": "One."}, {"text": "Two."}], configs())
    assert len(engine.session.bodies) == 2 and set(engine.session.bodies[0]["questions"]) == {"q0", "q1_t0", "q1_t1"}
    assert answers[0][0]["probabilities"] == [.25, .75] and answers[1][0]["probabilities"] == [.9, .2]
    assert answers[0][0]["cost"] == pytest.approx(.01) and answers[1][1]["cost"] == pytest.approx(.01)


def test_merged_requests_keep_each_dialects_envelope():
    body = merged_body({"text": "One."}, configs(), "gemini", "gemini-decision-1")
    assert body["model"] == "gemini-decision-1" and "TARGET:\nOne." in body["input"] and set(body["questions"]) == {"q0", "q1_t0", "q1_t1"}
