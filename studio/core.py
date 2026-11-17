from __future__ import annotations

import copy
import csv
import io
import json
import os
import subprocess
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .documents import assemble, chunks_for, import_document
from .models import MODELS, ModelManager
from .catalog import registry, register, ADAPTERS
from .media import import_images, import_video, media_chunks
from .structured import preview_records, import_records
from .provider import validate_parameters, parameter_catalog

DEFAULT_OPTIONS = [
    {"label": "Calm", "description": "Little uncertainty, conflict, or anticipation of consequences."},
    {"label": "Unease", "description": "A subtle unresolved concern or anticipation; little immediate pressure."},
    {"label": "Building", "description": "Meaningful uncertainty or conflict with consequences that matter."},
    {"label": "High", "description": "Strong suspense or conflict; a consequential outcome feels near."},
    {"label": "Extreme", "description": "Immediate, intense unresolved stakes; the outcome feels critical."},
]
DEFAULT_CONFIG = {"model": "knowline", "unit": "paragraphs", "size": 1, "context": 0,
                  "name": "Narrative tension", "mode": "ordinal", "options": DEFAULT_OPTIONS,
                  "instructions": "Rate the reader's anticipation of consequential unresolved outcomes in TARGET. Consider stakes, uncertainty, conflict, and immediacy. Action, negative emotion, and violent words alone do not imply high tension."}


def atomic_json(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


# Run storage: runs/<id>.json holds the job without results; runs/<id>.results.jsonl holds one
# result per line, appended as each item completes. Older runs embedded "results" in the JSON file
# and are migrated on load.
RUN_STORAGE = 2


def results_path(runs, id):
    return Path(runs) / (id + ".results.jsonl")


def write_results(path, results):
    tmp = path.with_suffix(".tmp")
    tmp.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in results), encoding="utf-8")
    tmp.replace(path)


def read_results(path):
    """Read consecutive results. A torn or out-of-order tail (e.g. a crash mid-write) is dropped and
    the file rewritten so later appends start on a clean line."""
    if not path.exists():
        return []
    results, clean = [], True
    with open(path, encoding="utf-8") as stream:
        for line in stream:
            try:
                row = json.loads(line)
            except ValueError:
                clean = False
                break
            if not line.endswith("\n") or not isinstance(row, dict) or row.get("index") != len(results):
                clean = False
                break
            results.append(row)
    if not clean:
        write_results(path, results)
    return results


def validate_config(value):
    c = copy.deepcopy(value)
    if not isinstance(c.get('model'), str) or not c['model']:
        raise ValueError("Select a supported local model.")
    if c.get("mode") not in ("ordinal", "categories"):
        raise ValueError("Select ordered levels or categories.")
    if not isinstance(c.get("options"), list) or not 2 <= len(c["options"]) <= 20:
        raise ValueError("Use between 2 and 20 options.")
    names = []
    for o in c["options"]:
        if not isinstance(o, dict):
            raise ValueError("Each option needs a label and description.")
        o["label"] = str(o.get("label", "")).strip()
        o["description"] = str(o.get("description", "")).strip()
        if not o["label"] or len(o["label"]) > 80 or len(o["description"]) > 1000:
            raise ValueError("Each option needs a label (up to 80 characters) and a description up to 1,000 characters.")
        names.append(o["label"].casefold())
    if len(set(names)) != len(names):
        raise ValueError("Option labels must be unique.")
    if not str(c.get("instructions", "")).strip() or len(c["instructions"]) > 8000:
        raise ValueError("Describe what to track, in up to 8,000 characters.")
    if not str(c.get("name", "")).strip() or len(c["name"]) > 120:
        raise ValueError("Give the track a name up to 120 characters.")
    if type(c.get("context", 0)) is not int or not 0 <= c.get("context", 0) <= 1000:
        raise ValueError("Preceding context must be 0â€“1,000 words.")
    c["provider"] = validate_parameters(c.get("provider"))
    return c


