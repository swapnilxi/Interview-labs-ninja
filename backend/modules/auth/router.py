"""Auth endpoints: signup, login, logout, current-user profile."""

from __future__ import annotations

import re
import sqlite3

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from modules.auth.db import create_user, get_permission_overrides, get_profile, get_user_by_email, upsert_profile
from modules.auth.dependencies import effective_permissions, get_current_active_user, get_current_user
from modules.auth.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class SignupRequest(BaseModel):
    email: str
    password: str = Field(min_length=8)
    display_name: str | None = None


class LoginRequest(BaseModel):
    email: str
    password: str


MAX_CUSTOM_MODELS = 100
_URL_RE = re.compile(r"^https?://\S+$")


class CustomModelEntry(BaseModel):
    """A model the user added to a provider's list, or (provider "custom") their own OpenAI-compatible endpoint.

    Never a key: unknown fields are dropped, so a key sent by mistake is not stored. Twin (same limits, same stored
    JSON): normalizeCustomModels() in frontend/fe-apis/account/index.ts; the client shape is UserModel in
    frontend/src/lib/services/settingsService.ts.
    """

    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    provider: Literal["gemini", "vertex", "deepseek", "groq", "openai", "anthropic", "openrouter", "ollama", "custom"]
    model: str = Field(min_length=1, max_length=200)
    name: str | None = Field(default=None, max_length=80)
    base_url: str | None = Field(default=None, max_length=500)

    @field_validator("name", "base_url")
    @classmethod
    def _blank_is_none(cls, value: str | None) -> str | None:
        return value or None

    @model_validator(mode="after")
    def _endpoint_needs_url(self) -> "CustomModelEntry":
        if self.provider != "custom":
            self.base_url = None
        elif not self.base_url or not _URL_RE.match(self.base_url):
            raise ValueError("an endpoint needs a base_url starting with http:// or https://")
        return self


class ProfileUpdateRequest(BaseModel):
    text_generation_model: str | None = None
    answer_model: str | None = None
    ai_provider: str | None = None
    ollama_url: str | None = None
    ollama_model: str | None = None
    custom_models: list[CustomModelEntry] | None = Field(default=None, max_length=MAX_CUSTOM_MODELS)

    @field_validator("custom_models")
    @classmethod
    def _unique_ids(cls, value: list[CustomModelEntry] | None) -> list[CustomModelEntry] | None:
        if value is not None:
            ids = [entry.id for entry in value]
            if len(ids) != len(set(ids)):
                raise ValueError("custom model ids must be unique")
        return value


def _public_user(user: dict) -> dict:
    # get_current_user() attaches permission_overrides already; signup/login's raw DB dict
    # doesn't, so fetch it fresh there (a brand-new signup just gets the empty default).
    overrides = user.get("permission_overrides")
    if overrides is None:
        overrides = get_permission_overrides(user["id"])
    return {
        "id": user["id"],
        "email": user["email"],
        "display_name": user["display_name"],
        "role": user.get("role", "user"),
        "status": user.get("status", "approved"),
        "created_at": user["created_at"],
        "permissions": effective_permissions({**user, "permission_overrides": overrides}),
    }


def _auth_response(user: dict) -> dict:
    token = create_access_token(user_id=user["id"], email=user["email"], session_version=user["session_version"])
    return {"access_token": token, "token_type": "bearer", "user": _public_user(user)}


@router.post("/signup", status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest) -> dict:
    email = payload.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="Invalid email address")
    try:
        user = create_user(email=email, password_hash=hash_password(payload.password), display_name=payload.display_name)
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    return _auth_response(user)


@router.post("/login")
async def login(payload: LoginRequest) -> dict:
    email = payload.email.strip().lower()
    user = get_user_by_email(email)
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    return _auth_response(user)


@router.post("/logout")
async def logout() -> dict:
    # JWTs are stateless — there's nothing to invalidate server-side. The client
    # simply discards its token. Kept as a real endpoint for a symmetric API.
    return {"ok": True}


@router.get("/me")
async def me(user: dict = Depends(get_current_user)) -> dict:
    return _public_user(user)


@router.get("/profile")
async def read_profile(user: dict = Depends(get_current_active_user)) -> dict:
    return get_profile(user["id"]) or {"user_id": user["id"]}


@router.put("/profile")
async def update_profile(payload: ProfileUpdateRequest, user: dict = Depends(get_current_active_user)) -> dict:
    return upsert_profile(user["id"], **payload.model_dump())
