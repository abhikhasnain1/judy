"""Finding things in text: name the kinds of things to look for and see each one marked where it appears.

Everything above a low floor is saved with its confidence, so the cutoff can change later without running the model again.
"""
from __future__ import annotations

import csv
import io
import json

from .objects import ObjectFinder
from .search import keep_as_file

CONTEXT = 60


def visible(spans, cutoff, hidden=()):
    """What to mark: where two findings overlap, the more confident one wins."""
    kept = []
    for span in sorted((s for s in spans if s["score"] >= cutoff and s["n"] not in hidden), key=lambda s: (-s["score"], s["start"])):
        if not any(k["start"] < span["end"] and span["start"] < k["end"] for k in kept):
            kept.append(span)
    return sorted(kept, key=lambda s: s["start"])


class MentionFinder(ObjectFinder):
    FOLDER, MODEL_FOLDER, MISSING = "mentions", "gliner-medium", "Download GLiNER first."
    KIND, MODEL, WORD, CUTOFF, STEP = "mentions", "GLiNER Medium", "thing", 0.5, 8
    LOADING, PROGRESS = "Loading the text finder", "Reading passage"

    def _pieces(self, doc):
        return self.studio._chunks(doc, {"unit": "records" if doc.get("structured") else "paragraphs", "size": 1})

    def _check(self, doc):
        if doc.get("modality", "text") != "text":
            raise ValueError("Things can only be found in text files.")

    def _empty(self):
        return "This file has no text."

    def _answers(self, doc, batch, names):
        return self.studio.models.mentions([c["text"] for c in batch], names)

    def get(self, id):
        meta = self._meta(id)
        _, chunks = self._source(meta)
        rows = [row for row in self._items(id) if row["index"] < len(chunks)]
        items = [{**row, "text": chunks[row["index"]]["text"], "page": chunks[row["index"]].get("page")} for row in rows if row["spans"]]
        return {**meta, "items": items, "searched": len(rows)}

    def keep(self, payload):
        """Keep the passages that mention what is currently showing, as a new file."""
        meta = self._meta(payload.get("id"))
        doc, chunks = self._source(meta)
        picked = [(doc, chunks[row["index"]], row["index"]) for row in self._items(meta["id"]) if visible(row["spans"], meta["cutoff"], meta["hidden"])]
        if not picked:
            raise ValueError("No passages mention these things at this cutoff.")
        shown_names = [n for i, n in enumerate(meta["names"]) if i not in meta["hidden"]]
        name = " ".join(str(payload.get("name") or f"{meta['document_name']}: {', '.join(shown_names)}").split())[:120]
        return keep_as_file(self.studio, picked, "text", name)

    def export(self, payload):
        """What is showing at the current cutoff, as JSON or a spreadsheet."""
        meta = self._meta(payload.get("id"))
        _, chunks = self._source(meta)
        rows = [(row["index"], chunks[row["index"]], visible(row["spans"], meta["cutoff"], meta["hidden"])) for row in self._items(meta["id"])]
        rows = [row for row in rows if row[2]]
        if payload.get("format") == "json":
            body = {"source": meta["document_name"], "model": meta["model"], "confidence_cutoff": meta["cutoff"], "looked_for": meta["names"],
                    "passages": [{"passage": at + 1, "page": chunk.get("page"), "text": chunk["text"],
                                  "found": [{"kind": meta["names"][s["n"]], "text": chunk["text"][s["start"]:s["end"]], "confidence": s["score"], "start": s["start"], "end": s["end"]} for s in spans]} for at, chunk, spans in rows]}
            return json.dumps(body, ensure_ascii=False, indent=1).encode("utf-8"), "json"
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["passage", "page", "kind", "text", "confidence", "start", "end", "context"])
        safe = lambda s: "'" + s if s.lstrip().startswith(("=", "+", "-", "@")) else s
        for at, chunk, spans in rows:
            text = chunk["text"]
            for s in spans:
                context = " ".join(text[max(0, s["start"] - CONTEXT):s["end"] + CONTEXT].split())
                writer.writerow([at + 1, chunk.get("page") or "", safe(meta["names"][s["n"]]), safe(text[s["start"]:s["end"]]), s["score"], s["start"], s["end"], safe(context)])
        return ("﻿" + out.getvalue()).encode("utf-8"), "csv"
