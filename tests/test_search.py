"""Search and ranking: meaning, exact wording, saved vectors, stopping, and what can be done with the results."""
import csv
import hashlib
import io
import time

import numpy as np
import pytest

from studio.core import Studio
from studio.documents import assemble
from studio.search import rank, words_of

SENTENCES = ["The storm tore the roof from the barn.", "She counted coins at the bakery counter.", "Rain fell softly over the quiet harbor.", "The bank foreclosed on the family farm.", "The committee adjourned until Tuesday."]
THEMES = {"storm": 0, "rain": 0, "weather": 0, "roof": 0, "harbor": 0, "coins": 1, "bank": 1, "money": 1, "farm": 1, "bakery": 1, "committee": 2, "adjourned": 2, "meeting": 2}


def vector(text):
    """A tiny stand-in for a real model: words about the same theme point the same way."""
    out = np.zeros(8, np.float32)
    for word in words_of(text):
        if word in THEMES:
            out[THEMES[word]] += 1
        else:
            out[3 + int(hashlib.sha1(word.encode()).hexdigest(), 16) % 5] += .05
    return out / (np.linalg.norm(out) or 1)


class Engine:
    device, limit, batching, loaded = "test", 10_000, None, None
    delay = 0.0

    def __init__(self):
        self.embedded = []

    def embed(self, kind, items, query=False):
        time.sleep(self.delay)
        self.embedded.append((kind, len(items), query))
        return np.stack([vector(str(i)) for i in items])

    def status(self):
        return []

    def close(self):
        pass


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    for folder in ("bge-small", "siglip", "clap"):
        (tmp_path / "models" / folder).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / folder / "ready.json").write_text("{}")
    yield s
    s.close()


def text_file(studio, name="a.txt", lines=SENTENCES):
    return studio.save_document(assemble(name, [{"text": t, "page": None} for t in lines]))


def images(studio, tmp_path):
    return studio.save_document({"name": "photos", "modality": "images", "words": 0, "text": "", "blocks": [], "paginated": False,
                                 "items": [{"name": n, "image": n} for n in ("storm.png", "coins.png", "meeting.png")]})


def search(studio, docs, query, **extra):
    studio.call("search_start", {"query": query, "sources": [{"ids": [d["id"]], "name": d["name"]} for d in docs], "unit": "paragraphs", "size": 1, **extra})
    for _ in range(600):
        task = studio.call("task_status")
        if task["status"] in ("complete", "error", "cancelled"):
            return task
        time.sleep(.01)
    raise AssertionError("search did not finish")


def test_results_are_ranked_by_meaning(studio):
    task = search(studio, [text_file(studio)], "weather")
    rows = task["result"]["groups"][0]["results"]
    assert task["status"] == "complete" and len(rows) == 5 and [r["rank"] for r in rows] == [1, 2, 3, 4, 5]
    assert {rows[0]["index"], rows[1]["index"]} == {0, 2} and rows[0]["strength"] == 1


def test_exact_words_are_rewarded():
    vectors = np.stack([vector("storm"), vector("committee"), vector("money")])
    ranked = rank(vectors, vector("storm"), ["Stormy weather.", "The zebra committee met.", "Money."], "zebra")
    assert ranked[0][0] == 1 and ranked[0][2] is True


def test_vectors_are_only_worked_out_once(studio):
    doc = text_file(studio)
    search(studio, [doc], "weather")
    first = [e for e in studio.models.embedded if not e[2]]
    search(studio, [doc], "money")
    assert sum(e[1] for e in first) == 5 and [e for e in studio.models.embedded if not e[2]] == first


def test_a_different_chunk_size_is_read_again(studio):
    doc = text_file(studio)
    search(studio, [doc], "weather")
    before = len(studio.models.embedded)
    task = search(studio, [doc], "weather", size=2)
    assert task["status"] == "complete" and len(studio.models.embedded) > before + 1 and task["result"]["groups"][0]["searched"] == 3


def test_kinds_of_media_are_ranked_separately(studio, tmp_path):
    task = search(studio, [text_file(studio), images(studio, tmp_path)], "storm")
    groups = {g["kind"]: g for g in task["result"]["groups"]}
    assert set(groups) == {"text", "images"} and groups["images"]["searched"] == 3 and groups["images"]["results"][0]["image"] == "storm.png"
    assert ("images", 1, True) in studio.models.embedded and ("text", 1, True) in studio.models.embedded


def test_a_missing_model_is_explained(studio, tmp_path):
    (tmp_path / "models" / "bge-small" / "ready.json").unlink()
    task = search(studio, [text_file(studio)], "weather")
    assert task["status"] == "error" and "Download the text search model" in task["message"]


def test_a_search_needs_words_and_files(studio):
    doc = text_file(studio)
    with pytest.raises(ValueError, match="Describe"):
        studio.call("search_start", {"query": "  ", "sources": [{"ids": [doc["id"]]}]})
    with pytest.raises(ValueError, match="at least one file"):
        studio.call("search_start", {"query": "rain", "sources": []})


def test_a_search_can_be_stopped(studio):
    studio.models.delay = .05
    doc = text_file(studio, lines=[f"Line {k} about rain." for k in range(200)])
    studio.call("search_start", {"query": "rain", "sources": [{"ids": [doc["id"]], "name": "a"}], "unit": "paragraphs", "size": 1})
    while not studio.call("task_status")["done"]:
        time.sleep(.005)
    studio.call("task_stop")
    for _ in range(300):
        if studio.call("task_status")["status"] == "cancelled":
            break
        time.sleep(.01)
    assert studio.call("task_status")["status"] == "cancelled" and not studio.active()


def test_results_export_safely(studio):
    search(studio, [text_file(studio, lines=["=SUM(A1) storm", "Rain again."])], "storm")
    raw, extension = studio.search.export({})
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
    assert extension == "csv" and rows[0][0] == "rank" and rows[1][-1].startswith("'=SUM")


def test_top_results_can_become_a_new_file(studio):
    search(studio, [text_file(studio)], "weather")
    doc = studio.call("search_save", {"kind": "text", "count": 2})
    assert doc["name"] == "Search: weather" and "storm" in doc["text"] and "Rain" in doc["text"] and "committee" not in doc["text"]


def test_image_results_can_become_a_new_file(studio, tmp_path):
    search(studio, [images(studio, tmp_path)], "storm")
    doc = studio.call("search_save", {"kind": "images", "count": 1, "name": "Storms"})
    assert doc["name"] == "Storms" and [i["image"] for i in doc["items"]] == ["storm.png"]


def test_runs_wait_while_a_search_is_working(studio):
    studio.models.delay = .05
    doc = text_file(studio, lines=[f"Line {k}." for k in range(100)])
    studio.call("search_start", {"query": "rain", "sources": [{"ids": [doc["id"]], "name": "a"}], "unit": "paragraphs", "size": 1})
    assert studio.active()
    with pytest.raises(ValueError, match="Wait for the current"):
        studio.call("search_start", {"query": "rain", "sources": [{"ids": [doc["id"]], "name": "a"}], "unit": "paragraphs", "size": 1})
    studio.call("task_stop")
