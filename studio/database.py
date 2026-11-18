"""The results database: every saved output, cross-referenced by item, rubric, rubric version and model.

Items line up across runs by what they are, not by their position: a text passage by its wording, an image by its
file, an audio clip by its file and time range. So one passage judged under two rubrics, by three models, or in two
different sources is one row. Text that repeats inside a source stays separate through its occurrence number.
"""
from __future__ import annotations

import csv
import hashlib
import importlib.util
import io
import json
import math
import re
import time
import zipfile
from itertools import combinations

import numpy as np

from . import tags as tagging

MAX_RUNS = 8
SECRET = re.compile(r"(api[_-]?key|token|secret|password|authorization)", re.I)


# --- runs ---------------------------------------------------------------------------------------------
def scrub(value):
    """Parameters for the record, with anything resembling a credential removed."""
    if isinstance(value, dict):
        return {k: scrub(v) for k, v in value.items() if not SECRET.search(str(k))}
    if isinstance(value, list):
        return [scrub(v) for v in value]
    return value


def describe_run(job):
    c, manifest = job["config"], job.get("model_manifest") or {}
    return {"id": job["id"], "created": job.get("created"), "status": job.get("status"), "done": len(job.get("results") or []), "total": len(job.get("chunks") or []),
            "rubric_id": c.get("rubric_id"), "rubric": c.get("name"), "version": c.get("rubric_version"), "fingerprint": c.get("rubric_fingerprint"),
            "mode": c.get("mode"), "labels": [o["label"] for o in c.get("options", [])], "options": c.get("options", []),
            "model": c.get("model"), "model_name": job.get("model_name") or c.get("model"), "model_id": manifest.get("id") or manifest.get("model") or c.get("model"), "model_revision": manifest.get("revision"),
            "source": job.get("document_name"), "document_id": job.get("document_id"), "modality": job.get("modality", "text"),
            "unit": c.get("unit"), "size": c.get("size"), "context": c.get("context"), "examples": len(c.get("examples") or []),
            "device": job.get("device"), "seconds": job.get("elapsed_seconds"), "tag_cutoffs": job.get("tag_cutoffs") or {}}


def item_id(chunk, seen):
    if chunk.get("audio"):
        return f"audio:{chunk['audio']}@{chunk['clip_start']:.3f}-{chunk['clip_end']:.3f}"
    if chunk.get("image"):
        return "image:" + chunk["image"]
    digest = hashlib.sha1(" ".join(str(chunk.get("text", "")).split()).encode("utf-8")).hexdigest()[:20]
    seen[digest] = seen.get(digest, 0) + 1
    return f"text:{digest}:{seen[digest]}"


def label_key(run):
    names = [label.casefold() for label in run["labels"]]
    return (run["mode"], tuple(names if run["mode"] == "ordinal" else sorted(names)))


# --- comparing ----------------------------------------------------------------------------------------
def build(jobs, human):
    """(columns, rows) for these runs. `human` maps a run id to {item index: your label}."""
    columns, rows, by_id = [describe_run(j) for j in jobs], [], {}
    for job in jobs:
        run, seen, chunks = job["id"], {}, job["chunks"]
        ids = [item_id(c, seen) for c in chunks]
        labels = [o["label"] for o in job["config"]["options"]]
        for result in job.get("results") or []:
            if result.get("error") or "label_index" not in result:
                continue
            chunk, key = chunks[result["index"]], ids[result["index"]]
            tagged = job["config"]["mode"] == "tags"
            picked = tagging.applied(result["probabilities"], job["config"]["options"], job.get("tag_cutoffs")) if tagged else None
            row = by_id.get(key)
            if row is None:
                row = by_id[key] = {"id": key, "order": len(rows), "number": result["index"] + 1, "text": chunk.get("text", ""), "image": chunk.get("image"), "audio": chunk.get("audio"),
                                    "clip_start": chunk.get("clip_start"), "clip_end": chunk.get("clip_end"), "peaks": chunk.get("peaks"), "source": chunk.get("source") or job.get("document_name"), "cells": {}}
                rows.append(row)
            row["cells"][run] = {"index": result["label_index"], "label": tagging.tag_text(picked, job["config"]["options"]) if tagged else labels[result["label_index"]], "tags": picked, "certainty": result["certainty"], "score": result.get("score"),
                                 "probabilities": result["probabilities"], "fidelity": result.get("fidelity"), "human": human.get(run, {}).get(result["index"])}
    keys = {c["id"]: label_key(c) for c in columns}
    for row in rows:
        groups = {}
        for run, cell in row["cells"].items():
            groups.setdefault(keys[run], set()).add(cell["label"].casefold())
        shared = [names for key, names in groups.items() if sum(keys[r] == key for r in row["cells"]) > 1]
        scores = [c["score"] for c in row["cells"].values() if c["score"] is not None]
        row["agree"] = None if not shared else all(len(names) == 1 for names in shared)
        row["spread"] = max(scores) - min(scores) if len(scores) > 1 else None
        row["wrong"] = any(c["human"] and c["human"].casefold() != c["label"].casefold() for c in row["cells"].values())
        row["labelled"] = any(c["human"] for c in row["cells"].values())
    return columns, rows


