"""The rubric library: saved rubrics with a version history, tied to the runs and labels that used them.

A rubric has two kinds of content:
  sent to the model   answer type, question and labels with descriptions. Changing any of these makes a new version.
  Judy's own metadata name, notes, tags and display colors. Editing these never changes a version.
Versions are append-only, so a run can always be traced to the exact wording it was judged with.
"""
from __future__ import annotations

import hashlib
import json
import threading
import time
import uuid
from pathlib import Path

NOTES_MAX, TAGS_MAX, TAG_MAX = 4000, 12, 40


def rubric_key(config):
    """Answer type and label names. Labels you assign only apply while these stay the same."""
    return json.dumps([config["mode"], [o["label"].casefold() for o in config["options"]]])


def validate_content(c):
    """Check the model-facing part of a rubric, cleaning label text in place."""
    if c.get("mode") not in ("ordinal", "categories", "tags"):
        raise ValueError("Select ranked levels, categories or tags.")
    if not isinstance(c.get("options"), list) or not 2 <= len(c["options"]) <= 20:
        raise ValueError("Use between 2 and 20 options.")
    names = []
    for o in c["options"]:
        if not isinstance(o, dict):
            raise ValueError("Each option needs a label and description.")
        o["label"] = str(o.get("label", "")).strip()
        o["description"] = str(o.get("description", "")).strip()
        if not o["label"] or len(o["label"]) > 80 or len(o["description"]) > 1000:
            raise ValueError("Each option needs a label (up to 80 characters) and a description up to 1,000 characters.")
        names.append(o["label"].casefold())
    if len(set(names)) != len(names):
        raise ValueError("Option labels must be unique.")
    if not str(c.get("instructions", "")).strip() or len(c["instructions"]) > 8000:
        raise ValueError("Describe what to track, in up to 8,000 characters.")


def content_of(config):
    options = []
    for o in config["options"]:
        option = {"label": o["label"], "description": o.get("description", "")}
        if type(o.get("colorIndex")) is int:
            option["colorIndex"] = o["colorIndex"]
        options.append(option)
    return {"mode": config["mode"], "instructions": config["instructions"], "options": options}


