"""Where Judy keeps its data.

An installed copy cannot write beside its own program files, so new installs keep data in the person's own app folder, or in
a folder chosen during setup. A copy that already has data beside it keeps using that data, so nothing has to be moved.
If the chosen folder can't be reached, Judy says so instead of quietly starting empty.
"""
from __future__ import annotations

import json
import os
import uuid
from pathlib import Path

POINTER = "location.json"
MARKERS = ("runs", "documents", "labels.json", "settings.json", "library.json")


def app_folder(environ=os.environ):
    base = environ.get("LOCALAPPDATA")
    return Path(base) / "Judy" if base else Path.home() / "AppData" / "Local" / "Judy"


def has_data(folder):
    return any((Path(folder) / name).exists() for name in MARKERS)


def can_write(folder):
    """Whether Judy can create and remove a file in this folder, creating the folder if needed."""
    probe = Path(folder) / f".judy-write-check-{uuid.uuid4().hex}"
    try:
        Path(folder).mkdir(parents=True, exist_ok=True)
        probe.write_bytes(b"")
        probe.unlink()
        return True
    except OSError:
        return False


def _chosen(pointer):
    """The folder picked during setup: (path, problem), or (None, None) if none was picked."""
    if not pointer.exists():
        return None, None
    try:
        value = json.loads(pointer.read_text(encoding="utf-8-sig")).get("data")
    except (OSError, ValueError, AttributeError):
        return None, f"Judy could not read its settings file:\n{pointer}"
    if not isinstance(value, str) or not value.strip() or not Path(value).is_absolute():
        return None, f"Judy's data folder setting is not valid:\n{pointer}"
    path = Path(value)
    if not Path(path.anchor).exists():
        return path, f"Judy keeps your data in this folder, but its drive isn't available:\n{path}\n\nConnect the drive and open Judy again."
    return path, None


def locate(home, frozen, environ=os.environ):
    """(data folder, problem to show the person, or None)."""
    override = environ.get("NARRATIVE_DATA")
    if override:
        return Path(override), None
    beside = Path(home) / "data"
    if not frozen:
        return beside, None
    if has_data(beside):        # a copy with its own data is never redirected by another install's setting
        return beside, None
    chosen, problem = _chosen(app_folder(environ) / POINTER)
    if problem:
        return chosen or app_folder(environ) / "data", problem
    folder = chosen or app_folder(environ) / "data"
    if not can_write(folder):
        return folder, f"Judy can't save to its data folder:\n{folder}\n\nCheck that the folder exists and that you have permission to change it."
    return folder, None


def default_exports(data, home, documents, app=None):
    """Exports stay with the data, so a Judy kept in one folder keeps everything there: beside data that lives beside
    the app, and inside any data folder the person chose. Only data in the hidden app folder sends exports to the
    person's documents, where they can find them."""
    data, home = Path(data), Path(home)
    if data == home / "data":
        return home / "exports"
    if data.is_relative_to(Path(app) if app else app_folder()):
        return Path(documents) / "Judy exports"
    return data / "exports"
