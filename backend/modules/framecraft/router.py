"""/api/framecraft: Framecraft (Video Generator) in fastapi mode.

Twin of `frontend/fe-apis/framecraft/index.ts` + `server/studio.js` (Next.js route `/api/framecraft`):
same actions, JSON bodies, error texts and status codes. Errors are `{"error": ...}` (what the Framecraft
browser client reads), not FastAPI's `{"detail": ...}`, so auth is checked here rather than with Depends.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Request
from fastapi.responses import Response, StreamingResponse

from modules.auth.db import get_user_by_id
from modules.auth.dependencies import EDITOR_ROLES
from modules.auth.security import _get_secret, decode_token

from . import jsutil as js
from .references import ReferenceLibrary
from .studio import RequestError, UpstreamTimeout, handle
from .workspace import account_workspace

router = APIRouter(tags=["Framecraft"])

ENDPOINT = "/api/framecraft"
MAX_SIZE = 4_300_000
ASSET_ID = re.compile(r"[a-f0-9-]{36}", re.IGNORECASE)
DEFAULT_REFERENCE_ROOT = Path(__file__).resolve().parent / "reference"


def _json(status: int, body, headers: Optional[dict] = None) -> Response:
    return Response(js.stringify(body), status_code=status, media_type="application/json",
                    headers={"Cache-Control": "no-store", **(headers or {})})


def _plain_json(status: int, body) -> Response:
    """`Response.json(...)` in index.ts (no Cache-Control)."""
    return Response(js.stringify(body), status_code=status, media_type="application/json")


_library: Optional[ReferenceLibrary] = None


def reference_library() -> Optional[ReferenceLibrary]:
    """Reference videos on this server's disk. Off on Vercel (no lasting disk), like the Next.js twin."""
    global _library
    if os.environ.get("VERCEL"):
        return None
    root = Path(os.environ["FRAMECRAFT_REFERENCE_DIR"]).resolve() if os.environ.get("FRAMECRAFT_REFERENCE_DIR") \
        else DEFAULT_REFERENCE_ROOT
    if _library is None or _library.root != root:
        _library = ReferenceLibrary(root, secret=f"framecraft-reference:{_get_secret()}")
    return _library


def _user(request: Request) -> Optional[dict]:
    header = request.headers.get("authorization") or ""
    if not header.startswith("Bearer "):
        return None
    claims = decode_token(header[7:].strip())
    try:
        return get_user_by_id(int(claims["sub"])) if claims else None
    except (KeyError, ValueError, TypeError):
        return None


def _video(request: Request, file: Path, kind: str) -> Response:
    """Range-aware file response; same headers and rules as video-stream.js."""
    try:
        descriptor = os.open(file, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    except OSError:
        return Response(status_code=404)
    handle = os.fdopen(descriptor, "rb")
    try:
        info = os.fstat(descriptor)
        size = info.st_size
        import stat as _stat

        if not _stat.S_ISREG(info.st_mode) or not size:
            handle.close()
            return Response(status_code=404)
        headers = {"Content-Type": kind, "Cache-Control": "private, no-store", "Accept-Ranges": "bytes",
                   "X-Content-Type-Options": "nosniff"}
        start, end, status = 0, size - 1, 200
        wanted = request.headers.get("range")
        if wanted:
            match = re.fullmatch(r"bytes=(\d*)-(\d*)", wanted)
            low, high = (match.group(1), match.group(2)) if match else ("", "")
            if low:
                start = int(low)
                if high:
                    end = min(end, int(high))
            elif high:
                start = max(0, size - int(high))
            if (not low and not high) or start >= size or start > end:
                handle.close()
                return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
            headers["Content-Range"] = f"bytes {start}-{end}/{size}"
            status = 206
        headers["Content-Length"] = str(end - start + 1)
        if request.method == "HEAD":
            handle.close()
            return Response(status_code=status, headers=headers)
    except Exception:
        handle.close()
        return Response(status_code=404)

    def chunks():
        try:
            handle.seek(start)
            remaining = end - start + 1
            while remaining > 0:
                data = handle.read(min(1024 * 1024, remaining))
                if not data:
                    break
                remaining -= len(data)
                yield data
        finally:
            handle.close()

    return StreamingResponse(chunks(), status_code=status, headers=headers)


@router.api_route(ENDPOINT, methods=["GET", "HEAD", "POST"])
async def framecraft(request: Request) -> Response:
    query = request.query_params
    references = reference_library()

    if request.method in ("GET", "HEAD") and "reference" in query:
        found = references.locate(query.get("reference"), query.get("token")) if references else None
        if not found or not found[0].exists():
            return Response(status_code=404)
        return _video(request, found[0], found[1])

    user = _user(request)
    if not user:
        return _plain_json(401, {"error": "Log in to use Framecraft."})
    if user.get("status", "approved") != "approved":
        return _plain_json(403, {"error": "An approved account is required to use Framecraft."})
    can_edit_references = user.get("role") in EDITOR_ROLES

    if request.method == "POST" and query.get("upload") == "reference":
        if not references:
            return _json(403, {"error": "The reference folder is unavailable."})
        if not can_edit_references:
            return _json(403, {"error": "Only editors can change the reference folders."})
        try:
            video = await references.upload(request.stream(), query.get("folder"), query.get("name"),
                                            request.headers.get("content-length"))
            return _json(200, video)
        except Exception as error:
            return _json(400, {"error": str(error) or "The reference video could not be saved."})

    workspace = None

    def get_workspace():
        nonlocal workspace
        if workspace is None:
            workspace = account_workspace(user["id"])
        return workspace

    try:
        if request.method == "GET":
            asset_id = query.get("asset")
            if not asset_id or not ASSET_ID.fullmatch(asset_id):
                return Response(status_code=404)
            asset = get_workspace().asset(asset_id)
            if not asset:
                return Response(status_code=404)
            return Response(asset["bytes"], media_type=asset["type"],
                            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})
        return await _studio(request, get_workspace, references, can_edit_references)
    except Exception as error:
        print("Framecraft workspace request failed:", type(error).__name__)
        return _plain_json(503, {"error": "Brand Factory storage is temporarily unavailable."})
    finally:
        if workspace is not None:
            try:
                workspace.close()
            except Exception:
                pass


async def _studio(request: Request, get_workspace, references, can_edit_references: bool) -> Response:
    """studio.js `studio()`: method, content type and size checks, then one action, errors mapped the same way."""
    if request.method != "POST":
        return _json(405, {"error": "Use POST."}, {"Allow": "POST"})
    if not re.match(r"^application/json(?:;|$)", request.headers.get("content-type") or "", re.IGNORECASE):
        return _json(415, {"error": "Use application/json."})
    if js.number(request.headers.get("content-length")) > MAX_SIZE:
        return _json(413, {"error": "The request is too large."})
    try:
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > MAX_SIZE:
                raise RequestError("The request is too large.", 413)
        try:
            body = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return _json(400, {"error": "Invalid JSON request."})
        status, result = handle(body, get_workspace, ENDPOINT, references, can_edit_references)
        if isinstance(result, bytes):
            return Response(result, status_code=200, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})
        return _json(status, result)
    except RequestError as error:
        return _json(error.status, {"error": error.message})
    except UpstreamTimeout:
        return _json(504, {"error": "The provider timed out. Try again."})
    except Exception:
        return _json(502, {"error": "The provider request failed. Try again."})
