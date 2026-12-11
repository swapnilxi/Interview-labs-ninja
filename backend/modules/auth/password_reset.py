"""Email password recovery. Keep the token format in sync with fe-apis/auth/passwordReset.ts."""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from modules.auth.db import get_user_by_email, get_user_by_id, set_user_password
from modules.auth.security import hash_password

router = APIRouter(prefix="/auth", tags=["auth"])
_TOKEN_RE = re.compile(r"([1-9][0-9]{0,15})\.([0-9]{1,12})\.([a-f0-9]{64})")
_INVALID_LINK = "This reset link is invalid or expired. Request a new link."
_EMAIL_WINDOW = 300
_RESET_TTL = 1800
_logger = logging.getLogger(__name__)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(max_length=254)


class ResetPasswordRequest(BaseModel):
    token: str = Field(max_length=100)
    password: str = Field(min_length=8, max_length=72)


def _signature(secret: str, user: dict, expires_at: int) -> str:
    message = f"{user['id']}.{expires_at}.{user['password_hash']}"
    return hmac.new(f"password-reset:{secret}".encode(), message.encode(), hashlib.sha256).hexdigest()


def _send_email(api_key: str, sender: str, recipient: str, link: str, key: str) -> None:
    message = {
        "from": sender,
        "to": [recipient],
        "subject": "Reset your LabNinja password",
        "text": f"Reset your LabNinja password using this link:\n\n{link}\n\n"
                "It expires within 30 minutes. If you didn't request a reset, you can ignore this email.",
    }
    request = Request(
        "https://api.resend.com/emails",
        data=json.dumps(message).encode(),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "Idempotency-Key": key},
        method="POST",
    )
    try:
        with urlopen(request, timeout=8):
            pass
    except OSError as exc:
        # The response stays generic so mail delivery failures cannot identify registered addresses.
        _logger.warning("Password reset email delivery failed (%s)", getattr(exc, "code", type(exc).__name__))


@router.post("/forgot-password", status_code=202)
def forgot_password(payload: ForgotPasswordRequest) -> dict:
    api_key = os.environ.get("LABNINJA_RESEND_API_KEY")
    sender = os.environ.get("LABNINJA_PASSWORD_RESET_FROM")
    origin = os.environ.get("LABNINJA_PUBLIC_URL", "").strip().rstrip("/")
    secret = os.environ.get("LABNINJA_JWT_SECRET")
    unavailable = HTTPException(503, "Password reset email is unavailable. Please contact an administrator.")
    try:
        parsed = urlsplit(origin)
    except ValueError:
        raise unavailable
    if not (
        api_key and sender and secret and parsed.hostname
        and (parsed.scheme == "https" or (parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1"}))
        and parsed.username is None and parsed.password is None
        and not (parsed.path or parsed.query or parsed.fragment)
    ):
        raise unavailable

    user = get_user_by_email(payload.email.strip().lower())
    if user:
        # Repeated requests for the same account within this window send the same email.
        expires_at = int(time.time()) // _EMAIL_WINDOW * _EMAIL_WINDOW + _RESET_TTL
        token = f"{user['id']}.{expires_at}.{_signature(secret, user, expires_at)}"
        key = "password-reset/" + hashlib.sha256(token.encode()).hexdigest()
        _send_email(api_key, sender, user["email"], f"{origin}/login/recover#token={token}", key)
    return {"ok": True}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest) -> dict:
    if len(payload.password.encode()) > 72:
        raise HTTPException(422, "Use at most 72 bytes for your password.")
    match = _TOKEN_RE.fullmatch(payload.token)
    secret = os.environ.get("LABNINJA_JWT_SECRET")
    if not match or not secret:
        raise HTTPException(400, _INVALID_LINK)
    user_id, expires_at = int(match[1]), int(match[2])
    user = get_user_by_id(user_id) if time.time() < expires_at else None
    if not user or not hmac.compare_digest(match[3], _signature(secret, user, expires_at)):
        raise HTTPException(400, _INVALID_LINK)
    if not set_user_password(
        user_id, hash_password(payload.password), previous_hash=user["password_hash"], expires_at=expires_at
    ):
        raise HTTPException(400, _INVALID_LINK)
    return {"ok": True}
