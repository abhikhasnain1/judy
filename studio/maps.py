"""The similarity map: every item placed so that items with similar meaning sit close together, in named groups."""
from __future__ import annotations

import numpy as np

from . import tags as tagging
from .search import keep_as_file

MAX_POINTS = 4000
MAX_GROUPS = 8
PREVIEW = 180
RUNS_SHOWN = 10
SEED = 7
PLAIN_WORDS = {"said", "say", "says", "saying", "asked", "asks", "ask", "told", "tells", "tell", "don", "didn", "doesn", "isn", "wasn", "won", "just", "like", "got", "get", "gets", "going", "know", "knew", "looked", "look", "looks"}


def sample(total, limit=MAX_POINTS):
    """Which items to draw. Very large sources are thinned evenly from start to end."""
    return list(range(total)) if total <= limit else [int(i) for i in np.linspace(0, total - 1, limit)]


def project(vectors):
    """Two coordinates per item, scaled from 0 to 1. Distances matter here, the directions mean nothing."""
    n = len(vectors)
    if n < 3:
        return np.array([[i / max(1, n - 1), .5] for i in range(n)], np.float32)
    from sklearn.decomposition import PCA
    reduced = PCA(n_components=min(50, n - 1, vectors.shape[1]), random_state=SEED).fit_transform(vectors)
    if n < 8 or reduced.shape[1] < 2:
        flat = reduced[:, :2] if reduced.shape[1] >= 2 else np.column_stack([reduced[:, 0], np.zeros(n)])
    else:
        from sklearn.manifold import TSNE
        flat = TSNE(n_components=2, perplexity=min(30, max(2, (n - 1) / 3)), init="pca", learning_rate="auto", random_state=SEED).fit_transform(reduced)
    low, span = flat.min(0), np.ptp(flat, axis=0)
    return ((flat - low) / np.where(span > 0, span, 1)).astype(np.float32)


def group(vectors):
    """Sort items into a handful of groups by meaning. Returns a group number for each item."""
    n = len(vectors)
    size = min(MAX_GROUPS, max(2, round((n / 2) ** .5)))
    if n < 4 or len(np.unique(vectors.round(5), axis=0)) < size:
        return np.zeros(n, int)
    from sklearn.cluster import KMeans
    return KMeans(n_clusters=size, n_init=4, random_state=SEED).fit_predict(vectors)


def group_names(texts, groups):
    """The words that set each group apart: common among its own items and rarer elsewhere.

    Counting items rather than pooled text keeps one unusual word in one item from naming a whole group."""
    numbers = sorted(set(int(g) for g in groups))
    try:
        from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, CountVectorizer
        model = CountVectorizer(stop_words=sorted(ENGLISH_STOP_WORDS | PLAIN_WORDS), token_pattern=r"(?u)\b[^\W\d_]{3,}\b", max_features=8000, binary=True)
        present, words = model.fit_transform(texts), model.get_feature_names_out()
    except ValueError:      # no usable words, such as a source of only numbers
        return {number: f"Group {k}" for k, number in enumerate(numbers, 1)}
    groups, total = np.asarray(groups), np.asarray(present.sum(0)).ravel()
    names = {}
    for k, number in enumerate(numbers, 1):
        mine = groups == number
        inside = np.asarray(present[mine].sum(0)).ravel()
        share_in, share_out = inside / max(1, mine.sum()), (total - inside) / max(1, (~mine).sum())
        score = share_in * np.log((share_in + .01) / (share_out + .01))
        score[(inside < 2) | (share_in <= share_out)] = 0
        names[number] = ", ".join(words[i] for i in score.argsort()[::-1][:3] if score[i] > 0) or f"Group {k}"
    return names


