"""Model worker: every model runs in a child process (`Judy.exe --worker` / `python desktop.py --worker`).

Why: stopping a run can end the process instead of waiting on a native model call, a crash in model code
cannot take the window down, and network engines live outside the UI process.

Protocol: one JSON object per line. Requests on stdin: {"id", "op", "args"}. Replies on a private copy of
stdout: {"id", "ok": true, "value"} or {"id", "ok": false, "error", "kind"}. Everything libraries print goes
to stderr, which the parent writes to logs/worker.log.
"""
from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import threading
import traceback
from pathlib import Path

from .catalog import installed, public, registry


MODEL_CALLS = ("count", "score", "score_many")      # these need the model that was loaded in the worker


class WorkerStopped(Exception):
    """The worker ended mid-call: `interrupted` when Judy stopped it on purpose, otherwise it crashed."""

    def __init__(self, message, interrupted=False):
        super().__init__(message)
        self.interrupted = interrupted


# --- inside the worker --------------------------------------------------------------------------
class Engines:
    """Routes calls to the engine for the loaded model: local Transformers or a System One endpoint."""

    def __init__(self, root):
        self.root = Path(root)
        self.active = None
        self.engines = {}
        self.renderer = None
        self.embedder = None
        self.detector = None
        self.recognizer = None

    def _make_room(self, keep=None):
        """Only one kind of model stays in memory at a time."""
        for engine in self.engines.values():
            if engine.loaded:
                engine.unload()
        self.active = None
        for helper in (self.embedder, self.detector, self.recognizer):
            if helper is not None and helper is not keep and helper.model is not None:     # clearing memory is slow, so skip idle helpers
                helper.unload()

    def detect(self, paths, names):
        if self.detector is None:
            from .detect import Detector
            self.detector = Detector(self.root)
        self._make_room(self.detector)
        return {"results": self.detector.detect(paths, names), "engine": self.describe()}

    def mentions(self, texts, names):
        if self.recognizer is None:
            from .recognize import Recognizer
            self.recognizer = Recognizer(self.root)
        self._make_room(self.recognizer)
        return {"results": self.recognizer.find(texts, names), "engine": self.describe()}

    def embed(self, kind, items, query=False):
        """Meaning vectors. A judging model is unloaded first, so the two never compete for memory."""
        self._make_room(self.embedder)
        if self.embedder is None:
            from .embed import Embedder
            self.embedder = Embedder(self.root)
        vectors = self.embedder.embed(kind, items, query)
        return {"vectors": base64.b64encode(vectors.tobytes()).decode("ascii"), "shape": list(vectors.shape), "engine": self.describe()}

    def _engine(self, adapter):
        kind = {"systemone": "endpoint", "openai": "chat"}.get(adapter, "local")
        if kind != "local":
            from .network import require_api_engines
            require_api_engines(self.root.parent)       # the worker's root is the data folder's models folder
        if kind not in self.engines:
            if kind == "endpoint":
                from .endpoint import SystemOneEndpoint
                self.engines[kind] = SystemOneEndpoint(self.root)
            elif kind == "chat":
                from .chat import ChatAPIEngine
                self.engines[kind] = ChatAPIEngine(self.root)
            else:
                from .models import ModelManager
                self.engines[kind] = ModelManager(self.root)
        return self.engines[kind]

    def describe(self):
        e = self.active
        return {"loaded": e and e.loaded, "device": e and e.device, "limit": e and e.limit,
                "batching": e and e.batching, "batch_size": e.batch_size() if e and e.loaded else 1}

    def load(self, key, preference="auto", parameters=None):
        engine = self._engine(registry(self.root)[key]["adapter"])
        for helper in (self.embedder, self.detector, self.recognizer):
            if helper:
                helper.unload()
        for other in self.engines.values():
            if other is not engine and other.loaded:
                other.unload()
        self.active = None
        engine.load(key, preference, parameters)
        self.active = engine
        return self.describe()

    def unload(self):
        for engine in self.engines.values():
            engine.unload()
        self.active = None
        return self.describe()

    def count(self, items, config):
        return self.active.count(items, config)

    def score(self, items, config):
        results = self.active.score(items, config)
        return {"results": results, "engine": self.describe()}

    def score_many(self, items, configs):
        results = self.active.score_many(items, configs)
        return {"results": results, "engine": self.describe()}

    def fields(self):
        return self.active.catalog_fields() if self.active else {}

    def render_prompt(self, key, plain, marked, parameters=None):
        if self.renderer is None:
            from .models import TemplateRenderer
            self.renderer = TemplateRenderer(self.root)
        return self.renderer.render(key, plain, marked, parameters)


