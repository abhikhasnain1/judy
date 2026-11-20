"""The file library: every imported source, named groups, and combining several sources into one to judge.

Imported sources stay in documents/. library.json keeps a small index, so listing never reads whole documents, plus
the groups. Removing a file only hides it, because saved runs still point to it.
"""
from __future__ import annotations

import bisect
import copy
import hashlib
import json
import threading
import time
import uuid
from pathlib import Path

from .documents import assemble

KINDS = ('text', 'data', 'images', 'video', 'audio')
KIND_NAMES = {'text': 'documents', 'data': 'data files', 'images': 'image sets', 'video': 'videos', 'audio': 'audio files'}


def kind_of(doc):
    return 'data' if doc.get('structured') else doc.get('modality', 'text')


def describe(doc, created):
    kind, items = kind_of(doc), doc.get('items') or []
    entry = {'name': doc['name'], 'kind': kind, 'created': created, 'hidden': False}
    if kind == 'text':
        entry.update(count=doc.get('words', 0), unit='words')
    elif kind == 'data':
        entry.update(count=doc.get('record_count', len(doc.get('blocks', []))), unit='records')
    elif kind == 'audio':
        entry.update(count=len(items), unit='clips', duration=doc.get('duration', 0), peaks=(doc.get('files') or [{}])[0].get('peaks', [])[::4])
    else:
        entry.update(count=len(items), unit='frames' if kind == 'video' else 'images', thumbs=[i['image'] for i in items[:4]])
        if kind == 'video':
            entry['duration'] = doc.get('duration', 0)
    return entry


def combined_id(ids):
    return hashlib.sha256('\n'.join(ids).encode()).hexdigest()[:32]


def combine(docs, name):
    """One source made of several of the same kind, in the order given."""
    kinds = {kind_of(d) for d in docs}
    if len(kinds) != 1:
        raise ValueError('Choose files of one kind to judge together.')
    kind = kinds.pop()
    if kind in ('text', 'data'):
        blocks, parts, at = [], [], 0
        for doc in docs:
            start = at
            for block in doc['blocks']:
                blocks.append({k: v for k, v in block.items() if k not in ('start', 'end', 'page')})
                at += len(block['text'].strip()) + 2
            parts.append({'name': doc['name'], 'start': start, 'end': at - 2})
        out = assemble(name, blocks)
        out['parts'] = parts
        if kind == 'data':
            fields = list(dict.fromkeys(f for doc in docs for f in doc.get('fields', [])))
            out.update(structured=True, fields=fields, record_count=sum(d.get('record_count', len(d['blocks'])) for d in docs))
        return out
    items, files, offset = [], [], 0.0
    timed = kind in ('video', 'audio')
    for doc in docs:
        for item in doc['items']:
            moved = {**copy.deepcopy(item), 'name': f"{doc['name']} · {item['name']}"}
            if timed:
                moved['timestamp'] = item.get('timestamp', 0) + offset
            if kind == 'audio':
                moved['file'] = item.get('file', 0) + len(files)
                moved['name'] = item['name'] if item['name'].startswith(Path(doc['name']).stem) else moved['name']
            items.append(moved)
        files += copy.deepcopy(doc.get('files') or [])
        offset += doc.get('duration') or 0
    out = {'name': name, 'modality': kind, 'items': items, 'words': 0, 'text': '', 'blocks': [], 'paginated': False}
    if timed:
        out['duration'] = offset
    if kind == 'audio':
        out['files'] = files
    return out


def source_of(parts, start):
    """The name of the source a text position came from."""
    starts = [p['start'] for p in parts]
    return parts[max(0, bisect.bisect_right(starts, start) - 1)]['name']


class FileLibrary:
    def __init__(self, root):
        self.documents = Path(root) / 'documents'
        self.path = Path(root) / 'library.json'
        self.lock = threading.RLock()
        data = json.loads(self.path.read_text(encoding='utf-8')) if self.path.exists() else {}
        self.files, self.groups = data.get('files', {}), data.get('groups', [])

    def _write(self):
        tmp = self.path.with_suffix('.tmp')
        tmp.write_text(json.dumps({'version': 1, 'files': self.files, 'groups': self.groups}, ensure_ascii=False), encoding='utf-8')
        tmp.replace(self.path)

    def sync(self):
        """Index any source added since the last look."""
        changed = False
        with self.lock:
            for path in self.documents.glob('*.json'):
                if path.stem in self.files:
                    continue
                try:
                    doc = json.loads(path.read_text(encoding='utf-8'))
                except (ValueError, OSError):
                    continue
                self.files[path.stem] = {'combined': True} if doc.get('source_ids') else describe(doc, path.stat().st_mtime)
                changed = True
            if changed:
                self._write()

    def listing(self, runs):
        self.sync()
        with self.lock:
            files = [{'id': id, **entry, 'runs': runs.get(id, 0)} for id, entry in self.files.items() if not entry.get('combined') and not entry.get('hidden')]
            shown = {f['id'] for f in files}
            groups = [{**g, 'files': [f for f in g['files'] if f in shown]} for g in self.groups]
        return {'files': sorted(files, key=lambda f: f['created'], reverse=True), 'groups': groups}

    def _entry(self, id):
        if id not in self.files:
            self.sync()
        entry = self.files.get(id)
        if not entry or entry.get('combined'):
            raise ValueError('That file is no longer in the library.')
        return entry

    def rename(self, id, name):
        name = str(name or '').strip()
        if not name or len(name) > 160:
            raise ValueError('Give the file a name up to 160 characters.')
        with self.lock:
            self._entry(id)['name'] = name
            self._write()

    def name_of(self, id):
        """The name this file has in the library, if it was given one there; None otherwise."""
        with self.lock:
            entry = self.files.get(id)
            return entry.get('name') if entry and not entry.get('combined') else None

    def hide(self, id):
        with self.lock:
            self._entry(id)['hidden'] = True
            for group in self.groups:
                group['files'] = [f for f in group['files'] if f != id]
            self._write()

    def save_group(self, payload):
        name = str(payload.get('name') or '').strip()
        if not name or len(name) > 80:
            raise ValueError('Give the group a name up to 80 characters.')
        files = list(dict.fromkeys(payload.get('files') or []))
        with self.lock:
            for id in files:
                self._entry(id)
            group = next((g for g in self.groups if g['id'] == payload.get('id')), None)
            if any(g is not group and g['name'].casefold() == name.casefold() for g in self.groups):
                raise ValueError('A group already uses that name.')
            if group is None:
                group = {'id': uuid.uuid4().hex, 'created': time.time()}
                self.groups.append(group)
            group.update(name=name, files=files)
            self._write()
            return copy.deepcopy(group)

    def delete_group(self, id):
        with self.lock:
            self.groups = [g for g in self.groups if g['id'] != id]
            self._write()

    def resolve(self, ids, name, load, store):
        """The source to judge for these files: the file itself, or one combined source."""
        ids = list(dict.fromkeys(ids or []))
        if not ids:
            raise ValueError('Choose at least one file.')
        with self.lock:
            for id in ids:
                self._entry(id)
            kinds = {self.files[id]['kind'] for id in ids}
        if len(kinds) > 1:
            raise ValueError('Choose files of one kind to judge together.')
        docs = [{**load(id), 'name': self.files[id]['name']} for id in ids]
        if len(docs) == 1:
            return docs[0]
        merged = combine(docs, str(name or f'{len(docs)} {KIND_NAMES[kinds.pop()]}')[:160])
        merged.update(id=combined_id(ids), source_ids=ids)
        store(merged)
        return merged
