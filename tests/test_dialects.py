"""System One dialects (OpenRouter, Zenmux, Gemini Decisions) against a strict fake that enforces each provider's
documented request contract and answers in its documented response shape."""
import base64
import copy
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from studio.catalog import public, register, registry
from studio.core import DEFAULT_CONFIG, Studio
from studio.documents import assemble
from studio.endpoint import SystemOneEndpoint, request_body
from studio.provider import validate_parameters

ROOT = Path(__file__).resolve().parent.parent
GEMINI_SAFETY = {"safety", "prohibited_content", "blocklist", "image_safety", "content_blocked"}


class StrictProvider(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _reply(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _bad(self, message):
        self.server.violations.append(message)
        return self._reply(400, {"error": {"code": 400, "message": message}})

    def do_POST(self):
        s, h = self.server, self.headers
        body = json.loads(self.rfile.read(int(h["Content-Length"])))
        s.requests.append({"path": self.path, "headers": dict(h), "body": body})
        if s.rate_limit_once and not s.limited:
            s.limited = True
            return self._reply(429, {"error": {"code": "RESOURCE_EXHAUSTED", "message": "quota"}})
        gemini = s.dialect == "gemini"
        if self.path != ("/v1beta/decisions" if gemini else "/api/v1/systemone"):
            return self._bad(f"wrong path {self.path}")
        if gemini and (h.get("x-goog-api-key") != "k" or "Authorization" in h):
            return self._bad("Gemini wants x-goog-api-key only")
        if not gemini and h.get("Authorization") == "Bearer broke":
            return self._reply(402, {"error": {"code": 402, "message": "Insufficient credits"}})
        if not gemini and h.get("Authorization") != "Bearer k":
            return self._bad("missing bearer key")
        allowed = {"model", "input", "questions"} if gemini else {"model", "state", "questions", "assets"}
        if set(body) - allowed or not body.get("model"):
            return self._bad(f"bad top-level fields {sorted(body)}")
        source = body["input"] if gemini else body["state"]
        if isinstance(source, list):
            if gemini:
                if not all(b["type"] in ("text", "image") for b in source) or not any(b["type"] == "image" and base64.b64decode(b["data"]) and b["mime_type"] for b in source):
                    return self._bad("bad Gemini content blocks")
            else:
                return self._bad("this provider takes images as assets, not parts")
        text = source if isinstance(source, str) else " ".join(b.get("text", "") for b in source)
        if not gemini and "assets" in body:
            ref, asset = next(iter(body["assets"].items()))
            if ref not in text or asset["type"] != "image" or asset["format"] not in ("png", "jpg", "jpeg") or "data:" in asset["data_base64"]:
                return self._bad("bad assets")
            base64.b64decode(asset["data_base64"])
        if gemini and "unsafe" in text:
            return self._reply(400, {"error": {"code": "safety", "message": "Blocked for safety"}})
        q = body["questions"]["q"]
        if q["type"] == "choice":
            keys = list(q["criteria"])
            if any(not k or k != k.strip() or len(k) > 128 for k in keys):
                return self._bad("bad option keys")
        else:
            keys = [str(i) for i in range(len(q["criteria"]))]
        if "refuse" in text:
            answer = {"type": "refusal"}
        else:
            word = text.rsplit(" ", 1)[-1]
            hot = int(word) % len(keys) if word.isdigit() else 0
            probs = {k: (0.9 if i == hot else 0.1 / (len(keys) - 1)) for i, k in enumerate(keys)}
            answer = {"type": q["type"], "probabilities": probs, "confidence": 0.9}
            answer.update({"choice": keys[hot]} if q["type"] == "choice" else {"score": float(hot), "legend": {}})
        usage = {"total_input_tokens": 55, "total_output_tokens": 0} if gemini else {"input_tokens": 66, "output_tokens": 1, "cost": 0.0001}
        self._reply(200, {"answers": {"q": answer}, "usage": usage, "model": body["model"]})


@pytest.fixture(params=["openrouter", "zenmux", "gemini"])
def provider(request):
    server = ThreadingHTTPServer(("127.0.0.1", 0), StrictProvider)
    server.dialect, server.requests, server.violations, server.rate_limit_once, server.limited = request.param, [], [], False, False
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()


def _base(server):
    port = server.server_address[1]
    return f"http://127.0.0.1:{port}/v1beta" if server.dialect == "gemini" else f"http://127.0.0.1:{port}/api/v1"


def _register(tmp_path, server, key="k", model="typesafe/jev-1.14"):
    payload = {"adapter": "systemone", "source": "endpoint", "dialect": server.dialect, "url": _base(server), "api_key": key}
    if server.dialect != "gemini":
        payload["model"] = model
    return register(tmp_path, payload)


def _config(key, mode="ordinal"):
    config = {**copy.deepcopy(DEFAULT_CONFIG), "model": key, "examples": []}
    if mode == "categories":
        config.update(mode="categories", options=[{"label": "Indoors", "description": "Inside."}, {"label": "Outdoors", "description": "Outside."},
                                                  {"label": "Water", "description": "On a boat."}])
    return config


def _items(n):
    return [{"text": f"Line {k}", "context": "", "image": None} for k in range(n)]


def test_registration_presets(tmp_path):
    gkey = register(tmp_path, {"adapter": "systemone", "source": "endpoint", "dialect": "gemini", "api_key": "k"})
    g = registry(tmp_path)[gkey]
    assert g["url"] == "https://generativelanguage.googleapis.com/v1beta/decisions" and g["model"] == "gemini-decision-1"
    assert public(g)["network"] == "generativelanguage.googleapis.com" and "api_key" not in public(g)
    okey = register(tmp_path, {"adapter": "systemone", "source": "endpoint", "dialect": "openrouter",
                               "url": "https://openrouter.ai/api/v1", "model": "typesafe/jev-1.14"})
    o = registry(tmp_path)[okey]
    assert o["url"] == "https://openrouter.ai/api/v1/systemone" and o["dialect"] == "openrouter"
    for dialect in ("openrouter", "zenmux"):
        with pytest.raises(ValueError, match="Name the model"):
            register(tmp_path, {"adapter": "systemone", "source": "endpoint", "dialect": dialect})
    with pytest.raises(ValueError, match="provider"):
        register(tmp_path, {"adapter": "systemone", "source": "endpoint", "dialect": "nope", "url": "https://x.example"})
    assert validate_parameters({"call": {"resolution": "high"}}, "systemone")
    with pytest.raises(ValueError):
        validate_parameters({"call": {"resolution": "huge"}}, "systemone")


@pytest.mark.parametrize("mode", ["ordinal", "categories"])
def test_each_dialect_meets_its_contract(tmp_path, provider, mode):
    engine = SystemOneEndpoint(tmp_path)
    engine.load(_register(tmp_path, provider))
    config = _config(engine.loaded, mode)
    results = engine.score(_items(7), config)
    assert provider.violations == []
    n = len(config["options"])
    assert [r["label_index"] for r in results] == [k % n for k in range(7)]
    assert all(r["fidelity"] == "reported" for r in results)
    assert results[0]["tokens"] == (55 if provider.dialect == "gemini" else 66)
    sent = provider.requests[-1]["body"]
    if mode == "categories":
        assert list(sent["questions"]["q"]["criteria"]) == ["Indoors", "Outdoors", "Water"]     # label names as keys


def test_images_per_dialect(tmp_path, provider):
    image = tmp_path / "frame.jpg"
    image.write_bytes(b"\xff\xd8\xff\xe0fakejpeg")
    engine = SystemOneEndpoint(tmp_path)
    engine.load(_register(tmp_path, provider))
    item = {"text": "", "context": "", "image": str(image)}
    if provider.dialect == "zenmux":
        with pytest.raises(ValueError, match="multipart"):
            engine.score([item], _config(engine.loaded))
        return
    result = engine.score([item], _config(engine.loaded))[0]
    assert provider.violations == [] and "probabilities" in result
    body = provider.requests[-1]["body"]
    if provider.dialect == "gemini":
        assert body["input"][0]["type"] == "image" and body["input"][0]["mime_type"] == "image/jpeg"
    else:
        assert body["assets"]["judy-target-image"]["format"] == "jpeg" and "judy-target-image" in body["state"]


def test_refusals_and_safety_blocks_are_item_errors(tmp_path, provider):
    engine = SystemOneEndpoint(tmp_path)
    engine.load(_register(tmp_path, provider))
    word = "unsafe" if provider.dialect == "gemini" else "refuse"
    results = engine.score([{"text": f"please {word} this", "context": "", "image": None}] + _items(2), _config(engine.loaded))
    assert results[0]["error_kind"] == "refused" and "probabilities" not in results[0]
    assert [r["label_index"] for r in results[1:]] == [0, 1]


def test_rate_limits_retry_and_credit_errors_are_clear(tmp_path, provider):
    provider.rate_limit_once = True
    engine = SystemOneEndpoint(tmp_path)
    engine.load(_register(tmp_path, provider))
    assert engine.score(_items(1), _config(engine.loaded))[0]["label_index"] == 0
    if provider.dialect != "gemini":
        broke = SystemOneEndpoint(tmp_path)
        broke.load(_register(tmp_path, provider, key="broke", model="typesafe/jev-latest"))
        with pytest.raises(ValueError, match="credits|refused"):
            broke.score(_items(1), _config(broke.loaded))


def test_request_bodies_match_the_documented_examples():
    config = _config("m", "categories")
    item = {"text": "The blue mug arrived cracked.", "context": "", "image": None}
    gemini = request_body(item, config, "gemini")
    assert set(gemini) == {"model", "input", "questions"} and gemini["model"] == "gemini-decision-1"
    assert gemini["input"].endswith("The blue mug arrived cracked.") and gemini["questions"]["q"]["type"] == "choice"
    jev = request_body(item, config, "openrouter", "typesafe/jev-1.14")
    assert set(jev) == {"model", "state", "questions"} and jev["questions"]["q"]["criteria"]["Indoors"] == "Inside."
    generic = request_body(item, config, "systemone")
    assert list(generic["questions"]["q"]["criteria"]) == ["0", "1", "2"]        # unchanged: KnowLine equivalence


def _await(studio, get, statuses, seconds=30):
    for _ in range(seconds * 20):
        value = get()
        if value and value["status"] in statuses:
            return value
        time.sleep(.05)
    raise AssertionError("stuck")


def test_blocked_item_in_trial_and_judge(tmp_path):
    server = ThreadingHTTPServer(("127.0.0.1", 0), StrictProvider)
    server.dialect, server.requests, server.violations, server.rate_limit_once, server.limited = "gemini", [], [], False, False
    threading.Thread(target=server.serve_forever, daemon=True).start()
    studio = Studio(tmp_path, ROOT)
    try:
        key = _register(tmp_path / "models", server)
        texts = ["Line 0", "Line 1", "an unsafe line", "Line 3"]
        doc = studio.save_document(assemble("s.txt", [{"text": t, "page": None} for t in texts]))
        studio.call("trial", {"document_id": doc["id"], "config": _config(key), "count": 4})
        trial = _await(studio, lambda: studio.call("trial_status"), {"complete", "error"})
        assert trial["status"] == "complete" and trial["over_limit"] == 0
        blocked = next(r for r in trial["results"] if r["index"] == 2)
        assert "safety" in blocked["error"] and sum("error" in r for r in trial["results"]) == 1
        job = studio.start({"document_id": doc["id"], "config": _config(key)})
        done = _await(studio, lambda: studio.call("job", {"id": job["id"]}), {"complete", "error"})
        assert done["status"] == "error" and done["message"].startswith("Item 3:") and len(done["results"]) == 2
    finally:
        studio.close()
        server.shutdown()
