"""Claim checking: finding evidence, reading it, and adding the passages up into an honest verdict."""
import csv
import io
import time

import numpy as np
import pytest

from studio.claims import CLAIMS_MAX, EVIDENCE, claim_config, clean_claims, verdict
from studio.core import Studio
from studio.documents import assemble
from studio.models import ItemScoring, result_from_probabilities
from studio.search import words_of

PAPER = ["The ferry sank in the storm of 1912.", "The ferry carried mail and passengers.", "The harbor master kept careful records.",
         "Three sailors survived the wreck and swam ashore.", "Bread prices rose that winter.", "The town built a new school.",
         "A choir sang at the opening.", "Farmers sold apples at the market.", "The mayor retired in spring."]


def vector(text):
    out = np.zeros(32, np.float32)
    for word in words_of(text):
        out[sum(map(ord, word)) % 32] += 1
    return out / (np.linalg.norm(out) or 1)


class Engine(ItemScoring):
    device, limit, batching, loaded = "test", 10_000, None, None
    delay = 0.0

    def __init__(self):
        self.scored = []

    def load(self, key, preference="auto", parameters=None):
        self.loaded = key

    def embed(self, kind, items, query=False):
        return np.stack([vector(str(i)) for i in items])

    def status(self):
        return []

    def close(self):
        pass

    def _prepare_item(self, item, config):
        return {"count": len(item["text"]), "text": item["text"]}, config

    def predict(self, prepared, config):
        time.sleep(self.delay)
        self.scored.append(prepared["text"])
        text = prepared["text"].casefold()
        wreck = "survived" in config["instructions"].casefold()
        values = [.05, .9, .05] if wreck and "nobody survived" in text and "three sailors" not in text else [.9, .05, .05] if wreck and "three sailors" in text else [.05, .05, .9]
        return {**result_from_probabilities(values, "categories"), "tokens": 1, "fidelity": "exact"}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    for folder in ("bge-small", "knowline"):
        (tmp_path / "models" / folder).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / folder / "ready.json").write_text("{}")
    yield s
    s.close()


def paper(studio, lines=PAPER):
    return studio.save_document(assemble("records.txt", [{"text": t, "page": None} for t in lines]))


def check(studio, doc, claims, **extra):
    studio.call("claims_start", {"claims": claims, "sources": [{"ids": [doc["id"]], "name": doc["name"]}], "model": "knowline", **extra})
    for _ in range(600):
        task = studio.call("task_status")
        if task["status"] in ("complete", "error", "cancelled"):
            return task
        time.sleep(.01)
    raise AssertionError("check did not finish")


def row(support=.05, against=.05):
    return {"support": support, "contradict": against}


def test_verdicts_report_what_the_passages_add_up_to():
    assert verdict([row(.9), row()])["verdict"] == "supported"
    assert verdict([row(against=.8)])["verdict"] == "contradicted"
    assert verdict([row(.9), row(against=.9)])["verdict"] == "conflicting"
    assert verdict([row(.4, .4)])["verdict"] == "not_found"
    assert verdict([])["verdict"] == "not_found"


def test_the_model_is_told_to_ignore_outside_knowledge():
    config = claim_config("The moon is cheese.", {"model": "knowline"})
    assert "CLAIM: The moon is cheese." in config["instructions"] and "outside knowledge" in config["instructions"] and [o["label"] for o in config["options"]] == ["Supports", "Contradicts", "Unrelated"]


def test_each_claim_gets_a_verdict_and_its_evidence(studio):
    task = check(studio, paper(studio), ["Three sailors survived the wreck.", "The school taught Latin."])
    claims = task["result"]["claims"]
    assert task["status"] == "complete" and [c["claim"] for c in claims] == ["Three sailors survived the wreck.", "The school taught Latin."]
    assert claims[0]["verdict"] == "supported" and claims[1]["verdict"] == "not_found"
    assert claims[0]["evidence"][0]["stance"] == "Supports" and "Three sailors" in claims[0]["evidence"][0]["text"] and claims[0]["evidence"][0]["document_name"] == "records.txt"


