"""The model scorecard: how far each model can be trusted, measured against your own judgment.

Rubric models are scored on the items you labelled, using saved runs, so nothing is run again. Labels that guided a run as
examples are left out of that run's score. Found boxes and text are scored by checking a sample of them by hand.
"""
from __future__ import annotations

import json
import math
import random
from collections import Counter
from pathlib import Path

from . import database, tags as tagging
from .catalog import registry
from .detect import FLOOR as BOX_FLOOR
from .recognize import FLOOR as TEXT_FLOOR
from .rubrics import rubric_key
from .safe_files import replace_file

MIN_ITEMS = 10          # fewer labels than this are shown, but no conclusion is drawn from them
SOLID_ITEMS = 30        # labels needed before judging whether a model's confidence can be believed
CLOSE = 0.05            # stated confidence this near the real results counts as matching
SIGNIFICANT = 0.05
Z = 1.96
CONFIDENCE_EDGES = (0, .5, .6, .7, .8, .9, 1.0001)
TAG_EDGES = (0, .2, .4, .6, .8, 1.0001)
MISTAKES = 25
TEXT_SHOWN = 500

PER_BAND = 12           # findings to check in each confidence band
MIN_CHECKS = 20         # checks needed before suggesting a cutoff
TARGET = 0.8            # the share of findings that should be right at a suggested cutoff
CONTEXT = 220


# --- measures -----------------------------------------------------------------------------------------
def wilson(right, total):
    """The likely range of the true rate, with 95% confidence."""
    if not total:
        return None, None
    share, z2 = right / total, Z * Z
    base = 1 + z2 / total
    middle = (share + z2 / (2 * total)) / base
    half = Z * math.sqrt(share * (1 - share) / total + z2 / (4 * total * total)) / base
    return max(0.0, middle - half), min(1.0, middle + half)


def sign_test(wins, losses):
    """How often a split at least this uneven would happen by luck, if two models were equally good."""
    total = wins + losses
    if not total:
        return 1.0
    return min(1.0, 2 * sum(math.comb(total, k) for k in range(min(wins, losses) + 1)) / 2 ** total)


def calibration(pairs, edges):
    """Whether stated confidence matches real results, for [(stated confidence, 1 if right else 0)]."""
    bins = []
    for low, high in zip(edges, edges[1:]):
        inside = [p for p in pairs if low <= p[0] < high]
        if inside:
            bins.append({"low": low, "high": min(high, 1), "items": len(inside), "stated": sum(p[0] for p in inside) / len(inside), "actual": sum(p[1] for p in inside) / len(inside)})
    total = len(pairs)
    gap = (sum(p[0] for p in pairs) - sum(p[1] for p in pairs)) / total if total else None
    trust = "unknown" if total < SOLID_ITEMS else "matches" if abs(gap) <= CLOSE else "overconfident" if gap > 0 else "underconfident"
    return {"bins": bins, "gap": gap, "trust": trust, "points": total}


def _mistake(row, yours, model, certainty):
    return {"text": str(row["text"])[:TEXT_SHOWN], "image": row["image"], "source": row["source"], "yours": yours, "model": model, "certainty": certainty, "run": row["run"], "index": row["index"]}


def single_choice(rows, names, ordinal):
    """Measures for answers where each item gets exactly one label."""
    total, right = len(rows), sum(r["pick"] == r["truth"] for r in rows)
    truth, picks = [r["truth"] for r in rows], [r["pick"] for r in rows]
    common, count = Counter(truth).most_common(1)[0]
    table = [[0] * len(names) for _ in names]
    for r in rows:
        table[r["truth"]][r["pick"]] += 1
    labels = []
    for i, name in enumerate(names):
        labelled, chosen, hit = sum(table[i]), sum(line[i] for line in table), table[i][i]
        labels.append({"label": name, "labelled": labelled, "chosen": chosen, "right": hit, "precision": hit / chosen if chosen else None, "recall": hit / labelled if labelled else None,
                       "f1": 2 * hit / (labelled + chosen) if labelled + chosen else None})
    scored = [l["f1"] for l in labels if l["labelled"]]
    varied = len(set(truth)) > 1
    low, high = wilson(right, total)
    wrong = sorted((r for r in rows if r["pick"] != r["truth"]), key=lambda r: -r["certainty"])[:MISTAKES]
    return {"items": total, "right": right, "accuracy": right / total, "low": low, "high": high, "baseline": count / total, "baseline_label": names[common],
            "kappa": database.kappa(truth, picks) if varied else None, "weighted_kappa": database.kappa(truth, picks, list(range(len(names)))) if varied and ordinal else None,
            "within_one": sum(abs(a - b) <= 1 for a, b in zip(truth, picks)) / total if ordinal else None, "mean_error": sum(abs(a - b) for a, b in zip(truth, picks)) / total if ordinal else None,
            "overlap": None, "balance": sum(scored) / len(scored), "labels": labels, "confusion": table,
            "calibration": calibration([(r["certainty"], int(r["pick"] == r["truth"])) for r in rows], CONFIDENCE_EDGES),
            "mistakes": [_mistake(r, names[r["truth"]], names[r["pick"]], r["certainty"]) for r in wrong]}


