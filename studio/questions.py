"""Several questions per item: one pass over a source that answers every chosen rubric for each item.

Each question is saved as an ordinary run, so charts, the Database and exports work on it as usual. A question set
only remembers which runs belong together. Services that accept several questions at once receive them in one request.
"""
from __future__ import annotations

import copy
import json
import threading
import time
import uuid
from pathlib import Path

from . import tags as tagging
from .worker import WorkerStopped

MAX_QUESTIONS = 8
KEEP_SETS = 100
PAGE_MAX = 200
PREFLIGHT_STEP = 256
BUSY = ("queued", "loading", "preflight", "running", "pausing")
PAUSED = "Paused. Completed items are saved."


def answer_of(job, row):
    """What one question concluded about one item, in words."""
    config, values = job["config"], row["probabilities"]
    if config["mode"] == "tags":
        chosen = tagging.applied(values, config["options"], job.get("tag_cutoffs"))
        return {"label": tagging.tag_text(chosen, config["options"]), "tags": [config["options"][i]["label"] for i in chosen], "indices": chosen,
                "certainty": sum(max(p, 1 - p) for p in values) / len(values)}
    return {"label": config["options"][row["label_index"]]["label"], "indices": [row["label_index"]], "certainty": row["certainty"]}


class QuestionSets:
    def __init__(self, studio):
        self.studio = studio
        self.path = Path(studio.root) / "question_sets.json"
        self.items = json.loads(self.path.read_text(encoding="utf-8"))["items"] if self.path.exists() else []

    def _write(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"version": 1, "items": self.items[-KEEP_SETS:]}, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def _get(self, id):
        found = next((s for s in self.items if s["id"] == id), None)
        if found is None:
            raise ValueError("That question set no longer exists.")
        return found

    def siblings(self, run_id):
        """Every run answered together with this one. Ordinary runs stand alone."""
        set_id = self.studio.jobs[run_id].get("set_id")
        return [r for r in self._get(set_id)["runs"] if r in self.studio.jobs] if set_id else [run_id]

    # --- starting and resuming -------------------------------------------------------------------
    def start(self, payload):
        studio, ids, base = self.studio, payload.get("rubrics"), payload.get("config") or {}
        if not isinstance(ids, list) or len(set(map(str, ids))) != len(ids) or not 2 <= len(ids) <= MAX_QUESTIONS:
            raise ValueError(f"Choose 2 to {MAX_QUESTIONS} rubrics.")
        doc = studio._document(payload.get("document_id"))
        structured = bool(doc.get("structured"))
        plans = []
        for rubric_id in ids:
            rubric = studio.rubrics.get(rubric_id)
            if not rubric or rubric.get("archived"):
                raise ValueError("One of these rubrics is no longer in the library.")
            head = rubric["versions"][-1]
            config = {"model": base.get("model"), "device": base.get("device", "auto"), "name": rubric["name"], "mode": head["mode"], "instructions": head["instructions"],
                      "options": copy.deepcopy(head["options"]), "unit": "records" if structured else base.get("unit", "paragraphs"), "size": 1 if structured else base.get("size", 1),
                      "context": base.get("context", 0), "use_examples": base.get("use_examples") is True, "provider": base.get("provider") or {}, "rubric_id": rubric["id"]}
            plans.append(studio._plan({"document_id": doc["id"], "config": config}, record=True))
        with studio.lock:
            if studio.active():
                raise ValueError("Pause the current analysis before starting another.")
            qset = {"id": uuid.uuid4().hex, "document_id": doc["id"], "document_name": doc["name"], "model_name": plans[0][3]["name"], "created": time.time(), "runs": []}
            event = threading.Event()
            for config, _, chunks, info, manifest in plans:
                job = studio.new_job(config, doc, chunks, info, manifest, set_id=qset["id"])
                studio.cancel[job["id"]] = event
                qset["runs"].append(job["id"])
            self.items.append(qset)
            self._write()
            studio.executor.submit(self._work, qset["id"])
        return self.summary(qset)

    def resume(self, id):
        studio, qset = self.studio, self._get(id)
        with studio.lock:
            if studio.active():
                raise ValueError("Another analysis is still active.")
            if not any(studio.jobs[r]["status"] in ("paused", "error") for r in qset["runs"]):
                raise ValueError("These questions cannot be resumed.")
            event = threading.Event()
            for run in qset["runs"]:
                studio.cancel[run] = event
                studio._update(run, status="queued", message="Resuming…")
            studio.executor.submit(self._work, id)
        return self.summary(qset)

    # --- the work --------------------------------------------------------------------------------
    def _work(self, id):
        studio, qset = self.studio, self._get(id)
        jobs = [studio.jobs[r] for r in qset["runs"]]
        event, configs = studio.cancel[jobs[0]["id"]], [copy.deepcopy(j["config"]) for j in jobs]

        def everyone(**values):
            for job in jobs:
                studio._update(job["id"], **values)
        try:
            everyone(status="loading", message="Loading the model…")
            studio._load_for(configs[0])
            everyone(status="preflight", message="Checking every item against the model’s input limit…")
            chunks, doc = jobs[0]["chunks"], studio._document(jobs[0]["document_id"])
            items = [studio._item(chunk, configs[0], doc) for chunk in chunks]
            limit = studio._limit(configs[0])
            for config in configs:
                for start in range(0, len(items), PREFLIGHT_STEP):
                    if event.is_set():
                        return everyone(status="paused", message=PAUSED)
                    for offset, count in enumerate(studio.models.count(items[start:start + PREFLIGHT_STEP], config)):
                        if count > limit:
                            raise ValueError(f"{config['name']}: item {start + offset + 1} exceeds {limit:,} tokens. Reduce chunk size or the rubric. No text was truncated.")
            earlier, started = jobs[0].get("elapsed_seconds") or 0, time.monotonic()
            everyone(status="running", message="Asking…", device=studio.models.device)
            while (index := min(len(j["results"]) for j in jobs)) < len(chunks):
                if event.is_set():
                    return everyone(status="paused", message=PAUSED)
                answers = studio.models.score_many(items[index:index + max(1, studio.models.batch_size())], configs)
                with studio.lock:
                    for job, rows in zip(jobs, answers):
                        for at, answer in enumerate(rows, index):
                            if answer.get("error"):
                                raise ValueError(f"{job['config']['name']}, item {at + 1}: {answer['error']} Completed items are saved.")
                            if at == len(job["results"]):       # a run can be one step ahead after an interruption
                                studio._append_result(job, {"index": at, **answer})
                        job["message"] = f"{len(job['results'])} / {len(chunks)}"
                        job["elapsed_seconds"] = round(earlier + (time.monotonic() - started) / len(jobs), 2)
                        job["engine"] = {"device": studio.models.device, "batching": studio.models.batching}
            everyone(status="complete", message="Analysis complete. Saved on this computer.")
        except WorkerStopped as exc:
            everyone(status="paused", message=PAUSED) if exc.interrupted else everyone(status="error", message=str(exc))
        except Exception as exc:
            everyone(status="error", message=str(exc))

    # --- reading ---------------------------------------------------------------------------------
    def summary(self, qset):
        with self.studio.lock:
            jobs = [self.studio.jobs[r] for r in qset["runs"] if r in self.studio.jobs]
            states = {j["status"] for j in jobs}
            status = next((s for s in (*BUSY, "error", "paused") if s in states), "complete")
            first = next((j for j in jobs if j["status"] == status), None)
            return {**{k: qset[k] for k in ("id", "document_id", "document_name", "model_name", "created", "runs")}, "status": status, "message": first.get("message") if first else "",
                    "questions": [j["config"]["name"] for j in jobs], "total": len(jobs[0]["chunks"]) if jobs else 0, "done": min((len(j["results"]) for j in jobs), default=0)}

    def listing(self):
        return [self.summary(s) for s in reversed(self.items) if any(r in self.studio.jobs for r in s["runs"])]

    def view(self, payload):
        """A page of items with every question's answer, filtered and sorted."""
        qset, studio = self._get(payload.get("id")), self.studio
        with studio.lock:
            if any(r not in studio.jobs for r in qset["runs"]):
                raise ValueError("One of these runs no longer exists.")
            jobs = [copy.deepcopy({k: v for k, v in studio.jobs[r].items() if k != "chunks"}) for r in qset["runs"]]
            chunks = studio.jobs[qset["runs"][0]]["chunks"]
        done = min(len(j["results"]) for j in jobs)
        rows = [{"index": i, "answers": [answer_of(j, j["results"][i]) for j in jobs]} for i in range(done)]
        questions = []
        for n, job in enumerate(jobs):
            counts = [sum(i in r["answers"][n]["indices"] for r in rows) for i in range(len(job["config"]["options"]))]
            questions.append({"run": job["id"], "name": job["config"]["name"], "mode": job["config"]["mode"], "options": job["config"]["options"], "counts": counts})
        term = str(payload.get("search") or "").casefold()
        chosen = payload.get("filter") if isinstance(payload.get("filter"), dict) else None
        shown = [r for r in rows if (not term or term in chunks[r["index"]].get("text", "").casefold())
                 and (not chosen or int(chosen["option"]) in r["answers"][int(chosen["question"])]["indices"])]
        if payload.get("sort") == "unsure":
            shown.sort(key=lambda r: min(a["certainty"] for a in r["answers"]))
        offset, limit = max(0, int(payload.get("offset") or 0)), min(PAGE_MAX, max(1, int(payload.get("limit") or 100)))
        page = [{**r, "item": {k: chunks[r["index"]].get(k) for k in ("image", "audio", "clip_start", "clip_end", "timestamp", "pages")} | {"text": chunks[r["index"]].get("text", "")[:1500]}} for r in shown[offset:offset + limit]]
        return {"set": self.summary(qset), "questions": questions, "rows": page, "matching": len(shown), "offset": offset}
