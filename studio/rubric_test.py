"""Rubric testing: try a rubric on a small sample and find where its wording is likely to cause trouble.

Nothing here becomes a saved run. A problem found in a sample is a reason to look closer, and a clean sample is not proof
that a rubric is good, so every conclusion says how much it rests on.
"""
from __future__ import annotations

import json
import time
import uuid
from collections import Counter
from itertools import combinations
from pathlib import Path

from . import tags as tagging
from .catalog import NETWORK_ADAPTERS, installed, registry
from .models import TAG_ADAPTERS
from .safe_files import replace_file
from .scorecard import MIN_ITEMS, SIGNIFICANT, sign_test

SAMPLE_SIZES = (10, 30, 50)
MODELS_MAX = 3
TORN = 0.15             # the top two answers are this close: the model could not separate them
ON_THE_FENCE = 0.1      # a tag's probability is this close to even
OVERLAP_SHARE = 0.1     # share of items torn between one pair of labels before it counts as an overlap
SERIOUS_SHARE = 0.2
RARE = 0.05
DOMINANT = 0.8
UNSURE_SHARE = 0.3
SPLIT = 0.7             # models agreeing less often than this are reading the question differently
TAGS_TOGETHER = 0.8
EXAMPLES = 3
LISTED = 8
TEXT_SHOWN = 400
KEEP_TESTS = 40


# --- reading one model's answers -----------------------------------------------------------------------
def answer_of(row, options, mode):
    """The label names a row received, as a sorted tuple so answers can be compared."""
    if mode == "tags":
        return tuple(sorted(options[i]["label"] for i in tagging.applied(row["probabilities"], options)))
    return (options[row["label_index"]]["label"],)


def answer_text(answer):
    return ", ".join(answer) or tagging.NO_TAGS


def torn_between(row, options, mode):
    """The labels a model could not separate on this item, or None if it was decided."""
    values = row["probabilities"]
    if mode == "tags":
        fence = [options[i]["label"] for i, p in enumerate(values) if abs(p - .5) < ON_THE_FENCE]
        return tuple(fence) or None
    first, second = sorted(range(len(values)), key=lambda i: -values[i])[:2]
    return tuple(sorted((options[first]["label"], options[second]["label"]))) if values[first] - values[second] < TORN else None


def scored(rows):
    return [r for r in rows if "probabilities" in r and not r.get("error")]


def _example(row, detail=None):
    return {"text": str(row.get("text") or "")[:TEXT_SHOWN], "image": row.get("image"), "detail": detail}


def _matches(row, options, mode):
    if mode == "tags":
        return {t.casefold() for t in row.get("human_tags") or []} == {t.casefold() for t in answer_of(row, options, mode)}
    return row["human"].casefold() == answer_of(row, options, mode)[0].casefold()


def summarize(cell, options, mode):
    """How one model got on with one version of the rubric, on the sampled items."""
    every = scored(cell["rows"])
    sample = [r for r in every if not r["check"]]
    total = len(sample)
    counts = Counter(name for r in sample for name in answer_of(r, options, mode))
    unsure = [r for r in sample if torn_between(r, options, mode)]
    labelled = [r for r in every if r.get("human")]
    return {"version": cell["version"], "model": cell["model"], "name": cell["name"], "error": cell.get("error"), "items": total, "failed": len(cell["rows"]) - len(every),
            "decided": 1 - len(unsure) / total if total else None, "certainty": sum(r["certainty"] for r in sample) / total if total and mode != "tags" else None,
            "labelled": len(labelled), "right": sum(_matches(r, options, mode) for r in labelled), "usage": [{"label": o["label"], "count": counts[o["label"]], "share": counts[o["label"]] / total if total else 0} for o in options]}


# --- finding problems ----------------------------------------------------------------------------------
def wording_findings(options):
    """Problems visible in the rubric itself, before any model has read it."""
    out = []
    blank = [o["label"] for o in options if not o.get("description", "").strip()]
    if blank:
        out.append({"severity": "medium", "kind": "no-description", "key": "blank", "title": f"{_listing(blank)} {'has' if len(blank) == 1 else 'have'} no description", "detail": "A short description of when each label applies gives a model much more to go on than the label alone.", "examples": []})
    seen = {}
    for o in options:
        text = " ".join(o.get("description", "").casefold().split())
        if text:
            seen.setdefault(text, []).append(o["label"])
    for same in seen.values():
        if len(same) > 1:
            out.append({"severity": "high", "kind": "same-description", "key": "|".join(same), "title": f"{_listing(same)} have the same description", "detail": "A model can't tell these labels apart if they are described the same way.", "examples": []})
    return out