class Studio:
    def __init__(self, root, app_root=None):
        self.root = Path(root)
        self.app_root = Path(app_root or Path(__file__).resolve().parent.parent)
        for d in ("documents", "runs", "models", "logs", "media"):
            (self.root / d).mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="analysis")
        self.models = ModelManager(self.root / "models")
        self.jobs = {}
        self.cancel = {}
        self.downloads = {}
        self.closed = False
        self.model_loading = False
        self.model_error = None
        for path in (self.root / "runs").glob("*.json"):
            try:
                job = json.loads(path.read_text(encoding="utf-8"))
                stored = results_path(self.root / "runs", job["id"])
                if job.get("storage") != RUN_STORAGE:
                    # Legacy run: move embedded results into the append-only file, then drop them from the JSON.
                    write_results(stored, job.get("results", []))
                    job["results"] = job.get("results", [])
                    job["storage"] = RUN_STORAGE
                    self._save(job)
                else:
                    job["results"] = read_results(stored)
                if job["status"] in ("running", "loading", "preflight", "queued", "pausing"):
                    job["status"] = "paused"
                    job["message"] = "Interrupted last session. Resume to continue."
                self.jobs[job["id"]] = job
            except (ValueError, KeyError, TypeError):
                continue

    def _document(self, id):
        if not isinstance(id, str) or not all(c in "0123456789abcdef" for c in id) or len(id) != 32:
            raise ValueError("Document not found.")
        return json.loads((self.root / "documents" / (id + ".json")).read_text(encoding="utf-8"))

    def import_file(self, path, ocr=False):
        doc = import_document(path, self.root / "models" / "docling", ocr=ocr)
        return self.save_document(doc)

    def save_document(self, doc):
        doc["id"] = uuid.uuid4().hex
        atomic_json(self.root / "documents" / (doc["id"] + ".json"), doc)
        return doc

    def _save(self, job):
        """Persist job metadata. Results are stored separately; see _append_result."""
        atomic_json(self.root / "runs" / (job["id"] + ".json"),
                    {**{k: v for k, v in job.items() if k != "results"}, "storage": RUN_STORAGE})

    def _append_result(self, job, row):
        with open(results_path(self.root / "runs", job["id"]), "a", encoding="utf-8") as stream:
            stream.write(json.dumps(row, ensure_ascii=False) + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        job["results"].append(row)

    def progress(self, id, since=0):
        """Status plus only the results added after `since`, without chunks, for cheap polling."""
        if type(since) is not int or since < 0:
            raise ValueError("Invalid progress position.")
        with self.lock:
            job = self.jobs[id]
            return {"status": job["status"], "message": job.get("message"), "device": job.get("device"),
                    "elapsed_seconds": job.get("elapsed_seconds"), "total": len(job["chunks"]),
                    "count": len(job["results"]), "results": copy.deepcopy(job["results"][since:])}

    def _update(self, id, **values):
        with self.lock:
            self.jobs[id].update(values)
            self._save(self.jobs[id])

    def _run(self, id):
        try:
            with self.lock:
                job = self.jobs[id]
                config = copy.deepcopy(job["config"])
                chunks = job["chunks"]
                event = self.cancel[id]
            self._update(id, status="loading", message="Loading the local modelâ€¦")
            if config.get('provider'):
                self.models.load(config['model'], config.get('device', 'auto'), config['provider'])
            elif config.get('device', 'auto') == 'auto':
                self.models.load(config["model"])
            else:
                self.models.load(config['model'], config['device'])
            self._update(id, status="preflight", message="Checking every chunk against the modelâ€™s input limitâ€¦")
            doc = self._document(job["document_id"])
            contexts = []
            for chunk in chunks:
                if event.is_set():
                    self._update(id, status="paused", message="Paused. Completed chunks are saved.")
                    return
                before = " ".join(doc["text"][:chunk["start"]].split()[-config["context"]:]) if config["context"] else ""
                contexts.append(before)
                prepared = self._prepare(chunk, config, before)
                limit = getattr(self.models, 'limit', registry(self.root / 'models')[config['model']]['limit'])
                if prepared["count"] > limit:
                    raise ValueError(f"Item {chunk['index'] + 1} exceeds {limit:,} tokens. Reduce chunk size or the rubric. No text was truncated.")
            started = time.monotonic()
            self._update(id, status="running", message="Classifyingâ€¦", device=self.models.device)
            for index in range(len(job["results"]), len(chunks)):
                if event.is_set():
                    self._update(id, status="paused", message="Paused. Completed chunks are saved.")
                    return
                answer = self.models.predict(self._prepare(chunks[index], config, contexts[index]), config)
                with self.lock:
                    # Append one line instead of rewriting the whole run, so saving stays constant-time per item.
                    self._append_result(job, {"index": index, **answer})
                    job["message"] = f"{len(job['results'])} / {len(chunks)}"
                    job["elapsed_seconds"] = round(time.monotonic() - started, 2)
            self._update(id, status="complete", message="Analysis complete. Saved on this computer.")
        except Exception as exc:
            self._update(id, status="error", message=str(exc))

    def _prepare(self, chunk, config, context):
        if chunk.get('image'):
            image = (self.root / 'media' / chunk['image']).resolve()
            if not image.is_relative_to((self.root / 'media').resolve()):
                raise ValueError('Invalid media path.')
            return self.models.prepare('', config, '', image=image)
        return self.models.prepare(chunk['text'], config, context)

    def active(self):
        return self.model_loading or any(j['status'] in ('running', 'loading', 'preflight', 'queued', 'pausing') for j in self.jobs.values())

    def load_model(self, key, device, parameters=None):
        with self.lock:
            if self.active():
                raise ValueError('Wait for the current operation to finish.')
            self.model_loading, self.model_error = True, None
        def work():
            try:
                self.models.load(key, device, parameters)
            except Exception as exc:
                self.model_error = str(exc)
                self.models.unload()
            finally:
                self.model_loading = False
        self.executor.submit(work)
        return True

    def start(self, payload):
        config = validate_config(payload["config"])
        doc = self._document(payload["document_id"])
        items = registry(self.root / 'models')
        if config['model'] not in items:
            raise ValueError('Select a model from the library.')
        modality = doc.get('modality', 'text')
        if modality not in items[config['model']]['modalities']:
            raise ValueError('The selected model does not support this input. Load a compatible model.')
        chunks = media_chunks(doc) if modality != 'text' else chunks_for(doc, config['unit'], config['size'])
        with self.lock:
            if self.active():
                raise ValueError("Pause the current analysis before starting another.")
            id = uuid.uuid4().hex
            model_info = items[config['model']]
            manifest = Path(model_info['path']) / 'ready.json'
            if not manifest.exists() and model_info.get('source') != 'local':
                raise ValueError("Install the selected model in Models & setup first.")
            job = {"id": id, "document_id": doc["id"], "document_name": doc["name"], "config": config,
                   "chunks": chunks, "results": [], "status": "queued", "message": "Waiting to startâ€¦",
                   "created": time.time(), "model_manifest": json.loads(manifest.read_text()) if manifest.exists() else model_info,
                   "modality": modality, "model_name": model_info['name'],
                   "method": "Expected rubric level, scaled to 0â€“100. Category charts do not imply order."}
            self.jobs[id] = job
            self.cancel[id] = threading.Event()
            self._save(job)
            self.executor.submit(self._run, id)
            return copy.deepcopy(job)

    def setup(self, key):
        if key not in (*registry(self.root / 'models'), "docling"):
            raise ValueError("Unknown model.")
        with self.lock:
            if key in self.downloads and self.downloads[key].poll() is None:
                return {"status": "downloading"}
            log = open(self.root / "logs" / ("download-" + key + ".log"), "w", encoding="utf-8")
            python = os.environ.get("NARRATIVE_PYTHON", sys.executable)
            command = ([python, "--download", key, "--root", str(self.root / "models")] if getattr(sys, "frozen", False)
                       else [python, str(self.app_root / "download_models.py"), key, "--root", str(self.root / "models")])
            p = subprocess.Popen(command,
                                 stdout=log, stderr=log, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            log.close()
            self.downloads[key] = p
            return {"status": "downloading"}

    def call(self, method, payload=None):
        p = payload or {}
        if method == "status":
            states = {}
            for path in (self.root / 'models').glob('*-download.json'):
                try:
                    value = json.loads(path.read_text())
                    key = path.name.removesuffix('-download.json')
                    if value['status'] == 'downloading' and key not in self.downloads:
                        value.update(status='error', message='Download paused when Judy closed. Choose Retry to continue.')
                    states[key] = {**value, 'detail': value['message']}
                except (ValueError, OSError, KeyError):
                    pass
            for key, proc in self.downloads.items():
                code = proc.poll()
                log = self.root / "logs" / ("download-" + key + ".log")
                tail = log.read_text(encoding="utf-8", errors="replace")[-1200:] if log.exists() else ""
                value = states.get(key, {})
                states[key] = {"status": "downloading" if code is None else "complete" if code == 0 else "error",
                               "detail": value.get('message') or ('Connecting to the model repositoryâ€¦' if code is None else tail),
                               "log": tail}
            return {"models": self.models.status(), "pdf_ready": (self.root / "models" / "docling" / "ready.json").exists(),
                    "downloads": states, "defaults": DEFAULT_CONFIG, "data_path": str(self.root),
                    "media_base": (self.root / 'media').resolve().as_uri() + '/', 'adapters': ADAPTERS,
                    'model_loading': self.model_loading, 'model_error': self.model_error}
        if method == 'load_model':
            return self.load_model(p['key'], p.get('device', 'auto'), p.get('provider'))
        if method == 'model_parameters':
            info = registry(self.root / 'models')[p['key']]
            return parameter_catalog(info, self.models)
        if method == 'validate_parameters':
            info = registry(self.root / 'models')[p['key']]
            return validate_parameters(p.get('provider'), info['adapter'])
        if method == 'unload_model':
            if self.active():
                raise ValueError('Wait for the current operation to finish.')
            self.models.unload()
            return True
        if method == 'register_model':
            if self.active():
                raise ValueError('Wait for the current operation to finish.')
            return register(self.root / 'models', p)
        if method == 'import_images':
            return self.save_document(import_images(p['paths'], self.root / 'media'))
        if method == 'preview_records':
            return preview_records(p['path'], p.get('options'))
        if method == 'import_records':
            return self.save_document(import_records(p['path'], p.get('options')))
        if method == 'import_video':
            return self.save_document(import_video(p['path'], self.root / 'media', p.get('interval', 2), p.get('start', 0), p.get('end')))
        if method == 'paste':
            text = str(p.get('text', ''))
            if len(text) > 5_000_000:
                raise ValueError('Paste up to 5 million characters.')
            return self.save_document(assemble(p.get('name') or 'Untitled text', [{'text': t, 'page': None} for t in text.split('\n\n')]))
        if method == 'save_view':
            if len(json.dumps(p['view'])) > 300000:
                raise ValueError('View settings are too large.')
            with self.lock:
                self._update(p['id'], view=p['view'])
            return True
        if method == 'settings':
            path = self.root / 'settings.json'
            with self.lock:
                if 'value' in p:
                    atomic_json(path, p['value'])
                return json.loads(path.read_text()) if path.exists() else {}
        if method == "import":
            return self.import_file(p["path"], p.get("ocr", False))
        if method == "sample":
            path = self.app_root / "sample.txt"
            doc = import_document(str(path), self.root / "models" / "docling")
            return self.save_document(assemble("The last ferry.txt", doc["blocks"][1:]))
        if method == "example":
            doc = import_document(str(self.app_root / "sample.txt"), self.root / "models" / "docling")
            return assemble("The last ferry", doc["blocks"][1:])
        if method == "document":
            return self._document(p["id"])
        if method == "preview":
            doc = self._document(p['document_id'])
            return media_chunks(doc) if doc.get('modality', 'text') != 'text' else chunks_for(doc, p['unit'], p['size'])
        if method == "start":
            return self.start(p)
        if method == "job":
            with self.lock:
                return copy.deepcopy(self.jobs[p["id"]])
        if method == "progress":
            return self.progress(p["id"], p.get("since", 0))
        if method == "history":
            with self.lock:
                return [{k: j[k] for k in ("id", "document_name", "created", "status", "config")} for j in sorted(self.jobs.values(), key=lambda j: j["created"], reverse=True)]
        if method == "pause":
            with self.lock:
                id = p["id"]
                if id in self.cancel and self.jobs[id]["status"] in ("queued", "loading", "running", "preflight"):
                    self.cancel[id].set()
                    self._update(id, status="pausing", message="Pausing after the current operationâ€¦")
            return True
        if method == "resume":
            with self.lock:
                id = p["id"]
                if self.jobs[id]["status"] not in ("paused", "error"):
                    raise ValueError("This run cannot be resumed.")
                if self.active():
                    raise ValueError("Another analysis is still active.")
                self.cancel[id] = threading.Event()
                self._update(id, status="queued", message="Resumingâ€¦")
                self.executor.submit(self._run, id)
            return True
        if method == "setup":
            return self.setup(p["key"])
        raise ValueError("Unknown operation.")

    def close(self):
        self.closed = True
        for event in self.cancel.values():
            event.set()
        for proc in self.downloads.values():
            if proc.poll() is None:
                proc.terminate()
        self.executor.shutdown(wait=False, cancel_futures=True)
