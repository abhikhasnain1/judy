"""The batch queue: planning combinations, skipping finished work, surviving failures, pausing and resuming."""
import copy
import json
import os
import threading
import time

import pytest

from studio import safe_files
from studio.batch import MAX_RUNS, clean_settings
from studio.core import DEFAULT_CONFIG, Studio
from studio.documents import assemble
from studio.models import ItemScoring, result_from_probabilities

LEVELS = [{"label": "Low", "description": "Calm"}, {"label": "High", "description": "Tense"}]


class Engine(ItemScoring):
    device, limit = "test", 10_000
    delay, failing = 0.0, set()

    def load(self, key, preference="auto", parameters=None):
        if key in self.failing:
            raise ValueError("cannot load this engine")
        self.loaded = key

    def _prepare_item(self, item, config):
        return {"count": 1}, config

    def predict(self, prepared, config):
        time.sleep(self.delay)
        n = len(config["options"])
        return {**result_from_probabilities([.7] + [.3 / (n - 1)] * (n - 1) if config["mode"] != "tags" else [.7] * n, config["mode"]), "tokens": 1, "fidelity": "exact"}


def install(root, *keys):
    for key in keys:
        (root / "models" / key).mkdir(parents=True, exist_ok=True)
        (root / "models" / key / "ready.json").write_text("{}")


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    s.models.failing = set()
    install(tmp_path, "knowline", "gliclass", "nli", "clap")
    yield s
    s.close()


def text(studio, name="a.txt", n=4):
    return studio.save_document(assemble(name, [{"text": f"{name} line {k}.", "page": None} for k in range(n)]))


def rubric(studio, name="Tension", mode="ordinal", question="How tense?"):
    return studio.call("rubric_save", {"name": name, "mode": mode, "instructions": question, "options": copy.deepcopy(LEVELS)})


def request(docs, rubrics, models, **settings):
    return {"sources": [{"ids": [d["id"]], "name": d["name"]} for d in docs], "rubrics": [r["id"] for r in rubrics], "models": models, "settings": {"unit": "paragraphs", "size": 1, "context": 0, **settings}}


def await_batch(studio, batch, statuses=("complete", "stopped", "paused")):
    for _ in range(800):
        now = next(b for b in studio.call("batches") if b["id"] == batch["id"])
        if now["status"] in statuses:
            return now
        time.sleep(.01)
    raise AssertionError("batch did not finish")


def test_every_combination_is_planned(studio):
    plan = studio.call("batch_plan", request([text(studio), text(studio, "b.txt", 2)], [rubric(studio), rubric(studio, "Urgency", question="How urgent?")], ["knowline", "gliclass"]))
    assert len(plan["entries"]) == 8 and plan["ready"] == 8 and plan["items"] == (4 + 2) * 2 * 2
    assert [e["model"] for e in plan["entries"]] == ["knowline"] * 4 + ["gliclass"] * 4              # one model finishes before the next loads


def test_incompatible_combinations_explain_themselves(studio, tmp_path):
    doc, tags = text(studio), rubric(studio, "Topics", "tags", "Which topics?")
    plan = studio.call("batch_plan", request([doc], [tags], ["knowline", "clap", "siglip"]))
    states = {e["model"]: e for e in plan["entries"]}
    assert states["knowline"]["state"] == "waiting" and states["clap"]["state"] == "blocked" and "cannot judge" in states["clap"]["reason"]
    assert states["siglip"]["state"] == "blocked" and "Download" in states["siglip"]["reason"]


def test_a_selection_must_name_something(studio):
    for payload in ({"sources": [], "rubrics": ["x"], "models": ["knowline"]}, {"sources": [{"ids": ["x"]}], "rubrics": [], "models": ["knowline"]}, {"sources": [{"ids": ["x"]}], "rubrics": ["x"], "models": []}):
        with pytest.raises(ValueError, match="Choose at least one"):
            studio.call("batch_plan", payload)