def _listing(names):
    quoted = [f"“{n}”" for n in names]
    return quoted[0] if len(quoted) == 1 else ", ".join(quoted[:-1]) + " and " + quoted[-1]


def answer_findings(cell, options, mode):
    """Problems visible in how one model answered."""
    sample = [r for r in scored(cell["rows"]) if not r["check"]]
    total, out = len(sample), []
    if total < MIN_ITEMS:
        return out
    counts = Counter(name for r in sample for name in answer_of(r, options, mode))
    unsure = [r for r in sample if torn_between(r, options, mode)]
    if mode == "tags":
        for a, b in combinations([o["label"] for o in options], 2):
            with_a, with_b = {i for i, r in enumerate(sample) if a in answer_of(r, options, mode)}, {i for i, r in enumerate(sample) if b in answer_of(r, options, mode)}
            either = with_a | with_b
            if len(either) >= 3 and len(with_a & with_b) / len(either) >= TAGS_TOGETHER:
                out.append({"severity": "high", "kind": "overlap", "key": f"{a}|{b}", "title": f"“{a}” and “{b}” almost always appear together", "detail": f"They were both applied on {len(with_a & with_b)} of the {len(either)} items that had either one. They may be measuring the same thing.", "examples": [_example(sample[i]) for i in sorted(with_a & with_b)[:EXAMPLES]]})
    else:
        pairs = Counter(torn_between(r, options, mode) for r in unsure)
        for pair, count in pairs.most_common():
            if count >= max(2, total * OVERLAP_SHARE):
                rows = [r for r in unsure if torn_between(r, options, mode) == pair][:EXAMPLES]
                out.append({"severity": "high" if count / total >= SERIOUS_SHARE else "medium", "kind": "overlap", "key": "|".join(pair), "title": f"“{pair[0]}” and “{pair[1]}” overlap", "detail": f"The model could not separate them on {count} of {total} items. Say more clearly where one ends and the other begins.", "examples": [_example(r) for r in rows]})
    for option in options:
        name, share = option["label"], counts[option["label"]] / total
        if not counts[name]:
            out.append({"severity": "medium", "kind": "unused", "key": name, "title": f"“{name}” was never chosen", "detail": f"None of the {total} items received it. This sample may not contain it, or its description may need work.", "examples": []})
        elif share < RARE and total >= 20:
            out.append({"severity": "low", "kind": "rare", "key": name, "title": f"“{name}” was rarely chosen", "detail": f"Only {counts[name]} of {total} items received it.", "examples": []})
        elif share >= DOMINANT:
            out.append({"severity": "medium", "kind": "dominant", "key": name, "title": f"“{name}” was given to almost everything", "detail": f"{counts[name]} of {total} items received it, so this rubric may not separate your items well.", "examples": []})
    if len(unsure) / total >= UNSURE_SHARE:
        out.append({"severity": "high", "kind": "unsure", "key": "all", "title": "The model was unsure on many items", "detail": f"It could not settle on one answer for {len(unsure)} of {total} items. The question may be too broad or may not suit this material.", "examples": [_example(r) for r in unsure[:EXAMPLES]]})
    return out


def merge_findings(found):
    """One entry per problem, naming every model that ran into it."""
    merged = {}
    for name, items in found:
        for item in items:
            entry = merged.setdefault((item["kind"], item["key"]), {**item, "models": []})
            if name and name not in entry["models"]:
                entry["models"].append(name)
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(merged.values(), key=lambda f: (order[f["severity"]], f["title"]))


def model_split(cells, options, mode):
    """Where models answered the same items differently."""
    usable = [c for c in cells if scored(c["rows"])]
    if len(usable) < 2:
        return None
    rows = [{r["key"]: r for r in scored(c["rows"]) if not r["check"]} for c in usable]
    shared = sorted(set.intersection(*(set(r) for r in rows)))
    differ = [k for k in shared if len({answer_of(r[k], options, mode) for r in rows}) > 1]
    pairs = []
    for (a, one), (b, two) in combinations(zip(usable, rows), 2):
        same = sum(answer_of(one[k], options, mode) == answer_of(two[k], options, mode) for k in shared)
        pairs.append({"a": a["name"], "b": b["name"], "agreement": same / len(shared) if shared else None})
    items = [{**_example(rows[0][k]), "answers": [{"model": c["name"], "answer": answer_text(answer_of(r[k], options, mode))} for c, r in zip(usable, rows)]} for k in differ[:LISTED]]
    return {"items": len(shared), "differ": len(differ), "agreement": 1 - len(differ) / len(shared) if shared else None, "pairs": pairs, "examples": items}


