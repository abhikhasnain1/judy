"""Finding things in text: long passages, saving every finding, changing the cutoff later, stopping, resuming and exporting."""
import csv
import io
import json
import time

import pytest

from studio.core import Studio
from studio.documents import assemble
from studio.mentions import visible
from studio.recognize import SHARED, WINDOW, WORD, tidy, wanted, windows
from studio.worker import Engines

TEXT = "Mara met Oskar in Riga."


class Engine:
    device, limit, batching, loaded = "test", 10_000, None, None
    delay = 0.0

    def __init__(self):
        self.seen = []

    def mentions(self, texts, names):
        time.sleep(self.delay)
        self.seen += texts
        out = []
        for text in texts:
            spans = [{"n": 0, "score": .9, "start": 0, "end": 4}, {"n": len(names) - 1, "score": .3, "start": 18, "end": 22}] if text.startswith("Mara") else []
            out.append({"spans": spans})
        return out

    def status(self):
        return []

    def close(self):
        pass


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    (tmp_path / "models" / "gliner-medium").mkdir(parents=True, exist_ok=True)
    (tmp_path / "models" / "gliner-medium" / "ready.json").write_text("{}")
    yield s
    s.close()


def book(studio, n=6):
    return studio.save_document(assemble("book.txt", [{"text": TEXT if k % 2 == 0 else f"Nothing happens in part {k}.", "page": None} for k in range(n)]))


def settle(studio):
    for _ in range(600):
        if studio.call("task_status")["status"] in ("complete", "error", "cancelled"):
            return
        time.sleep(.01)
    raise AssertionError("search did not finish")


def find(studio, doc, names=("person", "place")):
    started = studio.call("mentions_start", {"source": {"ids": [doc["id"]], "name": doc["name"]}, "names": list(names)})
    settle(studio)
    return started["set"]


def test_short_text_is_read_in_one_window():
    assert windows("One two three.") == [(0, 14)] and windows("   ") == []


def test_long_text_is_read_in_overlapping_windows_that_reach_the_end():
    text = " ".join(f"word{k}" for k in range(WINDOW * 3))
    places = windows(text)
    assert len(places) > 3 and places[0][0] == 0 and places[-1][1] == len(text)
    for (_, first_end), (second_start, _) in zip(places, places[1:]):
        assert second_start < first_end and len(WORD.findall(text[second_start:first_end])) == SHARED
    assert all(len(WORD.findall(text[a:b])) <= WINDOW for a, b in places)


def test_repeats_from_overlapping_windows_are_removed():
    kept = tidy([{"n": 0, "score": .5, "start": 0, "end": 9}, {"n": 0, "score": .9, "start": 4, "end": 9}, {"n": 0, "score": .9, "start": 4, "end": 9}, {"n": 1, "score": .4, "start": 4, "end": 9}])
    assert [(k["n"], k["score"]) for k in kept] == [(0, .9), (1, .4)]


def test_pronouns_are_left_out_unless_asked_for():
    assert not wanted("He", "person") and not wanted(" no one ", "person") and wanted("Mara", "person") and wanted("her brother", "person") and wanted("she", "pronoun")


def test_only_helpers_holding_a_model_are_cleared_between_batches(tmp_path):
    class Helper:
        def __init__(self, model):
            self.model, self.cleared = model, 0

        def unload(self):
            self.model, self.cleared = None, self.cleared + 1

    engines = Engines(tmp_path)
    engines.embedder, engines.detector, engines.recognizer = Helper(None), Helper("loaded"), Helper("loaded")
    for _ in range(3):
        engines._make_room(engines.recognizer)
    assert (engines.embedder.cleared, engines.detector.cleared, engines.recognizer.cleared) == (0, 1, 0)


def test_the_more_confident_finding_wins_where_two_overlap():
    spans = [{"n": 0, "score": .6, "start": 0, "end": 9}, {"n": 1, "score": .8, "start": 4, "end": 9}, {"n": 1, "score": .3, "start": 12, "end": 15}]
    assert [s["n"] for s in visible(spans, .5)] == [1]
    assert [s["n"] for s in visible(spans, .5, [1])] == [0]


def test_every_passage_is_read_and_findings_are_saved(studio):
    id = find(studio, book(studio))
    found = studio.call("mentions_get", {"id": id})
    assert found["status"] == "complete" and found["searched"] == 6 and len(found["items"]) == 3 and found["items"][0]["text"] == TEXT
    assert studio.call("mentions_list")[0]["id"] == id and studio.call("status")["text_finder_ready"]


def test_the_cutoff_changes_without_reading_again(studio):
    id = find(studio, book(studio))
    before = len(studio.models.seen)
    studio.call("mentions_settings", {"id": id, "cutoff": .25, "hidden": [1]})
    saved = studio.call("mentions_get", {"id": id})
    assert saved["cutoff"] == .25 and saved["hidden"] == [1] and len(studio.models.seen) == before


