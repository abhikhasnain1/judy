import hashlib
import json
import re
from pathlib import Path

ADAPTERS = {
    'knowline': {'name': 'KnowLine', 'modalities': ['text', 'images', 'video'], 'example': 'PelaAI/KnowLine-4B-Gen5.5', 'limit': 8192},
    'gliclass': {'name': 'GLiClass Edge', 'modalities': ['text'], 'example': 'knowledgator/gliclass-v4-edge', 'limit': 2048},
    'gliclass_vl': {'name': 'GLiClass Vision', 'modalities': ['text', 'images', 'video'], 'example': 'knowledgator/gliclass-v4-2b', 'limit': 8192},
    'clip': {'name': 'CLIP / SigLIP', 'modalities': ['images', 'video'], 'example': 'google/siglip2-base-patch16-224', 'limit': 64},
    'nli': {'name': 'NLI classifier', 'modalities': ['text'], 'example': 'MoritzLaurer/deberta-v3-base-zeroshot-v2.0', 'limit': 512},
    # Any decoder LLM with a chat template, scored the System One way: one pass, label-token probabilities.
    'llm': {'name': 'LLM (System One scoring)', 'modalities': ['text'], 'example': 'Qwen/Qwen3-4B-Instruct-2507', 'limit': 8192},
    # A remote /v1/systemone service; it returns per-option probabilities. Sends item text (and images) to that host.
    'systemone': {'name': 'System One API', 'modalities': ['text', 'images', 'video'], 'example': 'https://host.example/v1/systemone', 'limit': 1000000},
}

SECRET_KEYS = ('api_key',)


def public(info):
    """Registry entry without secrets, plus the host it sends data to (for network engines)."""
    out = {k: v for k, v in info.items() if k not in SECRET_KEYS}
    if info.get('adapter') == 'systemone':
        from urllib.parse import urlsplit
        out['network'] = urlsplit(info.get('url', '')).hostname or info.get('url', '')
        out['has_key'] = bool(info.get('api_key'))
    return out

CATALOG = {
    'knowline': {'id': 'PelaAI/KnowLine-4B-Gen5.5', 'name': 'KnowLine 4B', 'adapter': 'knowline', 'description': 'Rubric scoring', 'download': '9 GB', 'limit': 8192},
    'gliclass': {'id': 'knowledgator/gliclass-v4-edge', 'name': 'GLiClass Edge', 'adapter': 'gliclass', 'description': 'Fast text classification', 'download': '900 MB', 'limit': 2048},
    'gliclass-vl': {'id': 'knowledgator/gliclass-v4-2b', 'name': 'GLiClass Vision 2B', 'adapter': 'gliclass_vl', 'description': 'Text + image classification', 'download': '~5 GB', 'limit': 8192},
    'siglip': {'id': 'google/siglip2-base-patch16-224', 'name': 'SigLIP 2', 'adapter': 'clip', 'description': 'Fast visual matching', 'download': '~800 MB', 'limit': 64},
    'nli': {'id': 'MoritzLaurer/deberta-v3-base-zeroshot-v2.0', 'name': 'DeBERTa Zero-shot', 'adapter': 'nli', 'description': 'Compact text classification', 'download': '~400 MB', 'limit': 512},
}


