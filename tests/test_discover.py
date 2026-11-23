"""Finding models: only models Judy can run safely are offered, each is fitted to the computer honestly, and nothing is
looked up online until the person turns it on."""
import json

import pytest

from studio import discover
from studio.catalog import ADAPTERS, CATALOG, registry
from studio.core import Studio

BIG_GPU = {"gpu": {"name": "Test card", "memory_gb": 16.0}, "memory_gb": 64.0, "free_disk_gb": 200.0, "drive": "F:\\"}
NO_GPU = {"gpu": None, "memory_gb": 16.0, "free_disk_gb": 200.0, "drive": "C:\\"}
FAMILY = {f["key"]: f for f in json.loads(discover.BUNDLED.read_text(encoding="utf-8"))["families"]}


def row(model_id, model_type="deberta-v2", params=180e6, dtype="F16", tags=("safetensors", "zero-shot-classification"),
        gated=False, architectures=None, config_extra=None, downloads=1000):
    config = {"model_type": model_type, "architectures": architectures or ["DebertaV2ForSequenceClassification"], **(config_extra or {})}
    return {"id": model_id, "config": config, "safetensors": {"parameters": {dtype: int(params)}, "total": int(params)},
            "tags": list(tags), "gated": gated, "downloads": downloads, "likes": 3, "trendingScore": 1,
            "lastModified": "2026-10-01T00:00:00.000Z", "createdAt": "2026-09-01T00:00:00.000Z", "cardData": {"license": "mit"}}


# --- what may be offered ------------------------------------------------------------------------------------------
def test_a_plain_model_in_a_known_family_is_offered():
    assert discover.family_of(row("a/nli"), FAMILY["nli"])


@pytest.mark.parametrize("change", [
    {"tags": ("safetensors", "custom_code")},     # the model would run its own code
    {"tags": ("safetensors", "gguf")},            # a format Judy doesn't load
    {"tags": ("zero-shot-classification",)},      # no safetensors weights
    {"gated": "manual"},                          # needs an account and accepted terms
    {"model_type": "llama"},                      # not an architecture this family runs
])
def test_models_judy_cannot_run_safely_are_left_out(change):
    assert not discover.family_of(row("a/nli", **change), FAMILY["nli"])


def test_vision_and_text_gliclass_models_go_to_their_own_families():
    text = row("knowledgator/gliclass-small", model_type="GLiClass", architectures=["GLiClassModel"])
    vision = row("knowledgator/gliclass-vl", model_type="GLiClass", architectures=["GLiClassModel"],
                 config_extra={"tokenizer_config": {"chat_template": "<|vision_start|><|image_pad|>"}})
    assert discover.family_of(text, FAMILY["gliclass"]) and not discover.family_of(text, FAMILY["gliclass_vl"])
    assert discover.family_of(vision, FAMILY["gliclass_vl"]) and not discover.family_of(vision, FAMILY["gliclass"])


def test_language_models_must_chat_and_fit_a_desktop():
    chat = row("q/chat", model_type="qwen2", architectures=["Qwen2ForCausalLM"], params=1.5e9, dtype="BF16", tags=("safetensors", "conversational"))
    assert discover.family_of(chat, FAMILY["llm"])
    assert not discover.family_of({**chat, "tags": ["safetensors"]}, FAMILY["llm"])
    huge = row("q/huge", model_type="qwen2", architectures=["Qwen2ForCausalLM"], params=70e9, dtype="BF16", tags=("safetensors", "conversational"))
    assert not discover.family_of(huge, FAMILY["llm"])


def test_family_name_patterns_keep_other_authors_out():
    stray = row("someone/not-knowline", model_type="qwen3_5", architectures=["Qwen3_5ForConditionalGeneration"])
    assert not discover.family_of(stray, FAMILY["knowline"])


# --- fitting a model to the computer ---------------------------------------------------------------------------
def test_weight_size_follows_the_stored_precision():
    total, size, precision = discover.weights(row("a/b", params=1e9, dtype="BF16"))
    assert (total, size, precision) == (1e9, 2e9, "BF16")


