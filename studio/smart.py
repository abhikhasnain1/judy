"""Smart labelling: put your attention where it helps most.

Items come up in order of how much a label would teach: the model was unsure, models disagree, or the model rarely
chooses that answer. Items that resemble ones already queued wait their turn, so the queue covers more ground.
"""
from __future__ import annotations

import copy

import numpy as np

from . import tags as tagging

QUEUE = 40
POOL = 3                # how many times the queue's length is considered before spreading it out
SIMILAR = 4
SIMILAR_FLOOR = {"text": .72, "images": .6, "audio": .6}
REPEAT_PENALTY = .25
ITEM_FIELDS = ("image", "audio", "clip_start", "clip_end", "peaks", "timestamp", "pages", "start", "end")


def named(row, job):
    """The labels a run gave one item."""
    config = job["config"]
    if config["mode"] == "tags":
        return {config["options"][i]["label"] for i in tagging.applied(row["probabilities"], config["options"], job.get("tag_cutoffs"))}
    return {config["options"][row["label_index"]]["label"]}


def unsure(row, job):
    """From 0, certain, to 1, completely torn."""
    values, config = row["probabilities"], job["config"]
    if config["mode"] == "tags":
        return max(1 - min(1, abs(p - tagging.cutoff_for(o["label"], job.get("tag_cutoffs"))) * 2) for p, o in zip(values, config["options"]))
    top = sorted(values, reverse=True)
    return 1 - (top[0] - top[1])


def reason_for(row, job, doubt, others, rarity):
    config = job["config"]
    if others:
        return f"Models disagree. {others[0]['model']} chose {others[0]['label']}."
    if doubt >= .5 and config["mode"] != "tags":
        first, second = sorted(range(len(row["probabilities"])), key=lambda i: -row["probabilities"][i])[:2]
        return f"The model was torn between {config['options'][first]['label']} and {config['options'][second]['label']}."
    if doubt >= .5:
        return "The model was unsure about at least one tag."
    if rarity >= .75:
        return "The model rarely chooses this answer."
    return "This item adds variety to your labels."