def opt_out_of_power_throttling():
    """Windows may run a windowless background process in efficiency mode (EcoQoS: low clocks, efficiency
    cores). Model code issues many small GPU launches from the CPU, so that can make scoring many times slower.
    Ask Windows to run the worker at full speed, as it would the app itself."""
    if sys.platform != "win32" or os.environ.get("JUDY_WORKER_THROTTLE") == "1":
        return False
    import ctypes
    from ctypes import wintypes

    class PowerThrottlingState(ctypes.Structure):
        _fields_ = [("Version", wintypes.ULONG), ("ControlMask", wintypes.ULONG), ("StateMask", wintypes.ULONG)]
    PROCESS_POWER_THROTTLING_EXECUTION_SPEED, ProcessPowerThrottling = 0x1, 4
    state = PowerThrottlingState(1, PROCESS_POWER_THROTTLING_EXECUTION_SPEED, 0)   # control speed: not throttled
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.SetProcessInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    return bool(kernel32.SetProcessInformation(kernel32.GetCurrentProcess(), ProcessPowerThrottling,
                                               ctypes.byref(state), ctypes.sizeof(state)))


def serve(root):
    # Work at the file-descriptor level: a windowed (frozen) process may have sys.stdin/stdout set to None.
    # Nothing may print before stdout is redirected below.
    requests_in = os.fdopen(os.dup(0), "rb")
    replies = os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1)
    os.dup2(2, 1)                       # library prints can no longer corrupt the protocol
    sys.stdout = sys.stderr = os.fdopen(os.dup(2), "w", encoding="utf-8", buffering=1)
    print(f"worker {os.getpid()}: power throttling opt-out {'applied' if opt_out_of_power_throttling() else 'not applied'}", flush=True)
    engines = Engines(root)
    for line in requests_in:
        request = json.loads(line)
        try:
            value = getattr(engines, request["op"])(**request.get("args", {}))
            reply = {"id": request["id"], "ok": True, "value": value}
        except ValueError as exc:
            reply = {"id": request["id"], "ok": False, "error": str(exc), "kind": "value"}
        except Exception as exc:  # unexpected: keep the trace in the worker log, report the message
            traceback.print_exc()
            reply = {"id": request["id"], "ok": False, "error": f"{type(exc).__name__}: {exc}", "kind": "error"}
        replies.write(json.dumps(reply, ensure_ascii=False, default=str) + "\n")


