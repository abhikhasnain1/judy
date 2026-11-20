"""The file library, named groups, combining sources, and imported audio."""
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
import pytest

from studio.audio import clip_ranges, clip_samples, clip_wav_bytes, clock, decode, import_audio, mp3_frames, peaks, read_samples
from studio.chat import messages_for
from studio.core import DEFAULT_CONFIG, Studio
from studio.documents import assemble, chunks_for
from studio.library import combine, combined_id
from studio.media import media_chunks
from studio.models import ItemScoring, result_from_probabilities
from studio.prompts import preview

ROOT = Path(__file__).resolve().parents[1]


def tone(path, seconds=3.0, rate=24000, hz=440, level=.5):
    samples = (np.sin(2 * np.pi * hz * np.arange(int(seconds * rate)) / rate) * level * 32767).astype('<i2')
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(1), out.setsampwidth(2), out.setframerate(rate), out.writeframes(samples.tobytes())
    return path


def copy_decoder(source, target, _app_root):
    Path(target).write_bytes(Path(source).read_bytes())


class Engine(ItemScoring):
    device, limit = "test", 10_000
    seen = []

    def load(self, key, preference="auto", parameters=None):
        self.loaded = key

    def _prepare_item(self, item, config):
        self.seen.append(item)
        return {"count": 1}, config

    def predict(self, prepared, config):
        n = len(config["options"])
        return {**result_from_probabilities([1 / n] * n, config["mode"]), "tokens": 1, "fidelity": "exact"}


@pytest.fixture
def studio(tmp_path):
    s = Studio(tmp_path)
    s.models = Engine()
    yield s
    s.close()


def text_doc(studio, name, lines):
    return studio.save_document(assemble(name, [{"text": line, "page": None} for line in lines]))


def image_doc(studio, name, images):
    return studio.save_document({"name": name, "modality": "images", "items": [{"image": i, "name": i} for i in images],
                                 "words": 0, "text": "", "blocks": [], "paginated": False})


def audio_doc(studio, tmp_path, name="a.wav", seconds=25.0, interval=10):
    source = tone(tmp_path / name, seconds)
    return studio.save_document(import_audio([source], studio.root / "media", ROOT, interval, decoder=copy_decoder))


def test_the_library_lists_every_source_with_what_it_is(studio):
    text = text_doc(studio, "story.txt", ["One two three.", "Four."])
    images = image_doc(studio, "photos", ["a.jpg", "b.jpg"])
    listing = studio.call("library")
    files = {f["id"]: f for f in listing["files"]}
    assert files[text["id"]]["kind"] == "text" and files[text["id"]]["count"] == 4 and files[text["id"]]["unit"] == "words"
    assert files[images["id"]]["kind"] == "images" and files[images["id"]]["thumbs"] == ["a.jpg", "b.jpg"]
    assert files[text["id"]]["runs"] == 0


def test_files_can_be_renamed_and_removed_without_losing_the_source(studio, tmp_path):
    doc = text_doc(studio, "story.txt", ["One."])
    studio.call("library_rename", {"id": doc["id"], "name": "Chapter one"})
    assert studio.call("library")["files"][0]["name"] == "Chapter one"
    assert studio.call("use_files", {"ids": [doc["id"]]})["name"] == "Chapter one"
    group = studio.call("group_save", {"name": "Pilot", "files": [doc["id"]]})
    studio.call("library_remove", {"id": doc["id"]})
    listing = studio.call("library")
    assert listing["files"] == [] and listing["groups"][0]["id"] == group["id"] and listing["groups"][0]["files"] == []
    assert studio.call("document", {"id": doc["id"]})["name"] == "Chapter one"     # saved runs can still open it, under the name they were shown with
    again = Studio(tmp_path)
    try:
        assert again.call("library")["files"] == []
    finally:
        again.close()


