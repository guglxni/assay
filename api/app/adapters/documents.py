"""Turn submission files into text with locations (page, sheet, row).

docling is used for PDFs when it is installed (layout plus OCR for scanned
forms). Without it (CI, small installs) pypdf extracts the text layer, so a
scanned PDF then yields no text and its claims come only from other files.
"""

from __future__ import annotations

import csv
import email
import io
import logging
import shutil
import tempfile
from dataclasses import dataclass, field
from email import policy
from functools import lru_cache
from pathlib import Path

log = logging.getLogger("assay.documents")


@dataclass
class Page:
    page: int | None
    text: str


@dataclass
class Doc:
    name: str
    kind: str  # eml | pdf | csv | xlsx | txt
    pages: list[Page] = field(default_factory=list)
    rows: list[dict] = field(default_factory=list)  # for spreadsheets: {"sheet", "row", "cells": {col: value}}
    headers: dict = field(default_factory=dict)  # for email
    parser: str = ""
    note: str | None = None

    @property
    def text(self) -> str:
        return "\n\n".join(p.text for p in self.pages)


def _docling_available() -> bool:
    try:
        import docling  # noqa: F401

        return True
    except ImportError:
        return False


@lru_cache(maxsize=1)
def _converter():
    """docling converter with a CPU OCR engine (NOTES.md 14:20, docs/ARCHITECTURE.md):
    1. RapidOCR on onnxruntime with PP-OCRv6 small (Apache-2.0, about 1 GB RAM, no GPU), when onnxruntime is installed;
    2. the Tesseract CLI, when installed;
    3. docling's default. Its PyTorch OCR weights failed to load under PyTorch 2.6+, leaving scans empty."""
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions, RapidOcrOptions, TesseractCliOcrOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    global OCR_ENGINE
    try:
        import onnxruntime  # noqa: F401

        ocr = RapidOcrOptions(lang=["en"], backend="onnxruntime", model_size="small", detect_orientation=True)
        OCR_ENGINE = "rapidocr-onnxruntime-ppocrv6-small"
    except ImportError:
        if not shutil.which("tesseract"):
            OCR_ENGINE = "docling-default"
            return DocumentConverter()
        ocr = TesseractCliOcrOptions(lang=["eng"])
        OCR_ENGINE = "tesseract-cli"
    opts = PdfPipelineOptions(do_ocr=True, ocr_options=ocr)
    return DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=opts)})


OCR_ENGINE = "not-loaded"


def _pdf_docling(name: str, data: bytes) -> list[Page]:

    with tempfile.TemporaryDirectory() as td:
        p = Path(td) / name
        p.write_bytes(data)
        result = _converter().convert(str(p))
        doc = result.document
        pages: list[Page] = []
        n_pages = len(getattr(doc, "pages", {}) or {}) or 1
        for i in range(1, n_pages + 1):
            try:
                md = doc.export_to_markdown(page_no=i)
            except TypeError:  # older docling without page_no
                md = doc.export_to_markdown() if i == 1 else ""
            if md.strip():
                pages.append(Page(i, md))
        return pages


def _pdf_pypdf(data: bytes) -> list[Page]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    return [Page(i, (pg.extract_text() or "")) for i, pg in enumerate(reader.pages, start=1)]


def parse_pdf(name: str, data: bytes) -> Doc:
    pypdf_pages = _pdf_pypdf(data)
    has_text = any(p.text.strip() for p in pypdf_pages)
    if _docling_available():
        try:
            pages = _pdf_docling(name, data)
            # docling drops some invisible text; keep pypdf's text layer too so nothing hidden is missed
            if has_text:
                for p in pages:
                    raw = next((q.text for q in pypdf_pages if q.page == p.page), "")
                    p.text = p.text + "\n\n<!-- text layer -->\n" + raw
            return Doc(name, "pdf", pages or pypdf_pages, parser="docling")
        except Exception as e:  # noqa: BLE001
            log.warning("docling failed on %s (%s); using pypdf", name, e)
    note = None if has_text else "scanned PDF with no text layer and no OCR available; no claims taken from it"
    return Doc(name, "pdf", pypdf_pages if has_text else [], parser="pypdf", note=note)


def parse_eml(name: str, data: bytes) -> Doc:
    msg = email.message_from_bytes(data, policy=policy.default)
    body = msg.get_body(preferencelist=("plain", "html"))
    text = body.get_content() if body else ""
    headers = {k: str(msg.get(k, "")) for k in ("From", "To", "Subject", "Date", "Message-ID")}
    head = f"Subject: {headers['Subject']}\n\n"
    return Doc(name, "eml", [Page(None, head + text)], headers=headers, parser="email")


def parse_csv(name: str, data: bytes) -> Doc:
    text = data.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows = [{"sheet": None, "row": i, "cells": {(k or "").strip(): (v or "").strip() for k, v in r.items()}}
            for i, r in enumerate(reader, start=2)]
    return Doc(name, "csv", [Page(None, text)], rows=rows, parser="csv")


def parse_xlsx(name: str, data: bytes) -> Doc:
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    rows, texts = [], []
    for ws in wb.worksheets:
        it = ws.iter_rows(values_only=True)
        header = [str(h or "").strip() for h in next(it, [])]
        for i, r in enumerate(it, start=2):
            cells = {header[j]: ("" if v is None else str(v)).strip() for j, v in enumerate(r) if j < len(header)}
            if any(cells.values()):
                rows.append({"sheet": ws.title, "row": i, "cells": cells})
        texts.append(f"Sheet {ws.title}: columns {', '.join(header)}")
    return Doc(name, "xlsx", [Page(None, "\n".join(texts))], rows=rows, parser="openpyxl")


def parse(name: str, data: bytes) -> Doc:
    ext = name.rsplit(".", 1)[-1].lower()
    if ext == "pdf":
        return parse_pdf(name, data)
    if ext == "eml":
        return parse_eml(name, data)
    if ext == "csv":
        return parse_csv(name, data)
    if ext == "xlsx":
        return parse_xlsx(name, data)
    return Doc(name, "txt", [Page(None, data.decode("utf-8", errors="replace"))], parser="text")
