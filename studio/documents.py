from __future__ import annotations

import re
import zipfile
from pathlib import Path


def assemble(name, blocks, paginated=False):
    text = ""
    out = []
    for block in blocks:
        value = block["text"].strip()
        if not value:
            continue
        if text:
            text += "\n\n"
        start = len(text)
        text += value
        out.append({**block, "text": value, "start": start, "end": len(text)})
    if not text.strip():
        raise ValueError("No readable text was found. For a scanned PDF, enable OCR and import again.")
    return {"name": name, "text": text, "blocks": out, "paginated": paginated,
            "words": len(re.findall(r"\S+", text))}


def import_document(path: str, artifacts: Path, ocr=False):
    source = Path(path)
    suffix = source.suffix.lower()
    if suffix not in (".pdf", ".txt", ".epub", ".docx"):
        raise ValueError("Choose a PDF, TXT, EPUB, or DOCX file.")
    if source.stat().st_size > 100 * 1024 * 1024:
        raise ValueError("Please use a document smaller than 100 MB.")
    if suffix == ".txt":
        raw = source.read_bytes()
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
                text = raw.decode("utf-16")
            else:
                from charset_normalizer import from_bytes
                match = from_bytes(raw).best()
                if match is None:
                    raise ValueError("Text encoding could not be read. Save this file as UTF-8.")
                text = str(match)
        text = text.replace("\r\n", "\n").replace("\r", "\n")
        return assemble(source.name, [{"text": p, "page": None} for p in re.split(r"\n\s*\n", text)])
    if suffix in (".epub", ".docx"):
        with zipfile.ZipFile(source) as archive:
            if sum(i.file_size for i in archive.infolist()) > 300 * 1024 * 1024:
                raise ValueError("The expanded document is larger than the 300 MB import limit.")
    from docling.document_converter import DocumentConverter, PdfFormatOption
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    options = {}
    if suffix == ".pdf":
        if not (artifacts / "ready.json").exists():
            raise ValueError("Install the PDF reader in Models & setup first. DOCX, EPUB and TXT do not need this download.")
        pdf = PdfPipelineOptions(artifacts_path=artifacts, do_ocr=ocr, do_table_structure=False)
        options[InputFormat.PDF] = PdfFormatOption(pipeline_options=pdf)
    # Docling's remote image fetching stays disabled. Imported content never leaves this computer.
    converter = DocumentConverter(format_options=options)
    result = converter.convert(source)
    if result.status.value not in ("success", "partial_success"):
        raise ValueError("Docling could not convert this document.")
    blocks = []
    for item, _ in result.document.iterate_items():
        value = getattr(item, "text", "")
        label = str(getattr(item, "label", "")).lower()
        if not value or "page_header" in label or "page_footer" in label:
            continue
        prov = getattr(item, "prov", [])
        blocks.append({"text": value, "page": prov[0].page_no if prov and suffix == ".pdf" else None,
                       "kind": label})
    doc = assemble(source.name, blocks, paginated=suffix == ".pdf")
    doc["conversion_warning"] = "Docling reported a partial conversion. Check the imported text before analysis." if result.status.value == "partial_success" else None
    return doc


def chunks_for(doc, unit="paragraphs", size=1):
    if isinstance(size, bool) or not isinstance(size, int) or not 1 <= size <= 10000:
        raise ValueError("Chunk size must be a whole number from 1 to 10,000.")
    text = doc["text"]
    units = []
    if unit == "sentences":
        import pysbd
        # Segment each source block separately to preserve paragraph and page boundaries.
        segmenter = pysbd.Segmenter(language="en", clean=False, char_span=True)
        for block in doc["blocks"]:
            for span in segmenter.segment(block["text"]):
                units.append((block["start"] + span.start, block["start"] + span.end))
    elif unit in ("paragraphs", "records"):
        if unit == "records" and not doc.get('structured'):
            raise ValueError('Records are available for structured imports.')
        units = [(b["start"], b["end"]) for b in doc["blocks"]]
    elif unit in ("words", "estimated_pages"):
        units = [(m.start(), m.end()) for m in re.finditer(r"\S+", text)]
        if unit == "estimated_pages":
            size *= 300
    elif unit == "pages":
        if not doc.get("paginated"):
            raise ValueError("Actual pages are available for PDFs. Choose estimated pages (300 words) for this document.")
        for block in doc["blocks"]:
            page = block.get("page")
            if units and units[-1][2] == page:
                units[-1] = (units[-1][0], block["end"], page)
            else:
                units.append((block["start"], block["end"], page))
    else:
        raise ValueError("Unknown chunk unit.")
    result = []
    blocks = doc["blocks"]
    in_order = all(blocks[k]["start"] <= blocks[k + 1]["start"] for k in range(len(blocks) - 1))
    first = 0      # chunks run in document order, so the first block that can overlap only ever moves forward
    for i in range(0, len(units), size):
        start, end = units[i][0], units[min(i + size, len(units)) - 1][1]
        while start < end and text[start].isspace():
            start += 1
        while end > start and text[end - 1].isspace():
            end -= 1
        if in_order:
            while first < len(blocks) and blocks[first]["end"] <= start:
                first += 1
            pages, cursor = set(), first
            while cursor < len(blocks) and blocks[cursor]["start"] < end:
                if blocks[cursor].get("page") is not None and blocks[cursor]["end"] > start:
                    pages.add(blocks[cursor]["page"])
                cursor += 1
            pages = sorted(pages)
        else:
            pages = sorted({b["page"] for b in blocks if b.get("page") is not None and b["start"] < end and b["end"] > start})
        if end > start:
            result.append({"index": len(result), "start": start, "end": end, "text": text[start:end],
                           "pages": pages, "words": len(text[start:end].split()), "position": round(100 * start / max(1, len(text)), 3)})
            if doc.get("parts"):
                from .library import source_of
                result[-1]["source"] = source_of(doc["parts"], start)
    if len(result) > 30000:
        raise ValueError("This creates more than 30,000 chunks. Increase the chunk size.")
    if doc.get('structured'):
        first = 0
        for chunk in result:
            while first < len(doc['blocks']) and doc['blocks'][first]['end'] <= chunk['start']:
                first += 1
            records, cursor = [], first
            while cursor < len(doc['blocks']) and doc['blocks'][cursor]['start'] < chunk['end']:
                records.append(doc['blocks'][cursor]['record'])
                cursor += 1
            chunk['records'] = records
    return result