def kappa(a, b, levels=None):
    """Cohen's kappa; quadratic-weighted when `levels` gives an ordered scale."""
    names = levels or sorted(set(a) | set(b))
    place = {n: i for i, n in enumerate(names)}
    k, table = len(names), np.zeros((len(names), len(names)))
    for x, y in zip(a, b):
        table[place[x], place[y]] += 1
    table /= max(1, table.sum())
    weights = np.identity(k) if not levels or k < 2 else 1 - (np.subtract.outer(np.arange(k), np.arange(k)) / (k - 1)) ** 2
    observed = float((weights * table).sum())
    expected = float((weights * np.outer(table.sum(1), table.sum(0))).sum())
    return 1.0 if abs(1 - expected) < 1e-12 else (observed - expected) / (1 - expected)


def pair_stats(left, right, rows):
    shared = [r["cells"] for r in rows if left["id"] in r["cells"] and right["id"] in r["cells"]]
    out = {"a": left["id"], "b": right["id"], "shared": len(shared), "comparable": label_key(left) == label_key(right)}
    if not shared:
        return out
    if out["comparable"] and left["mode"] == "tags":
        names = [[{left["labels"][i].casefold() for i in c[left["id"]]["tags"]}, {right["labels"][i].casefold() for i in c[right["id"]]["tags"]}] for c in shared]
        out.update(agreement=sum(a == b for a, b in names) / len(names), overlap=float(np.mean([tagging.jaccard(a, b) for a, b in names])))
    elif out["comparable"]:
        a, b = [c[left["id"]]["label"].casefold() for c in shared], [c[right["id"]]["label"].casefold() for c in shared]
        levels = [n.casefold() for n in left["labels"]] if left["mode"] == "ordinal" else None
        out.update(agreement=sum(x == y for x, y in zip(a, b)) / len(a), kappa=kappa(a, b), weighted_kappa=kappa(a, b, levels) if levels else None)
    x, y = [c[left["id"]]["score"] for c in shared], [c[right["id"]]["score"] for c in shared]
    if all(v is not None for v in x + y):
        out["score_difference"] = float(np.mean(np.abs(np.array(x) - np.array(y))))
        if len(x) > 2 and np.std(x) > 1e-9 and np.std(y) > 1e-9:
            out["correlation"] = float(np.corrcoef(x, y)[0, 1])
    return out


def statistics(columns, rows):
    pairs = [pair_stats(a, b, rows) for a, b in combinations(columns, 2)]
    judged = [r for r in rows if r["agree"] is not None]
    runs = {}
    for c in columns:
        cells = [r["cells"][c["id"]] for r in rows if c["id"] in r["cells"]]
        checked = [x for x in cells if x["human"]]
        counts = [sum(i in x["tags"] if x["tags"] is not None else x["label"] == label for x in cells) for i, label in enumerate(c["labels"])]
        runs[c["id"]] = {"items": len(cells), "counts": counts, "certainty": float(np.mean([x["certainty"] for x in cells])) if cells else None,
                         "labelled": len(checked), "matches": sum(x["human"].casefold() == x["label"].casefold() for x in checked)}
    return {"pairs": pairs, "runs": runs, "items": len(rows), "all_runs": sum(len(r["cells"]) == len(columns) for r in rows),
            "agree": sum(1 for r in judged if r["agree"]), "disagree": sum(1 for r in judged if not r["agree"])}


