"""Object finding: naming objects, saving every box, changing the cutoff later, stopping, resuming and exporting."""
import csv
import io
import json
import threading
import time

import pytest

from studio.core import Studio
from studio.detect import overlap, prompt_for, suppress, tokens_for
from studio.objects import NAMES_MAX, clean_names, shown


class Engine:
    device, limit, batching, loaded = "test", 10_000, None, None
    delay = 0.0

    def __init__(self):
        self.seen = []
        self.started = threading.Event()

    def detect(self, paths, names):
        self.started.set()
        time.sleep(self.delay)
        self.seen += paths
        out = []
        for path in paths:
            if "broken" in path:
                out.append({"size": None, "boxes": [], "error": "This picture could not be read."})
            else:
                out.append({"size": [200, 100], "boxes": [{"n": 0, "score": .9, "box": [.1, .2, .5, .6]}, {"n": len(names) - 1, "score": .2, "box": [.5, .5, 1, 1]}]})
        return out

    def status(self):
        return []

    def close(self):
        pass


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    (tmp_path / "models" / "grounding-dino").mkdir(parents=True, exist_ok=True)
    (tmp_path / "models" / "grounding-dino" / "ready.json").write_text("{}")
    yield s
    s.close()


def pictures(studio, n=6, modality="images"):
    return studio.save_document({"name": "photos", "modality": modality, "words": 0, "text": "", "blocks": [], "paginated": False, "items": [{"name": f"p{k}.png", "image": f"set/p{k}.png", "timestamp": k * 2} for k in range(n)]})


def find(studio, doc, names=("car", "dog")):
    started = studio.call("objects_start", {"source": {"ids": [doc["id"]], "name": doc["name"]}, "names": list(names)})
    settle(studio)
    return started["set"]


def settle(studio):
    for _ in range(600):
        if studio.call("task_status")["status"] in ("complete", "error", "cancelled"):
            return studio.call("task_status")
        time.sleep(.01)
    raise AssertionError("search did not finish")


def test_names_are_tidied():
    assert clean_names([" Red  Car. ", "red car", "DOG", ""]) == ["red car", "dog"]
    for bad, message in (([], "at least one"), ([f"o{k}" for k in range(NAMES_MAX + 1)], "up to 20"), (["x" * 61], "under 60")):
        with pytest.raises(ValueError, match=message):
            clean_names(bad)


def test_each_name_is_found_in_the_prompt():
    text, places = prompt_for(["Red Car", "dog"])
    assert text == "red car. dog." and [text[a:b] for a, b in places] == ["red car", "dog"]
    assert tokens_for(places, [(0, 0), (0, 3), (4, 7), (7, 8), (9, 12), (12, 13), (0, 0)]) == [[1, 2], [4]]


def test_duplicate_boxes_for_one_object_are_removed():
    a, b, c = [0, 0, .5, .5], [.01, .01, .5, .5], [.6, .6, .9, .9]
    assert overlap(a, a) == 1 and overlap(a, c) == 0
    kept = suppress([{"n": 0, "score": .5, "box": b}, {"n": 0, "score": .9, "box": a}, {"n": 1, "score": .4, "box": b}, {"n": 0, "score": .3, "box": c}])
    assert [(k["n"], k["score"]) for k in kept] == [(0, .9), (1, .4), (0, .3)]


def test_every_picture_is_searched_and_saved(studio):
    id = find(studio, pictures(studio))
    found = studio.call("objects_get", {"id": id})
    assert found["status"] == "complete" and found["names"] == ["car", "dog"] and len(found["items"]) == 6 and found["items"][2]["name"] == "p2.png" and found["items"][2]["timestamp"] == 4
    assert found["items"][0]["boxes"][0]["box"] == [.1, .2, .5, .6] and studio.call("objects_list")[0]["id"] == id


def test_the_cutoff_changes_without_searching_again(studio):
    id = find(studio, pictures(studio))
    before = len(studio.models.seen)
    item = studio.call("objects_get", {"id": id})["items"][0]
    assert len(shown(item, .15)) == 2 and len(shown(item, .3)) == 1 and shown(item, .3, [0]) == []
    studio.call("objects_settings", {"id": id, "cutoff": .15, "hidden": [1]})
    saved = studio.call("objects_get", {"id": id})
    assert saved["cutoff"] == .15 and saved["hidden"] == [1] and len(studio.models.seen) == before


def test_settings_are_checked(studio):
    id = find(studio, pictures(studio))
    with pytest.raises(ValueError, match="between 0 and 100"):
        studio.call("objects_settings", {"id": id, "cutoff": 2})
    with pytest.raises(ValueError, match="from this search"):
        studio.call("objects_settings", {"id": id, "hidden": [9]})