def test_fit_levels():
    assert discover.fit(4.6e9, 9.3e9, BIG_GPU, "knowline")["level"] == "gpu"
    assert discover.fit(4.6e9, 9.3e9, {**BIG_GPU, "gpu": {"name": "Small card", "memory_gb": 6}}, "knowline")["level"] == "slow"
    assert discover.fit(4.4e8, 8.8e8, NO_GPU, "gliclass")["level"] == "cpu"
    assert discover.fit(1.5e9, 3e9, NO_GPU, "llm")["level"] == "slow"
    assert discover.fit(4.6e9, 9.3e9, NO_GPU, "knowline")["level"] == "no"
    tight_disk = discover.fit(4.4e8, 8.8e8, {**BIG_GPU, "free_disk_gb": 0.2}, "gliclass")
    assert tight_disk["level"] == "no" and "disk" in tight_disk["label"].lower()
    assert discover.fit(0, 0, BIG_GPU, "nli")["level"] == "unknown"


def test_fit_explains_itself_in_numbers():
    detail = discover.fit(4.6e9, 9.3e9, BIG_GPU, "knowline")["detail"]
    assert "GB" in detail and "Test card" in detail


# --- the model list ------------------------------------------------------------------------------------------
def test_the_shipped_list_is_valid_and_covers_every_built_in_judge():
    listing = json.loads(discover.BUNDLED.read_text(encoding="utf-8"))
    assert discover.valid_list(listing)
    picks = {p["id"] for f in listing["families"] for p in f["picks"]}
    assert {m["id"] for m in CATALOG.values()} <= picks
    assert all(f["adapter"] in ADAPTERS for f in listing["families"])
    assert all(p["params"] > 0 and p["note"] and p["rank"] >= 1 for f in listing["families"] for p in f["picks"])


def test_a_broken_or_older_list_from_the_repository_is_ignored(tmp_path):
    shipped = discover.model_list(tmp_path)
    assert discover.model_list(tmp_path, fetch=lambda url: {"version": 99, "families": "broken"}) == shipped
    assert discover.model_list(tmp_path, fetch=lambda url: {**shipped, "version": 0}) == shipped


def test_a_newer_list_from_the_repository_is_kept(tmp_path):
    newer = {**discover.model_list(tmp_path), "version": 2}
    newer["categories"][0]["name"] = "Judges"
    assert discover.model_list(tmp_path, fetch=lambda url: newer)["categories"][0]["name"] == "Judges"
    assert discover.model_list(tmp_path)["version"] == 2           # saved for use offline


# --- looking models up ------------------------------------------------------------------------------------------
def fake_hub(rows_by_query, fail=()):
    calls = []

    def get(url, params=None):
        calls.append((url, params))
        if url == discover.LIST_URL:
            raise OSError("not published yet")
        if url.startswith(discover.HF_API + "/"):                 # one model by id
            model_id = url[len(discover.HF_API) + 1:]
            found = [r for rows in rows_by_query.values() for r in rows if r["id"] == model_id]
            return found[0] if found else row(model_id)
        query = dict((k, v) for k, v in params if k not in ("expand[]", "sort", "direction", "limit"))
        key = query.get("author") or query.get("pipeline_tag")
        if key in fail:
            raise TimeoutError
        return rows_by_query.get(key, [])
    return get, calls


def test_discovery_stays_offline_until_turned_on(tmp_path):
    get, calls = fake_hub({})
    with pytest.raises(ValueError, match="off"):
        discover.discover(tmp_path, BIG_GPU, set(), refresh=True, get=get)
    assert calls == []
    shown = discover.discover(tmp_path, BIG_GPU, set(), get=get)
    assert calls == [] and not shown["allowed"]
    assert {m["id"] for m in shown["models"]} >= {m["id"] for m in CATALOG.values()}
    assert all(m["tried"] for m in shown["models"])


