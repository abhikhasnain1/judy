"""Claim checking: find the passages in your files that bear on a claim, then have a model read each one.

A verdict says what your files say about a claim. It says nothing about whether the claim is true in the world.
"""
from __future__ import annotations

import copy
import csv
import io
import json
import time
import uuid
from pathlib import Path

from .catalog import installed, public, registry
from .search import rank

CLAIMS_MAX = 20
CLAIM_TEXT = 500
PASSAGE_SIZE = 3            # paragraphs read together, so evidence is not cut off mid-thought
EVIDENCE = 8                # passages read for each claim
SHOWN_TEXT = 900
SURE = 0.6                  # how confident the model must be before a passage counts as evidence
KEEP = 50
OPTIONS = [{"label": "Supports", "description": "TARGET states or directly implies that the claim is true."},
           {"label": "Contradicts", "description": "TARGET states or directly implies that the claim is false."},
           {"label": "Unrelated", "description": "TARGET does not say whether the claim is true or false."}]


def claim_config(claim, base):
    return {**base, "name": "Claim check", "mode": "categories", "options": copy.deepcopy(OPTIONS), "examples": [],
            "instructions": f"CLAIM: {claim}\n\nCompare TARGET with the claim. Judge only what TARGET states or directly implies. Do not use outside knowledge."}


def verdict(evidence):
    """What the passages add up to. Both sides are reported when the files disagree with themselves."""
    support = max((e["support"] for e in evidence), default=0.0)
    against = max((e["contradict"] for e in evidence), default=0.0)
    found = "conflicting" if support >= SURE and against >= SURE else "supported" if support >= SURE else "contradicted" if against >= SURE else "not_found"
    return {"verdict": found, "support": support, "contradict": against}


def clean_claims(value):
    claims = [" ".join(str(c).split()) for c in value] if isinstance(value, list) else []
    claims = list(dict.fromkeys(c for c in claims if c))
    if not claims:
        raise ValueError("Enter at least one claim to check.")
    if len(claims) > CLAIMS_MAX:
        raise ValueError(f"Check up to {CLAIMS_MAX} claims at a time.")
    if any(len(c) > CLAIM_TEXT for c in claims):
        raise ValueError(f"Keep each claim under {CLAIM_TEXT} characters.")
    return claims