def tag_choice(rows, names):
    """Measures for answers where each item can carry any number of tags."""
    total, right = len(rows), sum(r["pick"] == r["truth"] for r in rows)
    sets = Counter(tuple(sorted(r["truth"])) for r in rows)
    common, count = sets.most_common(1)[0]
    labels, pairs = [], []
    for i, name in enumerate(names):
        labelled = sum(i in r["truth"] for r in rows)
        chosen = sum(i in r["pick"] for r in rows)
        hit = sum(i in r["truth"] and i in r["pick"] for r in rows)
        labels.append({"label": name, "labelled": labelled, "chosen": chosen, "right": hit, "precision": hit / chosen if chosen else None, "recall": hit / labelled if labelled else None,
                       "f1": 2 * hit / (labelled + chosen) if labelled + chosen else None})
        pairs += [(r["probabilities"][i], int(i in r["truth"])) for r in rows]
    scored = [l["f1"] for l in labels if l["labelled"]]
    low, high = wilson(right, total)
    text = lambda chosen: ", ".join(names[i] for i in sorted(chosen)) or tagging.NO_TAGS
    miss = lambda r: max(abs(p - (i in r["truth"])) for i, p in enumerate(r["probabilities"]))
    wrong = sorted((r for r in rows if r["pick"] != r["truth"]), key=lambda r: -miss(r))[:MISTAKES]
    return {"items": total, "right": right, "accuracy": right / total, "low": low, "high": high, "baseline": count / total, "baseline_label": text(common),
            "kappa": None, "weighted_kappa": None, "within_one": None, "mean_error": None, "overlap": sum(tagging.jaccard(r["truth"], r["pick"]) for r in rows) / total,
            "balance": sum(scored) / len(scored) if scored else None, "labels": labels, "confusion": None, "calibration": calibration(pairs, TAG_EDGES),
            "mistakes": [_mistake(r, text(r["truth"]), text(r["pick"]), miss(r)) for r in wrong]}


def verdict(entries, rows, labelled):
    """One plain conclusion, and only as strong as the evidence allows."""
    if not labelled:
        return {"kind": "none", "text": "You have not labelled any items for this rubric yet. Label some to see how well each model agrees with you."}
    if not entries:
        return {"kind": "none", "text": "No saved run has scored the items you labelled. Judge the labelled file with a model first."}
    most = max(e["metrics"]["items"] for e in entries)
    if most < MIN_ITEMS:
        return {"kind": "few", "text": f"{most} labelled {'item is' if most == 1 else 'items are'} too few to judge a model. Label at least {MIN_ITEMS - most} more."}
    if len(entries) == 1:
        e, m = entries[0], entries[0]["metrics"]
        text = f"{e['name']} agrees with you on {m['accuracy']:.0%} of {m['items']} items. The true figure is likely between {m['low']:.0%} and {m['high']:.0%}."
        if e["beats_guessing"] is False:
            text += f" That is not clearly better than always answering {m['baseline_label']}."
        return {"kind": "one", "model": e["id"], "text": text + " Run another model on the same file to compare."}
    shared = set.intersection(*(set(rows[e["id"]]) for e in entries))
    if len(shared) < MIN_ITEMS:
        return {"kind": "few", "text": f"These models share only {len(shared)} labelled {'item' if len(shared) == 1 else 'items'}, so they can't be compared fairly. Judge the same labelled file with each model."}
    first, second = entries[0], entries[1]
    wins = sum(rows[first["id"]][k]["pick"] == rows[first["id"]][k]["truth"] and rows[second["id"]][k]["pick"] != rows[second["id"]][k]["truth"] for k in shared)
    losses = sum(rows[first["id"]][k]["pick"] != rows[first["id"]][k]["truth"] and rows[second["id"]][k]["pick"] == rows[second["id"]][k]["truth"] for k in shared)
    if sign_test(wins, losses) < SIGNIFICANT:
        return {"kind": "best", "model": first["id"], "text": f"{first['name']} is ahead of {second['name']} on the {len(shared)} items both scored. It was right on {wins} that {second['name']} missed, and wrong on {losses} that {second['name']} got right."}
    return {"kind": "tie", "text": f"{first['name']} and {second['name']} are too close to call on the {len(shared)} items both scored. They differ on {wins + losses}, and that split could be luck."}


