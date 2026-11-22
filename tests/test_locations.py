"""Where Judy keeps its data: new installs, existing data, chosen folders and folders that can't be reached."""
import json

import pytest

from studio.locations import app_folder, can_write, default_exports, has_data, locate


@pytest.fixture
def places(tmp_path):
    home = tmp_path / "Programs"
    home.mkdir()
    return home, {"LOCALAPPDATA": str(tmp_path / "Local")}


def choose(environ, value):
    folder = app_folder(environ)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "location.json").write_text(json.dumps({"data": value}), encoding="utf-8")


def test_a_new_install_keeps_data_in_the_persons_app_folder(places, tmp_path):
    home, environ = places
    assert locate(home, True, environ) == (tmp_path / "Local" / "Judy" / "data", None)


def test_existing_data_beside_the_app_stays_where_it_is(places):
    home, environ = places
    (home / "data" / "runs").mkdir(parents=True)
    assert locate(home, True, environ) == (home / "data", None)


def test_an_empty_folder_beside_the_app_does_not_count_as_existing_data(places, tmp_path):
    home, environ = places
    (home / "data").mkdir()
    assert not has_data(home / "data") and locate(home, True, environ)[0] == tmp_path / "Local" / "Judy" / "data"


def test_a_folder_chosen_during_setup_is_used_and_created(places, tmp_path):
    home, environ = places
    choose(environ, str(tmp_path / "Big drive" / "Judy data"))
    assert locate(home, True, environ) == (tmp_path / "Big drive" / "Judy data", None) and (tmp_path / "Big drive" / "Judy data").is_dir()


def test_another_installs_choice_never_redirects_a_copy_with_its_own_data(places, tmp_path):
    home, environ = places
    (home / "data" / "runs").mkdir(parents=True)
    choose(environ, str(tmp_path / "Chosen"))
    assert locate(home, True, environ) == (home / "data", None) and not (tmp_path / "Chosen").exists()


def test_the_setting_written_by_the_installer_can_be_read(places, tmp_path):
    home, environ = places
    app_folder(environ).mkdir(parents=True)
    (app_folder(environ) / "location.json").write_bytes(b"\xef\xbb\xbf" + json.dumps({"data": str(tmp_path / "Chosen")}).encode() + b"\r\n")
    assert locate(home, True, environ) == (tmp_path / "Chosen", None)


def test_a_missing_drive_is_reported_instead_of_starting_empty(places):
    home, environ = places
    choose(environ, "Q:\\Judy data" if not __import__("pathlib").Path("Q:\\").exists() else "Z:\\Judy data")
    folder, problem = locate(home, True, environ)
    assert "drive isn't available" in problem and "Judy data" in str(folder) and not folder.exists()


def test_a_damaged_settings_file_is_reported(places):
    home, environ = places
    app_folder(environ).mkdir(parents=True)
    (app_folder(environ) / "location.json").write_text("{not json", encoding="utf-8")
    assert "could not read" in locate(home, True, environ)[1]


@pytest.mark.parametrize("value", ["relative\\folder", "", 7])
def test_an_invalid_chosen_folder_is_reported(places, value):
    home, environ = places
    choose(environ, value)
    assert "not valid" in locate(home, True, environ)[1]


def test_a_folder_that_cannot_be_written_is_reported(places, tmp_path, monkeypatch):
    home, environ = places
    monkeypatch.setattr("studio.locations.can_write", lambda folder: False)
    choose(environ, str(tmp_path / "Locked"))
    assert "can't save" in locate(home, True, environ)[1]


def test_a_blocked_path_counts_as_not_writable(tmp_path):
    (tmp_path / "file").write_text("x")
    assert can_write(tmp_path / "ok") and not can_write(tmp_path / "file" / "inside")


@pytest.mark.api_engines_off      # the folder must start empty, with no settings file
def test_the_write_check_leaves_nothing_behind(tmp_path):
    assert can_write(tmp_path) and list(tmp_path.iterdir()) == []


def test_tests_and_developers_can_choose_the_folder(places, tmp_path):
    home, environ = places
    assert locate(home, True, {**environ, "NARRATIVE_DATA": str(tmp_path / "x")}) == (tmp_path / "x", None)


def test_running_from_source_keeps_data_in_the_project(places):
    home, environ = places
    assert locate(home, False, environ) == (home / "data", None)


def test_exports_follow_where_the_data_lives(tmp_path):
    home, documents = tmp_path / "app", tmp_path / "Documents"
    assert default_exports(home / "data", home, documents) == home / "exports"
    app = tmp_path / "Local" / "Judy"
    assert default_exports(app / "data", home, documents, app) == documents / "Judy exports"
    assert default_exports(tmp_path / "F" / "Judy data", home, documents, app) == tmp_path / "F" / "Judy data" / "exports"
