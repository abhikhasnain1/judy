"""The model scorecard: scoring models against your labels and estimating how many found items are right."""
import csv
import io
import json
import time
import uuid

import pytest

from studio.core import Studio
from studio.documents import assemble
from studio.rubrics import rubric_key
from studio.scorecard import MIN_CHECKS, MIN_ITEMS, PER_BAND, band_edges, band_of, calibration, estimate, sign_test, single_choice, suggest, tag_choice, wilson

OPTIONS = [{"label": "Low", "description": ""}, {"label": "Mid", "description": ""}, {"label": "High", "description": ""}]


class Engine:
    device, limit, batching, loaded = "test", 10_000, None, None

    def status(self):
        return []

    def close(self):
        pass


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    yield s
    s.close()


def source(studio, n=20):
    return studio.save_document(assemble("a.txt", [{"text": f"Passage number {k} is here.", "page": None} for k in range(n)]))


def config(model="one", mode="ordinal", version=1, examples=()):
    return {"name": "Mood", "mode": mode, "options": OPTIONS, "model": model, "unit": "paragraphs", "size": 1, "context": 0, "instructions": "Rate it.", "rubric_version": version, "examples": list(examples)}


def run(studio, doc, answers, model="one", created=None, **options):
    """Save a finished run answering each item with the given label number."""
    chunks = studio._chunks(doc, {"unit": "paragraphs", "size": 1})
    results = [{"index": i, "label_index": a, "probabilities": [.8 if k == a else .1 for k in range(3)], "certainty": .8} for i, a in enumerate(answers)]
    job = {"id": uuid.uuid4().hex, "document_id": doc["id"], "document_name": doc["name"], "config": config(model, **options), "chunks": chunks, "results": results, "status": "complete", "created": created or time.time(), "model_name": model.title(), "modality": "text"}
    studio.jobs[job["id"]] = job
    return job


def label(studio, doc, answers, mode="ordinal", tags=None):
    chunks = studio._chunks(doc, {"unit": "paragraphs", "size": 1})
    from studio.core import item_key
    before = studio._labels()
    items = [{"id": f"label{len(before) + i}", "item": item_key(doc["id"], chunks[i]["start"], chunks[i]["end"], None), "rubric": rubric_key(config(mode=mode)), "rubric_id": None, "document_id": doc["id"], "document_name": doc["name"], "text": chunks[i]["text"],
              "start": chunks[i]["start"], "end": chunks[i]["end"], "image": None, "label": OPTIONS[a]["label"], "created": 1.0, **({"tags": tags[i]} if tags else {})} for i, a in enumerate(answers)]
    studio._save_labels(before + items)


def report(studio):
    return studio.call("score_report", {"rubric": studio.call("score_list")["rubrics"][0]["id"]})


def row(truth, pick, certainty=.8):
    return {"truth": truth, "pick": pick, "certainty": certainty, "text": "t", "image": None, "source": "s", "run": "r", "index": 0, "probabilities": [certainty]}


def test_the_likely_range_is_honest_about_small_samples():
    low, high = wilson(8, 10)
    assert round(low, 2) == .49 and round(high, 2) == .94
    assert wilson(0, 0) == (None, None) and wilson(10, 10)[1] == 1


def test_a_lopsided_split_is_unlikely_to_be_luck():
    assert sign_test(6, 0) == .03125 and sign_test(3, 3) == 1 and sign_test(0, 0) == 1


def test_each_label_gets_its_own_measures():
    m = single_choice([row(2, 2), row(2, 2), row(2, 1), row(0, 0), row(0, 1), row(1, 1)], ["Low", "Mid", "High"], True)
    assert m["right"] == 4 and m["confusion"] == [[1, 1, 0], [0, 1, 0], [0, 1, 2]] and m["baseline_label"] == "High" and m["baseline"] == .5
    mid = m["labels"][1]
    assert mid["precision"] == 1 / 3 and mid["recall"] == 1 and mid["f1"] == .5 and m["within_one"] == 1 and m["mean_error"] == pytest.approx(2 / 6)


def test_agreement_beyond_chance_needs_more_than_one_answer():
    assert single_choice([row(1, 1), row(1, 1)], ["Low", "Mid", "High"], False)["kappa"] is None


def test_the_biggest_misses_come_first():
    m = single_choice([row(0, 1, .6), row(0, 2, .95), row(1, 1, .99)], ["Low", "Mid", "High"], False)
    assert [x["certainty"] for x in m["mistakes"]] == [.95, .6] and m["mistakes"][0]["yours"] == "Low" and m["mistakes"][0]["model"] == "High"


def test_confidence_is_compared_with_real_results():
    assert calibration([(.9, 1)] * 15 + [(.9, 0)] * 15, (0, .5, 1.0001))["trust"] == "overconfident"
    assert calibration([(.6, 1)] * 30, (0, .5, 1.0001))["trust"] == "underconfident"
    assert calibration([(.8, 1)] * 24 + [(.8, 0)] * 6, (0, .5, 1.0001))["trust"] == "matches"
    assert calibration([(.9, 0)] * 5, (0, .5, 1.0001))["trust"] == "unknown"


