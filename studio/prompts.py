"""Shows exactly what an engine is sent for a rubric, and where each piece of the text came from.

Every rubric field is wrapped in invisible markers and passed through the engine's real prompt code. The markers
survive into the output, which says which field produced which words. The same config is also rendered without
markers: if removing the markers does not give identical text, the preview shows the unmarked text instead, so what
is displayed is never an approximation.
"""
from __future__ import annotations

import base64
import copy
import json
import re
import tempfile
import wave
from pathlib import Path

from .chat import messages_for, tag_configs
from .endpoint import request_body
from .models import EXAMPLE_ADAPTERS, decoder_question, gliclass_examples, nli_hypothesis, rubric_inputs, visual_prompts

OPEN, SPLIT, CLOSE = "", "", ""
MARKS = re.compile(f"{OPEN}([^{SPLIT}]*){SPLIT}(.*?){CLOSE}", re.S)
IMAGE_BYTES = b"judy-preview-image"
IMAGE_DATA = base64.b64encode(IMAGE_BYTES).decode()
IMAGE_TEXT = "[the image is attached here]"
AUDIO_TEXT = "[the audio clip is attached here]"
EMPTY_QUESTION = "Your question will appear here."
DECODERS = ("knowline", "llm")
NETWORK = ("systemone", "openai")


def tag(field, text):
    return f"{OPEN}{field}{SPLIT}{text}{CLOSE}"


def unmark(text):
    return MARKS.sub(lambda m: m.group(2), text)


def segments(text):
    """Split marked text into runs: {"kind": instructions | label | description | example | item | context | image |
    system (Judy's own wording) | empty (a field not filled in yet), "text"}."""
    out, at = [], 0
    for match in MARKS.finditer(text):
        if match.start() > at:
            out.append({"kind": "system", "text": text[at:match.start()]})
        field = match.group(1)
        out.append({"kind": "empty" if field.startswith("empty") else field.split(":")[0], "field": field, "text": match.group(2)})
        at = match.end()
    if at < len(text):
        out.append({"kind": "system", "text": text[at:]})
    return out


def draft(config):
    """A rubric still being written: every field is present, even if it is blank."""
    c = copy.deepcopy(config)
    c["instructions"] = str(c.get("instructions") or "")
    c["mode"] = c.get("mode") if c.get("mode") in ("ordinal", "categories", "tags") else "ordinal"
    options = [o for o in (c.get("options") or []) if isinstance(o, dict)]
    while len(options) < 2:
        options.append({"label": "", "description": ""})
    c["options"] = [{**o, "label": str(o.get("label") or ""), "description": str(o.get("description") or "")} for o in options]
    return c


def plain_config(config):
    """Blank fields get visible stand-ins so the preview always has its final shape."""
    c = copy.deepcopy(config)
    c["instructions"] = c["instructions"] or EMPTY_QUESTION
    for i, o in enumerate(c["options"]):
        o["label"] = o["label"] or f"Label {i + 1}"
    return c


def marked_config(config, plain):
    c = copy.deepcopy(plain)
    c["instructions"] = tag("instructions" if config["instructions"] else "empty:instructions", plain["instructions"])
    for i, (o, source) in enumerate(zip(c["options"], config["options"])):
        o["label"] = tag(f"label:{i}" if source["label"] else f"empty:label:{i}", o["label"])
        if o["description"]:
            o["description"] = tag(f"description:{i}", o["description"])
    # An example's label must stay equal to its option's label for the engine to match them.
    fields = {o["label"].casefold(): MARKS.match(marked["label"]).group(1) for o, marked in zip(plain["options"], c["options"])}
    for i, e in enumerate(c.get("examples") or []):
        e["text"] = tag(f"example:{i}", e["text"])
        if e.get("tags") is not None:
            e["tags"] = [tag(fields[t.casefold()], t) if t.casefold() in fields else t for t in e["tags"]]
        if e["label"].casefold() in fields:
            e["label"] = tag(fields[e["label"].casefold()], e["label"])
    return c


def _json(value):
    return json.dumps(value, indent=2, ensure_ascii=False)


def _message_text(message):
    content = message["content"]
    if isinstance(content, str):
        return content
    return "\n".join(part.get("text") or tag("audio", AUDIO_TEXT) if part["type"] == "input_audio" or part.get("text") else tag("image", IMAGE_TEXT) for part in content)