def _register_endpoint(root, payload):
    from urllib.parse import urlsplit
    url = str(payload.get('url', '')).strip()
    parts = urlsplit(url)
    if parts.scheme not in ('http', 'https') or not parts.hostname:
        raise ValueError('Use a full URL such as https://host.example/v1/systemone.')
    if not parts.path.rstrip('/').endswith('/v1/systemone'):
        url = url.rstrip('/') + '/v1/systemone'
    key_text = str(payload.get('api_key') or '').strip()
    if len(key_text) > 4096:
        raise ValueError('That API key is too long.')
    model = str(payload.get('model') or '').strip()[:200]
    key = 'custom-' + hashlib.sha256(('systemone' + url + model).encode()).hexdigest()[:16]
    item = {'id': '', 'name': str(payload.get('name') or model or parts.hostname)[:80], 'adapter': 'systemone',
            'limit': ADAPTERS['systemone']['limit'], 'description': 'System One API · ' + parts.hostname,
            'download': 'Remote', 'source': 'endpoint', 'url': url, 'model': model, 'api_key': key_text}
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    file = root / 'registry.json'
    values = json.loads(file.read_text()) if file.exists() else {}
    values[key] = item
    tmp = file.with_suffix('.tmp')
    tmp.write_text(json.dumps(values, indent=2), encoding='utf-8')
    tmp.replace(file)
    return key


def installed(info):
    return info.get('source') in ('local', 'endpoint') or (Path(info['path']) / 'ready.json').exists()


def registry(root):
    items = {k: dict(v) for k, v in CATALOG.items()}
    path = Path(root) / 'registry.json'
    if path.exists():
        items.update(json.loads(path.read_text(encoding='utf-8')))
    for key, item in items.items():
        item['modalities'] = ADAPTERS[item['adapter']]['modalities']
        item['path'] = item.get('path') or str(Path(root) / key)
        item['key'] = key
    return items


def register(root, payload):
    adapter = payload.get('adapter')
    if adapter not in ADAPTERS:
        raise ValueError('Choose a supported model family.')
    source = payload.get('source', 'local')
    if adapter == 'systemone' and source != 'endpoint':
        raise ValueError('A System One API is added by its URL.')
    if source == 'endpoint':
        return _register_endpoint(root, payload)
    if source == 'local':
        folder = Path(payload.get('path', '')).resolve()
        if not (folder / 'config.json').is_file() or not list(folder.glob('*.safetensors')):
            raise ValueError('Choose an extracted Hugging Face model folder containing config.json and safetensors weights.')
        config = json.loads((folder / 'config.json').read_text())
        kind = str(config.get('model_type', '')).lower()
        allowed = {'knowline': ('qwen3_5',), 'gliclass': ('gliclass',), 'gliclass_vl': ('gliclass',),
                   'clip': ('clip', 'siglip', 'siglip2'), 'nli': ('deberta', 'deberta-v2', 'roberta', 'bart', 'bert', 'modernbert')}
        if adapter == 'llm':
            architectures = [str(a) for a in config.get('architectures') or []]
            if not any(a.endswith(('ForCausalLM', 'ForConditionalGeneration')) for a in architectures):
                raise ValueError(f'This folder is not a decoder language model (architectures: {", ".join(architectures) or "none"}).')
        elif kind not in allowed[adapter]:
            raise ValueError(f'This folder has architecture {kind!r}, incompatible with {ADAPTERS[adapter]["name"]}.')
        identity = str(folder)
    elif source == 'hub':
        identity = str(payload.get('repo', '')).strip()
        if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', identity):
            raise ValueError('Use a model ID such as organization/model-name.')
    else:
        raise ValueError('Choose a local folder or Hugging Face repository.')
    key = 'custom-' + hashlib.sha256((adapter + identity).encode()).hexdigest()[:16]
    item = {'id': identity if source == 'hub' else '', 'name': str(payload.get('name') or Path(identity).name)[:80],
            'adapter': adapter, 'limit': ADAPTERS[adapter]['limit'], 'description': ADAPTERS[adapter]['name'],
            'download': 'Local folder' if source == 'local' else 'Download', 'source': source}
    if source == 'local':
        item['path'] = str(folder)
    root = Path(root)
    root.mkdir(parents=True, exist_ok=True)
    file = root / 'registry.json'
    values = json.loads(file.read_text()) if file.exists() else {}
    values[key] = item
    tmp = file.with_suffix('.tmp')
    tmp.write_text(json.dumps(values, indent=2), encoding='utf-8')
    tmp.replace(file)
    return key