# --- spot checks ------------------------------------------------------------------------------------
def band_edges(floor):
    return [floor] + [k / 10 for k in range(3, 10)] + [1.0001]


def band_of(score, edges):
    return next(i for i in range(len(edges) - 2, -1, -1) if score >= edges[i])


def estimate(bands, edges):
    """What is expected at each cutoff, from bands of (findings, right, checked). Cutoffs with an unchecked band above them stay unknown."""
    curve = []
    for at in range(len(bands)):
        part = [b for b in bands[at:] if b[0]]
        found = sum(b[0] for b in part)
        if not found:
            continue
        point = {"cutoff": edges[at], "found": found, "right": None, "margin": None, "correct": None, "kept": None}
        if all(b[2] for b in part):
            correct = sum(n * right / checked for n, right, checked in part)
            spread = sum((n / found) ** 2 * ((right + 1) / (checked + 2)) * (1 - (right + 1) / (checked + 2)) / checked * max(0, 1 - checked / n) for n, right, checked in part)
            point.update(right=correct / found, margin=Z * math.sqrt(spread), correct=correct)
        curve.append(point)
    base = curve[0]["correct"] if curve else None
    if base:
        for point in curve:
            point["kept"] = None if point["correct"] is None else point["correct"] / base
    return curve


def suggest(curve, checked):
    """The lowest cutoff where enough of the findings are right."""
    if checked < MIN_CHECKS:
        return None
    return next((p for p in curve if p["right"] is not None and p["right"] >= TARGET), None)