def series(columns, rows, base):
    """Every run's result for each item of the base run, in the base run's order."""
    own = [r for r in rows if base in r["cells"]]
    keep = ("index", "tags", "certainty", "score", "probabilities")
    return {"columns": columns, "items": [r["number"] - 1 for r in own],
            "series": {c["id"]: [{k: r["cells"][c["id"]][k] for k in keep} if c["id"] in r["cells"] else None for r in own] for c in columns}}


def crosstab(columns, rows, a, b):
    left, right = next(c for c in columns if c["id"] == a), next(c for c in columns if c["id"] == b)
    table = [[0] * len(right["labels"]) for _ in left["labels"]]
    for row in rows:
        if a in row["cells"] and b in row["cells"]:
            one, two = row["cells"][a], row["cells"][b]
            for x in (one["tags"] if one["tags"] is not None else [one["index"]]):
                for y in (two["tags"] if two["tags"] is not None else [two["index"]]):
                    table[x][y] += 1
    return {"a": a, "b": b, "rows": left["labels"], "columns": right["labels"], "table": table}


def select(rows, show="all", search="", sort="order"):
    term = str(search or "").casefold()
    keep = {"all": lambda r: True, "disagree": lambda r: r["agree"] is False, "agree": lambda r: r["agree"] is True,
            "labelled": lambda r: r["labelled"], "wrong": lambda r: r["wrong"]}.get(show, lambda r: True)
    out = [r for r in rows if keep(r) and (not term or term in str(r["text"]).casefold() or term in str(r["source"]).casefold())]
    if sort == "difference":
        out.sort(key=lambda r: (r["agree"] is not False, -(r["spread"] or 0), r["order"]))
    elif sort.startswith("certainty:"):
        run = sort.split(":", 1)[1]
        out.sort(key=lambda r: (run not in r["cells"], r["cells"].get(run, {}).get("certainty", 0), r["order"]))
    return out


def page_row(row):
    cells = {run: {k: c[k] for k in ("index", "label", "tags", "certainty", "score", "human")} for run, c in row["cells"].items()}
    return {**{k: row[k] for k in ("id", "number", "image", "audio", "clip_start", "clip_end", "peaks", "source", "agree", "spread", "wrong")}, "text": str(row["text"])[:420], "cells": cells}


# --- tables for export --------------------------------------------------------------------------------
def run_title(column, position):
    version = f" v{column['version']}" if column.get("version") else ""
    return f"R{position} {column['rubric']}{version} | {column['model_name']}"


def long_table(columns, rows):
    head = ["item_id", "item_number", "source", "text", "image", "audio", "clip_start_seconds", "clip_end_seconds", "run_id", "rubric", "rubric_version", "rubric_fingerprint",
            "model", "model_id", "model_revision", "label", "label_index", "certainty", "score_0_100", "fidelity", "your_label", "matches_your_label", "probabilities_json"]
    body = []
    for row in rows:
        for c in columns:
            cell = row["cells"].get(c["id"])
            if cell:
                body.append([row["id"], row["number"], row["source"], row["text"], row["image"], row["audio"], row["clip_start"], row["clip_end"], c["id"], c["rubric"], c["version"], c["fingerprint"],
                             c["model_name"], c["model_id"], c["model_revision"], cell["label"], cell["index"], cell["certainty"], cell["score"], cell["fidelity"], cell["human"],
                             None if not cell["human"] else cell["human"].casefold() == cell["label"].casefold(),
                             json.dumps(dict(zip(c["labels"], cell["probabilities"])), ensure_ascii=False)])
    return head, body


def wide_table(columns, rows):
    head = ["item_id", "item_number", "source", "text", "image", "audio", "clip_start_seconds", "clip_end_seconds", "runs_agree", "score_spread"]
    for i, c in enumerate(columns, 1):
        title = run_title(c, i)
        head += [f"{title}: label", f"{title}: certainty", f"{title}: score", f"{title}: your label"] + [f"{title}: P({label})" for label in c["labels"]]
    body = []
    for row in rows:
        line = [row["id"], row["number"], row["source"], row["text"], row["image"], row["audio"], row["clip_start"], row["clip_end"], row["agree"], row["spread"]]
        for c in columns:
            cell = row["cells"].get(c["id"])
            line += [cell["label"], cell["certainty"], cell["score"], cell["human"]] + cell["probabilities"] if cell else [None] * (4 + len(c["labels"]))
        body.append(line)
    return head, body


