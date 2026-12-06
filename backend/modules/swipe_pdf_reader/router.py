from __future__ import annotations

import io
import os
import re
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

import secrets

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pypdf import PdfReader
from starlette.concurrency import run_in_threadpool

from modules.ai_lms.workbook_gen import GenerationError
from modules.auth.dependencies import get_current_user_id
from modules.common.ai import AISettings, call_ai_text
from modules.common.ai.utils import extract_json_object_lenient

from . import reader_ai
from .cloud_import import ImportError_, normalize_import

from .db import (
    delete_pdf_document,
    get_all_pdf_documents,
    get_pdf_document_by_id,
    save_pdf_document,
)

# Login required (the app is login-only since 2026-11-16). A document belongs to its uploader; the old ones uploaded
# before that (owner_id NULL) stay visible to everyone.
router = APIRouter(prefix="/api/pdf", tags=["Swipe PDF Reader"], dependencies=[Depends(get_current_user_id)])

MAX_PDF_BYTES = int(os.environ.get("LABNINJA_MAX_PDF_MB", "25")) * 1024 * 1024

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "pdf_uploads"


def _ensure_upload_dir() -> Path:
    env_dir = os.environ.get("LABNINJA_PDF_UPLOAD_DIR")
    if env_dir:
        p = Path(env_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p
    if os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        p = Path("/tmp/pdf_uploads")
        p.mkdir(parents=True, exist_ok=True)
        return p
    try:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        return UPLOAD_DIR
    except (OSError, PermissionError):
        p = Path("/tmp/pdf_uploads")
        p.mkdir(parents=True, exist_ok=True)
        return p


def _chunk_text_pages(doc_id: str, doc_name: str, pages_text: List[str]) -> List[Dict[str, Any]]:
    """Chunk extracted page text into formatted swipe cards (~350 words or paragraph boundaries)."""
    chunks: List[Dict[str, Any]] = []
    chunk_index = 0

    for page_idx, page_raw in enumerate(pages_text, start=1):
        lines = page_raw.splitlines()
        current_paras: List[str] = []
        word_count = 0

        for line in lines:
            trimmed = line.strip()
            if not trimmed:
                if current_paras:
                    current_paras.append("")
                continue

            words_in_line = len(trimmed.split())

            if word_count > 0 and (word_count + words_in_line > 350):
                content = "\n".join(current_paras).strip()
                if content:
                    first_line = content.splitlines()[0][:60]
                    title = first_line if first_line else f"Page {page_idx} — Part {len(chunks) + 1}"
                    chunks.append({
                        "id": f"{doc_id}-chunk-{chunk_index}",
                        "documentId": doc_id,
                        "documentTitle": doc_name,
                        "chunkIndex": chunk_index,
                        "pageNumber": page_idx,
                        "title": title,
                        "content": content,
                        "text": content,
                    })
                    chunk_index += 1
                current_paras = [trimmed]
                word_count = words_in_line
            else:
                current_paras.append(trimmed)
                word_count += words_in_line

        if current_paras:
            content = "\n".join(current_paras).strip()
            if content:
                first_line = content.splitlines()[0][:60]
                title = first_line if first_line else f"Page {page_idx}"
                chunks.append({
                    "id": f"{doc_id}-chunk-{chunk_index}",
                    "documentId": doc_id,
                    "documentTitle": doc_name,
                    "chunkIndex": chunk_index,
                    "pageNumber": page_idx,
                    "title": title,
                    "content": content,
                    "text": content,
                })
                chunk_index += 1

    # Fallback if no text extracted
    if not chunks:
        chunks.append({
            "id": f"{doc_id}-chunk-0",
            "documentId": doc_id,
            "documentTitle": doc_name,
            "chunkIndex": 0,
            "pageNumber": 1,
            "title": doc_name,
            "content": "No readable text content found in this document.",
            "text": "No readable text content found in this document.",
        })

    for c in chunks:
        c["totalChunks"] = len(chunks)

    return chunks


@router.post("/upload")
async def upload_pdf(file: UploadFile = File(...), user_id: int = Depends(get_current_user_id)) -> Dict[str, Any]:
    """Upload a PDF to cloud storage, extract text server-side, and save to SQLite."""
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only .pdf files are supported.")

    # Read at most MAX+1 bytes so an oversized upload is rejected without buffering it all.
    file_bytes = await file.read(MAX_PDF_BYTES + 1)
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(file_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail=f"PDF is too large (max {MAX_PDF_BYTES // (1024 * 1024)} MB).")
    # Check the magic bytes, not just the extension.
    if not file_bytes[:1024].lstrip().startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="File is not a valid PDF.")

    # Save to disk
    target_dir = _ensure_upload_dir()
    timestamp = int(time.time())
    # Never trust the client filename: strip any path and keep only safe characters
    # (a name like "../../x.pdf" must not escape the upload dir).
    base = re.sub(r"[^A-Za-z0-9._-]", "_", os.path.basename(file.filename.replace("\\", "/")))[:100]
    safe_filename = f"{timestamp}_{base}"
    saved_path = target_dir / safe_filename
    if saved_path.resolve().parent != target_dir.resolve():
        raise HTTPException(status_code=400, detail="Invalid file name.")
    saved_path.write_bytes(file_bytes)

    # Extract text with pypdf
    try:
        reader = PdfReader(io.BytesIO(file_bytes))
        pages_text = [page.extract_text() or "" for page in reader.pages]
        total_pages = len(pages_text)
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail=f"Could not read PDF ({type(exc).__name__}): {exc}",
        )

    doc_id = f"cloud-pdf-{timestamp}"
    full_text = "\n\n".join(pages_text)
    chunks = _chunk_text_pages(doc_id, file.filename, pages_text)

    now_iso = datetime.utcnow().isoformat() + "Z"
    doc_dict = {
        "id": doc_id,
        "name": file.filename,
        "file_path": str(saved_path),
        "totalPages": total_pages,
        "totalChunks": len(chunks),
        "extractedText": full_text,
        "createdAt": now_iso,
        "updatedAt": now_iso,
        "format": "pdf",
        "ownerId": user_id,
    }

    save_pdf_document(doc_dict, chunks)

    ret = get_pdf_document_by_id(doc_id, user_id)
    if not ret:
        raise HTTPException(status_code=500, detail="Failed to save cloud document.")
    return ret


