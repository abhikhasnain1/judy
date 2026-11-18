"""Finding named objects in pictures, computed in the model worker with Grounding DINO.

Boxes are saved as shares of the image's width and height, from 0 to 1, so they fit the picture at any size.
"""
from __future__ import annotations

import gc
import sys
from pathlib import Path

FLOOR = 0.15            # weaker guesses than this are never kept. The screen's cutoff works upward from here.
MAX_BOXES = 100
OVERLAP = 0.5
TOKEN_LIMIT = 256


def prompt_for(names):
    """The sentence given to the model, and where each name sits in it."""
    text, places = "", []
    for name in names:
        start = len(text)
        text += name.casefold()
        places.append((start, len(text)))
        text += ". "
    return text.strip(), places


def tokens_for(places, offsets):
    """Which tokens spell each name, given each token's (start, end) position in the sentence."""
    return [[k for k, (a, b) in enumerate(offsets) if b > a and a < end and b > start] for start, end in places]


def overlap(a, b):
    width = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    height = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    shared = width * height
    total = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - shared
    return shared / total if total > 0 else 0.0


def suppress(boxes):
    """Keep the strongest box wherever several boxes mark the same object with the same name."""
    kept = []
    for box in sorted(boxes, key=lambda b: -b["score"]):
        if not any(k["n"] == box["n"] and overlap(k["box"], box["box"]) > OVERLAP for k in kept):
            kept.append(box)
    return kept[:MAX_BOXES]


class Detector:
    def __init__(self, root):
        self.root, self.model, self.processor, self.device = Path(root), None, None, None

    def unload(self):
        self.model = self.processor = None
        gc.collect()
        if "torch" in sys.modules:
            import torch
            if torch.cuda.is_available():
                torch.cuda.empty_cache()

    def _load(self):
        if self.model is not None:
            return
        import torch
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor
        folder = self.root / "grounding-dino"
        if not (folder / "ready.json").exists():
            raise ValueError("Download Grounding DINO first.")
        options = {"local_files_only": True, "trust_remote_code": False}
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.processor = AutoProcessor.from_pretrained(folder, **options)
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(folder, **options).eval().to(self.device)

    def detect(self, paths, names):
        """For each picture: its size and boxes, or the reason it could not be read."""
        from PIL import Image
        self._load()
        text, places = prompt_for(names)
        offsets = self.processor.tokenizer(text, return_offsets_mapping=True)["offset_mapping"]
        if len(offsets) > TOKEN_LIMIT:
            raise ValueError("Use fewer or shorter object names.")
        spans = tokens_for(places, offsets)
        results, pictures, where = [None] * len(paths), [], []
        for k, path in enumerate(paths):
            try:
                with Image.open(path) as source:
                    pictures.append(source.convert("RGB"))
                where.append(k)
            except OSError as exc:
                results[k] = {"size": None, "boxes": [], "error": f"This picture could not be read: {exc}"}
        for k, found in zip(where, self._batch(pictures, text, spans)):
            results[k] = found
        return results

    def _batch(self, pictures, text, spans):
        import torch
        if not pictures:
            return []
        try:
            inputs = self.processor(images=pictures, text=[text] * len(pictures), padding=True, return_tensors="pt").to(self.device)
            with torch.inference_mode():
                output = self.model(**inputs)
        except torch.cuda.OutOfMemoryError:
            torch.cuda.empty_cache()
            if len(pictures) == 1:
                raise
            half = len(pictures) // 2
            return self._batch(pictures[:half], text, spans) + self._batch(pictures[half:], text, spans)
        chances, shapes = output.logits.sigmoid().float().cpu(), output.pred_boxes.float().cpu()
        found = []
        for picture, chance, shape in zip(pictures, chances, shapes):
            scores = torch.stack([chance[:, span].mean(1) for span in spans], 1)
            best, names = scores.max(1)
            boxes = []
            for k in (best >= FLOOR).nonzero().flatten().tolist():
                cx, cy, w, h = shape[k].tolist()
                edges = [max(0.0, cx - w / 2), max(0.0, cy - h / 2), min(1.0, cx + w / 2), min(1.0, cy + h / 2)]
                boxes.append({"n": int(names[k]), "score": round(float(best[k]), 4), "box": [round(v, 5) for v in edges]})
            found.append({"size": list(picture.size), "boxes": suppress(boxes)})
        return found
