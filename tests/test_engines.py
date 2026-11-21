"""Engine contract, batching self-check, model worker process, and the System One endpoint engine.

The worker tests start the real worker process (`python desktop.py --worker`) and point it at a small
System One server on 127.0.0.1, so no model weights are needed."""
import copy
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
import torch  # noqa: F401  (imported up front so its first-import cost never lands inside a timed batch)

from studio.catalog import public, register, registry
from studio.core import DEFAULT_CONFIG, Studio
from studio.documents import assemble
from studio.models import ModelManager, result_from_probabilities
from studio.provider import validate_parameters
from studio.worker import WorkerModels, WorkerStopped

ROOT = Path(__file__).resolve().parent.parent


# --- a fake System One service ---------------------------------------------------------------
class FakeSystemOne(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.requests.append({"auth": self.headers.get("Authorization"), "body": body})
        time.sleep(self.server.delay)
        q = body["questions"]["q"]
        n = len(q["criteria"])
        text = body["state"] if isinstance(body["state"], str) else "image"
        # Deterministic: item "Line k" puts most weight on option k % n.
        hot = int(text.rsplit(" ", 1)[-1]) % n if text.rsplit(" ", 1)[-1].isdigit() else 0
        probs = [0.8 if i == hot else 0.2 / (n - 1) for i in range(n)]
        reply = {"answers": {"q": {"type": q["type"], "probabilities": {str(i): p for i, p in enumerate(probs)}}},
                 "usage": {"input_tokens": 42}}
        data = json.dumps(reply).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


@pytest.fixture
def service():
    server = ThreadingHTTPServer(("127.0.0.1", 0), FakeSystemOne)
    server.requests, server.delay = [], 0.0
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield server
    server.shutdown()


def _endpoint(tmp_path, service, key="secret-token"):
    return register(tmp_path / "models", {"adapter": "systemone", "source": "endpoint", "api_key": key, "name": "Fake",
                                          "url": f"http://127.0.0.1:{service.server_address[1]}"})


def _config(key):
    return {**copy.deepcopy(DEFAULT_CONFIG), "model": key}


# --- catalog and parameters --------------------------------------------------------------------
def test_endpoint_registration_normalises_url_and_keeps_key_private(tmp_path, service):
    key = _endpoint(tmp_path, service)
    info = registry(tmp_path / "models")[key]
    assert info["url"].endswith("/v1/systemone") and info["api_key"] == "secret-token"
    shown = public(info)
    assert "api_key" not in shown and shown["has_key"] and shown["network"] == "127.0.0.1"
    with pytest.raises(ValueError, match="full URL"):
        register(tmp_path / "models", {"adapter": "systemone", "source": "endpoint", "url": "ftp://x"})
    with pytest.raises(ValueError, match="by its URL"):
        register(tmp_path / "models", {"adapter": "systemone", "source": "hub", "repo": "a/b"})


def test_llm_registration_accepts_decoders_only(tmp_path):
    for name, arch in (("decoder", "MistralForCausalLM"), ("encoder", "BertForMaskedLM")):
        folder = tmp_path / name
        folder.mkdir()
        (folder / "config.json").write_text(json.dumps({"model_type": "x", "architectures": [arch]}))
        (folder / "model.safetensors").write_bytes(b"")
    assert register(tmp_path / "models", {"adapter": "llm", "source": "local", "path": str(tmp_path / "decoder")})
    with pytest.raises(ValueError, match="not a decoder"):
        register(tmp_path / "models", {"adapter": "llm", "source": "local", "path": str(tmp_path / "encoder")})


def test_parameters_for_new_families():
    assert validate_parameters({"call": {"concurrency": 8}}, "systemone")
    for bad in (0, 33, "4"):
        with pytest.raises(ValueError):
            validate_parameters({"call": {"concurrency": bad}}, "systemone")
    with pytest.raises(ValueError):
        validate_parameters({"pipeline": {}}, "llm")


# --- batching self-check -------------------------------------------------------------------------
class SteadyClock:
    """Model calls take exactly as long as the test says, however busy the computer is."""
    now = 0.0

    def monotonic(self):
        return self.now

    def __getattr__(self, name):
        return getattr(time, name)


clock = SteadyClock()


@pytest.fixture(autouse=True)
def steady_clock(monkeypatch):
    monkeypatch.setattr("studio.models.time", clock)


class FakeBatcher(ModelManager):
    """ModelManager with model calls replaced: item text 'Line k' -> label k % 5. One item takes 20 ms and a
    whole batch 20 ms, except batches of `slow_from` or more items, which take far longer per item.
    `drift` perturbs batched probabilities."""
    def __init__(self, tmp_path, drift=0.0, adapter="gliclass", slow_from=10**6):
        super().__init__(tmp_path)
        self.adapter, self.device, self.limit, self.parameters, self.drift = adapter, "cuda", 1000, {}, drift
        self.loaded, self.slow_from = "fake", slow_from
        self.single_calls, self.batch_calls = 0, []

    def prepare(self, text, config, context="", image=None):
        return {"count": 3, "variants": [{"tokens": [1, 2, 3], "offset": 0}], "k": int(text.split()[-1]), "examples": [e["id"] for e in config.get("examples", [])]}

    def predict(self, prepared, config):
        clock.now += 0.02
        self.single_calls += 1
        p = [0.1] * 5
        p[prepared["k"] % 5] = 0.6
        return result_from_probabilities(p, config["mode"])

    def _predict_batch(self, prepared, config):
        clock.now += 0.02 if len(prepared) < self.slow_from else 0.06 * len(prepared)
        self.batch_calls.append([p["k"] for p in prepared])
        out = []
        for p in prepared:
            v = [0.1] * 5
            v[p["k"] % 5] = 0.6 - self.drift
            v[(p["k"] + 1) % 5] += self.drift
            out.append(result_from_probabilities(v, config["mode"]))
        return out


def _items(n, exclude=None):
    return [{"text": f"Line {k}", "context": "", "image": None, "exclude": exclude} for k in range(n)]


def test_batching_enabled_after_matching_self_check(tmp_path):
    engine = FakeBatcher(tmp_path)
    results = engine.score(_items(40), DEFAULT_CONFIG)
    assert [r["label_index"] for r in results] == [k % 5 for k in range(40)]
    assert engine.batching["enabled"] and engine.batching["size"] == 16 and engine.batching["max_diff"] == 0.0
    assert engine.single_calls == 5                       # the self-check items only (first one warms up)
    assert engine.batch_calls[:2] == [[0, 1, 2, 3, 4]] * 2   # warm-up batch, then the timed self-check batch
    assert [len(b) for b in engine.batch_calls[2:]] == [16, 16, 3]


def test_batching_disabled_when_results_differ(tmp_path):
    engine = FakeBatcher(tmp_path, drift=0.05)
    results = engine.score(_items(10), DEFAULT_CONFIG)
    assert engine.batching["enabled"] is False and "differed" in engine.batching["reason"]
    assert [r["label_index"] for r in results] == [k % 5 for k in range(10)]
    assert engine.single_calls == 10 and len(engine.batch_calls) == 2
    engine.score(_items(6), DEFAULT_CONFIG)
    assert engine.single_calls == 16 and len(engine.batch_calls) == 2   # never retried once disabled


def test_slow_batches_shrink_and_the_cap_is_remembered(tmp_path):
    engine = FakeBatcher(tmp_path, slow_from=8)
    results = engine.score(_items(40), DEFAULT_CONFIG)
    assert [r["label_index"] for r in results] == [k % 5 for k in range(40)]
    assert engine.batching["size"] == 8 and engine.batching["max_size"] == 8 and engine.batching["enabled"]
    assert [len(b) for b in engine.batch_calls] == [5, 5, 16, 16, 3]   # two slow batches of 16 cap the size at 8
    again = FakeBatcher(tmp_path, slow_from=8)                         # a restarted worker remembers the cap
    again.score(_items(40), DEFAULT_CONFIG)
    assert max(len(b) for b in again.batch_calls) == 8


def test_batching_turned_off_when_never_faster(tmp_path):
    engine = FakeBatcher(tmp_path, slow_from=2)
    engine.score(_items(12), DEFAULT_CONFIG)
    assert not engine.batching["enabled"] and "not faster" in engine.batching["reason"]
    assert engine.single_calls == 12


def test_decoders_score_one_at_a_time_unless_asked(tmp_path):
    engine = FakeBatcher(tmp_path, adapter="llm")
    engine.score(_items(10), DEFAULT_CONFIG)
    assert engine.batch_calls == [] and engine.single_calls == 10
    with pytest.raises(ValueError, match="only batch_size"):
        validate_parameters({"call": {"threshold": 0.5}}, "knowline")


def test_decoder_batches_start_at_two_and_grow_while_faster(tmp_path):
    engine = FakeBatcher(tmp_path, adapter="llm", slow_from=8)
    engine.parameters = {"call": {"batch_size": 8}}                  # explicit opt-in
    results = engine.score(_items(60), DEFAULT_CONFIG)
    assert [r["label_index"] for r in results] == [k % 5 for k in range(60)]
    sizes = [len(b) for b in engine.batch_calls]
    assert sizes[:4] == [2, 2, 2, 1]                               # warm-up, then the 5 self-check items by 2
    main = sizes[4:]
    first8 = main.index(8)
    assert main[0] == 2 and 4 in main[:first8]                     # grows 2 -> 4 -> 8 while batches pay off
    assert main[first8:first8 + 2] == [8, 8]                       # 8 is slow twice ...
    assert engine.batching["max_size"] == 4 and max(main[first8 + 2:]) <= 4   # ... so nothing above 4 after


def test_batches_keep_leave_one_out_examples_apart(tmp_path):
    engine = FakeBatcher(tmp_path)
    config = {**DEFAULT_CONFIG, "examples": [{"id": "a", "text": "x", "label": "Calm"}, {"id": "b", "text": "y", "label": "High"}]}
    items = _items(6) + [{"text": "Line 9", "context": "", "image": None, "exclude": "a"}]
    seen = []
    original = engine._prepare_item
    engine._prepare_item = lambda item, cfg: (seen.append((item["text"], [e["id"] for e in original(item, cfg)[1].get("examples", [])])) or original(item, cfg))
    results = engine.score(items, config)
    assert results[-1]["label_index"] == 9 % 5
    assert ("Line 9", ["b"]) in seen and ("Line 0", ["a", "b"]) in seen


# --- the worker process ----------------------------------------------------------------------------
def _worker(tmp_path):
    return WorkerModels(tmp_path / "models", ROOT, tmp_path / "logs")


def test_worker_scores_through_endpoint_and_sends_key_only_there(tmp_path, service):
    key = _endpoint(tmp_path, service)
    models = _worker(tmp_path)
    try:
        models.load(key)
        assert models.loaded == key and models.device == "remote · 127.0.0.1" and models.batch_size() == 4
        results = models.score(_items(6), _config(key))
        assert [r["label_index"] for r in results] == [k % 5 for k in range(6)]
        assert all(r["tokens"] == 42 for r in results) and models.count(_items(2), _config(key)) == [0, 0]
        assert {r["auth"] for r in service.requests} == {"Bearer secret-token"}
        question = service.requests[0]["body"]["questions"]["q"]
        assert question["type"] == "score" and len(question["criteria"]) == 5
        assert "loaded" in [m for m in models.status() if m["key"] == key][0] and "api_key" not in str(models.status())
    finally:
        models.close()


def test_worker_interrupt_stops_a_slow_call(tmp_path, service):
    key = _endpoint(tmp_path, service)
    models = _worker(tmp_path)
    service.delay = 10
    errors = []
    try:
        models.load(key)
        thread = threading.Thread(target=lambda: errors.append(_catch(models.score, _items(1), _config(key))))
        started = time.monotonic()
        thread.start()
        time.sleep(1)
        models.interrupt()
        thread.join(5)
        assert not thread.is_alive() and time.monotonic() - started < 4
        assert isinstance(errors[0], WorkerStopped) and errors[0].interrupted
        assert models.loaded is None
        service.delay = 0
        models.load(key)                                   # a fresh worker starts on the next call
        assert models.score(_items(1), _config(key))[0]["label_index"] == 0
    finally:
        models.close()


def test_worker_crash_is_reported_not_raised_as_pause(tmp_path, service):
    key = _endpoint(tmp_path, service)
    models = _worker(tmp_path)
    try:
        models.load(key)
        models.process.kill()                              # killed from outside: a crash, not a stop
        models.process.wait()
        with pytest.raises(WorkerStopped, match="unexpectedly") as caught:
            models.score(_items(1), _config(key))
        assert not caught.value.interrupted and models.loaded is None
    finally:
        models.close()


def test_worker_crash_during_a_call_is_reported(tmp_path, service):
    key = _endpoint(tmp_path, service)
    models = _worker(tmp_path)
    service.delay = 10
    try:
        models.load(key)
        process = models.process
        threading.Timer(1, process.kill).start()
        with pytest.raises(WorkerStopped, match="unexpectedly") as caught:
            models.score(_items(1), _config(key))
        assert not caught.value.interrupted
    finally:
        service.delay = 0
        models.close()


def _catch(fn, *args):
    try:
        fn(*args)
    except Exception as exc:
        return exc


# --- Studio on the worker ------------------------------------------------------------------------------
def _await(studio, id, statuses, seconds=30):
    for _ in range(seconds * 20):
        job = studio.call("job", {"id": id})
        if job["status"] in statuses:
            return job
        time.sleep(.05)
    raise AssertionError(f"job stuck in {job['status']}")


def test_studio_judges_through_worker_and_pause_stops_quickly(tmp_path, service):
    studio = Studio(tmp_path, ROOT)
    key = _endpoint(tmp_path, service)
    doc = studio.save_document(assemble("s.txt", [{"text": f"Line {k}", "page": None} for k in range(12)]))
    try:
        job = studio.start({"document_id": doc["id"], "config": _config(key)})
        done = _await(studio, job["id"], {"complete"})
        assert [r["label_index"] for r in done["results"]] == [k % 5 for k in range(12)]
        assert done["engine"]["device"] == "remote · 127.0.0.1"
        assert "api_key" not in json.dumps(done)
        service.delay = 20                                  # every request now hangs
        slow = studio.start({"document_id": doc["id"], "config": _config(key)})
        _await(studio, slow["id"], {"running"})
        time.sleep(0.5)
        asked = time.monotonic()
        studio.call("pause", {"id": slow["id"]})
        paused = _await(studio, slow["id"], {"paused"})
        assert time.monotonic() - asked < 6                 # 3 s grace, then the worker is ended
        assert paused["results"] == [] and paused["message"].startswith("Paused")
        service.delay = 0
        studio.call("resume", {"id": slow["id"]})
        assert len(_await(studio, slow["id"], {"complete"})["results"]) == 12
    finally:
        studio.close()


def test_patch_cutting_conv3d_runs_as_a_matrix_multiply_whatever_the_model_calls_it():
    import torch
    from studio.models import fast_patch_embeds

    class PatchEmbed(torch.nn.Module):     # Qwen2-VL's name for its patch cutter; other models use other names
        def __init__(self, bias):
            super().__init__()
            self.proj = torch.nn.Conv3d(3, 8, kernel_size=[2, 4, 4], stride=[2, 4, 4], bias=bias)

        def forward(self, x):
            return self.proj(x.view(-1, 3, 2, 4, 4)).view(-1, 8)

    model = torch.nn.ModuleDict({'with_bias': PatchEmbed(True), 'without_bias': PatchEmbed(False),
                                 'padded': torch.nn.Conv3d(3, 8, kernel_size=3, padding=1),          # not a patch cutter
                                 'strided': torch.nn.Conv3d(3, 8, kernel_size=4, stride=2)})          # nor this
    patches, clip = torch.randn(10, 3 * 2 * 4 * 4), torch.randn(2, 3, 4, 8, 8)
    before = {k: model[k](patches) for k in ('with_bias', 'without_bias')}
    clip_before = model['with_bias'].proj(clip)
    assert fast_patch_embeds(model) == 2
    assert 'forward' not in vars(model['padded']) and 'forward' not in vars(model['strided'])
    for k in before:
        assert torch.allclose(model[k](patches), before[k], atol=1e-5)
    assert torch.allclose(model['with_bias'].proj(clip), clip_before, atol=1e-5)    # a clip larger than one patch convolves as before
    assert fast_patch_embeds(model) == 0                                             # loading twice changes nothing more
    assert fast_patch_embeds(None) == 0