@router.post("/import")
async def import_document(request: Request, user_id: int = Depends(get_current_user_id)) -> Dict[str, Any]:
    """Keep a document the browser already read (any format) in the caller's cloud library. Twin: fe-apis/pdf/importDoc.ts."""
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=422, detail="Send the document as a JSON object.")
    try:
        doc = normalize_import(payload)
    except ImportError_ as err:
        raise HTTPException(status_code=err.status_code, detail=err.detail)
    doc_id = f"cloud-{doc['format']}-{int(time.time() * 1000)}-{secrets.token_hex(3)}"
    now_iso = datetime.utcnow().isoformat() + "Z"
    chunks = [
        {**c, "id": f"{doc_id}-chunk-{c['chunkIndex']}"}
        for c in doc["chunks"]
    ]
    save_pdf_document(
        {
            "id": doc_id,
            "name": doc["name"],
            "file_path": None,
            "totalPages": doc["totalPages"] or 1,
            "totalChunks": len(chunks),
            "extractedText": doc["extractedText"],
            "createdAt": now_iso,
            "updatedAt": now_iso,
            "format": doc["format"],
            "rawContent": doc["rawContent"],
            "ownerId": user_id,
        },
        chunks,
    )
    ret = get_pdf_document_by_id(doc_id, user_id)
    if not ret:
        raise HTTPException(status_code=500, detail="Failed to save cloud document.")
    return ret


@router.get("/documents")
async def list_cloud_documents(user_id: int = Depends(get_current_user_id)) -> List[Dict[str, Any]]:
    """The cloud documents the caller may see: their own and the old unowned ones."""
    return get_all_pdf_documents(user_id)


