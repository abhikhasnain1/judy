"""Object finding: name what to look for and see it boxed in every image or video frame.

Every box above a low floor is saved with its confidence, so the cutoff can change later without running the model again.
"""
from __future__ import annotations

import csv
import io
import json
import threading
import time
import uuid
from pathlib import Path

from .media import media_chunks
from .safe_files import replace_file
from .search import keep_as_file

NAMES_MAX = 20
NAME_TEXT = 60
STEP = 4
DEFAULT_CUTOFF = 0.4
MODEL = "Grounding DINO Tiny"


def clean_names(value, word="object"):
    names = list(dict.fromkeys(" ".join(str(n).split()).strip(" .,;").casefold() for n in value)) if isinstance(value, list) else []
    names = [n for n in names if n]
    if not names:
        raise ValueError(f"Name at least one {word} to find.")
    if len(names) > NAMES_MAX:
        raise ValueError(f"Look for up to {NAMES_MAX} {word}s at a time.")
    if any(len(n) > NAME_TEXT for n in names):
        raise ValueError(f"Keep each {word} name under {NAME_TEXT} characters.")
    return names


def shown(item, cutoff, hidden=()):
    return [b for b in item.get("boxes") or [] if b["score"] >= cutoff and b["n"] not in hidden]


class ObjectFinder:
    FOLDER, MODEL_FOLDER, MISSING = "detections", "grounding-dino", "Download Grounding DINO first."
    KIND, MODEL, WORD, CUTOFF, STEP = "objects", MODEL, "object", DEFAULT_CUTOFF, STEP
    LOADING, PROGRESS = "Loading the detector", "Looking at picture"

    def __init__(self, studio):
        self.studio, self.root, self.saving = studio, Path(studio.root) / self.FOLDER, threading.Lock()
        self.root.mkdir(parents=True, exist_ok=True)
        for path in self.root.glob("*.json"):
            try:
                meta = json.loads(path.read_text(encoding="utf-8"))
            except ValueError:
                continue
            if meta.get("status") == "running":
                self._save({**meta, "status": "stopped", "message": "Judy closed before this finished. Resume to continue."})

    def _save(self, meta):
        with self.saving:   # the search and the window can both save the same record
            tmp = self.root / (meta["id"] + ".tmp")
            tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
            replace_file(tmp, self.root / (meta["id"] + ".json"))

    def _meta(self, id):
        if not isinstance(id, str) or not id.isalnum():
            raise ValueError("That search no longer exists.")
        path = self.root / (id + ".json")
        if not path.exists():
            raise ValueError("That search no longer exists.")
        return json.loads(path.read_text(encoding="utf-8"))

    def _items(self, id):
        from .core import read_results
        return read_results(self.root / (id + ".items.jsonl"))

    def _source(self, meta):
        doc = self.studio._document(meta["document_id"])
        return doc, self._pieces(doc)

    def _pieces(self, doc):
        return media_chunks(doc)

    def _check(self, doc):
        if doc.get("modality") not in ("images", "video"):
            raise ValueError("Objects can only be found in images and video frames.")

    def _empty(self):
        return "This file has no pictures."

    def _answers(self, doc, batch, names):
        return self.studio.models.detect([self.studio._item(c, {"context": 0}, doc)["image"] for c in batch], names)

    def ready(self):
        return (Path(self.studio.root) / "models" / self.MODEL_FOLDER / "ready.json").exists()

    def start(self, payload):
        names, source = clean_names(payload.get("names"), self.WORD), payload.get("source") or {}
        if not self.ready():
            raise ValueError(self.MISSING)
        doc = self.studio.use_files(source.get("ids"), source.get("name"))
        self._check(doc)
        chunks = self._pieces(doc)
        if not chunks:
            raise ValueError(self._empty())
        meta = {"id": uuid.uuid4().hex, "created": time.time(), "document_id": doc["id"], "document_name": doc["name"], "modality": doc.get("modality", "text"), "names": names, "model": self.MODEL,
                "status": "running", "message": "", "total": len(chunks), "cutoff": self.CUTOFF, "hidden": []}
        self._save(meta)        # before the work starts, so this can never overwrite its finished record
        try:
            task = self.studio.tasks.start(self.KIND, lambda task, event, update: self._work(meta, doc, chunks, task, event, update))
        except Exception:
            (self.root / (meta["id"] + ".json")).unlink(missing_ok=True)
            raise
        return {**task, "set": meta["id"]}

    def resume(self, id):
        meta = self._meta(id)
        if meta["status"] == "complete":
            raise ValueError("This search has already finished.")
        doc, chunks = self._source(meta)
        before = dict(meta)
        meta.update(status="running", message="")
        self._save(meta)
        try:
            task = self.studio.tasks.start(self.KIND, lambda task, event, update: self._work(meta, doc, chunks, task, event, update))
        except Exception:
            self._save(before)
            raise
        return {**task, "set": id}

    def _work(self, meta, doc, chunks, task, event, update):
        done = len(self._items(meta["id"]))
        update(total=len(chunks), done=done, message=self.LOADING, set=meta["id"])
        try:
            with open(self.root / (meta["id"] + ".items.jsonl"), "a", encoding="utf-8") as stream:
                for start in range(done, len(chunks), self.STEP):
                    if event.is_set():
                        break
                    batch = chunks[start:start + self.STEP]
                    answers = self._answers(doc, batch, meta["names"])
                    for at, answer in enumerate(answers, start):
                        stream.write(json.dumps({"index": at, **answer}, ensure_ascii=False) + "\n")
                    stream.flush()
                    update(done=start + len(batch), message=f"{self.PROGRESS} {min(start + len(batch), len(chunks)):,} of {len(chunks):,}")
            stopped = event.is_set() and len(self._items(meta["id"])) < len(chunks)
            meta.update(status="stopped" if stopped else "complete", message="Stopped early. Resume to continue." if stopped else "")
        except Exception as exc:
            meta.update(status="stopped", message=str(exc))
            raise
        finally:
            self._save(meta)
        return meta["id"]

    def listing(self):
        metas = []
        for path in self.root.glob("*.json"):
            try:
                metas.append(json.loads(path.read_text(encoding="utf-8")))
            except ValueError:
                continue
        return sorted(metas, key=lambda m: -m["created"])

    def get(self, id):
        meta = self._meta(id)
        _, chunks = self._source(meta)
        items = [{**row, "name": chunks[row["index"]].get("name"), "image": chunks[row["index"]].get("image"), "timestamp": chunks[row["index"]].get("timestamp")} for row in self._items(id) if row["index"] < len(chunks)]
        return {**meta, "items": items}

    def settings(self, payload):
        meta = self._meta(payload.get("id"))
        cutoff, hidden = payload.get("cutoff", meta["cutoff"]), payload.get("hidden", meta["hidden"])
        if isinstance(cutoff, bool) or not isinstance(cutoff, (int, float)) or not 0 <= cutoff <= 1:
            raise ValueError("The cutoff must be between 0 and 100%.")
        if not isinstance(hidden, list) or any(type(n) is not int or not 0 <= n < len(meta["names"]) for n in hidden):
            raise ValueError("Choose objects from this search.")
        meta.update(cutoff=round(float(cutoff), 4), hidden=sorted(set(hidden)))
        self._save(meta)
        return True

    def keep(self, payload):
        """Keep the pictures that contain the objects currently showing, as a new file."""
        meta = self._meta(payload.get("id"))
        doc, chunks = self._source(meta)
        picked = [(doc, chunks[row["index"]], row["index"]) for row in self._items(meta["id"]) if shown(row, meta["cutoff"], meta["hidden"])]
        if not picked:
            raise ValueError("No pictures contain these objects at this cutoff.")
        visible = [n for i, n in enumerate(meta["names"]) if i not in meta["hidden"]]
        name = " ".join(str(payload.get("name") or f"{meta['document_name']}: {', '.join(visible)}").split())[:120]
        return keep_as_file(self.studio, picked, "images", name)

    def export(self, payload):
        """The boxes showing at the current cutoff, as COCO JSON or a spreadsheet."""
        meta = self._meta(payload.get("id"))
        _, chunks = self._source(meta)
        rows = [r for r in self._items(meta["id"]) if r.get("size")]
        if payload.get("format") == "coco":
            images, notes = [], []
            for row in rows:
                width, height = row["size"]
                images.append({"id": row["index"] + 1, "file_name": chunks[row["index"]].get("name"), "width": width, "height": height})
                for box in shown(row, meta["cutoff"], meta["hidden"]):
                    x, y, right, bottom = box["box"][0] * width, box["box"][1] * height, box["box"][2] * width, box["box"][3] * height
                    notes.append({"id": len(notes) + 1, "image_id": row["index"] + 1, "category_id": box["n"] + 1, "bbox": [round(x, 2), round(y, 2), round(right - x, 2), round(bottom - y, 2)],
                                  "area": round((right - x) * (bottom - y), 2), "iscrowd": 0, "score": box["score"]})
            body = {"info": {"description": f"Objects found by Judy in {meta['document_name']}", "version": "1.0", "contributor": "Judy", "model": meta["model"], "confidence_cutoff": meta["cutoff"]},
                    "images": images, "annotations": notes, "categories": [{"id": i + 1, "name": n, "supercategory": "object"} for i, n in enumerate(meta["names"])]}
            return json.dumps(body, ensure_ascii=False, indent=1).encode("utf-8"), "json"
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["picture", "time_seconds", "object", "confidence", "x_min", "y_min", "x_max", "y_max", "image_width", "image_height"])
        safe = lambda s: "'" + s if isinstance(s, str) and s.lstrip().startswith(("=", "+", "-", "@")) else s
        for row in rows:
            width, height = row["size"]
            for box in shown(row, meta["cutoff"], meta["hidden"]):
                writer.writerow([safe(chunks[row["index"]].get("name")), chunks[row["index"]].get("timestamp", ""), safe(meta["names"][box["n"]]), box["score"], round(box["box"][0] * width, 1), round(box["box"][1] * height, 1), round(box["box"][2] * width, 1), round(box["box"][3] * height, 1), width, height])
        return ("﻿" + out.getvalue()).encode("utf-8"), "csv"