def split_finding(split):
    if not split or split["items"] < MIN_ITEMS or split["agreement"] >= SPLIT:
        return []
    return [{"severity": "high", "kind": "models-disagree", "key": "all", "title": "Models read this rubric differently", "detail": f"They gave different answers on {split['differ']} of {split['items']} items, which often means the question can be taken more than one way.", "examples": [], "models": []}]


def compare_versions(old, new, old_options, new_options, mode):
    """Whether a rewrite helped for one model. Your labels decide if there are enough of them."""
    before, after = {r["key"]: r for r in scored(old["rows"])}, {r["key"]: r for r in scored(new["rows"])}
    shared = [k for k in before if k in after]
    sampled = [k for k in shared if not before[k]["check"] and not after[k]["check"]]
    named = lambda rows, k, options: tuple(n.casefold() for n in answer_of(rows[k], options, mode))
    changed = [k for k in sampled if named(before, k, old_options) != named(after, k, new_options)]
    labelled = [k for k in shared if before[k].get("human") and after[k].get("human")]
    gained = sum(_matches(after[k], new_options, mode) and not _matches(before[k], old_options, mode) for k in labelled)
    lost = sum(_matches(before[k], old_options, mode) and not _matches(after[k], new_options, mode) for k in labelled)
    clearer = sum(bool(torn_between(before[k], old_options, mode)) and not torn_between(after[k], new_options, mode) for k in sampled)
    murkier = sum(not torn_between(before[k], old_options, mode) and bool(torn_between(after[k], new_options, mode)) for k in sampled)
    out = {"model": new["name"], "old": old["version"], "new": new["version"], "items": len(sampled), "changed": len(changed), "labelled": len(labelled), "gained": gained, "lost": lost, "clearer": clearer, "murkier": murkier,
           "examples": [{**_example(after[k]), "answers": [{"model": f"Version {old['version']}", "answer": answer_text(answer_of(before[k], old_options, mode))}, {"model": f"Version {new['version']}", "answer": answer_text(answer_of(after[k], new_options, mode))}]} for k in changed[:LISTED]]}
    if len(labelled) >= MIN_ITEMS and sign_test(gained, lost) < SIGNIFICANT:
        better = gained > lost
        out.update(kind="better" if better else "worse", text=f"Version {new['version']} is {'more' if better else 'less'} accurate. Against your {len(labelled)} labels, it fixed {gained} answers and broke {lost}.")
    elif len(labelled) >= MIN_ITEMS:
        out.update(kind="tie", text=f"Against your {len(labelled)} labels, version {new['version']} fixed {gained} answers and broke {lost}, which is too close to call.")
    elif sign_test(clearer, murkier) < SIGNIFICANT:
        better = clearer > murkier
        out.update(kind="clearer" if better else "murkier", text=f"Version {new['version']} left the model {'more' if better else 'less'} decided, but decided doesn't mean correct. Label at least {MIN_ITEMS} of these items to measure accuracy.")
    else:
        out.update(kind="same", text=f"The two versions are about as clear as each other. Label at least {MIN_ITEMS} of these items to measure accuracy.")
    return out


def same_kind(item, modality):
    """Labelled items from other files only count if they are the same kind of material as the file being tested."""
    chunk = item["chunk"]
    kind = "audio" if chunk.get("audio") else "images" if chunk.get("image") else "text"
    return kind == {"video": "images"}.get(modality, modality)


