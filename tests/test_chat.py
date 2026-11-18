"""Chat API engine against a fake OpenAI-compatible server whose capabilities can be switched off one by one."""
import copy
import json
import math
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from studio.catalog import public, register, registry
from studio.chat import ChatAPIEngine, letter_distribution, parse_letter
from studio.core import DEFAULT_CONFIG
from studio.provider import validate_parameters
from studio.worker import WorkerModels

ROOT = Path(__file__).resolve().parent.parent


class FakeChat(BaseHTTPRequestHandler):
    """Item "Line k" -> option letter k % n. Capabilities: logprobs, prefill, json_schema, reasoning_param.
    Without prefill support the first token leaks most probability to "The" (like real chat models)."""
    def log_message(self, *args):
        pass

    def _reply(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        s = self.server
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        s.requests.append({"auth": self.headers.get("Authorization"), "body": body})
        if s.rate_limit_once and not s.limited:
            s.limited = True
            return self._reply(429, {"error": "slow down"})
        if "reasoning_effort" in body and not s.caps["reasoning_param"]:
            return self._reply(400, {"error": {"message": "unknown field reasoning_effort"}})
        if "response_format" in body and not s.caps["json_schema"]:
            return self._reply(400, {"error": {"message": "response_format not supported"}})
        user = body["messages"][0]["content"]
        user = user if isinstance(user, str) else user[-1]["text"]
        n = user.count("\n", user.index("Options:")) - 1
        word = user.split("TARGET:\n", 1)[-1].split("\n", 1)[0].rsplit(" ", 1)[-1]
        hot = "ABCDEFGHIJ"[int(word) % n] if word.isdigit() else "A"
        prefilled = body["messages"][-1]["role"] == "assistant" and s.caps["prefill"]
        if "response_format" in body:
            text = json.dumps({"answer": hot})
        else:
            text = hot
        choice = {"message": {"role": "assistant", "content": text}}
        if body.get("logprobs") and s.caps["logprobs"]:
            leak = 0.0 if prefilled else s.leak
            top = [{"token": " " + hot if prefilled else hot, "logprob": math.log(0.9 * (1 - leak))}]
            top += [{"token": "The", "logprob": math.log(leak)}] if leak else []
            top += [{"token": c, "logprob": math.log(0.1 * (1 - leak) / (n - 1))} for c in "ABCDEFGHIJ"[:n] if c != hot]
            choice["logprobs"] = {"content": [{"token": top[0]["token"], "logprob": top[0]["logprob"], "top_logprobs": top}]}
        self._reply(200, {"choices": [choice], "usage": {"prompt_tokens": 77}})


@pytest.fixture
def chat():
    server = ThreadingHTTPServer(("127.0.0.1", 0), FakeChat)
    server.requests, server.leak, server.rate_limit_once, server.limited = [], 0.0, False, False
    server.caps = {"logprobs": True, "prefill": True, "json_schema": True, "reasoning_param": True}
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()


def _engine(tmp_path, chat, params=None, key_text="sk-x"):
    key = register(tmp_path, {"adapter": "openai", "source": "endpoint", "url": f"http://127.0.0.1:{chat.server_address[1]}/v1",
                              "model": "fake-1b", "api_key": key_text})
    engine = ChatAPIEngine(tmp_path)
    engine.load(key, "auto", params)
    return engine, {**copy.deepcopy(DEFAULT_CONFIG), "model": key, "examples": []}


def _items(n):
    return [{"text": f"Line {k}", "context": "", "image": None} for k in range(n)]


def test_registration_requires_model_normalises_url_and_hides_key(tmp_path, chat):
    with pytest.raises(ValueError, match="Name the model"):
        register(tmp_path, {"adapter": "openai", "source": "endpoint", "url": "http://127.0.0.1:1/v1"})
    key = register(tmp_path, {"adapter": "openai", "source": "endpoint", "url": "https://api.example.com/v1/", "model": "m", "api_key": "sk-1"})
    info = registry(tmp_path)[key]
    assert info["url"] == "https://api.example.com/v1/chat/completions" and info["api_key"] == "sk-1"
    assert "api_key" not in public(info) and public(info)["network"] == "api.example.com"


def test_token_probabilities_with_prefill(tmp_path, chat):
    chat.leak = 0.3                                       # without the prefill, 30% goes to "The"
    engine, config = _engine(tmp_path, chat)
    assert engine.profile["method"] == "top-k" and engine.profile["prefill"] and engine.profile["json_schema"]
    results = engine.score(_items(7), config)
    assert [r["label_index"] for r in results] == [k % 5 for k in range(7)]
    assert all(r["fidelity"] == "top-k" and r["coverage"] > 0.99 and r["tokens"] == 77 for r in results)
    sent = [r["body"] for r in chat.requests if r["body"].get("logprobs")][-1]
    assert sent["messages"][-1] == {"role": "assistant", "content": "Answer:"} and sent["max_tokens"] == 1
    assert sent["reasoning_effort"] == "none" and sent["model"] == "fake-1b"
    assert {r["auth"] for r in chat.requests} == {"Bearer sk-x"}


def test_no_token_probabilities_falls_back_to_constrained_sampling(tmp_path, chat):
    chat.caps["logprobs"] = False
    engine, config = _engine(tmp_path, chat, {"call": {"samples": 4}})
    assert engine.profile["method"] == "sampled" and "4 samples" in engine.profile["summary"]
    results = engine.score(_items(3), config)
    assert [r["label_index"] for r in results] == [0, 1, 2]
    assert all(r["fidelity"] == "sampled" and r["valid_samples"] == 4 and r["certainty"] == 1.0 for r in results)
    assert all("response_format" in r["body"] for r in chat.requests[-12:])


def test_sampling_without_json_schema_parses_plain_letters(tmp_path, chat):
    chat.caps.update(logprobs=False, json_schema=False)
    engine, config = _engine(tmp_path, chat, {"call": {"samples": 2}})
    assert not engine.profile["json_schema"]
    assert [r["label_index"] for r in engine.score(_items(4), config)] == [0, 1, 2, 3]


def test_low_coverage_without_prefill_falls_back_per_item(tmp_path, chat):
    chat.caps["prefill"], chat.leak = False, 0.7          # "The" takes 70% of the first token
    engine, config = _engine(tmp_path, chat, {"call": {"samples": 3}})
    assert engine.profile["method"] == "sampled"          # probe coverage 0.3 < min_coverage 0.5
    chat.leak = 0.3
    engine, config = _engine(tmp_path, chat, {"call": {"samples": 3}})
    assert engine.profile["method"] == "top-k" and not engine.profile["prefill"]
    results = engine.score(_items(3), config)
    assert all(r["fidelity"] == "top-k" and 0.69 < r["coverage"] < 0.71 for r in results)


def test_forcing_top_k_on_a_service_without_it_fails_clearly(tmp_path, chat):
    chat.caps["logprobs"] = False
    with pytest.raises(ValueError, match="token probabilities"):
        _engine(tmp_path, chat, {"call": {"method": "top-k"}})


def test_reasoning_flag_dropped_when_rejected_and_rate_limit_retried(tmp_path, chat):
    chat.caps["reasoning_param"] = False
    chat.rate_limit_once = True
    engine, config = _engine(tmp_path, chat)
    assert not engine.profile["reasoning_param"]
    assert [r["label_index"] for r in engine.score(_items(2), config)] == [0, 1]
    assert not any("reasoning_effort" in r["body"] for r in chat.requests[-2:])


def test_helpers():
    top = [{"token": " B", "logprob": math.log(0.5)}, {"token": "b", "logprob": math.log(0.2)},
           {"token": "The", "logprob": math.log(0.3)}]
    values, coverage = letter_distribution(top, ["A", "B"])
    assert values == pytest.approx([0, 0.7]) and coverage == pytest.approx(0.7)
    assert parse_letter('{"answer": "C"}', list("ABC")) == "C"
    assert parse_letter("Answer: B", list("ABC")) == "B" and parse_letter("Z", list("ABC")) is None


def test_parameters():
    assert validate_parameters({"call": {"method": "sampled", "samples": 9, "extra": {"top_k": 1}}}, "openai")
    for bad in ({"method": "magic"}, {"samples": 0}, {"min_coverage": 2}, {"extra": []}, {"threshold": 1}):
        with pytest.raises(ValueError):
            validate_parameters({"call": bad}, "openai")


def test_chat_engine_runs_in_the_worker(tmp_path, chat):
    key = register(tmp_path / "models", {"adapter": "openai", "source": "endpoint", "model": "fake-1b",
                                         "url": f"http://127.0.0.1:{chat.server_address[1]}/v1"})
    models = WorkerModels(tmp_path / "models", ROOT, tmp_path / "logs")
    try:
        models.load(key)
        assert models.device == "remote · 127.0.0.1" and models.batching["profile"]["method"] == "top-k"
        results = models.score(_items(4), {**copy.deepcopy(DEFAULT_CONFIG), "model": key, "examples": []})
        assert [r["label_index"] for r in results] == [0, 1, 2, 3] and results[0]["fidelity"] == "top-k"
    finally:
        models.close()
