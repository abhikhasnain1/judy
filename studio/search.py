"""Search and ranking: describe what you are looking for and every item is ranked by how closely it matches.

Vectors are worked out once per source and kept on this computer, so later searches of the same source are immediate.
"""
from __future__ import annotations

import copy
import csv
import io
import re
import threading
import time
import uuid
from pathlib import Path

import numpy as np

from .documents import assemble
from .worker import WorkerStopped

KINDS = {"text": "text", "images": "images", "video": "images", "audio": "audio"}
STEPS = {"text": 32, "images": 8, "audio": 4}
FOLDERS = {"text": "bge-small", "images": "siglip", "audio": "clap"}
RESULTS_KEPT = 200
QUERY_MAX = 500
FUSION = 60             # the usual constant for combining two rankings
TEXT_SHOWN = 1200
ACTIVE = ("queued", "running", "stopping")


def keep_as_file(studio, picked, kind, name):
    """A new library file made of chosen items, given as [(document, chunk, item index)]."""
    if kind == "text":
        return studio.save_document(assemble(name, [{"text": chunk["text"], "page": None} for _, chunk, _ in picked]))
    return studio.save_document({"name": name, "modality": picked[0][0]["modality"], "items": [copy.deepcopy(doc["items"][i]) for doc, _, i in picked], "words": 0, "text": "", "blocks": [], "paginated": False})


class Tasks:
    """Model work that is neither a run nor a trial. One at a time, and it can be stopped."""

    def __init__(self, studio):
        self.studio, self.current, self.event = studio, None, threading.Event()

    def active(self):
        return self.current is not None and self.current["status"] in ACTIVE

    def start(self, kind, work):
        studio = self.studio
        with studio.lock:
            if studio.active():
                raise ValueError("Wait for the current analysis to finish, or pause it.")
            task = {"id": uuid.uuid4().hex, "kind": kind, "status": "queued", "message": "Starting…", "done": 0, "total": 0, "result": None}
            self.current, self.event = task, threading.Event()
            studio.executor.submit(self._run, task, work, self.event)
            return copy.deepcopy(task)

    def _run(self, task, work, event):
        def update(**values):
            with self.studio.lock:
                task.update(values)
        try:
            update(status="running")
            result = work(task, event, update)
            update(status="cancelled", message="Stopped.") if event.is_set() else update(status="complete", message="", result=result)
        except WorkerStopped as exc:
            update(status="cancelled", message="Stopped.") if exc.interrupted else update(status="error", message=str(exc))
        except Exception as exc:
            update(status="error", message=str(exc))

    def stop(self):
        with self.studio.lock:
            if self.active():
                task = self.current
                self.event.set()
                task.update(status="stopping", message="Stopping…")
                self.studio._stop_soon(lambda: task["status"] == "stopping")
        return True

    def status(self):
        with self.studio.lock:
            return copy.deepcopy(self.current)


class Vectors:
    """Meaning vectors for every item of a source, saved after the first time they are worked out."""

    def __init__(self, studio):
        self.studio, self.root = studio, Path(studio.root) / "embeddings"

    @staticmethod
    def kind(doc):
        return KINDS[doc.get("modality", "text")]

    def ready(self, kind):
        return (Path(self.studio.root) / "models" / FOLDERS[kind] / "ready.json").exists()

    def chunks(self, doc, unit, size):
        if doc.get("structured"):
            unit, size = "records", 1
        return self.studio._chunks(doc, {"unit": unit, "size": size})

    def _path(self, doc, unit, size):
        place = "media" if doc.get("modality", "text") != "text" else "records" if doc.get("structured") else f"{unit}-{size}"
        return self.root / self.kind(doc) / f"{doc['id']}-{place}.npy"

    def saved(self, doc, unit, size):
        """Vectors already worked out for this source, or None. Nothing is computed here."""
        path = self._path(doc, unit, size)
        return np.load(path) if path.exists() else None

    def _work(self, chunk, kind, doc):
        item = self.studio._item(chunk, {"context": 0}, doc)
        return {"text": item["text"], "images": item["image"], "audio": item.get("audio")}[kind]

    def get(self, doc, unit, size, task, event, update):
        """(vectors, chunks), or (None, chunks) if stopped before they were finished."""
        chunks, kind, path = self.chunks(doc, unit, size), self.kind(doc), self._path(doc, unit, size)
        if path.exists():
            saved = np.load(path)
            if len(saved) == len(chunks):
                update(done=task["done"] + len(chunks))
                return saved, chunks
        if not self.ready(kind):
            raise ValueError({"text": "Download the text search model first.", "images": "Download SigLIP 2 in Models to search images and video frames.", "audio": "Download CLAP in Models to search audio."}[kind])
        parts = []
        for start in range(0, len(chunks), STEPS[kind]):
            if event.is_set():
                return None, chunks
            batch = chunks[start:start + STEPS[kind]]
            parts.append(self.studio.models.embed(kind, [self._work(c, kind, doc) for c in batch]))
            update(done=task["done"] + len(batch), message=f"Reading {doc['name']}")
        vectors = np.concatenate(parts).astype(np.float32) if parts else np.zeros((0, 1), np.float32)
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        with open(temporary, "wb") as stream:
            np.save(stream, vectors)
        temporary.replace(path)
        return vectors, chunks


def words_of(text):
    return re.findall(r"[\w']+", str(text).casefold())


