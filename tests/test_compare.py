"""Engine comparison: several engines score the same sample and labelled items in turn."""
import copy
import time

import pytest

from studio.core import DEFAULT_CONFIG, Studio, trial_indices
from studio.documents import assemble
from studio.models import ItemScoring, result_from_probabilities


class Engines(ItemScoring):
    """'knowline' puts item k at level k % 5, 'gliclass' one level higher; 'nli' fails to load."""
    device, limit = "test", 10_000

    def __init__(self):
        self.loaded, self.loads, self.examples_seen = None, [], {}

    def load(self, key, preference="auto", parameters=None):
        self.loads.append(key)
        if key == "nli":
            raise ValueError("cannot load this engine")
        self.loaded = key

    def prepare(self, text, config, context=""):
        self.examples_seen.setdefault(self.loaded, set()).update(e["id"] for e in config.get("examples", []))
        return {"count": len(text), "text": text}

    def predict(self, prepared, config):
        time.sleep(0.005)
        k = int(prepared["text"].split()[-1]) if prepared["text"].split()[-1].isdigit() else 0
        p = [0.05] * 5
        p[(k + (1 if self.loaded == "gliclass" else 0)) % 5] = 0.8
        return {**result_from_probabilities(p, config["mode"]), "tokens": prepared["count"], "fidelity": "exact"}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engines()
    for key in ("knowline", "gliclass", "nli", "siglip"):
        (tmp_path / "models" / key).mkdir(parents=True, exist_ok=True)
        (tmp_path / "models" / key / "ready.json").write_text("{}")
    yield s
    s.close()


def _doc(studio, n=20):
    return studio.save_document(assemble("s.txt", [{"text": f"Line {k}", "page": None} for k in range(n)]))


def _await(studio, statuses):
    for _ in range(400):
        c = studio.call("compare_status")
        if c and c["status"] in statuses:
            return c
        time.sleep(.02)
    raise AssertionError("comparison did not finish")


def test_engines_score_the_same_items_and_failures_stay_local(studio):
    doc = _doc(studio)
    chunks = studio.call("preview", {"document_id": doc["id"], "unit": "paragraphs", "size": 1})
    studio.call("label_item", {"document_id": doc["id"], "start": chunks[3]["start"], "end": chunks[3]["end"],
                               "label": "High", "config": DEFAULT_CONFIG})
    config = {**copy.deepcopy(DEFAULT_CONFIG), "use_examples": True}
    started = studio.call("compare", {"document_id": doc["id"], "config": config, "count": 5,
                                      "engines": ["knowline", "gliclass", "nli", "siglip"]})
    assert [e["status"] for e in started["engines"]] == ["waiting", "waiting", "waiting", "error"]   # siglip: images only
    done = _await(studio, {"complete"})
    assert studio.models.loads == ["knowline", "gliclass", "nli"]
    k, g, n, s = done["engines"]
    assert k["status"] == g["status"] == "complete" and n["status"] == "error" and "cannot load" in n["error"]
    assert "input" in s["error"]
    rows = done["rows"]
    assert len(rows) == 6 and rows[-1]["check"] and rows[-1]["human"] == "High"     # 5 sampled + 1 labelled
    assert [r["index"] for r in rows[:5]] == trial_indices(20, 5, 0)
    assert len(k["results"]) == len(g["results"]) == 6
    for row, a, b in zip(rows, k["results"], g["results"]):
        level = int(row["chunk"]["text"].split()[-1]) % 5
        assert a["label_index"] == level and b["label_index"] == (level + 1) % 5 and a["fidelity"] == "exact"
    assert k["examples_used"] == 1 and g["examples_used"] == 1                      # both families take examples
    # Both figures are rounded for display: to 0.001 s per item, and to 0.1 s for the estimate.
    assert k["seconds_per_item"] > 0 and abs(k["estimate_seconds"] - k["seconds_per_item"] * 20) <= .05 + .0005 * 20 + 1e-9
    assert studio.models.examples_seen["knowline"] == {_label_id(studio)}           # the label guided other items
    assert studio.call("history") == []                                            # nothing saved as a run


def _label_id(studio):
    return studio.labels_for(DEFAULT_CONFIG)[0]["id"]


def test_comparison_can_be_stopped_and_validates_input(studio):
    doc = _doc(studio, 60)
    for engines in (["knowline"], ["knowline", "knowline"], ["knowline", "gliclass"] * 4, "knowline"):
        with pytest.raises(ValueError):
            studio.call("compare", {"document_id": doc["id"], "config": DEFAULT_CONFIG, "engines": engines})
    with pytest.raises(ValueError, match="model library"):
        studio.call("compare", {"document_id": doc["id"], "config": DEFAULT_CONFIG, "engines": ["knowline", "nope"]})
    studio.call("compare", {"document_id": doc["id"], "config": DEFAULT_CONFIG, "count": 50, "engines": ["knowline", "gliclass"]})
    _await(studio, {"running"})
    with pytest.raises(ValueError, match="Wait"):
        studio.call("trial", {"document_id": doc["id"], "config": DEFAULT_CONFIG})
    studio.call("cancel_compare")
    stopped = _await(studio, {"cancelled"})
    assert stopped["engines"][1]["status"] == "waiting" and not studio.active()
