"""The batch queue: every combination of sources, rubrics and models, judged one after another without supervision.

Each combination becomes an ordinary saved run. Finished work is skipped, a failed run never stops the rest, and a batch
can be paused or resumed, including after Judy has been closed.
"""
from __future__ import annotations

import copy
import json
import statistics
import threading
import time
import uuid
from pathlib import Path

from .catalog import installed, public, registry
from .models import EXAMPLE_ADAPTERS, TAG_ADAPTERS
from .provider import validate_parameters
from .rubrics import fingerprint
from .safe_files import replace_file

MAX_RUNS = 200
KEEP_BATCHES = 50
ASKS_PER_TAG = ("knowline", "llm", "openai")     # these ask a separate question for each tag
KIND_NAMES = {"text": "text", "images": "images", "video": "video frames", "audio": "audio"}
UNFINISHED = ("waiting", "running", "paused")


def clean_settings(value):
    value = value or {}
    unit = value.get("unit", "paragraphs")
    if unit not in ("sentences", "paragraphs", "words", "pages", "estimated_pages"):
        raise ValueError("Choose how to divide text.")
    size, context = value.get("size", 1), value.get("context", 0)
    if type(size) is not int or not 1 <= size <= 10000:
        raise ValueError("Chunk size must be a whole number from 1 to 10,000.")
    if type(context) is not int or not 0 <= context <= 1000:
        raise ValueError("Preceding context must be 0 to 1,000 words.")
    return {"unit": unit, "size": size, "context": context, "use_examples": value.get("use_examples") is True, "rerun": value.get("rerun") is True}