def test_runs_show_the_library_name_before_and_after_a_rename(studio, tmp_path):
    doc = text_doc(studio, "pride-and-prejudice.txt", ["One."])
    studio.call("library")                                                          # the library indexes the new file
    loaded = studio._document(doc["id"])
    before = studio.new_job(DEFAULT_CONFIG, loaded, chunks_for(loaded, "paragraphs", 1), {"name": "Test"}, tmp_path / "none")
    assert before["document_name"] == "pride-and-prejudice.txt"
    studio.call("library_rename", {"id": doc["id"], "name": "Pride and Prejudice"})
    renamed = studio._document(doc["id"])
    after = studio.new_job(DEFAULT_CONFIG, renamed, chunks_for(renamed, "paragraphs", 1), {"name": "Test"}, tmp_path / "none")
    assert {j["document_name"] for j in studio.call("history")} == {"Pride and Prejudice"}
    assert after["document_name"] == "Pride and Prejudice"
    studio.close()
    again = Studio(tmp_path)
    try:
        assert {j["document_name"] for j in again.call("history")} == {"Pride and Prejudice"}
    finally:
        again.close()


def test_groups_are_named_uniquely_and_survive_a_restart(studio, tmp_path):
    a, b = text_doc(studio, "a.txt", ["A."]), text_doc(studio, "b.txt", ["B."])
    group = studio.call("group_save", {"name": "Interviews", "files": [a["id"]]})
    updated = studio.call("group_save", {"id": group["id"], "name": "Round one", "files": [a["id"], b["id"], a["id"]]})
    assert updated["files"] == [a["id"], b["id"]] and updated["name"] == "Round one"
    with pytest.raises(ValueError, match="already uses"):
        studio.call("group_save", {"name": "round ONE", "files": []})
    with pytest.raises(ValueError, match="no longer"):
        studio.call("group_save", {"name": "Other", "files": ["missing"]})
    again = Studio(tmp_path)
    try:
        assert again.call("library")["groups"][0]["name"] == "Round one"
    finally:
        again.close()
    studio.call("group_delete", {"id": group["id"]})
    assert studio.call("library")["groups"] == [] and len(studio.call("library")["files"]) == 2


def test_text_files_combine_and_each_item_knows_its_source(studio):
    a, b = text_doc(studio, "a.txt", ["First.", "Second."]), text_doc(studio, "b.txt", ["Third."])
    merged = studio.call("use_files", {"ids": [a["id"], b["id"]], "name": "Both"})
    assert merged["name"] == "Both" and merged["source_ids"] == [a["id"], b["id"]]
    chunks = chunks_for(merged, "paragraphs", 1)
    assert [c["text"] for c in chunks] == ["First.", "Second.", "Third."]
    assert [c["source"] for c in chunks] == ["a.txt", "a.txt", "b.txt"]
    assert studio.call("document", {"id": merged["id"]})["text"] == merged["text"]
    assert merged["id"] == combined_id([a["id"], b["id"]])                         # same selection, same source
    assert studio.call("use_files", {"ids": [a["id"], b["id"]], "name": "Both"})["id"] == merged["id"]
    assert merged["id"] not in [f["id"] for f in studio.call("library")["files"]]  # combined sources stay out of the list


def test_structured_records_stay_attached_when_combined(studio):
    def records(name, rows):
        doc = assemble(name, [{"text": r, "page": None, "record": {"row": i + 1, "fields": {"t": r}}} for i, r in enumerate(rows)])
        return studio.save_document({**doc, "structured": True, "fields": ["t"], "record_count": len(rows)})
    merged = studio.call("use_files", {"ids": [records("a.csv", ["x", "y"])["id"], records("b.csv", ["z"])["id"]]})
    chunks = chunks_for(merged, "records", 1)
    assert merged["record_count"] == 3 and [c["records"][0]["fields"]["t"] for c in chunks] == ["x", "y", "z"]


def test_one_kind_at_a_time(studio):
    a, b = text_doc(studio, "a.txt", ["A."]), image_doc(studio, "i", ["x.jpg"])
    with pytest.raises(ValueError, match="one kind"):
        studio.call("use_files", {"ids": [a["id"], b["id"]]})
    with pytest.raises(ValueError, match="at least one"):
        studio.call("use_files", {"ids": []})
    with pytest.raises(ValueError, match="one kind"):
        combine([{"modality": "images", "name": "a", "items": []}, {"name": "t", "blocks": []}], "x")


