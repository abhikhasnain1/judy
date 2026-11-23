"""Finding models for this computer.

Judy can run a fixed set of model families (see catalog.ADAPTERS). This module lists the models in those families,
groups them by what they do in Judy, and works out whether each one fits this computer: its graphics card, memory and
free disk space.

Two sources, both optional and both off until the person turns model discovery on:
- Judy's model list (model_catalog.json): the families Judy runs, what each is for, and the models tried with Judy.
  A copy ships with Judy; with discovery on, Judy also reads the newest copy from its public repository.
- Hugging Face's public model listing: newer and popular models in the same families, with their size, licence,
  downloads and last update.

Only public model listings are requested. No file, item, rubric or result is sent. With discovery off, Judy shows the
models list it shipped with and whatever it found the last time discovery was on.

A model is only offered when Judy can run it safely: plain safetensors weights, no code supplied by the model, not
gated, an architecture its family recognises, and not a quantized format Judy does not load.
"""
from __future__ import annotations

import json
import math
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .catalog import ADAPTERS, CATALOG

SETTING = "model_discovery"
HF_API = "https://huggingface.co/api/models"
LIST_URL = "https://raw.githubusercontent.com/abhikhasnain1/judy/main/studio/model_catalog.json"
OFF_MESSAGE = ("Finding models online is off. Turn it on to look up public model listings; "
               "Judy sends only model searches, never your files.")
BUNDLED = Path(__file__).with_name("model_catalog.json")
CACHE = "discovery.json"
GB = 1024 ** 3
EXPAND = ["safetensors", "downloads", "likes", "lastModified", "createdAt", "tags", "gated", "config", "cardData",
          "pipeline_tag", "trendingScore", "library_name"]
# Formats and flags Judy does not load: code supplied by the model, and quantized or converted weights.
UNSUPPORTED_TAGS = {"custom_code", "gguf", "awq", "gptq", "exl2", "mlx", "bitsandbytes", "4-bit", "8-bit", "onnx-only"}
LLM_LIMIT = 9e9          # language models above this size are impractical on a desktop computer
BYTES = {"F64": 8, "F32": 4, "BF16": 2, "F16": 2, "F8_E4M3": 1, "F8_E5M2": 1, "I64": 8, "I32": 4, "I16": 2, "I8": 1,
         "U8": 1, "BOOL": 1}
ARCHITECTURES = {"knowline": ("qwen3_5",), "gliclass": ("gliclass",), "gliclass_vl": ("gliclass",),
                 "clip": ("clip", "siglip", "siglip2"), "clap": ("clap",),
                 "nli": ("deberta", "deberta-v2", "roberta", "bart", "bert", "modernbert", "xlm-roberta")}