class BatchQueue:
    def __init__(self, studio):
        self.studio = studio
        self.path = Path(studio.root) / "batches.json"
        self.lock = threading.RLock()
        self.batches = json.loads(self.path.read_text(encoding="utf-8"))["items"] if self.path.exists() else []
        self.current, self.request, self.thread = None, None, None
        changed = False
        for batch in self.batches:
            if batch["status"] in ("running", "pausing"):
                batch.update(status="paused", message="Judy closed during this batch. Resume to continue.")
                for entry in batch["entries"]:
                    entry["state"] = "paused" if entry["state"] == "running" else entry["state"]
                changed = True
        if changed:
            self._write()

    def _write(self):
        with self.lock:     # the batch thread and the window both save, and they share one temporary file
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps({"version": 1, "items": self.batches[-KEEP_BATCHES:]}, ensure_ascii=False), encoding="utf-8")
            replace_file(tmp, self.path)

    def running(self):
        return self.current is not None and self.current["status"] in ("running", "pausing")

    # --- planning ------------------------------------------------------------------------------
    def _count(self, doc, settings, counts):
        """How many items a source divides into. Worked out once per source, however many runs share it."""
        chosen = {**settings, "unit": "records", "size": 1} if doc.get("structured") else settings
        key = (doc["id"], chosen["unit"], chosen["size"])
        if key not in counts:
            counts[key] = len(self.studio._chunks(doc, chosen))
        return counts[key], chosen

    def _per_item(self, model, adapter, modality, mode, options):
        """Expected seconds per item, from how this model has performed on this kind of data."""
        times = []
        for job in self.studio.jobs.values():
            done = len(job.get("results") or [])
            if job["config"].get("model") == model and job.get("modality", "text") == modality and job.get("elapsed_seconds") and done:
                questions = len(job["config"]["options"]) if job["config"].get("mode") == "tags" and adapter in ASKS_PER_TAG else 1
                times.append(job["elapsed_seconds"] / done / questions)
        if not times:
            return None
        return statistics.median(times) * (options if mode == "tags" and adapter in ASKS_PER_TAG else 1)

    def _earlier_run(self, doc, config, count, wanted):
        """A finished run with exactly this source, wording, model, settings and set of examples."""
        print_, text = fingerprint(config), doc.get("modality", "text") == "text"
        for job in sorted(self.studio.jobs.values(), key=lambda j: j["created"], reverse=True):
            c = job["config"]
            if (job["status"] == "complete" and job["document_id"] == doc["id"] and c.get("model") == config["model"] and c.get("rubric_fingerprint") == print_
                    and len(job["results"]) == count and (c.get("provider") or {}) == (config.get("provider") or {}) and (not text or (c.get("unit"), c.get("size"), c.get("context")) == (config["unit"], config["size"], config["context"]))
                    and {e["id"] for e in c.get("examples") or []} == wanted):
                return job
        return None

    def _entry(self, source, doc, rubric, key, settings, providers, models, counts):
        head, info = rubric["versions"][-1], models.get(key)
        entry = {"id": uuid.uuid4().hex, "source": source["name"], "document_id": doc["id"], "rubric_id": rubric["id"], "rubric": rubric["name"], "version": head["version"],
                 "mode": head["mode"], "model": key, "model_name": info["name"] if info else key, "network": public(info).get("network") if info else None,
                 "items": 0, "seconds": None, "state": "waiting", "reason": None, "run_id": None}
        modality = doc.get("modality", "text")
        blocked = None
        if not info:
            blocked = "This model is no longer in your library."
        elif not installed(info):
            blocked = "Download this model first."
        elif modality not in info["modalities"]:
            blocked = f"{info['name']} cannot judge {KIND_NAMES.get(modality, modality)}."
        elif head["mode"] == "tags" and info["adapter"] not in TAG_ADAPTERS:
            blocked = f"{info['name']} cannot judge each tag on its own."
        if blocked:
            return {**entry, "state": "blocked", "reason": blocked}
        try:
            count, chosen = self._count(doc, settings, counts)
            provider = validate_parameters(providers.get(key), info["adapter"])
        except ValueError as exc:
            return {**entry, "state": "blocked", "reason": str(exc)}
        config = {"model": key, "device": "auto", "name": rubric["name"], "mode": head["mode"], "instructions": head["instructions"], "options": copy.deepcopy(head["options"]),
                  "unit": chosen["unit"], "size": chosen["size"], "context": chosen["context"], "use_examples": settings["use_examples"], "provider": provider, "rubric_id": rubric["id"]}
        labels = self.studio.labels_for(config) if settings["use_examples"] and info["adapter"] in EXAMPLE_ADAPTERS else []
        shared = {e["id"] for e in self.studio.examples_for(config)} if labels else set()
        per_item = self._per_item(key, info["adapter"], modality, head["mode"], len(head["options"]))
        entry.update(items=count, config=config, seconds=round(per_item * count, 1) if per_item else None, examples=len(shared),
                     example_sources=sorted({i.get("document_name") or "Unknown source" for i in labels if i["id"] in shared}))
        earlier = None if settings["rerun"] else self._earlier_run(doc, config, count, shared)
        if earlier:
            entry.update(state="skipped", reason="Already judged with these settings.", run_id=earlier["id"])
        return entry

    def plan(self, payload):
        sources, ids, keys = payload.get("sources"), payload.get("rubrics"), payload.get("models")
        for value, name in ((sources, "file"), (ids, "rubric"), (keys, "model")):
            if not isinstance(value, list) or not value:
                raise ValueError(f"Choose at least one {name}.")
        if len(sources) * len(ids) * len(keys) > MAX_RUNS:
            raise ValueError(f"A batch can hold up to {MAX_RUNS} runs. Choose fewer combinations.")
        settings = clean_settings(payload.get("settings"))
        providers = payload.get("providers") if isinstance(payload.get("providers"), dict) else {}
        models = registry(self.studio.root / "models")
        rubrics = [r for r in (self.studio.rubrics.get(i) for i in ids) if r and not r.get("archived")]
        if len(rubrics) != len(ids):
            raise ValueError("One of these rubrics is no longer in the library.")
        order = {key: i for i, key in enumerate(keys)}
        entries, counts = [], {}
        for source in sources:
            doc = self.studio.use_files(source.get("ids"), source.get("name"))
            named = {"name": source.get("name") or doc["name"]}
            entries += [self._entry(named, doc, rubric, key, settings, providers, models, counts) for rubric in rubrics for key in keys]
        entries.sort(key=lambda e: order[e["model"]])        # finishing one model before the next avoids reloading it
        ready = [e for e in entries if e["state"] == "waiting"]
        network = {}
        for entry in ready:
            if entry["network"]:
                place = network.setdefault(entry["network"], {"host": entry["network"], "items": 0, "examples": 0, "sources": set()})
                place["items"] += entry["items"]
                place["examples"] = max(place["examples"], entry["examples"])
                place["sources"].update(entry["example_sources"])
        known = [e["seconds"] for e in ready if e["seconds"] is not None]
        return {"entries": entries, "settings": settings, "ready": len(ready), "skipped": sum(e["state"] == "skipped" for e in entries), "blocked": sum(e["state"] == "blocked" for e in entries),
                "items": sum(e["items"] for e in ready), "seconds": round(sum(known), 1), "unknown": len(ready) - len(known), "network": [{**n, "sources": sorted(n["sources"])} for n in network.values()]}

    @staticmethod
    def _check_consent(entries, payload):
        """Nothing leaves this computer until the person has agreed to each service it would go to."""
        allowed = payload.get("allow_hosts") if isinstance(payload.get("allow_hosts"), list) else []
        missing = sorted({e["network"] for e in entries if e["network"] and e["state"] in UNFINISHED} - set(allowed))
        if missing:
            raise ValueError(f"Confirm sending items to {', '.join(missing)} before starting.")

    # --- running -------------------------------------------------------------------------------
    def start(self, payload):
        with self.lock:
            if self.running():
                raise ValueError("A batch is already running.")
            if self.studio.active():
                raise ValueError("Wait for the current analysis to finish, or pause it.")
            plan = self.plan(payload)
            if not plan["ready"]:
                raise ValueError("Nothing in this selection needs to be judged.")
            self._check_consent(plan["entries"], payload)
            name = str(payload.get("name") or "").strip()[:120] or time.strftime("Batch of %b %d, %H:%M")
            batch = {"id": uuid.uuid4().hex, "name": name, "created": time.time(), "status": "running", "message": "", "settings": plan["settings"], "entries": plan["entries"]}
            self.batches.append(batch)
            self._begin(batch)
            return self.view(batch)

    def _begin(self, batch):
        self.current, self.request = batch, None
        self._write()
        self.thread = threading.Thread(target=self._work, args=(batch,), name="batch", daemon=True)
        self.thread.start()

    def _work(self, batch):
        for entry in batch["entries"]:
            if self.studio.closed:
                return
            if entry["state"] in UNFINISHED and (self.request or not self._run_entry(batch, entry)):
                break
        if self.studio.closed:
            return
        with self.lock:
            if self.request == "stop":
                for entry in batch["entries"]:
                    if entry["state"] in UNFINISHED:
                        entry.update(state="stopped")
                batch.update(status="stopped", message="Batch stopped. Finished runs are saved.")
            elif any(e["state"] in UNFINISHED for e in batch["entries"]):
                batch.update(status="paused", message="Batch paused. Finished runs are saved.")
            else:
                failed = sum(e["state"] == "failed" for e in batch["entries"])
                batch.update(status="complete", message=f"Finished with {failed} failed {'run' if failed == 1 else 'runs'}." if failed else "All runs finished.", finished=time.time())
            self.request = None
            self._write()

    def _run_entry(self, batch, entry):
        """Runs one combination. Returns False when the batch should stop here."""
        studio = self.studio
        try:
            job = studio.jobs.get(entry["run_id"]) if entry["run_id"] else None
            if job and job["status"] == "complete":      # it finished while the batch was paused
                entry.update(state="done", reason=None)
                self._write()
                return True
            if job and job["status"] in ("paused", "error"):
                studio.resume_run(job["id"])
            else:
                entry["run_id"] = studio.start({"document_id": entry["document_id"], "config": entry["config"]})["id"]
        except ValueError as exc:
            entry.update(state="failed", reason=str(exc))
            self._write()
            return True
        entry["state"] = "running"
        self._write()
        asked = False
        while not studio.closed:
            job = studio.jobs[entry["run_id"]]
            if self.request and not asked:
                studio.pause_run(job["id"])
                asked = True
            if job["status"] == "complete":
                entry.update(state="done", reason=None)
                self._write()
                return True
            if job["status"] == "error":
                entry.update(state="failed", reason=job.get("message"))
                self._write()
                return True
            if job["status"] == "paused":
                entry["state"] = "paused"
                self._write()
                return False
            time.sleep(.1)
        return False

    def _batch(self, id):
        batch = next((b for b in self.batches if b["id"] == id), None)
        if batch is None:
            raise ValueError("That batch no longer exists.")
        return batch

    def pause(self):
        with self.lock:
            if self.running():
                self.request = self.request or "pause"
                self.current["status"] = "pausing"
                self._write()
        return True

    def stop(self, id):
        with self.lock:
            batch = self._batch(id)
            if self.running() and self.current is batch:
                self.request = "stop"
                batch["status"] = "pausing"
                self._write()
            elif batch["status"] == "paused":
                for entry in batch["entries"]:
                    if entry["state"] in UNFINISHED:
                        entry["state"] = "stopped"
                batch.update(status="stopped", message="Batch stopped. Finished runs are saved.")
                self._write()
        return True

    def resume(self, id, payload=None):
        with self.lock:
            batch = self._batch(id)
            if batch["status"] != "paused":
                raise ValueError("This batch cannot be resumed.")
            self._check_consent(batch["entries"], payload or {})
            if self.running() or self.studio.active():
                raise ValueError("Wait for the current analysis to finish, or pause it.")
            batch.update(status="running", message="")
            self._begin(batch)
        return self.view(batch)

    # --- reporting -----------------------------------------------------------------------------
    def view(self, batch):
        entries = []
        for entry in batch["entries"]:
            job = self.studio.jobs.get(entry.get("run_id"))
            entries.append({**{k: v for k, v in entry.items() if k != "config"}, "done": len(job["results"]) if job else 0, "message": job.get("message") if job and entry["state"] == "running" else None})
        counts = {state: sum(e["state"] == state for e in entries) for state in ("waiting", "running", "paused", "done", "failed", "skipped", "blocked", "stopped")}
        return {**{k: v for k, v in batch.items() if k != "entries"}, "entries": entries, "counts": counts}

    def status(self):
        with self.lock:
            batch = self.current if self.running() else next((b for b in reversed(self.batches) if b["status"] == "paused"), None)
            return batch and self.view(batch)

    def history(self):
        with self.lock:     # a batch that reads as finished has also been saved
            return [self.view(b) for b in reversed(self.batches[-KEEP_BATCHES:])]