def rank(vectors, query_vector, texts=None, query=""):
    """[(item index, similarity, contains the query's words)], best first. For text, meaning and exact wording are combined."""
    similarity = vectors @ query_vector
    order = np.argsort(-similarity, kind="stable")
    wanted, phrase = set(words_of(query)), " ".join(words_of(query))
    if texts is None or not wanted:
        return [(int(i), float(similarity[i]), False) for i in order]
    hits = {}
    for i, text in enumerate(texts):
        present = words_of(text)
        found = len(wanted & set(present))
        if found:
            hits[i] = found + (len(wanted) if phrase in " ".join(present) else 0)
    worded = {i: place for place, i in enumerate(sorted(hits, key=lambda i: (-hits[i], -similarity[i])))}
    fused = {int(i): 1 / (FUSION + place) + (1 / (FUSION + worded[int(i)]) if int(i) in worded else 0) for place, i in enumerate(order)}
    return [(i, float(similarity[i]), hits.get(i, 0) >= len(wanted)) for i in sorted(fused, key=lambda i: -fused[i])]


class Search:
    def __init__(self, studio):
        self.studio, self.vectors, self.last = studio, Vectors(studio), None

    def start(self, payload):
        query, sources = " ".join(str(payload.get("query") or "").split()), payload.get("sources")
        if not query:
            raise ValueError("Describe what you are looking for.")
        if len(query) > QUERY_MAX:
            raise ValueError(f"Keep your search under {QUERY_MAX} characters.")
        if not isinstance(sources, list) or not sources:
            raise ValueError("Choose at least one file to search.")
        unit, size = payload.get("unit", "paragraphs"), payload.get("size", 1)
        if unit not in ("sentences", "paragraphs", "words", "pages", "estimated_pages") or type(size) is not int or not 1 <= size <= 10000:
            raise ValueError("Choose how to divide text.")
        docs = [self.studio.use_files(s.get("ids"), s.get("name")) for s in sources]
        return self.studio.tasks.start("search", lambda task, event, update: self._work(query, docs, unit, size, task, event, update))

    def _work(self, query, docs, unit, size, task, event, update):
        update(total=sum(len(self.vectors.chunks(d, unit, size)) for d in docs), message="Reading your files")
        found, questions, searched, started = {}, {}, {}, time.monotonic()
        for doc in docs:
            vectors, chunks = self.vectors.get(doc, unit, size, task, event, update)
            if vectors is None:
                return None
            if not len(chunks):
                continue
            kind = self.vectors.kind(doc)
            if kind not in questions:
                update(message="Searching")
                questions[kind] = self.studio.models.embed(kind, [query], query=True)[0]
            searched[kind] = searched.get(kind, 0) + len(chunks)
            texts = [c.get("text", "") for c in chunks] if kind == "text" else None
            found.setdefault(kind, []).extend(self._row(doc, chunks[i], i, score, exact) for i, score, exact in rank(vectors, questions[kind], texts, query)[:RESULTS_KEPT])
        groups = []
        for kind, rows in found.items():
            rows = sorted(rows, key=lambda r: -r["fused"] if kind == "text" else -r["similarity"])[:RESULTS_KEPT]
            top, low = max(r["similarity"] for r in rows), min(r["similarity"] for r in rows)
            groups.append({"kind": kind, "searched": searched[kind], "results": [{**r, "rank": n, "strength": (r["similarity"] - low) / (top - low) if top > low else 1.0} for n, r in enumerate(rows, 1)]})
        self.last = {"query": query, "unit": unit, "size": size, "groups": groups}
        return {"query": query, "seconds": round(time.monotonic() - started, 2), "groups": groups}

    @staticmethod
    def _row(doc, chunk, index, similarity, exact):
        return {"document_id": doc["id"], "document_name": doc["name"], "index": index, "similarity": round(similarity, 4), "fused": similarity + (1 if exact else 0), "exact": exact, "text": chunk.get("text", "")[:TEXT_SHOWN],
                **{k: chunk.get(k) for k in ("image", "audio", "clip_start", "clip_end", "peaks", "timestamp", "pages")}}

    def _chosen(self, kind):
        group = next((g for g in (self.last or {}).get("groups", []) if g["kind"] == kind), None)
        if group is None:
            raise ValueError("Search again first.")
        return group["results"]

    def export(self, payload):
        """The ranked results as a spreadsheet file."""
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["rank", "kind", "source", "item", "similarity", "contains_search_words", "pages", "timestamp_seconds", "file", "text"])
        safe = lambda s: "'" + s if isinstance(s, str) and s.lstrip().startswith(("=", "+", "-", "@")) else s
        for group in (self.last or {}).get("groups", []):
            for r in group["results"]:
                writer.writerow([r["rank"], group["kind"], safe(r["document_name"]), r["index"] + 1, r["similarity"], "yes" if r["exact"] else "no", ",".join(map(str, r.get("pages") or [])), r.get("timestamp") or "", safe(r.get("image") or r.get("audio") or ""), safe(r["text"])])
        return ("﻿" + out.getvalue()).encode("utf-8"), "csv"

    def save(self, payload):
        """Keep the top results as a new file, ready to be judged like any other."""
        kind, count = payload.get("kind"), payload.get("count")
        rows = self._chosen(kind)
        if type(count) is not int or not 1 <= count <= len(rows):
            raise ValueError("Choose how many results to keep.")
        name = " ".join(str(payload.get("name") or f"Search: {self.last['query']}").split())[:120]
        studio, docs, picked = self.studio, {}, []
        for row in rows[:count]:
            doc = docs.setdefault(row["document_id"], studio._document(row["document_id"]))
            picked.append((doc, self.vectors.chunks(doc, self.last["unit"], self.last["size"])[row["index"]], row["index"]))
        return keep_as_file(studio, picked, kind, name)
