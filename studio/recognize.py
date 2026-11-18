"""Finding named kinds of things in text, computed in the model worker with GLiNER.

The model only reads the first few hundred words it is given, so long passages are read in overlapping windows.
Every position is saved as a character offset into the passage.
"""
from __future__ import annotations

import gc
import json
import re
import sys
from pathlib import Path

FLOOR = 0.2             # weaker guesses than this are never kept. The screen's cutoff works upward from here.
MAX_SPANS = 300
WINDOW = 250            # words per window, leaving the model room for the names being looked for
SHARED = 30             # words each window repeats from the one before, so nothing is cut in half
BATCH = 8
WORD = re.compile(r"\w+(?:[-_]\w+)*|\S")
PRONOUNS = frozenset("""i me my mine myself we us our ours ourselves you your yours yourself yourselves he him his himself she her hers herself
it its itself they them their theirs themselves who whom whose someone somebody anyone anybody everyone everybody no one nobody""".replace("no one", "no_one").split()) | {"no one"}


def wanted(text, name):
    """The model counts pronouns as people. Leave them out unless pronouns are what was asked for."""
    return "pronoun" in name or text.strip().casefold() not in PRONOUNS


def windows(text):
    """The (start, end) character ranges to read, in order."""
    words = [(m.start(), m.end()) for m in WORD.finditer(text)]
    out, at = [], 0
    while at < len(words):
        last = min(at + WINDOW, len(words))
        out.append((words[at][0], words[last - 1][1]))
        if last == len(words):
            break
        at = last - SHARED
    return out


def overlaps(a, b):
    return a["start"] < b["end"] and b["start"] < a["end"]


def tidy(spans):
    """Keep the strongest wherever one kind of thing was found several times in the same place."""
    kept = []
    for span in sorted(spans, key=lambda s: (-s["score"], s["start"])):
        if not any(k["n"] == span["n"] and overlaps(k, span) for k in kept):
            kept.append(span)
    return sorted(kept[:MAX_SPANS], key=lambda s: (s["start"], s["end"], s["n"]))


class Recognizer:
    def __init__(self, root):
        self.root, self.model, self.device = Path(root), None, None

    def unload(self):
        self.model = None
        gc.collect()
        if "torch" in sys.modules:
            import torch
            if torch.cuda.is_available():
                torch.cuda.empty_cache()

    def _load(self):
        if self.model is not None:
            return
        import torch
        from gliner import GLiNER
        folder = (self.root / "gliner-medium").resolve()
        if not (folder / "ready.json").exists():
            raise ValueError("Download GLiNER first.")
        # The model's settings name its tokenizer online. Point them at the copy saved beside the model.
        path, encoder = folder / "gliner_config.json", str(folder / "encoder")
        config = json.loads(path.read_text(encoding="utf-8"))
        if config.get("model_name") != encoder:
            path.write_text(json.dumps({**config, "model_name": encoder}, indent=2), encoding="utf-8")
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.model = GLiNER.from_pretrained(str(folder), local_files_only=True).eval().to(self.device)

    def _read(self, texts, names):
        import torch
        size = BATCH
        while True:
            try:
                return self.model.inference(texts, names, threshold=FLOOR, flat_ner=False, multi_label=True, batch_size=size)
            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
                if size == 1:
                    raise
                size //= 2

    def find(self, texts, names):
        """For each passage: everything found, as {"n", "score", "start", "end"}."""
        self._load()
        places = [(k, start, end) for k, text in enumerate(texts) for start, end in windows(text)]
        found = [[] for _ in texts]
        if places:
            number = {name: n for n, name in enumerate(names)}
            answers = self._read([texts[k][start:end] for k, start, end in places], names)
            for (k, start, _), answer in zip(places, answers):
                found[k] += [{"n": number[a["label"]], "score": round(float(a["score"]), 4), "start": start + a["start"], "end": start + a["end"]} for a in answer if wanted(texts[k][start + a["start"]:start + a["end"]], a["label"])]
        return [{"spans": tidy(spans)} for spans in found]
