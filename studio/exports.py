"""Portable card packages. All runtime assets and optional source media stay local."""
from __future__ import annotations

import base64
import copy
import csv
import html
import io
import json
import mimetypes
import re
import zipfile
from pathlib import Path
from urllib.parse import unquote

from .tags import applied, tag_text


def media_uri(root, name):
    base = (Path(root) / 'media').resolve()
    path = (base / name).resolve()
    if not path.is_relative_to(base) or not path.is_file():
        raise ValueError('Source image is unavailable.')
    return 'data:' + (mimetypes.guess_type(path.name)[0] or 'image/png') + ';base64,' + base64.b64encode(path.read_bytes()).decode()


def package(job, cards, global_theme, root, include_data=True, include_source=True):
    if not cards or len(cards) > 24:
        raise ValueError('Select 1–24 cards.')
    result = {'schema': 'judy.cards/v1', 'title': job['config']['name'], 'cards': copy.deepcopy(cards),
              'theme': copy.deepcopy(global_theme), 'model': job.get('model_name', job['config']['model']),
              'configuration': copy.deepcopy(job['config']), 'tag_cutoffs': copy.deepcopy(job.get('tag_cutoffs') or {}), 'chunks': [], 'results': [],
              'source_name': job.get('document_name')}
    indices = {r['index'] for c in cards for r in job['results']
               if r['index'] >= max(0, c.get('start', 1)-1) and (not c.get('end') or r['index'] < c['end'])}
    if include_data:
        result['results'] = [copy.deepcopy(r) for r in job['results'] if r['index'] in indices]
        # Keep the original index addressable, even with disjoint card ranges.
        result['chunks'] = [{'index': i, 'position': c.get('position', 0)} for i, c in enumerate(job['chunks'])]
        for i in indices:
            c = copy.deepcopy(job['chunks'][i])
            if include_source:
                if c.get('image'):
                    c['image'] = media_uri(root, c['image'])
            else:
                kept = {k: v for k, v in c.items() if k in ('index', 'position', 'timestamp', 'frame', 'pages')}
                # Charts can run along a date or number field and name items by a field; keep only those fields.
                fields = chart_fields(cards)
                if fields and c.get('records'):
                    kept['records'] = [{'fields': {k: v for k, v in (r.get('fields') or {}).items() if k in fields or DATE_FIELD.search(k)}} for r in c['records'][:1]]
                c = kept
            result['chunks'][i] = c
    return result


DATE_FIELD = re.compile(r'date|year|time|day|issued|published|when', re.I)


def chart_fields(cards):
    names = {v[6:] for c in cards for v in (c.get('xMode'), c.get('itemNames')) if isinstance(v, str) and v.startswith('field:')}
    return names or {'*auto*'}


def csv_data(data):
    stream = io.StringIO(newline='')
    writer = csv.writer(stream)
    labels = [o['label'] for o in data['configuration']['options']]
    safe = lambda v: "'" + v if isinstance(v, str) and v.lstrip().startswith(('=', '+', '-', '@')) else v
    writer.writerow(['item', 'position', 'timestamp_seconds', 'score_0_100', 'label', 'certainty', 'text', 'source_records_json'] + [safe('probability: '+x) for x in labels])
    options, tagged = data['configuration']['options'], data['configuration']['mode'] == 'tags'
    for r in data['results']:
        c = data['chunks'][r['index']]
        writer.writerow([r['index']+1, c.get('position', ''), c.get('timestamp', ''), r.get('score'),
                         safe(tag_text(applied(r['probabilities'], options, data.get('tag_cutoffs')), options) if tagged else labels[r['label_index']]), r['certainty'], safe(c.get('text', '')),
                         safe(json.dumps(c.get('records', []), ensure_ascii=False))] + r['probabilities'])
    return stream.getvalue()


def embed_html(data, app_root):
    ui = Path(app_root) / 'ui'
    assets = '\n'.join((ui / name).read_text(encoding='utf-8') for name in ('vendor/echarts.min.js', 'palettes.js', 'charts.js'))
    font = base64.b64encode((ui / 'vendor/manrope.woff2').read_bytes()).decode()
    encoded = json.dumps(data, ensure_ascii=False).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
    runtime = (ui / 'embed-runtime.js').read_text(encoding='utf-8')
    return ('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; font-src data:">'
            '<title>'+html.escape(data['title'])+'</title><style>@font-face{font-family:Manrope;src:url(data:font/woff2;base64,'+font+')}'
            '*{box-sizing:border-box}body{margin:0;padding:20px;font-family:Manrope;background:#10171e;color:#ecf0f7}'
            '#cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:16px}'
            'article{border-radius:18px;padding:18px 12px;min-width:0;overflow:hidden}h2{font-size:14px;margin:0 8px 10px;font-weight:600}'
            '.plot{width:100%;height:300px}.source{height:170px;overflow:auto;padding:12px;white-space:pre-wrap;font-size:12px;line-height:1.7}'
            '.source img{width:100%;height:100%;object-fit:contain}input{width:100%;accent-color:#a5dbc9}button{font:inherit;color:inherit;background:transparent;border:1px solid #8885;border-radius:7px;padding:5px 9px}'
            '</style></head><body><main id="cards"></main><script>'+assets.replace('</script', '<\\/script')+'</script><script>const packageData='+encoded+';'+runtime+'</script></body></html>')


def make_export(service, payload):
    job = service.call('job', {'id': payload['id']})
    fmt = payload['format']
    data = package(job, payload['cards'], payload['global'], service.root,
                   payload.get('include_data', True) or fmt in ('html', 'csv'), payload.get('include_source', True))
    if fmt == 'html':
        return embed_html(data, service.app_root).encode(), 'html'
    if fmt == 'json':
        return json.dumps(data, ensure_ascii=False, indent=2).encode(), 'json'
    if fmt == 'csv':
        return ('\ufeff' + csv_data(data)).encode(), 'csv'
    if fmt not in ('png', 'svg'):
        raise ValueError('Choose a supported export format.')
    images = payload.get('images', [])
    if not images or len(images) > 24:
        raise ValueError('Render the selected cards before exporting.')
    files = []
    for index, image in enumerate(images):
        uri = image['data']
        raw = base64.b64decode(uri.split(',', 1)[1]) if ';base64,' in uri else unquote(uri.split(',', 1)[1]).encode()
        if fmt == 'png' and not raw.startswith(b'\x89PNG\r\n\x1a\n'):
            raise ValueError('Invalid PNG card.')
        if fmt == 'svg' and b'<svg' not in raw[:2000]:
            raise ValueError('Invalid SVG card.')
        name = re.sub(r'[^\w .-]', '_', image.get('name', 'card')).strip(' .')[:80] or 'card'
        files.append((f'{index+1:02d}-{name}.{fmt}', raw))
    if len(files) == 1 and not payload.get('include_data'):
        return files[0][1], fmt
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, raw in files:
            archive.writestr(name, raw)
        if payload.get('include_data'):
            archive.writestr('cards.json', json.dumps(data, ensure_ascii=False, indent=2))
            archive.writestr('data.csv', '\ufeff'+csv_data(data))
    return stream.getvalue(), 'zip'