def test_settings_are_checked():
    with pytest.raises(ValueError):
        clean_settings({"size": 0})
    with pytest.raises(ValueError):
        clean_settings({"unit": "lines"})
    assert clean_settings({})["unit"] == "paragraphs"


def test_groups_become_one_source(studio):
    a, b = text(studio), text(studio, "b.txt", 2)
    plan = studio.call("batch_plan", {"sources": [{"ids": [a["id"], b["id"]], "name": "Both"}], "rubrics": [rubric(studio)["id"]], "models": ["knowline"], "settings": {}})
    assert plan["entries"][0]["source"] == "Both" and plan["entries"][0]["items"] == 6


def test_a_batch_saves_ordinary_traceable_runs(studio):
    doc, r = text(studio), rubric(studio)
    batch = studio.call("batch_start", {**request([doc], [r], ["knowline", "gliclass"]), "name": "Pilot"})
    done = await_batch(studio, batch)
    assert done["status"] == "complete" and done["name"] == "Pilot" and done["counts"]["done"] == 2
    runs = [studio.jobs[e["run_id"]] for e in done["entries"]]
    assert {j["config"]["model"] for j in runs} == {"knowline", "gliclass"} and all(j["config"]["rubric_id"] == r["id"] and j["config"]["rubric_version"] == 1 and len(j["results"]) == 4 for j in runs)
    assert studio.call("db_compare", {"runs": [j["id"] for j in runs]})["statistics"]["pairs"][0]["agreement"] == 1


def test_finished_work_is_skipped(studio):
    doc, r = text(studio), rubric(studio)
    await_batch(studio, studio.call("batch_start", request([doc], [r], ["knowline"])))
    plan = studio.call("batch_plan", request([doc], [r], ["knowline", "gliclass"]))
    states = {e["model"]: e["state"] for e in plan["entries"]}
    assert states == {"knowline": "skipped", "gliclass": "waiting"} and plan["skipped"] == 1
    assert studio.call("batch_plan", request([doc], [r], ["knowline"], rerun=True))["ready"] == 1


def test_changing_the_wording_or_chunks_runs_again(studio):
    doc, r = text(studio), rubric(studio)
    await_batch(studio, studio.call("batch_start", request([doc], [r], ["knowline"])))
    assert studio.call("batch_plan", request([doc], [r], ["knowline"], size=2))["ready"] == 1
    newer = studio.call("rubric_save", {"id": r["id"], "name": "Tension", "mode": "ordinal", "instructions": "How tense is this really?", "options": copy.deepcopy(LEVELS)})
    assert studio.call("batch_plan", request([doc], [newer], ["knowline"]))["entries"][0]["version"] == 2
    assert studio.call("batch_plan", request([doc], [newer], ["knowline"]))["ready"] == 1


def test_new_labels_change_what_counts_as_finished(studio):
    doc, r = text(studio), rubric(studio)
    await_batch(studio, studio.call("batch_start", request([doc], [r], ["knowline"], use_examples=True)))
    config = {**copy.deepcopy(DEFAULT_CONFIG), "mode": "ordinal", "instructions": "How tense?", "options": copy.deepcopy(LEVELS), "rubric_id": r["id"]}
    studio.call("label_item", {"document_id": doc["id"], "start": 0, "end": 5, "label": "High", "config": config})
    assert studio.call("batch_plan", request([doc], [r], ["knowline"], use_examples=True))["ready"] == 1
    assert studio.call("batch_plan", request([doc], [r], ["knowline"], use_examples=False))["ready"] == 0     # the earlier run had no examples either


def test_one_failure_does_not_stop_the_rest(studio):
    studio.models.failing = {"gliclass"}
    done = await_batch(studio, studio.call("batch_start", request([text(studio)], [rubric(studio)], ["knowline", "gliclass", "nli"])))
    states = {e["model"]: e for e in done["entries"]}
    assert states["knowline"]["state"] == states["nli"]["state"] == "done" and states["gliclass"]["state"] == "failed" and "cannot load" in states["gliclass"]["reason"]
    assert done["status"] == "complete" and "1 failed run" in done["message"]


