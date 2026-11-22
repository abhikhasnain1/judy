"""The first-start suggestion picks the most capable model that fits this computer, and says why."""
from studio.catalog import CATALOG
from studio.recommend import recommend, system_profile


def profile(gpu_gb=None, memory=32, disk=200):
    return {"gpu": {"name": "Test card", "memory_gb": gpu_gb} if gpu_gb else None, "memory_gb": memory, "free_disk_gb": disk, "drive": "D:\\"}


def test_a_large_graphics_card_gets_the_most_capable_model():
    r = recommend(profile(16), CATALOG)
    assert r["choice"]["key"] == "knowline" and "graphics card" in r["choice"]["reason"] and r["also"] is None


def test_a_mid_range_card_gets_the_vision_classifier():
    assert recommend(profile(8), CATALOG)["choice"]["key"] == "gliclass-vl"
    assert recommend(profile(16, memory=8), CATALOG)["choice"]["key"] == "gliclass"      # too little memory for the larger ones


def test_no_graphics_card_gets_the_small_text_model_and_a_picture_model_to_add():
    r = recommend(profile(None), CATALOG)
    assert r["choice"]["key"] == "gliclass" and "without a graphics card" in r["choice"]["reason"]
    assert r["also"]["key"] == "siglip"


def test_disk_space_decides_too():
    assert recommend(profile(16, disk=8), CATALOG)["choice"]["key"] == "gliclass-vl"
    r = recommend(profile(16, disk=1), CATALOG)
    assert r["choice"] is None and "D:\\" in r["problem"]


def test_the_check_reads_this_computer_without_a_graphics_card(tmp_path):
    p = system_profile(tmp_path / "not yet created", gpu=lambda: None, memory=lambda: 16.0)
    assert p["gpu"] is None and p["memory_gb"] == 16.0 and p["free_disk_gb"] > 0 and p["drive"]
