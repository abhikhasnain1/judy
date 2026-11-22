"""API engines stay off until the person turns them on, and the check sits where requests would leave Judy."""
import json

import pytest

from studio.core import Studio
from studio.network import api_engines_allowed
from studio.worker import Engines

pytestmark = pytest.mark.api_engines_off


def settings(tmp_path, value):
    (tmp_path / "settings.json").write_text(json.dumps(value), encoding="utf-8")


def test_api_engines_are_off_by_default_and_only_on_when_turned_on(tmp_path):
    assert not api_engines_allowed(tmp_path)                      # no settings yet: a fresh install
    settings(tmp_path, {"api_engines": "yes"})
    assert not api_engines_allowed(tmp_path)                      # only a real true counts
    (tmp_path / "settings.json").write_text("{broken", encoding="utf-8")
    assert not api_engines_allowed(tmp_path)
    settings(tmp_path, {"api_engines": True})
    assert api_engines_allowed(tmp_path)


def test_nothing_can_list_add_or_start_an_api_engine_while_off(tmp_path):
    studio = Studio(tmp_path)
    try:
        with pytest.raises(ValueError, match="API engines are off"):
            studio.call("list_api_models", {"url": "http://127.0.0.1:11434/v1"})
        with pytest.raises(ValueError, match="API engines are off"):
            studio.call("register_model", {"adapter": "openai", "source": "endpoint", "url": "https://example.com/v1", "model": "m"})
    finally:
        studio.close()
    engines = Engines(tmp_path / "models")
    for adapter in ("openai", "systemone"):
        with pytest.raises(ValueError, match="API engines are off"):
            engines._engine(adapter)
    assert engines.engines == {}                                   # nothing was created


def test_local_models_never_need_the_switch(tmp_path):
    engines = Engines(tmp_path / "models")
    assert engines._engine("gliclass") is engines.engines["local"]
