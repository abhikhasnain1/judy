import json
from types import SimpleNamespace

import pytest
import download_models as installer


def test_initial_metadata_connection_reset_is_retried(tmp_path, monkeypatch):
    monkeypatch.setattr(installer.time, 'sleep', lambda _: None)
    attempts, messages, transfers = [], [], []
    class API:
        def model_info(self, name, timeout):
            attempts.append(name)
            if len(attempts) == 1:
                raise ConnectionResetError('WinError 10054')
            return SimpleNamespace(sha='fixed-revision')
    def snapshot(repo, revision, local_dir, **kw):
        transfers.append(revision)
        (local_dir / 'config.json').write_text('{}')
        (local_dir / 'model.safetensors').write_bytes(b'fixture')
    installer._download('vision', tmp_path, tmp_path, {'vision': {'id': 'test/vision'}}, API, snapshot, lambda text, status='downloading': messages.append(text))
    assert len(attempts) == 2 and transfers == ['fixed-revision']
    assert json.loads((tmp_path / 'ready.json').read_text())['revision'] == 'fixed-revision'
    assert any('Retry 2/5' in m for m in messages)


def test_failed_transfer_keeps_completed_files_and_never_marks_ready(tmp_path, monkeypatch):
    monkeypatch.setattr(installer.time, 'sleep', lambda _: None)
    def snapshot(*args, **kwargs):
        (tmp_path / 'completed.json').write_text('{}')
        raise ConnectionError('offline')
    api = lambda: SimpleNamespace(model_info=lambda *a, **k: SimpleNamespace(sha='revision'))
    with pytest.raises(ConnectionError):
        installer._download('v', tmp_path, tmp_path, {'v': {'id': 'test/v'}}, api, snapshot, lambda *a: None)
    assert (tmp_path / 'completed.json').exists() and not (tmp_path / 'ready.json').exists()


def test_missing_shards_are_not_ready(tmp_path):
    (tmp_path/'config.json').write_text('{}')
    (tmp_path/'part1.safetensors').write_bytes(b'test')
    (tmp_path/'model.safetensors.index.json').write_text(json.dumps({'weight_map': {'a': 'part1.safetensors', 'b': 'part2.safetensors'}}))
    with pytest.raises(ValueError, match='Missing weight'):
        installer.validate_snapshot(tmp_path)


def test_permission_error_is_not_retried(monkeypatch):
    monkeypatch.setattr(installer.time, 'sleep', lambda _: pytest.fail('Should not wait'))
    error = RuntimeError('access denied')
    error.response = SimpleNamespace(status_code=403)
    with pytest.raises(RuntimeError):
        installer.retry(lambda: (_ for _ in ()).throw(error), 'Connecting', lambda *a: None)
