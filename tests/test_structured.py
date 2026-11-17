import json
from pathlib import Path

import pytest
from openpyxl import Workbook

from studio.structured import read_records, preview_records, import_records
from studio.documents import chunks_for
from studio.core import Studio


def test_delimiter_quotes_headers_and_provenance(tmp_path):
    file = tmp_path / 'reviews.csv'
    file.write_text('id;review;review\n42;"Arrived late; box torn\nbut usable";note\n43;Great;other\n', encoding='utf-8-sig')
    preview = preview_records(file)
    assert preview['options']['delimiter'] == ';'
    assert preview['fields'] == ['id', 'review', 'review (2)']
    doc = import_records(file, {'fields': ['review']})
    chunks = chunks_for(doc, 'records', 1)
    assert len(chunks) == 2 and '\nbut usable' in chunks[0]['text']
    assert '42' not in chunks[0]['text']
    assert chunks[0]['records'][0]['fields']['id'] == '42'
    grouped = chunks_for(doc, 'records', 2)
    assert len(grouped) == 1 and len(grouped[0]['records']) == 2
    for c in chunks_for(doc, 'words', 3):
        assert c['records'] and doc['text'][c['start']:c['end']] == c['text']


def test_no_header_custom_separator_and_encoding(tmp_path):
    file = tmp_path / 'data.csv'
    file.write_bytes('café^hello\nsecond^world'.encode('cp1252'))
    result = read_records(file, {'header': False, 'delimiter': '^', 'encoding': 'cp1252'})
    assert result['records'][0] == {'Column 1': 'café', 'Column 2': 'hello'}
    assert result['row_numbers'] == [1, 2]


def test_json_collection_and_fields_remain_attached(tmp_path):
    file = tmp_path / 'records.json'
    file.write_text(json.dumps({'meta': {'other': [1]}, 'data/items': [{'text': 'Hello', 'nested': {'x': 3}}, {'text': 'World'}]}))
    parsed = read_records(file, {'path': '/data~1items'})
    assert '/data~1items' in parsed['paths']
    doc = import_records(file, {'path': '/data~1items', 'fields': ['text']})
    assert doc['record_count'] == 2
    assert doc['blocks'][0]['record']['fields']['nested'] == {'x': 3}


def test_jsonl_line_error_and_empty_selection(tmp_path):
    file = tmp_path / 'data.jsonl'
    file.write_text('{"text":"Hi"}\n\n{"text":"Bye"}')
    assert read_records(file)['row_numbers'] == [1, 3]
    with pytest.raises(ValueError, match='at least one'):
        import_records(file, {'fields': []})
    file.write_text('{"text":"Hi"}\nbroken')
    with pytest.raises(ValueError, match='line 2'):
        read_records(file)


def test_xlsx_sheet_header_and_formula_handling(tmp_path):
    book = Workbook()
    book.active.title = 'Ignore'
    ws = book.create_sheet('Reviews')
    ws.append(['text', 'id', 'calc'])
    ws.append(['A useful review', 8, '=1+2'])
    file = tmp_path / 'data.xlsx'
    book.save(file)
    parsed = read_records(file, {'sheet': 'Reviews'})
    assert parsed['sheets'] == ['Ignore', 'Reviews']
    assert parsed['records'][0]['calc'] is None
    assert parsed['warnings']
    assert import_records(file, {'sheet': 'Reviews', 'fields': ['text']})['record_count'] == 1


def test_empty_fields_skip_with_explanation(tmp_path):
    file = tmp_path / 'data.tsv'
    file.write_text('id\ttext\n1\tHello\n2\t\n3\tWorld')
    doc = import_records(file, {'fields': ['text']})
    assert doc['record_count'] == 2 and '1 records' in doc['conversion_warning']
    assert [c['records'][0]['row'] for c in chunks_for(doc, 'records', 1)] == [2, 4]


def test_bridge_import_preview_and_persistence(tmp_path):
    file = tmp_path / 'data.json'
    file.write_text('[{"text":"First","id":1},{"text":"Second","id":2}]')
    app = Studio(tmp_path / 'local')
    try:
        preview = app.call('preview_records', {'path': str(file)})
        assert preview['total'] == 2
        doc = app.call('import_records', {'path': str(file), 'options': {'fields': ['text']}})
        rows = app.call('preview', {'document_id': doc['id'], 'unit': 'records', 'size': 1})
        assert rows[1]['records'][0]['fields']['id'] == 2
        assert app.call('document', {'id': doc['id']})['structured']
    finally:
        app.close()