def test_a_lookup_keeps_safe_models_ranks_them_and_survives_a_failing_listing(tmp_path):
    (tmp_path / "settings.json").write_text(json.dumps({discover.SETTING: True}), encoding="utf-8")
    nli = [row("good/nli", downloads=900000), row("bad/nli", tags=("safetensors", "custom_code"), downloads=10**7)]
    get, calls = fake_hub({"zero-shot-classification": nli}, fail=("zero-shot-image-classification",))
    shown = discover.discover(tmp_path, BIG_GPU, set(), refresh=True, get=get)
    ids = {m["id"] for m in shown["models"]}
    assert "good/nli" in ids and "bad/nli" not in ids
    assert any("CLIP" in e for e in shown["errors"])                     # the failure is reported, not hidden
    assert "google/siglip2-base-patch16-224" in ids                       # tried models are still looked up by id
    assert shown["recommended"]["classifiers"] == "knowledgator/gliclass-v4-edge"
    assert shown["recommended"]["rubrics"] == "PelaAI/KnowLine-4B-Gen5.5"
    sent = json.dumps([c[1] for c in calls if c[1]])
    assert str(tmp_path) not in sent and "settings" not in sent          # only model searches leave the computer


def test_cached_results_are_refitted_for_this_computer(tmp_path):
    (tmp_path / "settings.json").write_text(json.dumps({discover.SETTING: True}), encoding="utf-8")
    knowline = row("PelaAI/KnowLine-4B-Gen5.5", model_type="qwen3_5", architectures=["Qwen3_5ForConditionalGeneration"], params=4.66e9, dtype="BF16")
    get, _ = fake_hub({"PelaAI": [knowline]})
    discover.discover(tmp_path, BIG_GPU, set(), refresh=True, get=get)
    later = discover.discover(tmp_path, NO_GPU, {"PelaAI/KnowLine-4B-Gen5.5"}, get=get)
    knowline = next(m for m in later["models"] if m["id"] == "PelaAI/KnowLine-4B-Gen5.5")
    assert knowline["fit"]["level"] == "no" and knowline["installed"]
    assert later["recommended"]["rubrics"] != "PelaAI/KnowLine-4B-Gen5.5"


# --- adding a found model to the library ---------------------------------------------------------------------------
def test_adding_a_found_model_registers_it_and_starts_its_download(tmp_path, monkeypatch):
    s = Studio(tmp_path)
    started = []
    monkeypatch.setattr(Studio, "setup", lambda self, key: started.append(key) or {"status": "downloading"})
    found = discover.record(row("good/nli"), FAMILY["nli"], BIG_GPU, {}, set())
    monkeypatch.setattr("studio.discover.discover", lambda *a, **k: {"models": [found]})
    result = s.call("add_discovered", {"id": "good/nli"})
    item = registry(tmp_path / "models")[result["key"]]
    assert item["id"] == "good/nli" and item["adapter"] == "nli" and item["source"] == "hub"
    assert started == [result["key"]] and result["downloading"]
    assert s.call("add_discovered", {"id": "good/nli"})["key"] == result["key"]      # adding twice doesn't duplicate it


def test_models_that_do_not_fit_or_were_not_found_cannot_be_added(tmp_path, monkeypatch):
    s = Studio(tmp_path)
    monkeypatch.setattr(Studio, "setup", lambda self, key: pytest.fail("no download expected"))
    too_big = discover.record(row("big/llm", model_type="qwen2", architectures=["Qwen2ForCausalLM"], params=8e9, dtype="BF16"),
                              FAMILY["llm"], {**NO_GPU, "memory_gb": 8}, {}, set())
    monkeypatch.setattr("studio.discover.discover", lambda *a, **k: {"models": [too_big]})
    with pytest.raises(ValueError, match="doesn't fit"):
        s.call("add_discovered", {"id": "big/llm"})
    with pytest.raises(ValueError, match="no longer in the list"):
        s.call("add_discovered", {"id": "other/model"})