def runs_table(columns, jobs):
    head = ["run", "run_id", "created_utc", "status", "items_scored", "items_total", "rubric", "rubric_id", "rubric_version", "rubric_fingerprint", "answer_type", "labels_json", "question",
            "model", "model_key", "model_id", "model_revision", "device", "tag_cutoffs_json", "parameters_json", "source", "document_id", "modality", "chunk_unit", "chunk_size", "context_words", "examples_used", "seconds"]
    config = {j["id"]: j["config"] for j in jobs}
    body = [[f"R{i}", c["id"], time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(c["created"] or 0)), c["status"], c["done"], c["total"], c["rubric"], c["rubric_id"], c["version"], c["fingerprint"], c["mode"],
             json.dumps(c["options"], ensure_ascii=False), config[c["id"]].get("instructions"), c["model_name"], c["model"], c["model_id"], c["model_revision"], c["device"], json.dumps(c["tag_cutoffs"], ensure_ascii=False),
             json.dumps(scrub(config[c["id"]].get("provider") or {}), ensure_ascii=False), c["source"], c["document_id"], c["modality"], c["unit"], c["size"], c["context"], c["examples"], c["seconds"]]
            for i, c in enumerate(columns, 1)]
    return head, body


def agreement_table(columns, stats):
    names = {c["id"]: f"R{i}" for i, c in enumerate(columns, 1)}
    head = ["run_a", "run_b", "items_in_common", "same_labels", "percent_agreement", "tag_overlap", "cohens_kappa", "weighted_kappa", "score_correlation", "mean_score_difference"]
    return head, [[names[p["a"]], names[p["b"]], p["shared"], p["comparable"], p.get("agreement"), p.get("overlap"), p.get("kappa"), p.get("weighted_kappa"), p.get("correlation"), p.get("score_difference")] for p in stats["pairs"]]


def safe_text(value):
    """Keeps spreadsheet programs from running text that looks like a formula."""
    return "'" + value if isinstance(value, str) and value.lstrip()[:1] in ("=", "+", "-", "@") else value


def to_csv(head, body):
    stream = io.StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow([safe_text(h) for h in head])
    writer.writerows([[safe_text(v) for v in line] for line in body])
    return ("﻿" + stream.getvalue()).encode("utf-8")


def to_excel(sheets):
    from openpyxl import Workbook
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Font
    book = Workbook(write_only=False)
    book.remove(book.active)
    clean = lambda v: ILLEGAL_CHARACTERS_RE.sub("", safe_text(v))[:32000] if isinstance(v, str) else v
    for name, (head, body) in sheets.items():
        sheet = book.create_sheet(name)
        sheet.append([clean(h) for h in head])
        for line in body:
            sheet.append([clean(v) for v in line])
        for cell in sheet[1]:
            cell.font = Font(bold=True)
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = sheet.dimensions
    stream = io.BytesIO()
    book.save(stream)
    return stream.getvalue()


def parquet_available():
    return importlib.util.find_spec("pyarrow") is not None


def to_parquet(head, body):
    import pandas as pd
    stream = io.BytesIO()
    pd.DataFrame(body, columns=head).to_parquet(stream, index=False)
    return stream.getvalue()


FIELD_TYPES = {"item_number": "integer", "label_index": "integer", "rubric_version": "integer", "certainty": "number", "score_0_100": "number", "clip_start_seconds": "number", "clip_end_seconds": "number", "matches_your_label": "boolean"}