# --- in the app ------------------------------------------------------------------------------------
class WorkerModels:
    """Studio's model interface, backed by the worker process. Starts the worker on first use."""

    def __init__(self, root, app_root, log_dir):
        self.root, self.app_root, self.log_dir = Path(root), Path(app_root), Path(log_dir)
        self.process = None
        self.lock = threading.Lock()          # one call at a time
        self.interrupted = False
        self.loaded = self.device = self.limit = self.batching = None
        self._batch_size, self.sequence = 1, 0

    # process management
    def command(self):
        if getattr(sys, "frozen", False):
            return [sys.executable, "--worker", "--root", str(self.root)]
        return [sys.executable, str(self.app_root / "desktop.py"), "--worker", "--root", str(self.root)]

    def _start(self):
        self.log_dir.mkdir(parents=True, exist_ok=True)
        log = open(self.log_dir / "worker.log", "a", encoding="utf-8")
        self.process = subprocess.Popen(self.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log,
                                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        log.close()
        self.interrupted = False

    def _forget(self):
        self.process = None
        self.loaded = self.device = self.limit = self.batching = None
        self._batch_size = 1

    def interrupt(self):
        """End the worker now (from any thread). An in-flight call raises WorkerStopped(interrupted=True)."""
        process = self.process
        if process and process.poll() is None:
            self.interrupted = True
            process.kill()

    def close(self):
        self.interrupt()

    def _call(self, op, **args):
        with self.lock:
            if self.process and self.process.poll() is not None and self.loaded and op in MODEL_CALLS:
                self._ended(self.process.returncode)    # it died between calls, taking the loaded model with it
            if not self.process or self.process.poll() is not None:
                self._forget()      # a new worker starts with nothing loaded
                self._start()
            self.sequence += 1
            process = self.process
            reply = None
            try:
                process.stdin.write((json.dumps({"id": self.sequence, "op": op, "args": args}, ensure_ascii=False) + "\n").encode("utf-8"))
                process.stdin.flush()
                while reply is None:
                    line = process.stdout.readline()
                    if not line:
                        break
                    try:
                        candidate = json.loads(line)
                    except ValueError:      # stray output from native code: not a reply, keep reading
                        continue
                    if isinstance(candidate, dict) and candidate.get("id") == self.sequence:
                        reply = candidate
            except (BrokenPipeError, OSError):
                reply = None
            if reply is None:
                self._ended(process.wait())
            if not reply["ok"]:
                raise ValueError(reply["error"])
            return reply["value"]

    def _ended(self, code):
        interrupted = self.interrupted
        self._forget()
        if interrupted:
            raise WorkerStopped("Stopped.", interrupted=True)
        raise WorkerStopped(f"The model process stopped unexpectedly (exit code {code}). "
                            "Completed items are saved; see data/logs/worker.log.")

    def _remember(self, described):
        self.loaded, self.device, self.limit = described["loaded"], described["device"], described["limit"]
        self.batching, self._batch_size = described["batching"], described["batch_size"] or 1

    # model interface used by Studio
    def load(self, key, preference="auto", parameters=None):
        info = registry(self.root)[key]
        if not installed(info):
            raise ValueError(f"Download {info['name']} in the model library first.")
        self._remember(self._call("load", key=key, preference=preference, parameters=parameters))

    def unload(self):
        if self.process and self.process.poll() is None:
            self._remember(self._call("unload"))
        else:
            self._forget()

    def count(self, items, config):
        return self._call("count", items=items, config=config)

    def score(self, items, config):
        reply = self._call("score", items=items, config=config)
        self._remember(reply["engine"])
        return reply["results"]

    def score_many(self, items, configs):
        reply = self._call("score_many", items=items, configs=configs)
        self._remember(reply["engine"])
        return reply["results"]

    def detect(self, paths, names):
        reply = self._call("detect", paths=paths, names=names)
        self._remember(reply["engine"])
        return reply["results"]

    def mentions(self, texts, names):
        reply = self._call("mentions", texts=texts, names=names)
        self._remember(reply["engine"])
        return reply["results"]

    def embed(self, kind, items, query=False):
        import numpy as np
        reply = self._call("embed", kind=kind, items=items, query=query)
        self._remember(reply["engine"])
        return np.frombuffer(base64.b64decode(reply["vectors"]), np.float32).reshape(reply["shape"])

    def batch_size(self):
        return self._batch_size

    def catalog_fields(self, key):
        return self._call("fields") if self.loaded == key else None

    def render_prompt(self, key, plain, marked, parameters=None):
        """A language model's final prompt. Skipped rather than queued while the worker is busy scoring."""
        if self.lock.locked():
            raise ValueError("The model process is busy.")
        return self._call("render_prompt", key=key, plain=plain, marked=marked, parameters=parameters)

    def status(self):
        return [{**public(info), "installed": installed(info), "loaded": self.loaded == key}
                for key, info in registry(self.root).items()]