class SmartLabels:
    def __init__(self, studio):
        self.studio = studio

    def _job(self, id):
        with self.studio.lock:
            job = self.studio.jobs.get(id)
            if job is None:
                raise ValueError("That run no longer exists.")
            if not job["results"]:
                raise ValueError("This run has no results to label yet.")
            return copy.deepcopy(job)

    def runs(self):
        with self.studio.lock:
            jobs = sorted((j for j in self.studio.jobs.values() if j["status"] == "complete" and j["results"]), key=lambda j: -j["created"])
            return [{"id": j["id"], "name": j["config"]["name"], "model": j.get("model_name") or j["config"]["model"], "source": j["document_name"], "items": len(j["results"]), "created": j["created"]} for j in jobs[:60]]

    def _vectors(self, job):
        """Saved meaning vectors for this run's items, if this source has been searched or mapped."""
        store, doc = self.studio.search.vectors, self.studio._document(job["document_id"])
        found = store.saved(doc, job["config"].get("unit", "paragraphs"), job["config"].get("size", 1))
        return found if found is not None and len(found) == len(job["chunks"]) else None

    def _others(self, job):
        with self.studio.lock:
            return [copy.deepcopy(j) for j in self.studio.jobs.values() if j["id"] != job["id"] and j["document_id"] == job["document_id"] and j["status"] == "complete"
                    and j["config"].get("rubric_id") == job["config"].get("rubric_id") and j["config"].get("model") != job["config"].get("model") and len(j["chunks"]) == len(job["chunks"])
                    and [o["label"] for o in j["config"]["options"]] == [o["label"] for o in job["config"]["options"]] and len(j["results"]) == len(job["results"])]

    def progress(self, job):
        rows, labels = {r["index"]: r for r in job["results"]}, self.studio.run_labels(job["id"])["items"]
        fresh = [i for i in labels if i["index"] in rows]
        def yours(i):
            return set(i.get("tags") or []) if job["config"]["mode"] == "tags" else {i["label"]}
        agreed = sum(yours(i) == named(rows[i["index"]], job) for i in fresh)
        counts = {o["label"]: 0 for o in job["config"]["options"]}
        for item in fresh:
            for name in yours(item):
                if name in counts:
                    counts[name] += 1
        return {"labelled": len(fresh), "agreed": agreed, "total": len(job["chunks"]), "counts": counts}

    def queue(self, payload):
        """The next items most worth labelling, best first."""
        job, skipped = self._job(payload.get("run")), set(payload.get("skip") or [])
        done = {i["index"] for i in self.studio.run_labels(job["id"])["items"]} | skipped
        rows = {r["index"]: r for r in job["results"]}
        others = self._others(job)
        shares = {}
        for row in rows.values():
            for name in named(row, job):
                shares[name] = shares.get(name, 0) + 1 / len(rows)
        scored = []
        for index, row in rows.items():
            if index in done:
                continue
            doubt, mine = unsure(row, job), named(row, job)
            differing = [{"model": o.get("model_name") or o["config"]["model"], "label": ", ".join(sorted(named(o["results"][index], o))) or tagging.NO_TAGS} for o in others if named(o["results"][index], o) != mine]
            rarity = 1 - min((shares.get(n, 0) for n in mine), default=0)
            split = len(differing) / len(others) if others else 0
            scored.append((.6 * doubt + .3 * split + .1 * rarity, index, doubt, differing, rarity))
        scored.sort(key=lambda s: (-s[0], s[1]))
        chosen = self._spread(scored, self._vectors(job))
        items = [self._item(job, rows[s[1]], s) for s in chosen]
        info = {k: job["config"][k] for k in ("name", "mode", "options")}
        return {"run": {**info, "id": job["id"], "model": job.get("model_name") or job["config"]["model"], "source": job["document_name"], "learns": job["config"].get("use_examples") is True}, "items": items, "remaining": len(scored), "progress": self.progress(job)}

    @staticmethod
    def _spread(scored, vectors):
        """Prefer strong candidates that do not resemble those already chosen."""
        pool = scored[:QUEUE * POOL]
        if vectors is None or len(pool) <= QUEUE:
            return pool[:QUEUE]
        picked, rest = [pool[0]], pool[1:]
        while rest and len(picked) < QUEUE:
            chosen = vectors[[p[1] for p in picked]]
            values = [s[0] - REPEAT_PENALTY * float((chosen @ vectors[s[1]]).max()) for s in rest]
            picked.append(rest.pop(int(np.argmax(values))))
        return picked

    def _item(self, job, row, entry):
        _, index, doubt, differing, rarity = entry
        chunk, config = job["chunks"][index], job["config"]
        best = sorted(range(len(row["probabilities"])), key=lambda i: -row["probabilities"][i])
        return {"index": index, "text": chunk.get("text", ""), **{f: chunk.get(f) for f in ITEM_FIELDS}, "suggested": sorted(named(row, job)), "probabilities": row["probabilities"],
                "top": [{"label": config["options"][i]["label"], "share": row["probabilities"][i]} for i in best[:3]], "reason": reason_for(row, job, doubt, differing, rarity), "others": differing}

    def similar(self, payload):
        """Unlabelled items that closely resemble this one and got the answer you just gave."""
        job, index, chosen = self._job(payload.get("run")), payload.get("index"), set(payload.get("labels") or [])
        vectors = self._vectors(job)
        if vectors is None or type(index) is not int or not 0 <= index < len(vectors):
            return []
        done = {i["index"] for i in self.studio.run_labels(job["id"])["items"]} | {index}
        rows, kind = {r["index"]: r for r in job["results"]}, self.studio.search.vectors.kind(self.studio._document(job["document_id"]))
        closeness = vectors @ vectors[index]
        out = []
        for other in np.argsort(-closeness).tolist():
            if closeness[other] < SIMILAR_FLOOR[kind] or len(out) >= SIMILAR:
                break
            if other not in done and other in rows and named(rows[other], job) == chosen:
                chunk = job["chunks"][other]
                out.append({"index": other, "text": chunk.get("text", "")[:280], "image": chunk.get("image"), "start": chunk.get("start"), "end": chunk.get("end"), "closeness": round(float(closeness[other]), 3)})
        return out

    def prepare(self, payload):
        """Work out meaning vectors for a run's source, so the queue can spread out and similar items can be found."""
        job = self._job(payload.get("run"))
        doc, config = self.studio._document(job["document_id"]), job["config"]
        store = self.studio.search.vectors
        if not store.ready(store.kind(doc)):
            return None
        unit, size = config.get("unit", "paragraphs"), config.get("size", 1)
        if store.saved(doc, unit, size) is not None:
            return None
        def work(task, event, update):
            update(total=len(job["chunks"]), message="Reading your file")
            store.get(doc, unit, size, task, event, update)
        return self.studio.tasks.start("prepare", work)