def build_report(test):
    """Everything the screen shows, worked out from the saved answers."""
    mode, versions = test["mode"], {v["version"]: v for v in test["versions"]}
    newest = max(versions)
    options = versions[newest]["options"]
    cells = [c for c in test["cells"] if c["version"] == newest]
    summaries = [summarize(c, versions[c["version"]]["options"], mode) for c in test["cells"]]
    split = model_split(cells, options, mode)
    findings = merge_findings([(None, wording_findings(options))] + [(c["name"], answer_findings(c, options, mode)) for c in cells] + [(None, split_finding(split))])
    comparisons = []
    if len(versions) > 1:
        older = min(versions)
        for cell in cells:
            before = next((c for c in test["cells"] if c["version"] == older and c["model"] == cell["model"]), None)
            if before and scored(before["rows"]) and scored(cell["rows"]):
                comparisons.append(compare_versions(before, cell, versions[older]["options"], options, mode))
    items = max((s["items"] for s in summaries if s["version"] == newest), default=0)
    high, medium = sum(f["severity"] == "high" for f in findings), sum(f["severity"] == "medium" for f in findings)
    if test["status"] != "complete":
        verdict = {"kind": "stopped", "text": test.get("message") or "This test stopped before it finished, so these results are incomplete."}
    elif items < MIN_ITEMS:
        verdict = {"kind": "small", "text": f"Only {items} {'item' if items == 1 else 'items'} could be tested, which is too few to judge this rubric."}
    elif high:
        verdict = {"kind": "fix", "text": f"{high} {'problem' if high == 1 else 'problems'} to fix before a long run."}
    elif medium:
        verdict = {"kind": "review", "text": f"{medium} {'thing' if medium == 1 else 'things'} worth a look before a long run."}
    else:
        verdict = {"kind": "clear", "text": f"No problems showed up on these {items} items. A sample this size can miss problems with rarer items."}
    return {**{k: test[k] for k in ("id", "created", "rubric", "name", "source", "mode", "status", "message")}, "tested": newest, "versions": sorted(versions), "verdict": verdict, "summaries": summaries, "findings": findings, "split": split, "comparisons": comparisons}