def fingerprint(config):
    """Identifies exactly what the model is asked. Display colors do not count."""
    words = [config["mode"], config["instructions"], [[o["label"], o.get("description", "")] for o in config["options"]]]
    return hashlib.sha256(json.dumps(words, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()[:16]


def _metadata(payload):
    name = str(payload.get("name", "")).strip()
    if not name or len(name) > 120:
        raise ValueError("Give the rubric a name up to 120 characters.")
    notes = str(payload.get("notes") or "")
    if len(notes) > NOTES_MAX:
        raise ValueError(f"Keep notes under {NOTES_MAX:,} characters.")
    tags = payload.get("tags") or []
    if not isinstance(tags, list):
        raise ValueError("Tags must be a list.")
    cleaned = list(dict.fromkeys(t for t in (str(tag).strip()[:TAG_MAX] for tag in tags) if t))[:TAGS_MAX]
    return {"name": name, "notes": notes, "tags": cleaned}


class RubricLibrary:
    def __init__(self, root):
        self.path = Path(root) / "rubrics.json"
        self.lock = threading.RLock()
        self.fresh = not self.path.exists()
        self.items = [] if self.fresh else json.loads(self.path.read_text(encoding="utf-8"))["items"]

    def save_file(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"version": 1, "items": self.items}, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self.path)
        self.fresh = False

    def get(self, id):
        return next((r for r in self.items if r["id"] == id), None)

    def _version(self, rubric, print_):
        return next((v for v in reversed(rubric["versions"]) if v["fingerprint"] == print_), None)

    def _append(self, rubric, config, note="", created=None):
        version = {"version": rubric["versions"][-1]["version"] + 1 if rubric["versions"] else 1, "created": created or time.time(),
                   "note": str(note or "")[:200], "fingerprint": fingerprint(config), **content_of(config)}
        rubric["versions"].append(version)
        rubric["updated"] = version["created"]
        return version

    def _new(self, meta, config, note="", created=None):
        moment = created or time.time()
        rubric = {"id": uuid.uuid4().hex, **meta, "created": moment, "updated": moment, "archived": False, "versions": []}
        self._append(rubric, config, note, moment)
        self.items.append(rubric)
        return rubric

    def save(self, payload):
        """Create a rubric, or update one. A new version is added only if what the model is asked has changed."""
        validate_content(payload)
        meta = _metadata(payload)
        with self.lock:
            rubric = self.get(payload.get("id")) if payload.get("id") else None
            if rubric is None:
                rubric = self._new(meta, payload, payload.get("note"))
            else:
                rubric.update(meta, archived=False, updated=time.time())
                head = rubric["versions"][-1]
                if head["fingerprint"] != fingerprint(payload):
                    self._append(rubric, payload, payload.get("note"))
                else:
                    head["options"] = content_of(payload)["options"]     # display colors only
            self.save_file()
            return rubric

    def duplicate(self, id):
        with self.lock:
            source = self.get(id)
            if source is None:
                raise ValueError("That rubric no longer exists.")
            head = source["versions"][-1]
            meta = {"name": source["name"][:113] + " (copy)", "notes": source.get("notes", ""), "tags": list(source.get("tags", []))}
            rubric = self._new(meta, head, f"Copied from {source['name']} v{head['version']}")
            self.save_file()
            return rubric

    def remove(self, id):
        """Hide a rubric from the library. It stays on file because saved runs refer to it."""
        with self.lock:
            rubric = self.get(id)
            if rubric is None:
                raise ValueError("That rubric no longer exists.")
            rubric["archived"] = True
            self.save_file()
            return True

    def find(self, config):
        """The saved rubric this config belongs to, without changing anything: (rubric, version or None), or None."""
        print_ = fingerprint(config)
        with self.lock:
            rubric = self.get(config.get("rubric_id")) if config.get("rubric_id") else None
            if rubric:
                return rubric, self._version(rubric, print_)
            matches = [r for r in self.items if self._version(r, print_)]
            if not matches:
                return None
            rubric = max(matches, key=lambda r: (not r.get("archived"), r["updated"]))
            return rubric, self._version(rubric, print_)

    def stamp(self, config):
        found = self.find(config)
        if not found:
            return {"rubric_fingerprint": fingerprint(config)}
        rubric, version = found
        return {"rubric_id": rubric["id"], "rubric_version": version and version["version"], "rubric_fingerprint": fingerprint(config)}

    def ensure(self, config):
        """The rubric and version for a config about to be recorded, adding them to the library if they are new."""
        with self.lock:
            found = self.find(config)
            if not found:
                rubric = self._new({"name": config["name"], "notes": "", "tags": []}, config)
                version = rubric["versions"][-1]
            else:
                rubric, version = found
                version = version or self._append(rubric, config)
            self.save_file()
            return {"rubric_id": rubric["id"], "rubric_version": version["version"], "rubric_fingerprint": version["fingerprint"]}

    def adopt(self, jobs, labels, default):
        """First launch with a library: build it from past runs, and tie existing labels to the rubric they came from."""
        needed = ("name", "mode", "options", "instructions")
        jobs = [j for j in jobs if isinstance(j.get("config"), dict) and all(k in j["config"] for k in needed)]
        with self.lock:
            groups = {}
            for job in sorted(jobs, key=lambda j: j.get("created", 0)):
                config, created = job["config"], job.get("created")
                key = (config["name"].casefold(), rubric_key(config))
                rubric = groups.get(key)
                if rubric is None:
                    rubric = groups[key] = self._new({"name": config["name"], "notes": "", "tags": []}, config, created=created)
                version = self._version(rubric, fingerprint(config)) or self._append(rubric, config, created=created)
                config.update(rubric_id=rubric["id"], rubric_version=version["version"], rubric_fingerprint=version["fingerprint"])
            if not self.items:
                self._new({"name": default["name"], "notes": "", "tags": []}, default)
            for label in labels:
                same = [j for j in jobs if rubric_key(j["config"]) == label["rubric"]]
                here = [j for j in same if j.get("document_id") == label.get("document_id")] or same
                label["rubric_id"] = max(here, key=lambda j: j.get("created", 0))["config"]["rubric_id"] if here else None
            self.save_file()