def research_bundle(columns, rows, jobs, stats, prompts, software):
    """A zip that can be understood and re-analysed without Judy."""
    long_head, long_body = long_table(columns, rows)
    tables = {"data/results_long.csv": (long_head, long_body), "data/results_wide.csv": wide_table(columns, rows), "metadata/runs.csv": runs_table(columns, jobs), "metadata/agreement.csv": agreement_table(columns, stats)}
    files = {path: to_csv(*table) for path, table in tables.items()}
    for i, c in enumerate(columns, 1):
        job = next(j for j in jobs if j["id"] == c["id"])
        rubric = {"name": c["rubric"], "rubric_id": c["rubric_id"], "version": c["version"], "fingerprint": c["fingerprint"], "answer_type": c["mode"],
                  "question": job["config"].get("instructions"), "labels": [{"label": o["label"], "description": o.get("description", "")} for o in c["options"]],
                  "examples_sent_to_the_model": scrub(job["config"].get("examples") or [])}
        files[f"metadata/rubrics/R{i}.json"] = json.dumps(rubric, ensure_ascii=False, indent=2).encode("utf-8")
        files[f"metadata/prompts/R{i}.txt"] = prompts.get(c["id"], "").encode("utf-8")
    resources = [{"name": path.rsplit("/", 1)[1][:-4], "path": path, "format": "csv", "encoding": "utf-8-sig",
                  "schema": {"fields": [{"name": h, "type": FIELD_TYPES.get(h, "any")} for h in table[0]]}} for path, table in tables.items()]
    files["datapackage.json"] = json.dumps({"profile": "tabular-data-package", "name": "judy-results", "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "resources": resources}, ensure_ascii=False, indent=2).encode("utf-8")
    lines = ["# Judy results", "", f"Exported {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())}. {len(rows):,} items, {len(columns)} runs.", "", "## Runs", ""]
    lines += [f"- **R{i}**: {c['rubric']}" + (f" v{c['version']}" if c["version"] else "") + f", {c['model_name']}, on {c['source']} ({c['done']:,} of {c['total']:,} items)" for i, c in enumerate(columns, 1)]
    lines += ["", "## Files", "", "- `data/results_long.csv`: one row per item and run. Use this for most analysis.", "- `data/results_wide.csv`: one row per item, with each run side by side.",
              "- `metadata/runs.csv`: the rubric, model, revision, settings and source behind each run.", "- `metadata/rubrics/`: each rubric's exact question, labels and the labelled examples sent to the model.",
              "- `metadata/prompts/`: the text each engine received for the run's first item.", "- `metadata/agreement.csv`: agreement between each pair of runs.", "- `datapackage.json`: a machine-readable description of the tables.",
              "- `manifest.json`: SHA-256 checksums of every file.", "", "## Reading the numbers", "", "- `certainty` is the probability of the winning label, from 0 to 1.", "- `score_0_100` is the expected level on an ordered rubric. It is empty for categories.",
              "- `fidelity` says how the probabilities were obtained: exact, reported, top-k or sampled.", "- `item_id` identifies the same text, image or audio clip across runs.", "- Source images and audio are referred to by name and are not included."]
    files["README.md"] = "\n".join(lines).encode("utf-8")
    manifest = {"software": software, "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "files": {path: hashlib.sha256(raw).hexdigest() for path, raw in sorted(files.items())}}
    files["manifest.json"] = json.dumps(manifest, indent=2).encode("utf-8")
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
        for path, raw in files.items():
            archive.writestr(path, raw)
    return stream.getvalue()


def export(columns, rows, jobs, stats, form, prompts, software):
    """(bytes, file extension) for one export format."""
    if form == "csv-long":
        return to_csv(*long_table(columns, rows)), "csv"
    if form == "csv-wide":
        return to_csv(*wide_table(columns, rows)), "csv"
    if form == "xlsx":
        return to_excel({"Results": wide_table(columns, rows), "Long format": long_table(columns, rows), "Runs": runs_table(columns, jobs), "Agreement": agreement_table(columns, stats)}), "xlsx"
    if form == "json":
        tidy = [{**{k: r[k] for k in ("id", "number", "source", "text", "image", "audio", "clip_start", "clip_end", "agree", "spread")}, "results": r["cells"]} for r in rows]
        return json.dumps({"schema": "judy.results/v1", "software": software, "runs": scrub(columns), "statistics": stats, "items": tidy}, ensure_ascii=False, indent=2,
                          default=lambda v: None if isinstance(v, float) and math.isnan(v) else str(v)).encode("utf-8"), "json"
    if form == "parquet":
        if not parquet_available():
            raise ValueError("Parquet export needs an extra component that is not installed.")
        return to_parquet(*long_table(columns, rows)), "parquet"
    if form == "bundle":
        return research_bundle(columns, rows, jobs, stats, prompts, software), "zip"
    raise ValueError("Choose a supported export format.")
