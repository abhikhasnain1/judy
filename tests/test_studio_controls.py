import copy
import io
import json
import zipfile
from pathlib import Path

import pytest

from studio.core import DEFAULT_CONFIG
from studio.exports import package, csv_data, embed_html, make_export, media_uri
from studio.provider import validate_parameters, parameter_catalog


@pytest.mark.parametrize('parameters', [
    {'load': {'local_files_only': False}}, {'load': {'trust_remote_code': True}},
    {'process': {'truncation': True}}, {'call': {'images': ['https://example.com/a.jpg']}},
    {'call': {'audio': ['a.wav']}}, {'call': {'batch_size': 0}},
    {'layout': {'rotations': []}}, {'layout': {'read_twice': 'true'}},
    {'layout': {'unknown': True}}, {'load': []}, {'unknown': {}},
])
def test_invalid_provider_parameters_rejected(parameters):
    with pytest.raises(ValueError):
        validate_parameters(parameters)


def test_provider_passthrough_and_fixed_values():
    params = {'load': {'local_files_only': True, 'trust_remote_code': False, 'attn_implementation': 'eager', 'max_memory': {'cpu': '10GiB'}},
              'call': {'examples': [{'text': 'good', 'labels': ['positive']}], 'batch_size': 2},
              'forward': {'checkpoint_specific_switch': True}}
    clean = validate_parameters(params, 'gliclass')
    assert clean['forward']['checkpoint_specific_switch']
    assert clean['load'] == {'attn_implementation': 'eager', 'max_memory': {'cpu': '10GiB'}}
    assert params['load']['local_files_only'] is True
    with pytest.raises(ValueError):
        validate_parameters({'layout': {}}, 'clip')


def fixture():
    return {'config': copy.deepcopy(DEFAULT_CONFIG), 'chunks': [
        {'index': 0, 'position': 0, 'text': '=formula', 'image': 'frame.png'},
        {'index': 1, 'position': 50, 'text': 'middle'}, {'index': 2, 'position': 100, 'text': '</script><script>bad()</script>'}],
        'results': [{'index': i, 'label_index': 0, 'certainty': 1., 'probabilities': [1., 0, 0, 0, 0], 'score': 0} for i in range(3)]}


def test_export_ranges_sources_and_html(tmp_path):
    (tmp_path/'media').mkdir();(tmp_path/'media/frame.png').write_bytes(b'image')
    cards = [{'type': 'area', 'title': 'Test', 'start': 1, 'end': 1}, {'type': 'context', 'title': 'Context', 'start': 3, 'end': 3}]
    data = package(fixture(), cards, {'palette': 'aurora', 'theme': 'dark'}, tmp_path)
    assert [r['index'] for r in data['results']] == [0, 2]
    assert data['chunks'][0]['image'].startswith('data:image/png;base64,')
    assert "'=formula" in csv_data(data)
    document = embed_html(data, Path(__file__).parents[1])
    assert '</script><script>bad()' not in document
    assert '\\u003c/script>' in document and 'font/woff2;base64' in document
    assert 'default-src' in document and 'cdn.jsdelivr' not in document
    private = package(fixture(), cards, data['theme'], tmp_path, include_source=False)
    assert all('text' not in c and 'image' not in c for c in private['chunks'])
    with pytest.raises(ValueError):
        media_uri(tmp_path, '../outside.png')


def test_package_images_with_data(tmp_path):
    (tmp_path/'media').mkdir();(tmp_path/'media/frame.png').write_bytes(b'image')
    class Service:
        root = tmp_path
        app_root = Path(__file__).parents[1]
        def call(self, method, payload): return fixture()
    payload = {'id': 'test', 'format': 'svg', 'global': {'theme': 'dark', 'palette': 'aurora'},
               'cards': [{'type': 'area', 'start': 1, 'end': 1}], 'include_data': True,
               'images': [{'name': '../test', 'data': 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22/%3E'}]}
    raw, extension = make_export(Service(), payload)
    assert extension == 'zip'
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        assert all('/' not in n for n in archive.namelist())
        assert json.loads(archive.read('cards.json'))['schema'] == 'judy.cards/v1'
        assert 'data.csv' in archive.namelist()


def test_catalog_has_every_inference_phase():
    catalog = parameter_catalog({'adapter': 'gliclass', 'key': 'gliclass', 'limit': 2048})
    assert {g['id'] for g in catalog['groups']} == {'load', 'tokenizer', 'pipeline', 'call', 'forward'}
    assert catalog['managed']['local_files_only'] is True
