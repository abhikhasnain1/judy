"""Explicit, download-only setup. No user documents are read by this process."""
import argparse
import json
import os
import time
from pathlib import Path


def retry(operation, phase, report, attempts=5):
    """Cover metadata and file transfer; fail promptly on non-transient HTTP errors."""
    for attempt in range(attempts):
        try:
            return operation()
        except Exception as exc:
            status = getattr(getattr(exc, 'response', None), 'status_code', None)
            if status in (400, 401, 403, 404, 422) or attempt == attempts - 1:
                raise
            delay = min(2 ** (attempt + 1), 16)
            report(f'{phase}: connection interrupted. Retry {attempt + 2}/{attempts} in {delay}s. Downloaded files are kept.')
            time.sleep(delay)


def validate_snapshot(target, config='config.json'):
    if not (target / config).is_file() or not list(target.glob('*.safetensors')):
        raise ValueError('The download is missing model configuration or safetensors weights. Retry the download.')
    for index in target.glob('*.safetensors.index.json'):
        for filename in set(json.loads(index.read_text())['weight_map'].values()):
            if not (target / filename).is_file():
                raise ValueError(f'Missing weight file: {filename}. Retry the download.')


def download(key, root):
    root = Path(root).resolve()
    root.mkdir(parents=True, exist_ok=True)
    for env in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE"):
        os.environ.pop(env, None)
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["HF_HUB_DISABLE_XET"] = "1"
    os.environ["HF_HOME"] = str(root / "download-cache")
    from huggingface_hub import HfApi, snapshot_download
    from studio.catalog import EMBEDDERS, registry
    MODELS = {**registry(root), **EMBEDDERS}
    target = root / key
    target.mkdir(parents=True, exist_ok=True)
    status_path = root / (key + '-download.json')
    def report(message, status='downloading'):
        value = {'status': status, 'message': message, 'updated': time.time()}
        tmp = status_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(value), encoding='utf-8')
        tmp.replace(status_path)
        print(message, flush=True)
    try:
        _download(key, root, target, MODELS, HfApi, snapshot_download, report)
    except Exception as exc:
        status = getattr(getattr(exc, 'response', None), 'status_code', None)
        message = ('Model access was denied. Check its repository and access requirements.' if status in (401, 403)
                   else 'Model repository was not found. Check its repository ID.' if status == 404
                   else 'Download interrupted. Check your connection and choose Retry. Downloaded files are kept.')
        report(message, 'error')
        raise


def _download(key, root, target, models, api_type, snapshot_download, report):
    if key == "docling":
        from docling.utils.model_downloader import download_models
        report('Downloading the document reader…')
        retry(lambda: download_models(output_dir=target, with_layout=True, with_tableformer=False,
                                      with_code_formula=False, with_picture_classifier=False, with_rapidocr=True),
              'Document reader', report)
        manifest = {"kind": "docling", "version": "2.149.0"}
    else:
        report('Connecting to the model repository…')
        info = retry(lambda: api_type().model_info(models[key]['id'], timeout=30), 'Connecting', report)
        report('Downloading model files. Completed files are reused on retry.')
        retry(lambda: snapshot_download(models[key]['id'], revision=info.sha, local_dir=target,
                                        allow_patterns=['*.json', '*.safetensors', '*.txt', '*.jinja', '*.model', '*.bpe', 'LICENSE', 'README.md'],
                                        ignore_patterns=['onnx/*'], max_workers=1), 'Model files', report)
        if models[key].get('encoder'):      # the tokenizer and settings this model was built on, without that model's weights
            retry(lambda: snapshot_download(models[key]['encoder'], local_dir=target / 'encoder', max_workers=1,
                                            allow_patterns=['config.json', 'tokenizer_config.json', 'tokenizer.json', 'special_tokens_map.json', 'added_tokens.json', 'spm.model']), 'Tokenizer', report)
        report('Checking downloaded files…')
        validate_snapshot(target, models[key].get('config', 'config.json'))
        manifest = {'id': models[key]['id'], 'revision': info.sha}
    temp = target / 'ready.tmp'
    temp.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    temp.replace(target / 'ready.json')
    report('Ready to load on this device.', 'complete')


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("--root", default=str(Path(__file__).resolve().parent / "data" / "models"))
    args = parser.parse_args()
    download(args.model, args.root)