def test_nothing_else_runs_during_a_batch(studio):
    studio.models.delay = .03
    doc, r = text(studio, n=12), rubric(studio)
    batch = studio.call("batch_start", request([doc], [r], ["knowline", "gliclass"]))
    for method, payload in (("start", {"document_id": doc["id"], "config": DEFAULT_CONFIG}), ("trial", {"document_id": doc["id"], "config": DEFAULT_CONFIG})):
        with pytest.raises(ValueError, match="batch"):
            studio.call(method, payload)
    with pytest.raises(ValueError, match="already running"):
        studio.call("batch_start", request([doc], [r], ["knowline"]))
    studio.call("batch_stop", {"id": batch["id"]})
    await_batch(studio, batch)


def test_pause_and_resume_continue_where_they_stopped(studio):
    studio.models.delay = .03
    doc, r = text(studio, n=10), rubric(studio)
    batch = studio.call("batch_start", request([doc], [r], ["knowline", "gliclass"]))
    while not studio.call("batch_status")["entries"][0]["done"]:
        time.sleep(.01)
    studio.call("batch_pause")
    paused = await_batch(studio, batch, ("paused",))
    first = paused["entries"][0]
    assert first["state"] == "paused" and 0 < first["done"] < 10 and paused["entries"][1]["state"] == "waiting" and studio.call("batch_status")["id"] == batch["id"]
    studio.models.delay = 0
    studio.call("batch_resume", {"id": batch["id"]})
    done = await_batch(studio, batch, ("complete",))
    assert done["counts"]["done"] == 2 and len(studio.jobs[first["run_id"]]["results"]) == 10


def test_pausing_a_run_during_a_batch_pauses_the_batch(studio):
    studio.models.delay = .03
    batch = studio.call("batch_start", request([text(studio, n=10)], [rubric(studio)], ["knowline"]))
    while not studio.call("batch_status")["entries"][0]["run_id"]:
        time.sleep(.01)
    studio.call("pause", {"id": studio.call("batch_status")["entries"][0]["run_id"]})
    assert await_batch(studio, batch, ("paused",))["status"] == "paused"
    studio.call("batch_stop", {"id": batch["id"]})


def test_stopping_keeps_finished_runs(studio):
    studio.models.delay = .03
    doc, r = text(studio, n=8), rubric(studio)
    batch = studio.call("batch_start", request([doc], [r], ["knowline", "gliclass"]))
    while not studio.call("batch_status")["entries"][0]["done"]:
        time.sleep(.01)
    studio.call("batch_stop", {"id": batch["id"]})
    done = await_batch(studio, batch, ("stopped",))
    assert done["status"] == "stopped" and {e["state"] for e in done["entries"]} <= {"stopped", "done"} and done["entries"][1]["state"] == "stopped"
    assert studio.jobs[done["entries"][0]["run_id"]]["results"]


def test_a_batch_interrupted_by_closing_judy_can_resume(studio, tmp_path):
    studio.models.delay = .05
    batch = studio.call("batch_start", request([text(studio, n=8)], [rubric(studio)], ["knowline"]))
    while not studio.call("batch_status")["entries"][0]["done"]:
        time.sleep(.01)
    saved = json.loads((tmp_path / "batches.json").read_text(encoding="utf-8"))
    studio.batches.request = "pause"
    await_batch(studio, batch, ("paused",))
    saved["items"][0].update(status="running")
    saved["items"][0]["entries"][0]["state"] = "running"
    (tmp_path / "batches.json").write_text(json.dumps(saved), encoding="utf-8")
    again = Studio(tmp_path)
    again.models = Engine()
    try:
        status = again.call("batch_status")
        assert status["status"] == "paused" and "closed" in status["message"] and status["entries"][0]["state"] == "paused"
        assert again.call("batch_resume", {"id": batch["id"]})["status"] == "running"
        assert await_batch(again, batch, ("complete",))["counts"]["done"] == 1
    finally:
        again.close()


