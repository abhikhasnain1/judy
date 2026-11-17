"""Local record import. No spreadsheet formulas, links or macros are executed."""
import csv
import io
import json
import zipfile
from pathlib import Path

from .documents import assemble

FORMATS = {'.csv', '.tsv', '.xlsx', '.xlsm', '.json', '.jsonl', '.ndjson'}
MAX_ROWS = 30000
MAX_FIELDS = 200


def cell(value):
    if value is None:
        return ''
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def text_file(path, encoding='auto'):
    raw = path.read_bytes()
    if encoding != 'auto':
        try:
            return raw.decode(encoding)
        except (UnicodeError, LookupError) as exc:
            raise ValueError('This encoding could not read the file. Choose another encoding.') from exc
    if raw.startswith((b'\xff\xfe', b'\xfe\xff')):
        return raw.decode('utf-16')
    try:
        return raw.decode('utf-8-sig')
    except UnicodeError:
        from charset_normalizer import from_bytes
        match = from_bytes(raw).best()
        if match is None:
            raise ValueError('Choose an encoding for this file.')
        return str(match)


def headers(values):
    names, used = [], set()
    for i, value in enumerate(values):
        base = cell(value).strip() or f'Column {i + 1}'
        name, n = base, 2
        while name in used:
            name = f'{base} ({n})'
            n += 1
        names.append(name)
        used.add(name)
    return names


def array_paths(value, prefix='', depth=0):
    if isinstance(value, list):
        return [prefix]
    if not isinstance(value, dict) or depth >= 6:
        return []
    return [p for key, child in value.items() for p in array_paths(
        child, prefix + '/' + key.replace('~', '~0').replace('/', '~1'), depth + 1)]