def test_tags_are_scored_one_tag_at_a_time():
    rows = [{**row(0, 0), "truth": {0, 1}, "pick": {0}, "probabilities": [.9, .2, .1]}, {**row(0, 0), "truth": {2}, "pick": {2}, "probabilities": [.1, .1, .8]}]
    m = tag_choice(rows, ["A", "B", "C"])
    assert m["accuracy"] == .5 and m["overlap"] == .75 and m["labels"][1]["recall"] == 0 and m["labels"][0]["precision"] == 1 and m["mistakes"][0]["yours"] == "A, B"


def test_too_few_labels_draw_no_conclusion(studio):
    doc = source(studio)
    run(studio, doc, [0] * 20)
    label(studio, doc, [0] * (MIN_ITEMS - 3))
    out = report(studio)
    assert out["verdict"]["kind"] == "few" and "3 more" in out["verdict"]["text"] and out["entries"][0]["beats_guessing"] is None


def test_no_labels_are_explained(studio):
    run(studio, source(studio), [0] * 20)
    assert report(studio)["verdict"]["kind"] == "none"


def test_one_model_gets_a_range_and_a_guessing_warning(studio):
    doc = source(studio)
    run(studio, doc, [0] * 20)
    label(studio, doc, [0] * 12)
    out = report(studio)
    assert out["verdict"]["kind"] == "one" and out["entries"][0]["metrics"]["accuracy"] == 1 and "not clearly better" in out["verdict"]["text"] and out["unscored"] == 0


def test_a_clear_winner_is_named(studio):
    doc = source(studio)
    truth = [0, 1, 2, 0] * 5
    run(studio, doc, truth, "good")
    run(studio, doc, [(t + 1) % 3 for t in truth[:10]] + truth[10:], "weak")
    label(studio, doc, truth)
    out = report(studio)
    assert out["verdict"]["kind"] == "best" and out["entries"][0]["model"] == "good" and "right on 10" in out["verdict"]["text"] and out["entries"][1]["shared"] == {"items": 20, "right": 10, "accuracy": .5}


def test_a_close_race_is_called_too_close(studio):
    doc = source(studio)
    truth = [0, 1, 2, 0] * 5
    run(studio, doc, [(truth[0] + 1) % 3] + truth[1:], "a")
    run(studio, doc, truth[:1] + [(truth[1] + 1) % 3] + truth[2:], "b")
    label(studio, doc, truth)
    assert report(studio)["verdict"]["kind"] == "tie"


def test_models_need_shared_items_to_be_compared(studio):
    first, second = source(studio), studio.save_document(assemble("b.txt", [{"text": f"Other text {k} here.", "page": None} for k in range(20)]))
    run(studio, first, [0] * 20, "a")
    run(studio, second, [0] * 20, "b")
    label(studio, first, [0] * 15)
    label(studio, second, [0] * 15)
    out = report(studio)
    assert len(out["entries"]) == 2 and out["entries"][0]["shared"]["items"] == 0 and out["verdict"]["kind"] == "few" and "share only 0" in out["verdict"]["text"]


def test_labels_that_guided_a_run_are_left_out(studio):
    doc = source(studio)
    run(studio, doc, [0] * 20, examples=[{"id": "label0"}, {"id": "label1"}])
    label(studio, doc, [0] * 12)
    assert report(studio)["entries"][0]["metrics"]["items"] == 10


def test_the_newest_result_counts_when_a_model_runs_twice(studio):
    doc = source(studio)
    run(studio, doc, [1] * 20, created=1)
    newest = run(studio, doc, [0] * 20, created=2)
    label(studio, doc, [0] * 12)
    entry = report(studio)["entries"][0]
    assert entry["metrics"]["accuracy"] == 1 and entry["runs"] == 2 and newest["id"]


def test_rubric_versions_are_scored_separately(studio):
    doc = source(studio)
    run(studio, doc, [1] * 20, version=1, created=1)
    run(studio, doc, [0] * 20, version=2, created=2)
    label(studio, doc, [0] * 12)
    assert [e["name"] for e in report(studio)["entries"]] == ["One · v2", "One · v1"]


def test_the_scorecard_exports_overall_and_label_rows(studio):
    doc = source(studio)
    run(studio, doc, [0, 1, 2, 0] * 5)
    label(studio, doc, [0, 1, 2, 1] * 5)
    raw, extension = studio.scorecard.export({"rubric": studio.call("score_list")["rubrics"][0]["id"]})
    rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
    assert extension == "csv" and len(rows) == 4 and rows[0]["level"] == "overall" and float(rows[0]["agreement"]) == .75 and rows[2]["label"] == "Mid"


# --- spot checks ---------------------------------------------------------------------------------------
def test_scores_fall_into_confidence_bands():
    edges = band_edges(.2)
    assert edges[0] == .2 and band_of(.2, edges) == 0 and band_of(.3, edges) == 1 and band_of(.95, edges) == 7 and band_of(1, edges) == 7