class SimilarityMaps:
    def __init__(self, studio):
        self.studio, self.last = studio, None

    def start(self, payload):
        source, unit, size = payload.get("source") or {}, payload.get("unit", "paragraphs"), payload.get("size", 1)
        if unit not in ("sentences", "paragraphs", "words", "pages", "estimated_pages") or type(size) is not int or not 1 <= size <= 10000:
            raise ValueError("Choose how to divide text.")
        doc = self.studio.use_files(source.get("ids"), source.get("name"))
        return self.studio.tasks.start("map", lambda task, event, update: self._work(doc, unit, size, task, event, update))

    def _work(self, doc, unit, size, task, event, update):
        vectors = self.studio.search.vectors
        update(total=len(vectors.chunks(doc, unit, size)), message="Reading your file")
        found, chunks = vectors.get(doc, unit, size, task, event, update)
        if found is None:
            return None
        if len(chunks) < 2:
            raise ValueError("A map needs at least 2 items.")
        update(message="Arranging similar items together")
        chosen = sample(len(chunks))
        picked = found[chosen]
        spots, groups = project(picked), group(picked)
        kind = vectors.kind(doc)
        texts = [chunks[i].get("text", "") for i in chosen]
        names = group_names(texts, groups) if kind == "text" else {int(g): f"Group {k}" for k, g in enumerate(sorted(set(int(g) for g in groups)), 1)}
        centers = {int(g): picked[groups == g].mean(0) for g in set(groups)}
        listing = [{"id": g, "name": names[g], "count": int((groups == g).sum()), "items": [chosen[i] for i in np.argsort(-(picked @ centers[g]) + (groups != g) * 9)[:3].tolist()]} for g in sorted(centers, key=lambda g: -int((groups == g).sum()))]
        self.last = {"document_id": doc["id"], "unit": unit, "size": size, "kind": kind}
        points = [{"x": round(float(spots[k][0]), 4), "y": round(float(spots[k][1]), 4), "g": int(groups[k]), "i": i, "t": texts[k][:PREVIEW], **{f: chunks[i][f] for f in ("image", "audio", "clip_start", "clip_end", "peaks", "timestamp") if chunks[i].get(f) is not None}} for k, i in enumerate(chosen)]
        return {"document_id": doc["id"], "name": doc["name"], "kind": kind, "total": len(chunks), "shown": len(chosen), "points": points, "groups": listing, "runs": self._runs(doc, chunks, chosen)}

    def _runs(self, doc, chunks, chosen):
        """Saved runs on this source, so the map can be colored by what a model decided."""
        with self.studio.lock:
            jobs = [j for j in self.studio.jobs.values() if j["document_id"] == doc["id"] and j["status"] == "complete" and len(j["results"]) == len(chunks)]
            jobs = sorted(jobs, key=lambda j: -j["created"])[:RUNS_SHOWN]
            out = []
            for job in jobs:
                c = job["config"]
                def value(row):
                    if c["mode"] != "tags":
                        return row["label_index"]
                    on = tagging.applied(row["probabilities"], c["options"], job.get("tag_cutoffs"))
                    return max(on, key=lambda i: row["probabilities"][i]) if on else -1
                out.append({"id": job["id"], "name": c["name"], "model": job.get("model_name") or c["model"], "mode": c["mode"], "options": c["options"], "values": [value(job["results"][i]) for i in chosen]})
            return out

    def keep(self, payload):
        """Keep some of the map's items as a new file."""
        place, indices = self.last, payload.get("indices")
        if not place or place["document_id"] != payload.get("document_id"):
            raise ValueError("Build the map again first.")
        if not isinstance(indices, list) or not indices or any(type(i) is not int for i in indices):
            raise ValueError("Choose some items to keep.")
        doc = self.studio._document(place["document_id"])
        chunks = self.studio.search.vectors.chunks(doc, place["unit"], place["size"])
        if any(not 0 <= i < len(chunks) for i in indices):
            raise ValueError("Those items are not in this file.")
        return keep_as_file(self.studio, [(doc, chunks[i], i) for i in indices], place["kind"], " ".join(str(payload.get("name") or f"From map: {doc['name']}").split())[:120])
