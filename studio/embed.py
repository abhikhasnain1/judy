"""Meaning vectors, computed in the model worker. Similar items get similar vectors, so items can be searched and mapped.

Text uses BGE Small. Images and video frames use SigLIP, and audio uses CLAP, whose text encoders also turn a typed query
into a vector that can be compared with pictures or sound.
"""
from __future__ import annotations

import gc
import sys
from pathlib import Path

QUERY_PREFIX = "Represent this sentence for searching relevant passages: "      # BGE's recommended wording for queries
WINDOW_BATCH = 32


def features(output):
    """Vision and audio models return a tensor or an output object, depending on the library version."""
    return output if hasattr(output, "norm") else output.pooler_output


class Embedder:
    def __init__(self, root):
        self.root, self.kind = Path(root), None
        self.model = self.tokenizer = self.processor = self.device = None

    def unload(self):
        self.model = self.tokenizer = self.processor = self.kind = None
        gc.collect()
        if "torch" in sys.modules:
            import torch
            if torch.cuda.is_available():
                torch.cuda.empty_cache()

    def _load(self, kind):
        if self.kind == kind:
            return
        self.unload()
        import torch
        from transformers import AutoModel, AutoProcessor, AutoTokenizer
        folder = self.root / {"text": "bge-small", "images": "siglip", "audio": "clap"}[kind]
        if not (folder / "ready.json").exists():
            raise ValueError({"text": "Download the text search model first.", "images": "Download SigLIP 2 in Models to search images.", "audio": "Download CLAP in Models to search audio."}[kind])
        options = {"local_files_only": True, "trust_remote_code": False}
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        if kind == "text":
            self.tokenizer = AutoTokenizer.from_pretrained(folder, **options)
        else:
            self.processor = AutoProcessor.from_pretrained(folder, **options)
        self.model = AutoModel.from_pretrained(folder, **options).eval().to(self.device)
        self.kind = kind

    def embed(self, kind, items, query=False):
        """One normalised vector per item, as a float32 array."""
        import torch
        self._load(kind)
        with torch.inference_mode():
            if query:
                vectors = self._text(items) if kind == "text" else self._query(items)
            else:
                vectors = {"text": self._text, "images": self._images, "audio": self._audio}[kind](items)
            return torch.nn.functional.normalize(vectors.float(), dim=-1).cpu().numpy()

    def _text(self, texts):
        """Long text is read in overlapping windows, so nothing is cut off, and the windows are averaged."""
        import torch
        encoded = self.tokenizer(texts, padding=True, truncation=True, max_length=512, stride=64, return_overflowing_tokens=True, return_tensors="pt")
        owners = encoded.pop("overflow_to_sample_mapping")
        parts = []
        for start in range(0, len(owners), WINDOW_BATCH):
            batch = {k: v[start:start + WINDOW_BATCH].to(self.device) for k, v in encoded.items()}
            parts.append(torch.nn.functional.normalize(self.model(**batch).last_hidden_state[:, 0], dim=-1))
        windows = torch.cat(parts)
        return torch.stack([windows[owners.to(self.device) == i].mean(0) for i in range(len(texts))])

    def _query(self, texts):
        if self.kind == "images":
            inputs = self.processor.tokenizer(texts, padding="max_length", max_length=64, truncation=True, return_tensors="pt").to(self.device)
            return features(self.model.get_text_features(**inputs))
        inputs = self.processor.tokenizer(texts, padding=True, truncation=True, return_tensors="pt").to(self.device)
        return features(self.model.get_text_features(**inputs))

    def _images(self, paths):
        from PIL import Image
        pictures = []
        for path in paths:
            with Image.open(path) as source:
                pictures.append(source.convert("RGB"))
        inputs = self.processor(images=pictures, return_tensors="pt").to(self.device)
        return features(self.model.get_image_features(**inputs))

    def _audio(self, clips):
        from .audio import clip_samples
        rate = self.processor.feature_extractor.sampling_rate
        sounds = [clip_samples(c["path"], c["start"], c["end"], rate) for c in clips]
        inputs = self.processor(audio=sounds, sampling_rate=rate, padding=True, return_tensors="pt").to(self.device)
        return features(self.model.get_audio_features(**inputs))