def test_only_text_can_be_searched(studio):
    doc = studio.save_document({"name": "photos", "modality": "images", "words": 0, "text": "", "blocks": [], "paginated": False, "items": [{"name": "a.png", "image": "a.png"}]})
    with pytest.raises(ValueError, match="text files"):
        studio.call("mentions_start", {"source": {"ids": [doc["id"]], "name": "a"}, "names": ["person"]})


def test_a_missing_model_is_explained(studio, tmp_path):
    (tmp_path / "models" / "gliner-medium" / "ready.json").unlink()
    with pytest.raises(ValueError, match="Download GLiNER"):
        find(studio, book(studio))


def test_stopping_keeps_finished_passages_and_resume_continues(studio):
    studio.models.delay = .04
    doc = book(studio, 80)
    started = studio.call("mentions_start", {"source": {"ids": [doc["id"]], "name": "a"}, "names": ["person"]})
    while not studio.call("task_status")["done"]:
        time.sleep(.005)
    studio.call("task_stop")
    settle(studio)
    stopped = studio.call("mentions_get", {"id": started["set"]})
    assert stopped["status"] == "stopped" and 0 < stopped["searched"] < 80
    studio.models.delay, studio.models.seen = 0, []
    studio.call("mentions_resume", {"id": started["set"]})
    settle(studio)
    done = studio.call("mentions_get", {"id": started["set"]})
    assert done["status"] == "complete" and done["searched"] == 80 and len(studio.models.seen) == 80 - stopped["searched"]


def test_a_search_that_cannot_start_leaves_nothing_behind(studio, monkeypatch):
    doc = book(studio)
    def busy(*_):
        raise ValueError("Wait for the current analysis to finish, or pause it.")
    monkeypatch.setattr(studio.tasks, "start", busy)
    with pytest.raises(ValueError, match="Wait for"):
        studio.call("mentions_start", {"source": {"ids": [doc["id"]], "name": "a"}, "names": ["person"]})
    assert studio.call("mentions_list") == []


def test_a_resume_that_cannot_start_stays_stopped(studio, monkeypatch, tmp_path):
    id = find(studio, book(studio))
    path = tmp_path / "mentions" / f"{id}.json"
    path.write_text(json.dumps({**json.loads(path.read_text(encoding="utf-8")), "status": "stopped", "message": "Stopped early."}), encoding="utf-8")
    def busy(*_):
        raise ValueError("Wait for the current analysis to finish, or pause it.")
    monkeypatch.setattr(studio.tasks, "start", busy)
    with pytest.raises(ValueError, match="Wait for"):
        studio.call("mentions_resume", {"id": id})
    saved = studio.call("mentions_get", {"id": id})
    assert saved["status"] == "stopped" and saved["message"] == "Stopped early."


def test_many_very_fast_searches_all_finish_as_complete(studio):
    doc = book(studio, 2)
    for _ in range(60):
        assert studio.call("mentions_get", {"id": find(studio, doc)})["status"] == "complete"


def test_csv_export_follows_what_is_showing(studio):
    id = find(studio, book(studio, 1))
    studio.call("mentions_settings", {"id": id, "cutoff": .25})
    rows = list(csv.reader(io.StringIO(studio.mentions.export({"id": id, "format": "csv"})[0].decode("utf-8-sig"))))
    assert len(rows) == 3 and rows[1][2:4] == ["person", "Mara"] and rows[2][2:4] == ["place", "Riga"] and "Oskar" in rows[1][7]
    studio.call("mentions_settings", {"id": id, "hidden": [0]})
    assert len(list(csv.reader(io.StringIO(studio.mentions.export({"id": id, "format": "csv"})[0].decode("utf-8-sig"))))) == 2


def test_json_export_uses_the_cutoff(studio):
    id = find(studio, book(studio, 3))
    raw, extension = studio.mentions.export({"id": id, "format": "json"})
    body = json.loads(raw)
    assert extension == "json" and body["looked_for"] == ["person", "place"] and [p["passage"] for p in body["passages"]] == [1, 3]
    assert body["passages"][0]["found"] == [{"kind": "person", "text": "Mara", "confidence": .9, "start": 0, "end": 4}]


def test_passages_with_findings_can_become_a_new_file(studio):
    id = find(studio, book(studio, 4))
    kept = studio.call("mentions_keep", {"id": id, "name": "People"})
    assert kept["name"] == "People" and kept["text"].count("Mara") == 2 and "Nothing" not in kept["text"]
    studio.call("mentions_settings", {"id": id, "hidden": [0, 1]})
    with pytest.raises(ValueError, match="No passages"):
        studio.call("mentions_keep", {"id": id})