def test_only_pictures_can_be_searched(studio):
    from studio.documents import assemble
    doc = studio.save_document(assemble("a.txt", [{"text": "Words.", "page": None}]))
    with pytest.raises(ValueError, match="images and video frames"):
        studio.call("objects_start", {"source": {"ids": [doc["id"]], "name": "a"}, "names": ["car"]})


def test_a_missing_model_is_explained(studio, tmp_path):
    (tmp_path / "models" / "grounding-dino" / "ready.json").unlink()
    with pytest.raises(ValueError, match="Download Grounding DINO"):
        studio.call("objects_start", {"source": {"ids": [pictures(studio)["id"]], "name": "a"}, "names": ["car"]})


def test_an_unreadable_picture_does_not_stop_the_search(studio):
    doc = studio.save_document({"name": "photos", "modality": "images", "words": 0, "text": "", "blocks": [], "paginated": False, "items": [{"name": "good.png", "image": "good.png"}, {"name": "broken.png", "image": "broken.png"}]})
    found = studio.call("objects_get", {"id": find(studio, doc)})
    assert found["status"] == "complete" and "could not be read" in found["items"][1]["error"]


def test_stopping_keeps_finished_pictures_and_resume_continues(studio):
    studio.models.delay = .04
    doc = pictures(studio, 40)
    started = studio.call("objects_start", {"source": {"ids": [doc["id"]], "name": "a"}, "names": ["car"]})
    while not studio.call("task_status")["done"]:
        time.sleep(.005)
    studio.call("task_stop")
    settle(studio)
    stopped = studio.call("objects_get", {"id": started["set"]})
    assert stopped["status"] == "stopped" and 0 < len(stopped["items"]) < 40
    studio.models.delay, studio.models.seen = 0, []
    studio.call("objects_resume", {"id": started["set"]})
    settle(studio)
    done = studio.call("objects_get", {"id": started["set"]})
    assert done["status"] == "complete" and [i["index"] for i in done["items"]] == list(range(40)) and len(studio.models.seen) == 40 - len(stopped["items"])


def test_stopping_after_the_last_picture_counts_as_finished(studio):
    studio.models.delay = .08
    doc = pictures(studio, 4)
    started = studio.call("objects_start", {"source": {"ids": [doc["id"]], "name": "a"}, "names": ["car"]})
    assert studio.models.started.wait(5)
    studio.call("task_stop")
    settle(studio)
    assert studio.call("objects_get", {"id": started["set"]})["status"] == "complete"


def test_a_search_interrupted_by_closing_judy_can_resume(studio, tmp_path):
    id = find(studio, pictures(studio))
    path = tmp_path / "detections" / f"{id}.json"
    path.write_text(json.dumps({**json.loads(path.read_text(encoding="utf-8")), "status": "running"}), encoding="utf-8")
    again = Studio(tmp_path)
    try:
        assert again.call("objects_get", {"id": id})["status"] == "stopped" and "closed" in again.call("objects_get", {"id": id})["message"]
    finally:
        again.close()


def test_coco_export_uses_pixels_and_the_cutoff(studio):
    id = find(studio, pictures(studio, 2))
    raw, extension = studio.objects.export({"id": id, "format": "coco"})
    body = json.loads(raw)
    assert extension == "json" and [c["name"] for c in body["categories"]] == ["car", "dog"] and len(body["images"]) == 2 and len(body["annotations"]) == 2
    assert body["annotations"][0]["bbox"] == [20, 20, 80, 40] and body["annotations"][0]["category_id"] == 1 and body["images"][0]["width"] == 200


def test_csv_export_follows_what_is_showing(studio):
    id = find(studio, pictures(studio, 1))
    studio.call("objects_settings", {"id": id, "cutoff": .15})
    rows = list(csv.reader(io.StringIO(studio.objects.export({"id": id, "format": "csv"})[0].decode("utf-8-sig"))))
    assert len(rows) == 3 and rows[1][2] == "car" and rows[1][4:8] == ["20.0", "20.0", "100.0", "60.0"]
    studio.call("objects_settings", {"id": id, "hidden": [0]})
    assert len(list(csv.reader(io.StringIO(studio.objects.export({"id": id, "format": "csv"})[0].decode("utf-8-sig"))))) == 2


def test_pictures_with_objects_can_become_a_new_file(studio):
    id = find(studio, pictures(studio, 3))
    kept = studio.call("objects_keep", {"id": id, "name": "Cars"})
    assert kept["name"] == "Cars" and kept["modality"] == "images" and len(kept["items"]) == 3
    studio.call("objects_settings", {"id": id, "hidden": [0]})
    with pytest.raises(ValueError, match="No pictures contain"):
        studio.call("objects_keep", {"id": id})