# --- running a test ------------------------------------------------------------------------------------
class RubricTests:
    def __init__(self, studio):
        self.studio, self.root = studio, Path(studio.root) / "rubric-tests"
        self.root.mkdir(parents=True, exist_ok=True)

    def _write(self, test):
        tmp = self.root / (test["id"] + ".tmp")
        tmp.write_text(json.dumps(test, ensure_ascii=False), encoding="utf-8")
        replace_file(tmp, self.root / (test["id"] + ".json"))
        for old in sorted(self.root.glob("*.json"), key=lambda p: p.stat().st_mtime)[:-KEEP_TESTS]:
            old.unlink(missing_ok=True)

    def _read(self, id):
        path = self.root / f"{id}.json"
        if not isinstance(id, str) or not id.isalnum() or not path.exists():
            raise ValueError("That test no longer exists.")
        return json.loads(path.read_text(encoding="utf-8"))

    def listing(self):
        out = []
        for path in self.root.glob("*.json"):
            try:
                test = json.loads(path.read_text(encoding="utf-8"))
            except ValueError:
                continue
            out.append({"id": test["id"], "created": test["created"], "name": test["name"], "source": test["source"], "status": test["status"], "versions": [v["version"] for v in test["versions"]], "verdict": build_report(test)["verdict"]["kind"]})
        return sorted(out, key=lambda t: -t["created"])

    def get(self, id):
        return build_report(self._read(id))

    def _models(self, keys, modality, mode):
        known = registry(self.studio.root / "models")
        if not isinstance(keys, list) or not 1 <= len(set(map(str, keys))) == len(keys) <= MODELS_MAX:
            raise ValueError(f"Choose 1 to {MODELS_MAX} different models.")
        for key in keys:
            info = known.get(key)
            if not info:
                raise ValueError("Choose models from your library.")
            if info["adapter"] in NETWORK_ADAPTERS:
                raise ValueError(f"{info['name']} sends items to another service. Rubric tests use models on this computer.")
            if not installed(info):
                raise ValueError(f"Download {info['name']} first.")
            if modality not in info["modalities"]:
                raise ValueError(f"{info['name']} can't judge this kind of file.")
            if mode == "tags" and info["adapter"] not in TAG_ADAPTERS:
                raise ValueError(f"{info['name']} can't judge each tag on its own.")
        return [{"key": key, "name": known[key]["name"]} for key in keys]

    def start(self, payload):
        from .core import validate_config
        studio = self.studio
        rubric = studio.rubrics.get(payload.get("rubric"))
        if rubric is None:
            raise ValueError("That rubric is no longer in the library.")
        numbers = payload.get("versions")
        if not isinstance(numbers, list) or not 1 <= len(numbers) <= 2 or len(set(numbers)) != len(numbers):
            raise ValueError("Choose one version to test, and at most one to compare it with.")
        versions = [next((v for v in rubric["versions"] if v["version"] == n), None) for n in sorted(numbers)]
        if not all(versions):
            raise ValueError("That version of the rubric no longer exists.")
        if len({v["mode"] for v in versions}) > 1:
            raise ValueError("Only versions with the same answer type can be compared.")
        count = payload.get("count", 30)
        if count not in SAMPLE_SIZES:
            raise ValueError("Choose a sample of 10, 30 or 50 items.")
        source = payload.get("source") or {}
        doc = studio.use_files(source.get("ids"), source.get("name"))
        modality, mode = doc.get("modality", "text"), versions[0]["mode"]
        models = self._models(payload.get("models"), modality, mode)
        chunks = studio.search.vectors.chunks(doc, "paragraphs", 1)
        if not chunks:
            raise ValueError("This file has nothing to test on.")
        unit = "records" if doc.get("structured") else "paragraphs"
        plan = []
        for version in versions:
            for model in models:
                config = validate_config({"model": model["key"], "device": "auto", "name": rubric["name"], "mode": mode, "instructions": version["instructions"], "options": [dict(o) for o in version["options"]], "unit": unit, "size": 1, "context": 0, "rubric_id": rubric["id"]})
                config["examples"] = []
                _, _, items = studio._trial_items(config, doc, chunks, min(count, len(chunks)), 0)
                plan.append({"version": version["version"], "model": model, "config": config, "items": [i for i in items if not i.get("check") or same_kind(i, modality)]})
        test = {"id": uuid.uuid4().hex, "created": time.time(), "rubric": rubric["id"], "name": rubric["name"], "source": doc["name"], "mode": mode, "status": "running", "message": "", "cells": [],
                "versions": [{"version": v["version"], "instructions": v["instructions"], "options": [dict(o) for o in v["options"]]} for v in versions]}
        task = studio.tasks.start("rubric_test", lambda task, event, update: self._work(test, plan, doc, event, update))
        return {**task, "test": test["id"]}

    def _work(self, test, plan, doc, event, update):
        from .core import item_key
        from .worker import WorkerStopped
        studio, docs, finished = self.studio, {doc["id"]: doc}, 0
        total = sum(len(p["items"]) for p in plan)
        update(total=total, done=0, message="Loading the model", test=test["id"])
        try:
            for n, step in enumerate(plan, 1):
                if event.is_set():
                    break
                model, config = step["model"], step["config"]
                cell = {"version": step["version"], "model": model["key"], "name": model["name"], "rows": []}
                test["cells"].append(cell)
                label = f"{model['name']}, version {step['version']}"
                try:
                    update(message=f"Loading {label}")
                    studio._load_for(config)
                    work, rows = studio._trial_rows(step["items"], config, doc, docs)
                    start = finished
                    def on_batch(batch, per_item):
                        update(done=start + batch[-1] + 1, message=f"Testing {label} ({n} of {len(plan)})")
                    complete = studio._score_rows(work, rows, config, event, on_batch)
                except WorkerStopped as exc:
                    if exc.interrupted:
                        break
                    cell["error"] = str(exc)
                    rows, complete = [], True
                except Exception as exc:        # one model failing never stops the others
                    cell["error"] = str(exc)
                    rows, complete = [], True
                for item, row in zip(step["items"], rows):
                    chunk = item["chunk"]
                    key = item["label"]["item"] if item.get("check") else item_key(doc["id"], chunk.get("start"), chunk.get("end"), chunk.get("image"))
                    cell["rows"].append({"key": key, "check": row["check"], "text": chunk.get("text", ""), "image": chunk.get("image"), "human": row.get("human"), "human_tags": row.get("human_tags"),
                                         **{k: row[k] for k in ("label_index", "probabilities", "certainty", "error") if k in row}})
                finished += len(step["items"])
                if not complete:
                    break
            stopped = event.is_set() or finished < total
            test.update(status="stopped" if stopped else "complete", message="Stopped before every model finished." if stopped else "")
        except Exception as exc:
            test.update(status="stopped", message=str(exc))
            raise
        finally:
            self._write(test)
        return test["id"]
