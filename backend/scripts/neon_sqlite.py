"""Shared file handling for the Neon snapshot commands."""

from __future__ import annotations

import argparse
import os
import sqlite3
import sys
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from modules.common.neon_sync import DB_NAMES, NeonSnapshotStore  # noqa: E402


def argument_parser(description: str) -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument("--db", choices=DB_NAMES, default="lab_ninja", help="Snapshot name (default: lab_ninja)")
    return parser


def neon_store() -> NeonSnapshotStore:
    if not (os.environ.get("NEON_DATABASE_URL") or os.environ.get("DATABASE_URL")):
        raise ValueError("Set NEON_DATABASE_URL or DATABASE_URL for the Neon snapshot database.")
    return NeonSnapshotStore(initialize=False)


def backup_path(db: str, label: str) -> Path:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    return BACKEND_DIR / "data" / "backups" / f"{db}-{timestamp}-{label}.sqlite3"


def write_snapshot(path: Path, data: bytes) -> None:
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(descriptor, "wb") as output:
            output.write(data)
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def verified_sqlite(path: Path) -> sqlite3.Connection:
    if not path.is_file():
        raise ValueError(f"SQLite file was not found at {path}.")
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
            raise sqlite3.DatabaseError("SQLite quick_check failed.")
    except BaseException:
        db.close()
        raise
    return db


def sqlite_backup(source: Path, output: Path) -> None:
    # SQLite's backup API includes committed WAL transactions in the copied file.
    with closing(verified_sqlite(source)) as current, closing(sqlite3.connect(output)) as backup:
        current.backup(backup)
    with closing(verified_sqlite(output)):
        pass


def run(command: Callable[[], int]) -> int:
    try:
        return command()
    except (ValueError, FileExistsError) as error:
        print(error, file=sys.stderr)
    except (OSError, sqlite3.Error) as error:
        print(f"Snapshot file operation failed ({type(error).__name__}).", file=sys.stderr)
    except Exception as error:
        # Driver exceptions can include connection details or database values.
        print(
            f"Neon snapshot operation failed ({type(error).__name__}). Check credentials and the snapshot table.",
            file=sys.stderr,
        )
    return 1