class SpotChecks:
    """Mark a sample of found boxes or text right or wrong, spread across every confidence level."""

    def __init__(self, studio):
        self.studio, self.root = studio, Path(studio.root) / "spot-checks"
        self.root.mkdir(parents=True, exist_ok=True)

    def _finder(self, kind):
        if kind == "objects":
            return self.studio.objects, "boxes", BOX_FLOOR
        if kind == "mentions":
            return self.studio.mentions, "spans", TEXT_FLOOR
        raise ValueError("Choose a saved search.")

    def _path(self, kind, id):
        return self.root / f"{kind}-{id}.json"

    def _saved(self, kind, id):
        path = self._path(kind, id)
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}

    def _write(self, kind, id, checks):
        path = self._path(kind, id)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(checks), encoding="utf-8")
        replace_file(tmp, path)

    def _found(self, finder, field, id):
        return [{"key": f"{row['index']}:{at}", "index": row["index"], "n": f["n"], "score": f["score"], "finding": f} for row in finder._items(id) for at, f in enumerate(row.get(field) or [])]

    def listing(self):
        out = []
        for kind in ("objects", "mentions"):
            finder, field, _ = self._finder(kind)
            for meta in finder.listing():
                checks = self._saved(kind, meta["id"])
                out.append({"kind": kind, "id": meta["id"], "names": meta["names"], "source": meta["document_name"], "created": meta["created"], "checked": sum(v is not None for v in checks.values())})
        return sorted(out, key=lambda s: -s["created"])

    def _item(self, kind, finder, meta, entry):
        _, chunks = finder._source(meta)
        chunk, found = chunks[entry["index"]], entry["finding"]
        base = {"key": entry["key"], "name": meta["names"][entry["n"]], "score": entry["score"]}
        if kind == "objects":
            return {**base, "image": chunk.get("image"), "picture": chunk.get("name"), "box": found["box"]}
        text = chunk["text"]
        return {**base, "before": text[max(0, found["start"] - CONTEXT):found["start"]], "match": text[found["start"]:found["end"]], "after": text[found["end"]:found["end"] + CONTEXT]}

    def state(self, payload):
        kind, id = payload.get("kind"), payload.get("id")
        finder, field, floor = self._finder(kind)
        meta, checks = finder._meta(id), self._saved(kind, id)
        found, edges = self._found(finder, field, id), band_edges(floor)
        groups = [[] for _ in edges[:-1]]
        for entry in sorted(found, key=lambda f: f["key"]):
            groups[band_of(entry["score"], edges)].append(entry)
        shuffle = random.Random(id)
        for group in groups:
            shuffle.shuffle(group)
        answered = lambda group: [f for f in group if checks.get(f["key"]) is not None]
        bands = [(len(g), sum(checks[f["key"]] for f in answered(g)), len(answered(g))) for g in groups]
        waiting = [(len(answered(g)), -at, g) for at, g in enumerate(groups) if len(answered(g)) < PER_BAND and any(f["key"] not in checks for f in g)]
        chosen = min(waiting, key=lambda w: w[:2])[2] if waiting else None
        entry = next(f for f in chosen if f["key"] not in checks) if chosen else None
        curve, checked = estimate(bands, edges), sum(b[2] for b in bands)
        current = next((p for p in reversed(curve) if p["cutoff"] <= meta["cutoff"] + 1e-9), None)
        kinds = [{"name": name, "checked": sum(checks.get(f["key"]) is not None and f["n"] == n for f in found), "right": sum(checks.get(f["key"]) is True and f["n"] == n for f in found)} for n, name in enumerate(meta["names"])]
        return {"kind": kind, "id": id, "names": meta["names"], "source": meta["document_name"], "cutoff": meta["cutoff"], "findings": len(found), "checked": checked, "goal": sum(min(PER_BAND, len(g)) for g in groups),
                "curve": curve, "current": current, "suggested": suggest(curve, checked), "need": max(0, MIN_CHECKS - checked), "target": TARGET, "kinds": kinds, "item": self._item(kind, finder, meta, entry) if entry else None}

    def mark(self, payload):
        kind, id, key = payload.get("kind"), payload.get("id"), payload.get("key")
        finder, field, _ = self._finder(kind)
        finder._meta(id)
        if key not in {f["key"] for f in self._found(finder, field, id)}:
            raise ValueError("That finding is no longer part of this search.")
        checks = self._saved(kind, id)
        if payload.get("undo"):
            checks.pop(key, None)
        elif payload.get("right") in (True, False, None):
            checks[key] = payload.get("right")
        else:
            raise ValueError("Mark this finding right or wrong.")
        self._write(kind, id, checks)
        return self.state({"kind": kind, "id": id})