def test_image_sets_combine_with_their_names(studio):
    merged = studio.call("use_files", {"ids": [image_doc(studio, "day1", ["a.jpg"])["id"], image_doc(studio, "day2", ["b.jpg"])["id"]]})
    assert [i["name"] for i in merged["items"]] == ["day1 · a.jpg", "day2 · b.jpg"] and len(media_chunks(merged)) == 2


def test_audio_is_split_into_clips_with_waveforms(studio, tmp_path):
    doc = audio_doc(studio, tmp_path, "talk.wav", 25.0, 10)
    assert doc["modality"] == "audio" and doc["duration"] == pytest.approx(25)
    assert [(c["clip_start"], c["clip_end"]) for c in doc["items"]] == [(0, 10), (10, 20), (20, 25)]
    assert len(doc["files"][0]["peaks"]) == 240 and max(doc["files"][0]["peaks"]) == 100 and len(doc["items"][0]["peaks"]) == 48
    chunks = media_chunks(doc)
    assert chunks[1]["text"] == "talk · 00:10–00:20" and chunks[2]["position"] == pytest.approx(80)
    listing = next(f for f in studio.call("library")["files"] if f["id"] == doc["id"])
    assert listing["kind"] == "audio" and listing["count"] == 3 and listing["unit"] == "clips" and listing["duration"] == pytest.approx(25)


def test_clip_lengths_and_short_remainders():
    assert clip_ranges(20, 10) == [(0, 10), (10, 20)]
    assert clip_ranges(20.2, 10) == [(0, 10), (10, 20.2)]             # a tiny last clip joins the one before
    assert clip_ranges(33, 0) == [(0.0, 33)]                          # whole file
    assert clock(5) == "00:05" and clock(3725) == "1:02:05"


def test_invalid_audio_imports_are_refused(tmp_path):
    with pytest.raises(ValueError, match="Select between"):
        import_audio([], tmp_path, ROOT)
    with pytest.raises(ValueError, match="clip length"):
        import_audio([tone(tmp_path / "a.wav")], tmp_path, ROOT, interval=.5, decoder=copy_decoder)
    with pytest.raises(ValueError, match="Use WAV"):
        import_audio([tmp_path / "notes.txt"], tmp_path, ROOT, decoder=copy_decoder)


def test_several_audio_files_run_one_after_another(studio, tmp_path):
    sources = [tone(tmp_path / "take10.wav", 4), tone(tmp_path / "take2.wav", 6)]
    doc = import_audio(sources, studio.root / "media", ROOT, 0, decoder=copy_decoder)
    assert [f["name"] for f in doc["files"]] == ["take2.wav", "take10.wav"]           # natural order
    assert [i["timestamp"] for i in doc["items"]] == [0, pytest.approx(6)] and doc["duration"] == pytest.approx(10)


def test_audio_files_combine_end_to_end(studio, tmp_path):
    first, second = audio_doc(studio, tmp_path, "one.wav", 12, 5), audio_doc(studio, tmp_path, "two.wav", 7, 5)
    merged = studio.call("use_files", {"ids": [first["id"], second["id"]], "name": "Both"})
    assert merged["modality"] == "audio" and merged["duration"] == pytest.approx(19) and len(merged["files"]) == 2
    assert [i["file"] for i in merged["items"]] == [0, 0, 0, 1, 1]
    assert merged["items"][3]["timestamp"] == pytest.approx(12) and merged["items"][3]["clip_start"] == 0
    assert media_chunks(merged)[4]["position"] == pytest.approx(17 / 19 * 100)


def test_clips_read_exactly_the_requested_sound(tmp_path):
    path = tone(tmp_path / "a.wav", 2)
    samples, rate = read_samples(path, .5, 1.5)
    assert rate == 24000 and len(samples) == 24000
    assert len(clip_samples(path, 0, 1, 48000)) == 48000
    with wave.open(__import__("io").BytesIO(clip_wav_bytes(path, 0, 1)), "rb") as clip:
        assert clip.getnframes() == 24000 and clip.getframerate() == 24000


