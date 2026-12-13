"""Authenticated access to the shared LaTeX CV converter."""

import json

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from reportlab.platypus.doctemplate import LayoutError
from starlette.concurrency import run_in_threadpool

from frontend.latex_cv.api import MAX_BODY_BYTES, convert, template_catalog
from modules.auth.dependencies import get_current_user_id

router = APIRouter(tags=["career-studio"], dependencies=[Depends(get_current_user_id)])


@router.get("/career/latex-cv")
@router.get("/api/career-latex", include_in_schema=False)
def latex_templates():
    return JSONResponse(template_catalog(), headers={"Cache-Control": "no-store"})


@router.post("/career/latex-cv")
@router.post("/api/career-latex", include_in_schema=False)
async def convert_latex_cv(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY_BYTES:
            raise HTTPException(413, "The CV input is too large.")
        body.extend(chunk)
    try:
        result = await run_in_threadpool(convert, json.loads(body))
    except (ValueError, TypeError, RecursionError, LayoutError) as exc:
        message = str(exc) if type(exc) is ValueError else "Check the CV content and page layout."
        raise HTTPException(422, message) from None
    return JSONResponse(result, headers={"Cache-Control": "no-store"})
