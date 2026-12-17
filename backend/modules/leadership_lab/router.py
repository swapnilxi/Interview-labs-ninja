"""Private Leadership Lab records. Curriculum is distributed with the frontend."""
import json
import sqlite3
from contextlib import closing
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from modules.auth.dependencies import get_current_user_id
from modules.common.ai import AISettings, call_ai_text
from modules.common.db import get_db_path

router = APIRouter(prefix="/leadership-data", tags=["leadership"])
SCHEMA = """
CREATE TABLE IF NOT EXISTS leadership_records (
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, kind, id)
)
"""


class RecordUpdate(BaseModel):
    kind: Literal["lesson", "scenario", "journal", "assessment", "reading"]
    id: str = Field(pattern=r"^[a-zA-Z0-9-]{1,100}$")
    data: dict[str, Any]


@router.get("")
def list_records(user_id: int = Depends(get_current_user_id)):
    with closing(sqlite3.connect(get_db_path())) as db, db:
        db.execute(SCHEMA)
        return [
            {"kind": kind, "id": key, "data": json.loads(data), "updatedAt": updated}
            for kind, key, data, updated in db.execute(
                "SELECT kind, id, data, updated_at FROM leadership_records WHERE user_id = ? ORDER BY updated_at DESC",
                (user_id,),
            )
        ]


@router.put("")
def save_record(record: RecordUpdate, user_id: int = Depends(get_current_user_id)):
    payload = json.dumps(record.data, ensure_ascii=False)
    if len(payload) > 40000:
        raise HTTPException(422, "This entry is too long.")
    with closing(sqlite3.connect(get_db_path())) as db, db:
        db.execute(SCHEMA)
        updated, = db.execute(
            """INSERT INTO leadership_records VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
               ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
               RETURNING updated_at""",
            (user_id, record.kind, record.id, payload),
        ).fetchone()
    return {**record.model_dump(), "updatedAt": updated}


class CoachingRequest(AISettings):
    prompt: str = Field(min_length=1, max_length=24000)


@router.post("")
def coach_response(request: CoachingRequest, _user_id: int = Depends(get_current_user_id)):
    try:
        message = call_ai_text(request.prompt, request, max_tokens=1400)
        if message.strip():
            return {"message": message}
    except Exception:
        pass
    raise HTTPException(502, "AI coaching is unavailable.")