class ClaimChecks:
    def __init__(self, studio):
        self.studio = studio
        self.path = Path(studio.root) / "claim_checks.json"
        self.items = json.loads(self.path.read_text(encoding="utf-8"))["items"] if self.path.exists() else []

    def _keep(self, check):
        self.items = [c for c in self.items if c["id"] != check["id"]] + [check]
        self.items = self.items[-KEEP:]
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"version": 1, "items": self.items}, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def start(self, payload):
        studio, claims = self.studio, clean_claims(payload.get("claims"))
        sources = payload.get("sources")
        if not isinstance(sources, list) or not sources:
            raise ValueError("Choose at least one file to check against.")
        info = registry(studio.root / "models").get(payload.get("model"))
        if not info or "text" not in info["modalities"]:
            raise ValueError("Choose a model that can read text.")
        if not installed(info):
            raise ValueError(f"Download {info['name']} in Models first.")
        host = public(info).get("network")
        if host and host not in (payload.get("allow_hosts") if isinstance(payload.get("allow_hosts"), list) else []):
            raise ValueError(f"Confirm sending passages to {host} before checking.")
        docs = [studio.use_files(s.get("ids"), s.get("name")) for s in sources]
        if any(d.get("modality", "text") != "text" for d in docs):
            raise ValueError("Claims can only be checked against text files.")
        base = {"model": info["key"], "device": "auto", "provider": payload.get("provider") or {}}
        check = {"id": uuid.uuid4().hex, "created": time.time(), "model_name": info["name"], "sources": [d["name"] for d in docs], "status": "running", "claims": []}
        return studio.tasks.start("claims", lambda task, event, update: self._work(claims, docs, base, check, task, event, update))

    def _work(self, claims, docs, base, check, task, event, update):
        studio, vectors = self.studio, self.studio.search.vectors
        update(total=sum(len(vectors.chunks(d, "paragraphs", PASSAGE_SIZE)) for d in docs), message="Reading your files")
        library = []
        for doc in docs:
            found, chunks = vectors.get(doc, "paragraphs", PASSAGE_SIZE, task, event, update)
            if found is None:
                return None
            if len(chunks):
                library.append((doc, found, chunks))
        if not library:
            raise ValueError("These files have no text to check against.")
        update(message="Finding passages")
        queries = studio.models.embed("text", claims, query=True)
        update(done=0, total=len(claims) * EVIDENCE, message="Loading the model")
        studio._load_for(base)
        limit = studio._limit(base)
        for n, (claim, query) in enumerate(zip(claims, queries), 1):
            if event.is_set():
                break
            update(message=f"Checking claim {n} of {len(claims)}")
            candidates = []
            for doc, found, chunks in library:
                candidates += [(score, doc, chunks[i], i) for i, score, _ in rank(found, query, [c["text"] for c in chunks], claim)[:EVIDENCE]]
            candidates = sorted(candidates, key=lambda c: -c[0])[:EVIDENCE]
            config = claim_config(claim, base)
            items = [{"text": c[2]["text"], "context": "", "image": None} for c in candidates]
            usable = [k for k, count in enumerate(studio.models.count(items, config)) if count <= limit]
            evidence = []
            for start in range(0, len(usable), max(1, studio.models.batch_size())):
                if event.is_set():
                    break
                batch = usable[start:start + max(1, studio.models.batch_size())]
                for k, answer in zip(batch, studio.models.score([items[k] for k in batch], config)):
                    if answer.get("error"):
                        continue
                    score, doc, chunk, index = candidates[k]
                    p = answer["probabilities"]
                    evidence.append({"document_id": doc["id"], "document_name": doc["name"], "index": index, "pages": chunk.get("pages") or [], "text": chunk["text"][:SHOWN_TEXT], "similarity": round(score, 4),
                                     "stance": OPTIONS[answer["label_index"]]["label"], "support": p[0], "contradict": p[1], "unrelated": p[2]})
                update(done=task["done"] + len(batch))
            if event.is_set():
                break
            evidence.sort(key=lambda e: -max(e["support"], e["contradict"]))
            check["claims"].append({"claim": claim, **verdict(evidence), "evidence": evidence})
            update(partial=copy.deepcopy(check))
        check["status"] = "stopped" if event.is_set() else "complete"
        self._keep(check)
        update(partial=copy.deepcopy(check))
        return check

    def listing(self):
        return [{"id": c["id"], "created": c["created"], "model_name": c["model_name"], "sources": c["sources"], "status": c["status"], "claims": len(c["claims"]),
                 "verdicts": [x["verdict"] for x in c["claims"]]} for c in reversed(self.items)]

    def get(self, id):
        found = next((c for c in self.items if c["id"] == id), None)
        if found is None:
            raise ValueError("That check no longer exists.")
        return copy.deepcopy(found)

    def export(self, payload):
        check = self.get(payload.get("id"))
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["claim", "verdict", "strongest_support", "strongest_contradiction", "passage_stance", "passage_support", "passage_contradiction", "source", "pages", "passage"])
        safe = lambda s: "'" + s if isinstance(s, str) and s.lstrip().startswith(("=", "+", "-", "@")) else s
        for claim in check["claims"]:
            for e in claim["evidence"] or [None]:
                writer.writerow([safe(claim["claim"]), claim["verdict"], round(claim["support"], 4), round(claim["contradict"], 4)] +
                                ([e["stance"], round(e["support"], 4), round(e["contradict"], 4), safe(e["document_name"]), ",".join(map(str, e["pages"])), safe(e["text"])] if e else [""] * 6))
        return ("﻿" + out.getvalue()).encode("utf-8"), "csv"
