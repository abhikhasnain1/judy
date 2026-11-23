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

from .network import require_api_engines
from .documents import assemble, chunks_for, import_document
from .models import EXAMPLE_ADAPTERS, MODELS, TAG_ADAPTERS, ModelManager
from .worker import WorkerModels, WorkerStopped

PREFLIGHT_STEP = 256   # items per input-limit check call (pause is honoured between calls)
STOP_GRACE = 3.0       # seconds a pause/stop may wait for the current batch before the worker is ended
from .claims import ClaimChecks
from .mentions import MentionFinder
from .safe_files import replace_file
from .scorecard import Scorecard
from .rubric_test import RubricTests
from .catalog import registry, register, installed, list_api_models, public, ADAPTERS, CATALOG, EMBEDDERS
from . import database, tags as tagging
from .audio import import_audio
from .batch import BatchQueue
from .library import FileLibrary
from .maps import SimilarityMaps
from .objects import ObjectFinder
from .media import import_images, import_video, media_chunks
from .prompts import preview as prompt_preview, template_block, template_request, uses_examples
from .rubrics import RubricLibrary, rubric_key, validate_content
from .structured import preview_records, import_records
from .provider import validate_parameters, parameter_catalog
from .questions import QuestionSets
from .search import Search, Tasks
from .smart import SmartLabels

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
    replace_file(tmp, path)


# Run storage: runs/<id>.json holds the job without results; runs/<id>.results.jsonl holds one
# result per line, appended as each item completes. Older runs embedded "results" in the JSON file
# and are migrated on load.
RUN_STORAGE = 2


def results_path(runs, id):
    return Path(runs) / (id + ".results.jsonl")


def write_results(path, results):
    tmp = path.with_suffix(".tmp")
    tmp.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in results), encoding="utf-8")
    replace_file(tmp, path)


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


TRIAL_MAX = 50
BATCH_LOCKED = ("start", "trial", "compare", "resume", "ask_start", "ask_resume", "search_start", "claims_start", "map_start", "smart_prepare", "objects_start", "objects_resume", "mentions_start", "mentions_resume", "rubric_test_start", "load_model", "unload_model", "register_model")
COMPARE_MAX = 6          # engines per comparison
COMPARE_FIELDS = ("label_index", "probabilities", "certainty", "score", "fidelity", "coverage", "tokens", "cost",
                  "error", "error_kind")
TRIAL_ACTIVE = ("queued", "loading", "running")
TRIAL_TEXT = 1500


def trial_indices(total, count, sample=0):
    """Pick `count` items spread evenly across the source. Each sample number shifts the picks by a
    golden-ratio step, so "try another sample" lands on different items without clustering."""
    if count >= total:
        return list(range(total))
    offset = (0.5 + sample * 0.6180339887) % 1
    return [min(total - 1, int((i + offset) * total / count)) for i in range(count)]


def trial_chunk(chunk):
    text = chunk.get("text", "")
    return {"text": text[:TRIAL_TEXT], "clipped": len(text) > TRIAL_TEXT, "image": chunk.get("image"), "audio": chunk.get("audio"),
            "clip_start": chunk.get("clip_start"), "clip_end": chunk.get("clip_end"), "peaks": chunk.get("peaks"),
            "timestamp": chunk.get("timestamp"), "pages": chunk.get("pages"),
            "start": chunk.get("start"), "end": chunk.get("end")}


# User labels ("this item is X") live in labels.json. They belong to one saved rubric and its label set, so they
# survive rewording the question or re-chunking, drop out if the labels themselves change, and are never shared with
# a different rubric that happens to use the same label names.
LABELS_CHECKED = 30     # labelled items re-scored in each trial to measure agreement
EXAMPLES_MAX = 8        # labelled items sent to the model as examples
EXAMPLE_TEXT = 600      # characters per example


def item_key(document_id, start=None, end=None, image=None):
    return json.dumps(["image", image] if image else ["text", document_id, start, end])


def select_examples(labels, limit=EXAMPLES_MAX):
    """Newest text labels first, taken round-robin across labels so one class doesn't dominate."""
    by_label = {}
    for item in sorted(labels, key=lambda i: i["created"], reverse=True):
        if item.get("text"):
            by_label.setdefault(item["label"].casefold(), []).append(item)
    chosen, queues = [], list(by_label.values())
    while queues and len(chosen) < limit:
        for queue in list(queues):
            if len(chosen) < limit:
                chosen.append(queue.pop(0))
            if not queue:
                queues.remove(queue)
    return [{"id": i["id"], "text": i["text"][:EXAMPLE_TEXT], "label": i["label"], **({"tags": i["tags"]} if "tags" in i else {})} for i in chosen]


def trial_seconds_per_item(count_seconds, counted, score_seconds, scored):
    """Judge does exactly what a trial does: one input-limit check pass, then batched scoring.
    Per-item time is the measured cost of each step, so batching speed-ups show in the estimate."""
    return (count_seconds / counted if counted else 0) + (score_seconds / scored if scored else 0)


def validate_config(value):
    c = copy.deepcopy(value)
    if not isinstance(c.get('model'), str) or not c['model']:
        raise ValueError("Select a supported local model.")
    validate_content(c)
    if not str(c.get("name", "")).strip() or len(c["name"]) > 120:
        raise ValueError("Give the track a name up to 120 characters.")
    if type(c.get("context", 0)) is not int or not 0 <= c.get("context", 0) <= 1000:
        raise ValueError("Preceding context must be 0–1,000 words.")
    c["provider"] = validate_parameters(c.get("provider"))
    c["use_examples"] = c.get("use_examples") is True
    c.pop("examples", None)  # attached server-side from saved labels, never taken from the request
    c.pop("rubric_version", None), c.pop("rubric_fingerprint", None)   # recorded server-side from the library
    if not isinstance(c.get("rubric_id"), str):
        c.pop("rubric_id", None)
    return c


