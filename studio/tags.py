"""Multi-tagging: each tag gets its own yes-or-no probability, so an item can carry any number of tags.

A tag applies when its probability reaches the tag's cutoff. Results keep the raw probabilities, so cutoffs can be changed
or learned from your labels later without scoring anything again.
"""
from __future__ import annotations

DEFAULT_CUTOFF = 0.5
NO_TAGS = "No tags"
LEARN_MINIMUM = 3       # labelled items needed, with at least one example on each side, before a cutoff is learned


def tag_question(instruction, option):
    """The yes-or-no question asked for one tag."""
    detail = f": {option['description']}" if option.get("description") else ""
    return f"{instruction}\n\nTag: {option['label']}{detail}\nDoes this tag apply to TARGET? Judge this tag on its own. Other tags may also apply."


def cutoff_for(label, cutoffs):
    value = (cutoffs or {}).get(label, DEFAULT_CUTOFF)
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else DEFAULT_CUTOFF


def applied(probabilities, options, cutoffs=None):
    """Indexes of the tags that apply, in rubric order."""
    return [i for i, (p, o) in enumerate(zip(probabilities, options)) if p >= cutoff_for(o["label"], cutoffs)]


def tag_text(indices, options):
    return ", ".join(options[i]["label"] for i in indices) or NO_TAGS


def clean_cutoffs(value, options):
    if not isinstance(value, dict):
        raise ValueError("Cutoffs must list a value for each tag.")
    names = {o["label"] for o in options}
    out = {}
    for label, cutoff in value.items():
        if label not in names or isinstance(cutoff, bool) or not isinstance(cutoff, (int, float)) or not 0 <= cutoff <= 1:
            raise ValueError("Each cutoff must be a number from 0 to 1 for a tag in this rubric.")
        out[label] = round(float(cutoff), 4)
    return out


def counts(pairs, cutoff):
    """(true positives, false positives, false negatives) for [(probability, truly applies)]."""
    tp = sum(p >= cutoff and truth for p, truth in pairs)
    return tp, sum(p >= cutoff and not truth for p, truth in pairs), sum(p < cutoff and truth for p, truth in pairs)


def f1(pairs, cutoff):
    tp, fp, fn = counts(pairs, cutoff)
    return 2 * tp / (2 * tp + fp + fn) if tp else 0.0


def learn_cutoff(pairs):
    """The cutoff that best matches your labels. Among equal cutoffs, the one nearest the default."""
    values = sorted({p for p, _ in pairs})
    candidates = [DEFAULT_CUTOFF] + [(a + b) / 2 for a, b in zip(values, values[1:])] + [max(0.0, values[0] - 0.01), min(1.0, values[-1] + 0.01)]
    return max(candidates, key=lambda c: (round(f1(pairs, c), 9), -abs(c - DEFAULT_CUTOFF)))


def learn(rows, options, current=None):
    """Cutoffs learned from labelled rows [{"probabilities", "tags": indices you chose}], with the evidence behind each."""
    cutoffs, report = dict(current or {}), []
    for i, option in enumerate(options):
        pairs = [(r["probabilities"][i], i in r["tags"]) for r in rows]
        positives, before = sum(truth for _, truth in pairs), cutoff_for(option["label"], current)
        entry = {"tag": option["label"], "labelled": len(pairs), "positives": positives, "negatives": len(pairs) - positives, "before": before, "cutoff": before, "learned": False}
        if len(pairs) >= LEARN_MINIMUM and 0 < positives < len(pairs):
            value = round(learn_cutoff(pairs), 4)
            entry.update(cutoff=value, learned=True, f1_before=f1(pairs, before), f1_after=f1(pairs, value))
            cutoffs[option["label"]] = value
        report.append(entry)
    return cutoffs, report


def jaccard(a, b):
    """How much two tag sets overlap, from 0 to 1. Two empty sets match."""
    a, b = set(a), set(b)
    return 1.0 if not a and not b else len(a & b) / len(a | b)