def blocks_for(info, config, item):
    """[(title, text)] for one engine, built by the code that engine uses to score."""
    adapter = info["adapter"]
    parameters = config.get("provider") or {}
    if adapter == "openai":
        if config["mode"] == "tags":
            return [(f"Question for tag {i + 1}", "\n".join(_message_text(m) for m in messages_for(item, q, False))) for i, q in enumerate(tag_configs(config))]
        return [(m["role"].capitalize() + " message", _message_text(m)) for m in messages_for(item, config, False)]
    if adapter == "systemone":
        call = parameters.get("call", {})
        body = _json(request_body(item, config, info.get("dialect", "systemone"), call.get("model") or info.get("model"), call.get("resolution")))
        return [("Request body", body.replace(IMAGE_DATA, tag("image", IMAGE_TEXT)))]
    image = item.get("image")
    instruction, state, labels, examples = rubric_inputs(config, item.get("text", ""), item.get("context", ""), adapter, image)
    target = tag("audio", AUDIO_TEXT) if item.get("audio") else tag("image", IMAGE_TEXT) if image else state
    if adapter in DECODERS:
        return [("Questions, one per tag" if config["mode"] == "tags" else "Question", _json(decoder_question(config, instruction, labels))), ("Item", target)]
    if adapter in ("clip", "clap"):
        return [("One text prompt per label", "\n".join(visual_prompts(config, labels))), ("Compared with", target)]
    if adapter == "nli":
        hypothesis = nli_hypothesis(config, parameters)
        return [("Premise", target), ("One hypothesis per label", "\n".join(hypothesis.format(label) for label in labels))]
    prompt = parameters.get("call", {}).get("prompt") or instruction
    out = [("Instruction", prompt), ("Labels", "\n".join(labels))]
    few_shot = gliclass_examples(examples, labels, parameters)
    if few_shot:
        out.append(("Examples", "\n".join(f"{e['text']}\n  -> {', '.join(e['labels'])}" for e in few_shot)))
    return out + [("Item", target)]


NOTES = {
    "knowline": "KnowLine reads short items twice, so the item can appear two times in its final prompt.",
    "openai": "Judy asks for a single letter. If the service supports it, Judy also starts the reply with \"Answer:\".",
    "systemone": "Your API key travels in a request header and is never part of this body.",
    "clip": "This engine compares the image with each line. It cannot use labelled examples.",
    "clap": "This engine compares the sound with each line. It cannot use labelled examples.",
    "nli": "This engine tests each line against the item. It cannot use labelled examples.",
    "gliclass": "These fields go to GLiClass's own classification format.",
    "gliclass_vl": "These fields go to GLiClass's own classification format.",
}


def uses_examples(adapter, image=False):
    return adapter in EXAMPLE_ADAPTERS and not (image and adapter not in NETWORK)


def preview(info, config, item, examples):
    """Everything the rubric workspace shows for one engine. `examples` are those the engine would receive."""
    source = draft(config)
    source["examples"] = copy.deepcopy(examples)
    plain = plain_config(source)
    item = {"text": str(item.get("text") or ""), "context": str(item.get("context") or ""), "image": bool(item.get("image")), "audio": bool(item.get("audio"))}
    marked_item = {"text": tag("item", item["text"]), "context": tag("context", item["context"]) if item["context"] else ""}
    with tempfile.TemporaryDirectory(prefix="judy-preview-") as folder:
        image = None
        if item["image"]:
            image = Path(folder) / "item.jpg"
            image.write_bytes(IMAGE_BYTES)
        path = str(image) if image else None
        clip = None
        if item["audio"]:
            sound = Path(folder) / "item.wav"
            with wave.open(str(sound), "wb") as out:
                out.setnchannels(1), out.setsampwidth(2), out.setframerate(24000), out.writeframes(b"\0\0" * 240)
            clip = {"path": str(sound), "start": 0, "end": .01}
        expected = blocks_for(info, plain, {**item, "image": path, "audio": clip})
        shown = blocks_for(info, marked_config(source, plain), {**item, **marked_item, "image": path, "audio": clip})
    faithful = [unmark(text) for _, text in shown] == [unmark(text) for _, text in expected]
    blocks = [{"title": title, "segments": segments(text if faithful else other)}
              for (title, text), (_, other) in zip(shown, expected)]
    adapter = info["adapter"]
    return {"format": {"systemone": "request", "openai": "messages"}.get(adapter, "template" if adapter in DECODERS else "fields"),
            "exact": adapter not in DECODERS, "faithful": faithful, "blocks": blocks, "note": NOTES.get(adapter, ""),
            "examples_supported": uses_examples(adapter, item["image"] or item["audio"])}


def template_request(config, item, examples):
    """The two renderings a local language model's chat template needs: with and without field markers."""
    source = draft(config)
    source["examples"] = copy.deepcopy(examples)
    plain = plain_config(source)
    text, context = str(item.get("text") or ""), str(item.get("context") or "")
    return {"plain": {"config": plain, "text": text, "context": context},
            "marked": {"config": marked_config(source, plain), "text": tag("item", text), "context": tag("context", context) if context else ""}}


def template_block(rendered, tags=False):
    text = rendered["marked"] if unmark(rendered["marked"]) == rendered["plain"] else rendered["plain"]
    return {"title": "Final prompt for the first tag. Each tag is asked the same way." if tags else "Final prompt", "segments": segments(text)}