def test_only_the_closest_passages_are_read(studio):
    doc = paper(studio, [f"Passage {k} about nothing in particular." for k in range(90)])
    check(studio, doc, ["The ferry sank."])
    assert len(studio.models.scored) == EVIDENCE


def test_files_that_disagree_are_shown_as_conflicting(studio):
    doc = paper(studio, ["Nobody survived the wreck."] + ["x"] * 3 + ["Three sailors survived the wreck."] + ["y"] * 3)
    assert check(studio, doc, ["Sailors survived the wreck."])["result"]["claims"][0]["verdict"] == "conflicting"


def test_checks_are_kept_and_can_be_reopened(studio, tmp_path):
    task = check(studio, paper(studio), ["Three sailors survived the wreck."])
    saved = studio.call("claims_list")[0]
    assert saved["id"] == task["result"]["id"] and saved["verdicts"] == ["supported"]
    again = Studio(tmp_path)
    try:
        assert again.call("claims_get", {"id": saved["id"]})["claims"][0]["verdict"] == "supported"
    finally:
        again.close()


def test_stopping_keeps_the_claims_already_finished(studio):
    studio.models.delay = .03
    doc = paper(studio)
    studio.call("claims_start", {"claims": ["Three sailors survived the wreck.", "The school taught Latin.", "Bread prices fell."], "sources": [{"ids": [doc["id"]], "name": "a"}], "model": "knowline"})
    while not (studio.call("task_status").get("partial") or {}).get("claims"):
        time.sleep(.005)
    studio.call("task_stop")
    for _ in range(500):
        if studio.call("task_status")["status"] == "cancelled":
            break
        time.sleep(.01)
    saved = studio.call("claims_list")[0]
    assert saved["status"] == "stopped" and 1 <= saved["claims"] < 3


def test_claims_are_checked_before_starting(studio):
    doc = paper(studio)
    with pytest.raises(ValueError, match="at least one claim"):
        studio.call("claims_start", {"claims": ["  "], "sources": [{"ids": [doc["id"]]}], "model": "knowline"})
    with pytest.raises(ValueError, match=f"up to {CLAIMS_MAX}"):
        clean_claims([f"Claim {k}" for k in range(CLAIMS_MAX + 1)])
    assert clean_claims(["Same  claim", "Same claim"]) == ["Same claim"]
    with pytest.raises(ValueError, match="read text"):
        studio.call("claims_start", {"claims": ["A claim"], "sources": [{"ids": [doc["id"]]}], "model": "clap"})


def test_only_text_files_can_be_checked_against(studio):
    pictures = studio.save_document({"name": "photos", "modality": "images", "words": 0, "text": "", "blocks": [], "paginated": False, "items": [{"name": "a.png", "image": "a.png"}]})
    with pytest.raises(ValueError, match="only be checked against text"):
        studio.call("claims_start", {"claims": ["A claim"], "sources": [{"ids": [pictures["id"]], "name": "photos"}], "model": "knowline"})


def test_nothing_is_sent_to_a_service_without_agreement(studio):
    key = studio.call("register_model", {"adapter": "openai", "source": "endpoint", "url": "https://api.example.test/v1", "model": "m", "name": "Remote", "api_key": ""})
    doc = paper(studio)
    with pytest.raises(ValueError, match="Confirm sending passages to api.example.test"):
        studio.call("claims_start", {"claims": ["A claim"], "sources": [{"ids": [doc["id"]], "name": "a"}], "model": key})
    assert studio.call("task_status") is None


def test_results_export_safely(studio):
    task = check(studio, paper(studio, ["=1+1 Three sailors survived the wreck."] + ["z"] * 5), ["Three sailors survived the wreck."])
    raw, extension = studio.claims.export({"id": task["result"]["id"]})
    rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"))))
    assert extension == "csv" and rows[0][1] == "verdict" and rows[1][1] == "supported" and rows[1][-1].startswith("'=1+1")