def test_saving_from_several_threads_at_once_is_safe(studio, tmp_path):
    problems = []
    def save():
        try:
            for _ in range(60):
                studio.batches._write()
        except OSError as exc:
            problems.append(exc)
    def read():
        for _ in range(200):
            try:
                (tmp_path / "batches.json").read_bytes()
            except OSError:
                pass
    threads = [threading.Thread(target=save) for _ in range(4)] + [threading.Thread(target=read)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(30)
    assert not problems and json.loads((tmp_path / "batches.json").read_text(encoding="utf-8"))["version"] == 1


def test_a_file_held_open_briefly_is_still_saved(tmp_path, monkeypatch):
    source, target, calls = tmp_path / "a.tmp", tmp_path / "a.json", []
    source.write_text("new")
    real = os.replace
    def busy(a, b):
        calls.append(a)
        if len(calls) < 3:
            raise PermissionError("in use")
        real(a, b)
    monkeypatch.setattr(os, "replace", busy)
    monkeypatch.setattr(safe_files, "WAIT", 0)
    safe_files.replace_file(source, target)
    assert len(calls) == 3 and target.read_text() == "new"


def test_a_file_that_stays_locked_reports_the_problem(tmp_path, monkeypatch):
    def busy(a, b):
        raise PermissionError("in use")
    monkeypatch.setattr(os, "replace", busy)
    monkeypatch.setattr(safe_files, "WAIT", 0)
    with pytest.raises(PermissionError):
        safe_files.replace_file(tmp_path / "a.tmp", tmp_path / "a.json")


def test_time_estimates_come_from_earlier_runs(studio):
    doc, r = text(studio, n=4), rubric(studio)
    assert studio.call("batch_plan", request([doc], [r], ["knowline"]))["unknown"] == 1
    studio.jobs[next(iter(await_batch(studio, studio.call("batch_start", request([doc], [r], ["knowline"])))["entries"]))["run_id"]]["elapsed_seconds"] = 2.0
    plan = studio.call("batch_plan", request([text(studio, "b.txt", 8)], [r], ["knowline"]))
    assert plan["seconds"] == pytest.approx(4.0) and plan["unknown"] == 0


def test_nothing_is_sent_to_a_service_without_agreement(studio):
    key = studio.call("register_model", {"adapter": "openai", "source": "endpoint", "url": "https://api.example.test/v1", "model": "m", "name": "Remote", "api_key": ""})
    payload = request([text(studio)], [rubric(studio)], [key])
    plan = studio.call("batch_plan", payload)
    assert plan["network"][0]["host"] == "api.example.test" and plan["network"][0]["items"] == 4
    with pytest.raises(ValueError, match="Confirm sending items to api.example.test"):
        studio.call("batch_start", payload)
    with pytest.raises(ValueError, match="Confirm sending"):
        studio.call("batch_start", {**payload, "allow_hosts": ["other.example.test"]})
    assert studio.call("batches") == [] and not studio.jobs


def test_a_run_finished_during_a_pause_is_not_repeated(studio):
    studio.models.delay = .03
    batch = studio.call("batch_start", request([text(studio, n=6)], [rubric(studio)], ["knowline"]))
    while not studio.call("batch_status")["entries"][0]["done"]:
        time.sleep(.01)
    studio.call("batch_pause")
    run = await_batch(studio, batch, ("paused",))["entries"][0]["run_id"]
    studio.models.delay = 0
    studio.call("resume", {"id": run})
    while studio.jobs[run]["status"] != "complete":
        time.sleep(.01)
    studio.call("batch_resume", {"id": batch["id"]})
    done = await_batch(studio, batch, ("complete",))
    assert done["entries"][0]["run_id"] == run and done["counts"]["done"] == 1 and len(studio.jobs) == 1


def test_batches_have_a_size_limit(studio):
    docs = [text(studio, f"{k}.txt", 1) for k in range(MAX_RUNS // 2 + 1)]
    with pytest.raises(ValueError, match="up to 200"):
        studio.call("batch_plan", request(docs, [rubric(studio)], ["knowline", "gliclass"]))
