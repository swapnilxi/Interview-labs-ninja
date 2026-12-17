"""Publish a validated SQLite snapshot to Neon using a checked version."""

from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory

from neon_sqlite import argument_parser, backup_path, neon_store, run, sqlite_backup, write_snapshot


def main() -> int:
    parser = argument_parser(__doc__)
    parser.add_argument("--file", type=Path, required=True, help="Reviewed SQLite file to publish")
    version = parser.add_mutually_exclusive_group(required=True)
    version.add_argument("--if-version", help="Current Neon version reported by neon-to-sqlite.py")
    version.add_argument("--if-missing", action="store_true", help="Insert only if the named snapshot is absent")
    args = parser.parse_args()

    store = neon_store()
    with TemporaryDirectory(prefix="sqlite-to-neon-") as folder:
        candidate = Path(folder) / "candidate.sqlite3"
        sqlite_backup(args.file, candidate)
        data = candidate.read_bytes()

    current = store.fetch(args.db)
    current_version = current[1] if current else None
    if current_version != args.if_version:
        raise ValueError("Neon no longer matches the expected state. Export the latest snapshot and review it before retrying.")
    if current:
        backup = backup_path(args.db, "before-neon-upload")
        write_snapshot(backup, current[0])
        print(f"Backed up the current Neon snapshot to {backup}")
    new_version = store.put(args.db, data, args.if_version, "sqlite-to-neon")
    if new_version is None:
        raise ValueError("Neon changed during the upload. Export the latest snapshot and review it before retrying.")
    print(f"Published {args.db} to Neon. New version: {new_version}")
    return 0


if __name__ == "__main__":
    raise SystemExit(run(main))