class Studio:
    def __init__(self, root, app_root=None):
        self.root = Path(root)
        self.app_root = Path(app_root or Path(__file__).resolve().parent.parent)
        for d in ("documents", "runs", "models", "logs", "media"):
            (self.root / d).mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="analysis")
        self.models = WorkerModels(self.root / "models", self.app_root, self.root / "logs")
        self.jobs = {}
        self.cancel = {}
        self.downloads = {}
        self.closed = False
        self.model_loading = False
        self.model_error = None
        self.trial = None
        self.trial_cancel = threading.Event()
        self.compare = None
        self.compare_cancel = threading.Event()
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
        self.preview_chunks = (None, [])
        self.library = FileLibrary(self.root)
        self._rename_runs()
        self.rubrics = RubricLibrary(self.root)
        if self.rubrics.fresh:
            self._adopt_rubrics()
        self.sets = QuestionSets(self)
        self.tasks = Tasks(self)
        self.search = Search(self)
        self.claims = ClaimChecks(self)
        self.maps = SimilarityMaps(self)
        self.smart = SmartLabels(self)
        self.objects = ObjectFinder(self)
        self.mentions = MentionFinder(self)
        self.scorecard = Scorecard(self)
        self.rubric_tests = RubricTests(self)
        self.batches = BatchQueue(self)

    def _adopt_rubrics(self):
        """Upgrade existing data once: past runs become library rubrics and labels are tied to them."""
        path = self.root / "labels.json"
        labels = self._labels()
        if path.exists():
            (self.root / "labels.before-rubrics.json").write_bytes(path.read_bytes())
        jobs = list(self.jobs.values())
        self.rubrics.adopt(jobs, labels, DEFAULT_CONFIG)
        for job in jobs:
            self._save(job)
        if path.exists():
            self._save_labels(labels)

    def _rename_runs(self, id=None):
        """Show runs under the file's current library name (for one file, or all of them at start-up)."""
        with self.lock:
            for job in self.jobs.values():
                if id is None or job.get("document_id") == id:
                    named = self.library.name_of(job.get("document_id"))
                    if named:
                        job["document_name"] = named

    def _document(self, id):
        if not isinstance(id, str) or not all(c in "0123456789abcdef" for c in id) or len(id) != 32:
            raise ValueError("Document not found.")
        doc = json.loads((self.root / "documents" / (id + ".json")).read_text(encoding="utf-8"))
        library = getattr(self, "library", None)
        named = library.name_of(id) if library else None
        if named:
            doc["name"] = named      # runs, searches and exports carry the name the person gave the file in the library
        return doc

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

    def _load_for(self, config):
        if config.get('provider'):
            self.models.load(config['model'], config.get('device', 'auto'), config['provider'])
        elif config.get('device', 'auto') == 'auto':
            self.models.load(config["model"])
        else:
            self.models.load(config['model'], config['device'])

    def _limit(self, config):
        return getattr(self.models, 'limit', registry(self.root / 'models')[config['model']]['limit'])

    @staticmethod
    def _context(doc, chunk, config):
        return " ".join(doc["text"][:chunk["start"]].split()[-config["context"]:]) if config["context"] else ""

    def _run(self, id):
        paused = "Paused. Completed chunks are saved."
        try:
            with self.lock:
                job = self.jobs[id]
                config = copy.deepcopy(job["config"])
                chunks = job["chunks"]
                event = self.cancel[id]
            self._update(id, status="loading", message="Loading the model…")
            self._load_for(config)
            self._update(id, status="preflight", message="Checking every chunk against the model’s input limit…")
            doc = self._document(job["document_id"])
            items = [self._item(chunk, config, doc) for chunk in chunks]
            limit = self._limit(config)
            for start in range(0, len(items), PREFLIGHT_STEP):
                if event.is_set():
                    self._update(id, status="paused", message=paused)
                    return
                for offset, count in enumerate(self.models.count(items[start:start + PREFLIGHT_STEP], config)):
                    if count > limit:
                        raise ValueError(f"Item {start + offset + 1} exceeds {limit:,} tokens. Reduce chunk size or the rubric. No text was truncated.")
            started = time.monotonic()
            self._update(id, status="running", message="Classifying…", device=self.models.device)
            index = len(job["results"])
            while index < len(chunks):
                if event.is_set():
                    self._update(id, status="paused", message=paused)
                    return
                # One engine call per batch; results are still saved item by item.
                step = max(1, self.models.batch_size())
                answers = self.models.score(items[index:index + step], config)
                with self.lock:
                    for answer in answers:
                        if answer.get("error"):
                            raise ValueError(f"Item {index + 1}: {answer['error']} Completed items are saved.")
                        # Append one line instead of rewriting the whole run, so saving stays constant-time per item.
                        self._append_result(job, {"index": index, **answer})
                        index += 1
                    job["message"] = f"{len(job['results'])} / {len(chunks)}"
                    job["elapsed_seconds"] = round(time.monotonic() - started, 2)
                    job["engine"] = {"device": self.models.device, "batching": self.models.batching}
            self._update(id, status="complete", message="Analysis complete. Saved on this computer.")
        except WorkerStopped as exc:
            if exc.interrupted:
                self._update(id, status="paused", message=paused)
            else:
                self._update(id, status="error", message=str(exc))
        except Exception as exc:
            self._update(id, status="error", message=str(exc))

    def _item(self, chunk, config, doc):
        """What an engine scores for one chunk: its text and preceding context, or its image or audio file."""
        if chunk.get('audio'):
            sound = (self.root / 'media' / chunk['audio']).resolve()
            if not sound.is_relative_to((self.root / 'media').resolve()):
                raise ValueError('Invalid media path.')
            return {"text": "", "context": "", "image": None, "audio": {"path": str(sound), "start": chunk["clip_start"], "end": chunk["clip_end"]}}
        if chunk.get('image'):
            image = (self.root / 'media' / chunk['image']).resolve()
            if not image.is_relative_to((self.root / 'media').resolve()):
                raise ValueError('Invalid media path.')
            return {"text": "", "context": "", "image": str(image)}
        return {"text": chunk["text"], "context": self._context(doc, chunk, config) if doc else "", "image": None}

    def _stop_soon(self, still_stopping):
        """Pause/stop finish the current batch; if that takes longer than STOP_GRACE, end the model worker."""
        def check():
            if still_stopping() and hasattr(self.models, "interrupt"):
                self.models.interrupt()
        timer = threading.Timer(STOP_GRACE, check)
        timer.daemon = True
        timer.start()

    def trial_active(self):
        return self.trial is not None and self.trial["status"] in TRIAL_ACTIVE

    def active(self):
        return (self.model_loading or self.trial_active() or self.compare_active() or self.tasks.active()
                or any(j['status'] in ('running', 'loading', 'preflight', 'queued', 'pausing') for j in self.jobs.values()))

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

    def _plan(self, payload, record=False):
        """Validate a run request and return (config, document, chunks, model info, manifest path). `record` adds a
        rubric that is not in the library yet; trials only look it up, because they save nothing."""
        config = validate_config(payload["config"])
        doc = self._document(payload["document_id"])
        items = registry(self.root / 'models')
        if config['model'] not in items:
            raise ValueError('Select a model from the library.')
        modality = doc.get('modality', 'text')
        if modality not in items[config['model']]['modalities']:
            raise ValueError('The selected model does not support this input. Load a compatible model.')
        chunks = media_chunks(doc) if modality != 'text' else chunks_for(doc, config['unit'], config['size'])
        model_info = items[config['model']]
        manifest = Path(model_info['path']) / 'ready.json'
        if not installed(model_info):
            raise ValueError("Install the selected model in Models & setup first.")
        if config['mode'] == 'tags' and model_info['adapter'] not in TAG_ADAPTERS:
            raise ValueError(f"{model_info['name']} cannot judge each tag on its own. Choose another model for tags.")
        supported = model_info['adapter'] in EXAMPLE_ADAPTERS
        config.update(self.rubrics.ensure(config) if record else self.rubrics.stamp(config))
        config['examples'] = select_examples(self.labels_for(config)) if config['use_examples'] and supported else []
        return config, doc, chunks, model_info, manifest

    # --- user labels -------------------------------------------------------------------------
    def _labels(self):
        path = self.root / "labels.json"
        return json.loads(path.read_text(encoding="utf-8"))["items"] if path.exists() else []

    def _save_labels(self, items):
        atomic_json(self.root / "labels.json", {"version": 1, "items": items})

    def labels_for(self, config):
        key, found = rubric_key(config), self.rubrics.find(config)
        owner = found[0]["id"] if found else None
        with self.lock:
            return [i for i in self._labels() if i["rubric"] == key and i.get("rubric_id") in (None, owner)]

    def label_item(self, p):
        """Record the correct label for an item: a new item ({document_id, start, end} or {image}),
        or an existing label by id. Text is taken from the document, not the request."""
        config = validate_config(p["config"])
        owner = self.rubrics.ensure(config)["rubric_id"]
        names = {o["label"].casefold(): o["label"] for o in config["options"]}
        chosen_tags = None
        if config["mode"] == "tags":
            if not isinstance(p.get("tags"), list) or any(str(t).casefold() not in names for t in p["tags"]):
                raise ValueError("Choose tags from this rubric.")
            picked = {str(t).casefold() for t in p["tags"]}
            chosen_tags = [o["label"] for o in config["options"] if o["label"].casefold() in picked]
            label = ", ".join(chosen_tags) or tagging.NO_TAGS
        else:
            label = names.get(str(p.get("label", "")).casefold())
        if not label:
            raise ValueError("Choose one of the rubric's labels.")
        with self.lock:
            items = self._labels()
            if p.get("id"):
                item = next((i for i in items if i["id"] == p["id"]), None)
                if not item:
                    raise ValueError("That label no longer exists.")
            else:
                doc = self._document(p["document_id"])
                image = p.get("image")
                if image:
                    if image not in {i.get("image") for i in doc.get("items", [])}:
                        raise ValueError("Item not found in this source.")
                    text, start, end = "", None, None
                else:
                    start, end = p.get("start"), p.get("end")
                    size = len(doc["items"]) if doc.get("modality") == "audio" else len(doc["text"])
                    if type(start) is not int or type(end) is not int or not 0 <= start < end <= size:
                        raise ValueError("Item not found in this source.")
                    text = doc["text"][start:end]
                key = item_key(doc["id"], start, end, image)
                rubric = rubric_key(config)
                item = next((i for i in items if i["item"] == key and i["rubric"] == rubric and i.get("rubric_id") in (None, owner)), None)
                if not item:
                    item = {"id": uuid.uuid4().hex, "item": key, "rubric": rubric, "rubric_id": owner, "document_id": doc["id"],
                            "document_name": doc["name"], "text": text, "start": start, "end": end, "image": image}
                    items.append(item)
            item.update(label=label, created=time.time(), rubric_id=item.get("rubric_id") or owner)
            if chosen_tags is not None:
                item["tags"] = chosen_tags
            self._save_labels(items)
            return copy.deepcopy(item)

    def run_labels(self, id):
        """Your labels for the items of a saved run, keyed by item index. Labels that guided this run
        as examples are flagged so agreement can leave them out."""
        with self.lock:
            job = self.jobs[id]
            config, chunks, doc_id = job["config"], job["chunks"], job["document_id"]
        by_item = {i["item"]: i for i in self.labels_for(config)}
        used = {e["id"] for e in config.get("examples") or []}
        items = []
        for chunk in chunks:
            label = by_item.get(item_key(doc_id, chunk.get("start"), chunk.get("end"), chunk.get("image")))
            if label:
                items.append({"index": chunk["index"], "id": label["id"], "label": label["label"], "example": label["id"] in used, **({"tags": label["tags"]} if "tags" in label else {})})
        return {"items": items, "total": len(by_item)}

    def unlabel_item(self, id):
        with self.lock:
            items = self._labels()
            self._save_labels([i for i in items if i["id"] != id])
        return True

    def start(self, payload):
        config, doc, chunks, model_info, manifest = self._plan(payload, record=True)
        with self.lock:
            if self.trial_active():
                raise ValueError("Wait for the rubric trial to finish, or stop it.")
            if self.active():
                raise ValueError("Pause the current analysis before starting another.")
            job = self.new_job(config, doc, chunks, model_info, manifest)
            self.cancel[job["id"]] = threading.Event()
            self.executor.submit(self._run, job["id"])
            return copy.deepcopy(job)

    def new_job(self, config, doc, chunks, model_info, manifest, **extra):
        """Record a run that is about to start."""
        with self.lock:
            job = {"id": uuid.uuid4().hex, "document_id": doc["id"], "document_name": doc["name"], "config": config,
                   "chunks": chunks, "results": [], "status": "queued", "message": "Waiting to start…",
                   "created": time.time(), "model_manifest": json.loads(manifest.read_text()) if manifest.exists() else public(model_info),
                   "modality": doc.get('modality', 'text'), "model_name": model_info['name'],
                   "method": "Expected rubric level, scaled to 0–100. Category charts do not imply order.", **extra}
            self.jobs[job["id"]] = job
            self._save(job)
            return job

    # --- rubric library ------------------------------------------------------------------------
    def _rubric_view(self, rubric):
        """A library entry with what it has been used for."""
        with self.lock:
            runs = [j for j in self.jobs.values() if j["config"].get("rubric_id") == rubric["id"]]
            labels = sum(i.get("rubric_id") == rubric["id"] for i in self._labels())
        versions = [{**v, "runs": sum(j["config"].get("rubric_version") == v["version"] for j in runs)} for v in rubric["versions"]]
        return {**copy.deepcopy(rubric), "versions": versions, "runs": len(runs), "labels": labels,
                "models": sorted({j.get("model_name") or j["config"]["model"] for j in runs})}

    # --- results database ----------------------------------------------------------------------
    def _database(self, ids):
        """(jobs, columns, rows) for the chosen runs, in the order given."""
        if not isinstance(ids, list) or not 1 <= len(ids) <= database.MAX_RUNS or len(set(ids)) != len(ids):
            raise ValueError(f"Choose 1 to {database.MAX_RUNS} runs to compare.")
        with self.lock:
            missing = [i for i in ids if i not in self.jobs]
            if missing:
                raise ValueError("One of these runs no longer exists.")
            jobs = [copy.deepcopy(self.jobs[i]) for i in ids]
        def yours(job, item):
            if job["config"]["mode"] != "tags":
                return item["label"]
            picked = {t.casefold() for t in item.get("tags") or []}
            return ", ".join(o["label"] for o in job["config"]["options"] if o["label"].casefold() in picked) or tagging.NO_TAGS
        human = {j["id"]: {i["index"]: yours(j, i) for i in self.run_labels(j["id"])["items"] if not i["example"]} for j in jobs}
        return (jobs, *database.build(jobs, human))

    def _first_prompt(self, job):
        """The text the engine received for this run's first item, for the research record."""
        items = registry(self.root / 'models')
        info = items.get(job["config"].get("model"))
        if not info or not job["chunks"]:
            return ""
        try:
            chunk, doc = job["chunks"][0], self._document(job["document_id"])
            target = self._item(chunk, job["config"], doc)
            item = {"text": target["text"], "context": target["context"], "image": bool(target["image"]), "audio": bool(target.get("audio"))}
            out = prompt_preview(info, job["config"], item, job["config"].get("examples") or [])
            return "\n\n".join(f"--- {b['title']} ---\n" + "".join(s["text"] for s in b["segments"]) for b in out["blocks"])
        except (ValueError, OSError, KeyError):
            return ""

    def database_export(self, p):
        jobs, columns, rows = self._database(p.get("runs"))
        chosen = database.select(rows, p.get("show", "all"), p.get("search", ""), p.get("sort", "order"))
        stats = database.statistics(columns, chosen)
        prompts = {j["id"]: self._first_prompt(j) for j in jobs} if p.get("format") == "bundle" else {}
        return database.export(columns, chosen, jobs, stats, p.get("format"), prompts, {"name": "Judy", "format": "judy.results/v1"})

    def learn_tag_cutoffs(self, id):
        """Set each tag's cutoff from your labels on this run. Labels that guided the run as examples are left out."""
        with self.lock:
            job = copy.deepcopy(self.jobs[id])
        if job["config"]["mode"] != "tags":
            raise ValueError("This run does not use tags.")
        options, by_index = job["config"]["options"], {r["index"]: r for r in job["results"] if "probabilities" in r}
        place = {o["label"].casefold(): i for i, o in enumerate(options)}
        rows = [{"probabilities": by_index[i["index"]]["probabilities"], "tags": {place[t.casefold()] for t in i.get("tags") or [] if t.casefold() in place}}
                for i in self.run_labels(id)["items"] if not i["example"] and i["index"] in by_index]
        cutoffs, report = tagging.learn(rows, options, job.get("tag_cutoffs"))
        self._update(id, tag_cutoffs=cutoffs)
        return {"cutoffs": cutoffs, "report": report, "labelled": len(rows)}

    def rubric_preview(self, p):
        """The exact text an engine would receive for a rubric that may still be half written."""
        config, item, sample = p.get("config") or {}, p.get("item") or {}, None
        if p.get("document_id"):
            doc = self._document(p["document_id"])
            settings = {"unit": config.get("unit", "paragraphs"), "size": config.get("size", 1), "context": config.get("context", 0)}
            key = (doc["id"], settings["unit"], settings["size"])
            if self.preview_chunks[0] != key:
                self.preview_chunks = (key, self._chunks(doc, settings))
            chunks = self.preview_chunks[1]
            if chunks:
                index = max(0, min(int(p.get("index") or 0), len(chunks) - 1))
                target = self._item(chunks[index], settings, doc)
                item = {"text": target["text"], "context": target["context"], "image": bool(target["image"]), "audio": bool(target.get("audio"))}
                sample = {"index": index, "total": len(chunks), "name": doc["name"]}
        items = registry(self.root / 'models')
        model = config.get("model") if config.get("model") in items else next(iter(items))
        info = items[model]
        options = config.get("options") if isinstance(config.get("options"), list) else []
        options = [{"label": str(o.get("label") or ""), "description": str(o.get("description") or "")} for o in options if isinstance(o, dict)]
        scoped = {"rubric_id": config.get("rubric_id"), "mode": config.get("mode"), "instructions": str(config.get("instructions") or ""), "options": options}
        labels = self.labels_for(scoped)
        wanted = config.get("use_examples") is not False and uses_examples(info["adapter"], bool(item.get("image") or item.get("audio")))
        chosen = select_examples(labels) if wanted else []
        out = prompt_preview(info, config, item, chosen)
        by_id = {i["id"]: i for i in labels}
        out.update(sample=sample, engine={**public(info), "key": model}, examples=[{**e, "document_name": by_id[e["id"]].get("document_name")} for e in chosen],
                   labels_total=len(labels), labels_without_text=sum(not i.get("text") for i in labels), use_examples=config.get("use_examples") is not False)
        idle = not (self.active() or self.trial_active() or self.compare_active())
        if p.get("render") and info["adapter"] in ("knowline", "llm") and not item.get("image") and not item.get("audio") and installed(info) and idle and hasattr(self.models, "render_prompt"):
            try:
                request = template_request(config, item, chosen)
                rendered = self.models.render_prompt(model, request["plain"], request["marked"], config.get("provider") or None)
                out.update(blocks=[template_block(rendered, config.get("mode") == "tags")], exact=True, tokens=rendered["tokens"], read_twice=rendered["read_twice"])
            except (ValueError, OSError, WorkerStopped) as exc:
                out["template_error"] = str(exc)
        return out

    def examples_for(self, config):
        return select_examples(self.labels_for(config))

    def use_files(self, ids, name=None):
        return self.library.resolve(ids, name, self._document, lambda doc: atomic_json(self.root / "documents" / (doc["id"] + ".json"), doc))

    def pause_run(self, id):
        with self.lock:
            for run in self.sets.siblings(id):
                if run in self.cancel and self.jobs[run]["status"] in ("queued", "loading", "running", "preflight"):
                    self.cancel[run].set()
                    self._update(run, status="pausing", message="Pausing…")
                    self._stop_soon(lambda run=run: self.jobs[run]["status"] == "pausing")

    def resume_run(self, id):
        if self.jobs[id].get("set_id"):
            return self.sets.resume(self.jobs[id]["set_id"])
        with self.lock:
            if self.jobs[id]["status"] not in ("paused", "error"):
                raise ValueError("This run cannot be resumed.")
            if self.active():
                raise ValueError("Another analysis is still active.")
            self.cancel[id] = threading.Event()
            self._update(id, status="queued", message="Resuming…")
            self.executor.submit(self._run, id)

    def _chunks(self, doc, config):
        return media_chunks(doc) if doc.get('modality', 'text') != 'text' else chunks_for(doc, config['unit'], config['size'])

    def _trial_items(self, config, doc, chunks, count, sample):
        """A spread sample of the source, plus up to LABELS_CHECKED of your labelled items (newest first, from
        any source) to re-score, so agreement covers all your labels. Returns (picks, labels, items)."""
        if type(count) is not int or not 1 <= count <= TRIAL_MAX:
            raise ValueError(f"Try between 1 and {TRIAL_MAX} items.")
        if type(sample) is not int or sample < 0:
            raise ValueError("Invalid sample number.")
        picks = [chunks[i] for i in trial_indices(len(chunks), count, sample)]
        labels = sorted(self.labels_for(config), key=lambda i: i["created"], reverse=True)
        by_item = {i["item"]: i for i in labels}
        items = [{"chunk": c, "label": by_item.get(item_key(doc["id"], c.get("start"), c.get("end"), c.get("image")))} for c in picks]
        matched = {i["label"]["id"] for i in items if i["label"]}
        for label in [i for i in labels if i["id"] not in matched][:LABELS_CHECKED]:
            chunk = {"index": None, "text": label["text"] or Path(label["image"] or "").name, "start": label["start"] or 0,
                     "end": label["end"], "image": label["image"]}
            if not label["text"] and not label["image"]:     # an audio clip: find it again in its source
                source = self._document(label["document_id"])
                if source.get("modality") != "audio":
                    continue
                chunk = {**media_chunks(source)[label["start"]], "index": None}
            items.append({"chunk": chunk, "label": label, "check": True})
        return picks, labels, items

    def _trial_rows(self, items, config, doc, docs):
        """What the engine scores for each item (leave-one-out: never its own label as an example), and the row
        shown for it. Returns (work, rows)."""
        work, rows = [], []
        for item in items:
            chunk, label = item["chunk"], item["label"]
            source = self._source(docs, label["document_id"]) if item.get("check") else doc
            work.append({**self._item(chunk, config, source), "exclude": label["id"] if label else None})
            rows.append({"index": chunk["index"], "chunk": trial_chunk(chunk), "check": bool(item.get("check")),
                         "label_id": label and label["id"], "human": label and label["label"], "human_tags": label.get("tags") if label else None,
                         "document_name": label["document_name"] if item.get("check") else None})
        return work, rows

    def _score_rows(self, work, rows, config, event, on_batch):
        """Judge's two steps on a sample: the input-limit check, then batched scoring. Fills `rows` in place, calls
        on_batch(batch indices, per-item seconds) after each batch. Returns False if stopped."""
        limit = self._limit(config)
        started = time.monotonic()
        counts = self.models.count(work, config)
        count_seconds = time.monotonic() - started
        for row, count in zip(rows, counts):
            row["tokens"] = count
            if count > limit:
                row["error"] = f"{count:,} tokens exceeds the {limit:,}-token input limit. Judge would stop here."
                row["error_kind"] = "limit"
        score_seconds, scored, position = 0.0, 0, 0
        while position < len(rows):
            if event.is_set():
                return False
            batch = list(range(position, min(len(rows), position + max(1, self.models.batch_size()))))
            todo = [k for k in batch if "error" not in rows[k]]
            if todo:
                started = time.monotonic()
                answers = self.models.score([work[k] for k in todo], config)
                score_seconds += time.monotonic() - started
                scored += len(todo)
                for k, answer in zip(todo, answers):
                    rows[k].update({key: value for key, value in answer.items() if key != "provider_output"})
            position = batch[-1] + 1
            on_batch(batch, trial_seconds_per_item(count_seconds, len(rows), score_seconds, scored))
        return True

    def start_trial(self, payload):
        """Score a small sample of items without saving a run, and estimate the full run's duration."""
        config, doc, chunks, model_info, _ = self._plan(payload)
        picks, labels, items = self._trial_items(config, doc, chunks, payload.get("count", 10), payload.get("sample", 0))
        sample = payload.get("sample", 0)
        with self.lock:
            if self.active():
                raise ValueError("Wait for the current operation to finish.")
            trial = {"id": uuid.uuid4().hex, "status": "queued", "message": "Waiting to start…",
                     "document_id": doc["id"], "config": config, "model_name": model_info["name"],
                     "sample": sample, "sample_size": len(picks), "total": len(items), "items_total": len(chunks),
                     "labeled_total": len(labels), "examples_used": len(config["examples"]),
                     "examples_supported": model_info["adapter"] in EXAMPLE_ADAPTERS, "results": [],
                     "load_seconds": None, "seconds_per_item": None, "estimate_seconds": None, "over_limit": 0}
            self.trial, self.trial_cancel = trial, threading.Event()
            self.executor.submit(self._run_trial, trial, items, doc, self.trial_cancel)
            return copy.deepcopy(trial)

    def _source(self, docs, id):
        if id not in docs:
            try:
                docs[id] = self._document(id)
            except (ValueError, OSError):
                docs[id] = None
        return docs[id]

    def _run_trial(self, trial, items, doc, event):
        config = trial["config"]

        def update(**values):
            with self.lock:
                trial.update(values)

        def on_batch(batch, per_item):
            with self.lock:
                trial["results"].extend(rows[k] for k in batch)
                trial["over_limit"] += sum(rows[k].get("error_kind") == "limit" and not rows[k]["check"] for k in batch)
                trial["message"] = f"{batch[-1] + 1} / {len(rows)}"
                trial["batching"] = self.models.batching
                trial["seconds_per_item"] = round(per_item, 3)
                trial["estimate_seconds"] = round(per_item * trial["items_total"], 1)
        try:
            update(status="loading", message="Loading the model…")
            started = time.monotonic()
            self._load_for(config)
            update(status="running", message=f"0 / {len(items)}", device=self.models.device,
                   load_seconds=round(time.monotonic() - started, 2))
            work, rows = self._trial_rows(items, config, doc, {doc["id"]: doc})
            if not self._score_rows(work, rows, config, event, on_batch):
                update(status="cancelled", message="Trial stopped.")
                return
            update(status="complete", message="Trial complete. Nothing was saved.")
        except WorkerStopped as exc:
            update(status="cancelled" if exc.interrupted else "error", message="Trial stopped." if exc.interrupted else str(exc))
        except Exception as exc:
            update(status="error", message=str(exc))

    # --- engine comparison --------------------------------------------------------------------------
    def compare_active(self):
        return self.compare is not None and self.compare["status"] in TRIAL_ACTIVE

    def start_compare(self, payload):
        """Score the same sample (and your labelled items) with several engines in turn, without saving a run.
        Agreement with your labels, certainty and speed per engine are compared in the interface."""
        config = validate_config(payload["config"])
        doc = self._document(payload["document_id"])
        chunks = self._chunks(doc, config)
        keys = payload.get("engines")
        if not isinstance(keys, list) or len(set(map(str, keys))) != len(keys) or not 2 <= len(keys) <= COMPARE_MAX:
            raise ValueError(f"Choose 2 to {COMPARE_MAX} different engines.")
        providers = payload.get("providers") or {}
        if not isinstance(providers, dict):
            raise ValueError("Invalid engine settings.")
        items_registry = registry(self.root / "models")
        picks, labels, items = self._trial_items(config, doc, chunks, payload.get("count", 10), payload.get("sample", 0))
        modality = doc.get("modality", "text")
        engines = []
        for key in keys:
            info = items_registry.get(key)
            if not info:
                raise ValueError("Choose engines from the model library.")
            entry = {"key": key, "name": info["name"], "adapter": info["adapter"], "network": public(info).get("network"),
                     "status": "waiting", "error": None, "results": [], "done": 0, "load_seconds": None,
                     "seconds_per_item": None, "estimate_seconds": None, "device": None, "batching": None, "examples_used": 0}
            if modality not in info["modalities"]:
                entry.update(status="error", error="This engine does not take this kind of input.")
            elif config["mode"] == "tags" and info["adapter"] not in TAG_ADAPTERS:
                entry.update(status="error", error="This engine cannot judge each tag on its own.")
            elif not installed(info):
                entry.update(status="error", error="Download this engine in the model library first.")
            engines.append(entry)
        with self.lock:
            if self.active():
                raise ValueError("Wait for the current operation to finish.")
            compare = {"id": uuid.uuid4().hex, "status": "queued", "message": "Waiting to start…", "document_id": doc["id"],
                       "config": config, "sample": payload.get("sample", 0), "sample_size": len(picks), "total": len(items),
                       "items_total": len(chunks), "labeled_total": len(labels), "engines": engines, "rows": []}
            self.compare, self.compare_cancel = compare, threading.Event()
            self.executor.submit(self._run_compare, compare, items, doc, labels, providers, self.compare_cancel)
            return copy.deepcopy(compare)

    def _run_compare(self, compare, items, doc, labels, providers, event):
        base, docs = compare["config"], {doc["id"]: doc}

        def update(target, **values):
            with self.lock:
                target.update(values)
        try:
            _, rows = self._trial_rows(items, base, doc, docs)
            update(compare, status="running", rows=rows)
            runnable = [e for e in compare["engines"] if e["status"] != "error"]
            for n, entry in enumerate(runnable, 1):
                if event.is_set():
                    update(compare, status="cancelled", message="Comparison stopped.")
                    return
                adapter = entry["adapter"]
                config = {**base, "model": entry["key"]}
                try:
                    config["provider"] = validate_parameters(providers.get(entry["key"]), adapter)
                    config["examples"] = select_examples(labels) if base["use_examples"] and adapter in EXAMPLE_ADAPTERS else []
                    update(entry, status="loading", examples_used=len(config["examples"]))
                    update(compare, message=f"{entry['name']}: loading ({n} of {len(runnable)})")
                    started = time.monotonic()
                    self._load_for(config)
                    update(entry, status="running", load_seconds=round(time.monotonic() - started, 2), device=self.models.device)
                    work, scored = self._trial_rows(items, config, doc, docs)

                    def on_batch(batch, per_item, entry=entry, n=n):
                        update(entry, done=batch[-1] + 1, seconds_per_item=round(per_item, 3),
                               estimate_seconds=round(per_item * compare["items_total"], 1), batching=self.models.batching)
                        update(compare, message=f"{entry['name']}: {batch[-1] + 1} / {len(work)} ({n} of {len(runnable)})")
                    if not self._score_rows(work, scored, config, event, on_batch):
                        update(compare, status="cancelled", message="Comparison stopped.")
                        return
                    update(entry, status="complete", results=[{k: row[k] for k in COMPARE_FIELDS if k in row} for row in scored])
                except WorkerStopped as exc:
                    if exc.interrupted:
                        update(compare, status="cancelled", message="Comparison stopped.")
                        return
                    update(entry, status="error", error=str(exc))
                except Exception as exc:   # one engine failing never stops the others
                    update(entry, status="error", error=str(exc))
            update(compare, status="complete", message="Comparison complete. Nothing was saved.")
        except Exception as exc:
            update(compare, status="error", message=str(exc))

    def add_discovered(self, model_id):
        """Add a model from the Find models window to the library and start its download."""
        from .discover import discover, installed_ids
        from .recommend import system_profile
        items = registry(self.root / 'models')
        shown = discover(self.root, system_profile(self.root), installed_ids(items))
        model = next((m for m in shown["models"] if m["id"] == model_id), None)
        if model is None:
            raise ValueError("That model is no longer in the list. Look for models again.")
        if model["fit"]["level"] == "no":
            raise ValueError(f"{model['name']} doesn't fit this computer: {model['fit']['detail']}")
        key = next((k for k, v in items.items() if v.get("id") == model_id and v.get("adapter") == model["adapter"]), None)
        if key is None:
            key = register(self.root / 'models', {"adapter": model["adapter"], "source": "hub", "repo": model_id, "name": model["name"][:80]})
            file = self.root / 'models' / 'registry.json'
            values = json.loads(file.read_text(encoding='utf-8'))
            values[key].update(description=f"{model['family_name']} · {model['params_label']}", download=model["size_label"])
            tmp = file.with_suffix('.tmp')
            tmp.write_text(json.dumps(values, indent=2), encoding='utf-8')
            tmp.replace(file)
        if not installed(registry(self.root / 'models')[key]):
            self.setup(key)
        return {"key": key, "name": model["name"], "downloading": not installed(registry(self.root / 'models')[key])}

    def setup(self, key):
        if key not in (*registry(self.root / 'models'), *EMBEDDERS, "docling"):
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
        if method in BATCH_LOCKED and self.batches.running():
            raise ValueError("A batch is running. Pause it first.")
        if method == "pause" and self.batches.running():
            return self.batches.pause()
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
                               "detail": value.get('message') or ('Connecting to the model repository…' if code is None else tail),
                               "log": tail}
            return {"models": self.models.status(), "pdf_ready": (self.root / "models" / "docling" / "ready.json").exists(),
                    "text_search_ready": (self.root / "models" / "bge-small" / "ready.json").exists(),
                    "object_finder_ready": self.objects.ready(),
                    "text_finder_ready": self.mentions.ready(),
                    "downloads": states, "defaults": DEFAULT_CONFIG, "data_path": str(self.root),
                    "media_base": (self.root / 'media').resolve().as_uri() + '/', 'adapters': ADAPTERS,
                    'model_loading': self.model_loading, 'model_error': self.model_error,
                    'engine': {'loaded': self.models.loaded, 'device': getattr(self.models, 'device', None),
                               'batching': getattr(self.models, 'batching', None)}}
        if method == 'load_model':
            return self.load_model(p['key'], p.get('device', 'auto'), p.get('provider'))
        if method == 'model_parameters':
            info = registry(self.root / 'models')[p['key']]
            live = self.models.catalog_fields(p['key']) if hasattr(self.models, 'catalog_fields') else None
            return parameter_catalog(info, live)
        if method == 'validate_parameters':
            info = registry(self.root / 'models')[p['key']]
            return validate_parameters(p.get('provider'), info['adapter'])
        if method == 'unload_model':
            if self.active():
                raise ValueError('Wait for the current operation to finish.')
            self.models.unload()
            return True
        if method == 'list_api_models':
            require_api_engines(self.root)
            return list_api_models(p.get('url'), p.get('api_key'))
        if method == 'register_model':
            if self.active():
                raise ValueError('Wait for the current operation to finish.')
            if p.get('source') == 'endpoint':
                require_api_engines(self.root)
            return register(self.root / 'models', p)
        if method == 'import_images':
            return self.save_document(import_images(p['paths'], self.root / 'media'))
        if method == 'import_audio':
            return self.save_document(import_audio(p['paths'], self.root / 'media', self.app_root, p.get('interval', 10)))
        if method == 'library':
            with self.lock:
                runs = {}
                for job in self.jobs.values():
                    runs[job["document_id"]] = runs.get(job["document_id"], 0) + 1
            return self.library.listing(runs)
        if method == 'library_rename':
            self.library.rename(p['id'], p.get('name'))
            return self._rename_runs(p['id'])
        if method == 'library_remove':
            return self.library.hide(p['id'])
        if method == 'group_save':
            return self.library.save_group(p)
        if method == 'group_delete':
            return self.library.delete_group(p['id'])
        if method == 'use_files':
            return self.use_files(p.get('ids'), p.get('name'))
        if method == 'ask_start':
            return self.sets.start(p)
        if method == 'ask_resume':
            return self.sets.resume(p["id"])
        if method == 'ask_sets':
            return self.sets.listing()
        if method == 'ask_view':
            return self.sets.view(p)
        if method == 'search_start':
            return self.search.start(p)
        if method == 'search_save':
            return self.search.save(p)
        if method == 'claims_start':
            return self.claims.start(p)
        if method == 'claims_list':
            return self.claims.listing()
        if method == 'claims_get':
            return self.claims.get(p.get("id"))
        if method == 'objects_start':
            return self.objects.start(p)
        if method == 'objects_resume':
            return self.objects.resume(p.get("id"))
        if method == 'objects_list':
            return self.objects.listing()
        if method == 'objects_get':
            return self.objects.get(p.get("id"))
        if method == 'objects_settings':
            return self.objects.settings(p)
        if method == 'objects_keep':
            return self.objects.keep(p)
        if method == 'rubric_test_start':
            return self.rubric_tests.start(p)
        if method == 'rubric_test_list':
            return self.rubric_tests.listing()
        if method == 'rubric_test_get':
            return self.rubric_tests.get(p.get("id"))
        if method == 'score_list':
            return self.scorecard.listing()
        if method == 'score_report':
            return self.scorecard.report(p)
        if method == 'score_check':
            return self.scorecard.checks.state(p)
        if method == 'score_mark':
            return self.scorecard.checks.mark(p)
        if method == 'mentions_start':
            return self.mentions.start(p)
        if method == 'mentions_resume':
            return self.mentions.resume(p.get("id"))
        if method == 'mentions_list':
            return self.mentions.listing()
        if method == 'mentions_get':
            return self.mentions.get(p.get("id"))
        if method == 'mentions_settings':
            return self.mentions.settings(p)
        if method == 'mentions_keep':
            return self.mentions.keep(p)
        if method == 'map_start':
            return self.maps.start(p)
        if method == 'map_keep':
            return self.maps.keep(p)
        if method == 'smart_runs':
            return self.smart.runs()
        if method == 'smart_queue':
            return self.smart.queue(p)
        if method == 'smart_similar':
            return self.smart.similar(p)
        if method == 'smart_prepare':
            return self.smart.prepare(p)
        if method == 'smart_label':
            job = self.smart._job(p.get("run"))
            saved = self.label_item({"config": job["config"], "document_id": job["document_id"], **{k: p[k] for k in ("start", "end", "image", "label", "tags") if p.get(k) is not None}})
            return {"id": saved["id"], "progress": self.smart.progress(job)}
        if method == 'smart_unlabel':
            self.unlabel_item(p["id"])
            return {"progress": self.smart.progress(self.smart._job(p.get("run")))}
        if method == 'task_status':
            return self.tasks.status()
        if method == 'task_stop':
            return self.tasks.stop()
        if method == 'batch_plan':
            return self.batches.plan(p)
        if method == 'batch_start':
            return self.batches.start(p)
        if method == 'batch_status':
            return self.batches.status()
        if method == 'batches':
            return self.batches.history()
        if method == 'batch_pause':
            return self.batches.pause()
        if method == 'batch_resume':
            return self.batches.resume(p["id"], p)
        if method == 'batch_stop':
            return self.batches.stop(p["id"])
        if method == 'tag_cutoffs':
            with self.lock:
                cutoffs = tagging.clean_cutoffs(p.get("cutoffs"), self.jobs[p["id"]]["config"]["options"])
                self._update(p["id"], tag_cutoffs=cutoffs)
            return cutoffs
        if method == 'learn_tag_cutoffs':
            return self.learn_tag_cutoffs(p["id"])
        if method == 'db_runs':
            with self.lock:
                jobs = sorted((j for j in self.jobs.values() if j.get("results")), key=lambda j: j["created"], reverse=True)
                return {"runs": [database.describe_run(j) for j in jobs], "parquet": database.parquet_available(), "max": database.MAX_RUNS}
        if method == 'db_compare':
            _, columns, rows = self._database(p.get("runs"))
            chosen = database.select(rows, p.get("show", "all"), p.get("search", ""), p.get("sort", "order"))
            offset, limit = max(0, int(p.get("offset") or 0)), min(500, max(1, int(p.get("limit") or 100)))
            return {"columns": columns, "total": len(chosen), "offset": offset, "rows": [database.page_row(r) for r in chosen[offset:offset + limit]], "statistics": database.statistics(columns, rows)}
        if method == 'db_series':
            _, columns, rows = self._database([p["base"], *[r for r in p.get("runs", []) if r != p["base"]]])
            return database.series(columns, rows, p["base"])
        if method == 'db_crosstab':
            _, columns, rows = self._database(p.get("runs"))
            return database.crosstab(columns, rows, p["a"], p["b"])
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
            return self.save_document(assemble("The Tell-Tale Heart.txt", doc["blocks"][1:]))
        if method == "example":
            doc = import_document(str(self.app_root / "sample.txt"), self.root / "models" / "docling")
            return assemble("The Tell-Tale Heart", doc["blocks"][1:])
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
        if method == "trial":
            return self.start_trial(p)
        if method == "trial_status":
            with self.lock:
                return copy.deepcopy(self.trial)
        if method == "label_item":
            return self.label_item(p)
        if method == "unlabel_item":
            return self.unlabel_item(p["id"])
        if method == "run_labels":
            return self.run_labels(p["id"])
        if method == "labels_summary":
            config = validate_config(p["config"])
            labels = self.labels_for(config)
            info = registry(self.root / 'models').get(config["model"])
            chosen = {e["id"] for e in select_examples(labels)}
            return {"count": len(labels), "examples": len(chosen), "supported": bool(info) and info["adapter"] in EXAMPLE_ADAPTERS,
                    "example_ids": sorted(chosen), "example_sources": sorted({i.get("document_name") or "Unknown source" for i in labels if i["id"] in chosen})}
        if method == "rubrics":
            return [self._rubric_view(r) for r in sorted(self.rubrics.items, key=lambda r: r["updated"], reverse=True) if not r.get("archived")]
        if method == "rubric_save":
            return self._rubric_view(self.rubrics.save(p))
        if method == "rubric_duplicate":
            return self._rubric_view(self.rubrics.duplicate(p["id"]))
        if method == "rubric_remove":
            return self.rubrics.remove(p["id"])
        if method == "rubric_resolve":
            found = self.rubrics.find(p["config"])
            return found and {"id": found[0]["id"], "name": found[0]["name"], "version": found[1] and found[1]["version"], "archived": found[0].get("archived")}
        if method == "rubric_preview":
            return self.rubric_preview(p)
        if method == "compare":
            return self.start_compare(p)
        if method == "compare_status":
            with self.lock:
                return copy.deepcopy(self.compare)
        if method == "cancel_compare":
            with self.lock:
                if self.compare_active():
                    self.compare_cancel.set()
                    self.compare["message"] = "Stopping…"
                    compare = self.compare
                    self._stop_soon(lambda: self.compare is compare and self.compare_active())
            return True
        if method == "cancel_trial":
            with self.lock:
                if self.trial_active():
                    self.trial_cancel.set()
                    self.trial["message"] = "Stopping…"
                    trial = self.trial
                    self._stop_soon(lambda: self.trial is trial and self.trial_active())
            return True
        if method == "history":
            with self.lock:
                return [{k: j[k] for k in ("id", "document_name", "created", "status", "config")} for j in sorted(self.jobs.values(), key=lambda j: j["created"], reverse=True)]
        if method == "pause":
            self.pause_run(p["id"])
            return True
        if method == "resume":
            self.resume_run(p["id"])
            return True
        if method == "setup":
            return self.setup(p["key"])
        if method == "recommend_model":
            from .recommend import recommend, system_profile
            return recommend(system_profile(self.root), CATALOG)
        if method == "discover_models":
            from .discover import discover, installed_ids
            from .recommend import system_profile
            return discover(self.root, system_profile(self.root), installed_ids(registry(self.root / 'models')), refresh=bool(p.get("refresh")))
        if method == "add_discovered":
            return self.add_discovered(str(p.get("id") or ""))
        raise ValueError("Unknown operation.")

    def close(self):
        self.closed = True
        self.trial_cancel.set()
        self.compare_cancel.set()
        self.tasks.event.set()
        if hasattr(self.models, "close"):
            self.models.close()
        for event in self.cancel.values():
            event.set()
        for proc in self.downloads.values():
            if proc.poll() is None:
                proc.terminate()
        self.executor.shutdown(wait=False, cancel_futures=True)