@router.get("/documents/{doc_id}")
async def get_cloud_document(doc_id: str, user_id: int = Depends(get_current_user_id)) -> Dict[str, Any]:
    """A cloud document the caller may see, with its chunks."""
    doc = get_pdf_document_by_id(doc_id, user_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Cloud document not found.")
    return doc


@router.delete("/documents/{doc_id}")
async def delete_cloud_doc(doc_id: str, user_id: int = Depends(get_current_user_id)) -> Dict[str, str]:
    """Delete a cloud document the caller may see, from the database and the disk."""
    found, file_path = delete_pdf_document(doc_id, user_id)
    if not found:
        raise HTTPException(status_code=404, detail="Cloud document not found.")
    if file_path and os.path.exists(file_path):
        try:
            os.remove(file_path)
        except OSError:
            pass
    return {"status": "deleted", "id": doc_id}


# ─────────────────────────────────────────────────────────────────────────────
# Reader AI: help while reading (assist) and the interactive workbook, written in pages: the outline first, then ONE
# chapter per request when the reader opens it. Stateless: the reader keeps everything on the device and sends the
# passage or the workbook's parts with each call. Checks and prompts: reader_ai.py. Twin: fe-apis/pdf/aiHandlers.ts.
# ─────────────────────────────────────────────────────────────────────────────

# Per provider request, in seconds: a chapter is a long answer.
_READER_AI_TIMEOUT_S = 240


def _call_reader_ai(prompt: str, max_tokens: int, settings: AISettings) -> str:
    try:
        raw = call_ai_text(prompt, settings, max_tokens=max_tokens, timeout=_READER_AI_TIMEOUT_S)
    except Exception as exc:
        message = str(exc)
        if "No API key configured" in message:
            raise HTTPException(status_code=400, detail=message)
        raise HTTPException(status_code=502, detail=f"The AI call failed: {message}")
    if not (raw or "").strip():
        raise HTTPException(status_code=502, detail="The AI returned an empty answer. Try again.")
    return raw


def _run_reader_ai(path: str, body: Dict[str, Any]) -> Dict[str, Any]:
    settings = AISettings(**{k: v for k, v in body.items() if k in AISettings.model_fields})
    if path == "assist":
        job = reader_ai.assist_job(body)
        return {"text": reader_ai.clean_assist_answer(_call_reader_ai(job["prompt"], job["max_tokens"], settings))}
    if path == "workbook/outline":
        job = reader_ai.outline_job(body)
        parsed = extract_json_object_lenient(_call_reader_ai(job["prompt"], job["max_tokens"], settings))
        return {"content": reader_ai.finish_outline(parsed, job["part_count"])}
    if path == "workbook/section":
        job = reader_ai.section_job(body)
        parsed = extract_json_object_lenient(_call_reader_ai(job["prompt"], job["max_tokens"], settings))
        return {"blocks": reader_ai.finish_section(parsed, job["section_id"])}
    if path == "workbook/explain":
        job = reader_ai.explain_job(body)
        return {"text": reader_ai.finish_explain(_call_reader_ai(job["prompt"], job["max_tokens"], settings))}
    raise HTTPException(status_code=404, detail="Not found.")


@router.post("/ai/{path:path}")
async def reader_ai_endpoint(path: str, request: Request) -> Dict[str, Any]:
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=422, detail="Send the request as a JSON object.")
    if not isinstance(body, dict):
        raise HTTPException(status_code=422, detail="Send the request as a JSON object.")
    try:
        # The AI call blocks: run it in the threadpool so the event loop keeps serving other requests.
        return await run_in_threadpool(_run_reader_ai, path, body)
    except reader_ai.ReaderAiError as err:
        raise HTTPException(status_code=err.status_code, detail=err.detail)
    except GenerationError as err:
        raise HTTPException(status_code=err.status_code, detail=err.detail)