def test_peaks_are_scaled_to_the_loudest_moment():
    values = peaks(np.array([0, .5, 0, .25], dtype=np.float32), 4)
    assert values == [0, 100, 0, 50] and peaks(np.array([], dtype=np.float32), 3) == [0, 0, 0]


def test_the_real_decoder_reads_a_wav_at_another_sample_rate(tmp_path):
    source = tone(tmp_path / "in.wav", 2, rate=44100)
    target = tmp_path / "out.wav"
    decode(source, target, ROOT)
    samples, rate = read_samples(target)
    assert rate == 48000 and len(samples) / rate == pytest.approx(2, abs=.1) and np.abs(samples).max() > .3


def test_mp3_length_comes_from_the_audio_frames_not_the_tag():
    frame = bytes([0xFF, 0xFB, 0x90, 0x64]) + bytes(413)                 # MPEG-1 Layer III, 128 kbps, 44.1 kHz: 417 bytes
    first, size, seconds = mp3_frames(b"ID3" + bytes([3, 0, 0, 0, 0, 0, 2]) + b"ab" + frame * 100)
    assert first == 12 and size == 417 and seconds == pytest.approx(100 * 1152 / 44100)


def test_the_real_decoder_reports_an_unreadable_file(tmp_path):
    bad = tmp_path / "broken.mp3"
    bad.write_bytes(b"this is not audio" * 50)
    with pytest.raises(ValueError, match="could not be read"):
        decode(bad, tmp_path / "out.wav", ROOT)


def test_audio_clips_reach_the_engine_with_their_time_range(studio, tmp_path):
    doc = audio_doc(studio, tmp_path, "s.wav", 12, 5)
    item = studio._item(media_chunks(doc)[1], DEFAULT_CONFIG, doc)
    assert item["audio"]["start"] == 5 and item["audio"]["end"] == 10 and Path(item["audio"]["path"]).exists()


def test_audio_clips_can_be_labelled_and_found_again(studio, tmp_path):
    doc = audio_doc(studio, tmp_path, "s.wav", 12, 5)
    label = studio.call("label_item", {"document_id": doc["id"], "start": 1, "end": 2, "label": "High", "config": DEFAULT_CONFIG})
    assert label["text"] == "" and label["start"] == 1
    _, labels, items = studio._trial_items(DEFAULT_CONFIG, doc, media_chunks(doc), 1, 0)
    check = [i for i in items if i.get("check")] or [i for i in items if i["label"]]
    assert check and check[0]["chunk"]["audio"] and labels[0]["id"] == label["id"]


def test_chat_engines_receive_the_clip_as_wav(tmp_path):
    path = tone(tmp_path / "a.wav", 1)
    message = messages_for({"audio": {"path": str(path), "start": 0, "end": .5}}, {**DEFAULT_CONFIG}, False)[0]
    assert message["content"][0]["type"] == "input_audio" and message["content"][0]["input_audio"]["format"] == "wav"
    assert message["content"][1]["text"].startswith("TARGET: the attached audio.")


@pytest.mark.parametrize("info", [{"adapter": "clap"}, {"adapter": "openai"}], ids=lambda i: i["adapter"])
def test_the_prompt_preview_shows_where_the_audio_goes(info):
    out = preview(info, DEFAULT_CONFIG, {"audio": True}, [])
    assert out["faithful"] and any(s["kind"] == "audio" for b in out["blocks"] for s in b["segments"])
    assert "UklGR" not in json.dumps(out)                                          # the sound itself is never shown


def test_only_audio_capable_engines_accept_audio_sources():
    from studio.catalog import ADAPTERS, CATALOG
    assert [k for k, v in ADAPTERS.items() if 'audio' in v['modalities']] == ['clap', 'openai']
    assert CATALOG['clap']['id'] == 'laion/clap-htsat-fused'