def test_the_estimate_weights_each_band_by_how_many_findings_it_holds():
    curve = estimate([(100, 2, 10), (0, 0, 0), (20, 9, 10)], [.2, .3, .4, 1.0001])
    assert curve[0]["right"] == pytest.approx((20 + 18) / 120) and curve[-1]["right"] == .9 and curve[-1]["kept"] == pytest.approx(18 / 38) and curve[0]["found"] == 120 and curve[-1]["found"] == 20


def test_a_cutoff_above_an_unchecked_band_stays_unknown():
    curve = estimate([(10, 5, 5), (10, 0, 0), (10, 5, 5)], [.2, .3, .4, 1.0001])
    assert curve[0]["right"] is None and curve[1]["right"] is None and curve[2]["right"] == 1


def test_checking_every_finding_leaves_no_margin():
    assert estimate([(5, 4, 5)], [.2, 1.0001])[0]["margin"] == 0


def test_a_cutoff_is_only_suggested_with_enough_checks():
    curve = [{"cutoff": .2, "right": .5}, {"cutoff": .5, "right": .85}, {"cutoff": .8, "right": .95}]
    assert suggest(curve, MIN_CHECKS - 1) is None and suggest(curve, MIN_CHECKS)["cutoff"] == .5 and suggest(curve[:1], MIN_CHECKS) is None


def text_search(studio, tmp_path, spans=40):
    (tmp_path / "models" / "gliner-medium").mkdir(parents=True, exist_ok=True)
    meta = {"id": "abc123", "created": 1.0, "document_id": source(studio)["id"], "document_name": "a.txt", "modality": "text", "names": ["person", "place"], "model": "GLiNER", "status": "complete", "message": "", "total": 20, "cutoff": .5, "hidden": []}
    studio.mentions._save(meta)
    rows = [{"index": k % 20, "spans": []} for k in range(20)]
    for k in range(spans):
        rows[k % 20]["spans"].append({"n": k % 2, "score": round(.25 + .7 * k / spans, 3), "start": 0, "end": 7})
    (studio.mentions.root / "abc123.items.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return {"kind": "mentions", "id": "abc123"}


def test_a_spot_check_shows_the_finding_in_context(studio, tmp_path):
    state = studio.call("score_check", text_search(studio, tmp_path))
    assert state["findings"] == 40 and state["checked"] == 0 and state["item"]["match"] == "Passage" and state["item"]["name"] in ("person", "place") and "number" in state["item"]["after"]


def test_the_sample_is_spread_across_confidence_levels(studio, tmp_path):
    search, seen = text_search(studio, tmp_path), set()
    edges = band_edges(.2)
    state = studio.call("score_check", search)
    for _ in range(6):
        seen.add(band_of(state["item"]["score"], edges))
        state = studio.call("score_mark", {**search, "key": state["item"]["key"], "right": True})
    assert len(seen) == 6 and state["checked"] == 6


def test_marks_survive_and_can_be_undone(studio, tmp_path):
    search = text_search(studio, tmp_path)
    key = studio.call("score_check", search)["item"]["key"]
    assert studio.call("score_mark", {**search, "key": key, "right": False})["checked"] == 1
    assert studio.call("score_check", search)["item"]["key"] != key and sum(k["checked"] for k in studio.call("score_check", search)["kinds"]) == 1
    assert studio.call("score_mark", {**search, "key": key, "undo": True})["checked"] == 0


def test_cant_tell_is_not_counted_and_does_not_come_back(studio, tmp_path):
    search = text_search(studio, tmp_path)
    key = studio.call("score_check", search)["item"]["key"]
    state = studio.call("score_mark", {**search, "key": key, "right": None})
    assert state["checked"] == 0 and state["item"]["key"] != key


def test_a_finding_from_elsewhere_is_refused(studio, tmp_path):
    search = text_search(studio, tmp_path)
    with pytest.raises(ValueError, match="no longer part"):
        studio.call("score_mark", {**search, "key": "99:99", "right": True})
    with pytest.raises(ValueError, match="right or wrong"):
        studio.call("score_mark", {**search, "key": studio.call("score_check", search)["item"]["key"], "right": "yes"})


def test_the_sample_ends_when_every_band_is_checked(studio, tmp_path):
    search = text_search(studio, tmp_path, 8)
    state = studio.call("score_check", search)
    assert state["goal"] == 8 <= PER_BAND * 8
    while state["item"]:
        state = studio.call("score_mark", {**search, "key": state["item"]["key"], "right": True})
    assert state["checked"] == 8 and state["curve"][0]["right"] == 1


def test_checks_are_kept_apart_from_saved_searches(studio, tmp_path):
    search = text_search(studio, tmp_path)
    studio.call("score_mark", {**search, "key": studio.call("score_check", search)["item"]["key"], "right": True})
    assert [s["id"] for s in studio.call("mentions_list")] == ["abc123"] and studio.call("score_list")["searches"][0]["checked"] == 1