def read_records(path, options=None):
    options = dict(options or {})
    source = Path(path)
    suffix = source.suffix.lower()
    if suffix not in FORMATS:
        raise ValueError('Choose CSV, TSV, XLSX, XLSM, JSON or JSONL.')
    if source.stat().st_size > 100 * 1024 * 1024:
        raise ValueError('Use a structured file smaller than 100 MB.')
    warnings, sheets, paths = [], [], []
    rows, records, row_numbers = [], [], []
    if suffix in ('.csv', '.tsv'):
        text = text_file(source, options.get('encoding', 'auto'))
        delimiter = options.get('delimiter', 'auto')
        if delimiter == 'auto':
            try:
                delimiter = csv.Sniffer().sniff(text[:32768], delimiters=',\t;|').delimiter
            except csv.Error:
                delimiter = '\t' if suffix == '.tsv' else ','
        if len(delimiter) != 1 or delimiter in '\r\n"':
            raise ValueError('Use a single separator character, such as comma, tab or semicolon.')
        options['delimiter'] = delimiter
        csv.field_size_limit(5_000_000)
        try:
            for row in csv.reader(io.StringIO(text, newline=''), delimiter=delimiter, strict=True):
                rows.append(row)
                if len(rows) > MAX_ROWS + 1:
                    raise ValueError('Use up to 30,000 records per import.')
        except csv.Error as exc:
            raise ValueError(f'Could not parse delimited data: {exc}. Check the separator and quoting.') from exc
    elif suffix in ('.xlsx', '.xlsm'):
        with zipfile.ZipFile(source) as archive:
            if sum(i.file_size for i in archive.infolist()) > 300 * 1024 * 1024:
                raise ValueError('The expanded workbook exceeds 300 MB.')
        from openpyxl import load_workbook
        book = load_workbook(source, read_only=True, data_only=True, keep_links=False)
        try:
            sheets = book.sheetnames
            name = options.get('sheet') or sheets[0]
            if name not in sheets:
                raise ValueError('Choose a worksheet from this file.')
            options['sheet'] = name
            ws = book[name]
            if ws.max_column and ws.max_column > MAX_FIELDS:
                raise ValueError('Use a worksheet with up to 200 columns.')
            for row in ws.iter_rows(values_only=True):
                rows.append(list(row))
                if len(rows) > MAX_ROWS + 1:
                    raise ValueError('Use up to 30,000 records per import.')
            warnings.append('Formula cells use their last saved values. Judy does not calculate formulas.')
        finally:
            book.close()
    else:
        text = text_file(source, options.get('encoding', 'auto'))
        try:
            if suffix in ('.jsonl', '.ndjson'):
                records = []
                for number, line in enumerate(text.splitlines(), 1):
                    if line.strip():
                        try:
                            records.append(json.loads(line))
                        except ValueError as exc:
                            raise ValueError(f'Invalid JSON on line {number}: {exc}') from exc
                        row_numbers.append(number)
            else:
                data = json.loads(text)
                paths = array_paths(data)
                pointer = options.get('path', paths[0] if paths else '')
                options['path'] = pointer
                if pointer:
                    for part in pointer.strip('/').split('/'):
                        data = data[part.replace('~1', '/').replace('~0', '~')]
                records = data if isinstance(data, list) else [data]
        except (KeyError, TypeError) as exc:
            raise ValueError('Choose a valid JSON record collection.') from exc
        except json.JSONDecodeError as exc:
            raise ValueError(f'Invalid JSON at line {exc.lineno}: {exc.msg}') from exc
        if len(records) > MAX_ROWS:
            raise ValueError('Use up to 30,000 records per import.')
        records = [r if isinstance(r, dict) else {'Value': r} for r in records]
        fields = list(dict.fromkeys(key for r in records for key in r))
    if rows:
        width = max(map(len, rows))
        if width > MAX_FIELDS:
            raise ValueError('Use up to 200 fields per import.')
        has_header = options.get('header', True)
        fields = headers(rows[0] + [None] * (width - len(rows[0]))) if has_header else headers([None] * width)
        start = 1 if has_header else 0
        for number, row in enumerate(rows[start:], start + 1):
            if not any(cell(x).strip() for x in row):
                continue
            if len(row) != width:
                warnings.append('Some rows have different lengths; missing cells are kept empty.')
            records.append({key: row[i] if i < len(row) else None for i, key in enumerate(fields)})
            row_numbers.append(number)
    elif suffix in ('.csv', '.tsv', '.xlsx', '.xlsm'):
        fields = []
    if not records or not fields:
        raise ValueError('No records were found. Check the sheet, headers and separator.')
    if len(records) > MAX_ROWS:
        raise ValueError('Use up to 30,000 records per import.')
    if len(fields) > MAX_FIELDS:
        raise ValueError('Use up to 200 fields per import.')
    # Normalize dates and other spreadsheet scalars without losing JSON objects/numbers.
    records = json.loads(json.dumps(records, ensure_ascii=False, default=str, allow_nan=False))
    return {'name': source.name, 'format': suffix[1:], 'fields': fields, 'records': records,
            'row_numbers': row_numbers or list(range(1, len(records) + 1)), 'options': options,
            'sheets': sheets, 'paths': paths, 'warnings': list(dict.fromkeys(warnings))}


def preview_records(path, options=None):
    parsed = read_records(path, options)
    parsed['total'] = len(parsed['records'])
    parsed['records'] = parsed['records'][:12]
    parsed['row_numbers'] = parsed['row_numbers'][:12]
    return parsed


def import_records(path, options=None):
    parsed = read_records(path, options)
    selected = (options or {}).get('fields', parsed['fields'])
    if not isinstance(selected, list) or not selected or any(k not in parsed['fields'] for k in selected):
        raise ValueError('Choose at least one field to classify.')
    blocks, skipped = [], 0
    for record, number in zip(parsed['records'], parsed['row_numbers']):
        values = [f'{k}: {cell(record.get(k))}' for k in selected if cell(record.get(k)).strip()]
        if not values:
            skipped += 1
            continue
        blocks.append({'text': '\n'.join(values), 'page': None,
                       'record': {'row': number, 'fields': record}})
    if not blocks:
        raise ValueError('The selected fields contain no text. Choose different fields.')
    doc = assemble(parsed['name'], blocks)
    doc.update(structured=True, fields=parsed['fields'], selected_fields=selected,
               import_options=parsed['options'], source_format=parsed['format'], record_count=len(blocks))
    warnings = parsed['warnings'] + ([f'{skipped} records with empty selected fields were skipped.'] if skipped else [])
    doc['conversion_warning'] = ' '.join(warnings) or None
    return doc
