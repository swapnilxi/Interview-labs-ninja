"""FastAPI router for certificate verification (/api/verify/*)."""

from __future__ import annotations

import re
from typing import Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel

from modules.auth.dependencies import get_optional_user, has_permission, require_permission
from modules.verify import db as verify_db

def require_verify_admin(user: dict = Depends(require_permission("users:manage"))) -> dict:
    if user.get("role") not in ("admin", "superadmin"):
        raise HTTPException(status_code=403, detail="Admin permission required.")
    return user


router = APIRouter(prefix="/api/verify", tags=["verify"])


class CompanyCreateRequest(BaseModel):
    name: str
    slug: Optional[str] = None
    description: str = ""
    website: str = ""


class CompanyUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    website: Optional[str] = None


class CheckRequest(BaseModel):
    serial_no: Optional[str] = None
    sno: Optional[str] = None


class CertificateCreateRequest(BaseModel):
    serial_no: Optional[str] = None
    serial_nos: Optional[Union[list[str], str]] = None
    holder_name: str = ""
    title: str = ""
    issued_at: str = ""
    status: str = "valid"


class CertificateUpdateRequest(BaseModel):
    serial_no: Optional[str] = None
    holder_name: Optional[str] = None
    title: Optional[str] = None
    issued_at: Optional[str] = None
    status: Optional[str] = None


@router.get("/companies")
def list_companies(response: Response, user: Optional[dict] = Depends(get_optional_user)) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    is_admin = bool(user and user.get("status", "approved") == "approved" and user.get("role") in ("admin", "superadmin") and has_permission(user, "users:manage"))
    return {"companies": verify_db.list_companies(include_counts=is_admin)}


@router.post("/companies", status_code=status.HTTP_201_CREATED)
def create_company(body: CompanyCreateRequest, admin: dict = Depends(require_verify_admin)) -> dict:
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Company name is required.")
    slug = verify_db.sanitize_slug(body.slug or name)
    if not slug:
        raise HTTPException(status_code=400, detail="Valid company slug is required.")
    if verify_db.get_company_by_slug(slug):
        raise HTTPException(status_code=409, detail=f'Company "{slug}" already exists.')
    company = verify_db.create_company(
        name=name,
        slug=slug,
        description=body.description.strip(),
        website=body.website.strip(),
        created_by=admin["id"],
    )
    return {"company": company}


@router.get("/companies/{slug}")
def get_company(slug: str) -> dict:
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    return {
        "company": {
            "id": company["id"],
            "slug": company["slug"],
            "name": company["name"],
            "description": company["description"],
            "website": company["website"],
            "created_at": company["created_at"],
            "updated_at": company["updated_at"],
        }
    }


@router.patch("/companies/{slug}")
def update_company(
    slug: str,
    body: CompanyUpdateRequest,
    _admin: dict = Depends(require_verify_admin),
) -> dict:
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    next_name = body.name.strip() if body.name is not None else company["name"]
    if not next_name:
        raise HTTPException(status_code=400, detail="Company name cannot be empty.")
    next_desc = body.description.strip() if body.description is not None else company["description"]
    next_site = body.website.strip() if body.website is not None else company["website"]
    updated = verify_db.update_company(company["id"], next_name, next_desc, next_site)
    return {"company": updated}


@router.delete("/companies/{slug}")
def delete_company(slug: str, _admin: dict = Depends(require_verify_admin)) -> dict:
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    verify_db.delete_company(company["id"])
    return {"ok": True}


def _run_check(slug: str, serial_no: str) -> dict:
    clean = serial_no.strip()
    if not clean:
        raise HTTPException(status_code=400, detail="Please enter a serial number.")
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    cert = verify_db.check_certificate(company["id"], clean)
    return {
        "found": cert is not None,
        "valid": bool(cert and cert["status"] == "valid"),
        "company": {
            "slug": company["slug"],
            "name": company["name"],
            "website": company["website"],
        },
        "certificate": (
            {
                "serial_no": cert["serial_no"],
                "status": cert["status"],
            }
            if cert
            else None
        ),
    }


@router.get("/companies/{slug}/check")
def check_certificate_get(
    slug: str,
    response: Response,
    sno: Optional[str] = Query(default=None),
    serial_no: Optional[str] = Query(default=None),
) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    return _run_check(slug, sno or serial_no or "")


@router.post("/companies/{slug}/check")
def check_certificate_post(slug: str, body: CheckRequest, response: Response) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    return _run_check(slug, body.serial_no or body.sno or "")


@router.get("/companies/{slug}/certificates")
def list_certificates(
    slug: str,
    response: Response,
    _admin: dict = Depends(require_verify_admin),
) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    return {"company": company, "certificates": verify_db.list_certificates(company["id"])}


@router.post("/companies/{slug}/certificates", status_code=status.HTTP_201_CREATED)
def add_certificates(
    slug: str,
    body: CertificateCreateRequest,
    admin: dict = Depends(require_verify_admin),
) -> dict:
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")

    raw_list: list[str] = []
    if isinstance(body.serial_nos, list):
        raw_list = [str(s).strip() for s in body.serial_nos]
    elif isinstance(body.serial_nos, str):
        raw_list = [s.strip() for s in re.split(r"[\n,]+", body.serial_nos)]
    elif body.serial_no is not None:
        raw_list = [body.serial_no.strip()]

    unique_list = list(dict.fromkeys([s for s in raw_list if s]))
    if not unique_list:
        raise HTTPException(status_code=400, detail="At least one serial number is required.")

    status_val = "revoked" if body.status == "revoked" else "valid"
    added, skipped, certificates = verify_db.add_certificates(
        company_id=company["id"],
        serial_nos=unique_list,
        holder_name=body.holder_name.strip(),
        title=body.title.strip(),
        issued_at=body.issued_at.strip(),
        status_val=status_val,
        created_by=admin["id"],
    )
    return {"added": added, "skipped": skipped, "certificates": certificates}


@router.patch("/companies/{slug}/certificates/{cert_id}")
def update_certificate(
    slug: str,
    cert_id: int,
    body: CertificateUpdateRequest,
    _admin: dict = Depends(require_verify_admin),
) -> dict:
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    if body.serial_no is not None and not body.serial_no.strip():
        raise HTTPException(status_code=400, detail="Serial number cannot be empty.")
    try:
        updated = verify_db.update_certificate(
            company["id"],
            cert_id,
            body.serial_no,
            body.holder_name,
            body.title,
            body.issued_at,
            body.status,
        )
    except verify_db.DuplicateSerialError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Certificate not found.")
    return {"certificate": updated}


@router.delete("/companies/{slug}/certificates/{cert_id}")
def delete_certificate(
    slug: str,
    cert_id: int,
    _admin: dict = Depends(require_verify_admin),
) -> dict:
    company = verify_db.get_company_by_slug(slug)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    if not verify_db.delete_certificate(company["id"], cert_id):
        raise HTTPException(status_code=404, detail="Certificate not found.")
    return {"ok": True}
