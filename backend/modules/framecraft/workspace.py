"""Brand Factory workspace: brands, versions, assets, video history, styles, settings, feedback.

Twin of `frontend/fe-apis/framecraft/server/workspace.js` (`createWorkspace`, `openWorkspace`) and
`frontend/fe-apis/framecraft/workspace.ts` (the Neon store). Same storage, so both servers see the same brands:
- `DATABASE_URL` set: the `framecraft_*` Postgres tables, one `account` column per Lab Ninja user;
- otherwise: `<data dir>/framecraft/<user id>/workspace.sqlite` (the data dir is next to lab_ninja.sqlite3).
Error texts and stored JSON match the JS version. Change both.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import sqlite3
import threading
import uuid
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import quote

from . import jsutil as js
from .catalog import ASSET_CATEGORIES, BRAND_FIELDS, ENFORCEMENT_LEVELS

# ── Stores ────────────────────────────────────────────────────────────────────────────────────────

_SQLITE_SCHEMA = """
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS brands (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS versions (brand TEXT NOT NULL REFERENCES brands(id), version INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(brand,version));
CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id), data TEXT NOT NULL, bytes BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS styles (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS feedback (brand TEXT NOT NULL REFERENCES brands(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stock_cache (key TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL);
"""

_TABLES = {"brands", "versions", "assets", "projects", "styles", "settings", "feedback", "stock_cache"}
_COLUMNS = re.compile(r"^[a-z_]+(?:,[a-z_]+)*$")
_ORDER = re.compile(r"^[a-z_]+(?: (?:ASC|DESC))?$")


def _check(table: str, columns: str = "data", order: str = "") -> None:
    if table not in _TABLES or not _COLUMNS.match(columns) or (order and not _ORDER.match(order)):
        raise ValueError("Unknown workspace table.")


class SqliteStore:
    def __init__(self, directory: Path):
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.db = sqlite3.connect(str(directory / "workspace.sqlite"), isolation_level=None, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(_SQLITE_SCHEMA)

    def select(self, table: str, where: Optional[dict] = None, columns: str = "data", order: str = "",
               limit: Optional[int] = None) -> list[dict]:
        _check(table, columns, order)
        where = where or {}
        sql = (f"SELECT {columns} FROM {table}"
               + (" WHERE " + " AND ".join(f"{key}=?" for key in where) if where else "")
               + (f" ORDER BY {order}" if order else "") + (f" LIMIT {int(limit)}" if limit else ""))
        return [dict(row) for row in self.db.execute(sql, list(where.values())).fetchall()]

    def insert(self, table: str, record: dict, conflict: tuple = ()) -> None:
        _check(table)
        keys = list(record)
        update = [key for key in keys if key not in conflict]
        sql = (f"INSERT INTO {table} ({','.join(keys)}) VALUES ({','.join('?' for _ in keys)})"
               + (f" ON CONFLICT ({','.join(conflict)}) DO UPDATE SET " + ",".join(f"{k}=excluded.{k}" for k in update)
                  if conflict else ""))
        self.db.execute(sql, list(record.values()))

    def copy_asset(self, source: str, id: str, brand: str, data: str) -> None:
        self.db.execute("INSERT INTO assets SELECT ?, ?, ?, bytes FROM assets WHERE id=?", (id, brand, data, source))

    def purge_stock(self, now: int) -> None:
        self.db.execute("DELETE FROM stock_cache WHERE expires<=?", (now,))

    def transaction(self, action: Callable[[], Any]) -> Any:
        self.db.execute("BEGIN IMMEDIATE")
        try:
            result = action()
            self.db.execute("COMMIT")
            return result
        except BaseException:
            self.db.execute("ROLLBACK")
            raise

    def close(self) -> None:
        self.db.close()


_PG_TABLES = {
    "brands": "id text NOT NULL, PRIMARY KEY (account, id)",
    "versions": "brand text NOT NULL, version integer NOT NULL, PRIMARY KEY (account, brand, version)",
    "assets": "id text NOT NULL, brand text NOT NULL, bytes bytea NOT NULL, PRIMARY KEY (account, id)",
    "projects": "id text NOT NULL, brand text NOT NULL, PRIMARY KEY (account, id)",
    "styles": "id text NOT NULL, PRIMARY KEY (account, id)",
    "settings": "name text NOT NULL, PRIMARY KEY (account, name)",
    "feedback": "brand text NOT NULL",
    "stock_cache": "key text NOT NULL, expires bigint NOT NULL, PRIMARY KEY (account, key)",
}
_PG_SCHEMA = "\n".join(
    [f"""CREATE TABLE IF NOT EXISTS framecraft_{table} (
    account integer NOT NULL, rowid bigint GENERATED ALWAYS AS IDENTITY, data jsonb NOT NULL, {columns}
  );""" for table, columns in _PG_TABLES.items()]
    + [
        "CREATE INDEX IF NOT EXISTS framecraft_assets_brand ON framecraft_assets (account, brand);",
        "CREATE INDEX IF NOT EXISTS framecraft_projects_brand ON framecraft_projects (account, brand, rowid DESC);",
        "CREATE INDEX IF NOT EXISTS framecraft_feedback_brand ON framecraft_feedback (account, brand, rowid DESC);",
    ]
)
_pg_schema_ready = False
_pg_schema_lock = threading.Lock()
_UNAVAILABLE = "Brand Factory storage is temporarily unavailable."


class PostgresStore:
    def __init__(self, database_url: str, account: int):
        self.url = database_url
        self.account = account
        self.conn = None

    def _connect(self):
        global _pg_schema_ready
        if self.conn is not None:
            return self.conn
        import psycopg

        conn = psycopg.connect(self.url, autocommit=True, connect_timeout=10)
        try:
            with _pg_schema_lock:
                if not _pg_schema_ready:
                    # Serialize initialization across servers sharing this database (same lock as workspace.ts).
                    with conn.transaction():
                        conn.execute("SELECT pg_advisory_xact_lock(1718772589, 0)")
                        conn.execute(_PG_SCHEMA)
                    _pg_schema_ready = True
        except Exception:
            conn.close()
            raise
        self.conn = conn
        return conn

    def _query(self, sql: str, params: list) -> list[dict]:
        try:
            cursor = self._connect().execute(sql, params)
            if cursor.description is None:
                return []
            names = [column.name for column in cursor.description]
            return [dict(zip(names, row)) for row in cursor.fetchall()]
        except Exception as error:
            print("Framecraft database operation failed:", type(error).__name__)
            raise RuntimeError(_UNAVAILABLE) from None

    def select(self, table: str, where: Optional[dict] = None, columns: str = "data", order: str = "",
               limit: Optional[int] = None) -> list[dict]:
        _check(table, columns, order)
        where = where or {}
        predicates = "".join(f" AND {key}=%s" for key in where)
        rows = self._query(
            f"SELECT {columns} FROM framecraft_{table} WHERE account=%s{predicates}"
            + (f" ORDER BY {order}" if order else "") + (f" LIMIT {int(limit)}" if limit else ""),
            [self.account, *where.values()],
        )
        for row in rows:
            if isinstance(row.get("bytes"), memoryview):
                row["bytes"] = bytes(row["bytes"])
        return rows

    def insert(self, table: str, record: dict, conflict: tuple = ()) -> None:
        _check(table)
        keys = list(record)
        values = ",".join("%s::jsonb" if key == "data" else "%s" for key in keys)
        updates = ",".join(f"{key}=excluded.{key}" for key in keys if key not in conflict)
        upsert = f" ON CONFLICT (account,{','.join(conflict)}) DO UPDATE SET {updates}" if conflict else ""
        self._query(f"INSERT INTO framecraft_{table} (account,{','.join(keys)}) VALUES (%s,{values}){upsert}",
                    [self.account, *record.values()])

    def copy_asset(self, source: str, id: str, brand: str, data: str) -> None:
        self._query(
            "INSERT INTO framecraft_assets (account,id,brand,data,bytes) "
            "SELECT account,%s,%s,%s::jsonb,bytes FROM framecraft_assets WHERE account=%s AND id=%s",
            [id, brand, data, self.account, source],
        )

    def purge_stock(self, now: int) -> None:
        self._query("DELETE FROM framecraft_stock_cache WHERE account=%s AND expires<=%s", [self.account, now])

    def transaction(self, action: Callable[[], Any]) -> Any:
        self._query("BEGIN", [])
        try:
            self._query("SELECT pg_advisory_xact_lock(1718772589, %s::integer)", [self.account])
            result = action()
            self._query("COMMIT", [])
            return result
        except BaseException:
            self._query("ROLLBACK", [])
            raise

    def close(self) -> None:
        if self.conn is not None:
            self.conn.close()


# ── Workspace ─────────────────────────────────────────────────────────────────────────────────────

def _kind_of(data: bytes) -> Optional[str]:
    if data[:8] == bytes([137, 80, 78, 71, 13, 10, 26, 10]):
        return "image/png"
    if data[:3] == bytes([255, 216, 255]):
        return "image/jpeg"
    if data[0:4] == b"RIFF":
        if data[8:12] == b"WEBP":
            return "image/webp"
        if data[8:12] == b"WAVE":
            return "audio/wav"
    if data[4:8] == b"ftyp":
        return "video/mp4"
    if data[0:3] == b"ID3" or (len(data) > 1 and data[0] == 255 and (data[1] & 224) == 224):
        return "audio/mpeg"
    if data[:4] == bytes([26, 69, 223, 163]):
        return "video/webm"
    return None


def _b64decode(value: str) -> bytes:
    """Node's lenient Buffer.from(value, 'base64'): ignores junk and missing padding, accepts base64url."""
    text = re.sub(r"[^A-Za-z0-9+/\-_]", "", value.split("=", 1)[0]).replace("-", "+").replace("_", "/")
    text = text[: len(text) - (len(text) % 4 == 1)]
    return base64.b64decode(text + "=" * (-len(text) % 4)) if text else b""


def _json(row: dict) -> Any:
    data = row["data"]
    return json.loads(data) if isinstance(data, str) else data


def _image(asset: dict) -> bool:
    return str(asset.get("type", "")).startswith("image/")


def _sort_desc(rows: list[dict]) -> list[dict]:
    return sorted(rows, key=lambda row: -row["score"])


class Workspace:
    def __init__(self, store):
        self.store = store

    # helpers
    def _list(self, table: str, where: Optional[dict] = None, **options) -> list:
        return [_json(row) for row in self.store.select(table, where, **options)]

    def _all(self) -> list[dict]:
        return self._list("brands")

    def _get(self, id: Any) -> dict:
        found = self._list("brands", {"id": js.clean(id, 36)})
        if not found:
            raise ValueError("Brand was not found.")
        return found[0]

    def _assets(self, brand_id: str) -> list[dict]:
        return self._list("assets", {"brand": brand_id})

    def _history(self, brand_id: str) -> list[dict]:
        return self._list("projects", {"brand": brand_id}, order="rowid DESC", limit=30)

    def _save(self, value: dict, previous: Optional[dict] = None) -> dict:
        name = js.clean(js.get(value, "name"), 100)
        if not name:
            raise ValueError("Enter a brand name.")
        profile = js.get(value, "profile")
        documents = js.get(value, "documents")
        rows = []
        for row in (documents[:24] if isinstance(documents, list) else []):
            item = {"title": js.clean(js.get(row, "title"), 160), "text": js.clean(js.get(row, "text"), 16000)}
            if item["title"] and item["text"]:
                rows.append(item)
        archived = js.truthy(js.get(value, "archived"))
        level = js.get(value, "level")
        brand = {
            "id": (previous or {}).get("id") or str(uuid.uuid4()),
            "name": name,
            "version": ((previous or {}).get("version") or 0) + 1,
            "archived": archived,
            "default": js.truthy(js.get(value, "default")) and not archived,
            "level": level if isinstance(level, str) and level in ENFORCEMENT_LEVELS else "Preferred",
            "profile": {field: js.clean(js.get(profile, field)) for field in BRAND_FIELDS},
            "documents": rows,
        }
        data = js.stringify(brand)
        self.store.insert("brands", {"id": brand["id"], "data": data}, ("id",))
        self.store.insert("versions", {"brand": brand["id"], "version": brand["version"], "data": data})
        if brand["default"]:
            for other in [o for o in self._all() if o.get("default") and o.get("id") != brand["id"]]:
                self._save({**other, "default": False}, other)
        return brand

    def _public(self, brand: dict) -> dict:
        return {**brand, "assets": self._assets(brand["id"]), "history": self._history(brand["id"])}

    @staticmethod
    def _url(endpoint: str, id: str) -> str:
        return endpoint + "?asset=" + quote(id, safe="-_.!~*'()")

    # public surface
    def asset(self, id: Any) -> Optional[dict]:
        rows = self.store.select("assets", {"id": js.clean(id, 36)}, columns="data,bytes")
        return {**_json(rows[0]), "bytes": rows[0]["bytes"]} if rows else None

    def context(self, selection: dict, endpoint: str) -> Optional[dict]:
        mode = js.get(selection, "mode")
        if mode == "none" or not js.truthy(mode):
            return None
        query = js.word_set(js.get(selection, "prompt"))
        brand = None
        if mode == "manual":
            brand = self._get(js.get(selection, "id"))
        elif mode == "auto":
            available = [item for item in self._all() if not js.truthy(item.get("archived"))]
            ranked = _sort_desc([{
                "item": item,
                "score": js.relevance(item.get("name"), query) * 4
                + js.relevance((item.get("profile") or {}).get("products"), query),
            } for item in available])
            if ranked and ranked[0]["score"]:
                brand = ranked[0]["item"]
            else:
                brand = next((item for item in available if item.get("default")), None)
        if not brand:
            return None
        if brand.get("archived"):
            raise ValueError("Choose an active brand.")
        rows = []
        for document in brand.get("documents", []):
            for paragraph in re.split(r"\n\s*\n", document["text"]):
                for text in js.chunks16(paragraph, 650):
                    rows.append({"title": document["title"], "text": text, "score": js.relevance(text, query)})
        excerpts = [{"title": r["title"], "text": r["text"]} for r in _sort_desc([r for r in rows if r["score"]])[:4]]
        assets = self._assets(brand["id"])
        logo = next((a for a in assets if _image(a) and a.get("category") in ("Logo", "Watermark")), None)
        pictures = [a for a in assets if _image(a) and a.get("category") in ("Product image", "Photography", "Character")]
        scored = _sort_desc([{"asset": a, "score": js.relevance(f"{a.get('name')} {a.get('tags')}", query)}
                             for a in pictures])
        image = next((entry["asset"] for entry in scored if entry["score"] > 0), None)
        snapshot = {
            "id": brand["id"], "version": brand["version"], "name": brand["name"], "level": brand["level"],
            "profile": brand["profile"], "excerpts": excerpts,
            "overrides": "" if brand["level"] == "Strict" else js.clean(js.get(selection, "overrides"), 600),
        }
        if logo:
            snapshot["logo"] = {"id": logo["id"], "url": self._url(endpoint, logo["id"])}
        if image:
            snapshot["image"] = {"id": image["id"], "url": self._url(endpoint, image["id"])}
        return snapshot

    def remember(self, snapshot: Optional[dict], story: dict) -> None:
        if not snapshot:
            return
        self.store.insert("projects", {"id": str(uuid.uuid4()), "brand": snapshot["id"], "data": js.stringify({
            "title": story["title"], "created": js.iso_now(), "version": snapshot["version"],
            "scenes": len(story["scenes"]), "snapshot": snapshot,
        })})

    def match_scene_assets(self, brand_id: str, scenes: list[dict]) -> None:
        assets = [a for a in self._assets(brand_id)
                  if _image(a) and a.get("category") in ("Product image", "Photography", "Character")]
        used: set = set()
        for scene in scenes:
            query = js.word_set(" ".join(scene.get(key) or "" for key in ("heading", "narration", "imageQuery")))
            ranked = _sort_desc([{"asset": a, "score": js.relevance(f"{a.get('name')} {a.get('tags')}", query)}
                                 for a in assets if a["id"] not in used])
            if ranked and ranked[0]["score"] and "values" not in scene:
                scene["brandImage"] = ranked[0]["asset"]["id"]
                used.add(ranked[0]["asset"]["id"])

    def style(self, id: Any) -> Optional[dict]:
        found = self._list("styles", {"id": js.clean(id, 36)})
        return found[0] if found else None

    def profile_at(self, id: Any, version: Any) -> Optional[dict]:
        if not js.is_integer(version):
            return None
        found = self._list("versions", {"brand": js.clean(id, 36), "version": int(version)})
        if not found:
            return None
        revision = found[0]
        return {"name": revision.get("name"), "level": revision.get("level"), "profile": revision.get("profile")}

    def internet(self) -> dict:
        found = self._list("settings", {"name": "internet"})
        return {"wikipedia": True, "youtube": True, "commons": True, "openverse": True, "pexels": True,
                "unsplash": True, "pixabay": True, **(found[0] if found and isinstance(found[0], dict) else {})}

    def action(self, body: dict) -> Any:
        operation = js.get(body, "operation")

        def execute() -> Any:
            if operation == "list":
                out = []
                for brand in self._all():
                    profile = brand.get("profile") or {}
                    entry = {key: brand.get(key, js.UNDEFINED) for key in ("id", "name", "version", "default", "archived")}
                    entry["accent"] = profile.get("accent", js.UNDEFINED)
                    entry["description"] = profile.get("description", js.UNDEFINED)
                    out.append(entry)
                return out
            if operation == "styles":
                return self._list("styles")
            if operation == "internet":
                return self.internet()
            if operation == "feedback":
                brand = self._get(js.get(body, "id"))
                note = js.clean(js.get(body, "note"), 800)
                decision = js.get(body, "decision")
                if not note or decision not in ("approved", "rejected"):
                    raise ValueError("Choose a decision and enter feedback.")
                self.store.insert("feedback", {"brand": brand["id"], "data": js.stringify({
                    "note": note, "decision": decision, "title": js.clean(js.get(body, "title"), 100),
                    "created": js.iso_now(),
                })})
                return {"saved": True}
            if operation == "read":
                brand = self._get(js.get(body, "id"))
                feedback = self._list("feedback", {"brand": brand["id"]}, order="rowid DESC", limit=20)
                return {**self._public(brand), "feedback": feedback}
            if operation == "save":
                previous = self._get(body["id"]) if js.truthy(js.get(body, "id")) else None
                version = js.get(body, "version")
                if previous and not (js.is_number(version) and previous.get("version") == version):
                    raise ValueError("This brand changed in another tab. Reopen it before saving.")
                value = js.get(body, "brand")
                return self._public(self._save(value if js.truthy(value) else {}, previous))
            if operation == "duplicate":
                source = self._get(js.get(body, "id"))
                copy = self._save({**source, "name": source["name"] + " copy", "default": False, "archived": False})
                for asset in self._assets(source["id"]):
                    new_id = str(uuid.uuid4())
                    self.store.copy_asset(asset["id"], new_id, copy["id"], js.stringify({**asset, "id": new_id}))
                return self._public(copy)
            if operation == "upload":
                brand = self._get(js.get(body, "id"))
                if brand.get("archived"):
                    raise ValueError("Restore this brand before uploading assets.")
                category = js.clean(js.get(body, "category"), 30)
                if category not in ASSET_CATEGORIES:
                    raise ValueError("Choose an asset category.")
                data = _b64decode(js.clean(js.get(body, "data"), 11200000))
                kind = _kind_of(data) if data else None
                if not kind or not data or len(data) > 8 * 1024 * 1024:
                    raise ValueError("Upload a JPG, PNG, WebP, MP4, WebM, MP3, or WAV file below 8 MiB.")
                sha256 = hashlib.sha256(data).hexdigest()
                existing = self._assets(brand["id"])
                if any(a.get("sha256") == sha256 and a.get("category") == category for a in existing):
                    return self._public(brand)
                if len(existing) >= 60:
                    raise ValueError("This brand has reached its 60-file limit.")
                asset = {"id": str(uuid.uuid4()), "name": js.clean(js.get(body, "name"), 160) or "Untitled asset",
                         "tags": js.clean(js.get(body, "tags"), 200), "category": category, "type": kind,
                         "sha256": sha256}
                self.store.insert("assets", {"id": asset["id"], "brand": brand["id"], "data": js.stringify(asset),
                                             "bytes": data})
                return self._public(brand)
            raise ValueError("Choose a workspace operation.")

        if operation in ("list", "styles", "internet", "assetSites", "read"):
            return execute()
        return self.store.transaction(execute)

    def close(self) -> None:
        self.store.close()


def data_root() -> Path:
    """The folder that holds lab_ninja.sqlite3 (a test copy's folder when LABNINJA_TEST_DB_PATH is set)."""
    from modules.common.db import get_db_path

    return Path(get_db_path()).resolve().parent


def account_workspace(account: int) -> Workspace:
    database_url = os.environ.get("DATABASE_URL")
    if database_url:
        return Workspace(PostgresStore(database_url, account))
    return Workspace(SqliteStore(data_root() / "framecraft" / str(account)))