# --- the scorecard ------------------------------------------------------------------------------------
class Scorecard:
    def __init__(self, studio):
        self.studio, self.checks = studio, SpotChecks(studio)

    @staticmethod
    def _group(job):
        return job["config"].get("rubric_id") or rubric_key(job["config"])

    def _jobs(self):
        with self.studio.lock:
            return sorted((j for j in self.studio.jobs.values() if j.get("results")), key=lambda j: -j["created"])

    def listing(self):
        groups = {}
        for job in self._jobs():
            groups.setdefault(self._group(job), []).append(job)
        rubrics = [{"id": key, "name": jobs[0]["config"]["name"], "mode": jobs[0]["config"]["mode"], "runs": len(jobs), "models": len({j["config"]["model"] for j in jobs}), "labels": len(self.studio.labels_for(jobs[0]["config"]))} for key, jobs in groups.items()]
        return {"rubrics": sorted(rubrics, key=lambda r: -r["labels"]), "searches": self.checks.listing()}

    def _rows(self, jobs, names, mode):
        """{entry: {item: row}}, with the newest result for each item, plus how each entry is described."""
        from .core import item_key
        place, rows, about = {n.casefold(): i for i, n in enumerate(names)}, {}, {}
        for job in jobs:
            config = job["config"]
            own = [o["label"].casefold() for o in config["options"]]
            if sorted(own) != sorted(place):
                continue
            order, results = [own.index(n.casefold()) for n in names], {r["index"]: r for r in job["results"] if "probabilities" in r and "label_index" in r and not r.get("error")}
            key = json.dumps([config["model"], config.get("rubric_version"), bool(config.get("examples"))])
            for label in self.studio.run_labels(job["id"])["items"]:
                result = results.get(label["index"])
                if label["example"] or result is None:
                    continue
                chunk = job["chunks"][label["index"]]
                row = {"text": chunk.get("text", ""), "image": chunk.get("image"), "source": chunk.get("source") or job["document_name"], "run": job["id"], "index": label["index"], "probabilities": [result["probabilities"][k] for k in order]}
                if mode == "tags":
                    applied = tagging.applied(result["probabilities"], config["options"], job.get("tag_cutoffs"))
                    row.update(truth={place[t.casefold()] for t in label.get("tags") or [] if t.casefold() in place}, pick={place[own[k]] for k in applied})
                else:
                    if label["label"].casefold() not in place:
                        continue
                    row.update(truth=place[label["label"].casefold()], pick=place[own[result["label_index"]]], certainty=result.get("certainty", max(result["probabilities"])))
                rows.setdefault(key, {}).setdefault(item_key(job["document_id"], chunk.get("start"), chunk.get("end"), chunk.get("image")), row)
            if key in rows:
                info = about.setdefault(key, {"model": config["model"], "name": job.get("model_name") or registry(Path(self.studio.root) / "models").get(config["model"], {}).get("name") or config["model"], "version": config.get("rubric_version"), "examples": bool(config.get("examples")), "runs": set()})
                info["runs"].add(job["id"])
        return rows, about

    def report(self, payload):
        jobs = [j for j in self._jobs() if self._group(j) == payload.get("rubric")]
        if not jobs:
            raise ValueError("That rubric has no saved runs.")
        config = jobs[0]["config"]
        names, mode, labelled = [o["label"] for o in config["options"]], config["mode"], self.studio.labels_for(config)
        rows, about = self._rows(jobs, names, mode)
        versions, helped = {a["version"] for a in about.values()}, {a["examples"] for a in about.values()}
        entries = []
        for key, items in rows.items():
            info, listed = about[key], list(items.values())
            metrics = tag_choice(listed, names) if mode == "tags" else single_choice(listed, names, mode == "ordinal")
            name = info["name"] + (f" · v{info['version']}" if len(versions) > 1 and info["version"] else "") + (" · with examples" if len(helped) > 1 and info["examples"] else "")
            entries.append({"id": key, "name": name, "model": info["model"], "version": info["version"], "examples": info["examples"], "runs": len(info["runs"]), "metrics": metrics,
                            "beats_guessing": None if metrics["items"] < MIN_ITEMS else metrics["low"] > metrics["baseline"], "shared": None})
        if len(entries) > 1:
            common = set.intersection(*(set(rows[e["id"]]) for e in entries))
            for e in entries:
                right = sum(rows[e["id"]][k]["pick"] == rows[e["id"]][k]["truth"] for k in common)
                e["shared"] = {"items": len(common), "right": right, "accuracy": right / len(common) if common else None}
        fair = len(entries) > 1 and entries[0]["shared"]["items"] >= MIN_ITEMS
        entries.sort(key=lambda e: (-(e["shared"]["accuracy"] if fair else e["metrics"]["accuracy"]), -e["metrics"]["items"], e["name"]))
        scored = len(set().union(*(set(r) for r in rows.values()))) if rows else 0
        return {"rubric": payload.get("rubric"), "name": config["name"], "mode": mode, "names": names, "labelled": len(labelled), "scored": scored, "unscored": max(0, len(labelled) - scored),
                "min_items": MIN_ITEMS, "solid_items": SOLID_ITEMS, "verdict": verdict(entries, rows, len(labelled)), "entries": entries}

    def export(self, payload):
        report = self.report(payload)
        head = ["model", "rubric_version", "used_examples", "level", "label", "items_labelled", "times_chosen", "agreement", "likely_low", "likely_high", "same_answer_every_time", "kappa", "precision", "recall", "f1", "confidence_gap"]
        body = []
        for e in report["entries"]:
            m = e["metrics"]
            body.append([e["name"], e["version"], e["examples"], "overall", "", m["items"], "", m["accuracy"], m["low"], m["high"], m["baseline"], m["kappa"], "", "", m["balance"], m["calibration"]["gap"]])
            body += [[e["name"], e["version"], e["examples"], "label", l["label"], l["labelled"], l["chosen"], "", "", "", "", "", l["precision"], l["recall"], l["f1"], ""] for l in m["labels"]]
        return database.to_csv(head, body), "csv"
