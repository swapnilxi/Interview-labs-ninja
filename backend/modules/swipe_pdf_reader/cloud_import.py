"""POST /api/pdf/import: keep a document the browser already read (any format) in the cloud, for the caller only.

The reader extracts and chunks every file on the device (pdf.js, the DOCX/HTML/Markdown readers), so the server stores
what it was sent instead of parsing the file again; the result is the same on every device. Twin of
frontend/fe-apis/pdf/importDoc.ts: same limits, texts and stored rows.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

IMPORT_FORMATS = ("pdf", "docx", "html", "md", "txt", "paste")
IMPORT_LIMITS = {
    "name": 200,
    "chunks": 5000,
    "chunkTitle": 200,
    "chunkContent": 20_000,
    "text": 2_000_000,
    "raw": 2_000_000,
    "pages": 10_000,
}

_NAME_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


class ImportError_(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _is_whole(value: Any) -> bool:
    if isinstance(value, bool):
        return False
    return isinstance(value, int) or (isinstance(value, float) and value.is_integer())


def normalize_import(payload: Any) -> Dict[str, Any]:
    """The document to store, or ImportError_ with the text to answer with."""
    if not isinstance(payload, dict):
        raise ImportError_(422, "Send the document as a JSON object.")
    fmt = payload.get("format")
    if not isinstance(fmt, str) or fmt not in IMPORT_FORMATS:
        raise ImportError_(422, "Format must be one of: pdf, docx, html, md, txt, paste.")
    raw_name = _NAME_CONTROL.sub("", payload["name"]) if isinstance(payload.get("name"), str) else ""
    name = raw_name.strip(" ")[: IMPORT_LIMITS["name"]]
    if not name:
        raise ImportError_(422, "Give the document a name.")

    total_pages: Optional[int] = None
    if fmt == "pdf":
        pages = payload.get("totalPages")
        if not _is_whole(pages) or not 1 <= int(pages) <= IMPORT_LIMITS["pages"]:
            raise ImportError_(422, "A PDF needs its page count.")
        total_pages = int(pages)

    text = payload.get("extractedText")
    if not isinstance(text, str):
        raise ImportError_(422, "Send the extracted text.")
    if len(text) > IMPORT_LIMITS["text"]:
        raise ImportError_(413, "This document is too long to keep in the cloud.")

    raw_content: Optional[str] = None
    if payload.get("rawContent") is not None:
        if not isinstance(payload["rawContent"], str):
            raise ImportError_(422, "The source must be text.")
        if len(payload["rawContent"]) > IMPORT_LIMITS["raw"]:
            raise ImportError_(413, "The source of this document is too large to keep in the cloud.")
        raw_content = payload["rawContent"] or None

    raw_chunks = payload.get("chunks")
    if not isinstance(raw_chunks, list) or not raw_chunks:
        raise ImportError_(422, "Send the document as a non-empty list of chunks.")
    if len(raw_chunks) > IMPORT_LIMITS["chunks"]:
        raise ImportError_(413, "This document has too many chunks to keep in the cloud.")
    chunks: List[Dict[str, Any]] = []
    for i, item in enumerate(raw_chunks):
        if not isinstance(item, dict) or not isinstance(item.get("content"), str) or not isinstance(item.get("title"), str):
            raise ImportError_(422, "Every chunk needs a title and its text.")
        if len(item["content"]) > IMPORT_LIMITS["chunkContent"]:
            raise ImportError_(422, "A chunk is too long.")
        page = item.get("pageNumber")
        chunks.append(
            {
                "chunkIndex": i + 1,
                "pageNumber": int(page)
                if fmt == "pdf" and _is_whole(page) and 1 <= int(page) <= (total_pages or 0)
                else None,
                "title": item["title"][: IMPORT_LIMITS["chunkTitle"]] or f"Section {i + 1}",
                "content": item["content"],
            }
        )

    return {
        "name": name,
        "format": fmt,
        "totalPages": total_pages,
        "extractedText": text,
        "rawContent": raw_content,
        "chunks": chunks,
    }
