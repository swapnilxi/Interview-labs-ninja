"""The Python client for the shared snapshot table in frontend/src/lib/server/tursoSnapshot.mjs."""

import base64
import gzip
import json
import uuid
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

_SCHEMA = """
CREATE TABLE IF NOT EXISTS labninja_snapshots (
    db_name TEXT PRIMARY KEY,
    data BLOB NOT NULL,
    version TEXT NOT NULL,
    updated_by TEXT NOT NULL
)
"""


class TursoSnapshotStore:
    def __init__(self, database_url: str, auth_token: str):
        if not database_url or not auth_token:
            raise ValueError("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN together.")
        url = urlsplit(database_url.replace("libsql://", "https://", 1))
        local = url.hostname in {"localhost", "127.0.0.1"}
        if (
            not url.hostname or (url.scheme != "https" and not (local and url.scheme == "http"))
            or url.username is not None or url.password is not None
            or url.path not in ("", "/") or url.query or url.fragment
        ):
            raise ValueError("TURSO_DATABASE_URL must be a database origin.")
        self.endpoint = f"{url.scheme}://{url.netloc}/v2/pipeline"
        self.auth_token = auth_token
        self.ready = False

    def _pipeline(self, sql: str, args: tuple[str | bytes, ...]) -> dict:
        encoded = [
            {"type": "blob", "base64": base64.b64encode(arg).decode()}
            if isinstance(arg, bytes) else {"type": "text", "value": arg}
            for arg in args
        ]
        request = Request(
            self.endpoint,
            data=json.dumps({"requests": [
                {"type": "execute", "stmt": {"sql": sql, "args": encoded}},
                {"type": "close"},
            ]}).encode(),
            headers={"Authorization": f"Bearer {self.auth_token}", "Content-Type": "application/json"},
            method="POST",
        )
        with urlopen(request, timeout=10) as response:
            result = json.load(response)["results"][0]
        if result["type"] != "ok":
            raise OSError("Turso snapshot query failed")
        return result["response"]["result"]

    def _execute(self, sql: str, *args: str | bytes) -> dict:
        if not self.ready:
            self._pipeline(_SCHEMA, ())
            self.ready = True
        return self._pipeline(sql, args)

    def version(self, db: str) -> str | None:
        rows = self._execute("SELECT version FROM labninja_snapshots WHERE db_name = ?", db)["rows"]
        return rows[0][0]["value"] if rows else None

    def fetch(self, db: str) -> tuple[bytes, str] | None:
        rows = self._execute("SELECT data, version FROM labninja_snapshots WHERE db_name = ?", db)["rows"]
        if not rows:
            return None
        data, version = rows[0]
        return gzip.decompress(base64.b64decode(data["base64"])), version["value"]

    def put(self, db: str, data: bytes, base: str | None, by: str) -> str | None:
        version = str(uuid.uuid4())
        compressed = gzip.compress(data, compresslevel=6)
        if base is None:
            result = self._execute(
                "INSERT INTO labninja_snapshots (db_name, data, version, updated_by) "
                "VALUES (?, ?, ?, ?) ON CONFLICT (db_name) DO NOTHING",
                db, compressed, version, by,
            )
        else:
            result = self._execute(
                "UPDATE labninja_snapshots SET data = ?, version = ?, updated_by = ? WHERE db_name = ? AND version = ?",
                compressed, version, by, db, base,
            )
        return version if result["affected_row_count"] == 1 else None

    def force_put(self, db: str, data: bytes, by: str) -> str:
        version = str(uuid.uuid4())
        self._execute(
            "INSERT INTO labninja_snapshots (db_name, data, version, updated_by) VALUES (?, ?, ?, ?) "
            "ON CONFLICT (db_name) DO UPDATE "
            "SET data = excluded.data, version = excluded.version, updated_by = excluded.updated_by",
            db, gzip.compress(data, compresslevel=6), version, by,
        )
        return version