def allowed(data_root):
    try:
        settings = json.loads((Path(data_root) / "settings.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    return isinstance(settings, dict) and settings.get(SETTING) is True


def require_allowed(data_root):
    if not allowed(data_root):
        raise ValueError(OFF_MESSAGE)


# --- Judy's model list ------------------------------------------------------------------------------------------
def valid_list(value):
    """A model list is usable when every family names a known adapter and a known category."""
    if not isinstance(value, dict) or not isinstance(value.get("categories"), list) or not isinstance(value.get("families"), list):
        return False
    cats = {c.get("key") for c in value["categories"] if isinstance(c, dict)}
    for f in value["families"]:
        if not isinstance(f, dict) or f.get("adapter") not in ADAPTERS or f.get("category") not in cats:
            return False
        if not isinstance(f.get("queries", []), list) or not isinstance(f.get("picks", []), list):
            return False
    return True


def model_list(data_root, fetch=None):
    """The newest usable list: the copy read from Judy's repository (with discovery on), else the saved or shipped one."""
    saved = Path(data_root) / "model-list.json"
    if fetch is not None:
        try:
            remote = fetch(LIST_URL)
            if valid_list(remote) and remote.get("version", 0) >= _version(BUNDLED):
                saved.parent.mkdir(parents=True, exist_ok=True)
                tmp = saved.with_suffix(".tmp")
                tmp.write_text(json.dumps(remote, indent=1), encoding="utf-8")
                tmp.replace(saved)
        except Exception:
            pass                                    # the shipped list still works
    for path in (saved, BUNDLED):
        try:
            value = json.loads(path.read_text(encoding="utf-8"))
            if valid_list(value) and (path == BUNDLED or value.get("version", 0) >= _version(BUNDLED)):
                return value
        except (OSError, ValueError):
            continue
    raise ValueError("Judy's model list is missing. Reinstall Judy.")


def _version(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8")).get("version", 0)
    except (OSError, ValueError):
        return 0


# --- Reading Hugging Face listings ---------------------------------------------------------------------------------
def _http_json(url, params=None):
    import requests
    response = requests.get(url, params=params, timeout=20, headers={"User-Agent": "Judy model discovery"})
    response.raise_for_status()
    return response.json()


def search(params, sort, limit=30, get=_http_json):
    query = [(k, v) for k, v in params.items()] + [("sort", sort), ("direction", "-1"), ("limit", str(limit))]
    query += [("expand[]", e) for e in EXPAND]
    rows = get(HF_API, query)
    return rows if isinstance(rows, list) else []


def _vision(config):
    text = json.dumps(config or {})[:200000]
    return "vision_start" in text or "image_pad" in text


def family_of(row, family):
    """Whether a listed model belongs to this family and is safe for Judy to download and load."""
    tags = {str(t).lower() for t in row.get("tags") or []}
    if tags & UNSUPPORTED_TAGS or "safetensors" not in tags:
        return False
    if row.get("gated") not in (False, None, "false"):
        return False
    config = row.get("config") or {}
    kind = str(config.get("model_type", "")).lower()
    adapter = family["adapter"]
    match = family.get("match")
    if match and not re.search(match, row.get("id", ""), re.I):
        return False
    if adapter == "llm":
        architectures = [str(a) for a in config.get("architectures") or []]
        total = (row.get("safetensors") or {}).get("total") or 0
        return (any(a.endswith(("ForCausalLM", "ForConditionalGeneration")) for a in architectures)
                and 0 < total <= LLM_LIMIT and "conversational" in tags)
    if kind not in ARCHITECTURES.get(adapter, ()):
        return False
    if adapter == "gliclass":
        return not _vision(config)
    if adapter == "gliclass_vl":
        return _vision(config)
    return True


def weights(row):
    """Parameters, the size of the weight files, and their precision, from the listing."""
    st = row.get("safetensors") or {}
    params = st.get("parameters") or {}
    total = st.get("total") or sum(params.values()) or 0
    size = sum(n * BYTES.get(str(d).upper(), 2) for d, n in params.items()) if params else total * 2
    precision = max(params, key=params.get) if params else None
    return total, size, precision


# --- Fitting a model to this computer --------------------------------------------------------------------------------
def fit(total, size, profile, adapter):
    """How a model would run here: on the graphics card, on the processor, slowly, or not at all."""
    gpu, memory, disk = profile.get("gpu"), profile.get("memory_gb"), profile.get("free_disk_gb")
    if not total:
        return {"level": "unknown", "label": "Size not listed", "detail": "Hugging Face doesn't list this model's size."}
    disk_need = size * 1.05 / GB
    gpu_need = total * 2 * 1.25 / GB + 0.6          # bfloat16 on a graphics card, plus working memory
    cpu_need = total * 4 * 1.2 / GB + 1.0           # 32-bit on the processor
    if disk is not None and disk < disk_need:
        return {"level": "no", "label": "Not enough disk space",
                "detail": f"Needs about {_gb(disk_need)} free; {profile.get('drive') or 'the data drive'} has {_gb(disk)}."}
    if gpu and gpu.get("memory_gb", 0) >= gpu_need:
        return {"level": "gpu", "label": "Runs on your graphics card",
                "detail": f"Needs about {_gb(gpu_need)} of graphics memory; {gpu['name']} has {_gb(gpu['memory_gb'])}."}
    if memory is not None and memory < cpu_need:
        need = f"about {_gb(gpu_need)} of graphics memory or {_gb(cpu_need)} of memory"
        return {"level": "no", "label": "Too large for this computer", "detail": f"Needs {need}; this computer has {_gb(memory)} of memory."}
    if total <= 6e8:
        return {"level": "cpu", "label": "Runs well on the processor", "detail": f"Small enough to run without a graphics card (about {_gb(cpu_need)} of memory)."}
    return {"level": "slow", "label": "Runs, but slowly", "detail": f"Fits in memory (about {_gb(cpu_need)}), but without a graphics card that fits it, judging is slow."}


def _gb(v):
    return f"{v:.1f} GB" if v < 10 else f"{round(v)} GB"


def size_label(size):
    return "—" if not size else f"{size / 1e6:.0f} MB" if size < 1e9 else f"{size / 1e9:.1f} GB"


def params_label(total):
    if not total:
        return "—"
    return f"{total / 1e9:.1f}B parameters" if total >= 1e9 else f"{round(total / 1e6)}M parameters"


def record(row, family, profile, tried, installed_ids):
    total, size, precision = weights(row)
    card = row.get("cardData") or {}
    licence = card.get("license") or next((t[8:] for t in row.get("tags") or [] if str(t).startswith("license:")), None)
    model_id = row["id"]
    return {"id": model_id, "name": model_id.split("/", 1)[-1], "author": model_id.split("/", 1)[0], "family": family["key"],
            "family_name": family["name"], "adapter": family["adapter"], "category": family["category"],
            "handles": ADAPTERS[family["adapter"]]["modalities"], "params": total, "params_label": params_label(total),
            "size": size, "size_label": size_label(size), "precision": precision, "licence": licence,
            "downloads": row.get("downloads") or 0, "likes": row.get("likes") or 0, "trending": row.get("trendingScore") or 0,
            "updated": row.get("lastModified"), "created": row.get("createdAt"), "tried": model_id in tried,
            "note": (tried.get(model_id) or {}).get("note"), "rank": (tried.get(model_id) or {}).get("rank", 0), "installed": model_id in installed_ids,
            "fit": fit(total, size, profile, family["adapter"]), "url": "https://huggingface.co/" + model_id}


def score(m):
    """Order within a category: models tried with Judy first, then what fits, then popularity and recent activity."""
    fit_rank = {"gpu": 3, "cpu": 3, "slow": 1, "unknown": 0, "no": -5}[m["fit"]["level"]]
    return (m["tried"] * 4 + m.get("rank", 0) * 1.5 + fit_rank + math.log10(1 + m["downloads"]) * .6 + math.log10(1 + m["likes"]) * .4
            + min(m["trending"], 50) / 25)


def look_up(listing, profile, installed_ids, get=_http_json, now=None):
    """Ask Hugging Face for each family's models, in parallel, and keep those Judy can run."""
    tried = {p["id"]: p for f in listing["families"] for p in f.get("picks", [])}
    jobs = [(f, q, sort) for f in listing["families"] for q in f.get("queries", []) for sort in ("downloads", "trendingScore")]
    found, errors = {}, []

    def run(job):
        family, query, sort = job
        try:
            return family, search(query, sort, get=get), None
        except Exception as exc:                     # one family failing must not hide the others
            return family, [], f"{family['name']}: {exc.__class__.__name__}"
    with ThreadPoolExecutor(max_workers=6) as pool:
        for family, rows, error in pool.map(run, jobs):
            if error:
                errors.append(error)
            for row in rows:
                if isinstance(row, dict) and row.get("id") and row["id"] not in found and family_of(row, family):
                    found[row["id"]] = record(row, family, profile, tried, installed_ids)
    # Models tried with Judy stay listed even when a search doesn't return them.
    missing = [(f, p["id"]) for f in listing["families"] for p in f.get("picks", []) if p["id"] not in found]
    for family, model_id in missing:
        try:
            row = get(f"{HF_API}/{model_id}", [("expand[]", e) for e in EXPAND])
            if isinstance(row, dict) and row.get("id"):
                found[model_id] = record(row, family, profile, tried, installed_ids)
        except Exception as exc:
            errors.append(f"{model_id}: {exc.__class__.__name__}")
    return {"checked": now or time.time(), "models": sorted(found.values(), key=score, reverse=True), "errors": sorted(set(errors))}


def offline_models(listing, profile, installed_ids):
    """Without a lookup: the models tried with Judy, with the sizes recorded in the list."""
    out = []
    for family in listing["families"]:
        for pick in family.get("picks", []):
            row = {"id": pick["id"], "safetensors": {"total": pick.get("params", 0), "parameters": {pick.get("precision", "BF16"): pick.get("params", 0)}},
                   "cardData": {"license": pick.get("licence")}, "downloads": 0, "likes": 0}
            out.append(record(row, family, profile, {p["id"]: p for p in family.get("picks", [])}, installed_ids))
    return sorted(out, key=score, reverse=True)


def recommendations(models, categories):
    """For each category, the best model that runs well here: tried with Judy first, then the most used."""
    best = {}
    for c in categories:
        fitting = [m for m in models if m["category"] == c["key"] and m["fit"]["level"] in ("gpu", "cpu")]
        if fitting:
            best[c["key"]] = max(fitting, key=lambda m: (m.get("rank", 0), score(m)))["id"]
    return best


def discover(data_root, profile, installed_ids, refresh=False, get=_http_json):
    """What the Find models window shows. With refresh, look things up online (discovery must be on)."""
    root = Path(data_root)
    cache = root / CACHE
    if refresh:
        require_allowed(root)
        listing = model_list(root, fetch=lambda url: get(url))
        result = look_up(listing, profile, installed_ids, get=get)
        cache.parent.mkdir(parents=True, exist_ok=True)
        tmp = cache.with_suffix(".tmp")
        tmp.write_text(json.dumps(result), encoding="utf-8")
        tmp.replace(cache)
    else:
        listing = model_list(root)
        try:
            result = json.loads(cache.read_text(encoding="utf-8"))
            tried = {p["id"]: p for f in listing["families"] for p in f.get("picks", [])}
            for m in result["models"]:              # the computer, the library or Judy's list may have changed since
                m["fit"] = fit(m["params"], m["size"], profile, m["adapter"])
                m["installed"] = m["id"] in installed_ids
                pick = tried.get(m["id"]) or {}
                m.update(tried=bool(pick), note=pick.get("note"), rank=pick.get("rank", 0))
            result["models"].sort(key=score, reverse=True)
        except (OSError, ValueError, KeyError, TypeError):
            result = {"checked": None, "models": offline_models(listing, profile, installed_ids), "errors": []}
    return {"allowed": allowed(root), "profile": profile, "categories": listing["categories"],
            "families": [{k: f[k] for k in ("key", "name", "adapter", "category", "what") if k in f} for f in listing["families"]],
            "models": result["models"], "checked": result.get("checked"), "errors": result.get("errors", []),
            "recommended": recommendations(result["models"], listing["categories"])}


def installed_ids(registry_items):
    return {item.get("id") for item in registry_items.values() if item.get("id")}


def catalog_ids():
    return {item["id"] for item in CATALOG.values()}
