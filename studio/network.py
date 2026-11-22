"""Whether API engines may be used.

API engines (hosted APIs, Ollama and other services) are off until the person turns them on in Models → API, because
a hosted one receives the items being judged. The check runs where requests would leave Judy, so the interface
cannot bypass it: the worker before it creates an API engine, and the form before it lists or adds one.
"""
import json
from pathlib import Path

SETTING = "api_engines"
OFF_MESSAGE = ("API engines are off, so everything stays on this computer. "
               "To use one, turn them on in Models → API.")


def api_engines_allowed(data_root):
    try:
        settings = json.loads((Path(data_root) / "settings.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    return isinstance(settings, dict) and settings.get(SETTING) is True


def require_api_engines(data_root):
    if not api_engines_allowed(data_root):
        raise ValueError(OFF_MESSAGE)
