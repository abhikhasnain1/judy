"""Shared test setup."""
import pytest


def pytest_configure(config):
    config.addinivalue_line("markers", "api_engines_off: run with API engines switched off, as in a fresh install")


@pytest.fixture(autouse=True)
def api_engines_on(request, monkeypatch):
    """Most tests exercise API engines as someone who has turned them on. Tests marked api_engines_off see the default."""
    if request.node.get_closest_marker("api_engines_off") is None:
        monkeypatch.setattr("studio.network.api_engines_allowed", lambda data_root: True)
        # Model workers run as separate processes and read the real setting, so turn it on in the test's data folder too,
        # as a person would.
        if "tmp_path" in request.fixturenames:
            settings = request.getfixturevalue("tmp_path") / "settings.json"
            if not settings.exists():
                settings.write_text('{"api_engines": true}', encoding="utf-8")
