"""Optional offline diagnostics for the packaged runtime: --verify report.json."""
import copy
import json
import sys
import time
import traceback

from .core import DEFAULT_CONFIG
from .documents import import_document
from .models import ModelManager


def verify(data, output, fixtures=None):
    report = {"checks": [], "passed": False}
    manager = ModelManager(data / "models")
    try:
        for key in (() if "--imports-only" in sys.argv else ("gliclass", "knowline")):
            started = time.monotonic()
            manager.load(key)
            config = copy.deepcopy(DEFAULT_CONFIG)
            config["model"] = key
            results = []
            for text in ("The afternoon was peaceful. Mara drank her tea and watched the river.",
                         "The water rose past her chest. The door would not open. Behind it, her child was screaming."):
                result = manager.predict(manager.prepare(text, config), config)
                assert len(result["probabilities"]) == 5
                assert abs(sum(result["probabilities"]) - 1) < 1e-5
                results.append(result)
            config.update(mode="categories", instructions="Classify the main scene setting.", options=[
                {"label": "Indoors", "description": "Inside a building."},
                {"label": "Outdoors", "description": "In the open air."}])
            result = manager.predict(manager.prepare("She crossed the sunlit meadow.", config), config)
            assert result["score"] is None and len(result["probabilities"]) == 2
            report["checks"].append({"model": key, "device": manager.device, "seconds": round(time.monotonic()-started, 2), "ordinal": results, "categories": result})
            if key == 'knowline' and fixtures and (fixtures / 'colors.avi').exists():
                from .media import import_video
                doc = import_video(fixtures / 'colors.avi', data / 'media', interval=1)
                config.update(instructions='Classify the dominant color of the rectangle in the image.', options=[
                    {'label': 'Red', 'description': 'A red rectangle.'},
                    {'label': 'Blue', 'description': 'A blue rectangle.'}])
                visual = []
                for i, item in enumerate(doc['items']):
                    answer = manager.predict(manager.prepare('', config, image=data / 'media' / item['image']), config)
                    assert answer['label_index'] == i
                    visual.append(answer)
                report['checks'].append({'visual_model': key, 'video_frames': len(visual), 'results': visual})
            manager.unload()
            output.write_text(json.dumps(report, indent=2), encoding="utf-8")
        if fixtures:
            for source in sorted(fixtures.iterdir()):
                if source.suffix.lower() not in (".pdf", ".txt", ".epub", ".docx"):
                    continue
                doc = import_document(str(source), data / "models" / "docling", ocr="scan" in source.stem.lower())
                assert doc["words"] > 0
                report["checks"].append({"import": source.name, "words": doc["words"], "pages": sorted({b["page"] for b in doc["blocks"] if b.get("page")})})
        report["passed"] = True
    except Exception:
        report["error"] = traceback.format_exc()
    finally:
        manager.unload()
        output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return 0 if report["passed"] else 1
